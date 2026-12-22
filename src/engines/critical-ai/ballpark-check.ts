/**
 * [TOME 4 §1.1 & §1.2 — CHANTIER G1]
 * 1. Exemples contextualisés de délégation et de vérification (Tome 12 P0-F04).
 * 2. Vérificateur d'Ordre de Grandeur « À Vue de Nez » (5 secondes avant tout calcul)
 *    & Détecteur d'Illusions Physiques d'Ordre de Grandeur.
 */

/** Noms historiques conservés pour compatibilité ; ils ne promettent aucune compétence irremplaçable. */
export interface IrreplaceableHumanSkillRow {
  id: 'PROBLEM_FRAMING' | 'REAL_WORLD_MAGNITUDE_SENSE' | 'CROSS_DOMAIN_CONNECTION';
  categoryTitle: string;
  obsoleteSchoolDemand: string;
  precepteurChoreCompression: string;
  irreplaceableHumanSkill80Pct: string;
  exampleForChild: string;
}

export const AUTOMATABLE_VS_IRREPLACEABLE_GRID: IrreplaceableHumanSkillRow[] = [
  {
    id: 'PROBLEM_FRAMING',
    categoryTitle: '1. Comprendre un problème',
    obsoleteSchoolDemand:
      'Mettre en forme une réponse tout en apprenant à comprendre le problème.',
    precepteurChoreCompression:
      'Le kit cahier présente une réponse en petits morceaux ou en bandelette à imprimer.',
    irreplaceableHumanSkill80Pct:
      'Ici, tu cherches le but de la question et ce qui manque dans l’énoncé. Tu peux demander de l’aide pour vérifier.',
    exampleForChild:
      'Relire l’énoncé pour voir que le portail de 3,5 m reste ouvert, sans grillage.',
  },
  {
    id: 'REAL_WORLD_MAGNITUDE_SENSE',
    categoryTitle: '2. Estimer puis vérifier',
    obsoleteSchoolDemand:
      'Calculer et comprendre la grandeur représentée.',
    precepteurChoreCompression:
      'Les outils proposent des colonnes alignées et des tableaux de conversion.',
    irreplaceableHumanSkill80Pct:
      'La calculatrice calcule vite, mais une erreur d’unité donne un résultat absurde. Compare toujours le nombre à une vraie mesure connue.',
    exampleForChild:
      'Comparer la largeur annoncée d’un portail à un objet réel pour voir si mètres et centimètres ont été confondus.',
  },
  {
    id: 'CROSS_DOMAIN_CONNECTION',
    categoryTitle: '3. Comparer des idées',
    obsoleteSchoolDemand:
      'Mémoriser des connaissances puis les réutiliser dans une explication.',
    precepteurChoreCompression:
      'Les leçons disponibles proposent des cartes et des étapes pour revoir des connaissances.',
    irreplaceableHumanSkill80Pct:
      'Un outil peut proposer un rapprochement entre deux sujets. Vérifie dans ton cours s’il tient debout, ou demande à un enseignant.',
    exampleForChild:
      'Comparer le vote à main levée des Athéniens avec une question d’aujourd’hui : « Qui a le droit de décider ? »',
  },
];

export interface BallparkOption {
  id: string;
  label: string;
  numericValueInBaseUnit: number;
  isPlausibleOrderOfMagnitude: boolean;
  physicalExplanation: string;
}

export interface BallparkChallengeSpec {
  id: string;
  subjectLabel: string;
  contextTitle: string;
  prompt5s: string;
  exactTargetValueInBaseUnit: number;
  baseUnitSymbol: string;
  options: BallparkOption[];
}

export interface BallparkEvaluationResult {
  challengeId: string;
  selectedOptionId: string;
  isPlausibleOrderOfMagnitude: boolean;
  ratioToExactValue: number;
  feedbackChild: string;
  whyTraceParent: string;
}

