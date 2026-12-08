import { sb } from './supa.js';
import { isNative } from './health.js';
import { initErrorLog } from './errlog.js';
import 'leaflet/dist/leaflet.css';
// Chaque onglet branche ses boutons au chargement de son module : on les charge tous.
import './ui/util.js';
import './ui/core.js';
import './ui/nav.js';
import './ui/agenda.js';
import './ui/strava.js';
import './ui/forme.js';
import './ui/plan.js';
import './ui/coach.js';
import './ui/parcours.js';
import './ui/bilan.js';
import './ui/profil.js';
import './ui/onboarding.js';
import './ui/admin.js';
import './ui/rappels.js';
import './ui/rendu.js';
import './ui/demarrage.js';
import { user } from './ui/core.js';
import { boot, handleEmailLink } from './ui/demarrage.js';
import { route } from './ui/nav.js';

initErrorLog(sb, () => user?.id, __BUILD__ + (isNative() ? ' · Android' : ' · web'));
route();
(async () => { if (sb) await handleEmailLink(); boot(); })();
if ('serviceWorker' in navigator && !isNative()) navigator.serviceWorker.register('sw.js').catch(() => { });
