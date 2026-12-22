import { HARDWARE_COMPILER_VERSION, HARDWARE_ENGINE_VERSION, HARDWARE_LIGHT, type HardwareInputs, type HardwareProgram } from './types';

export const LED_PATTERNS = {
  off: '0000000000000000000000000',
  on: '1111111111111111111111111',
  cross: '1000101010001000101010001',
  heart: '0101011111111110111000100',
  center: '0000000000001000000000000',
} as const;
export const INITIAL_HARDWARE_INPUTS: HardwareInputs = { buttonA: false, buttonB: false, light: null };

export type HardwareReferenceCase = { name: string; inputs: HardwareInputs; expectedPattern: string | null; expectedError?: string };
const inputs = (light: number | null = null, buttonA = false, buttonB = false): HardwareInputs => ({ buttonA, buttonB, light });
const common = {
  contentVersion: '1',
  engineVersion: HARDWARE_ENGINE_VERSION,
  compilerVersion: HARDWARE_COMPILER_VERSION,
  prerequisites: ['Repérer les 25 lumières de la carte', 'Lire une condition si… alors…'],
  availableAids: ['Dessins prêts à modifier', 'Résultat d’un essai simulé sans chronomètre', 'Consigne courte et cas de référence'],
  expressionModes: ['Boutons utilisables au clavier ou par clic', 'Prédiction et observation écrites facultatives', 'Démonstration à un proche puis courte note dans le carnet'],
  constraints: ['Une matrice intégrée de 5 × 5 lumières', 'Aucune broche externe, motorisation, radio ou Bluetooth', 'Trois formes de programme seulement', 'Pause minimale de 100 ms entre les observations sur la carte'],
  dataRules: ['Simulation et carnet conservés sur cet appareil', 'Le projet MakeCode contient uniquement le programme lumineux', 'Aucun nom de profil, aucune prédiction ni observation dans le code généré', 'Le transfert et la compilation passent par l’éditeur officiel MakeCode, ouvert sur demande'],
  networkRequired: 'Non pour la simulation déjà chargée ; accès à MakeCode pour préparer le transfert officiel.',
  hardwareRequired: 'Optionnel pour simuler. Cible des essais physiques : micro:bit V2, câble USB de données, Chrome ou Edge sur le PC Windows de référence.',
  modelLimits: [
    'Le simulateur calcule un état à partir des entrées choisies ; il ne mesure pas la pièce.',
    'La carte lit une entrée puis dessine et attend au moins 100 ms : un appui très bref peut être manqué.',
    'Un transfert déclaré ou réussi ne prouve ni le comportement de la carte, ni la compréhension de l’enfant.',
    'Aucune combinaison matérielle n’est déclarée compatible avant transfert et exécution physiques documentés.',
  ],
  reviewStatus: 'software-verified-human-review-pending',
} as const;

