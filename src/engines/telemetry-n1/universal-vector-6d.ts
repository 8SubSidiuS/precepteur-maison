/**
 * [TOME 3 §3.1 & TOME 5 DÉCISION D8]
 * Matrice Universelle à 6 Dimensions Fonctionnelles (N=1 -> Universel)
 * & Boîte à Outils Modulaire : des aides activables (démarrage, lecture, saisie, nombres, déroulé, défis).
 * Aucune règle n'est figée pour un seul enfant : le vecteur 6D (0..100) se met à jour par inférence bayésienne douce.
 *
 * Les codes enregistrés décrivent une aide, jamais un trouble : l'écran parent « Besoins de confort » promet
 * qu'aucun nom de trouble n'est stocké. Les anciens codes se relisent par `LEGACY_COMFORT_NEED_CODES`.
 */

export type AnchorChannelPreference =
  | 'SPATIAL_SCHEMA'
  | 'WORKED_EXAMPLE'
  | 'PASSION_METAPHOR'
  | 'DIRECT_TEXT';

export const COMFORT_NEED_CODES = [
  'DEMARRAGE_ETAPES_COURTES',
  'LECTURE_ACCOMPAGNEE',
  'SAISIE_ALLEGEE',
  'REPERES_NOMBRES',
  'DEROULE_PREVISIBLE',
  'DEFIS_ACCELERES',
] as const;

export type NeuroUniversalArchetype = (typeof COMFORT_NEED_CODES)[number];

/**
 * Codes enregistrés avant la v3 de la progression (noms de troubles) → aide correspondante. Sert uniquement à relire
 * une progression ou une sauvegarde ancienne (`migratePersistedProgress`) : ces noms ne sont plus jamais écrits.
 */
export const LEGACY_COMFORT_NEED_CODES: Readonly<Record<string, NeuroUniversalArchetype>> = {
  TDAH_EXPLORATEUR: 'DEMARRAGE_ETAPES_COURTES',
  DYSLEXIE_DECODAGE: 'LECTURE_ACCOMPAGNEE',
  DYSPRAXIE_DYSGRAPHIE: 'SAISIE_ALLEGEE',
  DYSCALCULIE_GRANDEURS: 'REPERES_NOMBRES',
  TSA_PREVISIBILITE_LITTERALE: 'DEROULE_PREVISIBLE',
  HPI_ACCELERATION_STIMULATION: 'DEFIS_ACCELERES',
};

/** Groupes d'aides enregistrés avant la v3 → nom actuel du groupe. */
export const LEGACY_COMFORT_SUPPORT_KEYS: Readonly<Record<string, keyof MultiProfileToolkitAdaptations>> = {
  dyslexiaSupport: 'readingSupport',
  dyspraxiaSupport: 'inputSupport',
  dyscalculiaSupport: 'numberCuesSupport',
  tsaSupport: 'predictabilitySupport',
  hpiAccelerationSupport: 'challengeSupport',
};

const isComfortNeedCode = (code: unknown): code is NeuroUniversalArchetype =>
  (COMFORT_NEED_CODES as readonly unknown[]).includes(code);

/** Nettoie les identifiants connus sans garder de code de trouble ou de valeur inconnue. */
function comfortNeedCodes(raw: unknown): NeuroUniversalArchetype[] {
  if (!Array.isArray(raw)) return [];
  return [...new Set(raw.map((code) =>
    typeof code === 'string' ? (LEGACY_COMFORT_NEED_CODES[code] ?? code) : code
  ).filter(isComfortNeedCode))];
}

const SUPPORT_NEEDS = {
  readingSupport: 'LECTURE_ACCOMPAGNEE',
  inputSupport: 'SAISIE_ALLEGEE',
  numberCuesSupport: 'REPERES_NOMBRES',
  predictabilitySupport: 'DEROULE_PREVISIBLE',
  challengeSupport: 'DEFIS_ACCELERES',
} as const;

