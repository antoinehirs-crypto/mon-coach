// Accès aux données depuis l'appli : une seule route (/db) qui reprend le sous-ensemble de requêtes
// que l'appli faisait avec Supabase (select / upsert / update / insert / delete + filtres).
// Les règles d'accès (équivalent des « RLS ») sont ici : chacun ne voit et ne modifie que ses lignes,
// l'admin lit les profils et le journal d'erreurs.
import { json, readJSON, J } from './util.js';

const T = {
  kv: { cols: ['user_id', 'key', 'value', 'updated_at'], json: ['value'], owner: 'user_id', pk: ['user_id', 'key'], ops: ['select', 'upsert', 'delete'] },
  activities: { cols: ['id', 'user_id', 'start_local', 'start_date', 'sport_type', 'name', 'distance', 'moving_time', 'elevation', 'avg_speed', 'avg_hr', 'max_hr', 'avg_watts', 'suffer_score', 'pr_count'], owner: 'user_id', ops: ['select'] },
  health_daily: { cols: ['user_id', 'date', 'sleep_min', 'deep_min', 'rem_min', 'hrv_ms', 'resting_hr', 'source', 'updated_at'], owner: 'user_id', pk: ['user_id', 'date'], ops: ['select', 'upsert', 'delete'] },
  profiles: { cols: ['id', 'email', 'prenom', 'sports', 'role', 'status', 'motif', 'note', 'summary', 'ingest_token', 'created_at', 'last_seen'], json: ['sports', 'summary'], ops: ['select', 'update'] },
  client_errors: { cols: ['id', 'user_id', 'at', 'lieu', 'message', 'stack', 'version', 'appareil'], ops: ['select', 'insert', 'delete'] },
};
const OPS = { eq: '=', neq: '<>', gt: '>', gte: '>=', lt: '<', lte: '<=' };
const SELF_UPDATE = ['prenom', 'sports', 'summary', 'last_seen'], ADMIN_UPDATE = [...SELF_UPDATE, 'status', 'motif', 'note'];
const bad = (msg, s = 400) => json({ error: 'requete_refusee', detail: msg }, s);
const val = (t, c, v) => (T[t].json || []).includes(c) ? J.str(v) : typeof v === 'boolean' ? (v ? 1 : 0) : v === undefined ? null : v;
const out = (t, row) => { if (!row) return row; for (const c of T[t].json || []) if (c in row) row[c] = J.parse(row[c], c === 'sports' ? [] : row[c]); return row; };

function where(t, filters, extra = []) {
  const parts = [], binds = [];
  for (const [c, op, v] of [...(filters || []), ...extra]) {
    if (!T[t].cols.includes(c) || !OPS[op]) throw new Error('filtre ' + c);
    parts.push(`${c} ${OPS[op]} ?`); binds.push(val(t, c, v));
  }
  return { sql: parts.length ? ' WHERE ' + parts.join(' AND ') : '', binds };
}

export async function dbRoute(req, env, a) {
  const q = await readJSON(req), t = q.table, def = T[t], me = a.user.id;
  if (!def) return bad('table');
  if (!def.ops.includes(q.op)) return bad('opération', 403);
  try {
    // filtres imposés par les règles d'accès
    const forced = [];
    if (def.owner) forced.push([def.owner, 'eq', me]);
    if (t === 'profiles' && !a.admin) forced.push(['id', 'eq', me]);
    if (t === 'client_errors' && q.op !== 'insert' && !a.admin) return bad('admin', 403);

    if (q.op === 'select') {
      let cols = q.columns && q.columns !== '*' ? String(q.columns).split(',').map(s => s.trim()) : def.cols;
      if (cols.some(c => !def.cols.includes(c))) return bad('colonne');
      const w = where(t, q.filters, forced);
      let sql = `SELECT ${cols.join(', ')} FROM ${t}${w.sql}`;
      if (q.order) { const [c, asc] = q.order; if (!def.cols.includes(c)) return bad('tri'); sql += ` ORDER BY ${c} ${asc ? 'ASC' : 'DESC'}`; }
      sql += ` LIMIT ${Math.min(Math.max(+q.limit || 2000, 1), 2000)}`;
      const { results } = await env.DB.prepare(sql).bind(...w.binds).all();
      // le jeton d'envoi santé ne sort que pour son propriétaire
      const rows = results.map(r => { out(t, r); if (t === 'profiles' && r.id !== me) delete r.ingest_token; return r; });
      return json({ data: q.single ? rows[0] ?? null : rows });
    }

    if (q.op === 'upsert' || q.op === 'insert') {
      const rows = (Array.isArray(q.rows) ? q.rows : [q.rows]).slice(0, 200);
      if (!rows.length) return json({ data: [] });
      const stmts = rows.map(r0 => {
        const r = { ...r0 };
        if (def.owner) r[def.owner] = me;
        if (t === 'client_errors') { r.user_id = me; delete r.id; }
        const cols = Object.keys(r).filter(c => def.cols.includes(c));
        let sql = `INSERT INTO ${t} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`;
        if (q.op === 'upsert') { const up = cols.filter(c => !def.pk.includes(c)); sql += ` ON CONFLICT(${def.pk.join(', ')}) DO ${up.length ? 'UPDATE SET ' + up.map(c => `${c} = excluded.${c}`).join(', ') : 'NOTHING'}`; }
        return env.DB.prepare(sql).bind(...cols.map(c => val(t, c, r[c])));
      });
      await env.DB.batch(stmts);
      return json({ data: null });
    }

    if (q.op === 'update') {
      const allowed = t === 'profiles' ? (a.admin ? ADMIN_UPDATE : SELF_UPDATE) : [];
      const v = q.values || {}, cols = Object.keys(v).filter(c => allowed.includes(c));
      if (!cols.length) return bad('colonnes');
      // un membre ne modifie que son profil ; l'admin peut viser un autre profil par son id
      const w = where(t, q.filters, forced);
      if (!w.sql) return bad('filtre requis');
      await env.DB.prepare(`UPDATE ${t} SET ${cols.map(c => c + ' = ?').join(', ')}${w.sql}`).bind(...cols.map(c => val(t, c, v[c])), ...w.binds).run();
      return json({ data: null });
    }

    if (q.op === 'delete') {
      const w = where(t, q.filters, forced);
      if (!w.sql) return bad('filtre requis');
      await env.DB.prepare(`DELETE FROM ${t}${w.sql}`).bind(...w.binds).run();
      return json({ data: null });
    }
  } catch (e) { return bad(String(e.message || e)); }
  return bad('opération');
}
