// Plan de la semaine : génération, affichage, propositions de séance.
import { msgErreur } from '../errors.js';
import { buildPlan, DAYS } from '../planner.js';
import { makeSession } from '../sessions.js';
import { freeWindows } from '../propose.js';
import { findRaces } from '../coach.js';
import { pushSummary } from './admin.js';
import { allEvents, dayInfo, syncCalendars, weekStatus } from './agenda.js';
import { S, acts365, data, health, save } from './core.js';
import { readiness } from './forme.js';
import { runDialog, watchBox } from './parcours.js';
import { effProfile } from './profil.js';
import { renderAll } from './rendu.js';
import { $, addD, dkey, esc, monday, p2, today } from './util.js';

/* ---------- plan ---------- */
const HARD = /seuil|vma|fraction|interval|z4|z5|tempo|intens|sprint|match|compét|sweet|lourd|css/i;
const planMin = p => (p.jours || []).reduce((t, j) => t + (j.seances || []).filter(s => s.sport !== 'repos').reduce((u, s) => u + (+s.duree_min || 0), 0), 0);
const doneMin = p => { let t = 0; (p.jours || []).forEach((j, i) => (j.seances || []).forEach((s, k) => { if (p.done && p.done[i + '_' + k]) t += (+s.duree_min || 0); })); return t; };
function loadRule() {
  const h = (S.hist || []).slice(-4), last = h[h.length - 1];
  let since = 0; for (let i = h.length - 1; i >= 0 && !h[i].allegee; i--) since++;
  const base = last ? (last.fait || last.prevu) : null;
  return { semaines_depuis_allegement: since, allegee_obligatoire: since >= 3, minutes_max: base ? Math.round(base * 1.1) : null, historique: h };
}
function ctx() {
  const m = monday(new Date()), L = allEvents();
  return {
    profil: effProfile(), checkin_du_jour: S.checkin && S.checkin.date === today() ? S.checkin : null, forme_sur_100: readiness(), sommeil_vfc_7j: health.slice(0, 7),
    strava_6_semaines: data ? data.weeks : null, dernieres_seances: data ? data.recent : null,
    agenda_semaine: [...Array(8)].map((_, i) => { const x = dayInfo(addD(m, i), L); delete x.ev; return x; }),
    examens_a_venir: L.filter(e => e.x && e.s > Date.now()).slice(0, 8).map(e => ({ date: dkey(e.s), titre: e.t })),
    charge: loadRule(), creneaux_semaine_type: weekStatus(0).map(x => ({ jour: DAYS[x.slot.d], creneau: x.slot.t, horaire: x.slot.s + '-' + x.slot.e, statut: x.final, raison: x.why })), plan_actuel: S.plan,
  };
}
$('#genBtn').onclick = async () => {
  $('#genBtn').disabled = true; $('#genErr').textContent = '';
  try {
    await syncCalendars(true);
    const start = monday(new Date()), wk = dkey(start), L = allEvents();
    if (S.plan && S.plan.semaine && S.plan.semaine !== wk) { const h = (S.hist || []).filter(x => x.semaine !== S.plan.semaine); h.push({ semaine: S.plan.semaine, prevu: planMin(S.plan), fait: doneMin(S.plan), allegee: !!S.plan.allegee }); await save('hist', h.slice(-12)); }
    const days = [...Array(7)].map((_, i) => { const x = dayInfo(addD(start, i), L); delete x.ev; return x; });
    const fixed = weekStatus(0).map(x => ({ dayIndex: x.slot.d, slot: x.slot, final: x.final }));
    const p = buildPlan({ profile: effProfile(), days, fixed, rule: loadRule(), stravaWeeks: data?.weeks, readiness: readiness(), races: findRaces(L, S.profile), acts: acts365 });
    p.semaine = wk; p.done = {}; assignTimes(p); await save('plan', p); renderAll(); pushSummary();
  } catch (e) { $('#genErr').textContent = 'Impossible de générer le plan : ' + msgErreur(e); }
  $('#genBtn').disabled = false;
};
const dayOf = (p, i) => (p.jours || []).find(x => (x.jour || '').toLowerCase() === DAYS[i].toLowerCase()) || (p.jours || [])[i] || { seances: [] };
function sesCard(p, i, k, s, inf) {
  const id = i + '_' + k, dn = p.done && p.done[id], cls = ['swim', 'bike', 'run', 'renfo', 'repos'].includes(s.sport) ? s.sport : '';
  const risk = s.sport !== 'repos' && HARD.test((s.intensite || '') + ' ' + (s.titre || '')) && inf && (inf.examens.length || inf.veille_examen.length);
  return `<div class="ses ${cls}${dn ? ' done' : ''}" data-id="${id}" ${s.sport === 'repos' ? '' : 'tabindex="0" role="button"'}><b>${esc(s.titre || 'Repos')}</b><span class="small mut">${s.sport === 'repos' ? 'Repos / récupération' : (s.quand ? esc(s.quand) + ' · ' : '') + esc(s.duree_min) + ' min · ' + esc(s.intensite)}${s.indoor ? ' · home trainer possible' : ''}</span>${risk ? '<span class="warn">Séance dure près d\'un examen : à alléger</span>' : ''}</div>`;
}
function drawPlan() {
  const p = S.plan, cur = dkey(monday(new Date()));
  $('#genBtn').textContent = p && p.semaine === cur ? 'Régénérer ma semaine' : 'Générer ma semaine';
  if (!p) { $('#week').innerHTML = ''; $('#kpis').innerHTML = ''; $('#planSum').textContent = 'Pas encore de plan. Ajoute ta semaine type et complète ton profil, puis génère ta semaine.'; $('#todaySes').innerHTML = '<p class="small mut">Pas encore de séance aujourd\'hui. <a href="#coach">Choisis-la avec ton coach</a> (3 niveaux au choix).</p>'; $('#tips').hidden = true; return; }
  const old = p.semaine !== cur;
  if (!old && !p._t) { assignTimes(p); save('plan', p); }
  $('#planTitle').textContent = old ? 'Semaine passée' : (p.titre || 'Ma semaine'); $('#planSum').textContent = (old ? 'Ce plan date de la semaine du ' + p.semaine + '. Génère la nouvelle. ' : '') + (p.resume || '');
  const pm = planMin(p), dm = doneMin(p), rp = Object.values(p.done || {}).map(d => +d.rpe).filter(Boolean);
  $('#kpis').innerHTML = `<div><span class="mono">Prévu</span><span class="v">${Math.floor(pm / 60)}h${p2(pm % 60)}</span></div><div><span class="mono">Fait</span><span class="v">${Math.floor(dm / 60)}h${p2(dm % 60)}</span></div><div><span class="mono">RPE moyen</span><span class="v">${rp.length ? (rp.reduce((a, b) => a + b, 0) / rp.length).toFixed(1) : '–'}</span></div>`;
  const L = allEvents(), start = new Date(p.semaine + 'T12:00'), td = dkey(new Date());
  $('#week').innerHTML = DAYS.map((d, i) => {
    const dt = addD(start, i), inf = dayInfo(dt, L), j = dayOf(p, i);
    return `<div class="day${dkey(dt) === td ? ' today' : ''}"><h4>${d} ${dt.getDate()}/${dt.getMonth() + 1}${inf.examens.length ? '<span class="tag ex">Examen</span>' : ''}${inf.veille_examen.length ? '<span class="tag ex">Veille d\'examen</span>' : ''}${inf.charge !== 'légère' ? `<span class="tag">Cours ${esc(inf.occupe)}</span>` : ''}</h4>${(j.seances || []).map((s, k) => sesCard(p, i, k, s, inf)).join('')}</div>`;
  }).join('');
  $('#tips').hidden = !(p.conseils || []).length; $('#tips').innerHTML = '<h3>Conseils</h3>' + (p.conseils || []).map(c => '• ' + esc(c)).join('<br>');
  const ti = (new Date().getDay() + 6) % 7;
  $('#todaySes').innerHTML = old ? '<p class="small mut">Nouvelle semaine : <a href="#coach">choisis ta séance du jour</a> ou <a href="#semaine">génère ton plan</a>.</p>' : (dayOf(p, ti).seances || []).map((s, k) => sesCard(p, ti, k, s, dayInfo(new Date(), L))).join('') || '<p class="small mut">Rien de prévu. <a href="#coach">Choisis ta séance</a>.</p>';
  document.querySelectorAll('.ses[role=button]').forEach(el => { el.onclick = () => openSes(el.dataset.id); el.onkeydown = e => { if (e.key === 'Enter') openSes(el.dataset.id); }; });
}
function openSes(id) {
  const [i, k] = id.split('_').map(Number), p = S.plan, s0 = dayOf(p, i).seances[k], dn = (p.done || {})[id] || {};
  // séance créée avant la bibliothèque chiffrée : on la reconstruit (même sport, même type, même durée)
  let s = s0;
  if (!s0.icu && !s0.fixe && ['run', 'bike', 'swim'].includes(s0.sport)) {
    const ty = s0.type || (s0.dur ? 'qualite' : /longue/i.test(s0.titre || '') ? 'long' : 'facile');
    s = Object.assign({}, makeSession(s0.sport, ty, +s0.duree_min || 45, effProfile().refs || {}, S.profile?.niveau || '', i), { quand: s0.quand, pourquoi: s0.pourquoi });
  }
  const date = addD(new Date(p.semaine + 'T12:00'), i), ind = s.indoor;
  $('#dlgBody').innerHTML = `<h3>${esc(s.titre)}</h3><p class="mut small">${esc(DAYS[i])}${s.quand ? ' · <b>' + esc(s.quand) + '</b>' : ''} · ${esc(s.duree_min)} min · ${esc(s.intensite)}${s.lieu ? ' · ' + esc(s.lieu) : ''}</p>
  ${s.icu ? '<div id="sesWatch" style="margin-bottom:10px"></div>' : ''}
  ${s.sport === 'run' ? '<button class="btn full" id="sesRun" style="margin:0 0 10px">🗺️ Parcours depuis chez moi + choix du terrain</button>' : ''}
  ${ind ? `<div class="seg" id="sesVar" style="grid-template-columns:1fr 1fr;margin:0 0 8px"><button data-v="out" aria-pressed="true">Dehors</button><button data-v="in" aria-pressed="false">Home trainer</button></div>` : ''}
  <div id="sesBody"></div><p class="small mut">${esc(s.pourquoi || '')}</p>
  <label for="rpe">Ressenti (RPE 1 à 10)</label><input id="rpe" type="number" inputmode="numeric" min="1" max="10" value="${esc(dn.rpe || '')}"><label for="cm">Commentaire</label><textarea id="cm" rows="2">${esc(dn.cm || '')}</textarea>
  <div class="row" style="margin-top:12px"><button class="btn pri" id="doneBtn">${dn.ok ? 'Mettre à jour' : 'Séance faite'}</button>${dn.ok ? '<button class="btn" id="undoBtn">Pas faite</button>' : ''}</div>`;
  const show = v => {
    const x = v === 'in' ? ind : s;
    $('#sesBody').innerHTML = `${v === 'in' ? `<p><b>${esc(ind.titre)}</b> · ${esc(ind.duree_min)} min</p>` : ''}<p style="white-space:pre-wrap;margin-top:0">${esc(x.detail)}</p>${x.conseil ? `<p class="small">${esc(x.conseil)}</p>` : ''}`;
    if (x.icu) watchBox($('#sesWatch'), { titre: x.titre, icu: x.icu, type: x.icuType || 'Run', texte: x.detail }, date);
  };
  show('out');
  const sv = $('#sesVar'); if (sv) sv.querySelectorAll('[data-v]').forEach(b => b.onclick = () => { sv.querySelectorAll('[data-v]').forEach(x => x.setAttribute('aria-pressed', x === b)); show(b.dataset.v); });
  if (!$('#dlg').open) $('#dlg').showModal();
  const sr = $('#sesRun'); if (sr) sr.onclick = () => runDialog(s, date);
  $('#doneBtn').onclick = async () => { p.done = p.done || {}; p.done[id] = { ok: true, rpe: $('#rpe').value, cm: $('#cm').value }; await save('plan', p); $('#dlg').close(); renderAll(); pushSummary(); };
  const u = $('#undoBtn'); if (u) u.onclick = async () => { delete p.done[id]; await save('plan', p); $('#dlg').close(); renderAll(); };
}
$('#dlgClose').onclick = () => $('#dlg').close();

