// Navigation entre onglets (ancre de l'URL) et sous-onglets du Coach.
import { loadAdmin } from './admin.js';
import { drawAgendaCal } from './agenda.js';
import { drawProps } from './coach.js';
import { isAdmin, user } from './core.js';

/* ---------- navigation ---------- */
const VIEWS = ['aujourdhui', 'coach', 'agenda', 'suivi', 'profil', 'admin'];
let cTab = 'jour';
function setCTab(t) {
  cTab = t;
  document.querySelectorAll('#cTabs [data-ct]').forEach(b => b.setAttribute('aria-pressed', b.dataset.ct === t));
  ['jour', 'semaine', 'chat'].forEach(k => { const el = document.getElementById('ct-' + k); if (el) el.hidden = k !== t; });
}
document.querySelectorAll('#cTabs [data-ct]').forEach(b => b.onclick = () => { setCTab(b.dataset.ct); if (b.dataset.ct === 'jour') drawProps(); });
function route() {
  let h = (location.hash || '').slice(1);
  if (h === 'semaine') { h = 'coach'; setCTab('semaine'); }
  const id = VIEWS.includes(h) && (h !== 'admin' || isAdmin) ? h : 'aujourdhui';
  if (id === 'coach' && user && cTab === 'jour') setTimeout(drawProps, 0);
  document.querySelectorAll('.view').forEach(v => v.classList.toggle('on', v.id === 'v-' + id));
  document.querySelectorAll('#tabs a').forEach(a => a.toggleAttribute('aria-current', a.getAttribute('href') === '#' + id));
  if (id === 'admin') loadAdmin();
  if (id === 'agenda' && user) drawAgendaCal();
  scrollTo(0, 0);
}
addEventListener('hashchange', route);

export { VIEWS, cTab, route, setCTab };
