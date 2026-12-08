// Inscription : compte → sources → semaine type.
import { oldSession } from '../migrate.js';
import { sb, configured } from '../supa.js';
import { pushSummary } from './admin.js';
import { calView, drawCal, setCalView } from './agenda.js';
import { S, save } from './core.js';
import { boot } from './demarrage.js';
import { bindSrc, srcHTML } from './profil.js';
import { renderAll } from './rendu.js';
import { $, APP_URL, SPORTS, esc } from './util.js';

/* ---------- inscription : compte → sources → semaine type ---------- */
let onbStep = 0;
function onbHead(t, sub) { return `<div class="row sp" style="margin-bottom:14px"><div class="brand"><i></i>Mon Coach</div><span class="mono">Étape ${onbStep} sur 3</span></div><div class="steps">${[1, 2, 3].map(i => `<i class="${i <= onbStep ? 'on' : ''}"></i>`).join('')}</div><h2>${t}</h2><p class="mut">${sub}</p>`; }
function openOnb(step) { onbStep = step; $('#onb').classList.add('on'); drawOnb(); }
/** Ancienne version (Supabase) détectée : on explique la reprise et on pré-remplit l'e-mail. */
function oldAccountNote(mode) {
  const o = oldSession(); if (!o) return '';
  setTimeout(() => { const e = $('#aE'); if (e && !e.value) e.value = o.user.email || ''; }, 0);
  return `<p class="tip" style="margin-top:12px"><b>Nouvelle version de Mon Coach.</b> ${mode === 'signup' ? 'Crée ton compte (même e-mail, nouveau mot de passe)' : 'Si tu n\'as pas encore de compte sur cette version, passe par « Créer un compte »'} : ton profil, ta semaine type, ton plan et ton agenda seront repris tout seuls. Il faudra juste reconnecter Strava une fois.</p>`;
}
function drawAuth(mode = 'signup') {
  const box = $('#onbIn');
  box.innerHTML = `<div class="onbhero">${$('#topoTpl').innerHTML}<div style="position:relative"><div class="brand"><i></i>Mon Coach</div><h2>${mode === 'signup' ? 'Ton plan, calé sur ta vraie semaine.' : 'Content de te revoir.'}</h2><p>Tes cours, tes créneaux, Strava et ton sommeil, croisés pour un plan d'entraînement réaliste.</p></div></div>
   <div class="seg" style="grid-template-columns:1fr 1fr"><button data-m="signup" aria-pressed="${mode === 'signup'}">Créer un compte</button><button data-m="login" aria-pressed="${mode === 'login'}">Se connecter</button></div>
   ${mode === 'signup' ? `<label for="aN">Prénom</label><input id="aN" autocomplete="given-name">` : ''}
   <label for="aE">E-mail</label><input id="aE" type="email" autocomplete="email" inputmode="email">
   <label for="aP">Mot de passe</label><input id="aP" type="password" autocomplete="${mode === 'signup' ? 'new-password' : 'current-password'}" minlength="6">
   ${mode === 'signup' ? `<label>Tes sports <span class="mut" style="font-weight:400">(facultatif)</span></label><div class="chips" id="aS">${SPORTS.map(x => `<button class="chip" data-o="${esc(x)}" aria-pressed="false">${esc(x)}</button>`).join('')}</div>` : ''}
   <p class="err" id="aErr"></p><button class="btn pri full" id="aOk" style="margin-top:14px">${mode === 'signup' ? 'Créer mon compte' : 'Se connecter'}</button>
   ${mode === 'login' ? '<p class="small" style="text-align:center"><a href="#" id="aForgot">Mot de passe oublié ?</a></p>' : ''}
   ${configured ? '' : '<p class="err">Appli pas encore reliée à son serveur (VITE_API_URL manquant).</p>'}${oldAccountNote(mode)}`;
  box.querySelectorAll('[data-m]').forEach(b => b.onclick = () => drawAuth(b.dataset.m));
  box.querySelectorAll('#aS .chip').forEach(c => c.onclick = () => c.setAttribute('aria-pressed', c.getAttribute('aria-pressed') !== 'true'));
  const f = $('#aForgot'); if (f) f.onclick = async e => { e.preventDefault(); const em = $('#aE').value.trim(); if (!em) { $('#aErr').textContent = 'Indique ton e-mail.'; return; } $('#aErr').textContent = 'Demande à la personne qui t\'a partagé l\'appli (l\'admin) : elle peut te créer un mot de passe provisoire depuis son espace admin.'; };
  $('#aOk').onclick = async () => {
    const em = $('#aE').value.trim(), pw = $('#aP').value; $('#aErr').textContent = '';
    if (!em || pw.length < 6) { $('#aErr').textContent = 'E-mail et mot de passe (6 caractères min.) requis.'; return; }
    $('#aOk').disabled = true;
    if (mode === 'signup') {
      const prenom = $('#aN').value.trim(); if (!prenom) { $('#aErr').textContent = 'Indique ton prénom.'; $('#aOk').disabled = false; return; }
      const sports = [...box.querySelectorAll('#aS .chip[aria-pressed=true]')].map(c => c.dataset.o);
      const { data: d, error } = await sb.auth.signUp({ email: em, password: pw, options: { data: { prenom }, emailRedirectTo: APP_URL } });
      if (error) { $('#aErr').textContent = error.message; $('#aOk').disabled = false; return; }
      localStorage.setItem('mc_pending_profile', JSON.stringify({ prenom, sports }));
      if (!d.session) { /* ancien cas Supabase (e-mail à valider) */ $('#aErr').innerHTML = '<span class="okmsg">Compte créé. Clique sur le lien reçu par e-mail, puis reviens te connecter.</span>'; $('#aOk').disabled = false; drawAuth('login'); $('#aErr').innerHTML = '<span class="okmsg">Compte créé. Valide le lien reçu par e-mail, puis connecte-toi.</span>'; return; }
    } else {
      const { error } = await sb.auth.signInWithPassword({ email: em, password: pw });
      if (error) { $('#aErr').textContent = error.message === 'Invalid login credentials' ? 'E-mail ou mot de passe incorrect.' : error.message; $('#aOk').disabled = false; return; }
    }
    await boot();
  };
}
function drawOnb() {
  const box = $('#onbIn');
  if (onbStep === 1) { drawAuth('signup'); return; }
  if (onbStep === 2) {
    box.innerHTML = onbHead('Connecte tes sources', 'Tout se synchronise ensuite tout seul à chaque ouverture. Tu peux passer et le faire plus tard dans Profil.') + `<div class="card" style="padding:4px 16px" id="onbSrc">${srcHTML()}</div><div class="row sp" style="margin-top:14px"><span></span><button class="btn pri" id="oNext">Continuer</button></div>`;
    bindSrc($('#onbSrc'));
    $('#oNext').onclick = async () => { await save('profile', Object.assign({}, S.profile, { onb: Math.max(S.profile?.onb || 0, 2) })); onbStep = 3; drawOnb(); };
    return;
  }
  box.innerHTML = onbHead('Ta semaine type', 'Ajoute tes créneaux récurrents comme dans Google Agenda : touche une case vide. Ex : natation à Viroflay mardi 18h30-20h.') +
    `<div id="onbCal"></div><p class="small mut" style="margin-top:8px">Pour chaque créneau, indique le temps de trajet depuis l'école et depuis chez toi : c'est ce qui permet de savoir si c'est faisable après tes cours.</p>
    <div class="row sp" style="margin-top:14px"><button class="btn" id="oBack">Retour</button><button class="btn pri" id="oNext">Terminer</button></div>`;
  drawCal($('#onbCal'), 'type');
  $('#oBack').onclick = () => { onbStep = 2; drawOnb(); };
  $('#oNext').onclick = async () => { await save('profile', Object.assign({}, S.profile, { onb: 3 })); $('#onb').classList.remove('on'); setCalView('0'); location.hash = '#agenda'; renderAll(); pushSummary(); };
}
// rafraîchir l'écran sources de l'inscription après un retour Strava / Health
function refreshOnbSrc() { if ($('#onb').classList.contains('on') && onbStep === 2) drawOnb(); }

export { drawAuth, drawOnb, onbHead, onbStep, openOnb, refreshOnbSrc };
