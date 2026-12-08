// Outils communs du serveur Mon Coach (Cloudflare Worker).

export const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, content-type, x-ingest-token',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Max-Age': '86400',
};

export const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json; charset=utf-8' } });

export const now = () => new Date().toISOString();
export const uuid = () => crypto.randomUUID();
export const readJSON = req => req.json().catch(() => ({}));

const b64 = buf => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
export const randomToken = (n = 32) => b64(crypto.getRandomValues(new Uint8Array(n))).replace(/[+/=]/g, c => ({ '+': '-', '/': '_', '=': '' }[c]));
export async function sha256(s) { return b64(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))); }

// Mot de passe : PBKDF2-SHA256, sel aléatoire, + « poivre » secret facultatif (AUTH_PEPPER).
// Nombre d'itérations modéré : l'offre gratuite limite le temps de calcul par requête ; le poivre rend
// une base volée inutilisable sans le secret du Worker.
const ITER = 10000;
async function derive(password, salt, iter, pepper) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password + (pepper || '')), 'PBKDF2', false, ['deriveBits']);
  return crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter }, key, 256);
}
export async function hashPassword(password, pepper) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return `pbkdf2$${ITER}$${b64(salt)}$${b64(await derive(password, salt, ITER, pepper))}`;
}
export async function checkPassword(password, stored, pepper) {
  const [kind, iter, salt, hash] = String(stored || '').split('$');
  if (kind !== 'pbkdf2') return false;
  const got = b64(await derive(password, unb64(salt), +iter, pepper));
  if (got.length !== hash.length) return false;
  let d = 0; for (let i = 0; i < got.length; i++) d |= got.charCodeAt(i) ^ hash.charCodeAt(i);
  return d === 0;
}

/** Valeurs JSON stockées en texte dans D1. */
export const J = { parse(v, d = null) { if (v == null) return d; try { return JSON.parse(v); } catch { return d; } }, str: v => v == null ? null : JSON.stringify(v) };
