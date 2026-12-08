// Parcours de course depuis la maison, GPX et envoi de la séance à la montre.
import { fn } from '../supa.js';
import { isNative } from '../health.js';
import L_ from 'leaflet';
import { geocode, loop, trackRoute, gpx } from '../routes.js';
import { buildWorkout, stepsText, TERRAINS } from '../workout.js';
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { S, save, strava } from './core.js';
import { effProfile } from './profil.js';
import { toast } from './rendu.js';
import { connectStrava } from './strava.js';
import { $, dkey, esc } from './util.js';

/* ---------- course : parcours depuis la maison + séance pour la montre ---------- */
let rmap = null, rState = null;
const runType = s => s.type || (/seuil|vma|fraction|côte|cote|fartlek|intermittent|piste/i.test((s.titre || '') + ' ' + (s.intensite || '')) || s.dur ? 'qualite' : /longue/i.test(s.titre || '') ? 'long' : 'facile');
function runDialog(s, date) {
  const type = runType(s);
  rState = { s, date: new Date(date), type, terrain: type === 'qualite' ? 'nature' : 'route', seed: 0, route: null, src: S.profile?.routeSrc === 'strava' ? 'strava' : 'app' };
  $('#dlgBody').innerHTML = `<h3>${esc(s.titre)}</h3><p class="small mut">${esc(new Date(date).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }))} · ${esc(s.duree_min)} min</p>
    <label>Itinéraire</label>
    <div class="seg" id="rSrc" role="group" style="grid-template-columns:1fr 1fr;margin-top:4px"><button data-src="app" aria-pressed="${rState.src === 'app'}">Généré par l'appli</button><button data-src="strava" aria-pressed="${rState.src === 'strava'}">Mes itinéraires Strava</button></div>
    <div id="rStrava" hidden></div>
    <div id="rHome"></div>
    <label>${type === 'qualite' ? 'Où veux-tu la faire ?' : 'Quel parcours ?'}</label>
    <div class="chips" id="rTer">${TERRAINS[type === 'qualite' ? 'qualite' : 'facile'].map(([k, l]) => `<button class="chip" data-t="${k}" aria-pressed="${k === rState.terrain}">${l}</button>`).join('')}</div>
    <div id="rMap" class="rmap"></div><p class="small" id="rInfo"></p>
    <div class="row" style="gap:8px"><button class="btn sm" id="rOther">Autre parcours</button><button class="btn sm pri" id="rGpx" disabled>Parcours GPX (COROS, Garmin)</button></div>
    <p class="small mut" style="margin:6px 0 0">COROS : Profil → Parcours → importer le GPX. Garmin : Garmin Connect → Entraînement → Parcours → Importer.</p>
    <div id="rWk"></div>`;
  if (!$('#dlg').open) $('#dlg').showModal();
  $('#rTer').querySelectorAll('[data-t]').forEach(b => b.onclick = () => { rState.terrain = b.dataset.t; rState.seed = 0; $('#rTer').querySelectorAll('[data-t]').forEach(x => x.setAttribute('aria-pressed', x === b)); runRefresh(); });
  $('#rOther').onclick = () => { rState.seed++; runRefresh(); };
  $('#rGpx').onclick = runGpx;
  $('#rSrc').querySelectorAll('[data-src]').forEach(b => b.onclick = () => {
    rState.src = b.dataset.src; rState.route = null;
    $('#rSrc').querySelectorAll('[data-src]').forEach(x => x.setAttribute('aria-pressed', x === b));
    if ((S.profile?.routeSrc || 'app') !== rState.src) save('profile', Object.assign({}, S.profile, { routeSrc: rState.src }));
    runRefresh();
  });
  runRefresh();
}
/* Source Strava : l'API ne génère pas d'itinéraire, on lit ceux créés dans Strava (générateur d'itinéraires, abonnement). */
let stravaRoutes = null;
async function stravaRefresh() {
  const st = rState, box = $('#rStrava'), min = +st.s.duree_min || 45;
  const target = Math.max(3, Math.round(min / 5.8 * 10) / 10);
  box.hidden = false; $('#rOther').hidden = true; $('#rMap').hidden = true; $('#rGpx').disabled = !st.route;
  const head = `<p class="small" style="margin:6px 0">Strava crée de très bons itinéraires (abonnement Strava). Crée-le dans Strava, enregistre-le, puis choisis-le ici. Cible pour cette séance : ~${target} km.</p>
    <a class="btn sm" href="https://www.strava.com/maps/create" target="_blank" rel="noopener">Créer un itinéraire sur Strava ↗</a> <button class="btn sm" id="rsReload">Actualiser</button>`;
  if (!strava?.connected) { box.innerHTML = head + '<p class="small mut">Connecte d\'abord Strava (onglet Profil).</p>'; return; }
  if (!stravaRoutes) {
    box.innerHTML = head + '<p class="small mut">Lecture de tes itinéraires Strava…</p>';
    try { stravaRoutes = (await fn('strava-routes', { method: 'GET' })).routes; } catch (e) { stravaRoutes = null; box.innerHTML = head + `<p class="small">Strava : ${esc(e.message)}</p>`; $('#rsReload').onclick = () => { stravaRoutes = null; stravaRefresh(); }; return; }
    if (rState !== st || st.src !== 'strava') return;
  }
  const list = stravaRoutes.filter(r => r.type !== 'ride').sort((a, b) => Math.abs(a.km - target) - Math.abs(b.km - target));
  box.innerHTML = head + (list.length ? `<div class="rlist">${list.slice(0, 12).map(r => `<button class="chip" data-rid="${esc(r.id)}" aria-pressed="${st.route?.sid === r.id}">${r.starred ? '★ ' : ''}${esc(r.name)} · ${r.km} km · ${r.dplus} m D+</button>`).join('')}</div>`
    : `<p class="small mut">Aucun itinéraire de course trouvé dans ton compte Strava.</p>`) +
    `<p class="small mut" style="margin:6px 0 0">Tes itinéraires privés n'apparaissent pas ? <a href="#" id="rsAll">Autorise Strava à les partager</a>.</p>`;
  $('#rsReload').onclick = () => { stravaRoutes = null; stravaRefresh(); };
  $('#rsAll').onclick = e => { e.preventDefault(); connectStrava(true); };
  box.querySelectorAll('[data-rid]').forEach(b => b.onclick = async () => {
    const meta = list.find(r => r.id === b.dataset.rid);
    $('#rInfo').textContent = 'Chargement de l\'itinéraire Strava…';
    try {
      const { gpx: raw } = await fn('strava-routes', { body: { id: meta.id } });
      const doc = new DOMParser().parseFromString(raw, 'application/xml');
      const coords = [...doc.querySelectorAll('trkpt, rtept')].map(p => { const e = p.querySelector('ele'); return [+p.getAttribute('lon'), +p.getAttribute('lat'), e ? +e.textContent : null]; }).filter(c => isFinite(c[0]) && isFinite(c[1]));
      if (coords.length < 2) throw new Error('itinéraire vide');
      if (rState !== st || st.src !== 'strava') return;
      st.route = { sid: meta.id, nom: meta.name, coords, km: meta.km, dplus: meta.dplus, raw, strava: true };
      box.querySelectorAll('[data-rid]').forEach(x => x.setAttribute('aria-pressed', x === b));
      $('#rInfo').innerHTML = `Itinéraire Strava <b>${esc(meta.name)}</b> : ${meta.km} km, ${meta.dplus} m de D+.`;
      $('#rMap').hidden = false;
      const s0 = coords[0]; drawRunMap(S.profile?.home || { lat: s0[1], lon: s0[0] }, st.route); $('#rGpx').disabled = false;
    } catch (e) { $('#rInfo').textContent = 'Strava : ' + e.message; }
  });
}
function homeBox() {
  const h = S.profile?.home;
  $('#rHome').innerHTML = h ? `<p class="small">Départ et arrivée : <b>${esc(h.label)}</b> · <a href="#" id="rHomeEd">changer</a></p>` :
    `<label for="rAddr">Ton domicile (départ et arrivée des parcours)</label><div class="row"><input id="rAddr" placeholder="Adresse, ex : 12 rue …, Versailles" style="flex:1 1 200px"><button class="btn sm" id="rAddrOk">OK</button></div><p class="small mut" style="margin:4px 0 0">Ou <a href="#" id="rGeo">utilise ta position actuelle</a>. Gardé dans ton compte privé.</p>`;
  const setHome = async home => { await save('profile', Object.assign({}, S.profile, { home })); runRefresh(); };
  const ed = $('#rHomeEd'); if (ed) ed.onclick = e => { e.preventDefault(); const p = Object.assign({}, S.profile); delete p.home; save('profile', p); runRefresh(); };
  const ok = $('#rAddrOk'); if (ok) ok.onclick = async () => { try { ok.disabled = true; await setHome(await geocode($('#rAddr').value)); } catch (e) { toast(e.message); ok.disabled = false; } };
  const g = $('#rGeo'); if (g) g.onclick = e => { e.preventDefault(); navigator.geolocation?.getCurrentPosition(pos => setHome({ lat: +pos.coords.latitude.toFixed(5), lon: +pos.coords.longitude.toFixed(5), label: 'ma position' }), err => toast((err && err.code === 1 ? 'Position refusée' : 'Position introuvable') + ' : tape ton adresse à la place (ou mets à jour l\'appli Android).'), { enableHighAccuracy: true, timeout: 15000 }); };
  return h;
}
async function runRefresh() {
  const st = rState, home = homeBox(), refs = effProfile().refs || {}, sp = (() => { const m = String(refs.seuil || '').match(/(\d+):(\d+)/); return m ? +m[1] * 60 + +m[2] : null; })();
  const min = +st.s.duree_min || 45;
  // séance structurée
  const w = buildWorkout({ type: st.type, terrain: st.terrain, min, refs, niveau: S.profile?.niveau, cote: st.route?.cote });
  st.w = w; drawWorkout();
  if (st.src === 'strava') { $('#rHome').hidden = true; $('#rTer').previousElementSibling.hidden = st.type !== 'qualite'; $('#rTer').hidden = st.type !== 'qualite'; if (!st.route) $('#rInfo').textContent = ''; return stravaRefresh(); }
  $('#rStrava').hidden = true; $('#rHome').hidden = false; $('#rOther').hidden = false; $('#rTer').hidden = false; $('#rTer').previousElementSibling.hidden = false;
  $('#rGpx').disabled = true;
  if (!home) { $('#rInfo').textContent = 'Indique ton domicile pour calculer un parcours.'; $('#rMap').hidden = true; return; }
  $('#rMap').hidden = false; $('#rInfo').textContent = 'Calcul du parcours…';
  const km = Math.max(3, Math.round(min * 60 / (st.type === 'qualite' ? (sp ? sp + 40 : 330) : (sp ? sp + 70 : 360)) * 10) / 10);
  const my = st.terrain + st.seed;
  try {
    const r = st.terrain === 'piste' ? await trackRoute(home) : await loop(home, km, st.terrain, st.seed);
    if (st.terrain + st.seed !== my || rState !== st) return;
    if (r.allerRetour) { r.coords = r.coords.concat(r.coords.slice().reverse()); r.km *= 2; r.dplus *= 2; }
    st.route = r;
    if (st.terrain === 'cotes') { st.w = buildWorkout({ type: st.type, terrain: st.terrain, min, refs, niveau: S.profile?.niveau, cote: r.cote }); drawWorkout(); }
    $('#rInfo').innerHTML = r.allerRetour ? `<b>${esc(r.nom)}</b> à ${(r.km / 2).toFixed(1)} km : l'aller sert d'échauffement, le retour de retour au calme. Total trajets ${r.km.toFixed(1)} km.` :
      `Boucle de <b>${r.km.toFixed(1)} km</b>, ${Math.round(r.dplus)} m de D+${r.cote ? ` · plus belle côte au km ${r.cote.km} (${r.cote.long} m à ${r.cote.pente} %)` : ''}.`;
    drawRunMap(home, r); $('#rGpx').disabled = false;
  } catch (e) { $('#rInfo').textContent = 'Parcours : ' + e.message + '. Réessaie avec « Autre parcours ».'; }
}
function drawRunMap(home, r) {
  if (rmap) { rmap.remove(); rmap = null; }
  rmap = L_.map('rMap', { zoomControl: false, attributionControl: true });
  L_.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 18, attribution: '© OpenStreetMap' }).addTo(rmap);
  const line = L_.polyline(r.coords.map(c => [c[1], c[0]]), { color: '#2f4a3a', weight: 4 }).addTo(rmap);
  L_.circleMarker([home.lat, home.lon], { radius: 7, color: '#c4673f', fillOpacity: 1 }).addTo(rmap).bindTooltip('Maison');
  if (r.point) L_.circleMarker([r.point[1], r.point[0]], { radius: 7, color: '#3b6ea8', fillOpacity: 1 }).addTo(rmap).bindTooltip(r.nom);
  if (r.cote && rState.terrain === 'cotes') L_.polyline(r.cote.seg.map(c => [c[1], c[0]]), { color: '#c4673f', weight: 7 }).addTo(rmap).bindTooltip('Côte');
  setTimeout(() => { rmap.invalidateSize(); rmap.fitBounds(line.getBounds(), { padding: [16, 16] }); }, 50);
}
async function runGpx() {
  const st = rState; if (!st?.route) return;
  const name = st.route.strava ? st.route.nom : 'Mon Coach - ' + (st.w?.titre || st.s.titre);
  await shareFile(name.replace(/[^\w\- ]+/g, '').trim().replace(/ +/g, '_') + '.gpx', st.route.raw || gpx(name, st.route.coords), name);
}
/** Partage d'un fichier : feuille de partage Android (appli native), sinon partage ou téléchargement du navigateur. */
async function shareFile(fname, text, title, mime = 'application/gpx+xml') {
  const zwo = /\.zwo$/.test(fname);
  if (isNative()) {
    try {
      const r = await Filesystem.writeFile({ path: fname, data: text, directory: Directory.Cache, encoding: Encoding.UTF8 });
      await Share.share({ title, files: [r.uri], dialogTitle: zwo ? 'Ouvrir avec Zwift, MyWhoosh…' : 'Ouvrir avec COROS ou Garmin Connect' });
      return;
    } catch (e) {
      if (/cancel/i.test(e.message || '')) return;
      if (!/not implemented|unimplemented/i.test(e.message || '')) { toast('Partage : ' + e.message); return; }
      toast('Mets à jour l\'appli Android pour envoyer le fichier directement.');
    }
  }
  const file = new File([text], fname, { type: mime });
  try { if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title }); return; } } catch (e) { if (e.name === 'AbortError') return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = fname; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
  toast(zwo ? 'Fichier .zwo téléchargé : mets-le dans Documents/Zwift/Workouts (ou importe-le dans MyWhoosh / TrainerRoad).' : 'GPX téléchargé : importe-le dans l\'appli COROS (Parcours) ou Garmin Connect.');
}
let icuState = null;
/** Bloc « Envoyer sur ma montre » (intervals.icu → COROS / Garmin). w = { titre, icu, type, texte } */
async function watchBox(b, w, date) {
  if (!b) return;
  b.innerHTML = '<p class="small mut">Chargement…</p>';
  if (!icuState) { try { icuState = await fn('intervals-push', { method: 'GET' }); } catch (e) { icuState = { configured: false, err: e.message }; } }
  if (!b.isConnected) return;
  const again = () => watchBox(b, w, date);
  if (icuState.configured) {
    b.innerHTML = `<button class="btn pri full" data-w="send">⌚ Envoyer sur ma montre</button><p class="small mut" style="margin:6px 0 0">Elle part sur intervals.icu${icuState.athlete ? ' (' + esc(icuState.athlete) + ')' : ''}, qui la transmet à COROS et Garmin Connect. Ouvre ensuite l'appli COROS (ou Garmin Connect) pour synchroniser : la séance apparaît sur la montre le ${esc(new Date(date).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }))}. · <a href="#" data-w="off">déconnecter</a></p>`;
    b.querySelector('[data-w=send]').onclick = async e => {
      const bt = e.currentTarget; bt.disabled = true;
      try { await fn('intervals-push', { body: { date: dkey(date), type: w.type || 'Run', name: 'Mon Coach · ' + w.titre, description: w.icu, uid: 'moncoach-' + dkey(date) + '-' + (w.type || 'Run') } }); bt.textContent = '✓ Envoyée'; toast('Séance envoyée. Synchronise l\'appli COROS ou Garmin Connect pour la voir sur la montre.'); }
      catch (err) { toast('Envoi : ' + err.message); bt.disabled = false; }
    };
    b.querySelector('[data-w=off]').onclick = async e => { e.preventDefault(); await fn('intervals-push', { body: { action: 'forget' } }); icuState = null; again(); };
  } else {
    b.innerHTML = `<details><summary class="btn pri full" style="list-style:none;text-align:center">⌚ Envoyer sur ma montre</summary><p class="small" style="margin:8px 0 4px"><b>Une seule fois</b> : relie ton compte intervals.icu (gratuit, déjà relié à ta COROS et à Garmin).</p><ol class="small" style="padding-left:18px;margin:0">
      <li>Sur <a href="https://intervals.icu/settings" target="_blank" rel="noopener">intervals.icu → Paramètres</a>, tout en bas : <i>Developer Settings</i> → copie l'<b>API key</b>.</li>
      <li>Colle-la ici, puis « Relier ».</li></ol>
      <div class="row" style="margin-top:6px"><input data-w="key" type="password" autocomplete="off" placeholder="Clé API intervals.icu" style="flex:1 1 180px"><button class="btn sm" data-w="save">Relier</button></div></details>
      <button class="btn full" data-w="copy" style="margin-top:8px">Copier la séance (pour la créer à la main)</button>`;
    b.querySelector('[data-w=save]').onclick = async e => { const bt = e.currentTarget; try { bt.disabled = true; await fn('intervals-push', { body: { action: 'save', key: b.querySelector('[data-w=key]').value } }); icuState = null; toast('Montre reliée via intervals.icu.'); again(); } catch (err) { toast(err.code === 'cle_refusee' ? 'Clé refusée par intervals.icu.' : 'Erreur : ' + err.message); bt.disabled = false; } };
    b.querySelector('[data-w=copy]').onclick = async () => { try { await navigator.clipboard.writeText(w.titre + '\n' + (w.texte || '')); toast('Séance copiée.'); } catch (e) { toast('Copie impossible.'); } };
  }
}
async function drawWorkout() {
  const w = rState.w, box = $('#rWk'); if (!box) return;
  const isQ = rState.type === 'qualite';
  box.innerHTML = `<h3 style="margin-top:16px">${esc(w.titre)}</h3><pre class="wk">${esc(stepsText(w))}</pre><p class="small mut">${esc(w.note || '')}</p>${isQ ? '<div id="icuBox"></div>' : ''}`;
  if (isQ) watchBox($('#icuBox'), { titre: w.titre, icu: w.icu, type: 'Run', texte: stepsText(w) }, rState.date);
}
$('#dlg').addEventListener('close', () => { if (rmap) { rmap.remove(); rmap = null; } rState = null; });

export { drawRunMap, drawWorkout, homeBox, icuState, rState, rmap, runDialog, runGpx, runRefresh, runType, shareFile, stravaRefresh, stravaRoutes, watchBox };