/** Une ancienne liste pouvait contredire son groupe : conserver le booléen explicite sans réactiver l'aide. */
export function isComfortNeedEnabled(toolkit: MultiProfileToolkitAdaptations, code: NeuroUniversalArchetype): boolean {
  if (!toolkit.activeArchetypes.includes(code)) return false;
  if (code === 'REPERES_NOMBRES') {
    return toolkit.numberCuesSupport.enabled && toolkit.numberCuesSupport.proportionalMagnitudeBars;
  }
  if (code === 'DEFIS_ACCELERES') {
    return toolkit.challengeSupport.enabled && toolkit.challengeSupport.advancedCriticalGlitches;
  }
  const entry = (Object.entries(SUPPORT_NEEDS) as [keyof typeof SUPPORT_NEEDS, NeuroUniversalArchetype][])
    .find(([, need]) => need === code);
  return entry ? toolkit[entry[0]].enabled : true;
}

/**
 * Migration idempotente, également exécutée aux frontières import/export.
 * Les anciens réglages restent utilisables, mais leur origine (choix ou inférence) n'était pas enregistrée :
 * ils restent explicitement à confirmer. Aucun ancien code n'est transformé silencieusement en choix confirmé.
 * Les sous-options booléennes utiles sont conservées ; les champs inconnus sont écartés.
 */
export function migrateLegacyComfortToolkit(raw: unknown): unknown {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return raw;
  const source = raw as Record<string, unknown>;
  const renamed: Record<string, unknown> = Object.create(null);
  for (const [key, value] of Object.entries(source)) {
    const currentKey = Object.hasOwn(LEGACY_COMFORT_SUPPORT_KEYS, key) ? LEGACY_COMFORT_SUPPORT_KEYS[key] : key;
    if (key === currentKey || !(currentKey in source)) renamed[currentKey] = value;
  }
  const active = comfortNeedCodes(source.activeArchetypes);
  // Une sauvegarde ancienne peut avoir gardé une option active sans sa liste de codes.
  for (const [key, code] of Object.entries(SUPPORT_NEEDS)) {
    const support = renamed[key];
    if (source.comfortChoiceVersion !== 1 && typeof support === 'object' && support !== null &&
        !Array.isArray(support) && (support as Record<string, unknown>).enabled === true && !active.includes(code)) {
      active.push(code);
    }
  }
  const legacyActive = Array.isArray(source.activeArchetypes)
    ? source.activeArchetypes.filter((code) => typeof code === 'string' && Object.hasOwn(LEGACY_COMFORT_NEED_CODES, code))
    : [];
  const pending = source.comfortChoiceVersion === 1
    ? comfortNeedCodes([...comfortNeedCodes(source.pendingConfirmation), ...legacyActive]).filter((code) => active.includes(code))
    : active;
  const result = deriveMultiProfileToolkitAdaptations({
    vector6D: DEFAULT_NEUTRAL_6D_VECTOR,
    explicitArchetypeOverrides: active,
  });
  result.pendingConfirmation = [...pending];
  for (const key of Object.keys(SUPPORT_NEEDS) as (keyof typeof SUPPORT_NEEDS)[]) {
    const saved = renamed[key];
    if (typeof saved !== 'object' || saved === null || Array.isArray(saved)) continue;
    const target = result[key] as unknown as Record<string, boolean>;
    for (const option of Object.keys(target)) {
      if (typeof (saved as Record<string, unknown>)[option] === 'boolean') {
        target[option] = (saved as Record<string, boolean>)[option];
      }
    }
  }
  return result;
}

