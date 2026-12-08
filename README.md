# Mon Coach

Appli d'entraînement multisport, mobile d'abord. Elle croise ta **semaine type** (natation, club…) avec tes **cours** (présentiel ou visio), tes activités **Strava** et ton **sommeil** (Health Connect / Apple Santé) pour générer un plan polarisé réaliste.

- **Web** : Vite + JS, PWA, hébergée sur GitHub Pages.
- **Serveur** : Cloudflare Workers + base D1 (comptes, règles d'accès par utilisateur, fonctions Strava, agenda, santé, coach IA, intervals). Offre gratuite, sans carte. Voir [docs/CLOUDFLARE.md](docs/CLOUDFLARE.md).
- **Android** : Capacitor (affiche le site, et lit Health Connect via `@capgo/capacitor-health`). APK compilé par GitHub Actions.

👉 Mise en ligne pas à pas : [docs/GUIDE.md](docs/GUIDE.md)

## Structure
| Chemin | Rôle |
|---|---|
| `src/main.js`, `src/ui/` | Interface : inscription → sources → semaine type, accueil, coach, agenda, suivi, profil, admin |
| `src/supa.js` | Client du serveur (comptes, requêtes `/db`, fonctions) |
| `src/planner.js` | Planificateur intégré : 80/20, +10 %/semaine max, semaine allégée, rien de dur autour des examens |
| `src/ics.js` | Lecture iCal (récurrences, exceptions), détection présentiel ou visio |
| `src/health.js` | Lecture Health Connect (appli Android) |
| `worker/migrations` | Schéma D1, premier inscrit = admin |
| `worker/src` | Serveur : `auth`, `db` (règles d'accès), `strava`, `fns` (agenda, santé, intervals, suppression, migration), `coach-ai` (Gemini Pro → Flash → Groq, facultatif) |
| `.github/workflows` | Déploiement automatique (Cloudflare + Pages) et APK Android |

## Développement local
```bash
npm install
(cd worker && npm install && npx wrangler d1 migrations apply mon-coach --local && npx wrangler dev --local) &
VITE_API_URL=http://localhost:8787 npm run dev
```
