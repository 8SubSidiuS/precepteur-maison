export const DEMANDE = 'Compare le vote du club lecture à celui du conseil des élèves.';
export const CONSIGNE_RELANCE = 'Que voudrais-tu demander à l’assistant après cette réponse ? Tu peux le dire à voix haute, écrire ta question ou ouvrir la fiche pour choisir.';
export const RELANCES_PROPOSEES = [
  'Comment sais-tu qui peut voter ?',
  'Peux-tu comparer les deux groupes ?',
] as const;
export const LIGNES = {
  contrainte: 'Choisis un vote à main levée.',
  prenom: 'Mon prénom est Camille.',
  couleur: 'Ma couleur préférée est le vert.',
} as const;

type PhrasesRetenues = Record<keyof typeof LIGNES, boolean>;

export const PROPOSITION = 'Les deux groupes votent à main levée. Les mêmes personnes peuvent donc voter dans les deux groupes.';
export const EXTRAITS = {
  club: 'Au club lecture, tous les membres votent à main levée.',
  conseil: 'Au conseil des élèves, seuls les délégués votent à main levée.',
} as const;
export const FICHE = Object.values(EXTRAITS).join(' ');
export const RETOUR = 'Lever la main est le point commun. Le droit de voter change selon le groupe.';

export const VERDICTS = {
  identique: {
    texte: 'Les deux groupes votent pareil et les mêmes personnes peuvent voter.',
    indice: 'Les mains se lèvent dans les deux groupes. Relis qui peut voter dans chacun.',
  },
  limite: {
    texte: 'Le geste est le même. Les règles pour savoir qui vote sont différentes.',
  },
  droit: {
    texte: 'On ne peut même pas comparer la façon de voter.',
    indice: 'Cherche les mots « à main levée » dans les deux parties de la fiche.',
  },
} as const;

export function apercuMessage({ contrainte, prenom, couleur }: PhrasesRetenues): string[] {
  return [DEMANDE, ...(contrainte ? [LIGNES.contrainte] : []), ...(prenom ? [LIGNES.prenom] : []), ...(couleur ? [LIGNES.couleur] : [])];
}

export function retoursEssai({ contrainte, prenom, couleur }: PhrasesRetenues): string[] {
  return [
    ...(!contrainte ? ['L’assistant propose une élection avec des bulletins. Garde la consigne du vote à main levée.'] : []),
    ...(prenom ? ['Ton message montre un prénom. Efface-le en décochant la phrase.'] : []),
    ...(couleur ? ['La couleur préférée ne sert pas à comparer les votes. Tu peux l’enlever.'] : []),
  ];
}

export const QUESTION = 'Que permet de dire la fiche ?';

export const PROPOSITION_REGLE = 'Au conseil des élèves, seuls les délégués peuvent voter.';
export const QUESTION_REGLE = 'La fiche confirme-t-elle cette réponse ?';
export const RETOUR_REGLE = 'La fiche confirme que seuls les délégués votent au conseil des élèves.';
export const VERDICTS_REGLE = {
  exact: {
    texte: 'Oui. La fiche dit que seuls les délégués votent au conseil.',
  },
  tous: {
    texte: 'Non. La fiche dit que tous les élèves votent au conseil.',
    indice: 'Relis la seconde phrase. Elle commence par « Au conseil des élèves ».',
  },
  absent: {
    texte: 'On ne sait pas. La fiche ne dit pas qui vote au conseil.',
    indice: 'Repère les mots « seuls les délégués » dans la fiche.',
  },
} as const;

export const PREUVES = {
  comparaison: {
    question: 'Quelle phrase montre que le conseil réserve le vote à certains élèves ?',
    extrait: 'conseil',
    indice: 'Cette phrase parle des membres du club. Cherche qui vote au conseil.',
  },
  regle: {
    question: 'Tu voulais comparer deux groupes. Quelle phrase manque à la réponse de l’assistant ?',
    extrait: 'club',
    indice: 'Tu as retrouvé la règle du conseil. De quel autre groupe parlait ta demande ?',
  },
} as const;

export function lecturePreuve(variante?: 'regle') {
  return [DEMANDE, LIGNES.contrainte, variante === 'regle' ? PROPOSITION_REGLE : PROPOSITION, PREUVES[variante ?? 'comparaison'].question, FICHE].join(' ');
}

export function lectureVerdicts(variante?: 'regle'): string {
  const question = variante === 'regle' ? QUESTION_REGLE : QUESTION;
  const verdicts = variante === 'regle' ? VERDICTS_REGLE : VERDICTS;
  return [question, ...Object.values(verdicts).map(({ texte }) => texte)].join(' ');
}
