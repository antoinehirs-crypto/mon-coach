// Petits outils partagés : sélecteur DOM, échappement HTML, dates, constantes.

const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const APP_URL = location.origin + location.pathname;
const APK_URL = import.meta.env.VITE_APK_URL || '';
const FN_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/+$/, '') + '/fn/health-ingest';
/** Écran vide : une phrase qui explique + un bouton qui règle le problème (data-go, géré dans rendu.js). */
const emptyState = (txt, go, label) => `<div class="empty"><p class="small">${txt}</p>${go ? `<button class="btn sm pri" data-go="${go}">${label}</button>` : ''}</div>`;
const SPORTS = ['Course à pied', 'Trail', 'Triathlon', 'Vélo route', 'VTT / Gravel', 'Natation', 'Musculation', 'CrossFit / Hyrox', 'Football', 'Basket', 'Rugby', 'Handball', 'Volley', 'Tennis / Padel', 'Badminton', 'Escalade', 'Ski / Ski de fond', 'Aviron', 'Boxe / Combat', 'Danse', 'Randonnée / Marche', 'Autre'];

/* ---------- dates ---------- */
const p2 = n => String(n).padStart(2, '0');
const dkey = d => { d = new Date(d); return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()); };
const today = () => dkey(new Date());
const hm = d => { d = new Date(d); return p2(d.getHours()) + ':' + p2(d.getMinutes()); };
function monday(d) { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; }
const addD = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const ago = t => { if (!t) return null; const m = Math.round((Date.now() - t) / 6e4); return m < 1 ? 'à l\'instant' : m < 60 ? m + ' min' : m < 1440 ? Math.round(m / 60) + ' h' : Math.round(m / 1440) + ' j'; };
const fmtH = h => Math.floor(h) + 'h' + p2(Math.round(h % 1 * 60));

export { emptyState, $, APK_URL, APP_URL, FN_BASE, SPORTS, addD, ago, dkey, esc, fmtH, hm, monday, p2, today };
