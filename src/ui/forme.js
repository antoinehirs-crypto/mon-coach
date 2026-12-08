// Forme du jour : sommeil/VFC (Health Connect), check-in, score /100.
import { msgErreur } from '../errors.js';
import { sb } from '../supa.js';
import { isNative, healthAvailable, connectHealth, syncHealth, readExtras, openHealthSettings, healthDenied } from '../health.js';
import { logError } from '../errlog.js';
import { pushSummary } from './admin.js';
import { S, health, save, setG, user } from './core.js';
import { healthHowDialog } from './profil.js';
import { renderAll, toast } from './rendu.js';
import { loadStats } from './strava.js';
import { $, addD, ago, dkey, esc, fmtH, today } from './util.js';

/* ---------- sommeil / VFC ---------- */
async function loadHealth() {
  const { data: rows } = await sb.from('health_daily').select('*').gte('date', dkey(addD(new Date(), -30))).order('date', { ascending: false });
  setG({ health: rows || [] });
}
const hToday = () => health.find(h => h.date === today()) || null;
function hrvBase() { const v = health.filter(h => h.hrv_ms && h.date !== today()).slice(0, 7).map(h => h.hrv_ms); return v.length >= 3 ? v.reduce((a, b) => a + b, 0) / v.length : null; }
function drawHealth() {
  const h = hToday(), b = hrvBase(), last = health[0];
  $('#hlBadge').textContent = h ? (h.source === 'health_connect' ? 'Health Connect' : h.source === 'iphone' ? 'Apple Santé' : h.source || 'Auto') : 'Saisie';
  $('#hlBadge').className = 'badge ' + (h ? 'ok' : 'n');
  const sl = h?.sleep_min ?? (S.checkin?.date === today() && S.checkin.sommeil ? S.checkin.sommeil * 60 : null);
  const t = [['Sommeil', sl ? fmtH(sl / 60) : '–', ''], ['Profond + REM', h && (h.deep_min || h.rem_min) ? fmtH(((h.deep_min || 0) + (h.rem_min || 0)) / 60) : '–', ''], ['VFC', h?.hrv_ms ? Math.round(h.hrv_ms) : '–', h?.hrv_ms ? 'ms' : ''], ['FC repos', h?.resting_hr ? Math.round(h.resting_hr) : '–', h?.resting_hr ? 'bpm' : '']];
  $('#hlTiles').innerHTML = t.map(([l, v, u]) => `<div><span class="mono">${esc(l)}</span><span class="v">${esc(v)}${u ? `<small>${esc(u)}</small>` : ''}</span></div>`).join('');
  let note = '';
  if (h?.hrv_ms && b) { const d = (h.hrv_ms - b) / b * 100; note = `VFC ${d >= 0 ? '+' : ''}${Math.round(d)} % vs ta moyenne 7 j. ` + (d < -12 ? 'Récupération incomplète : allège aujourd\'hui.' : d > 8 ? 'Bien récupéré.' : 'Dans ta normale.'); }
  else if (!h) note = last ? `Rien pour la nuit dernière dans Health Connect (dernière nuit reçue le ${new Date(last.date).toLocaleDateString('fr-FR')}${S.auto?.hc?.src?.sleep ? ', ' + S.auto.hc.src.sleep : ''}). Si tu portais une montre qui n'écrit pas son sommeil dans Health Connect, tape tes heures dans « Ressenti » : la forme s'en sert aussitôt.` : 'Pas encore de données de sommeil automatiques : voir Profil → Sources. En attendant, le check-in suffit.';
  const hc = S.auto?.hc, f = formeDuJour();
  const srcTxt = hc?.src && (hc.src.sleep || hc.src.hrv || hc.src.rhr) ? `Sources : sommeil ${hc.src.sleep || '–'} · VFC ${hc.src.hrv || '–'} · FC repos ${hc.src.rhr || '–'}. Lu il y a ${ago(hc.at)}.` : '';
  const why = f.parts.length ? '<div class="small" style="margin-top:8px">' + f.parts.map(p => `<div class="row sp"><span>${esc(p[0])} <span class="mut">${esc(p[2])}</span></span><b>${p[1]}</b></div>`).join('') + '</div>' : '';
  $('#hlNote').innerHTML = (f.score != null ? `<b>Forme du jour : ${f.score}/100</b>, calculée toute seule. ` : '') + esc(note) + (srcTxt ? '<br>' + esc(srcTxt) : '') + why;
  // Bouton bien visible pour relier le sommeil
  const fresh = h && h.source === 'health_connect';
  if (isNative()) {
    const den = (hc?.denied || []).filter(t => ['sleep', 'heartRate', 'heartRateVariability', 'restingHeartRate'].includes(t));
    const empty = hc && !hc.counts?.sleep;
    const help = den.length || empty ? `<div class="tip" style="margin-top:0">${den.length ? `<b>Autorisations manquantes</b> : ${esc(den.map(t => ({ sleep: 'sommeil', heartRate: 'fréquence cardiaque', heartRateVariability: 'VFC', restingHeartRate: 'FC au repos' }[t])).join(', '))}. <a href="#" id="hlSet">Ouvrir Health Connect</a> → Applis → Mon Coach → tout autoriser.<br>` : ''}${empty ? `<b>Aucune nuit dans Health Connect.</b> Il faut que ta montre y écrive :<br>• <b>Samsung</b> : Samsung Health → ⋮ → Paramètres → Health Connect → autorise Samsung Health à <i>écrire</i> le sommeil et la fréquence cardiaque.<br>• <b>COROS</b> : appli COROS → Profil → Paramètres → Applis tierces → Health Connect → active.<br>Puis reviens ici : la lecture se fait toute seule à chaque ouverture.` : ''}</div>` : '';
    $('#hlAct').innerHTML = help + `<button class="btn ${fresh ? '' : 'pri'} full" id="hlBtn">${fresh ? 'Relire Health Connect' : 'Connecter Health Connect (sommeil, VFC, FC repos, poids)'}</button>`;
    $('#hlBtn').onclick = async () => { $('#hlBtn').disabled = true; await nativeHealthSync(false); renderAll(); };
    const hs = $('#hlSet'); if (hs) hs.onclick = e => { e.preventDefault(); openHealthSettings(); };
  } else if (!h) {
    $('#hlAct').innerHTML = '<button class="btn full" id="hlBtn">Relier mon sommeil automatiquement</button>';
    $('#hlBtn').onclick = healthHowDialog;
  } else $('#hlAct').innerHTML = '';
  $('#hlAct').insertAdjacentHTML('beforeend', `<details style="margin-top:10px"><summary class="small mut">Diagnostic</summary><pre class="wk">${esc(diagText())}</pre><button class="btn sm" id="hlCopy">Copier le diagnostic</button></details>`);
  $('#hlCopy').onclick = async () => { try { await navigator.clipboard.writeText(diagText()); toast('Diagnostic copié : colle-le dans le chat.'); } catch (e) { toast('Copie impossible : fais une capture.'); } };
}
function diagText() {
  const hc = S.auto?.hc || {}, h = hToday(), f = formeDuJour();
  return [`Version du site : ${__BUILD__}`, `Appli Android : ${isNative() ? 'oui' : 'non (navigateur)'}`,
    `Dernière lecture Health Connect : ${hc.at ? new Date(hc.at).toLocaleString('fr-FR') : 'jamais'}`,
    `Autorisations refusées : ${hc.denied == null ? 'inconnu' : hc.denied.length ? hc.denied.join(', ') : 'aucune'}`,
    `Trouvé sur 14 j : sommeil ${hc.counts?.sleep ?? '?'} · VFC ${hc.counts?.hrv ?? '?'} · FC repos ${hc.counts?.rhr ?? '?'} · FC (4 j) ${hc.counts?.hr ?? '?'}`,
    `Sources : sommeil ${hc.src?.sleep || '–'} · VFC ${hc.src?.hrv || '–'} · FC repos ${hc.src?.rhr || '–'}`,
    `Jours enregistrés : ${hc.n ?? '?'}${hc.err ? ' · ERREUR : ' + hc.err : ''}`,
    `Données serveur : ${health.length} jours, dernier ${health[0]?.date || '–'} · aujourd'hui ${h ? JSON.stringify({ sommeil: h.sleep_min, vfc: h.hrv_ms, fcr: h.resting_hr }) : 'rien'}`,
    `Forme : ${f.score ?? '–'} (${f.parts.map(p => p[0] + ' ' + p[1]).join(', ') || 'aucune donnée'})`].join('\n');
}
async function nativeHealthSync(silent) {
  if (!isNative()) return;
  try {
    const av = await healthAvailable(); if (!av.available) { if (!silent) toast('Health Connect n\'est pas disponible sur ce téléphone.'); return; }
    // demande l'accès (une fois en auto, ou à chaque clic) : sommeil, VFC, FC repos, poids, VO2max
    // Autorisations : redemandées si l'une manque (au clic, ou une fois par jour en automatique)
    let denied = await healthDenied();
    const core = ['sleep', 'heartRate', 'heartRateVariability', 'restingHeartRate'];
    const missing = denied == null || denied.some(t => core.includes(t));
    if (!silent || (missing && S.auto?.permAsk !== today())) {
      await connectHealth(); denied = await healthDenied();
      await save('auto', Object.assign({}, S.auto, { perm2: true, permAsk: today() }));
    }
    let r, err = null;
    try { r = await syncHealth(user.id); } catch (e) { err = e.message || String(e); logError('Health Connect', e); r = { n: 0, src: {}, counts: {} }; }
    await loadHealth();
    const ex = await readExtras().catch(() => ({}));
    await save('auto', Object.assign({}, S.auto, ex, { at: Date.now(), hc: { at: Date.now(), src: r.src, counts: r.counts, denied, err, n: r.n } }));
    if (err) throw new Error(err);
    if (!silent) toast(r.n ? `${r.n} jours lus dans Health Connect${r.src.sleep ? ' (sommeil : ' + r.src.sleep + ')' : ''}.` : 'Rien trouvé dans Health Connect : regarde les étapes sous « Nuit et récupération ».');
  } catch (e) { if (!silent) toast(msgErreur(e, 'Health Connect')); }
}

