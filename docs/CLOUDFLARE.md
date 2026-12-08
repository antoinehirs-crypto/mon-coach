# Serveur Mon Coach sur Cloudflare (gratuit)

Depuis décembre 2026, Mon Coach n'utilise plus Supabase. Le serveur tourne sur **Cloudflare Workers**, avec une base **D1** (SQLite). Les deux sont gratuits, sans carte bancaire, et le jeton de déploiement n'expire pas.

Limites de l'offre gratuite (largement suffisantes pour une dizaine de personnes) : 100 000 requêtes par jour, 5 millions de lignes lues et 100 000 lignes écrites par jour, 5 Go de base. Rien n'est mis en pause faute de visites.

---

## 1. Créer le compte (5 minutes)
1. Inscris-toi sur https://dash.cloudflare.com/sign-up (offre **Free**, aucune carte demandée). Valide l'e-mail.
2. Dans le menu de gauche, ouvre **Compute (Workers) → Workers & Pages**. La première fois, Cloudflare te demande de choisir ton sous-domaine `….workers.dev` : prends ce que tu veux (par exemple `antoine`). L'adresse du serveur sera `https://mon-coach-api.<sous-domaine>.workers.dev`.
3. Sur la même page (colonne de droite) ou dans l'URL du tableau de bord, copie l'**Account ID** (32 caractères) → `CLOUDFLARE_ACCOUNT_ID`.

## 2. Créer le jeton de déploiement
1. Avatar en haut à droite → **Profile → API Tokens → Create Token**.
2. Choisis le modèle **Edit Cloudflare Workers** (*Use template*).
3. Ajoute une ligne de permission : **Account → D1 → Edit**.
4. *Account Resources* : ton compte. *TTL* : laisse vide (pas d'expiration).
5. **Continue to summary → Create Token**, puis copie le jeton (il ne s'affiche qu'une fois) → `CLOUDFLARE_API_TOKEN`.

## 3. Coller dans GitHub
Dépôt → **Settings → Secrets and variables → Actions → Secrets → New repository secret** :

| Nom | Valeur |
|---|---|
| `CLOUDFLARE_API_TOKEN` | étape 2 |
| `CLOUDFLARE_ACCOUNT_ID` | étape 1.3 |
| `STRAVA_CLIENT_SECRET` | déjà en place |
| `GEMINI_API_KEY`, `GROQ_API_KEY` | facultatifs (coach IA gratuit) |

Les anciens secrets et variables `SUPABASE_*` ne servent plus : tu peux les supprimer.

## 4. Déployer
Onglet **Actions → « Déployer Mon Coach » → Run workflow** (ou pousse sur `main`). Le premier passage :
- crée la base D1 `mon-coach` et y applique le schéma (`worker/migrations`) ;
- publie le serveur `mon-coach-api` et pousse les secrets (un `AUTH_PEPPER` aléatoire est créé une seule fois, ne le supprime pas sinon les mots de passe ne marchent plus) ;
- construit le site avec l'adresse du serveur et le publie sur GitHub Pages.

Facultatif : une fois l'adresse du serveur connue (journal du job « Serveur Cloudflare »), mets-la dans la variable `API_URL` (onglet *Variables*). L'APK Android et les déploiements sans jeton Cloudflare l'utilisent.

## 5. Reprendre tes données
1. Ouvre le site **sur le téléphone ou le navigateur où tu étais déjà connecté** à l'ancienne version.
2. **Crée ton compte** avec la même adresse e-mail (le premier inscrit redevient admin).
3. Au premier démarrage, l'appli recopie toute seule ton profil, ta semaine type, tes agendas, ton plan, tes check-ins et tes données de santé depuis l'ancien serveur ou depuis le cache du téléphone. Un message le confirme.
4. **Reconnecte Strava** (Profil → Sources → Strava) : les jetons Strava restaient sur l'ancien serveur. Tes activités sont réimportées (12 mois).
5. Tes amis font pareil : compte avec le même e-mail, puis Strava.

## Différences avec Supabase
- **Mot de passe oublié** : pas d'e-mail automatique. L'admin ouvre **Admin → la personne → « Mot de passe temporaire »** et le lui transmet ; elle le change ensuite dans **Profil → Changer le mot de passe**.
- Sessions de 180 jours, prolongées à chaque ouverture.
- Les règles d'accès (chacun ne voit que ses données, l'admin voit un résumé) sont dans `worker/src/db.js`.

## Développement local
```bash
cd worker && npm install
npx wrangler d1 migrations apply mon-coach --local
npx wrangler dev --local            # serveur sur http://localhost:8787
# dans un autre terminal, à la racine :
VITE_API_URL=http://localhost:8787 npm run dev
```
Secrets locaux dans `worker/.dev.vars` (non versionné) : `AUTH_PEPPER=…`, `STRAVA_CLIENT_SECRET=…`.
