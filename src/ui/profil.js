// Onglet Profil : repères (auto + saisie), profil, sources.
import { msgErreur } from '../errors.js';
import { sb, fn } from '../supa.js';
import { parseICS } from '../ics.js';
import { unzipSync, strFromU8 } from 'fflate';
import { DAYS } from '../planner.js';
import { isNative } from '../health.js';
import { computeAuto, AUTO_KEYS, SRC_LABEL } from '../auto.js';
import { pushSummary } from './admin.js';
import { syncCalendars } from './agenda.js';
import { S, acts365, data, health, me, save, setG, strava, user } from './core.js';
import { nativeHealthSync } from './forme.js';
import { renderAll, toast } from './rendu.js';
import { connectStrava, stravaStatus } from './strava.js';
import { $, APK_URL, APP_URL, FN_BASE, SPORTS, ago, emptyState, esc } from './util.js';

/* ---------- repères : auto (Strava, montre) + saisie qui corrige ---------- */
function refsInfo() {
  const auto = computeAuto({ acts: acts365, athlete: strava?.athlete, health, hextra: S.auto }), man = S.profile?.refs || {}, out = {};
  AUTO_KEYS.forEach(([k]) => { if (man[k]) out[k] = { v: String(man[k]), src: 'manuel', note: 'saisi dans ton profil', auto: auto[k] }; else if (auto[k]) out[k] = auto[k]; });
  return out;
}
function effProfile() {
  const p = S.profile || {}, r = refsInfo();
  return Object.assign({}, p, { refs: Object.fromEntries(Object.entries(r).map(([k, x]) => [k, x.v])) });
}

