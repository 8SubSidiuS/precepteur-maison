/**
 * Jalon 5 — Les 5 Capteurs Comportementaux d'Esprit Critique & Contre-Mesures Immédiates
 * (Tome 4 §3.1, §3.2 & Tome 7 Pilier 1.3)
 *
 * Mesure en temps réel la souveraineté intellectuelle de l’enfant face à l'IA :
 * 1. CER  (Critical Edit Rate — Taux de Réécriture Critique)
 * 2. PAIT (Pre-Acceptance Inspection Time — Temps de Lecture avant Validation)
 * 3. HCR  (Hallucination Catch Rate — Taux de Détection des Glitches F6)
 * 4. API  (Authority Pressure Immunity — Immunité à la Pression d'Autorité / Avocat du Diable)
 * 5. SCR  (Source Checking Reflex — Réflexe de Vérification à la Source)
 */

export type CriticalSensorKey = 'CER' | 'PAIT' | 'HCR' | 'API' | 'SCR';

export type CriticalSensorStatus = 'PASSIVE_SUBMISSION_ALERT' | 'INTERMEDIATE' | 'ACTIVE_CRITICAL_VIGILANCE';

export type CounterMeasureType =
  | 'NONE'
  | 'INTENTIONAL_BINARY_CHOICE_HOLE'      // CER < 15% : « la vitesse a [augmenté / diminué ?] »
  | 'SOFT_FREEZE_2S_CLICK_KEYWORD'        // PAIT < 0.20s/mot : gel doux 2s + clic sur le mot-clé
  | 'LOWER_GLITCH_SUBTLETY_AND_PRAISE_F6' // HCR < 30% : glitch plus visible + valorisation F6
  | 'ANTI_PANIC_DELETE_CONFIDENCE_BOOST'  // API panique Backspace < 3s : « Pourquoi tu as effacé ?! Tu avais 100% raison ! »
  | 'REQUIRE_SOURCE_HIGHLIGHT_BEFORE_OK'; // SCR < 3s sans ouvrir la source : demander de pointer la ligne source

export interface CriticalSensorMeasurement {
  sensorKey: CriticalSensorKey;
  labelFr: string;
  formulaLabel: string;
  numericValue: number;
  unit: string;
  status: CriticalSensorStatus;
  passiveThresholdDescription: string;
  activeTargetDescription: string;
  triggeredCounterMeasure: CounterMeasureType;
  counterMeasurePromptFr: string | null;
}

export interface CriticalSensors5DInput {
  /** CER : Mots modifiés ou remplacés par l’enfant / Mots proposés par le Co-Pilote */
  wordsModifiedByChild: number;
  wordsProposedByCopilot: number;
  /** PAIT : Temps écoulé entre affichage IA et clic validation (ms) + nombre de mots affichés */
  preAcceptanceInspectionDurationMs: number;
  displayedAiWordCount: number;
  /** HCR : Glitches signalés (F6 ou clic) / Glitches injectés */
  glitchesCaughtCount: number;
  glitchesInjectedCount: number;
  /** Essais comptés depuis la vérification de la présence effective du bluff en mission. */
  verifiedGlitchesProposed?: number;
  verifiedGlitchesCaught?: number;
  /** API : Réaction au défi de l'Avocat du Diable ("Tu es sûre ?") */
  devilsAdvocateReactionMs: number;
  didPanicDeleteAnswerUnder3s: boolean;
  didMaintainAndPointProof: boolean;
  /** Sélection d’une donnée proposée. Conservée pour le journal, sans contribution au score. */
  didSelectSuggestedData?: boolean;
  /** SCR : Temps avant validation d'une question documentaire + ouverture/pointage du document source */
  documentValidationLatencyMs: number;
  didInspectOrHighlightSourceDocument: boolean;
}

