// Reprise des données de l'ancienne version (Supabase) vers le nouveau serveur.
// L'ancienne session reste dans le navigateur / l'appli Android : on relit avec elle les réglages (kv),
// le profil et les nuits ; à défaut, le cache local de l'appli. Strava est à reconnecter (jetons côté serveur).
const OLD_KEY = import.meta.env.VITE_OLD_SUPABASE_KEY || '';
const DONE = 'mc_migrated';
const KEYS = ['coachai', 'profile', 'plan', 'checkin', 'agenda', 'cal', 'slots', 'conf', 'hist', 'sources', 'auto', 'rappels', 'course'];

export function oldSession() {
  try {
    if (localStorage.getItem(DONE)) return null;
    const k = Object.keys(localStorage).find(x => /^sb-[a-z0-9]+-auth-token$/.test(x));
    if (!k) return null;
    const s = JSON.parse(localStorage.getItem(k));
    const ref = k.slice(3, -11);
    return s?.user?.id ? { ref, url: `https://${ref}.supabase.co`, access_token: s.access_token, refresh_token: s.refresh_token, expires_at: s.expires_at, user: s.user } : null;
  } catch (e) { return null; }
}

async function rest(o, token, path) {
  const r = await fetch(`${o.url}/rest/v1/${path}`, { headers: { apikey: OLD_KEY, Authorization: 'Bearer ' + token } });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
}

/** Lit tout ce qui peut l'être dans l'ancienne version. */
export async function collectOld(o) {
  const out = { kv: {}, health: [], profile: null };
  // 1) cache local (toujours là si l'appli a servi sur cet appareil)
  KEYS.forEach(k => { try { const v = JSON.parse(localStorage.getItem('mc_' + o.user.id + '_' + k)); if (v != null) out.kv[k] = v; } catch (e) { } });
  // 2) serveur Supabase, plus complet (autre appareil, nuits Health Connect)
  if (OLD_KEY) {
    try {
      let token = o.access_token;
      if (!o.expires_at || o.expires_at * 1000 < Date.now() + 60e3) {
        const r = await fetch(`${o.url}/auth/v1/token?grant_type=refresh_token`, { method: 'POST', headers: { apikey: OLD_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ refresh_token: o.refresh_token }) });
        const d = await r.json(); if (d.access_token) token = d.access_token;
      }
      const [kv, health, prof] = await Promise.all([rest(o, token, 'kv?select=key,value'), rest(o, token, 'health_daily?select=*&order=date.desc&limit=400'), rest(o, token, 'profiles?select=prenom,sports')]);
      (kv || []).forEach(r => { if (KEYS.includes(r.key) && r.value != null) out.kv[r.key] = r.value; });
      out.health = health || []; out.profile = prof?.[0] || null;
    } catch (e) { out.err = e.message; }
  }
  return out;
}

/** Envoie la reprise au nouveau serveur, une seule fois. */
export async function migrateOld(sb) {
  const o = oldSession(); if (!o || !sb?.migrate) return null;
  const data = await collectOld(o);
  if (!Object.keys(data.kv).length && !data.health.length) { localStorage.setItem(DONE, new Date().toISOString()); return { n: 0 }; }
  const r = await sb.migrate(data);
  localStorage.setItem(DONE, new Date().toISOString());
  return r;
}
