// Strava : connexion OAuth, import des activités (une page de 100 par appel, pour rester sous la limite
// de temps de calcul de l'offre gratuite), itinéraires.
import { json, readJSON, now, J } from './util.js';

async function getToken(env, uid) {
  const tok = await env.DB.prepare('SELECT * FROM strava_tokens WHERE user_id = ?').bind(uid).first();
  if (!tok) return { err: json({ error: 'strava_non_connecte' }, 400) };
  tok.athlete = J.parse(tok.athlete, {});
  if (tok.expires_at < Date.now() / 1000 + 300) {
    const r = await fetch('https://www.strava.com/oauth/token', {
      method: 'POST',
      body: new URLSearchParams({ client_id: env.STRAVA_CLIENT_ID, client_secret: env.STRAVA_CLIENT_SECRET, grant_type: 'refresh_token', refresh_token: tok.refresh_token }),
    });
    const t = await r.json().catch(() => ({}));
    if (!r.ok || !t.access_token) return { err: json({ error: 'rafraichissement_refuse', detail: t?.message }, 400) };
    await env.DB.prepare('UPDATE strava_tokens SET access_token = ?, refresh_token = ?, expires_at = ? WHERE user_id = ?').bind(t.access_token, t.refresh_token, t.expires_at, uid).run();
    tok.access_token = t.access_token;
  }
  return { tok, H: { headers: { Authorization: `Bearer ${tok.access_token}` } } };
}

export async function stravaConnect(req, env, a) {
  if (!env.STRAVA_CLIENT_ID || !env.STRAVA_CLIENT_SECRET) return json({ error: 'strava_non_configure' }, 500);
  const url = new URL(req.url), uid = a.user.id;
  if (req.method === 'GET' && url.searchParams.get('action') === 'url') {
    const u = new URL('https://www.strava.com/oauth/authorize');
    u.searchParams.set('client_id', env.STRAVA_CLIENT_ID);
    u.searchParams.set('response_type', 'code');
    u.searchParams.set('redirect_uri', url.searchParams.get('redirect') || '');
    u.searchParams.set('approval_prompt', url.searchParams.get('force') ? 'force' : 'auto');
    u.searchParams.set('scope', 'read,read_all,activity:read_all,profile:read_all');
    u.searchParams.set('state', 'strava');
    return json({ url: u.toString() });
  }
  if (req.method === 'GET') {
    const d = await env.DB.prepare('SELECT athlete, last_sync FROM strava_tokens WHERE user_id = ?').bind(uid).first();
    return json({ connected: !!d, athlete: J.parse(d?.athlete), last_sync: d?.last_sync ?? null });
  }
  const body = await readJSON(req);
  if (body.action === 'disconnect') {
    const d = await env.DB.prepare('SELECT access_token FROM strava_tokens WHERE user_id = ?').bind(uid).first();
    if (d) await fetch('https://www.strava.com/oauth/deauthorize', { method: 'POST', body: new URLSearchParams({ access_token: d.access_token }) }).catch(() => {});
    await env.DB.batch([env.DB.prepare('DELETE FROM strava_tokens WHERE user_id = ?').bind(uid), env.DB.prepare('DELETE FROM activities WHERE user_id = ?').bind(uid)]);
    return json({ ok: true });
  }
  if (!body.code) return json({ error: 'code_manquant' }, 400);
  const r = await fetch('https://www.strava.com/oauth/token', {
    method: 'POST',
    body: new URLSearchParams({ client_id: env.STRAVA_CLIENT_ID, client_secret: env.STRAVA_CLIENT_SECRET, code: body.code, grant_type: 'authorization_code' }),
  });
  const t = await r.json().catch(() => ({}));
  if (!r.ok || !t.access_token) return json({ error: 'echange_refuse', detail: t?.message || t?.errors || r.status }, 400);
  const at = t.athlete || {};
  await env.DB.prepare(`INSERT INTO strava_tokens (user_id, athlete_id, athlete, access_token, refresh_token, expires_at) VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(user_id) DO UPDATE SET athlete_id = excluded.athlete_id, athlete = excluded.athlete, access_token = excluded.access_token, refresh_token = excluded.refresh_token, expires_at = excluded.expires_at`)
    .bind(uid, at.id ?? null, J.str({ id: at.id, firstname: at.firstname, lastname: at.lastname, city: at.city, profile: at.profile_medium }), t.access_token, t.refresh_token, t.expires_at).run();
  return json({ ok: true, athlete: { firstname: at.firstname, lastname: at.lastname } });
}

