// Résumé pour l'admin, accès des inscrits, journal des erreurs.
import { sb } from '../supa.js';
import { slots } from './agenda.js';
import { S, health, isAdmin, me, strava, user } from './core.js';
import { readiness } from './forme.js';
import { doneMin, planMin } from './plan.js';
import { toast } from './rendu.js';
import { loadStats } from './strava.js';
import { $, ago, esc, today } from './util.js';

/* ---------- résumé pour l'admin + accès ---------- */
let lastPush = '';
async function pushSummary() {
  if (!user) return;
  const p = S.profile || {}, L = loadStats(), pl = S.plan;
  const summary = { niveau: p.niveau || '', objectif: p.objectif || '', date: p.date || '', heures: p.heures || '', prevu: pl ? planMin(pl) : 0, fait: pl ? doneMin(pl) : 0, planSemaine: pl?.semaine || '', forme: readiness(), h7: L ? +L.h7.toFixed(1) : null, tsb: L ? L.tsb : null, strava: !!strava?.connected, agenda: !!((S.sources?.ics || []).length || (S.agenda?.files || []).length), sommeil: !!health.length, creneaux: slots().length };
  const sig = JSON.stringify([p.prenom, p.sports, summary, today()]); if (sig === lastPush) return; lastPush = sig;
  await sb.from('profiles').update({ prenom: p.prenom || '', sports: p.sports || [], summary, last_seen: new Date().toISOString() }).eq('id', user.id);
}
function drawAccess() {
  const sus = me?.status === 'suspendu' && !isAdmin;
  $('#blocked').classList.toggle('on', sus); if (sus) $('#blockedTxt').textContent = me.motif || 'Contacte la personne qui t\'a partagé l\'appli.';
  $('#coachNote').hidden = !me?.note; $('#coachNoteTxt').textContent = me?.note || '';
}
let MEM = [];
async function loadAdmin() {
  if (!isAdmin) return;
  const { data: rows, error } = await sb.from('profiles').select('id,email,prenom,sports,role,status,motif,note,summary,created_at,last_seen').order('last_seen', { ascending: false });
  if (error) { $('#admList').innerHTML = '<p class="err">Lecture des inscrits impossible.</p>'; return; }
  MEM = rows || []; drawAdmin(); loadErrors();
}
async function loadErrors() {
  const { data: rows, error } = await sb.from('client_errors').select('id,user_id,at,lieu,message,version,appareil').order('at', { ascending: false }).limit(50);
  const box = $('#admErr');
  if (error) { box.innerHTML = '<p class="small mut">Journal indisponible (schéma pas encore appliqué ?).</p>'; return; }
  $('#admErrClear').hidden = !rows.length;
  box.innerHTML = rows.length ? rows.map(r => { const m = MEM.find(x => x.id === r.user_id); return `<div class="ev"><time>${esc(new Date(r.at).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }))}</time><span><b>${esc(r.lieu)}</b> · ${esc(r.message)}<br><span class="small mut">${esc(m?.prenom || m?.email || 'inconnu')} · ${esc(r.version)}</span></span></div>`; }).join('') : '<p class="small mut">Aucune erreur. Tout roule.</p>';
}
$('#admErrClear').onclick = async () => { const { error } = await sb.from('client_errors').delete().gte('id', 0); if (error) toast('Effacement refusé.'); loadErrors(); };
function drawAdmin() {
  const q = $('#admQ').value.trim().toLowerCase(), f = $('#admF').value, now = Date.now(), seen = m => new Date(m.last_seen).getTime();
  const act = MEM.filter(m => now - seen(m) < 7 * 864e5).length, sus = MEM.filter(m => m.status === 'suspendu').length;
  $('#admKpi').innerHTML = [['Inscrits', MEM.length], ['Actifs 7 j', act], ['Suspendus', sus], ['Avec Strava', MEM.filter(m => m.summary?.strava).length]].map(([l, v]) => `<div><span class="mono">${esc(l)}</span><span class="v">${esc(v)}</span></div>`).join('');
  const shown = MEM.filter(m => (!q || JSON.stringify([m.prenom, m.email, m.sports, m.summary?.niveau, m.summary?.objectif]).toLowerCase().includes(q)) && (!f || (f === 'suspendu' ? m.status === 'suspendu' : f === 'actif' ? m.status !== 'suspendu' && now - seen(m) < 14 * 864e5 : now - seen(m) >= 14 * 864e5)));
  $('#admList').innerHTML = shown.length ? shown.map(m => {
    const s = m.status === 'suspendu', sm = m.summary || {}, pct = sm.prevu ? Math.round(sm.fait / sm.prevu * 100) : null, self = m.id === user.id;
    return `<div class="mem"><div><b>${esc(m.prenom || 'Sans nom')}</b> ${m.role === 'admin' ? '<span class="badge n">Admin</span> ' : ''}${s ? '<span class="badge">Suspendu</span>' : now - seen(m) < 7 * 864e5 ? '<span class="badge ok">Actif</span>' : '<span class="badge n">Inactif</span>'}<div class="small mut">${esc(m.email)} · ${esc((m.sports || []).join(', '))}${sm.niveau ? ' · ' + esc(sm.niveau) : ''}</div></div>
    <div class="row" style="justify-content:flex-end"><button class="btn sm" data-msg="${esc(m.id)}">Message</button>${self ? '' : `<button class="btn sm${s ? '' : ' danger'}" data-sus="${esc(m.id)}">${s ? 'Réactiver' : 'Suspendre'}</button>`}</div>
    <div class="small">${esc(sm.objectif || '—')}${sm.date ? ' · ' + esc(sm.date) : ''} · ${esc(sm.heures || '?')} h/sem · semaine : ${pct == null ? 'pas de plan' : esc(pct) + ' % fait'}${sm.tsb != null ? ' · fraîcheur ' + esc(sm.tsb) : ''}${sm.forme != null ? ' · forme ' + esc(sm.forme) + '/100' : ''}</div>
    <div class="small mut">Vu il y a ${esc(ago(seen(m)) || '?')} · inscrit le ${new Date(m.created_at).toLocaleDateString('fr-FR')} · ${sm.strava ? 'Strava ✓' : 'sans Strava'} · ${sm.agenda ? 'agenda ✓' : 'sans agenda'} · ${sm.sommeil ? 'sommeil ✓' : 'sans sommeil'}${m.note ? ' · message : « ' + esc(m.note.slice(0, 60)) + ' »' : ''}</div></div>`;
  }).join('') : '<p class="small mut">Personne pour l\'instant. Partage le lien depuis l\'onglet Profil.</p>';
  $('#admList').querySelectorAll('[data-sus]').forEach(b => b.onclick = async () => {
    const m = MEM.find(x => x.id === b.dataset.sus), to = m.status === 'suspendu' ? 'actif' : 'suspendu';
    b.disabled = true; const { error } = await sb.from('profiles').update({ status: to }).eq('id', m.id); if (error) b.textContent = 'Refusé'; else loadAdmin();
  });
  $('#admList').querySelectorAll('[data-msg]').forEach(b => b.onclick = () => {
    const m = MEM.find(x => x.id === b.dataset.msg);
    $('#dlgBody').innerHTML = `<h3>Message pour ${esc(m.prenom || 'cet inscrit')}</h3><p class="small mut">Il s'affiche en haut de son écran Aujourd'hui. Laisse vide pour l'effacer.</p><textarea id="admNote" rows="4">${esc(m.note || '')}</textarea><label for="admMotif">Motif affiché si suspendu</label><input id="admMotif" value="${esc(m.motif || '')}"><button class="btn pri" id="admSave" style="margin-top:10px">Enregistrer</button><hr style="border:0;border-top:1px solid var(--line);margin:16px 0 10px"><p class="small mut" style="margin:0 0 6px">Mot de passe oublié ? Donne-lui un mot de passe provisoire (ses autres sessions sont fermées).</p><button class="btn sm" id="admReset">Créer un mot de passe provisoire</button><p class="small" id="admResetOut"></p>`;
    $('#dlg').showModal(); $('#admSave').onclick = async () => { const { error } = await sb.from('profiles').update({ note: $('#admNote').value.trim(), motif: $('#admMotif').value.trim() }).eq('id', m.id); if (error) $('#admSave').textContent = 'Refusé'; else { $('#dlg').close(); loadAdmin(); } };
    $('#admReset').onclick = async () => { try { const r = await sb.adminReset(m.id); $('#admResetOut').innerHTML = `Mot de passe provisoire : <b class="mono">${esc(r.temp)}</b>. Envoie-le-lui ; il pourra le changer dans Profil.`; } catch (e) { $('#admResetOut').textContent = 'Refusé : ' + e.message; } };
  });
}

export { MEM, drawAccess, drawAdmin, lastPush, loadAdmin, loadErrors, pushSummary };
