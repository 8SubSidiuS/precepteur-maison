// Le générateur de l’édition familiale autonome fixe cette valeur à true.
// Elle ne dit rien sur les autorisations du parent ou sur une session Claude.
export const localEdition = true;
export type Installation = 'local' | 'unconfigured' | 'hosted';
export const guideTopics = [
  { id: 'photo', label: 'Partir d’une photo', keywords: 'scanner cahier image cours leçon devoir feuille corriger QR code téléphone' },
  { id: 'connexion', label: 'Utiliser Claude avec Précepteur', keywords: 'connecter autoriser droits MCP compte connecteur configuration' },
  { id: 'exemples', label: 'Que demander au connecteur MCP ?', keywords: 'claude outils exemples demandes prompts anglais voix illustration' },
  { id: 'preparation', label: 'Régler le profil et les aides', keywords: 'classe âge confort lecture enfant clavier' },
  { id: 'conserver', label: 'Retrouver le travail de mon enfant', keywords: 'sauvegarde transfert appareil synchronisation' },
  { id: 'echeances', label: 'Préparer un contrôle et les révisions', keywords: 'date prévenir rappels notifications aide examen' },
  { id: 'retrouver', label: 'Une fiche manque sur l’écran de mon enfant', keywords: 'introuvable absent retrouver envoi reçu réception ordinateur téléphone brouillon archives doublon invisible appareil destinataire dépannage' },
  { id: 'essai', label: 'Essayer un devoir sans l’envoyer', keywords: 'premier exemple test simulation étapes découper aperçu sans compte sans IA fatigue' },
  { id: 'accords', label: 'Choisir ce que je partage', keywords: 'confidentialité IA corrections Codex photos voix autorisations données' },
];

export type RequestKind = 'lesson' | 'homework';
const fromPhoto = 'Avec le connecteur Précepteur, utilise les photos jointes. Confirme avec moi le destinataire, la classe et la matière avant de créer le brouillon. Vérifie si ce travail existe déjà pour éviter un doublon. Respecte les consignes du professeur. Recopie les passages utiles et signale les mots, nombres ou figures incertains. Attends ma confirmation en cas de doute. ';
const review = ' Vérifie la cohérence des questions, des supports et du corrigé. Donne-moi le lien du brouillon à relire. Ne publie rien, même si l’envoi direct est autorisé. Ne génère aucun son sans mon accord.';
export const photoRequests: Record<RequestKind, string> = {
  lesson: fromPhoto + 'À partir des notions de cette feuille, prépare une courte leçon. Explique à quoi elles servent, montre un exemple différent avec un schéma si utile, puis propose deux questions progressives et un rappel. Laisse les exercices d’origine à faire par mon enfant.' + review,
  homework: fromPhoto + 'Prépare un devoir qui reprend les questions dans l’ordre, une étape à la fois. Conserve les valeurs, les unités et les documents nécessaires. Prévois un indice à la demande et une explication après la réponse.' + review,
};

export const examples = [
  { label: 'Faire le point sur le cartable', action: 'Lecture seule',
    text: 'Avec Précepteur, vérifie le profil avec moi. Résume les leçons à faire, terminées et archivées, les devoirs transmis par le connecteur et les dates connues. Distingue réception et travail terminé. Quelle est la prochaine décision à prendre ? Donne-moi le lien, sans rien modifier.' },
  { label: 'Réviser avant un contrôle', action: 'Proposition de calendrier',
    text: 'Avec Précepteur, retrouve la leçon à réviser et demande-moi la date du contrôle si elle manque. Propose des séances de dix minutes sur les jours disponibles. Indique où confirmer la date. Ne modifie rien.' },
  { label: 'Comprendre avec une image', action: 'Brouillon de leçon',
    text: 'Avec Précepteur, demande-moi la notion et le niveau. Crée un brouillon de leçon avec une carte, une figure ou une expérience adaptée. Vérifie que le support suffit pour répondre, même sur petit écran.' + review },
  { label: 'S’entraîner à écouter en anglais', action: 'Préparation sans audio payant',
    text: 'Avec Précepteur, propose un court dialogue en anglais, avec des pauses pour répéter. Prépare un brouillon et indique les extraits qui manquent. Demande-moi mon accord avant toute génération audio. Donne-moi le lien de relecture, sans publier.' },
  { label: 'Corriger une seule étape', action: 'Modification du brouillon choisi',
    text: 'Avec Précepteur, demande-moi le lien du brouillon et l’étape à reprendre. Compare avec la consigne d’origine. Montre-moi la modification proposée. Attends mon accord avant de changer cette seule étape, puis donne-moi le lien pour relire. Ne publie rien.' },
  { label: 'Reprendre après une interruption', action: 'Recherche du document en cours',
    text: 'Avec Précepteur, retrouve le travail commencé à partir de mes photos sur cette connexion. Vérifie si un brouillon existe déjà. Propose-moi de confirmer les passages qui manquent. Ne crée aucun doublon et attends mon accord avant de reprendre.' },
  { label: 'Retrouver une fiche ou une voix', action: 'Vérification sans nouvel envoi',
    text: 'Avec Précepteur, identifie avec moi la fiche concernée. Vérifie son état, sa date de disponibilité, sa réception et les voix disponibles. Distingue ce qui est confirmé de ce qui reste à vérifier. Donne-moi le prochain geste utile. Ne renvoie rien et ne génère aucun son.' },
];

type Access = { connected?: boolean; can_plan?: boolean; can_prepare?: boolean };
export function connectionState(clients: readonly Access[]) {
  // Deux connexions partielles ne constituent jamais une autorisation complète.
  const active = clients.filter(client => client.connected === true);
  if (!active.length) return 'none';
  if (active.some(client => client.can_prepare === true)) return 'prepare';
  if (active.some(client => typeof client.can_prepare !== 'boolean')) return 'unknown';
  return active.some(client => client.can_plan === true) ? 'plan' : 'limited';
}
