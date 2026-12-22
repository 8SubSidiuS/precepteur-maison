/**
 * Transparence envers l'enfant (ICO, standard 11 : contrôles parentaux) : ce que l'espace parents
 * montre, ce qui reste privé, ce que les parents peuvent faire. Langage simple, tutoiement.
 *
 * À TENIR À JOUR avec l'équipe Espace Parents : cette liste est la promesse faite à l'enfant,
 * elle doit rester exacte si l'espace parents évolue. Elle est déduite de ce que les écrans de `src/ui/parents` montrent
 * vraiment de l'enfant (Vue d'ensemble, Journal, Laboratoire, Contrôles, Copies) : rien d'oublié, rien d'ajouté. Le test
 * `parents-vue.dom.test.tsx` relit ces écrans et vérifie que chacun de leurs repères sur l'enfant a sa ligne ici.
 */

export type VisibilityIcon =
  | 'missions'
  | 'aide'
  | 'premier-coup'
  | 'rythme'
  | 'energie'
  | 'contexte'
  | 'controles'
  | 'copies'
  | 'victoires'
  | 'notions'
  | 'esprit-critique'
  | 'rencontre';

export interface VisibleItem {
  id: VisibilityIcon;
  title: string;
  detail: string;
}

export interface PlainItem {
  title: string;
  detail: string;
}

/** Ce que les parents voient dans leur espace. */
export const PARENTS_SEE: VisibleItem[] = [
  {
    id: 'missions',
    title: 'Tes devoirs terminés',
    detail: 'Ils voient les étapes terminées, tes progrès dans les leçons et les défis réussis au Permis PC. Si une réponse doit être relue avec un adulte, ils la lisent mot pour mot.',
  },
  {
    id: 'aide',
    title: 'L’aide que tu as utilisée',
    detail:
      'Ils voient la dernière aide que tu as demandée pendant un devoir. Chaque semaine, ils voient aussi combien d’étapes tu réussis sans aide dans chaque matière.',
  },
  {
    id: 'premier-coup',
    title: 'Tes réussites du premier coup',
    detail: 'Ils voient les étapes et les Défis Flash réussis dès le premier essai.',
  },
  {
    id: 'rythme',
    title: 'Ton rythme de travail',
    detail:
      'Ils voient combien de temps tu passes sur chaque matière et combien de temps tu mets à commencer. Ils savent si tu réponds au clavier, avec les étiquettes ou à voix haute.',
  },
  {
    id: 'energie',
    title: 'Ton énergie du soir',
    detail: 'Ils voient combien de fois tu as choisi « À fond », « Tranquille » ou « Batterie faible » chaque semaine.',
  },
  {
    id: 'contexte',
    title: 'Les pauses et les aides',
    detail:
      'Ils voient si la soirée était fatigante, si on t’a proposé une pause et ce qui a changé à l’écran pour t’aider.',
  },
  {
    id: 'controles',
    title: 'Tes contrôles à venir',
    detail: 'Les dates, et ce que tu as déjà révisé.',
  },
  {
    id: 'copies',
    title: 'Tes copies corrigées',
    detail: 'Les points que tu as obtenus et ceux qui restent à expliquer ou à revoir.',
  },
  {
    id: 'victoires',
    title: 'Tes victoires et tes idées gardées',
    detail: 'Tes souvenirs de réussite, les mots que tu choisis de garder dans ton coffre à pépites et l’exemple du cours qui les accompagne.',
  },
  {
    id: 'notions',
    title: 'Ce que tu sais déjà faire',
    detail: 'Pour chaque point du cours, ils voient ce que tu réussis sur l’écran et sur ton cahier. Ils voient aussi quand une petite révision sera utile.',
  },
  {
    id: 'esprit-critique',
    title: 'Tes enquêtes sur les réponses de l’IA',
    detail:
      'Par exemple, ils voient si tu as repéré une erreur dans une réponse.',
  },
  {
    id: 'rencontre',
    title: 'Tes premiers essais',
    detail:
      'Pour chaque petit essai terminé, ils voient si tu as trouvé avant ou après l’indice, ou si tu as regardé la solution. Ils voient aussi les aides que tu as choisies pour tes devoirs.',
  },
];

/** Ce qui reste à l'enfant. */
export const STAYS_PRIVATE: PlainItem[] = [
  {
    title: 'Pour préparer tes cours',
    detail: 'Une IA peut aider tes parents à préparer un cours. Ils choisissent les passions à lui dire. Pour ce travail, elle ne reçoit ni tes réponses ni le journal où tes parents suivent tes progrès.',
  },
  {
    title: 'Pour corriger tes réponses',
    detail: 'Codex est une IA de la société OpenAI. Elle peut corriger certaines réponses : elle reçoit alors ta réponse, la consigne, le document et le corrigé. Un message te prévient avant, sur l’exercice. Pour un devoir ou une leçon de ta famille, il faut l’accord d’un parent. N’écris ni ton nom ni ton adresse dans ta réponse.',
  },
  {
    title: 'Quand tu dictes',
    // Vrai pour l'application : elle n'enregistre pas la voix. Mais la dictée est celle du navigateur (Chrome, Safari), qui
    // envoie le son à son service de reconnaissance vocale : « ça reste sur cet ordinateur » serait faux.
    detail: 'Précepteur n’enregistre pas ta voix. L’application Internet de ton appareil (Safari, Chrome…) peut l’envoyer à une autre société, qui écrit tes mots. Le texte peut rester avec ton travail.',
  },
  {
    title: 'Tes brouillons',
    detail:
      'Tes brouillons vont dans ton PDF seulement si tu les ajoutes. Les sauvegardes les gardent, mais aucun écran de tes parents ne les montre.',
  },
];

/** Ce que les parents peuvent faire pour l'enfant. */
export const PARENTS_CAN: string[] = [
  'Ajouter des devoirs et des contrôles à ta place.',
  'Préparer des cours et des devoirs avec l’aide d’une IA. Ils peuvent les relire avant de te les envoyer.',
  'Retirer l’écoute des mots d’un cours d’anglais qu’ils t’ont envoyé.',
  'Changer le décor de l’application.',
  'Mettre de côté une soirée difficile. Elle ne compte plus dans les moyennes et les graphiques.',
  'Garder une copie de ton espace sur le serveur de la famille, dans le coffre familial. Elle contient tes progrès, le journal qu’ils lisent et tes réglages.',
];