/* ---------- check-in ---------- */
const CI = [['sommeil', 'Heures de sommeil', null], ['qualite', 'Qualité du sommeil', ['Très mauvaise', 'Excellente']], ['fatigue', 'Fatigue', ['Aucune', 'Épuisé']], ['courbatures', 'Courbatures', ['Aucune', 'Fortes']], ['stress', 'Charge cours / travail', ['Calme', 'Rush']], ['motivation', 'Motivation', ['Nulle', 'À fond']]];
function drawCheckin() {
  const c = (S.checkin && S.checkin.date === today()) ? S.checkin : {}, h = hToday();
  const autoSleep = h?.sleep_min ? Math.round(h.sleep_min / 30) / 2 : '';
  $('#checkin').innerHTML = CI.map(([k, l, o]) => o ? `<label>${esc(l)}</label><div class="scale">${[1, 2, 3, 4, 5].map(n => `<button class="chip" data-ci="${k}" data-n="${n}" aria-pressed="${c[k] == n}" aria-label="${esc(l)} ${n} sur 5">${n}</button>`).join('')}</div><div class="small mut row sp"><span>${esc(o[0])}</span><span>${esc(o[1])}</span></div>` : `<label for="ci_${k}">${esc(l)}${autoSleep && c[k] == null ? ' <span class="badge ok">auto</span>' : ''}</label><input id="ci_${k}" type="number" inputmode="decimal" step="0.5" min="0" max="14" value="${esc(c[k] ?? autoSleep)}">`).join('');
  $('#checkin').querySelectorAll('[data-ci]').forEach(b => b.onclick = () => { $('#checkin').querySelectorAll(`[data-ci="${b.dataset.ci}"]`).forEach(x => x.setAttribute('aria-pressed', 'false')); b.setAttribute('aria-pressed', 'true'); });
}
/**
 * Forme du jour /100, automatique : sommeil (durée + phases), VFC et FC repos vs ta moyenne, fraîcheur d'entraînement.
 * Le check-in (facultatif) vient s'ajouter s'il est rempli. Retourne { score, parts:[[nom, note/100, détail]] }.
 */
