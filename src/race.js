// Mode course : allure cible, découpage par km, affûtage et check-list de la veille.
// Tout est calculé ici, sans réseau : à partir des vraies courses Strava (loi de Riegel),
// sinon des repères du profil (allure seuil, VMA).

const p2 = n => String(n).padStart(2, '0');
export const mmss = sec => { sec = Math.round(sec); const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), s = sec % 60; return h ? h + 'h' + p2(m) + ':' + p2(s) : m + ':' + p2(s); };
const toSec = t => { const m = /^(\d+):(\d\d)$/.exec(String(t || '').trim()); return m ? +m[1] * 60 + +m[2] : null; };
const riegel = (t, d, D) => t * Math.pow(D / d, 1.06);

/** Sport principal d'une course d'après son titre. */
export function raceSport(titre = '') {
  if (/triathlon|duathlon|ironman|70\.3|swimrun/i.test(titre)) return 'tri';
  if (/vélo|velo|cyclo|granfondo|gran fondo/i.test(titre)) return 'bike';
  if (/natation|traversée|open ?water|swim/i.test(titre)) return 'swim';
  return /trail|ultra/i.test(titre) ? 'trail' : 'run';
}

/** Distance en km lue dans le titre (« 10 km d'Issy », « semi », « marathon »), sinon null. */
export function raceDistance(titre = '') {
  if (/semi/i.test(titre)) return 21.0975;
  if (/marathon/i.test(titre)) return 42.195;
  const m = /(\d+(?:[.,]\d+)?)\s?km\b/i.exec(titre);
  return m ? +m[1].replace(',', '.') : null;
}

/**
 * Temps visé sur `distKm` (course sur route).
 * Sources : courses à pied Strava des 120 derniers jours (3 à 25 km, ramenées à la distance par Riegel),
 * avec une marge si l'effort est ancien ; sinon allure seuil (≈ 1 h) ; sinon VMA (10 km ≈ 90 % VMA).
 * @returns { sec, pace, lo, hi, src } ou null
 */
export function predict({ distKm, acts = [], refs = {}, now = Date.now() }) {
  if (!distKm) return null;
  const D = distKm * 1000, cands = [];
  acts.forEach(a => {
    if (!/Run/.test(a.sport_type || '') || /Trail|Virtual/.test(a.sport_type || '')) return;
    if (!(a.distance >= 3000 && a.distance <= 25000 && a.moving_time > 0)) return;
    const v = a.distance / a.moving_time; if (v < 2.5 || v > 6.5) return;
    const age = (now - new Date(a.start_local || a.start_date).getTime()) / 864e5;
    if (!(age >= 0 && age <= 120)) return;
    // forme qui s'érode : +0,5 %/semaine au-delà de 4 semaines, plafonné à 5 %
    const decay = 1 + Math.min(0.05, Math.max(0, (age - 28) / 7 * 0.005));
    cands.push({ sec: riegel(a.moving_time, a.distance, D) * decay, src: `${a.name || 'course'} du ${new Date(a.start_local || a.start_date).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })} (${(a.distance / 1000).toFixed(1)} km en ${mmss(a.moving_time)})${decay > 1.001 ? `, +${Math.round((decay - 1) * 100)} % car elle date` : ''}`, strava: true });
  });
  // Une vraie course Strava passe avant les repères (souvent calculés à partir d'elle, ou saisis optimistes).
  const seuil = toSec(refs.seuil?.v ?? refs.seuil);
  if (seuil && !cands.length) { const d60 = 3600 / seuil * 1000; cands.push({ sec: riegel(3600, d60, D), src: `ton allure seuil ${mmss(seuil)}/km` }); }
  const vma = parseFloat(refs.vma?.v ?? refs.vma);
  if (!cands.length && vma > 8) { const v = vma * (distKm <= 5 ? 0.95 : distKm <= 10 ? 0.9 : distKm <= 21.2 ? 0.85 : 0.8) / 3.6; cands.push({ sec: D / v, src: `ta VMA ${vma} km/h` }); }
  if (!cands.length) return null;
  const best = cands.sort((a, b) => a.sec - b.sec)[0];
  return { sec: best.sec, pace: best.sec / distKm, lo: best.sec * 0.985, hi: best.sec * 1.025, src: best.src, strava: !!best.strava };
}

