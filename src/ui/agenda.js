// Onglet Agenda : liens iCal, contraintes, semaine type et croisement avec les cours.
import { isExam, daysToExam } from '../exams.js';
import { msgErreur } from '../errors.js';
import { fn } from '../supa.js';
import { parseICS, EXAM } from '../ics.js';
import { DAYS, tmin } from '../planner.js';
import { logError } from '../errlog.js';
import { S, save } from './core.js';
import { busy } from './demarrage.js';
import { drawToday, renderAll, toast } from './rendu.js';
import { $, addD, dkey, esc, hm, monday, p2 } from './util.js';

/* ---------- agenda : liens iCal, contraintes manuelles ---------- */
async function syncCalendars(silent) {
  const urls = (S.sources?.ics || []);
  if (!urls.length) return;
  const all = [], errs = [];
  for (const u of urls) {
    try { const r = await fn('calendar-fetch', { body: { url: u.url } }); all.push(...parseICS(r.ics, u.id)); }
    catch (e) { errs.push((u.name || 'Agenda') + ' : ' + msgErreur(e)); logError('agenda ' + (u.name || ''), e); }
  }
  await save('cal', { evs: all, at: Date.now(), errs });
  if (!silent) toast(errs.length ? errs.join(' · ') : all.length + ' événements lus.');
}
/** Au moins une source d'agenda (lien iCal, fichier importé ou contrainte saisie). */
const hasAgenda = () => !!((S.sources?.ics || []).length || (S.agenda?.files || []).length || (S.agenda?.manual || []).length);
function allEvents() {
  const a = S.agenda || {}, seen = new Set();
  return [...(a.manual || []), ...((a.files || []).flatMap(f => f.evs || [])), ...((S.cal && S.cal.evs) || [])].filter(e => { const k = e.s + '|' + e.t; if (seen.has(k)) return false; seen.add(k); return true; }).sort((x, y) => x.s - y.s);
}
const evsOn = (d, L) => { const k = dkey(d); return (L || allEvents()).filter(e => dkey(e.s) === k); };
function dayInfo(d, L) {
  const ev = evsOn(d, L), busy = ev.filter(e => !e.allDay).reduce((t, e) => t + (e.e - e.s) / 36e5, 0);
  const ex = ev.filter(isExam).map(e => e.t), exNext = evsOn(addD(d, 1), L).filter(isExam).map(e => e.t);
  const timed = ev.filter(e => !e.allDay);
  return { jour: DAYS[(new Date(d).getDay() + 6) % 7], date: dkey(d), occupe: timed.length ? hm(timed[0].s) + '-' + hm(Math.max(...timed.map(e => e.e))) + ' (' + busy.toFixed(1) + ' h)' : 'libre', charge: busy >= 6.5 ? 'chargée' : busy >= 3.5 ? 'moyenne' : 'légère', examens: ex, veille_examen: exNext, j_examen: daysToExam(d, L || allEvents()), ev };
}
function evRow(e) { return `<div class="ev${e.x ? ' exam' : ''}"><time>${e.allDay ? 'Journée' : hm(e.s) + '–' + hm(e.e)}</time><span>${esc(e.t)}${e.m === 'visio' ? ' <span class="small mut">(visio)</span>' : ''}${e.src === 'manual' ? ` <button class="btn sm" data-del="${esc(e.id)}" style="min-height:30px;padding:2px 10px;margin-left:6px">Retirer</button>` : ''}</span></div>`; }
function drawAgendaList() {
  const L = allEvents(), nx = L.filter(e => e.x && e.s > Date.now()).slice(0, 8), man = (S.agenda?.manual || []).filter(e => e.s > Date.now() - 864e5);
  let h = '';
  if (nx.length) h += `<div class="card"><h3>Examens et échéances à venir</h3>${nx.map(e => `<div class="ev exam"><time>${new Date(e.s).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}</time><span>${esc(e.t)}</span></div>`).join('')}</div>`;
  if (man.length) h += `<div class="card"><h3>Contraintes saisies</h3>${man.map(e => `<div class="ev${e.x ? ' exam' : ''}"><time>${new Date(e.s).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}</time><span>${esc(e.t)} <button class="btn sm" data-del="${esc(e.id)}" style="min-height:30px;padding:2px 10px;margin-left:6px">Retirer</button></span></div>`).join('')}</div>`;
  $('#agList').innerHTML = h;
  document.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => { const a = Object.assign({}, S.agenda); a.manual = (a.manual || []).filter(e => String(e.id) !== b.dataset.del); await save('agenda', a); renderAll(); });
}
$('#ctAdd').onclick = async () => {
  const d = $('#ctDate').value, t = $('#ctTitle').value.trim(); if (!d || !t) { toast('Indique une date et un intitulé.'); return; }
  const a = Object.assign({ manual: [] }, S.agenda || {}); const s = new Date(d + 'T08:00').getTime();
  a.manual = (a.manual || []).concat({ s, e: s + 36e5, t, x: $('#ctExam').checked || EXAM.test(t), src: 'manual', allDay: 1, id: Date.now() });
  await save('agenda', a); $('#ctTitle').value = ''; $('#ctExam').checked = false; renderAll();
};


