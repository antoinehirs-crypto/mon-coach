// Comptes : e-mail + mot de passe, jeton de session (Bearer) gardé 180 jours, renouvelé à l'usage.
import { json, now, uuid, readJSON, randomToken, sha256, hashPassword, checkPassword, J } from './util.js';

const DAYS = 180;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function newSession(env, userId) {
  const token = randomToken();
  await env.DB.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)').bind(await sha256(token), userId, Date.now() + DAYS * 864e5).run();
  return token;
}
const publicUser = (u, p) => ({ id: u.id, email: u.email, prenom: p?.prenom || '', role: p?.role || 'member' });

/** Utilisateur de la requête (jeton Bearer), ou une réponse d'erreur. */
export async function requireUser(req, env) {
  const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  if (!token) return json({ error: 'non_connecte' }, 401);
  const h = await sha256(token);
  const row = await env.DB.prepare('SELECT s.user_id, s.expires_at, u.email, p.role, p.status FROM sessions s JOIN users u ON u.id = s.user_id LEFT JOIN profiles p ON p.id = s.user_id WHERE s.token_hash = ?').bind(h).first();
  if (!row || row.expires_at < Date.now()) return json({ error: 'session_invalide' }, 401);
  if (row.status === 'suspendu') return json({ error: 'suspendu' }, 403);
  // prolonge la session si elle a plus d'un jour (évite une écriture à chaque requête)
  if (row.expires_at - Date.now() < (DAYS - 1) * 864e5) await env.DB.prepare('UPDATE sessions SET expires_at = ? WHERE token_hash = ?').bind(Date.now() + DAYS * 864e5, h).run();
  return { user: { id: row.user_id, email: row.email }, admin: row.role === 'admin', tokenHash: h };
}

export async function authRoute(path, req, env) {
  const pepper = env.AUTH_PEPPER || '';
  if (path === '/auth/signup' && req.method === 'POST') {
    const b = await readJSON(req);
    const email = String(b.email || '').trim().toLowerCase(), pw = String(b.password || '');
    if (!EMAIL.test(email)) return json({ error: 'email_invalide' }, 400);
    if (pw.length < 6) return json({ error: 'mot_de_passe_court' }, 400);
    if (await env.DB.prepare('SELECT 1 FROM users WHERE email = ?').bind(email).first()) return json({ error: 'email_pris' }, 400);
    const id = uuid();
    // Le premier inscrit devient admin.
    const hasAdmin = await env.DB.prepare("SELECT 1 FROM profiles WHERE role = 'admin' LIMIT 1").first();
    const prenom = String(b.prenom || '').slice(0, 60), role = hasAdmin ? 'member' : 'admin';
    await env.DB.batch([
      env.DB.prepare('INSERT INTO users (id, email, pass) VALUES (?, ?, ?)').bind(id, email, await hashPassword(pw, pepper)),
      env.DB.prepare('INSERT INTO profiles (id, email, prenom, sports, role, ingest_token) VALUES (?, ?, ?, ?, ?, ?)').bind(id, email, prenom, J.str(Array.isArray(b.sports) ? b.sports.slice(0, 30) : []), role, uuid()),
    ]);
    return json({ token: await newSession(env, id), user: { id, email, prenom, role } });
  }
  if (path === '/auth/login' && req.method === 'POST') {
    const b = await readJSON(req);
    const email = String(b.email || '').trim().toLowerCase();
    const u = await env.DB.prepare('SELECT * FROM users WHERE email = ?').bind(email).first();
    if (!u || !(await checkPassword(String(b.password || ''), u.pass, pepper))) return json({ error: 'identifiants_invalides' }, 400);
    const p = await env.DB.prepare('SELECT prenom, role, status FROM profiles WHERE id = ?').bind(u.id).first();
    if (p?.status === 'suspendu') return json({ error: 'suspendu' }, 403);
    return json({ token: await newSession(env, u.id), user: publicUser(u, p) });
  }
  const a = await requireUser(req, env);
  if (a instanceof Response) return a;
  if (path === '/auth/me') {
    const p = await env.DB.prepare('SELECT prenom, role FROM profiles WHERE id = ?').bind(a.user.id).first();
    return json({ user: publicUser(a.user, p) });
  }
  if (path === '/auth/logout' && req.method === 'POST') {
    await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(a.tokenHash).run();
    return json({ ok: true });
  }
  if (path === '/auth/password' && req.method === 'POST') {
    const b = await readJSON(req), pw = String(b.password || '');
    if (pw.length < 6) return json({ error: 'mot_de_passe_court' }, 400);
    await env.DB.batch([
      env.DB.prepare('UPDATE users SET pass = ? WHERE id = ?').bind(await hashPassword(pw, pepper), a.user.id),
      env.DB.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?').bind(a.user.id, a.tokenHash),
    ]);
    return json({ ok: true });
  }
  // Mot de passe oublié : l'admin génère un mot de passe provisoire (pas d'envoi d'e-mail sur l'offre gratuite).
  if (path === '/auth/admin-reset' && req.method === 'POST') {
    if (!a.admin) return json({ error: 'interdit' }, 403);
    const b = await readJSON(req), temp = randomToken(6).replace(/[-_]/g, 'x').slice(0, 8);
    const r = await env.DB.prepare('UPDATE users SET pass = ? WHERE id = ?').bind(await hashPassword(temp, pepper), String(b.id || '')).run();
    if (!r.meta.changes) return json({ error: 'id_invalide' }, 400);
    await env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(String(b.id)).run();
    return json({ ok: true, temp });
  }
  return json({ error: 'introuvable' }, 404);
}