export const BALLPARK_CHALLENGES_CATALOG: Record<string, BallparkChallengeSpec> = {
  'ballpark-cloture-jardin-6e': {
    id: 'ballpark-cloture-jardin-6e',
    subjectLabel: 'Maths 6e — Périmètre & Décimaux',
    contextTitle: 'Clôture du terrain de 45 m × 28 m (avec portail de 3,5 m)',
    prompt5s:
      'À vue de nez (en 5s, avant tout calcul) : le grillage complet autour de ce terrain va plutôt mesurer autour de...',
    exactTargetValueInBaseUnit: 142.5,
    baseUnitSymbol: 'm',
    options: [
      {
        id: 'opt-15m',
        label: 'Environ 15 mètres (la longueur d’un seul bus)',
        numericValueInBaseUnit: 15,
        isPlausibleOrderOfMagnitude: false,
        physicalExplanation:
          '15 mètres, c’est plus court qu’un seul côté du terrain (45 m) ! Le tour complet est forcément plus grand.',
      },
      {
        id: 'opt-150m',
        label: 'Environ 150 mètres (le tour d’un grand terrain)',
        numericValueInBaseUnit: 150,
        isPlausibleOrderOfMagnitude: true,
        physicalExplanation:
          'Bien vu ! 2 côtés de ~45 m (90 m) + 2 côtés de ~30 m (60 m), ça tourne autour de 140–150 mètres.',
      },
      {
        id: 'opt-15km',
        label: 'Environ 15 kilomètres (une traversée maritime en ferry)',
        numericValueInBaseUnit: 15000,
        isPlausibleOrderOfMagnitude: false,
        physicalExplanation:
          '15 kilomètres (15 000 m), c’est la distance entre deux villes ! Attention aux zéros en trop.',
      },
    ],
  },
  'ballpark-ferry-vitesse-6e': {
    id: 'ballpark-ferry-vitesse-6e',
    subjectLabel: 'Sciences & Grandeurs 6e — Vitesse & Temps',
    contextTitle: 'Vitesse de croisière d’un grand Ferry en Méditerranée (22 nœuds)',
    prompt5s:
      'À vue de nez : quand le ferry Mega Express navigue en mer, sa vitesse réelle ressemble plutôt à...',
    exactTargetValueInBaseUnit: 40,
    baseUnitSymbol: 'km/h',
    options: [
      {
        id: 'opt-4kmh',
        label: '4 km/h (la vitesse d’un piéton qui flâne)',
        numericValueInBaseUnit: 4,
        isPlausibleOrderOfMagnitude: false,
        physicalExplanation:
          'À 4 km/h, il faudrait plus de 45 heures pour faire Toulon–Bastia !',
      },
      {
        id: 'opt-40kmh',
        label: '~40 km/h (22 nœuds marins, vitesse d’un navire rapide)',
        numericValueInBaseUnit: 40,
        isPlausibleOrderOfMagnitude: true,
        physicalExplanation:
          'Exact ! Sur l’eau, la résistance des vagues est forte : 40 km/h (environ 22 nœuds) est déjà une belle vitesse de croisière pour un géant des mers.',
      },
      {
        id: 'opt-850kmh',
        label: '850 km/h (la vitesse d’un avion de ligne)',
        numericValueInBaseUnit: 850,
        isPlausibleOrderOfMagnitude: false,
        physicalExplanation:
          '850 km/h sur l’eau, c’est physiquement impossible pour un ferry : c’est la vitesse d’un Airbus en haute altitude !',
      },
    ],
  },
  'ballpark-escalade-corde-6e': {
    id: 'ballpark-escalade-corde-6e',
    subjectLabel: 'Maths & Physique 6e — Longueurs en Escalade',
    contextTitle: 'Corde d’escalade pour grimper une falaise de 32 m en moulinette (aller-retour)',
    prompt5s:
      'À vue de nez : pour assurer en moulinette (monter + redescendre) sur une voie de 32 mètres de haut, quelle longueur de corde faut-il au minimum ?',
    exactTargetValueInBaseUnit: 70,
    baseUnitSymbol: 'm',
    options: [
      {
        id: 'opt-30m',
        label: '30 mètres (moins que la hauteur de la falaise)',
        numericValueInBaseUnit: 30,
        isPlausibleOrderOfMagnitude: false,
        physicalExplanation:
          'Danger ! En moulinette la corde monte jusqu’au relais (32 m) ET redescend jusqu’à l’assureur (32 m) : avec 30 m elle est deux fois trop courte.',
      },
      {
        id: 'opt-70m',
        label: '70 mètres (le double de 32 m + marge de sécurité)',
        numericValueInBaseUnit: 70,
        isPlausibleOrderOfMagnitude: true,
        physicalExplanation:
          'Parfait réflexe de grimpeuse ! 32 m × 2 = 64 m minimum, donc une corde de 70 m est l’ordre de grandeur idéal.',
      },
      {
        id: 'opt-700m',
        label: '700 mètres (la hauteur d’une grande montagne)',
        numericValueInBaseUnit: 700,
        isPlausibleOrderOfMagnitude: false,
        physicalExplanation:
          'Une corde de 700 m pèserait plus de 40 kg sur le dos ! Tu as décalé la virgule d’un rang.',
      },
    ],
  },
};

/**
 * Évalue le choix d'ordre de grandeur « À vue de nez » avant calcul (Tome 4 §1.2).
 */
