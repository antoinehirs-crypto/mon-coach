// Fonctions serveur : agenda (iCal), santé (Raccourci iPhone), montre (intervals.icu), suppression du compte,
// jeton d'envoi santé, reprise des données de l'ancienne version.
import { json, readJSON, now, uuid, J } from './util.js';

const PRIVATE = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|0\.|\[?::1|\[?f[cd])/i;

export async function calendarFetch(req) {
  const body = await readJSON(req);
  let u;
  try { u = new URL(String(body.url || '').replace(/^webcal:/i, 'https:')); } catch { return json({ error: 'url_invalide' }, 400); }
  if (u.protocol !== 'https:' || PRIVATE.test(u.hostname)) return json({ error: 'url_refusee' }, 400);
  const r = await fetch(u, { headers: { Accept: 'text/calendar, */*' }, redirect: 'follow' }).catch(() => null);
  if (!r || !r.ok) return json({ error: 'lecture_impossible', detail: r?.status ?? 'reseau' }, 400);
  const text = await r.text();
  if (text.length > 5_000_000 || !text.includes('BEGIN:VCALENDAR')) return json({ error: 'pas_un_agenda' }, 400);
  return json({ ics: text });
}

const num = v => { if (v === null || v === undefined || v === '') return null; const n = Number(String(v).replace(',', '.').replace(/[^\d.\-]/g, '')); return Number.isFinite(n) ? n : null; };
/** Raccourci iPhone : POST avec l'en-tête x-ingest-token (jeton personnel affiché dans l'appli). */
export async function healthIngest(req, env) {
  if (req.method !== 'POST') return json({ error: 'POST attendu' }, 405);
  const token = req.headers.get('x-ingest-token') || new URL(req.url).searchParams.get('token') || '';
  if (!/^[0-9a-f-]{36}$/i.test(token)) return json({ error: 'jeton_manquant' }, 401);
  const p = await env.DB.prepare('SELECT id, status FROM profiles WHERE ingest_token = ?').bind(token).first();
  if (!p || p.status === 'suspendu') return json({ error: 'jeton_invalide' }, 401);
  const body = await req.json().catch(() => null);
  if (!body) return json({ error: 'json_invalide' }, 400);
  const today = now().slice(0, 10);
  const st = env.DB.prepare(`INSERT INTO health_daily (user_id, date, sleep_min, deep_min, rem_min, hrv_ms, resting_hr, source, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(user_id, date) DO UPDATE SET sleep_min = COALESCE(excluded.sleep_min, sleep_min), deep_min = COALESCE(excluded.deep_min, deep_min), rem_min = COALESCE(excluded.rem_min, rem_min),
    hrv_ms = COALESCE(excluded.hrv_ms, hrv_ms), resting_hr = COALESCE(excluded.resting_hr, resting_hr), source = excluded.source, updated_at = excluded.updated_at`);
  const items = (Array.isArray(body) ? body : [body]).slice(0, 60);
  const stmts = items.map(b => {
    const sh = num(b.sleep_hours), sm = num(b.sleep_min);
    return st.bind(p.id, /^\d{4}-\d{2}-\d{2}$/.test(String(b.date || '')) ? b.date : today, sm ?? (sh != null ? Math.round(sh * 60) : null),
      num(b.deep_min), num(b.rem_min), num(b.hrv_ms), num(b.resting_hr), String(b.source || 'iphone').slice(0, 40), now());
  });
  if (stmts.length) await env.DB.batch(stmts);
  return json({ ok: true, jours: stmts.length });
}

const ICU = 'https://intervals.icu/api/v1', icuAuth = k => 'Basic ' + btoa('API_KEY:' + k);
export async function intervalsPush(req, env, a) {
  const uid = a.user.id;
  const row = await env.DB.prepare("SELECT value FROM kv WHERE user_id = ? AND key = 'intervals'").bind(uid).first();
  const v = J.parse(row?.value, {}) || {}, key = v.key;
  if (req.method === 'GET') return json({ configured: !!key, athlete: v.name || null });
  const body = await readJSON(req);
  if (body.action === 'forget') { await env.DB.prepare("DELETE FROM kv WHERE user_id = ? AND key = 'intervals'").bind(uid).run(); return json({ ok: true }); }
  if (body.action === 'save') {
    const k = String(body.key || '').trim();
    if (!/^[A-Za-z0-9_-]{10,100}$/.test(k)) return json({ error: 'cle_invalide' }, 400);
    const r = await fetch(`${ICU}/athlete/0`, { headers: { Authorization: icuAuth(k) } });
    if (!r.ok) return json({ error: 'cle_refusee', detail: r.status }, 400);
    const ath = await r.json().catch(() => ({}));
    await env.DB.prepare("INSERT INTO kv (user_id, key, value, updated_at) VALUES (?, 'intervals', ?, ?) ON CONFLICT(user_id, key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at")
      .bind(uid, J.str({ key: k, name: ath.name || '' }), now()).run();
    return json({ ok: true, athlete: ath.name || null });
  }
  if (!key) return json({ error: 'intervals_non_configure' }, 400);
  const date = String(body.date || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !body.description) return json({ error: 'seance_invalide' }, 400);
  const ev = { category: 'WORKOUT', type: body.type || 'Run', name: String(body.name || 'Séance Mon Coach').slice(0, 120), description: String(body.description).slice(0, 4000), start_date_local: date + 'T00:00:00', uid: String(body.uid || 'moncoach-' + date).slice(0, 80) };
  const r = await fetch(`${ICU}/athlete/0/events?upsertOnUid=true`, { method: 'POST', headers: { Authorization: icuAuth(key), 'Content-Type': 'application/json' }, body: JSON.stringify(ev) });
  if (!r.ok) return json({ error: 'envoi_refuse', detail: (await r.text()).slice(0, 300) }, 400);
  return json({ ok: true });
}

export async function deleteAccount(req, env, a) {
  if (req.method !== 'POST') return json({ error: 'methode' }, 405);
  if ((await readJSON(req)).confirm !== 'SUPPRIMER') return json({ error: 'confirmation_manquante' }, 400);
  const uid = a.user.id;
  const tok = await env.DB.prepare('SELECT access_token FROM strava_tokens WHERE user_id = ?').bind(uid).first();
  if (tok) await fetch('https://www.strava.com/oauth/deauthorize', { method: 'POST', body: new URLSearchParams({ access_token: tok.access_token }) }).catch(() => {});
  // effacement explicite (en plus des clés étrangères en cascade)
  await env.DB.batch(['sessions', 'kv', 'activities', 'health_daily', 'strava_tokens', 'client_errors'].map(t => env.DB.prepare(`DELETE FROM ${t} WHERE user_id = ?`).bind(uid))
    .concat([env.DB.prepare('DELETE FROM profiles WHERE id = ?').bind(uid), env.DB.prepare('DELETE FROM users WHERE id = ?').bind(uid)]));
  return json({ ok: true });
}

export async function rotateIngestToken(env, a) {
  const t = uuid();
  await env.DB.prepare('UPDATE profiles SET ingest_token = ? WHERE id = ?').bind(t, a.user.id).run();
  return json({ data: t });
}

/**
 * Reprise des données de l'ancienne version (Supabase) : l'appli envoie ce qu'elle a lu (ou son cache local).
 * { kv: {clé: valeur}, health: [lignes], profile: {prenom, sports} }. Les clés déjà présentes ne sont pas écrasées.
 */
export async function migrate(req, env, a) {
  const b = await readJSON(req), uid = a.user.id, stmts = [];
  const KEYS = ['coachai', 'profile', 'plan', 'checkin', 'agenda', 'cal', 'slots', 'conf', 'hist', 'sources', 'auto', 'rappels', 'course', 'intervals'];
  for (const [k, v] of Object.entries(b.kv || {})) if (KEYS.includes(k) && v != null)
    stmts.push(env.DB.prepare('INSERT INTO kv (user_id, key, value, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(user_id, key) DO NOTHING').bind(uid, k, J.str(v), now()));
  for (const h of (Array.isArray(b.health) ? b.health : []).slice(0, 400)) if (/^\d{4}-\d{2}-\d{2}$/.test(String(h.date || '')))
    stmts.push(env.DB.prepare('INSERT INTO health_daily (user_id, date, sleep_min, deep_min, rem_min, hrv_ms, resting_hr, source, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(user_id, date) DO NOTHING')
      .bind(uid, h.date, num(h.sleep_min), num(h.deep_min), num(h.rem_min), num(h.hrv_ms), num(h.resting_hr), String(h.source || '').slice(0, 40), now()));
  if (b.profile) stmts.push(env.DB.prepare("UPDATE profiles SET prenom = CASE WHEN prenom = '' THEN ? ELSE prenom END, sports = CASE WHEN sports = '[]' THEN ? ELSE sports END WHERE id = ?")
    .bind(String(b.profile.prenom || '').slice(0, 60), J.str(Array.isArray(b.profile.sports) ? b.profile.sports : []), uid));
  for (let i = 0; i < stmts.length; i += 50) await env.DB.batch(stmts.slice(i, i + 50));
  return json({ ok: true, n: stmts.length });
}
