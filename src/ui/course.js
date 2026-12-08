// Mode course : sur l'écran Aujourd'hui, pour la prochaine course à pied dans les 14 jours.
// Allure cible (Strava ou repères, toujours dit d'où ça vient), passages km par km, affûtage, check-list de la veille.
import { predict, splits, taper, checklist, raceDistance, raceSport, mmss } from '../race.js';
import { weatherFor } from '../weather.js';
import { isExam, examPeriod } from '../exams.js';
import { allEvents, evsOn } from './agenda.js';
import { S, acts365, meteo, save } from './core.js';
import { effProfile } from './profil.js';
import { $, addD, dkey, esc } from './util.js';

const fdate = d => new Date(d + 'T12:00').toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });

/** Bloc « Mode course » (HTML) pour la course r = { date, titre, heure, j }, ou '' si rien à montrer. */
function raceModeHTML(r) {
  if (!r || r.j < 0 || r.j > 14) return '';
  const sport = raceSport(r.titre), dist = raceDistance(r.titre);
  if (sport !== 'run' || !dist) return '';
  const prof = effProfile(), pr = predict({ distKm: dist, acts: acts365, refs: prof.refs || {} });
  const h = /^(\d\d):(\d\d)/.exec(r.heure || '') ? r.heure : '09:00', dep = +h.slice(0, 2) * 60 + +h.slice(3, 5);
  const m = weatherFor(meteo, r.date, dep, dep + 60);
  const exV = evsOn(addD(new Date(r.date + 'T12:00'), -1), allEvents()).filter(isExam).map(e => e.t.replace(/^🎓\s*/, ''));
  const items = checklist(r, { examsVeille: exV, meteo: m ? m.txt : '', allure: pr ? mmss(pr.pace) : '' });
  const key = r.date + '|' + r.titre, done = new Set((S.course || {})[key] || []);
  const tp = taper(dist);
  let h1 = `<div class="racemode"><div class="race" style="border:0"><b class="j">${r.j === 0 ? 'Jour J' : r.j === 1 ? 'Demain' : 'J-' + r.j}</b><span><b>${esc(r.titre)}</b><br><span class="small mut">${esc(new Date(r.date + 'T12:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }))} · ${esc(h)}${m ? ' · ' + esc(m.txt) : ''}</span></span></div>`;
  if (pr) {
    h1 += `<div class="row sp"><span class="mono">Objectif</span><span class="badge ${pr.strava ? 'ok' : 'n'}">${pr.strava ? 'Calculé depuis Strava' : 'Estimation'}</span></div>
      <div class="rgoal"><b>${mmss(pr.sec)}</b><span>${mmss(pr.pace)} /km</span></div>
      <p class="small mut" style="margin:0">Fourchette ${mmss(pr.lo)} à ${mmss(pr.hi)}. D'après ${esc(pr.src)} (loi de Riegel). Ajuste le jour J selon la forme et la météo.</p>
      <details><summary class="small">Temps de passage</summary><div class="splits">${splits(pr.sec, dist).map(s => `<span><b>${s.km} km</b> ${mmss(s.t)}</span>`).join('')}</div><p class="small mut">Premier km 4 s plus lent (départ groupé), puis régulier.</p></details>`;
  } else h1 += `<p class="small">Pas encore de quoi calculer ton allure cible : connecte Strava ou indique ton allure seuil dans Profil → Mes repères.</p>`;
  h1 += `<details${r.j <= 7 ? ' open' : ''}><summary class="small">Affûtage, jour par jour</summary>${tp.map(t => { const d = dkey(addD(new Date(r.date + 'T12:00'), t.j)), on = d === dkey(new Date()); return `<div class="tp${on ? ' on' : ''}"><time>${t.j === 0 ? 'Jour J' : (t.j > 0 ? 'J+' : 'J') + t.j} · ${esc(fdate(d))}</time><span>${esc(t.txt)}</span></div>`; }).join('')}<p class="small mut">Le plan de la semaine (onglet Coach → Ma semaine) applique cet affûtage quand tu le génères.</p></details>`;
  h1 += `<details${r.j <= 2 ? ' open' : ''}><summary class="small">Check-list de la veille (${done.size}/${items.length})</summary>${items.map(it => `<label class="chk"><input type="checkbox" data-rk="${esc(it.k)}" ${done.has(it.k) ? 'checked' : ''}> <span>${esc(it.txt)}</span></label>`).join('')}</details>`;
  return h1 + '</div>';
}
function bindRaceMode(r) {
  const box = $('#raceBox'); if (!box || !r) return;
  const key = r.date + '|' + r.titre;
  box.querySelectorAll('[data-rk]').forEach(c => c.onchange = async () => {
    const all = Object.assign({}, S.course || {}), set = new Set(all[key] || []);
    c.checked ? set.add(c.dataset.rk) : set.delete(c.dataset.rk);
    // on ne garde que les courses à venir
    Object.keys(all).forEach(k => { if (k.slice(0, 10) < dkey(addD(new Date(), -2))) delete all[k]; });
    all[key] = [...set]; await save('course', all);
    const sum = c.closest('details')?.querySelector('summary'); if (sum) sum.textContent = sum.textContent.replace(/\(\d+\//, '(' + set.size + '/');
  });
}

/** Bloc « Mode partiels » : la prochaine période d'examens (14 jours) et ce que l'appli allège. */
function examModeHTML(L) {
  const per = examPeriod(L);
  if (!per) return '';
  const quand = per.dans === 0 ? 'aujourd\'hui' : per.dans === 1 ? 'demain' : 'dans ' + per.dans + ' jours';
  return `<p style="margin:4px 0 8px"><b>Partiels ${quand}</b> : ${per.jours.length} jour${per.jours.length > 1 ? 's' : ''} d'examen.</p>
    ${per.jours.map(j => `<div class="ev exam"><time>${esc(fdate(j.date))}</time><span>${esc(j.titres.join(' · '))}</span></div>`).join('')}
    <ul class="why small" style="margin-top:8px"><li>Jour d'examen : repos, priorité au sommeil.</li><li>Veille : 45 min max, facile, rien de dur.</li><li>2-3 jours avant : séances de 60 min max, pas de sortie longue.</li>${per.jours.length >= 2 ? '<li>Semaine à plusieurs examens : volume réduit d\'un quart.</li>' : ''}</ul>
    <p class="small mut" style="margin:0">Le plan de la semaine et la séance du jour appliquent ces règles. Si ton plan date d'avant l'ajout des partiels, régénère-le (Coach → Ma semaine).</p>`;
}

export { raceModeHTML, bindRaceMode, examModeHTML };
