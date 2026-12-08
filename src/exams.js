// Mode partiels : repère les examens (pas les courses) et la période de partiels qui arrive.
// Règles appliquées par le plan et la séance du jour : rien de dur la veille ni le jour même,
// séances courtes (≤ 60 min) les 3 jours d'avant, repos le jour de l'examen, semaine allégée s'il y en a plusieurs.
import { findRaces } from './coach.js';

const p2 = n => String(n).padStart(2, '0');
const dk = t => { const d = new Date(t); return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()); };

/** Un examen (partiel, DS, soutenance…) mais pas une course, même si le titre contient « course ». */
export const isExam = e => !!e?.x && !findRaces([e], {}, e.s).length;

/**
 * Prochaine période de partiels dans `horizon` jours : examens à moins de 3 jours d'écart regroupés.
 * @returns { debut, fin, jours: [{ date, titres }], dans } ou null
 */
export function examPeriod(events, now = Date.now(), horizon = 14) {
  const t0 = new Date(now); t0.setHours(0, 0, 0, 0);
  const byDay = {};
  (events || []).filter(isExam).forEach(e => { if (e.s >= t0.getTime() && e.s < t0.getTime() + horizon * 864e5) (byDay[dk(e.s)] ||= []).push(e.t.replace(/^🎓\s*/, '')); });
  const ds = Object.keys(byDay).sort();
  if (!ds.length) return null;
  const jours = [{ date: ds[0], titres: byDay[ds[0]] }];
  for (const d of ds.slice(1)) { const gap = (new Date(d + 'T12:00') - new Date(jours[jours.length - 1].date + 'T12:00')) / 864e5; if (gap > 3) break; jours.push({ date: d, titres: byDay[d] }); }
  return { debut: jours[0].date, fin: jours[jours.length - 1].date, jours, dans: Math.round((new Date(jours[0].date + 'T12:00') - new Date(dk(now) + 'T12:00')) / 864e5) };
}

/** Jours avant le prochain examen (1 à 3), sinon null. */
export function daysToExam(date, events) {
  const d0 = new Date(date); d0.setHours(12, 0, 0, 0);
  for (let k = 1; k <= 3; k++) { const key = dk(d0.getTime() + k * 864e5); if ((events || []).some(e => isExam(e) && dk(e.s) === key)) return k; }
  return null;
}