export interface Universal6DVector {
  /** D1. Friction de Démarrage (0 = démarrage instantané, 100 = forte peur de la page blanche / TTFK élevé) */
  d1InitiationFriction: number;
  /** D2. Empan de Consigne (0 = surcharge dès 2 verbes, 100 = traite 4 sous-questions d'un bloc) */
  d2InstructionSpan: number;
  /** D3. Coût Graphomoteur (0 = frappe fluide sans fatigue, 100 = forte fatigabilité clavier / Backspace) */
  d3GraphomotorCost: number;
  /** D4. Score d'Ancrage Visuel/Métaphorique vs Texte brut (0 = texte direct, 100 = schéma spatial / analogie indispensable) */
  d4VisualMetaphorAnchorScore: number;
  preferredAnchorChannel: AnchorChannelPreference;
  /** D5. Réactivité à la Pression Temporelle (0 = insensible au chrono, 100 = blocage anxieux face au temps) */
  d5TimePressureSensitivity: number;
  /** D6. Rythme Attentionnel Optimal en minutes (normalisé 0..100 + durée recommandée en min : 8 à 20 min) */
  d6AttentionRhythmScore: number;
  optimalSprintMinutes: number;
}

export interface MultiProfileToolkitAdaptations {
  /** Aides enregistrées ; une ancienne option `enabled: false` reste prioritaire jusqu'à un choix volontaire. */
  activeArchetypes: NeuroUniversalArchetype[];
  /** Version de la provenance ; absente avant P0, les choix étaient mêlés aux inférences. */
  comfortChoiceVersion: 1;
  /** Origine inconnue : ne pas présenter ces réglages comme des besoins confirmés. */
  pendingConfirmation: NeuroUniversalArchetype[];
  /** Lecture accompagnée : segmentation syllabique douce + règle de lecture suivie + karaoké TTS + tolérance phonétique */
  readingSupport: {
    enabled: boolean;
    syllabicSegmentation: boolean;
    readingRulerOverlay: boolean;
    phoneticSpellingTolerance: boolean;
  };
  /** Saisie allégée : Mode Clic-Clic magnétique + gabarits colonnes + trousse aimantée + Export PAP 16 cm */
  inputSupport: {
    enabled: boolean;
    magneticClickClickMode: boolean;
    enlargedTargets40Pct: boolean;
    autoSuggestPap16cmStrip: boolean;
  };
  /** Repères pour les nombres : Barres proportionnelles et réglettes visuelles à côté de chaque nombre abstrait */
  numberCuesSupport: {
    enabled: boolean;
    proportionalMagnitudeBars: boolean;
    placeValueColorCoding: boolean;
  };
  /** Déroulé prévisible : Prévisibilité absolue du déroulé, formulations 100% littérales sans implicite ni second degré */
  predictabilitySupport: {
    enabled: boolean;
    strictLiteralPhrasing: boolean;
    predictableStepTimeline: boolean;
    maximalSensorySobriety: boolean;
  };
  /** Enquête supplémentaire dans le Détective. Les noms de champs restent compatibles avec les sauvegardes. */
  challengeSupport: {
    enabled: boolean;
    /** Champ historique de sauvegarde, sans effet sur les paliers. */
    fastTrackToTier4: boolean;
    advancedCriticalGlitches: boolean;
  };
}



/**
 * Vecteur Universel 6D neutre d'un nouveau profil : aucune hypothèse avant la calibration invisible
 * (milieu d'échelle partout, ancrage par exemple résolu, sprint de 10 min au centre de la plage 8-12).
 */
export const DEFAULT_NEUTRAL_6D_VECTOR: Universal6DVector = {
  d1InitiationFriction: 50,
  d2InstructionSpan: 50,
  d3GraphomotorCost: 50,
  d4VisualMetaphorAnchorScore: 50,
  preferredAnchorChannel: 'WORKED_EXAMPLE',
  d5TimePressureSensitivity: 50,
  d6AttentionRhythmScore: 50,
  optimalSprintMinutes: 10,
};

function clamp0to100(val: number): number {
  if (!Number.isFinite(val)) return 50;
  return Math.max(0, Math.min(100, Math.round(val)));
}

