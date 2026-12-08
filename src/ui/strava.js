// Strava : connexion, synchro, activités, charge d'entraînement (ATL/CTL/TSB).
import { msgErreur } from '../errors.js';
import { sb, fn } from '../supa.js';
import { logError } from '../errlog.js';
import { acts365, data, setG, strava } from './core.js';
import { renderAll, toast } from './rendu.js';
import { $, APP_URL, addD, dkey, emptyState, esc, fmtH, monday, p2 } from './util.js';

/* ---------- Strava ---------- */
const grp = t => /Swim/.test(t) ? 'swim' : /Ride|Bike|Cycl/.test(t) ? 'bike' : /Run|Trail/.test(t) ? 'run' : 'oth';
async function loadActivities() {
  const { data: all } = await sb.from('activities').select('id,name,sport_type,start_local,distance,moving_time,avg_speed,avg_hr,max_hr').gte('start_date', addD(new Date(), -366).toISOString()).order('start_date', { ascending: false }).limit(1500);
  setG({ acts365: all || [] });
  const start = addD(monday(new Date()), -42);
  const { data: acts } = await sb.from('activities').select('*').gte('start_date', start.toISOString()).order('start_date', { ascending: false }).limit(400);
  if (!acts || !acts.length) { setG({ data: null }); return; }
  const weeks = {}, daily = {};
  acts.forEach(a => {
    const dk = (a.start_local || '').slice(0, 10), w = dkey(monday(new Date(dk + 'T12:00'))), g = grp(a.sport_type || '');
    weeks[w] = weeks[w] || { swim: 0, bike: 0, run: 0, oth: 0, n: 0 }; weeks[w][g] += (a.moving_time || 0) / 3600; weeks[w].n++;
    // charge estimée : effort relatif Strava si dispo, sinon durée × intensité (FC moyenne)
    const ld = a.suffer_score != null ? a.suffer_score : Math.round((a.moving_time || 0) / 60 * (a.avg_hr ? Math.max(.5, Math.min(1.6, (a.avg_hr - 100) / 50)) : .8));
    daily[dk] = daily[dk] || { load: 0, h: 0 }; daily[dk].load += ld; daily[dk].h += (a.moving_time || 0) / 3600;
  });
  const recent = acts.slice(0, 14).map(a => ({ date: a.start_local, sport: a.sport_type, nom: a.name, km: +((a.distance || 0) / 1000).toFixed(1), min: Math.round((a.moving_time || 0) / 60), fc: a.avg_hr, watts: a.avg_watts }));
  const a0 = acts[0];
  setG({ data: { weeks, daily, recent, n: acts.length, last: { nom: a0.name, sport: a0.sport_type, date: a0.start_local, km: (a0.distance || 0) / 1000, dplus: a0.elevation || 0, sec: a0.moving_time || 0, v: a0.avg_speed || 0, pr: a0.pr_count || 0 } } });
}
async function stravaStatus() { try { setG({ strava: await fn('strava-connect', { method: 'GET' }) }); } catch (e) { setG({ strava: { connected: false, error: e.message } }); } }
async function syncStrava(silent) {
  if (!strava?.connected) return;
  try {
    // Le serveur importe 100 activités par appel (limite de calcul de l'offre gratuite) : on enchaîne les pages.
    let r, n = 0, page = 1;
    do { r = await fn('strava-sync', { body: { page } }); n += r.count || 0; page++; } while (r.more && page <= 15);
    await loadActivities(); await stravaStatus(); if (!silent) toast(n + ' activités lues sur Strava.');
  }
  catch (e) { if (e.code !== 'limite_strava') logError('synchro Strava', e); if (!silent) toast(msgErreur(e, 'Strava')); }
}
async function connectStrava(force) {
  try { const r = await fn('strava-connect', { method: 'GET', query: Object.assign({ action: 'url', redirect: APP_URL }, force ? { force: '1' } : {}) }); location.href = r.url; }
  catch (e) { toast(msgErreur(e, 'Strava')); }
}
async function handleStravaReturn() {
  const q = new URLSearchParams(location.search);
  if (q.get('state') !== 'strava') return;
  const code = q.get('code'), err = q.get('error');
  history.replaceState(null, '', location.pathname + location.hash);
  if (err || !code) { toast('Connexion Strava annulée.'); return; }
  try { await fn('strava-connect', { body: { code } }); await stravaStatus(); toast('Strava connecté. Import des activités…'); await syncStrava(false); }
  catch (e) { toast(msgErreur(e, 'Strava')); }
}
$('#syncBtn').onclick = async () => { $('#syncBtn').disabled = true; await syncStrava(false); $('#syncBtn').disabled = false; renderAll(); };
function drawBars() {
  if (!data || !data.weeks) { $('#bars').innerHTML = strava?.connected ? emptyState('Aucune activité sur 6 semaines dans Strava. Vérifie que ta montre (Garmin Connect, COROS…) envoie bien ses séances à Strava, puis synchronise.') : strava?.error ? emptyState('Statut Strava illisible : ' + esc(msgErreur({ message: strava.error }))) : emptyState('Strava n\'est pas relié : Garmin, COROS ou Samsung y envoient tes séances, et l\'appli les lit toute seule.', 'strava', 'Connecter Strava'); $('#syncInfo').textContent = ''; return; }
  const ks = Object.keys(data.weeks).sort(), mx = Math.max(1, ...ks.map(k => { const w = data.weeks[k]; return w.swim + w.bike + w.run + w.oth; }));
  $('#bars').innerHTML = ks.map(k => { const w = data.weeks[k], t = w.swim + w.bike + w.run + w.oth, dt = new Date(k + 'T12:00'); return `<div class="wk"><span class="mut">${dt.getDate()}/${dt.getMonth() + 1}</span><div class="stackbar" style="width:${t / mx * 100}%">${['swim', 'bike', 'run', 'oth'].map(g => `<i style="width:${t ? w[g] / t * 100 : 0}%;background:var(--${g})"></i>`).join('')}</div><span style="text-align:right">${t.toFixed(1)} h</span></div>`; }).join('');
  $('#syncInfo').textContent = strava?.last_sync ? 'Dernière synchro Strava : ' + new Date(strava.last_sync).toLocaleString('fr-FR') : '';
}

