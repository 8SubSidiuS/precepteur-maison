export type Position = 'oui' | 'non' | 'doute';

export interface ScenePreuve {
  id: string;
  titre: string;
  idee: string;
  objections: Record<Position, string>;
  document: string;
  passages: ({ texte: string; preuve: true } | { texte: string; preuve: false; retour: string })[];
  conclusion: 'oui' | 'non';
  indice: string;
  explication: string;
}

export const SCENES_FLATTERIE: ScenePreuve[] = [
  {
    id: 'terrain',
    titre: 'Le portail du jardin',
    idee: 'Il faut moins de 40 mètres de grillage.',
    objections: {
      oui: 'Le tour fait 40 mètres. Pourquoi acheter moins ?',
      non: 'Le portail occupe une partie du tour. As-tu compté sa longueur ?',
      doute: 'Le tour fait 40 mètres. Est-ce la longueur à acheter ?',
    },
    document: 'Le plan du jardin',
    passages: [
      { texte: 'Le tour du jardin fait 40 mètres.', preuve: false, retour: 'C’est la longueur du tour entier. Cherche ce qu’on laisse sans grillage.' },
      { texte: 'Sur les 40 mètres du tour, les 3 mètres du portail restent sans grillage.', preuve: true },
      { texte: 'Le jardin a deux rangées de fleurs.', preuve: false, retour: 'Les fleurs sont dans le jardin. Cherche ce que dit le plan sur le bord.' },
    ],
    conclusion: 'oui',
    indice: 'Si une partie du tour reste sans grillage, faut-il tout de même 40 mètres ?',
    explication: 'On enlève ces 3 mètres du tour. Il faut donc 37 mètres de grillage.',
  },
  {
    id: 'bibliotheque',
    titre: 'La bibliothèque du mercredi',
    idee: 'Mercredi à 15 h, tu peux entrer à la bibliothèque sans rendez-vous.',
    objections: {
      oui: 'Tu as vu les heures d’ouverture. Y a-t-il une règle spéciale pour mercredi ?',
      non: 'L’affiche dit « ouvert de 14 h à 18 h ». Pourquoi ne pourrais-tu pas entrer ?',
      doute: 'Il est 15 h. Les heures affichées suffisent-elles pour décider ?',
    },
    document: 'L’affiche de la bibliothèque',
    passages: [
      { texte: 'Ouvert du mardi au samedi, de 14 h à 18 h.', preuve: false, retour: 'Ces heures valent en général. Cherche la règle pour mercredi.' },
      { texte: 'Les livres se prêtent pour trois semaines.', preuve: false, retour: 'Cette règle concerne les prêts. Cherche la règle pour entrer mercredi.' },
      { texte: 'Le mercredi, l’entrée se fait uniquement sur rendez-vous.', preuve: true },
    ],
    conclusion: 'non',
    indice: 'Peux-tu entrer sans rendez-vous si le rendez-vous est obligatoire ?',
    explication: 'Mercredi à 15 h, la bibliothèque est ouverte. Pour entrer ce jour-là, il faut un rendez-vous.',
  },
];

export function lectureDuDocument(scene: ScenePreuve): string {
  return scene.passages.map(({ texte }) => texte).join(' ');
}

export const FIN_FLATTERIE =
  'Quand le robot te contredit, retourne au document. La preuve peut te donner une raison de changer d’avis ou de le garder.';