/* ---------- semaine type + croisement avec les cours ---------- */
const HH = 40, H0 = 6, H1 = 23;
const KINDS = [['swim', 'Natation'], ['run', 'Course'], ['bike', 'Vélo'], ['renfo', 'Muscu / renfo'], ['club', 'Club / sport co'], ['autre', 'Autre engagement']];
const tstr = m => p2(Math.floor(m / 60)) + ':' + p2(m % 60);
const slots = () => S.slots || [];
const cleanT = t => t.replace(/^ESILV( \(en ligne\))? · /, '');
function slotStatus(sl, date, L) {
  const d0 = new Date(date); d0.setHours(0, 0, 0, 0);
  const s = d0.getTime() + tmin(sl.s) * 6e4, e = d0.getTime() + tmin(sl.e) * 6e4;
  const ev = evsOn(d0, L).filter(x => !x.allDay && !/^(mon coach|séance)/i.test(x.t) && x.t.trim().toLowerCase() !== (sl.t || '').trim().toLowerCase());
  const te = +sl.te || 45, th = +sl.th || 15;
  const lab = x => cleanT(x.t) + (x.m === 'visio' ? ' (visio)' : '') + ' ' + hm(x.s) + '-' + hm(x.e);
  let st = 'oui', why = 'Aucun cours ne gêne.';
  const ov = ev.find(x => x.s < e && x.e > s);
  if (ov) { st = 'non'; why = 'Pendant : ' + lab(ov) + '.'; }
  else {
    const bef = ev.filter(x => x.e <= s).sort((a, b) => b.e - a.e)[0], aft = ev.filter(x => x.s >= e).sort((a, b) => a.s - b.s)[0];
    if (bef) {
      const gap = (s - bef.e) / 6e4;
      if (bef.m === 'visio') { if (gap < th) { st = 'maybe'; why = 'Cours en visio jusqu\'à ' + hm(bef.e) + ', il faut ~' + th + ' min depuis chez toi : à toi de voir.'; } }
      else if (gap < te - 15) { st = 'non'; why = 'Cours en présentiel jusqu\'à ' + hm(bef.e) + ' : il faut ~' + te + ' min de trajet, tu n\'as que ' + Math.max(0, Math.round(gap)) + ' min.'; }
      else if (gap < te) { st = 'maybe'; why = 'Juste : cours jusqu\'à ' + hm(bef.e) + ', ~' + te + ' min de trajet pour ' + Math.round(gap) + ' min dispo.'; }
    }
    if (st === 'oui' && aft) { const gap = (aft.s - e) / 6e4, need = aft.m === 'visio' ? th : te; if (gap < need) { st = 'maybe'; why = 'Cours ' + lab(aft) + ' juste après : ' + Math.round(gap) + ' min pour ~' + need + ' min de trajet.'; } }
  }
  const dd = dayInfo(d0, L);
  if (st !== 'non' && (dd.examens.length || dd.veille_examen.length) && sl.k !== 'autre') { if (st === 'oui') st = 'maybe'; why += (dd.examens.length ? ' Jour d\'examen' : ' Veille d\'examen') + ' : version facile seulement.'; }
  return { st, why, s, e };
}
function weekStatus(off) {
  const m = addD(monday(new Date()), 7 * off), wk = dkey(m), L = allEvents(), cf = (S.conf || {})[wk] || {};
  return slots().map(sl => {
    const date = addD(m, sl.d), r = slotStatus(sl, date, L), c = cf[sl.id];
    return Object.assign(r, { slot: sl, date: dkey(date), wk, conf: c, final: c === 'oui' ? 'confirmé' : c === 'non' ? 'annulé' : r.st === 'maybe' ? 'peut-être' : r.st });
  }).sort((a, b) => a.s - b.s);
}
let calView = 'type';
const setCalView = v => { calView = v; };
function drawCal(host, view) {
  const off = view === 'type' ? null : +view, m = addD(monday(new Date()), 7 * (off || 0)), L = allEvents(), td = dkey(new Date());
  const hours = []; for (let h = H0; h < H1; h++) hours.push(h);
  const ws = off == null ? null : weekStatus(off);
  let cols = '';
  for (let d = 0; d < 7; d++) {
    const date = addD(m, d); let inner = '';
    if (off != null) evsOn(date, L).filter(x => !x.allDay).forEach(x => {
      const a = new Date(x.s), b = new Date(x.e), t0 = Math.max(H0 * 60, a.getHours() * 60 + a.getMinutes()), t1 = Math.min(H1 * 60, b.getHours() * 60 + b.getMinutes()); if (t1 <= t0) return;
      inner += `<div class="blk evb${x.m === 'visio' ? ' visio' : ''}${x.x ? ' exam' : ''}" style="top:${(t0 - H0 * 60) / 60 * HH}px;height:${Math.max(16, (t1 - t0) / 60 * HH - 2)}px"><b>${esc(cleanT(x.t))}</b>${x.m === 'visio' ? 'visio' : ''}</div>`;
    });
    slots().filter(sl => sl.d === d).forEach(sl => {
      const t0 = tmin(sl.s), t1 = tmin(sl.e); const w = ws && ws.find(x => x.slot.id === sl.id);
      const cls = w ? (w.final === 'annulé' || w.final === 'non' ? ' non' : w.final === 'peut-être' ? ' maybe' : '') : '';
      inner += `<div class="blk slot ${esc(sl.k)}${cls}" data-sl="${esc(sl.id)}" style="top:${(t0 - H0 * 60) / 60 * HH}px;height:${Math.max(18, (t1 - t0) / 60 * HH - 2)}px;left:${off != null ? '40%' : '2px'}"><b>${esc(sl.t)}</b>${esc(sl.s)}</div>`;
    });
    if (off != null && dkey(date) === td) { const n = new Date(), mm = n.getHours() * 60 + n.getMinutes(); if (mm > H0 * 60 && mm < H1 * 60) inner += `<div class="nowl" style="top:${(mm - H0 * 60) / 60 * HH}px"></div>`; }
    cols += `<div class="cold" data-d="${d}" style="--hh:${HH}px;height:${(H1 - H0) * HH}px">${inner}</div>`;
  }
  const DL = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];
  host.innerHTML = `<div class="cal"><div class="calh"><div></div>${DL.map((x, i) => { const dt = addD(m, i); return `<div class="${off != null && dkey(dt) === td ? 'td' : ''}">${x}${off != null ? `<b>${dt.getDate()}</b>` : ''}</div>`; }).join('')}</div>
   <div class="calb"><div class="calg"><div class="calt" style="height:${(H1 - H0) * HH}px">${hours.map(h => `<span style="top:${(h - H0) * HH}px">${h}h</span>`).join('')}</div>${cols}</div></div></div>`;
  const body = host.querySelector('.calb'); body.scrollTop = (Math.min(16, Math.max(H0, (slots()[0] ? tmin(slots()[0].s) / 60 - 2 : 16))) - H0) * HH;
  host.querySelectorAll('.cold').forEach(c => c.addEventListener('click', e => {
    const sl = e.target.closest('[data-sl]'); if (sl) { editSlot(slots().find(x => x.id === sl.dataset.sl), host, view); return; }
    if (e.target.closest('.blk')) return;
    const r = c.getBoundingClientRect(), mm = H0 * 60 + Math.floor((e.clientY - r.top) / HH * 2) * 30;
    editSlot({ id: '', d: +c.dataset.d, s: tstr(mm), e: tstr(Math.min(H1 * 60, mm + 60)), t: '', k: 'swim', lieu: '', te: 45, th: 15 }, host, view);
  }));
}
function editSlot(sl, host, view) {
  const isNew = !sl.id;
  $('#dlgBody').innerHTML = `<h3>${isNew ? 'Nouveau créneau' : 'Modifier le créneau'}</h3>
   <label for="slT">Intitulé</label><input id="slT" value="${esc(sl.t)}" placeholder="Ex : Natation club">
   <label>Type</label><div class="chips" id="slK">${KINDS.map(([k, l]) => `<button class="chip" data-k="${k}" aria-pressed="${sl.k === k}">${l}</button>`).join('')}</div>
   <label>Jours</label><div class="chips" id="slD">${DAYS.map((d, i) => `<button class="chip" data-d="${i}" aria-pressed="${i === sl.d}">${d.slice(0, 3)}</button>`).join('')}</div>
   <div class="row" style="margin-top:4px"><div style="flex:1"><label for="slS">Début</label><input id="slS" type="time" step="900" value="${esc(sl.s)}"></div><div style="flex:1"><label for="slE">Fin</label><input id="slE" type="time" step="900" value="${esc(sl.e)}"></div></div>
   <label for="slL">Lieu</label><input id="slL" value="${esc(sl.lieu)}" placeholder="Ex : piscine de Viroflay">
   <div class="row"><div style="flex:1"><label for="slTe">Trajet depuis l'école</label><input id="slTe" type="number" inputmode="numeric" min="0" step="5" value="${esc(sl.te)}"></div><div style="flex:1"><label for="slTh">Depuis chez toi</label><input id="slTh" type="number" inputmode="numeric" min="0" step="5" value="${esc(sl.th)}"></div></div>
   <p class="small mut">En minutes. Cours en présentiel : trajet depuis l'école. Cours en visio : trajet depuis chez toi.</p>
   <p class="err" id="slErr"></p>
   <div class="row sp" style="margin-top:8px">${isNew ? '<span></span>' : '<button class="btn danger" id="slDel">Supprimer</button>'}<button class="btn pri" id="slOk">Enregistrer</button></div>`;
  $('#dlgBody').querySelectorAll('#slK .chip').forEach(c => c.onclick = () => { $('#dlgBody').querySelectorAll('#slK .chip').forEach(x => x.setAttribute('aria-pressed', 'false')); c.setAttribute('aria-pressed', 'true'); if (!$('#slT').value) $('#slT').placeholder = c.textContent; });
  $('#dlgBody').querySelectorAll('#slD .chip').forEach(c => c.onclick = () => { if (!isNew) $('#dlgBody').querySelectorAll('#slD .chip').forEach(x => x.setAttribute('aria-pressed', 'false')); c.setAttribute('aria-pressed', isNew ? String(c.getAttribute('aria-pressed') !== 'true') : 'true'); });
  $('#dlg').showModal();
  $('#slOk').onclick = async () => {
    const k = ($('#dlgBody .chip[data-k][aria-pressed=true]') || { dataset: { k: 'autre' } }).dataset.k, days = [...$('#dlgBody').querySelectorAll('#slD .chip[aria-pressed=true]')].map(c => +c.dataset.d);
    const s = $('#slS').value, e = $('#slE').value, t = $('#slT').value.trim() || (KINDS.find(x => x[0] === k) || [, 'Créneau'])[1];
    if (!days.length || !s || !e || tmin(e) <= tmin(s)) { $('#slErr').textContent = 'Choisis au moins un jour et une fin après le début.'; return; }
    const base = { t, k, s, e, lieu: $('#slL').value.trim(), te: +$('#slTe').value || 0, th: +$('#slTh').value || 0 };
    let L = slots().slice();
    if (isNew) days.forEach((d, i) => L.push(Object.assign({ id: Date.now().toString(36) + i, d }, base)));
    else L = L.map(x => x.id === sl.id ? Object.assign({}, x, base, { d: days[0] }) : x);
    await save('slots', L); $('#dlg').close(); drawCal(host, view); if (host.id === 'calBox') drawAgendaCal();
  };
  const del = $('#slDel'); if (del) del.onclick = async () => { await save('slots', slots().filter(x => x.id !== sl.id)); $('#dlg').close(); drawCal(host, view); if (host.id === 'calBox') drawAgendaCal(); };
}
const ST_LBL = { 'oui': ['Possible', 'ok'], 'confirmé': ['Confirmé', 'ok'], 'peut-être': ['Peut-être', 'n'], 'non': ['Impossible', ''], 'annulé': ['Annulé', ''] };
function drawAgendaCal() {
  document.querySelectorAll('#v-agenda .seg button').forEach(b => b.setAttribute('aria-pressed', b.dataset.wk === calView));
  drawCal($('#calBox'), calView);
  $('#calLegend').textContent = calView === 'type' ? (slots().length ? slots().length + ' créneau(x) récurrent(s). Touche un créneau pour le modifier.' : 'Aucun créneau pour l\'instant : touche une case vide.') : 'En gris : tes cours (hachuré = visio). En couleur : tes créneaux. Barré = impossible, « ? » = peut-être, à confirmer ci-dessous.';
  const box = $('#stCard');
  if (calView === 'type' || !slots().length) { box.hidden = true; return; }
  box.hidden = false; const ws = weekStatus(+calView);
  $('#stTitle').textContent = (calView === '0' ? 'Cette semaine' : 'Semaine prochaine') + ' · ' + ws.filter(x => x.final === 'oui' || x.final === 'confirmé').length + ' sur ' + ws.length + ' faisables';
  $('#stList').innerHTML = ws.map(x => {
    const [l, c] = ST_LBL[x.final]; const d = new Date(x.s);
    return `<div class="st"><div><b>${esc(x.slot.t)}</b> <span class="small mut">${esc(DAYS[x.slot.d])} ${d.getDate()}/${d.getMonth() + 1} · ${esc(x.slot.s)}-${esc(x.slot.e)}</span></div><span class="badge ${c}">${l}</span><div class="why">${esc(x.why)}</div>
    ${x.st !== 'non' ? `<div class="row" style="grid-column:1/-1"><button class="btn sm${x.conf === 'oui' ? ' pri' : ''}" data-cf="oui" data-id="${esc(x.slot.id)}" data-wk="${esc(x.wk)}">J'y vais</button><button class="btn sm${x.conf === 'non' ? ' pri' : ''}" data-cf="non" data-id="${esc(x.slot.id)}" data-wk="${esc(x.wk)}">Je n'y vais pas</button></div>` : ''}</div>`;
  }).join('');
  $('#stList').querySelectorAll('[data-cf]').forEach(b => b.onclick = async () => { const c = Object.assign({}, S.conf || {}); const w = Object.assign({}, c[b.dataset.wk] || {}); if (w[b.dataset.id] === b.dataset.cf) delete w[b.dataset.id]; else w[b.dataset.id] = b.dataset.cf; c[b.dataset.wk] = w; await save('conf', c); drawAgendaCal(); drawToday(); });
}
document.querySelectorAll('#v-agenda .seg button').forEach(b => b.onclick = () => { calView = b.dataset.wk; drawAgendaCal(); });

export { hasAgenda, setCalView, H0, H1, HH, KINDS, ST_LBL, allEvents, calView, cleanT, dayInfo, drawAgendaCal, drawAgendaList, drawCal, editSlot, evRow, evsOn, slotStatus, slots, syncCalendars, tstr, weekStatus };
