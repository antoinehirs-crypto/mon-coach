// État de l'appli (S + session) et stockage : Supabase (kv, RLS) + cache local + file hors ligne.
import { sb } from '../supa.js';
import { logError } from '../errlog.js';
import { planReminders } from './rappels.js';
import { drawPill } from './rendu.js';
import { $ } from './util.js';

document.querySelectorAll('[data-topo]').forEach(el => el.replaceWith($('#topoTpl').content.cloneNode(true)));

let S = { coachai: null, profile: null, plan: null, checkin: null, agenda: null, cal: null, slots: null, conf: null, hist: null, sources: null, auto: null, rappels: null, course: null };
let acts365 = [], meteo = null, propDay = 0, propRes = null;
let user = null, me = null, data = null, health = [], strava = null, isAdmin = false, chat = [];
// Les imports ES sont en lecture seule : les autres modules mettent à jour l'état partagé par setG.
function setG(o) {
  if ('acts365' in o) acts365 = o.acts365; if ('meteo' in o) meteo = o.meteo; if ('propDay' in o) propDay = o.propDay; if ('propRes' in o) propRes = o.propRes;
  if ('user' in o) user = o.user; if ('me' in o) me = o.me; if ('data' in o) data = o.data; if ('health' in o) health = o.health; if ('strava' in o) strava = o.strava; if ('isAdmin' in o) isAdmin = o.isAdmin;
}


/* ---------- stockage : Supabase (privé, RLS) + cache local ---------- */
const local = { get(k) { try { return JSON.parse(localStorage.getItem('mc_' + (user?.id || '') + '_' + k)); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem('mc_' + (user?.id || '') + '_' + k, JSON.stringify(v)); } catch (e) { } } };
// Clés modifiées pas encore enregistrées sur le serveur (hors ligne, réseau coupé) : renvoyées au retour du réseau.
const dirty = { get() { return new Set(local.get('_dirty') || []); }, add(k) { const d = this.get(); d.add(k); local.set('_dirty', [...d]); }, del(k) { const d = this.get(); d.delete(k); local.set('_dirty', [...d]); } };
async function loadAll() {
  for (const k of Object.keys(S)) S[k] = local.get(k);
  const { data: rows, error } = await sb.from('kv').select('key,value');
  if (error) { logError('chargement', error); return; }
  const d = dirty.get();
  (rows || []).forEach(r => { if (r.key in S && !d.has(r.key)) { S[r.key] = r.value; local.set(r.key, r.value); } });
  flushDirty();
}
const pending = {};
async function push(k) {
  if (!user) return;
  const { error } = await sb.from('kv').upsert({ user_id: user.id, key: k, value: S[k], updated_at: new Date().toISOString() });
  if (error) { if (navigator.onLine) logError('sauvegarde ' + k, error); return false; }
  dirty.del(k); return true;
}
function flushDirty() { if (navigator.onLine) dirty.get().forEach(k => k in S && push(k)); }
addEventListener('online', () => { flushDirty(); drawPill(); });
addEventListener('offline', () => drawPill());
async function save(k, v) {
  S[k] = v; local.set(k, v); dirty.add(k);
  if (k === 'plan') { clearTimeout(pending._rap); pending._rap = setTimeout(() => planReminders(), 800); }
  clearTimeout(pending[k]);
  pending[k] = setTimeout(() => push(k), 300);
}

export { setG, S, acts365, chat, data, dirty, flushDirty, health, isAdmin, loadAll, local, me, meteo, pending, propDay, propRes, push, save, strava, user };