/** Temps de passage km par km : premier km un peu plus lent (départ groupé), le reste régulier. */
export function splits(sec, distKm) {
  const n = Math.floor(distKm), pace = sec / distKm, out = [];
  const first = pace + 4, rest = (sec - first - (distKm - n) * pace) / Math.max(1, n - 1);
  let t = 0;
  for (let k = 1; k <= n; k++) { t += k === 1 ? first : rest; out.push({ km: k, t, pace: k === 1 ? first : rest }); }
  if (distKm > n + 0.01) out.push({ km: +distKm.toFixed(2), t: sec, pace });
  return out;
}

/** Affûtage, du J-7 au lendemain : ce que fait le plan, jour par jour. */
export function taper(distKm = 10) {
  const longue = distKm >= 21;
  return [
    { j: -7, txt: longue ? 'Dernière sortie un peu longue, en endurance (60-75 min).' : 'Endurance 45-50 min, avec 4 lignes droites.' },
    { j: -5, txt: `Rappel d'allure : 3 × ${longue ? '3 km' : '1,5 km'} à l'allure cible, récup 2 min. C'est la dernière séance qui pique.` },
    { j: -4, txt: 'Endurance facile 30-40 min, ou natation / vélo très souple.' },
    { j: -3, txt: 'Footing 30 min + 4 accélérations de 20 s.' },
    { j: -2, txt: 'Repos (ou 20 min de vélo très facile).' },
    { j: -1, txt: 'Activation 20 min : footing + 3 accélérations. Sommeil et glucides.' },
    { j: 0, txt: 'Jour J : échauffement 15 min, départ prudent le premier km, puis l\'allure cible.' },
    { j: 1, txt: 'Récupération : repos ou 20-30 min très faciles (vélo, natation).' },
  ];
}

/**
 * Check-list de la veille et du matin.
 * @param r { titre, date 'AAAA-MM-JJ', heure 'HH:MM' }, examsVeille: intitulés d'examens la veille, meteo: texte ou ''
 */
export function checklist(r, { examsVeille = [], meteo = '', allure = '' } = {}) {
  const h = /^(\d\d):(\d\d)/.exec(r.heure || '') ? r.heure : '09:00';
  const [hh, mm] = h.split(':').map(Number), dep = hh * 60 + mm;
  const t = m => p2(Math.floor((m + 1440) % 1440 / 60)) + ':' + p2((m + 1440) % 60);
  const L = [];
  if (examsVeille.length) L.push({ k: 'partiels', txt: `Examen la veille (${examsVeille.join(', ')}) : prépare le sac dès l'avant-veille au soir, pour n'avoir rien à faire après l'examen. Activation seulement s'il te reste de l'énergie.` });
  L.push(
    { k: 'dossard', txt: 'Dossard retiré (ou horaires du retrait vérifiés), épingles ou porte-dossard.' },
    { k: 'sac', txt: `Sac prêt : chaussures de course, tenue${meteo ? ' adaptée (' + meteo + ')' : ' selon la météo'}, veste pour l'attente, change sec.` },
    { k: 'montre', txt: `Montre chargée${allure ? ', allure cible ' + allure + '/km programmée' : ''}, téléphone chargé.` },
    { k: 'repas', txt: 'Dîner riche en glucides (pâtes, riz), rien de nouveau, bien boire dans la journée.' },
    { k: 'sommeil', txt: `Coucher tôt, réveil vers ${t(dep - 180)} (3 h avant le départ).` },
    { k: 'ptitdej', txt: `Petit-déjeuner habituel vers ${t(dep - 180)} : simple et connu.` },
    { k: 'trajet', txt: `Trajet prévu, arrivée sur place vers ${t(dep - 45)}.` },
    { k: 'echauffement', txt: `Échauffement de ${t(dep - 30)} à ${t(dep - 12)} : 12-15 min de footing, gammes, 3-4 accélérations.` },
  );
  return L;
}
