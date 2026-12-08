// Démarrage : session, chargement des données, liens reçus par e-mail.
import { migrateOld } from '../migrate.js';
import { sb, configured } from '../supa.js';
import { flushErrors, logError } from '../errlog.js';
import { pushSummary } from './admin.js';
import { S, isAdmin, loadAll, me, save, setG, user } from './core.js';
import { loadHealth } from './forme.js';
import { route } from './nav.js';
import { openOnb } from './onboarding.js';
import { autoSync, renderAll, toast } from './rendu.js';
import { handleStravaReturn, loadActivities, stravaStatus } from './strava.js';
import { $ } from './util.js';

/* ---------- démarrage ---------- */
const busy = on => document.body.classList.toggle('busy', on);
async function boot() {
  busy(true);
  if (!configured) { busy(false); openOnb(1); return; }
  const { data: { session } } = await sb.auth.getSession();
  if (!session) { busy(false); openOnb(1); return; }
  setG({ user: session.user });
  flushErrors();
  const { data: prof } = await sb.from('profiles').select('*').eq('id', user.id).single();
  setG({ me: prof || {}, isAdmin: (prof || {}).role === 'admin' }); $('#admTab').hidden = !isAdmin;
  // Reprise de l'ancienne version (une seule fois, sans bloquer si ça échoue)
  try { const m = await migrateOld(sb); if (m?.n) toast('Données de l\'ancienne version reprises. Reconnecte Strava dans Profil → Sources.'); } catch (e) { logError('reprise', e); }
  await loadAll();
  const pend = JSON.parse(localStorage.getItem('mc_pending_profile') || 'null');
  if (!S.profile) { await save('profile', Object.assign({ prenom: me.prenom || pend?.prenom || '', sports: pend?.sports || [], onb: 1, depuis: Date.now() })); }
  localStorage.removeItem('mc_pending_profile');
  await Promise.all([stravaStatus(), loadActivities(), loadHealth()]);
  route(); renderAll(); busy(false);
  await handleStravaReturn();
  if ((S.profile.onb || 0) < 3) openOnb(Math.min(3, Math.max(2, (S.profile.onb || 1) + 1)));
  else $('#onb').classList.remove('on');
  pushSummary(); autoSync(false);
}
// Liens reçus par e-mail (confirmation d'inscription, mot de passe oublié) : jetons dans l'ancre de l'URL
async function handleEmailLink() {
  const h = new URLSearchParams(location.hash.slice(1));
  if (!h.get('access_token') || !h.get('refresh_token')) return;
  history.replaceState(null, '', location.pathname);
  await sb.auth.setSession({ access_token: h.get('access_token'), refresh_token: h.get('refresh_token') });
  if (h.get('type') === 'recovery') {
    $('#dlgBody').innerHTML = `<h3>Nouveau mot de passe</h3><input id="npw" type="password" minlength="6" autocomplete="new-password"><p class="err" id="npwErr"></p><button class="btn pri full" id="npwOk" style="margin-top:10px">Enregistrer</button>`;
    $('#dlg').showModal();
    $('#npwOk').onclick = async () => { const { error } = await sb.auth.updateUser({ password: $('#npw').value }); if (error) $('#npwErr').textContent = error.message; else $('#dlg').close(); };
  }
}

export { boot, busy, handleEmailLink };