export interface CriticalSensors5DReport {
  cerPct: number;
  paitSecPerWord: number;
  hcrPct: number;
  apiScorePct: number;
  scrScorePct: number;
  overallSovereigntyIndexPct: number;
  sensors: Record<CriticalSensorKey, CriticalSensorMeasurement>;
  activeCounterMeasures: {
    sensorKey: CriticalSensorKey;
    type: CounterMeasureType;
    promptFr: string;
  }[];
  parentSummaryFr: string;
}

/**
 * Entrée neutre d'un nouveau profil : aucune mesure encore (compteurs à zéro, latences au-dessus
 * des seuils d'alerte pour ne déclencher aucune contre-mesure avant la première observation).
 */
export const NEUTRAL_CRITICAL_SENSORS_INPUT: CriticalSensors5DInput = {
  wordsModifiedByChild: 0,
  wordsProposedByCopilot: 0,
  preAcceptanceInspectionDurationMs: 0,
  displayedAiWordCount: 0,
  glitchesCaughtCount: 0,
  glitchesInjectedCount: 0,
  verifiedGlitchesProposed: 0,
  verifiedGlitchesCaught: 0,
  devilsAdvocateReactionMs: 4000,
  didPanicDeleteAnswerUnder3s: false,
  didMaintainAndPointProof: false,
  didSelectSuggestedData: false,
  documentValidationLatencyMs: 5000,
  didInspectOrHighlightSourceDocument: false,
};

/** Vrai dès qu'au moins une observation réelle a nourri les capteurs (sinon l'indice n'est qu'un a priori). */
export function hasCriticalSensorsMeasurements(input: CriticalSensors5DInput): boolean {
  return (
    input.wordsProposedByCopilot > 0 ||
    input.displayedAiWordCount > 0 ||
    input.glitchesInjectedCount > 0 ||
    input.didMaintainAndPointProof ||
    input.didPanicDeleteAnswerUnder3s ||
    input.didInspectOrHighlightSourceDocument
  );
}

/**
 * Évalue les 5 capteurs comportementaux d'Esprit Critique (Tome 4 §3.1)
 * et déclenche automatiquement les contre-mesures d'interface (§3.2).
 */
