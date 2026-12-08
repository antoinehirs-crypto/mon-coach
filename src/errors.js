// Messages d'erreur lisibles : les fonctions serveur renvoient un code (« strava_non_connecte »…),
// on le traduit en une phrase qui dit quoi faire. Repli : le message brut, sans jargon HTTP.
const MSG = {
  // réseau / session
  reseau: 'Pas de connexion internet. Réessaie quand le réseau revient : tes changements sont gardés sur le téléphone.',
  session_invalide: 'Ta session a expiré. Déconnecte-toi puis reconnecte-toi.',
  jeton_invalide: 'Ta session a expiré. Déconnecte-toi puis reconnecte-toi.',
  jeton_manquant: 'Ta session a expiré. Déconnecte-toi puis reconnecte-toi.',
  suspendu: 'Ton accès est suspendu. Contacte la personne qui t\'a partagé l\'appli.',
  // Strava
  strava_non_configure: 'Strava n\'est pas encore configuré côté serveur (clé de l\'appli Strava manquante).',
  strava_non_connecte: 'Strava n\'est pas relié : Profil → Sources → Strava → Connecter.',
  non_connecte: 'Strava n\'est pas relié : Profil → Sources → Strava → Connecter.',
  echange_refuse: 'Strava a refusé la connexion. Réessaie ; si tu n\'es pas le propriétaire de l\'appli, elle est peut-être encore limitée à 1 athlète.',
  rafraichissement_refuse: 'Strava ne répond plus pour ce compte : reconnecte Strava (Profil → Sources).',
  limite_strava: 'Strava limite le nombre de lectures : réessaie dans 15 minutes.',
  code_manquant: 'Connexion Strava annulée.',
  athlete_inconnu: 'Compte Strava inconnu : reconnecte Strava.',
  export_refuse: 'Strava refuse l\'export de cet itinéraire (privé ?). Reconnecte Strava en autorisant les activités privées.',
  // agenda
  url_invalide: 'Ce lien d\'agenda n\'est pas valide : il doit commencer par https:// (ou webcal://).',
  url_refusee: 'Ce lien d\'agenda est refusé (adresse locale ou non publique).',
  pas_un_agenda: 'Ce lien ne renvoie pas un agenda iCal. Dans Google Agenda, prends « Adresse secrète au format iCal ».',
  lecture_impossible: 'Agenda injoignable pour l\'instant. Vérifie le lien ou réessaie plus tard.',
  // coach IA
  ia_non_configuree: 'Le coach IA gratuit n\'est pas encore activé (clé Gemini ou Groq à ajouter dans GitHub). Les séances et le plan marchent quand même avec les règles intégrées.',
  quota_ia: 'Le coach IA a atteint sa limite gratuite du jour. Les règles intégrées prennent le relais jusqu\'à demain.',
  ia_erreur: 'Le coach IA n\'a pas répondu. Les règles intégrées prennent le relais.',
  prompt_vide: 'Écris ta question avant d\'envoyer.',
  // montre (intervals.icu)
  intervals_non_configure: 'Relie d\'abord ton compte intervals.icu (clé API) pour envoyer la séance à la montre.',
  cle_invalide: 'Clé intervals.icu invalide : copie-la à nouveau depuis intervals.icu → Settings → Developer.',
  cle_refusee: 'Clé intervals.icu refusée : vérifie-la dans intervals.icu → Settings → Developer.',
  envoi_refuse: 'intervals.icu a refusé la séance. Réessaie, ou exporte le fichier .zwo.',
  seance_invalide: 'Séance incomplète : choisis-la à nouveau.',
  // santé / divers
  lecture_refusee: 'Lecture refusée par le serveur. Réessaie ; si ça continue, regarde « Erreurs récentes » dans l\'admin.',
  ecriture: 'Enregistrement impossible pour l\'instant. Réessaie dans un moment.',
  json_invalide: 'Réponse illisible du serveur. Réessaie dans un moment.',
  id_invalide: 'Élément introuvable. Recharge la page.',
};

/** Code d'erreur normalisé (code serveur, ou « reseau » quand le fetch n'aboutit pas). */
export function errCode(e) {
  if (!e) return '';
  if (e.code && MSG[e.code]) return e.code;
  const m = String(e.message || e);
  if (/Failed to fetch|NetworkError|Load failed|network/i.test(m) || (typeof navigator !== 'undefined' && navigator.onLine === false)) return 'reseau';
  const k = Object.keys(MSG).find(k => m.startsWith(k));
  return k || '';
}

/** Phrase à montrer à l'utilisateur. `quoi` préfixe le message brut quand le code est inconnu (« Strava », « Agenda »…). */
export function msgErreur(e, quoi = '') {
  const k = errCode(e);
  if (k) return MSG[k];
  const m = String(e?.message || e || 'erreur inconnue').replace(/^HTTP (\d+)$/, (_, c) => c >= 500 ? 'le serveur ne répond pas, réessaie dans un moment' : 'requête refusée (' + c + ')');
  return (quoi ? quoi + ' : ' : '') + m;
}
