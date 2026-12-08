// Connexion au serveur Mon Coach (Cloudflare Worker + base D1).
// `sb` reprend le petit sous-ensemble de l'ancien client Supabase utilisé par l'appli
// (auth + from(table).select/upsert/update/insert/delete + rpc), pour ne rien changer aux écrans.
// Les règles d'accès sont appliquées par le serveur (worker/src/db.js).

export const API_URL = (import.meta.env.VITE_API_URL || '').replace(/\/+$/, '');
export const configured = !!API_URL;
const SKEY = 'mc_session';

const getSess = () => { try { return JSON.parse(localStorage.getItem(SKEY)); } catch (e) { return null; } };
const setSess = s => { if (s) localStorage.setItem(SKEY, JSON.stringify(s)); else localStorage.removeItem(SKEY); };

async function call(path, { method = 'POST', body, query, auth = true } = {}) {
  const s = getSess();
  const headers = { 'Content-Type': 'application/json' };
  if (auth && s?.access_token) headers.Authorization = 'Bearer ' + s.access_token;
  const url = API_URL + path + (query ? '?' + new URLSearchParams(query) : '');
  const r = await fetch(url, { method, headers, body: body !== undefined && method !== 'GET' ? JSON.stringify(body) : undefined });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || d.error) {
    const e = new Error(d.detail ? `${d.error} (${typeof d.detail === 'string' ? d.detail : JSON.stringify(d.detail)})` : d.error || `HTTP ${r.status}`);
    e.code = d.error; e.status = r.status;
    if (r.status === 401 && auth && s) setSess(null); // session expirée : on repasse par la connexion
    throw e;
  }
  return d;
}

const AUTH_MSG = { identifiants_invalides: 'Invalid login credentials', email_pris: 'Un compte existe déjà avec cet e-mail : connecte-toi.', email_invalide: 'Adresse e-mail invalide.', mot_de_passe_court: 'Mot de passe trop court (6 caractères min.).', suspendu: 'Ton accès est suspendu. Contacte la personne qui t\'a partagé l\'appli.' };
const authErr = e => ({ message: AUTH_MSG[e.code] || (/Failed to fetch|NetworkError|Load failed/i.test(e.message) ? 'Pas de connexion au serveur. Réessaie.' : e.message), code: e.code });

/** Requête « à la Supabase » : on empile les options, l'envoi part quand on attend le résultat (await). */
class Query {
  constructor(table) { this.q = { table, op: 'select', filters: [] }; }
  select(columns = '*') { if (this.q.op === 'select') this.q.columns = columns; return this; }
  upsert(rows) { this.q.op = 'upsert'; this.q.rows = rows; return this; }
  insert(rows) { this.q.op = 'insert'; this.q.rows = rows; return this; }
  update(values) { this.q.op = 'update'; this.q.values = values; return this; }
  delete() { this.q.op = 'delete'; return this; }
  _f(op, c, v) { this.q.filters.push([c, op, v]); return this; }
  eq(c, v) { return this._f('eq', c, v); } neq(c, v) { return this._f('neq', c, v); }
  gt(c, v) { return this._f('gt', c, v); } gte(c, v) { return this._f('gte', c, v); }
  lt(c, v) { return this._f('lt', c, v); } lte(c, v) { return this._f('lte', c, v); }
  order(c, o = {}) { this.q.order = [c, o.ascending !== false]; return this; }
  limit(n) { this.q.limit = n; return this; }
  single() { this.q.single = true; this.q.strict = true; return this; }
  maybeSingle() { this.q.single = true; return this; }
  async run() {
    try {
      const { data } = await call('/db', { body: this.q });
      if (this.q.strict && data == null) return { data: null, error: { message: 'Aucune ligne', code: 'PGRST116' } };
      return { data, error: null };
    } catch (e) { return { data: null, error: { message: e.message, code: e.code } }; }
  }
  then(ok, ko) { return this.run().then(ok, ko); }
}

export const sb = configured ? {
  auth: {
    async getSession() { const s = getSess(); return { data: { session: s?.access_token ? s : null } }; },
    async signUp({ email, password, options }) {
      try { const d = await call('/auth/signup', { auth: false, body: { email, password, prenom: options?.data?.prenom || '', sports: options?.data?.sports || [] } }); const s = { access_token: d.token, user: d.user }; setSess(s); return { data: { session: s, user: d.user }, error: null }; }
      catch (e) { return { data: {}, error: authErr(e) }; }
    },
    async signInWithPassword({ email, password }) {
      try { const d = await call('/auth/login', { auth: false, body: { email, password } }); const s = { access_token: d.token, user: d.user }; setSess(s); return { data: { session: s }, error: null }; }
      catch (e) { return { data: {}, error: authErr(e) }; }
    },
    async signOut() { try { await call('/auth/logout'); } catch (e) { } setSess(null); return { error: null }; },
    async updateUser({ password }) { try { await call('/auth/password', { body: { password } }); return { error: null }; } catch (e) { return { error: authErr(e) }; } },
    async setSession() { return { error: null }; },
    // Pas d'envoi d'e-mail sur l'offre gratuite : l'admin donne un mot de passe provisoire (espace admin).
    async resetPasswordForEmail() { return { error: null, manual: true }; },
  },
  from: table => new Query(table),
  async rpc(name) { try { const d = await call('/rpc/' + name); return { data: d.data, error: null }; } catch (e) { return { data: null, error: { message: e.message } }; } },
  /** Mot de passe provisoire pour un membre (admin). */
  async adminReset(id) { return call('/auth/admin-reset', { body: { id } }); },
  /** Reprise des données de l'ancienne version. */
  async migrate(payload) { return call('/migrate', { body: payload }); },
} : null;

/** Appelle une fonction serveur avec la session de l'utilisateur. */
export async function fn(name, { method = 'POST', body, query } = {}) {
  return call('/fn/' + name, { method, body: body || (method === 'POST' ? {} : undefined), query });
}
