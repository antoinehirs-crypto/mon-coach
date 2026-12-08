> **En sommeil (08/12/2026)** : Antoine n'a pas besoin du Play Store. L'appli Android est distribuée par la release GitHub (APK) et la PWA. Ce dossier est gardé pour plus tard ; les étapes AAB ont été retirées du workflow.

# Mon Coach sur le Play Store : test fermé

Rien n'est publié automatiquement. Le workflow « Appli Android » construit un fichier **AAB signé**
(format exigé par Google Play) et le dépose comme artefact ; c'est toi qui le téléverses dans la Play Console.

## Ce qui est prêt dans le dépôt

| Élément | Où |
|---|---|
| AAB signé, numéro de version croissant (numéro du build) | `.github/workflows/android.yml` (étapes « Play Store ») |
| Icône de l'appli (adaptative, toutes densités) | `android-res/` |
| Icône 512 × 512 et bannière 1024 × 500 | `docs/play-store/` |
| Captures d'écran (1080 × 2160, données fictives) | `docs/play-store/captures/` |
| Textes de la fiche + réponses « Sécurité des données » | `docs/play-store/fiche.md` |
| Politique de confidentialité | https://antoinehirs-crypto.github.io/mon-coach/privacy.html |
| Suppression du compte dans l'appli (exigée par Google) | Profil → « Supprimer mon compte… » (fonction `delete-account`) |

Identifiant de l'appli : `fr.moncoach.app` (définitif dès le premier envoi). Cible Android 16 (API 36), minimum Android 8.

## Les étapes, dans l'ordre

1. **Compte développeur Google Play** (25 $ une fois) : https://play.google.com/console/signup, compte « personnel ».
   Vérification d'identité demandée par Google.
2. **Clé d'envoi** (une fois, sur ton ordinateur, avec Java ou Android Studio installé) :
   ```
   keytool -genkeypair -v -keystore upload.jks -alias upload -keyalg RSA -keysize 2048 -validity 10000
   ```
   Garde `upload.jks` et son mot de passe en lieu sûr (hors du dépôt). Puis, dans GitHub → Settings →
   Secrets and variables → Actions, ajoute :
   - `ANDROID_UPLOAD_KEYSTORE_B64` : le fichier en base64 (`base64 -w0 upload.jks` sur Linux, `base64 -i upload.jks` sur Mac,
     `[Convert]::ToBase64String([IO.File]::ReadAllBytes("upload.jks"))` sous PowerShell) ;
   - `ANDROID_UPLOAD_KEYSTORE_PASSWORD` : le mot de passe ;
   - `ANDROID_UPLOAD_KEY_ALIAS` : `upload` ; `ANDROID_UPLOAD_KEY_PASSWORD` : le même mot de passe (sauf si tu en as mis un autre).
3. **Construire l'AAB** : Actions → « Appli Android » → Run workflow. À la fin, l'artefact `mon-coach-play-N`
   contient `mon-coach-N.aab`.
4. **Créer l'appli dans la Play Console** : nom « Mon Coach », langue français, appli gratuite.
   Accepte la **signature d'applications par Google Play** (Google garde la clé finale ; ta clé d'envoi peut être réinitialisée si tu la perds).
5. **Fiche** : copie les textes de `docs/play-store/fiche.md`, l'icône, la bannière et les captures.
6. **Contenu de l'appli** : politique de confidentialité (lien ci-dessus), accès à l'appli (donne un compte de test :
   e-mail + mot de passe d'un compte créé pour Google), annonces : non, classification du contenu (questionnaire), public cible : 18 ans et +,
   **Sécurité des données** (réponses dans `fiche.md`), **Health Connect** : déclaration des autorisations lues
   (sommeil, FC, VFC, FC repos, poids, VO2max) et de leur usage (calcul de la forme du jour).
7. **Test fermé** : Tester → Test fermé → créer une version, téléverser l'AAB, ajouter une liste de testeurs (adresses Gmail).
   Pour un **compte personnel récent**, Google exige **au moins 12 testeurs inscrits pendant 14 jours d'affilée**
   avant de pouvoir demander la mise en production.
8. Les testeurs acceptent l'invitation (lien de la Play Console), installent l'appli depuis le Play Store et la gardent 14 jours.

## Mises à jour

L'appli Android affiche le site en ligne : les changements du site arrivent sans nouvelle version.
Il ne faut renvoyer un AAB que si la partie Android change (autorisations, icône, plugins natifs) ; le numéro de version
augmente tout seul à chaque build.