/* ---------- charge ---------- */
function loadStats() {
  const d = data && data.daily; if (!d) return null;
  let atl = 0, ctl = 0; const ser = []; const t0 = addD(new Date(), -41);
  for (let i = 0; i < 42; i++) { const k = dkey(addD(t0, i)), l = (d[k] && d[k].load) || 0; atl += (l - atl) / 7; ctl += (l - ctl) / 42; ser.push(l); }
  let h7 = 0; for (let i = 0; i < 7; i++) { const k = dkey(addD(new Date(), -i)); h7 += (d[k] && d[k].h) || 0; }
  return { atl: Math.round(atl), ctl: Math.round(ctl), tsb: Math.round(ctl - atl), h7, ser };
}
function drawLoad() {
  const L = loadStats();
  if (!L) { $('#loadTiles').innerHTML = `<div style="grid-column:1/-1">${strava?.connected ? emptyState('Pas encore assez d\'activités Strava pour calculer ta charge (42 jours).') : emptyState('Strava n\'est pas relié : Garmin, COROS ou Samsung y envoient tes séances, et l\'appli les lit toute seule.', 'strava', 'Connecter Strava')}</div>`; $('#spark').innerHTML = ''; $('#loadNote').textContent = ''; return; }
  const t = [['Volume 7 j', fmtH(L.h7), ''], ['Fatigue', L.atl, 'ATL'], ['Forme de fond', L.ctl, 'CTL'], ['Fraîcheur', (L.tsb > 0 ? '+' : '') + L.tsb, 'TSB']];
  $('#loadTiles').innerHTML = t.map(([l, v, u]) => `<div><span class="mono">${esc(l)}</span><span class="v">${esc(v)}${u ? `<small>${esc(u)}</small>` : ''}</span></div>`).join('');
  $('#loadNote').textContent = (L.tsb < -15 ? 'Fatigue élevée : garde des séances faciles.' : L.tsb > 10 ? 'Tu es frais : bon moment pour une séance clé ou une course.' : 'Charge équilibrée.') + ' Estimation à partir de l\'effort relatif Strava (ou de la FC) sur 42 jours.';
  const sv = $('#spark'), W = sv.clientWidth || 320, H = 56, mx = Math.max(1, ...L.ser), bw = W / L.ser.length;
  sv.setAttribute('viewBox', `0 0 ${W} ${H}`);
  sv.innerHTML = L.ser.map((v, i) => `<rect x="${(i * bw + 1).toFixed(1)}" y="${(H - v / mx * (H - 4)).toFixed(1)}" width="${Math.max(1, bw - 2).toFixed(1)}" height="${(v / mx * (H - 4)).toFixed(1)}" rx="1.5" fill="${i >= 35 ? 'var(--terra)' : 'var(--sage)'}" opacity="${v ? 1 : .25}"/>`).join('');
}
function drawLast() {
  const a = data && data.last; $('#lastCard').hidden = !a; if (!a) return;
  const dt = new Date(a.date); const run = /Run|Walk|Hike/.test(a.sport || '');
  $('#lastMeta').textContent = 'Dernière activité · ' + dt.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'short' });
  $('#lastName').textContent = a.nom || a.sport; $('#lastPr').hidden = !a.pr;
  const pace = a.v ? (run ? (() => { const sk = 1000 / a.v; return Math.floor(sk / 60) + ':' + p2(Math.round(sk % 60)) + ' /km'; })() : /Swim/.test(a.sport) ? (() => { const sk = 100 / a.v; return Math.floor(sk / 60) + ':' + p2(Math.round(sk % 60)) + ' /100m'; })() : (a.v * 3.6).toFixed(1) + ' km/h') : '–';
  const t = [['Distance', a.km.toFixed(1), 'km'], ['Dénivelé', Math.round(a.dplus), 'm'], ['Durée', Math.floor(a.sec / 3600) + ':' + p2(Math.floor(a.sec % 3600 / 60)), ''], [run ? 'Allure' : 'Vitesse', pace, '']];
  $('#lastTiles').innerHTML = t.map(([l, v, u]) => `<div><span class="mono">${esc(l)}</span><span class="v">${esc(v)}${u ? `<small>${esc(u)}</small>` : ''}</span></div>`).join('');
}

export { connectStrava, drawBars, drawLast, drawLoad, grp, handleStravaReturn, loadActivities, loadStats, stravaStatus, syncStrava };
