// Rendu global (renderAll), écran Aujourd'hui, synchro automatique.
import { bindRaceMode, examModeHTML, raceModeHTML } from './course.js';
import { findRaces } from '../coach.js';
import { isNative } from '../health.js';
import { getWeather } from '../weather.js';
import { drawAccess, pushSummary } from './admin.js';
import { ST_LBL, allEvents, dayInfo, drawAgendaCal, drawAgendaList, evRow, hasAgenda, syncCalendars, weekStatus } from './agenda.js';
import { drawProps } from './coach.js';
import { S, meteo, setG, strava, user } from './core.js';
import { busy } from './demarrage.js';
import { drawCheckin, drawHealth, drawRing, formeDuJour, nativeHealthSync } from './forme.js';
import { refreshOnbSrc } from './onboarding.js';
import { drawPlan } from './plan.js';
import { addIcsDialog, drawProfile, drawSources } from './profil.js';
import { drawRappels, planReminders } from './rappels.js';
import { connectStrava, drawBars, drawLast, drawLoad, syncStrava } from './strava.js';
import { $, ago, emptyState, esc, today } from './util.js';

/* ---------- rendu ---------- */
function drawToday() {
  const p = S.profile || {}, now = new Date();
  $('#helloT').textContent = p.prenom ? 'Salut ' + p.prenom : 'Aujourd\'hui'; $('#helloD').textContent = now.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
  const L = allEvents(), inf = dayInfo(now, L), nx = L.find(e => e.x && e.s > Date.now());
  $('#helloS').textContent = (inf.examens.length ? 'Jour d\'examen, on reste léger. ' : inf.veille_examen.length ? 'Veille d\'examen : rien de dur. ' : inf.charge === 'chargée' ? 'Grosse journée de cours. ' : '') + (nx ? 'Prochain examen ou compétition : ' + nx.t + ' le ' + new Date(nx.s).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' }) + '.' : '');
  const races = findRaces(L, p).map(r => ({ ...r, j: Math.round((new Date(r.date + 'T00:00') - new Date(today() + 'T00:00')) / 864e5) }));
  $('#raceCard').hidden = !races.length;
  $('#raceBox').innerHTML = raceModeHTML(races[0]) + races.slice(raceModeHTML(races[0]) ? 1 : 0, 3).map(r => `<div class="race"><b class="j">${r.j === 0 ? 'Jour J' : r.j === 1 ? 'Demain' : 'J-' + r.j}</b><span>${esc(r.titre)}<br><span class="small mut">${esc(new Date(r.date + 'T12:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }))}${r.heure ? ' · ' + esc(r.heure) : ''}</span></span></div>`).join('');
  bindRaceMode(races[0]);
  const exH = examModeHTML(L); $('#examCard').hidden = !exH; $('#examBox').innerHTML = exH;
  const f = formeDuJour(), sc = f.score;
  $('#homeForme').innerHTML = sc == null ? '<span class="small mut">Pas encore de données de forme aujourd\'hui. <a href="#suivi">Renseigne ton ressenti</a>.</span>' : `<b>${sc}/100</b> · ${sc >= 70 ? 'feu vert pour la séance prévue' : sc >= 45 ? 'séance prévue, sans forcer' : 'journée à alléger : très facile ou repos'}`;
  $('#todayEv').innerHTML = (S.cal?.errs?.length ? `<p class="err small">Agenda pas lu : ${esc(S.cal.errs.join(' · '))}</p>` : '') + (inf.ev.length ? inf.ev.map(evRow).join('') : hasAgenda() ? '<p class="small mut">Rien dans ton agenda aujourd\'hui.</p>' : emptyState('Aucun agenda relié : l\'appli ne voit ni tes cours ni tes examens, donc elle ne peut pas alléger les jours chargés.', 'agenda', 'Relier mon agenda'));
  const tsl = weekStatus(0).filter(x => x.date === today());
  if (tsl.length) $('#todayEv').innerHTML += tsl.map(x => { const [l, c] = ST_LBL[x.final]; return `<div class="ev"><time>${esc(x.slot.s)}–${esc(x.slot.e)}</time><span>${esc(x.slot.t)} <span class="badge ${c}">${l}</span><br><span class="small mut">${esc(x.why)}</span></span></div>`; }).join('');
}
let syncing = false;
function drawPill() {
  const t = Math.max(S.cal?.at || 0, strava?.last_sync ? new Date(strava.last_sync).getTime() : 0);
  $('#syncPill').classList.toggle('off', !navigator.onLine);
  $('#syncTxt').textContent = syncing ? 'Synchro…' : !navigator.onLine ? 'Hors ligne' : t ? 'Synchro ' + ago(t) : 'À synchroniser';
}
function toast(m) { $('#ciMsg').textContent = ''; const el = document.createElement('div'); el.textContent = m; el.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);bottom:calc(84px + env(safe-area-inset-bottom,0px));background:#1d2422;color:#f3eee4;padding:10px 16px;border-radius:10px;z-index:50;max-width:90vw;font-size:14px;box-shadow:0 4px 16px rgba(0,0,0,.2)'; document.body.appendChild(el); setTimeout(() => el.remove(), 4500); }
function renderAll() { drawProps(); drawAgendaCal(); drawAgendaList(); drawProfile(); drawSources(); drawCheckin(); drawRing(); drawHealth(); drawBars(); drawPlan(); drawToday(); drawLoad(); drawLast(); drawPill(); drawAccess(); refreshOnbSrc(); drawRappels(); }

async function loadMeteo() { try { setG({ meteo: await getWeather(S.profile?.geo) }); } catch (e) { setG({ meteo: null }); } drawProps(); }
async function autoSync(force) {
  if (syncing) return; syncing = true; busy(true); drawPill(); loadMeteo();
  const STALE = 2 * 36e5, jobs = [];
  if (force || !S.cal || Date.now() - S.cal.at > 30 * 6e4) jobs.push(syncCalendars(true));
  if (strava?.connected && (force || !strava.last_sync || Date.now() - new Date(strava.last_sync).getTime() > STALE)) jobs.push(syncStrava(true));
  if (isNative()) jobs.push(nativeHealthSync(true));
  await Promise.allSettled(jobs); syncing = false; busy(false); renderAll(); pushSummary(); planReminders();
}
$('#syncPill').onclick = () => autoSync(true);
// Boutons des écrans vides
document.addEventListener('click', e => {
  const b = e.target.closest('[data-go]'); if (!b) return;
  e.preventDefault();
  if (b.dataset.go === 'strava') connectStrava();
  else if (b.dataset.go === 'agenda') addIcsDialog();
  else location.hash = '#' + b.dataset.go;
});
// Retour dans l'appli (onglet ou appli Android remise au premier plan) : relit agendas et Strava s'ils datent.
let lastVis = Date.now();
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && user && Date.now() - lastVis > 10 * 6e4) { lastVis = Date.now(); autoSync(false); } });

export { autoSync, drawPill, drawToday, lastVis, loadMeteo, renderAll, syncing, toast };
