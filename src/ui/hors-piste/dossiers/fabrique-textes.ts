export const INTRO_FABRIQUE = 'Ajoute un effet à la publication. Puis regarde le même message sans cet effet.';
export const QUESTION_PISTES_FABRIQUE = 'Où peux-tu vérifier le message ?';
export const COMPARAISON_FABRIQUE = 'La présentation a changé. Le message dit toujours la même chose.';
export const FIN_FABRIQUE = 'Une image, un bandeau ou beaucoup de partages peuvent attirer ton regard. Pour vérifier ce que dit le message, cherche une source qui en sait plus.';
export const EFFETS_FABRIQUE = {
  image: 'Illustration',
  bandeau: 'Bandeau accrocheur',
  partages: 'Compteurs de partage',
};

export const VERIFICATION_EVENEMENT_FABRIQUE = {
  question: 'Avec cette image, que sais-tu de l’accident annoncé ?',
  choix: ['Je sais qu’il n’y a pas eu d’accident.', 'Je ne sais pas si l’accident a eu lieu.'],
  bonneReponse: 1,
  aide: 'Le document du studio parle d’un film. Donne-t-il des nouvelles du ferry de ce matin ?',
  conclusion: 'L’image ne permet pas de savoir si l’accident a eu lieu. Cherche une annonce datée de ce matin, par exemple celle du port.',
} as const;

export const LEGENDE_TABLETTE = {
  question: 'Quelle légende proposes-tu pour le journal de la classe ?',
  choix: [
    'Un marin raconte sa rencontre avec un cyclope sur cette tablette.',
    'Cette tablette montre des marins. On ignore qui l’a gravée.',
  ],
  bonneReponse: 1,
  aide: 'Regarde la différence entre les marins gravés et la personne qui a gravé la tablette. Que dit la fiche sur cette personne ?',
  source: 'D’après la fiche du musée des Traversées.',
} as const;

export const SCENES_FABRIQUE = [
  {
    id: 'deepfake-vague-ferry-40m',
    verificationEvenement: VERIFICATION_EVENEMENT_FABRIQUE,
    message: 'Une vague géante a frappé le ferry ce matin.',
    question: 'Que peux-tu dire du message ?',
    pistes: [
      {
        titre: 'Les comptes qui partagent le message',
        document: 'Ils reprennent la même image. Aucun ne dit qui l’a faite.',
        retour: 'Plusieurs comptes peuvent recopier la même erreur. Cherche d’où vient l’image.',
      },
      {
        titre: 'Les coulisses du studio Pluie d’Écran',
        document: 'Le studio montre cette même image dans un film publié l’an dernier. Un dessin de travail montre comment la vague a été ajoutée.',
        retour: 'Tu as trouvé la date et l’origine de l’image.',
      },
    ],
    pisteDirecte: 1,
    choix: ['L’image vient d’un film', 'Les partages prouvent l’accident'],
    bonneReponse: 0,
    aide: 'Les partages indiquent combien de fois le message a circulé. Le studio montre d’où vient l’image.',
    conclusion: 'L’image vient d’un film de l’an dernier. Elle ne peut pas servir de preuve pour ce matin.',
  },
  {
    id: 'deepfake-parchemin-ulysse',
    editionLegende: LEGENDE_TABLETTE,
    message: 'Cette tablette a été gravée par un marin qui a rencontré un cyclope.',
    question: 'Que sais-tu sur la personne qui a gravé la tablette ?',
    pistes: [
      {
        titre: 'La fiche du musée des Traversées',
        document: 'La tablette est ancienne et montre des marins. Le musée ignore qui l’a gravée.',
        retour: 'Le musée décrit l’objet et précise ce qu’il ignore.',
      },
      {
        titre: 'Les commentaires sous le message',
        document: 'Plusieurs personnes écrivent « Génial ! ». Elles répètent ce que dit le message.',
        retour: 'Les commentaires montrent des réactions. Cherche ce que le musée a appris sur la tablette.',
      },
    ],
    pisteDirecte: 0,
    choix: ['Je sais que c’était ce marin', 'Je ne sais pas qui l’a gravée'],
    bonneReponse: 1,
    aide: 'Le musée décrit les marins gravés. Relis ce qu’il dit sur la personne qui a gravé la tablette.',
    conclusion: 'La tablette est ancienne. Le musée ignore qui l’a gravée. Tu peux garder cette question ouverte.',
  },
] as const;

export function lireAffirmation(message: string) {
  return 'Le message affirme : ' + message;
}

export function lirePisteFabrique({ titre, document, retour }: (typeof SCENES_FABRIQUE)[number]['pistes'][number]) {
  return titre + '. ' + document + ' ' + retour;
}

export function lireChoixFabrique({ question, choix }: (typeof SCENES_FABRIQUE)[number]) {
  return question + ' ' + choix.join('. ') + '.';
}

export function lireChoixEvenementFabrique(): string {
  const { question, choix } = VERIFICATION_EVENEMENT_FABRIQUE;
  return [question, ...choix].join(' ');
}

export function lireChoixLegende() {
  return [LEGENDE_TABLETTE.question, LEGENDE_TABLETTE.source, ...LEGENDE_TABLETTE.choix].join(' ');
}

export function lireBrouillonLegende() {
  return [LEGENDE_TABLETTE.choix[LEGENDE_TABLETTE.bonneReponse], LEGENDE_TABLETTE.source].join(' ');
}