/* ---------- propositions de séance ---------- */
/** Heure conseillée pour chaque séance : un créneau libre de l'agenda (trajets compris), le soir en semaine, le matin le week-end. */
function assignTimes(plan) {
  const m = new Date(plan.semaine + 'T00:00'), L = allEvents(), cur = monday(new Date());
  const off = Math.round((m - cur) / (7 * 864e5)), ws = off >= 0 && off <= 1 ? weekStatus(off) : [];
  const hh = x => p2(Math.floor(x / 60)) + ':' + p2(Math.round(x % 60));
  (plan.jours || []).forEach((j, i) => {
    const date = addD(m, i), inf = dayInfo(date, L), we = i >= 5;
    let wins = freeWindows({ ev: inf.ev, fixed: ws.filter(x => x.date === dkey(date)), isToday: false, nowMin: 0 });
    (j.seances || []).forEach(sx => {
      if (sx.sport === 'repos' || sx.fixe || !sx.duree_min) return;
      const d = +sx.duree_min, pref = we ? 9 * 60 + 30 : 18 * 60;
      const fit = wins.filter(w => w[1] - w[0] >= d);
      if (!fit.length) { sx.quand = ''; sx.pourquoi = (sx.pourquoi || '') + ' Pas de créneau assez long dans ton agenda ce jour-là.'; return; }
      const w = fit.find(w => w[0] <= pref && w[1] >= pref + d) || fit.find(w => w[0] >= pref) || fit[fit.length - 1];
      let st = Math.max(w[0], Math.min(pref, w[1] - d)); if (st + d > w[1]) st = w[0];
      if (!we && st < 7 * 60 && w[1] >= 12 * 60 + d) st = Math.max(w[0], 12 * 60 + 15 - Math.round(d / 2));
      sx.quand = hh(st) + '-' + hh(st + d);
      wins = wins.flatMap(x => x === w ? [[x[0], st - 30], [st + d + 30, x[1]]].filter(y => y[1] - y[0] >= 30) : [x]);
    });
  });
  plan._t = 1;
}
const planDayOf = date => { const p = S.plan; if (!p || p.semaine !== dkey(monday(date))) return null; return dayOf(p, (new Date(date).getDay() + 6) % 7).seances || []; };

export { HARD, assignTimes, ctx, dayOf, doneMin, drawPlan, loadRule, openSes, planDayOf, planMin, sesCard };