/** POST {page?, days?} -> importe une page (100 activités). Renvoie more:true s'il en reste ; l'appli rappelle avec page+1. */
export async function stravaSync(req, env, a) {
  const uid = a.user.id, body = await readJSON(req);
  const g = await getToken(env, uid); if (g.err) return g.err;
  const { tok, H } = g;
  const page = Math.min(Math.max(+body.page || 1, 1), 15);
  // Premier import : 1 an d'historique (repères). Ensuite : 42 jours.
  const days = Math.min(Math.max(Number(body.days) || (tok.athlete?.full ? 42 : 365), 1), 365);
  const after = Math.floor(Date.now() / 1000) - days * 86400;
  const r = await fetch(`https://www.strava.com/api/v3/athlete/activities?after=${after}&per_page=100&page=${page}`, H);
  if (r.status === 429) return json({ error: 'limite_strava', detail: 'Trop de requêtes, réessaie dans 15 min.' }, 429);
  if (!r.ok) return json({ error: 'lecture_refusee', detail: r.status }, 400);
  const list = await r.json();
  const sql = `INSERT INTO activities (id, user_id, start_local, start_date, sport_type, name, distance, moving_time, elevation, avg_speed, avg_hr, max_hr, avg_watts, suffer_score, pr_count)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET start_local = excluded.start_local, start_date = excluded.start_date, sport_type = excluded.sport_type, name = excluded.name,
    distance = excluded.distance, moving_time = excluded.moving_time, elevation = excluded.elevation, avg_speed = excluded.avg_speed, avg_hr = excluded.avg_hr, max_hr = excluded.max_hr,
    avg_watts = excluded.avg_watts, suffer_score = excluded.suffer_score, pr_count = excluded.pr_count WHERE activities.user_id = excluded.user_id`;
  const st = env.DB.prepare(sql);
  const stmts = list.map(x => st.bind(x.id, uid, x.start_date_local ?? null, x.start_date ?? null, x.sport_type || x.type || null, x.name ?? null, x.distance ?? null, x.moving_time ?? null,
    x.total_elevation_gain ?? null, x.average_speed ?? null, x.average_heartrate ?? null, x.max_heartrate ?? null, x.average_watts ?? null, x.suffer_score ?? null, x.pr_count ?? 0));
  if (stmts.length) await env.DB.batch(stmts);
  const more = list.length === 100 && page < 15;
  if (!more) {
    // Fin de l'import : profil Strava (poids, FTP, zones ; autorisation profile:read_all)
    const athlete = { ...(tok.athlete || {}), full: true };
    try {
      const ra = await fetch('https://www.strava.com/api/v3/athlete', H);
      if (ra.ok) { const x = await ra.json(); Object.assign(athlete, { id: x.id, firstname: x.firstname, lastname: x.lastname, city: x.city, profile: x.profile_medium, sex: x.sex, weight: x.weight || null, ftp: x.ftp || null }); }
      const rz = await fetch('https://www.strava.com/api/v3/athlete/zones', H);
      if (rz.ok) { const z = await rz.json(); Object.assign(athlete, { hr_zones: z.heart_rate?.zones || null, hr_custom: !!z.heart_rate?.custom_zones, power_zones: z.power?.zones || null, profile_scope: true }); }
      else if (rz.status === 401 || rz.status === 403) athlete.profile_scope = false;
    } catch { /* profil facultatif */ }
    await env.DB.prepare('UPDATE strava_tokens SET last_sync = ?, athlete = ? WHERE user_id = ?').bind(now(), J.str(athlete), uid).run();
    return json({ ok: true, count: list.length, page, more: false, days, profile_scope: athlete.profile_scope ?? null });
  }
  return json({ ok: true, count: list.length, page, more: true, days });
}

export async function stravaRoutes(req, env, a) {
  const g = await getToken(env, a.user.id); if (g.err) return g.err;
  const { tok, H } = g;
  if (req.method === 'POST') {
    const id = String((await readJSON(req)).id || '');
    if (!/^\d+$/.test(id)) return json({ error: 'id_invalide' }, 400);
    const r = await fetch(`https://www.strava.com/api/v3/routes/${id}/export_gpx`, H);
    if (!r.ok) return json({ error: 'export_refuse', detail: r.status }, r.status === 429 ? 429 : 400);
    return json({ gpx: await r.text() });
  }
  const athleteId = tok.athlete_id || tok.athlete?.id;
  if (!athleteId) return json({ error: 'athlete_inconnu' }, 400);
  const r = await fetch(`https://www.strava.com/api/v3/athletes/${athleteId}/routes?per_page=100`, H);
  if (r.status === 429) return json({ error: 'limite_strava' }, 429);
  if (!r.ok) return json({ error: 'lecture_refusee', detail: r.status }, 400);
  const list = await r.json();
  return json({ routes: (Array.isArray(list) ? list : []).map(x => ({
    id: x.id_str || String(x.id), name: x.name, km: +(x.distance / 1000).toFixed(1), dplus: Math.round(x.elevation_gain || 0),
    type: x.type === 2 ? 'run' : x.type === 1 ? 'ride' : 'autre', private: !!x.private, starred: !!x.starred,
  })) });
}
