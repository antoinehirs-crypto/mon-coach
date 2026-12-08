// Coach IA (questions libres) et bilan de la semaine.
import { fn } from '../supa.js';
import { logError } from '../errlog.js';
import { S, chat } from './core.js';
import { hrvBase } from './forme.js';
import { ctx, doneMin, loadRule, planMin } from './plan.js';
import { loadStats } from './strava.js';
import { $, esc, fmtH } from './util.js';

/* ---------- coach IA (facultatif) & bilan ---------- */
const RULES = `Règles : polarisé 80/20 ; +10 % de volume max par semaine ; semaine allégée toutes les 3-4 semaines ; rien de dur le jour ou la veille d'un examen ; séances chiffrées (échauffement, corps avec zones/allures/watts, retour au calme, durée) ; adapté au niveau ; jamais d'avis médical.`;
async function ai(prompt) { const r = await fn('coach-ai', { body: { prompt } }); return r.text; }
const SUG = ["J'ai un examen cette semaine, tu réorganises ?", "Je suis fatigué, je fais quoi ?", "Que manger avant ma course ?", "Propose-moi un test pour mes zones"];
$('#sugg').innerHTML = SUG.map(s => `<button class="chip">${esc(s)}</button>`).join('');
$('#sugg').querySelectorAll('.chip').forEach(c => c.onclick = () => { $('#q').value = c.textContent; $('#q').focus(); });
$('#askBtn').onclick = async () => {
  const q = $('#q').value.trim(); if (!q) return;
  const meEl = document.createElement('div'); meEl.className = 'msg me'; meEl.textContent = q;
  const box = document.createElement('div'); box.className = 'msg'; box.textContent = '…'; $('#ans').prepend(box); $('#ans').prepend(meEl); $('#q').value = ''; $('#askBtn').disabled = true;
  const hist = chat.slice(-4).map(c => 'Athlète : ' + c.q + '\nCoach : ' + c.a).join('\n');
  try { box.textContent = await ai(`Tu es l'entraîneur personnel de cet athlète (tous sports). Réponds en français, concret, chiffré, 150 mots max.\n${RULES}\nDonnées : ${JSON.stringify(ctx())}\n${hist ? 'Échange précédent :\n' + hist + '\n' : ''}Question : ${q}`); }
  catch (e) { box.textContent = e.code === 'ia_non_configuree' ? 'Le coach IA n\'est pas encore activé sur cette appli (clé Gemini gratuite à ajouter côté serveur). Le plan de la semaine fonctionne sans.' : 'Erreur : ' + e.message; }
  chat.push({ q, a: box.textContent }); $('#askBtn').disabled = false;
};
$('#bilanBtn').onclick = async () => {
  const p = S.plan; if (!p) { $('#bilan').innerHTML = '<p class="small mut">Génère d\'abord un plan.</p>'; return; }
  const pm = planMin(p), dm = doneMin(p), rp = Object.values(p.done || {}).map(d => +d.rpe).filter(Boolean), L = loadStats();
  const pct = pm ? Math.round(dm / pm * 100) : 0, rpe = rp.length ? rp.reduce((a, b) => a + b, 0) / rp.length : null;
  let txt = `Charge : ${dm} min faites sur ${pm} prévues (${pct} %).${L ? ` Strava : ${fmtH(L.h7)} sur 7 jours, fraîcheur ${L.tsb}.` : ''}\n\nRessentis : ${rpe ? 'RPE moyen ' + rpe.toFixed(1) + '/10.' : 'pas de RPE noté.'}${hrvBase() ? ' VFC moyenne ' + Math.round(hrvBase()) + ' ms.' : ''}\n\nAjustements : ` +
    (pct < 70 ? 'semaine incomplète, on reconduit le même volume la semaine prochaine plutôt que d\'augmenter.' : rpe && rpe > 7 ? 'semaine faite mais dure : on garde le volume et on vérifie que les séances faciles restent faciles.' : loadRule().allegee_obligatoire ? 'semaine allégée la prochaine fois (3 semaines de charge enchaînées).' : 'bien joué, +5 à +10 % de volume possible la semaine prochaine.');
  $('#bilan').innerHTML = `<div class="msg">${esc(txt)}</div>`;
  $('#bilanBtn').disabled = true;
  try { const t = await ai(`Fais le bilan de la semaine de cet athlète en français, 180 mots max, 3 titres courts : Charge, Progrès et ressentis, Ajustements.\n${RULES}\nPrévu ${pm} min, fait ${dm} min.\nDonnées : ${JSON.stringify(ctx())}`); $('#bilan').innerHTML = `<div class="msg">${esc(t)}</div>`; } catch (e) { if (e.code !== 'ia_non_configuree') logError('bilan IA', e); }
  $('#bilanBtn').disabled = false;
};

export { RULES, SUG, ai };