/**
 * Mise à jour bayésienne douce (EMA avec taux d'apprentissage alpha = 0.22) du Vecteur Universel 6D
 * à partir des observations furtives de la séance (Tome 3 §1.3 & §3.1).
 */
export function updateUniversal6DVectorBayesian(params: {
  currentVector: Universal6DVector;
  observedTtfkWithoutStarterMs: number;
  observedPingPongCount: number;
  observedBackspaceRatioPct: number;
  observedIkiSlowdownPct: number;
  observedTimePressureStressScore?: number;
  winningChannel?: AnchorChannelPreference;
  learningRateAlpha?: number;
}): Universal6DVector {
  const rawAlpha = params.learningRateAlpha ?? 0.22;
  const alpha = Number.isFinite(rawAlpha)
    ? Math.max(0.01, Math.min(1, rawAlpha))
    : 0.22;
  const curr = params.currentVector;

  const safeTtfk = Number.isFinite(params.observedTtfkWithoutStarterMs)
    ? params.observedTtfkWithoutStarterMs
    : 4000;
  const safePingPong = Number.isFinite(params.observedPingPongCount)
    ? Math.max(0, params.observedPingPongCount)
    : 0;
  const safeBackspace = Number.isFinite(params.observedBackspaceRatioPct)
    ? Math.max(0, params.observedBackspaceRatioPct)
    : 0;
  const safeIkiSlowdown = Number.isFinite(params.observedIkiSlowdownPct)
    ? params.observedIkiSlowdownPct
    : 0;

  // Cible D1 (Friction de démarrage) : 2000ms -> 10, 20000ms -> 95
  const targetD1 = clamp0to100(((safeTtfk - 2000) / 18000) * 85 + 10);

  // Cible D2 (Empan de consigne) : inversement proportionnel au ping-pong visuel (0 ping-pong -> 85, 6 ping-pong -> 15)
  const targetD2 = clamp0to100(85 - safePingPong * 12);

  // Cible D3 (Coût graphomoteur) : combine le ratio de Backspace et le ralentissement IKI
  const targetD3 = clamp0to100(
    safeBackspace * 1.6 + Math.max(0, safeIkiSlowdown) * 0.9
  );

  const nextD1 = clamp0to100((1 - alpha) * curr.d1InitiationFriction + alpha * targetD1);
  const nextD2 = clamp0to100((1 - alpha) * curr.d2InstructionSpan + alpha * targetD2);
  const nextD3 = clamp0to100((1 - alpha) * curr.d3GraphomotorCost + alpha * targetD3);

  const nextChannel = params.winningChannel ?? curr.preferredAnchorChannel;
  const nextD4 =
    params.winningChannel !== undefined
      ? params.winningChannel === 'SPATIAL_SCHEMA' || params.winningChannel === 'PASSION_METAPHOR'
        ? clamp0to100((1 - alpha) * curr.d4VisualMetaphorAnchorScore + alpha * 95)
        : clamp0to100((1 - alpha) * curr.d4VisualMetaphorAnchorScore + alpha * 35)
      : curr.d4VisualMetaphorAnchorScore;

  // Cible D5 (Réactivité à la pression temporelle) : mise à jour bayésienne si observée ou inférée
  const targetD5 =
    params.observedTimePressureStressScore !== undefined
      ? clamp0to100(params.observedTimePressureStressScore)
      : clamp0to100(targetD1 * 0.5 + targetD3 * 0.5);
  const nextD5 = clamp0to100((1 - alpha) * curr.d5TimePressureSensitivity + alpha * targetD5);

  // Cible D6 (Rythme attentionnel) lissée par EMA et durée de micro-sprint bornée strictement entre 8 et 12 min (Tome 5 Décision D7.1)
  const targetD6 = clamp0to100(100 - (nextD1 * 0.35 + nextD3 * 0.45));
  const nextD6 = clamp0to100((1 - alpha) * curr.d6AttentionRhythmScore + alpha * targetD6);
  const optimalSprintMinutes = Math.max(8, Math.min(12, Math.round(8 + (nextD6 / 100) * 4)));

  return {
    d1InitiationFriction: nextD1,
    d2InstructionSpan: nextD2,
    d3GraphomotorCost: nextD3,
    d4VisualMetaphorAnchorScore: nextD4,
    preferredAnchorChannel: nextChannel,
    d5TimePressureSensitivity: nextD5,
    d6AttentionRhythmScore: nextD6,
    optimalSprintMinutes,
  };
}

