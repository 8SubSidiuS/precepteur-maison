export const CONSIGNE_ESTIMATION = 'Devine d’abord : c’est ton estimation. Puis compare avec une chose que tu connais : c’est un repère.';
export const QUESTION_PREMIERE_ESTIMATION = 'Devine : quelle est ta première estimation ?';
export const QUESTION_ESTIMATION_VERIFIEE = 'Quel nombre choisis-tu avec ce repère ?';
export const FIN_ESTIMATION = 'Pour vérifier si un nombre est plausible, compare-le à quelque chose que tu connais.';

export interface SceneEstimation {
  titre: string;
  question: string;
  choix: readonly [string, string, string];
  plausible: 0 | 1 | 2;
  repere: string;
  indice: string;
  verification: string;
}

export const SCENES_ESTIMATION_EXPLORATEUR: readonly SceneEstimation[] = [
  {
    titre: 'La cour de l’école',
    question: 'Quelle est la longueur de cette cour ?',
    choix: ['Environ 40 mètres', 'Environ 4 mètres', 'Environ 400 mètres'],
    plausible: 0,
    repere: 'On pose une corde de 10 mètres quatre fois de suite. Elle couvre presque toute la cour.',
    indice: 'Deux cordes font 20 mètres. Quatre cordes, c’est deux fois plus.',
    verification: 'Quatre cordes font 40 mètres. Le mètre ruban indique 43 mètres pour la cour. L’estimation est proche.',
  },
  {
    titre: 'La carafe du goûter',
    question: 'Combien de verres peut-on remplir avec cette carafe ?',
    choix: ['Environ 1 verre', 'Environ 50 verres', 'Environ 5 verres'],
    plausible: 2,
    repere: 'Une gourde remplit deux verres. La carafe contient un peu plus que deux gourdes. Tous les verres sont de la même taille.',
    indice: 'Deux gourdes remplissent déjà quatre verres. La carafe en remplit juste un peu plus.',
    verification: 'On verse l’eau dans les verres. La carafe remplit cinq verres.',
  },
  {
    titre: 'Le sac de pain',
    question: 'Combien pèse ce sac de pain ?',
    choix: ['Environ 50 grammes', 'Environ 500 grammes', 'Environ 5 kilos'],
    plausible: 1,
    repere: 'Le sac pèse plus qu’un paquet de 100 grammes et moins qu’une bouteille d’un kilo.',
    indice: 'Un kilo, c’est 1 000 grammes. Cherche un nombre entre 100 et 1 000 grammes.',
    verification: 'Cinq cents grammes sont bien entre 100 et 1 000. La balance indique 480 grammes pour le sac.',
  },
];

export const SCENES_ESTIMATION_AVANCEE: readonly SceneEstimation[] = [
  {
    titre: 'Le grillage du terrain',
    question: 'Un terrain de 45 mètres sur 28 mètres a un portail de 3,5 mètres. Quelle longueur de grillage faut-il pour le reste du tour ?',
    choix: ['Environ 150 mètres', 'Environ 15 mètres', 'Environ 15 kilomètres'],
    plausible: 0,
    repere: 'Sur un croquis, arrondis les côtés à 50 et 30 mètres. Le tour compte deux grands côtés et deux petits. Le portail ne prend que quelques mètres.',
    indice: 'Avec deux grands côtés, tu es déjà autour de 100 mètres. Tu dois encore compter les deux petits.',
    verification: 'Le tour mesure 146 mètres. On enlève les 3,5 mètres du portail. Il faut 142,5 mètres de grillage.',
  },
  {
    titre: 'La vitesse du ferry',
    question: 'Quelle distance ce ferry parcourt-il en une heure, en moyenne ?',
    choix: ['Environ 4 kilomètres', 'Environ 400 kilomètres', 'Environ 40 kilomètres'],
    plausible: 2,
    repere: 'Sur sa feuille de voyage, le ferry a parcouru un peu plus de 80 kilomètres en deux heures.',
    indice: 'Pour une heure en moyenne, prends la moitié de la distance parcourue en deux heures.',
    verification: 'La feuille de voyage indique 82 kilomètres en deux heures. Cela fait 41 kilomètres en une heure en moyenne.',
  },
  {
    titre: 'La corde de l’exposition',
    question: 'Une corde pliée doit faire deux brins de 32 mètres, avec 5 mètres en plus pour les attaches. Quelle longueur faut-il prévoir ?',
    choix: ['Environ 30 mètres', 'Environ 70 mètres', 'Environ 700 mètres'],
    plausible: 1,
    repere: 'Imagine deux brins d’environ 30 mètres l’un à côté de l’autre. Les attaches ajoutent moins de 10 mètres.',
    indice: 'Trente mètres ne couvrent qu’un brin. Il en faut deux, puis un peu plus pour les attaches.',
    verification: 'On additionne 32 et 32 mètres, puis 5 mètres pour les attaches. La corde doit mesurer 69 mètres.',
  },
];

export function lireQuestionEstimation(scene: SceneEstimation, verification: boolean): string {
  const consigne = verification ? QUESTION_ESTIMATION_VERIFIEE : QUESTION_PREMIERE_ESTIMATION;
  return [scene.question, consigne, ...scene.choix.map(choix => choix + '.')].join(' ');
}