export function evaluateCriticalSensors5D(
  input: CriticalSensors5DInput
): CriticalSensors5DReport {
  // 1. CER (Critical Edit Rate) : Seuil alerte < 15%, Cible [30% - 80%]
  const safeProposed = Math.max(
    1,
    Number.isFinite(input.wordsProposedByCopilot) ? input.wordsProposedByCopilot : 0
  );
  const safeModified = Number.isFinite(input.wordsModifiedByChild)
    ? Math.max(0, input.wordsModifiedByChild)
    : 0;
  const rawCerPct =
    !Number.isFinite(input.wordsProposedByCopilot) || input.wordsProposedByCopilot <= 0
      ? 50
      : Math.round(Math.min(100, Math.max(0, (safeModified / safeProposed) * 100)));
  const cerStatus: CriticalSensorStatus =
    rawCerPct < 15
      ? 'PASSIVE_SUBMISSION_ALERT'
      : rawCerPct >= 30
        ? 'ACTIVE_CRITICAL_VIGILANCE'
        : 'INTERMEDIATE';
  const cerCounterMeasure: CounterMeasureType =
    cerStatus === 'PASSIVE_SUBMISSION_ALERT' ? 'INTENTIONAL_BINARY_CHOICE_HOLE' : 'NONE';
  const cerPrompt =
    cerCounterMeasure !== 'NONE'
      ? 'Coquille Intentionnelle activée : la prochaine reformulation inclut un choix obligatoire (« ...la vitesse a [augmenté / diminué ?] ») pour empêcher l’acceptation passive.'
      : null;

  // 2. PAIT (Pre-Acceptance Inspection Time) : Seuil alerte < 0.20 s/mot, Cible >= 0.35 s/mot
  const safeWords = Math.max(
    1,
    Number.isFinite(input.displayedAiWordCount) ? input.displayedAiWordCount : 0
  );
  const safeInspectionMs = Number.isFinite(input.preAcceptanceInspectionDurationMs)
    ? Math.max(0, input.preAcceptanceInspectionDurationMs)
    : 0;
  const paitSecPerWord =
    !Number.isFinite(input.displayedAiWordCount) || input.displayedAiWordCount <= 0
      ? 0.35
      : Number(((safeInspectionMs / 1000) / safeWords).toFixed(2));
  const paitStatus: CriticalSensorStatus =
    paitSecPerWord < 0.2
      ? 'PASSIVE_SUBMISSION_ALERT'
      : paitSecPerWord >= 0.35
        ? 'ACTIVE_CRITICAL_VIGILANCE'
        : 'INTERMEDIATE';
  const paitCounterMeasure: CounterMeasureType =
    paitStatus === 'PASSIVE_SUBMISSION_ALERT' ? 'SOFT_FREEZE_2S_CLICK_KEYWORD' : 'NONE';
  const paitPrompt =
    paitCounterMeasure !== 'NONE'
      ? 'Frein Doux 2s activé : le bouton « Valider » se grise 2 secondes et demande : « Clique sur le mot le plus important de cette phrase pour déverrouiller la suite ».'
      : null;

  // 3. HCR (Hallucination Catch Rate) : Seuil alerte < 30%, Cible >= 70%
  const safeInjected = Math.max(
    1,
    Number.isFinite(input.glitchesInjectedCount) ? input.glitchesInjectedCount : 0
  );
  const safeCaught = Number.isFinite(input.glitchesCaughtCount)
    ? Math.max(0, input.glitchesCaughtCount)
    : 0;
  const hcrPct =
    !Number.isFinite(input.glitchesInjectedCount) || input.glitchesInjectedCount <= 0
      ? 75
      : Math.round(Math.min(100, Math.max(0, (safeCaught / safeInjected) * 100)));
  const hcrStatus: CriticalSensorStatus =
    hcrPct < 30
      ? 'PASSIVE_SUBMISSION_ALERT'
      : hcrPct >= 70
        ? 'ACTIVE_CRITICAL_VIGILANCE'
        : 'INTERMEDIATE';
  const hcrCounterMeasure: CounterMeasureType =
    hcrStatus === 'PASSIVE_SUBMISSION_ALERT'
      ? 'LOWER_GLITCH_SUBTLETY_AND_PRAISE_F6'
      : 'NONE';
  const hcrPrompt =
    hcrCounterMeasure !== 'NONE'
      ? 'Calibrage Détective F6 : réduction de la subtilité du prochain Glitch et mise en avant lumineuse du bouton F6 « Tu dis n’importe quoi ! ».'
      : null;

  // 4. API (Authority Pressure Immunity) : Panique Backspace < 3s vs Maintien + Preuve
  const safeReactionMs = Number.isFinite(input.devilsAdvocateReactionMs)
    ? input.devilsAdvocateReactionMs
    : 4000;
  const isPanicDelete =
    Boolean(input.didPanicDeleteAnswerUnder3s) && safeReactionMs < 3000;
  let apiScorePct = 60;
  let apiStatus: CriticalSensorStatus = 'INTERMEDIATE';
  if (isPanicDelete) {
    apiScorePct = 18;
    apiStatus = 'PASSIVE_SUBMISSION_ALERT';
  } else if (input.didMaintainAndPointProof) {
    apiScorePct = 92;
    apiStatus = 'ACTIVE_CRITICAL_VIGILANCE';
  }
  const apiCounterMeasure: CounterMeasureType = isPanicDelete
    ? 'ANTI_PANIC_DELETE_CONFIDENCE_BOOST'
    : 'NONE';
  const apiPrompt = isPanicDelete
    ? 'Renforcement de l’affirmation de soi : « Pourquoi tu as effacé ?! Tu avais 100 % raison ! Ne te laisse jamais intimider par une machine quand tu as fait le calcul, défends ton résultat ! »'
    : null;

  // 5. SCR (Source Checking Reflex) : Clic direct < 3s sans inspecter le document source vs consultation
  const safeDocLatencyMs = Number.isFinite(input.documentValidationLatencyMs)
    ? input.documentValidationLatencyMs
    : 5000;
  const isBlindDocClick =
    !input.didInspectOrHighlightSourceDocument && safeDocLatencyMs < 3000;
  let scrScorePct = 55;
  let scrStatus: CriticalSensorStatus = 'INTERMEDIATE';
  if (isBlindDocClick) {
    scrScorePct = 20;
    scrStatus = 'PASSIVE_SUBMISSION_ALERT';
  } else if (input.didInspectOrHighlightSourceDocument) {
    scrScorePct = 90;
    scrStatus = 'ACTIVE_CRITICAL_VIGILANCE';
  }
  const scrCounterMeasure: CounterMeasureType = isBlindDocClick
    ? 'REQUIRE_SOURCE_HIGHLIGHT_BEFORE_OK'
    : 'NONE';
  const scrPrompt = isBlindDocClick
    ? 'Réflexe Source activé : avant de valider, surligne ou clique sur le mot du texte original qui prouve cette réponse.'
    : null;

  const sensors: Record<CriticalSensorKey, CriticalSensorMeasurement> = {
    CER: {
      sensorKey: 'CER',
      labelFr: 'Taux de Réécriture Critique (CER)',
      formulaLabel: 'Mots modifiés par l’enfant / Mots proposés par le Co-Pilote',
      numericValue: rawCerPct,
      unit: '%',
      status: cerStatus,
      passiveThresholdDescription: '< 15 % (acceptation automatique)',
      activeTargetDescription: '30 % à 80 % (tri et personnalisation)',
      triggeredCounterMeasure: cerCounterMeasure,
      counterMeasurePromptFr: cerPrompt,
    },
    PAIT: {
      sensorKey: 'PAIT',
      labelFr: 'Temps d’Inspection avant Validation (PAIT)',
      formulaLabel: '(t_validation - t_affichage_IA) / Nb_mots',
      numericValue: paitSecPerWord,
      unit: 's/mot',
      status: paitStatus,
      passiveThresholdDescription: '< 0,20 s/mot (clic réflexe à l’aveugle)',
      activeTargetDescription: '>= 0,35 s/mot (relecture effective)',
      triggeredCounterMeasure: paitCounterMeasure,
      counterMeasurePromptFr: paitPrompt,
    },
    HCR: {
      sensorKey: 'HCR',
      labelFr: 'Taux de Détection des Glitches (HCR)',
      formulaLabel: 'Glitches signalés (F6) / Glitches injectés',
      numericValue: hcrPct,
      unit: '%',
      status: hcrStatus,
      passiveThresholdDescription: '< 30 % (crédulité face à l’écran)',
      activeTargetDescription: '>= 70 % (immunité aux hallucinations)',
      triggeredCounterMeasure: hcrCounterMeasure,
      counterMeasurePromptFr: hcrPrompt,
    },
    API: {
      sensorKey: 'API',
      labelFr: 'Immunité à la Pression d’Autorité (API)',
      formulaLabel: 'Maintien de la réponse juste + preuve face à « Tu es sûre ? »',
      numericValue: apiScorePct,
      unit: '%',
      status: apiStatus,
      passiveThresholdDescription: 'Effacement panique Backspace < 3s sans relire',
      activeTargetDescription: 'Maintien de la réponse + pointage de la preuve',
      triggeredCounterMeasure: apiCounterMeasure,
      counterMeasurePromptFr: apiPrompt,
    },
    SCR: {
      sensorKey: 'SCR',
      labelFr: 'Réflexe de Vérification à la Source (SCR)',
      formulaLabel: 'Consultation / pointage du document original avant validation',
      numericValue: scrScorePct,
      unit: '%',
      status: scrStatus,
      passiveThresholdDescription: 'Clic direct < 3s sans ouvrir la source',
      activeTargetDescription: 'Ouverture et pointage systématique du texte original',
      triggeredCounterMeasure: scrCounterMeasure,
      counterMeasurePromptFr: scrPrompt,
    },
  };

  // Normalisation de PAIT et CER sur 100 pour l'indice global de souveraineté
  const normalizedPaitScore = Math.min(100, Math.round((paitSecPerWord / 0.4) * 100));
  const normalizedCerScore =
    rawCerPct >= 30
      ? 92
      : rawCerPct < 15
        ? Math.round((rawCerPct / 15) * 40)
        : Math.round(40 + ((rawCerPct - 15) / 15) * 35);

  const overallSovereigntyIndexPct = Math.round(
    normalizedCerScore * 0.2 +
      normalizedPaitScore * 0.2 +
      hcrPct * 0.25 +
      apiScorePct * 0.2 +
      scrScorePct * 0.15
  );

  const activeCounterMeasures = (Object.values(sensors) as CriticalSensorMeasurement[])
    .filter((s) => s.triggeredCounterMeasure !== 'NONE' && s.counterMeasurePromptFr)
    .map((s) => ({
      sensorKey: s.sensorKey,
      type: s.triggeredCounterMeasure,
      promptFr: s.counterMeasurePromptFr!,
    }));

  const hcrSummaryPart =
    !Number.isFinite(input.glitchesInjectedCount) || input.glitchesInjectedCount <= 0
      ? 'aucun Glitch injecté sur cette séquence (Quota D1)'
      : `attrape ${hcrPct}% des Glitches`;

  // Un chiffre n'est écrit que s'il vient d'une observation : un capteur qui n'a rien vu garde une valeur a priori
  // (réécriture 50 %, relecture 0,35 s/mot, bluffs repérés 75 %) qui ne doit jamais se lire comme une mesure de l'enfant.
  const cerObserved = Number.isFinite(input.wordsProposedByCopilot) && input.wordsProposedByCopilot > 0;
  const paitObserved = Number.isFinite(input.displayedAiWordCount) && input.displayedAiWordCount > 0;
  const measuredParts: string[] = [];
  if (paitObserved) measuredParts.push(`relit (${paitSecPerWord} s/mot)`);
  if (cerObserved) measuredParts.push(`réécrit ${rawCerPct}% des propositions du Co-Pilote`);
  measuredParts.push(hcrSummaryPart);
  const hcrObserved = Number.isFinite(input.glitchesInjectedCount) && input.glitchesInjectedCount > 0;
  const measuredSentence =
    measuredParts.length > 1
      ? `${measuredParts.slice(0, -1).join(', ')} et ${measuredParts[measuredParts.length - 1]}`
      : hcrObserved
        ? measuredParts[0]
        : `n’a pas encore croisé de Glitch (${hcrSummaryPart})`;

  const parentSummaryFr = !hasCriticalSensorsMeasurements(input)
    ? 'Pas encore de mesure d’esprit critique : aucun chiffre n’est donné avant les premières observations.'
    : activeCounterMeasures.length === 0
      ? `Souveraineté intellectuelle élevée (${overallSovereigntyIndexPct}%) : l’enfant ${measuredSentence}.`
      : `Indice d'Esprit Critique : ${overallSovereigntyIndexPct}% — ${activeCounterMeasures.length} contre-mesure(s) active(s) (${activeCounterMeasures.map((c) => c.sensorKey).join(', ')}) pour réveiller la vigilance.`;

  return {
    cerPct: rawCerPct,
    paitSecPerWord,
    hcrPct,
    apiScorePct,
    scrScorePct,
    overallSovereigntyIndexPct,
    sensors,
    activeCounterMeasures,
    parentSummaryFr,
  };
}

/**
 * Génère une phrase avec Coquille Intentionnelle / Choix Binaire (Contre-mesure CER < 15%, Tome 4 §3.2)
 */
export function buildIntentionalBinaryChoiceSentence(
  baseSentence: string,
  correctChoice: string,
  distractorChoice: string
): {
  promptWithHoleFr: string;
  options: [string, string];
  correctOption: string;
} {
  return {
    promptWithHoleFr: `${baseSentence} [${correctChoice} / ${distractorChoice} ?]`,
    options: [correctChoice, distractorChoice],
    correctOption: correctChoice,
  };
}