/**
 * Construit les réglages correspondant aux choix explicites. Les observations ne cochent jamais une aide.
 * `previousToolkit` préserve les sous-options et le statut des anciens réglages restant à confirmer.
 */
export function deriveMultiProfileToolkitAdaptations(params: {
  vector6D: Universal6DVector;
  functionalReadingSpeedWpm?: number;
  overshootRatePct?: number;
  observedMagnitudeErrorCount?: number;
  explicitArchetypeOverrides?: NeuroUniversalArchetype[];
  disabledArchetypeOverrides?: NeuroUniversalArchetype[];
  previousToolkit?: MultiProfileToolkitAdaptations;
  /** Geste volontaire : reconstruit ce seul groupe au lieu de conserver une ancienne option contradictoire. */
  changedNeed?: NeuroUniversalArchetype;
}): MultiProfileToolkitAdaptations {
  const disabled = new Set(params.disabledArchetypeOverrides ?? []);
  const activeArchetypes = comfortNeedCodes(params.explicitArchetypeOverrides).filter((code) => !disabled.has(code));
  const enabled = (code: NeuroUniversalArchetype) => activeArchetypes.includes(code);
  const needsReadingAid = enabled('LECTURE_ACCOMPAGNEE');
  const needsLighterInput = enabled('SAISIE_ALLEGEE');
  const needsNumberCues = enabled('REPERES_NOMBRES');
  const needsPredictability = enabled('DEROULE_PREVISIBLE');
  const wantsFasterChallenges = enabled('DEFIS_ACCELERES');
  const result: MultiProfileToolkitAdaptations = {
    activeArchetypes,
    comfortChoiceVersion: 1,
    pendingConfirmation: (params.previousToolkit?.pendingConfirmation ?? []).filter((code) => enabled(code) && code !== params.changedNeed),
    readingSupport: {
      enabled: needsReadingAid,
      syllabicSegmentation: needsReadingAid,
      readingRulerOverlay: needsReadingAid,
      phoneticSpellingTolerance: true,
    },
    inputSupport: {
      enabled: needsLighterInput,
      magneticClickClickMode: needsLighterInput,
      enlargedTargets40Pct: needsLighterInput,
      autoSuggestPap16cmStrip: needsLighterInput,
    },
    numberCuesSupport: {
      enabled: needsNumberCues,
      proportionalMagnitudeBars: needsNumberCues,
      placeValueColorCoding: true,
    },
    predictabilitySupport: {
      enabled: needsPredictability,
      strictLiteralPhrasing: needsPredictability,
      predictableStepTimeline: true,
      maximalSensorySobriety: true,
    },
    challengeSupport: {
      enabled: wantsFasterChallenges,
      fastTrackToTier4: wantsFasterChallenges,
      advancedCriticalGlitches: wantsFasterChallenges,
    },
  };
  if (params.previousToolkit) {
    for (const key of Object.keys(SUPPORT_NEEDS) as (keyof typeof SUPPORT_NEEDS)[]) {
      const code = SUPPORT_NEEDS[key];
      if (code !== params.changedNeed && params.previousToolkit.activeArchetypes.includes(code) && enabled(code)) {
        Object.assign(result[key], params.previousToolkit[key]);
      }
    }
  }
  return result;
}