export const HARDWARE_ACTIVITIES = [
  {
    ...common,
    id: 'microbit-display-v1', title: 'Mon dessin lumineux',
    objectives: ['Prévoir un affichage sur une grille', 'Comparer un résultat simulé à l’objet réel'],
    competencies: ['COMP-11', 'COMP-13', 'COMP-20'],
    instruction: 'Touche les cases pour dessiner avec les 25 lumières. Tu pourras ensuite tester ton dessin à l’écran.',
    program: { version: 1, mode: 'display', pattern: LED_PATTERNS.heart } satisfies HardwareProgram,
    inputs: inputs(),
    allowedCommands: ['Allumer ou éteindre chacune des 25 lumières'],
    successCriteria: ['Le dessin calculé conserve exactement les positions choisies', 'Une différence observée est décrite sans inventer de mesure'],
    referenceCases: [{ name: 'Dessin du cœur', inputs: inputs(), expectedPattern: LED_PATTERNS.heart }] satisfies HardwareReferenceCase[],
    hints: ['La première ligne du dessin est le haut de la carte.', 'Une lumière éteinte fait aussi partie du dessin.'],
    errorExplanations: ['Une commande extérieure à cette grille bloque la préparation du transfert.'],
    modificationVariant: 'Change seulement la lumière du centre, puis prévois la différence.',
    delayedVariant: 'Reproduis plus tard un autre symbole de mémoire et compare les positions.',
  },
  {
    ...common,
    id: 'microbit-button-v1', title: 'Un bouton, deux dessins',
    objectives: ['Lire une condition à partir d’un bouton', 'Prédire deux branches', 'Tester puis corriger une différence'],
    competencies: ['COMP-10', 'COMP-11', 'COMP-12'],
    instruction: 'Choisis le bouton A ou B. Prépare un 1er dessin quand on garde le bouton appuyé, et un 2e dessin quand on le relâche.',
    program: { version: 1, mode: 'button', button: 'A', onPattern: LED_PATTERNS.heart, offPattern: LED_PATTERNS.off } satisfies HardwareProgram,
    inputs: inputs(),
    allowedCommands: ['Choisir le bouton A ou B', 'Dessiner les deux branches de la condition'],
    successCriteria: ['L’appui sur le bouton choisi sélectionne la bonne branche', 'L’autre bouton seul ne change pas la branche'],
    referenceCases: [
      { name: 'Bouton A relâché', inputs: inputs(), expectedPattern: LED_PATTERNS.off },
      { name: 'Bouton A maintenu', inputs: inputs(null, true), expectedPattern: LED_PATTERNS.heart },
      { name: 'Bouton B seul', inputs: inputs(null, false, true), expectedPattern: LED_PATTERNS.off },
    ] satisfies HardwareReferenceCase[],
    hints: ['Ce programme teste l’état du bouton, pas le nombre de clics.', 'Maintiens le bouton assez longtemps pour que la carte le lise.'],
    errorExplanations: ['Un bouton inconnu ne se transforme pas en bouton A.', 'Un appui bref peut passer entre deux lectures physiques.'],
    modificationVariant: 'Utilise le bouton B en conservant les deux dessins.',
    delayedVariant: 'Inverse les deux dessins et explique quelle branche est maintenant visible au repos.',
  },
  {
    ...common,
    id: 'microbit-light-v1', title: 'La lumière dépasse-t-elle le seuil ?',
    objectives: ['Lire un indice de lumière et sa plage', 'Tester un seuil y compris à égalité', 'Distinguer une mesure manquante d’un zéro'],
    competencies: ['COMP-07', 'COMP-10', 'COMP-13'],
    instruction: 'Un seuil, c’est un nombre à atteindre. Choisis-le entre 0 (nuit noire) et 255 (plein soleil). Dès que la lumière l’atteint, le 1er dessin s’allume. Sinon, c’est le 2e.',
    program: { version: 1, mode: 'light-threshold', threshold: 128, onPattern: LED_PATTERNS.heart, offPattern: LED_PATTERNS.cross } satisfies HardwareProgram,
    inputs: inputs(null),
    allowedCommands: ['Choisir un seuil entier de 0 à 255', 'Simuler un indice de lumière ou le laisser manquant', 'Dessiner les deux branches'],
    successCriteria: ['Les essais juste sous le seuil, à égalité et au-dessus sont cohérents', 'Une mesure absente reste inconnue', 'Une mesure physique est décrite comme indice relatif, sans conversion inventée en lux'],
    referenceCases: [
      { name: 'Mesure manquante', inputs: inputs(null), expectedPattern: null, expectedError: 'missing-light' },
      { name: 'Juste sous le seuil', inputs: inputs(127), expectedPattern: LED_PATTERNS.cross },
      { name: 'Égalité au seuil', inputs: inputs(128), expectedPattern: LED_PATTERNS.heart },
      { name: 'Au-dessus du seuil', inputs: inputs(129), expectedPattern: LED_PATTERNS.heart },
    ] satisfies HardwareReferenceCase[],
    measurement: HARDWARE_LIGHT,
    hints: ['« Supérieur ou égal » inclut la valeur exacte du seuil.', 'Un indice de 0 est possible, une absence de mesure est différente.', 'La première lecture physique est écartée pendant l’initialisation du capteur.'],
    errorExplanations: ['Une valeur hors de 0 à 255 ou non entière reste invalide.', 'Sans mesure, aucune branche n’est choisie.'],
    modificationVariant: 'Change seulement le seuil ; réessaie la même mesure.',
    delayedVariant: 'Teste trois valeurs autour d’un nouveau seuil et compare ta prédiction.',
    modelLimits: [...common.modelLimits,
      'La lumière est un indice relatif de 0 à 255, pas une mesure en lux.',
      'Des LED de l’écran servent aussi de capteur ; orientation, ombre et conditions réelles changent les lectures.',
      'L’amorçage écarte la première lecture annoncée à zéro par MakeCode ; le délai de stabilisation demande une vérification sur la carte.',
      'La carte écrit lumiere:valeur sur sa liaison série. Une valeur recopiée depuis MakeCode reste une observation déclarée ; Précepteur ne la reçoit pas automatiquement.',
    ],
  },
] as const;

export function getHardwareActivity(id: string) {
  return HARDWARE_ACTIVITIES.find(activity => activity.id === id);
}

export function createInitialHardwareProgram(mode: HardwareProgram['mode'] = 'display'): HardwareProgram {
  const activity = HARDWARE_ACTIVITIES.find(item => item.program.mode === mode)!;
  return { ...activity.program };
}