function formeDuJour() {
  const c = S.checkin && S.checkin.date === today() ? S.checkin : null, h = hToday(), parts = [];
  const sleepMin = c?.sommeil ? +c.sommeil * 60 : h?.sleep_min || null;
  if (sleepMin) {
    let sc = Math.min(100, Math.max(0, (sleepMin / 60 - 4.5) / (8 - 4.5) * 100));
    const ph = h && (h.deep_min || h.rem_min) && h.sleep_min ? ((h.deep_min || 0) + (h.rem_min || 0)) / h.sleep_min : null;
    if (ph != null) sc = sc * 0.75 + Math.min(100, ph / 0.4 * 100) * 0.25;
    parts.push(['Sommeil', Math.round(sc), fmtH(sleepMin / 60) + (ph != null ? ' · ' + Math.round(ph * 100) + ' % profond + REM' : ''), 35]);
  }
  const b = hrvBase();
  if (h?.hrv_ms && b) { const d = (h.hrv_ms - b) / b * 100; parts.push(['VFC', Math.round(Math.max(0, Math.min(100, 65 + d * 2.5))), `${Math.round(h.hrv_ms)} ms (${d >= 0 ? '+' : ''}${Math.round(d)} % vs 7 j)`, 25]); }
  const rb = (() => { const v = health.filter(x => x.resting_hr && x.date !== today()).slice(0, 7).map(x => x.resting_hr); return v.length >= 3 ? v.reduce((a, b) => a + b, 0) / v.length : null; })();
  if (h?.resting_hr && rb) { const d = h.resting_hr - rb; parts.push(['FC repos', Math.round(Math.max(0, Math.min(100, 70 - d * 8))), `${Math.round(h.resting_hr)} bpm (${d >= 0 ? '+' : ''}${Math.round(d)} vs 7 j)`, 15]); }
  const L = loadStats();
  if (L) parts.push(['Fraîcheur', Math.round(Math.max(0, Math.min(100, 65 + L.tsb * 2))), 'TSB ' + (L.tsb > 0 ? '+' : '') + L.tsb + ' (Strava)', 15]);
  if (c && Object.keys(c).some(k => ['qualite', 'fatigue', 'courbatures', 'stress', 'motivation'].includes(k))) {
    const n = k => Number(c[k] || 3);
    const sub = ((n('qualite') - 1) / 4 * 15 + (5 - n('fatigue')) / 4 * 30 + (5 - n('courbatures')) / 4 * 20 + (5 - n('stress')) / 4 * 15 + (n('motivation') - 1) / 4 * 20);
    parts.push(['Ressenti', Math.round(sub), 'check-in du matin', 30]);
  }
  if (!parts.length) return { score: null, parts };
  const w = parts.reduce((t, p) => t + p[3], 0);
  return { score: Math.round(parts.reduce((t, p) => t + p[1] * p[3], 0) / w), parts };
}
const readiness = () => formeDuJour().score;
$('#ciSave').onclick = async () => {
  const c = { date: today(), sommeil: $('#ci_sommeil').value };
  $('#checkin').querySelectorAll('[aria-pressed=true]').forEach(b => c[b.dataset.ci] = Number(b.dataset.n));
  await save('checkin', c); const r = readiness() ?? '–';
  $('#ciMsg').textContent = 'Forme du jour : ' + r + '/100. ' + (r < 45 ? 'Journée à alléger : footing très facile ou repos.' : r < 70 ? 'Séance prévue, sans forcer.' : 'Feu vert pour la séance prévue.'); drawRing(); pushSummary();
};
function drawRing() {
  const r = readiness(), L = 2 * Math.PI * 48;
  $('#ringArc').setAttribute('stroke-dasharray', r == null ? `0 ${L}` : `${L * r / 100} ${L}`);
  $('#ringArc').setAttribute('stroke', r == null ? '#c2562b' : r >= 70 ? '#7fd1ae' : r >= 45 ? '#e8a33d' : '#c2562b');
  $('#ringTxt').textContent = r == null ? '–' : r;
}

export { CI, diagText, drawCheckin, drawHealth, drawRing, formeDuJour, hToday, hrvBase, loadHealth, nativeHealthSync, readiness };