/* ---------- profil ---------- */
const PFIELDS = [
  ['niveau', 'Niveau', 'select', ['', 'Débutant', 'Intermédiaire', 'Confirmé', 'Compétiteur', 'Élite']],
  ['objectif', 'Objectif principal', 'text', 'Ex : 10 km d\'Issy en 40 min'], ['date', 'Date de l\'objectif', 'date'], ['chrono', 'Objectif chiffré', 'text', 'Chrono, classement…'],
  ['heures', 'Heures dispo par semaine', 'number'],
];
const REFS = AUTO_KEYS;
function editProfile() {
  const p = S.profile || {}, r = p.refs || {};
  $('#dlgBody').innerHTML = `<h3>Mon profil</h3><p class="small mut">Tout est facultatif, mais plus c'est rempli, plus le plan est précis.</p>
   <label for="pfN">Prénom</label><input id="pfN" value="${esc(p.prenom)}">
   <label>Sports</label><div class="chips" id="pfS">${SPORTS.map(x => `<button class="chip" data-o="${esc(x)}" aria-pressed="${(p.sports || []).includes(x)}">${esc(x)}</button>`).join('')}</div>
   ${PFIELDS.map(([k, l, t, o]) => `<label for="pf_${k}">${l}</label>` + (t === 'select' ? `<select id="pf_${k}">${o.map(x => `<option ${p[k] === x ? 'selected' : ''}>${x}</option>`).join('')}</select>` : `<input id="pf_${k}" type="${t}" value="${esc(p[k])}" ${o ? `placeholder="${esc(o)}"` : ''} ${t === 'number' ? 'inputmode="decimal" step="0.5"' : ''}>`)).join('')}
   <label>Jours possibles</label><div class="chips" id="pfJ">${DAYS.map(d => `<button class="chip" data-o="${d}" aria-pressed="${!(p.jours && p.jours.length) || p.jours.includes(d)}">${d.slice(0, 3)}</button>`).join('')}</div>
   <h3 style="margin-top:18px">Repères</h3><p class="small mut">Remplis tout seuls depuis Strava et ta montre. Ne tape une valeur que pour corriger : laisse vide pour garder l'automatique.</p>${(() => { const A = computeAuto({ acts: acts365, athlete: strava?.athlete, health, hextra: S.auto }); return REFS.map(([k, l, u]) => `<label for="rf_${k}">${l} <span class="mut" style="font-weight:400">(${u})</span>${A[k] ? ` <span class="badge ok">auto ${esc(A[k].v)}</span>` : ''}</label><input id="rf_${k}" value="${esc(r[k])}" placeholder="${A[k] ? esc(A[k].v + ' · ' + SRC_LABEL[A[k].src]) : 'non disponible'}">`).join(''); })()}
   <label for="pf_bl">Blessures ou douleurs</label><textarea id="pf_bl" rows="2">${esc(p.blessures)}</textarea>
   <button class="btn pri full" id="pfOk" style="margin-top:14px">Enregistrer</button>`;
  $('#dlgBody').querySelectorAll('#pfS .chip,#pfJ .chip').forEach(c => c.onclick = () => c.setAttribute('aria-pressed', c.getAttribute('aria-pressed') !== 'true'));
  $('#dlg').showModal();
  $('#pfOk').onclick = async () => {
    const np = Object.assign({}, p, { prenom: $('#pfN').value.trim() || p.prenom, sports: [...document.querySelectorAll('#pfS .chip[aria-pressed=true]')].map(c => c.dataset.o), jours: [...document.querySelectorAll('#pfJ .chip[aria-pressed=true]')].map(c => c.dataset.o), blessures: $('#pf_bl').value.trim(), refs: {} });
    PFIELDS.forEach(([k]) => np[k] = $('#pf_' + k).value.trim());
    REFS.forEach(([k]) => { const v = $('#rf_' + k).value.trim(); if (v) np.refs[k] = v; });
    await save('profile', np); $('#dlg').close(); renderAll(); pushSummary();
  };
}
$('#editBtn').onclick = editProfile;
function refsHTML() {
  const R = refsInfo(), miss = REFS.filter(([k]) => !R[k]).map(([, l]) => l);
  const scope = strava?.connected && strava.athlete && strava.athlete.profile_scope === false;
  const items = REFS.filter(([k]) => R[k]).map(([k, l, u]) => { const x = R[k]; return `<div class="refi"><div class="small mut">${esc(l)}</div><div class="v">${esc(x.v)} <small>${esc(u)}</small></div><div class="small"><span class="badge ${x.src === 'manuel' ? 'n' : 'ok'}">${esc(SRC_LABEL[x.src])}</span> <span class="mut">${esc(x.note)}</span></div></div>`; }).join('');
  return `<div class="card refs" style="margin:0;grid-column:1/-1"><div class="row sp"><b>Mes repères</b><span class="small mut">mis à jour tout seuls</span></div>
    ${items ? `<div class="refg">${items}</div>` : emptyState('Connecte Strava (et Health Connect sur Android) : FC max, allure seuil, VMA, CSS, FTP, poids et FC repos se rempliront tout seuls.', strava?.connected ? '' : 'strava', 'Connecter Strava')}
    ${scope ? `<p class="small" style="margin-top:10px">Strava ne partage pas encore ton poids, ta FTP ni tes zones avec l'appli.</p><button class="btn pri full" id="refRecon">Autoriser Strava à les partager</button>` : ''}
    ${items && miss.length ? `<p class="small mut" style="margin-top:8px">Pas encore de données pour : ${esc(miss.join(', '))}.</p>` : ''}</div>`;
}
function drawProfile() {
  const p = S.profile || {};
  $('#bibName').textContent = p.prenom || 'Athlète'; $('#bibSport').textContent = [(p.sports || []).slice(0, 2).join(' · '), p.niveau].filter(Boolean).join(' · ') || 'Coaching personnel · tous sports';
  let goal = p.objectif || ''; if (p.date) { const dd = Math.ceil((new Date(p.date + 'T09:00') - new Date()) / 864e5); if (dd >= 0) goal += ' · J-' + dd; }
  $('#bibGoal').textContent = goal;
  const rows = [['Sports', (p.sports || []).join(', ')], ['Niveau', p.niveau], ['Objectif', [p.objectif, p.date, p.chrono].filter(Boolean).join(' · ')], ['Heures / semaine', p.heures], ['Jours', (p.jours || []).join(', ') || 'tous'], ['Blessures', p.blessures]];
  $('#prof').innerHTML = refsHTML() + rows.map(([l, v]) => `<div class="card" style="margin:0"><div class="small mut">${esc(l)}</div><div>${esc(v || '—')}</div></div>`).join('');
  const rc = $('#refRecon'); if (rc) rc.onclick = () => connectStrava(true);
  $('#meEmail').textContent = user?.email || '';
}
$('#logoutBtn').onclick = $('#blockedOut').onclick = async () => { await sb.auth.signOut(); location.reload(); };
$('#chgPw').onclick = e => {
  e.preventDefault();
  $('#dlgBody').innerHTML = `<h3>Nouveau mot de passe</h3><input id="npw" type="password" minlength="6" autocomplete="new-password"><p class="err" id="npwErr"></p><button class="btn pri full" id="npwOk" style="margin-top:10px">Enregistrer</button>`;
  $('#dlg').showModal();
  $('#npwOk').onclick = async () => { const { error } = await sb.auth.updateUser({ password: $('#npw').value }); if (error) $('#npwErr').textContent = error.message; else { $('#dlg').close(); toast('Mot de passe changé.'); } };
};
$('#delAccount').onclick = e => {
  e.preventDefault();
  $('#dlgBody').innerHTML = `<h3>Supprimer ton compte ?</h3><p class="small">Ton profil, ton plan, ton agenda, tes activités Strava importées et tes données de sommeil sont effacés pour de bon, et l'accès Strava est révoqué. Impossible de revenir en arrière.</p>
    <label for="delTxt">Tape SUPPRIMER pour confirmer</label><input id="delTxt" autocomplete="off"><p class="err" id="delErr"></p>
    <div class="row sp" style="margin-top:8px"><button class="btn" id="delNo">Annuler</button><button class="btn danger" id="delOk">Supprimer définitivement</button></div>`;
  $('#dlg').showModal();
  $('#delNo').onclick = () => $('#dlg').close();
  $('#delOk').onclick = async () => {
    if ($('#delTxt').value.trim().toUpperCase() !== 'SUPPRIMER') { $('#delErr').textContent = 'Tape SUPPRIMER pour confirmer.'; return; }
    $('#delOk').disabled = true;
    try { await fn('delete-account', { body: { confirm: 'SUPPRIMER' } }); localStorage.clear(); await sb.auth.signOut().catch(() => { }); location.reload(); }
    catch (err) { $('#delErr').textContent = msgErreur(err, 'Suppression impossible'); $('#delOk').disabled = false; }
  };
};
$('#shareBtn').onclick = async () => { try { await navigator.clipboard.writeText(APP_URL); $('#shareMsg').textContent = 'Lien copié.'; } catch (e) { $('#shareMsg').textContent = APP_URL; } };

/* ---------- sources (agenda, Strava, sommeil) ---------- */
function srcHTML() {
  const ics = S.sources?.ics || [], cal = S.cal;
  const row = (c, ic, t, d, btn, more = '') => `<div class="src"><span class="ic" style="background:${c}">${ic}</span><div><b>${t}</b><div class="small mut">${d}</div></div>${btn}${more ? `<div class="more">${more}</div>` : ''}</div>`;
  const icsList = ics.map(u => `<div class="row sp small" style="margin-top:6px"><span>${esc(u.name)} · <span class="mut">${esc(u.url.replace(/^https?:\/\//, '').slice(0, 28))}…</span></span><button class="btn sm danger" data-rmics="${esc(u.id)}">Retirer</button></div>`).join('');
  const files = S.agenda?.files || [], nf = files.reduce((t, f) => t + f.evs.length, 0);
  const agenda = row('#4f8ea3', '31', 'Agenda (cours, examens)', ics.length || files.length ? [ics.length ? `${ics.length} lien(s) · ${(cal?.evs || []).length} événements${cal?.at ? ' · lu il y a ' + ago(cal.at) : ''}` : '', files.length ? `${files.length} fichier(s) importé(s) · ${nf} événements` : ''].filter(Boolean).join(' · ') : 'Colle le lien iCal de Google Agenda (ou my.devinci, ADE, Outlook…) : il se met à jour tout seul.', `<button class="btn sm" data-a="addics">${ics.length || files.length ? 'Ajouter' : 'Connecter'}</button>`, icsList + (files.length && !ics.length ? '<p class="small" style="margin:6px 0 0">⚠️ Fichier importé = agenda figé. <a href="#" data-a="addics">Passe au lien Google Agenda</a> pour une mise à jour automatique.</p>' : '') + (cal?.errs?.length ? `<p class="err">${esc(cal.errs.join(' · '))}</p>` : ''));
  const st = row('#fc5200', 'S', 'Strava', strava?.connected ? `Connecté${strava.athlete?.firstname ? ' (' + esc(strava.athlete.firstname) + ')' : ''} · ${data?.n || 0} activités sur 6 semaines` : 'Toutes tes activités, quelle que soit ta montre (Garmin, COROS, Samsung, Apple…).', strava?.connected ? '<button class="btn sm" data-a="stravaoff">Déconnecter</button>' : '<button class="btn sm strava" data-a="strava">Connecter</button>');
  const h = health[0];
  const sleepBtn = isNative() ? '<button class="btn sm" data-a="health">Connecter</button>' : '<button class="btn sm" data-a="healthhow">Configurer</button>';
  const sl = row('#22453b', 'Zz', 'Sommeil · VFC · FC repos', h ? `Reçu le ${new Date(h.date).toLocaleDateString('fr-FR')} (${h.source === 'health_connect' ? 'Health Connect' : h.source === 'iphone' ? 'Apple Santé' : esc(h.source)})` : 'Garmin, COROS et Samsung : via Health Connect (appli Android). iPhone : via un Raccourci Apple Santé.', sleepBtn);
  return agenda + st + sl;
}
function bindSrc(root) {
  const q = s => root.querySelector(s);
  root.querySelectorAll('[data-a=addics]').forEach(b => b.onclick = e => { e.preventDefault(); addIcsDialog(); });
  root.querySelectorAll('[data-rmics]').forEach(b => b.onclick = async () => { await save('sources', Object.assign({}, S.sources, { ics: (S.sources.ics || []).filter(x => x.id !== b.dataset.rmics) })); await syncCalendars(true); renderAll(); });
  q('[data-a=strava]') && (q('[data-a=strava]').onclick = () => connectStrava());
  q('[data-a=stravaoff]') && (q('[data-a=stravaoff]').onclick = async () => { await fn('strava-connect', { body: { action: 'disconnect' } }).catch(() => { }); await stravaStatus(); setG({ data: null }); renderAll(); });
  q('[data-a=health]') && (q('[data-a=health]').onclick = async () => { await nativeHealthSync(false); renderAll(); });
  q('[data-a=healthhow]') && (q('[data-a=healthhow]').onclick = healthHowDialog);
}
function addIcsDialog(mode) {
  mode = mode || 'url';
  const tabs = `<div class="seg2"><button class="btn sm ${mode === 'url' ? 'pri' : ''}" data-im="url">Lien (mise à jour automatique)</button><button class="btn sm ${mode === 'file' ? 'pri' : ''}" data-im="file">Importer un fichier</button></div>`;
  const fileHTML = `<p class="small">Le plus simple avec Google Agenda : <b>Paramètres → Importer et exporter → Exporter</b>. Google télécharge un fichier <code>.zip</code> : choisis-le ici tel quel, sans le décompresser. Un fichier <code>.ics</code> marche aussi.</p>
   <label for="icF">Fichier .zip ou .ics</label><input id="icF" type="file" accept=".zip,.ics,text/calendar,application/zip">
   <p class="small mut">Un fichier est une photo à l'instant T : il ne se met pas à jour. Pour une mise à jour automatique, utilise plutôt « Lien ».</p>`;
  const urlHTML = `<label for="icN">Nom</label><input id="icN" placeholder="Ex : Cours ESILV" value="${(S.sources?.ics || []).length ? '' : 'Mon agenda'}">
   <label for="icU">Lien iCal (.ics)</label><input id="icU" placeholder="https://calendar.google.com/calendar/ical/…/basic.ics" inputmode="url">
   <div class="tip"><b>ESILV / De Vinci (le plus simple)</b> : sur my.devinci.fr, page d'accueil, bouton « Télécharger au format iCal » → copie le lien et colle-le ici.<br><br>
   <b>Google Agenda</b> (mise à jour automatique, une fois pour toutes) :<ol><li><a href="https://calendar.google.com/calendar/u/0/r/settings" target="_blank" rel="noopener">Ouvre les paramètres de Google Agenda ↗</a> (sur téléphone : dans Chrome, menu ⋮ → « Version pour ordinateur » ; l'appli Google Agenda ne montre pas ce lien)</li><li>Dans la colonne de gauche, sous « Paramètres de mes agendas », touche le nom de ton agenda</li><li>Descends jusqu'à « Intégrer l'agenda » → copie l'<b>Adresse secrète au format iCal</b> (elle finit par <code>basic.ics</code>)</li><li>Colle-la ci-dessus. Un lien par agenda si tu en as plusieurs.</li></ol><span class="mut">Le lien reste privé : seul ton compte le lit. L'appli le relit à chaque ouverture (Google peut mettre quelques heures à publier un changement).</span></div>
   ${(S.agenda?.files || []).length ? '<label class="row small" style="gap:8px;margin-top:10px"><input type="checkbox" id="icRepl" checked style="width:auto"> Retirer les fichiers importés à la main (le lien les remplace)</label>' : ''}`;
  $('#dlgBody').innerHTML = `<h3>Ajouter un agenda</h3>${tabs}${mode === 'file' ? fileHTML : urlHTML}<p class="err" id="icErr"></p>${mode === 'url' ? '<button class="btn pri full" id="icOk" style="margin-top:12px">Ajouter et lire</button>' : ''}
   ${(S.agenda?.files || []).length ? `<h3 style="margin-top:16px">Fichiers importés</h3>${S.agenda.files.map(f => `<div class="row sp small" style="margin-top:6px"><span>${esc(f.name)} · ${f.evs.length} événements · ${new Date(f.at).toLocaleDateString('fr-FR')}</span><button class="btn sm danger" data-rmf="${esc(f.id)}">Retirer</button></div>`).join('')}` : ''}`;
  if (!$('#dlg').open) $('#dlg').showModal();
  $('#dlgBody').querySelectorAll('[data-im]').forEach(b => b.onclick = () => addIcsDialog(b.dataset.im));
  $('#dlgBody').querySelectorAll('[data-rmf]').forEach(b => b.onclick = async () => { await save('agenda', Object.assign({}, S.agenda, { files: (S.agenda.files || []).filter(f => f.id !== b.dataset.rmf) })); renderAll(); addIcsDialog('file'); });
  if (mode === 'file') {
    $('#icF').onchange = async e => {
      const f = e.target.files[0]; if (!f) return;
      $('#icErr').textContent = 'Lecture…';
      try {
        let texts = [];
        if (/\.zip$/i.test(f.name) || f.type.includes('zip')) {
          const files = unzipSync(new Uint8Array(await f.arrayBuffer()));
          texts = Object.entries(files).filter(([n]) => /\.ics$/i.test(n)).map(([n, d]) => [n.split('/').pop().replace(/\.ics$/i, ''), strFromU8(d)]);
        } else texts = [[f.name.replace(/\.ics$/i, ''), await f.text()]];
        if (!texts.length) throw new Error('aucun fichier .ics dans le .zip');
        const add = texts.map(([n, t], i) => ({ id: Date.now().toString(36) + i, name: n.replace(/_/g, ' ').replace(/@.*$/, ''), at: Date.now(), evs: parseICS(t, 'file') })).filter(x => x.evs.length);
        const total = add.reduce((t, x) => t + x.evs.length, 0);
        if (!total) throw new Error('aucun événement dans les 10 prochaines semaines');
        const names = new Set(add.map(x => x.name));
        await save('agenda', Object.assign({ manual: [] }, S.agenda, { files: [...(S.agenda?.files || []).filter(x => !names.has(x.name)), ...add] }));
        $('#dlg').close(); toast(total + ' événements importés (' + add.length + ' agenda' + (add.length > 1 ? 's' : '') + ').'); renderAll();
      } catch (err) { $('#icErr').textContent = 'Import impossible : ' + err.message; }
    };
    return;
  }
  $('#icOk').onclick = async () => {
    const url = $('#icU').value.trim(); if (!/^(https|webcal):\/\//i.test(url)) { $('#icErr').textContent = 'Colle un lien qui commence par https:// ou webcal://'; return; }
    $('#icOk').disabled = true; $('#icErr').textContent = 'Lecture…';
    try { const r = await fn('calendar-fetch', { body: { url } }); const n = parseICS(r.ics).length;
      await save('sources', Object.assign({}, S.sources, { ics: [...(S.sources?.ics || []), { id: Date.now().toString(36), name: $('#icN').value.trim() || 'Agenda', url }] }));
      if ($('#icRepl')?.checked) await save('agenda', Object.assign({}, S.agenda, { files: [] }));
      await syncCalendars(true); $('#dlg').close(); toast(n + ' événements trouvés.'); renderAll();
    } catch (e) { $('#icErr').textContent = msgErreur(e, 'Lecture impossible'); $('#icOk').disabled = false; }
  };
}
async function healthHowDialog() {
  const tok = me?.ingest_token || '';
  const ua = navigator.userAgent, ios = /iPhone|iPad/.test(ua), android = /Android/.test(ua);
  $('#dlgBody').innerHTML = `<h3>Sommeil et récupération</h3>
   <div class="seg2"><button class="btn sm ${!ios ? 'pri' : ''}" data-os="a">Android</button><button class="btn sm ${ios ? 'pri' : ''}" data-os="i">iPhone</button></div>
   <div id="osA" ${ios ? 'hidden' : ''}><p class="small">Samsung Health, Garmin Connect et COROS savent écrire dans <b>Health Connect</b>, le coffre santé d'Android. L'appli Mon Coach pour Android le lit à chaque ouverture.</p>
    <div class="tip" style="margin-top:0"><b>Tu es dans le navigateur.</b> La lecture du sommeil ne marche que dans l'<b>appli Mon Coach</b> installée (icône carrée orange sur fond vert). Ouvre-la, connecte-toi avec le même e-mail, et un bouton <b>« Connecter Health Connect »</b> apparaît sur l'écran Aujourd'hui.</div><ol class="small"><li>Dans Garmin Connect / COROS / Samsung Health : Paramètres → Health Connect → autorise le <b>sommeil</b>, la <b>VFC</b> et la <b>FC au repos</b>.</li><li>Installe l'appli Mon Coach Android ${APK_URL ? `: <a href="${esc(APK_URL)}">télécharger l'APK</a>` : '(lien fourni par ton coach)'} et connecte-toi avec le même compte.</li><li>Profil → Sources → Sommeil → Connecter, puis autorise la lecture.</li></ol></div>
   <div id="osI" ${ios ? '' : 'hidden'}><p class="small">Garmin, COROS et Samsung peuvent écrire dans <b>Apple Santé</b>. Un Raccourci envoie chaque matin ta nuit à ton compte.</p>
    <ol class="small"><li>Appli <b>Raccourcis</b> → Automatisation → Nouvelle → Heure de la journée, 9:00, tous les jours, « Exécuter immédiatement ».</li>
    <li>Action <b>Rechercher des échantillons de santé</b> : Type = Analyse du sommeil, Date de début = dans les derniers 1 jour. Puis <b>Calculer les statistiques</b> → Somme, sur la Durée (en heures).</li>
    <li>Action <b>Rechercher des échantillons de santé</b> : Variabilité du rythme cardiaque, derniers 1 jour, trier par date, limite 1. Idem pour Fréquence cardiaque au repos.</li>
    <li>Action <b>Obtenir le contenu de l'URL</b> : <code>${esc(FN_BASE)}</code>, Méthode POST, En-tête <code>x-ingest-token</code> = <code>${esc(tok)}</code>, Corps JSON : <code>sleep_hours</code>, <code>hrv_ms</code>, <code>resting_hr</code> (les résultats ci-dessus).</li></ol>
    <p class="small mut">Ce jeton est personnel : ne le partage pas. <button class="btn sm" id="rotTok">Changer de jeton</button></p></div>`;
  $('#dlg').showModal();
  $('#dlgBody').querySelectorAll('[data-os]').forEach(b => b.onclick = () => { $('#osA').hidden = b.dataset.os !== 'a'; $('#osI').hidden = b.dataset.os !== 'i'; $('#dlgBody').querySelectorAll('[data-os]').forEach(x => x.classList.toggle('pri', x === b)); });
  $('#rotTok').onclick = async () => { const { data: t } = await sb.rpc('rotate_ingest_token'); if (t) { me.ingest_token = t; healthHowDialog(); } };
}
function drawSources() { $('#srcBox').innerHTML = srcHTML(); bindSrc($('#srcBox')); }

export { PFIELDS, REFS, addIcsDialog, bindSrc, drawProfile, drawSources, editProfile, effProfile, healthHowDialog, refsHTML, refsInfo, srcHTML };