export function evaluateBallparkCheckOption(params: {
  challengeId: string;
  selectedOptionId: string;
}): BallparkEvaluationResult {
  const challenge =
    BALLPARK_CHALLENGES_CATALOG[params.challengeId] ??
    BALLPARK_CHALLENGES_CATALOG['ballpark-cloture-jardin-6e'];

  const selected =
    challenge.options.find((o) => o.id === params.selectedOptionId) ?? {
      id: params.selectedOptionId || 'fallback-opt',
      label: 'N/A',
      numericValueInBaseUnit: 0,
      isPlausibleOrderOfMagnitude: false,
      physicalExplanation: 'Aucune option valide sélectionnée.',
    };

  const safeSelectedVal = Number.isFinite(selected.numericValueInBaseUnit)
    ? Math.abs(selected.numericValueInBaseUnit)
    : 0;
  const safeTargetVal = Number.isFinite(challenge.exactTargetValueInBaseUnit)
    ? Math.max(0.0001, Math.abs(challenge.exactTargetValueInBaseUnit))
    : 1;
  const ratio = Number((safeSelectedVal / safeTargetVal).toFixed(2));

  return {
    challengeId: challenge.id,
    selectedOptionId: selected.id,
    isPlausibleOrderOfMagnitude: selected.isPlausibleOrderOfMagnitude,
    ratioToExactValue: ratio,
    feedbackChild: selected.isPlausibleOrderOfMagnitude
      ? `Boussole du Réel verrouillée ! ${selected.physicalExplanation}`
      : `Attention à l’ordre de grandeur (×${ratio}) : ${selected.physicalExplanation}`,
    whyTraceParent: selected.isPlausibleOrderOfMagnitude
      ? `[Chantier G1 — Sens du Réel] Estimation d'ordre de grandeur réussie sur « ${challenge.contextTitle} » (${selected.label}).`
      : `[Chantier G1 — Alerte Ordre de Grandeur] Écart d'un facteur ×${ratio} détecté avant calcul sur « ${challenge.contextTitle} ». Recadrage physique immédiat.`,
  };
}

/**
 * Détecte automatiquement si un nombre proposé (par l'élève ou par une IA) viole d'un facteur >= 8
 * l'ordre de grandeur physique attendu (ex: erreur de virgule 1425 m au lieu de 142,5 m) ou inverse son signe.
 */
export function detectPhysicalMagnitudeIllusion(params: {
  proposedValue: number;
  expectedOrderOfMagnitudeValue: number;
  unitLabel: string;
}): {
  isMagnitudeIllusion: boolean;
  factorRatio: number;
  warningMessageChild: string;
} {
  if (
    !Number.isFinite(params.proposedValue) ||
    !Number.isFinite(params.expectedOrderOfMagnitudeValue) ||
    (params.expectedOrderOfMagnitudeValue > 0 && params.proposedValue <= 0) ||
    (params.expectedOrderOfMagnitudeValue < 0 && params.proposedValue >= 0)
  ) {
    const signHint =
      params.expectedOrderOfMagnitudeValue < 0
        ? 'une grandeur négative (sous le repère 0)'
        : 'une grandeur physique strictement positive (> 0)';
    return {
      isMagnitudeIllusion: true,
      factorRatio: 999,
      warningMessageChild: `Alerte « À vue de nez » : ${params.proposedValue} ${params.unitLabel} est impossible dans le monde réel — on attend ${signHint} (autour de ${params.expectedOrderOfMagnitudeValue} ${params.unitLabel}) !`,
    };
  }

  if (params.expectedOrderOfMagnitudeValue === 0) {
    const absDiff = Number(Math.abs(params.proposedValue).toFixed(1));
    const isMagnitudeIllusion = absDiff >= 8;
    return {
      isMagnitudeIllusion,
      factorRatio: absDiff === 0 ? 1 : absDiff,
      warningMessageChild: isMagnitudeIllusion
        ? `Alerte « À vue de nez » : ${params.proposedValue} ${params.unitLabel} s'écarte fortement du repère attendu (0 ${params.unitLabel}) !`
        : `Ordre de grandeur cohérent avec le repère 0 ${params.unitLabel} (${params.proposedValue} ${params.unitLabel}).`,
    };
  }

  const safeExpected = Math.max(0.0001, Math.abs(params.expectedOrderOfMagnitudeValue));
  const safeProposed = Math.max(0.0001, Math.abs(params.proposedValue));
  const factorRatio =
    safeProposed >= safeExpected
      ? Number((safeProposed / safeExpected).toFixed(1))
      : Number((safeExpected / safeProposed).toFixed(1));

  const isMagnitudeIllusion = factorRatio >= 8;

  if (!isMagnitudeIllusion) {
    return {
      isMagnitudeIllusion: false,
      factorRatio,
      warningMessageChild: `Ordre de grandeur cohérent avec le monde réel (${params.proposedValue} ${params.unitLabel}).`,
    };
  }

  const direction =
    safeProposed > safeExpected ? 'beaucoup trop grand' : 'beaucoup trop petit';

  return {
    isMagnitudeIllusion: true,
    factorRatio,
    warningMessageChild: `Alerte « À vue de nez » : ${params.proposedValue} ${params.unitLabel} est ${direction} (facteur ×${factorRatio} par rapport au réel ~${params.expectedOrderOfMagnitudeValue} ${params.unitLabel}) ! Vérifie si une virgule ou un zéro n’a pas glissé.`,
  };
}

