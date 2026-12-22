/**
 * [TOME 3 §1.2, §1.3, §1.4 & TOME 7 PILIER 1]
 * Extracteur Temps Réel des Deep Metadata Cinématiques & Capteurs Furtifs N=1 :
 * - TTFK segmenté (après lecture vs après indice, et Gain d'Amorçage avec vs sans amorce)
 * - Distribution IKI (Inter-Keystroke Interval : intra-mot moteur vs pauses aux frontières opératoires/logiques)
 * - Typologie chirurgicale des Backspace : Voisinage clavier AZERTY (<= 2 chars en < 400ms) vs Rafale Sémantique (> 15 chars) vs Faux-Départ Avorté
 * - Cinématique Loi de Fitts (Rectitude de trajectoire, Taux d'Overshoot > 20%, Ping-Pong Énoncé/Réponse > 4)
 * - Table de Décision Automatique de Calibration Invisible (Tome 3 §1.4) & Flow Guard
 */

export interface KeystrokeTimingEvent {
  key: string;
  timestampMs: number;
  currentTextLength: number;
  precedingToken?: string;
}

export interface SegmentedTtfkAnalysis {
  ttfkAfterReadingMs: number;
  ttfkAfterHintMs: number | null;
  ttfkWithoutStarterMs: number | null;
  ttfkWithStarterMs: number | null;
  primingGainMs: number;
  primingGainRatioPct: number;
  triggersWhitePageFearThreshold: boolean;
}

export interface IkiDistributionAnalysis {
  ikiReferenceNeutralMs: number;
  ikiMedianIntraWordMs: number;
  ikiOperatorPauseMs: number;
  ikiSlowdownPct: number;
  triggersGraphomotorFatigueThreshold: boolean;
}

export type BackspaceCategory =
  | 'MOTOR_NEIGHBOR_TYPO'
  | 'SEMANTIC_ANXIETY_BURST'
  | 'ABORTED_FALSE_START';

export interface BackspaceEventSample {
  deletedCharsCount: number;
  durationMs: number;
  deletedText: string;
  replacementKey?: string;
  remainingTextLengthAfterDelete: number;
}

export interface BackspaceStreamAnalysis {
  motorNeighborCount: number;
  semanticBurstCount: number;
  abortedFalseStartsCount: number;
  totalBackspacesChars: number;
  totalKeystrokesCount: number;
  backspaceRatioPct: number;
  motorNeighborSharePct: number;
  triggersWrittenPressureThreshold: boolean;
}

export interface FittsTrajectoryPoint {
  x: number;
  y: number;
  timestampMs: number;
}

export interface FittsTargetClickAnalysis {
  idealDistancePx: number;
  actualPathDistancePx: number;
  trajectoryStraightnessRatio: number; // 1.0 = ligne droite parfaite
  didOvershootTarget: boolean;
  overshootDistancePx: number;
  movementDurationMs: number;
}

export interface InvisibleCalibrationProfileInput {
  ttfkWithoutStarterMs: number;
  ttfkWithStarterMs: number;
  abortedFalseStartsCount: number;
  statementAnswerPingPongCount: number;
  secondInstructionOmissionRatePct: number;
  backspaceRatioPct: number;
  ikiSlowdownPct: number;
  fatigueOnsetMinute: number | null;
  overshootRatePct: number;
  trajectoryStraightnessRatio: number;
  functionalReadingSpeedWpm: number;
}

export interface InvisibleCalibrationDecisions {
  activatePrePriming50Pct: boolean;
  activateAtomicSlicingAndSpotlight: boolean;
  activateTelegraphModeCap: boolean;
  maxFreeKeyboardMinutesBeforeTelegraph: number;
  activateEnlargedTargets40Pct: boolean;
  activateDysDecoderSpacingAndTts: boolean;
  triggeredRulesSummary: string[];
}

export interface FlowGuardState {
  isFlowStateActive: boolean;
  flowConfidenceScore: number; // [0.0 - 1.0]
  sanctuaryReason: string;
  forbidInterruptionsAndPopups: boolean;
}

import { AZERTY_NEIGHBOR_MAP } from '../hardware-ergonomics/azerty-copilot';

// Graphe de voisinage physique sur un clavier AZERTY français (source unique partagée avec azerty-copilot.ts)
const AZERTY_NEIGHBORS_MAP: Record<string, string[]> = AZERTY_NEIGHBOR_MAP;

const MATH_AND_LOGIC_OPERATORS = new Set([
  '=',
  '+',
  '-',
  '*',
  '/',
  '×',
  '÷',
  ':',
  'donc',
  'car',
  'parce',
  'puisque',
]);

/**
 * Vérifie si deux caractères correspondent à des touches physiquement voisines sur un clavier AZERTY.
 */
export function areAzertyKeysPhysicalNeighbors(charA: string, charB: string): boolean {
  const a = charA.toLowerCase();
  const b = charB.toLowerCase();
  if (!a || !b || a === b) return false;
  return Boolean(AZERTY_NEIGHBORS_MAP[a]?.includes(b) || AZERTY_NEIGHBORS_MAP[b]?.includes(a));
}

/**
 * 1. Analyse du TTFK segmenté et du Gain d'Amorçage (Tome 3 §1.3 & §1.4).
 * Détecte l'appréhension au démarrage : TTFK sans amorce > 18s (18000ms) et gain > 50% avec amorce.
 */
export function computeSegmentedTtfk(params: {
  ttfkAfterReadingMs: number;
  ttfkAfterHintMs?: number | null;
  ttfkWithoutStarterMs?: number | null;
  ttfkWithStarterMs?: number | null;
  abortedFalseStartsCount?: number;
}): SegmentedTtfkAnalysis {
  const safeReadingMs = Number.isFinite(params.ttfkAfterReadingMs)
    ? Math.max(0, Math.round(params.ttfkAfterReadingMs))
    : 0;
  const withoutStarter =
    params.ttfkWithoutStarterMs !== undefined &&
    params.ttfkWithoutStarterMs !== null &&
    Number.isFinite(params.ttfkWithoutStarterMs)
      ? Math.max(0, Math.round(params.ttfkWithoutStarterMs))
      : safeReadingMs;
  const withStarter =
    params.ttfkWithStarterMs !== undefined &&
    params.ttfkWithStarterMs !== null &&
    Number.isFinite(params.ttfkWithStarterMs)
      ? Math.max(0, Math.round(params.ttfkWithStarterMs))
      : null;

  const primingGainMs =
    withStarter !== null && withoutStarter > withStarter ? withoutStarter - withStarter : 0;

  const primingGainRatioPct =
    withStarter !== null && withoutStarter > 0
      ? Math.min(100, Math.max(0, Math.round(((withoutStarter - withStarter) / withoutStarter) * 100)))
      : 0;

  const abortedStarts =
    params.abortedFalseStartsCount !== undefined &&
    Number.isFinite(params.abortedFalseStartsCount)
      ? Math.max(0, Math.round(params.abortedFalseStartsCount))
      : 0;
  const triggersWhitePageFearThreshold =
    (withoutStarter > 18000 || abortedStarts >= 2) &&
    (withStarter === null || primingGainRatioPct >= 50);

  return {
    ttfkAfterReadingMs: safeReadingMs,
    ttfkAfterHintMs:
      params.ttfkAfterHintMs !== undefined &&
      params.ttfkAfterHintMs !== null &&
      Number.isFinite(params.ttfkAfterHintMs)
        ? Math.max(0, Math.round(params.ttfkAfterHintMs))
        : null,
    ttfkWithoutStarterMs: withoutStarter,
    ttfkWithStarterMs: withStarter,
    primingGainMs,
    primingGainRatioPct,
    triggersWhitePageFearThreshold,
  };
}

/**
 * 2. Analyse de la distribution IKI (Inter-Keystroke Interval) :
 * Sépare les intervalles intra-mot (recherche motrice des touches AZERTY)
 * des pauses aux frontières opératoires/logiques (avant '=', '+', '-', 'donc', 'parce que').
 */
export function analyzeIkiDistribution(params: {
  keystrokes: KeystrokeTimingEvent[];
  ikiReferenceNeutralMs?: number; // Baseline mesurée sur le prénom à l'Onboarding (ex: 240ms)
}): IkiDistributionAnalysis {
  const rawRef =
    params.ikiReferenceNeutralMs !== undefined &&
    Number.isFinite(params.ikiReferenceNeutralMs)
      ? params.ikiReferenceNeutralMs
      : 240;
  const referenceMs = Math.max(80, rawRef);
  const events = params.keystrokes;

  if (events.length < 2) {
    return {
      ikiReferenceNeutralMs: referenceMs,
      ikiMedianIntraWordMs: referenceMs,
      ikiOperatorPauseMs: 0,
      ikiSlowdownPct: 0,
      triggersGraphomotorFatigueThreshold: false,
    };
  }

  const intraWordIntervals: number[] = [];
  const operatorIntervals: number[] = [];

  for (let i = 1; i < events.length; i++) {
    const prev = events[i - 1];
    const curr = events[i];
    if (
      curr.key === 'Backspace' ||
      curr.key === 'Shift' ||
      curr.key === 'Control' ||
      prev.key === 'Backspace' ||
      prev.key === 'Shift' ||
      prev.key === 'Control'
    ) {
      continue;
    }

    const rawDeltaMs = curr.timestampMs - prev.timestampMs;
    if (!Number.isFinite(rawDeltaMs) || rawDeltaMs < 0) continue;
    const deltaMs = Math.max(10, rawDeltaMs);
    // Ignore les pauses de plus de 15s (qui relèvent d'une interruption externe)
    if (deltaMs > 15000) continue;

    const tokenLower = (curr.precedingToken ?? '').toLowerCase().trim();
    const hasGluedOperator =
      /[=+\-*/×÷:]/.test(tokenLower) ||
      /\b(?:donc|car|parce|puisque)\b/.test(tokenLower);
    const isOperatorBoundary =
      MATH_AND_LOGIC_OPERATORS.has(curr.key) ||
      MATH_AND_LOGIC_OPERATORS.has(tokenLower) ||
      hasGluedOperator;

    if (isOperatorBoundary) {
      operatorIntervals.push(deltaMs);
    } else if (
      curr.key !== ' ' &&
      prev.key !== ' ' &&
      curr.key.length === 1 &&
      prev.key.length === 1
    ) {
      intraWordIntervals.push(deltaMs);
    }
  }

  const sortedIntra = [...intraWordIntervals].sort((a, b) => a - b);
  let medianIntraMs = referenceMs;
  if (sortedIntra.length > 0) {
    const mid = Math.floor(sortedIntra.length / 2);
    medianIntraMs =
      sortedIntra.length % 2 === 0
        ? (sortedIntra[mid - 1] + sortedIntra[mid]) / 2
        : sortedIntra[mid];
  }

  const avgOperatorPauseMs =
    operatorIntervals.length > 0
      ? Math.round(operatorIntervals.reduce((acc, v) => acc + v, 0) / operatorIntervals.length)
      : Math.round(medianIntraMs);

  const slowdownPct = Math.round(((medianIntraMs - referenceMs) / referenceMs) * 100);

  return {
    ikiReferenceNeutralMs: referenceMs,
    ikiMedianIntraWordMs: Math.round(medianIntraMs),
    ikiOperatorPauseMs: avgOperatorPauseMs,
    ikiSlowdownPct: slowdownPct,
    triggersGraphomotorFatigueThreshold: slowdownPct >= 35,
  };
}

/**
 * 3. Classification chirurgicale d'un événement Backspace (Tome 7 Pilier 1 §1.1 & Tome 3 §1.3) :
 * - MOTOR_NEIGHBOR_TYPO : <= 2 caractères corrigés en <= 450ms ou remplacés par une touche AZERTY voisine
 * - ABORTED_FALSE_START : écrire <= 5 lettres au tout début de la réponse puis tout effacer (remaining = 0)
 * - SEMANTIC_ANXIETY_BURST : effacement massif (> 15 caractères ou > 3 mots effacés d'un coup)
 */
export function classifyBackspaceEvent(sample: BackspaceEventSample): BackspaceCategory {
  const lastDeletedChar = sample.deletedText.trim().slice(-1);
  const isNeighborReplacement =
    sample.replacementKey !== undefined &&
    lastDeletedChar.length === 1 &&
    areAzertyKeysPhysicalNeighbors(lastDeletedChar, sample.replacementKey);

  if (isNeighborReplacement && sample.deletedCharsCount <= 2) {
    return 'MOTOR_NEIGHBOR_TYPO';
  }

  if (
    sample.remainingTextLengthAfterDelete === 0 &&
    sample.deletedCharsCount >= 2 &&
    sample.deletedCharsCount <= 5
  ) {
    return 'ABORTED_FALSE_START';
  }

  if (
    sample.deletedCharsCount >= 15 ||
    (sample.deletedCharsCount >= 6 && sample.durationMs > 850 && !isNeighborReplacement)
  ) {
    return 'SEMANTIC_ANXIETY_BURST';
  }

  if (
    (sample.deletedCharsCount <= 2 && sample.durationMs <= 450) ||
    isNeighborReplacement
  ) {
    return 'MOTOR_NEIGHBOR_TYPO';
  }

  return sample.deletedCharsCount >= 8 ? 'SEMANTIC_ANXIETY_BURST' : 'MOTOR_NEIGHBOR_TYPO';
}

/**
 * Agrège un flux d'événements Backspace sur une étape ou une séance.
 */
export function analyzeBackspaceStream(params: {
  samples: BackspaceEventSample[];
  totalKeystrokesCount: number;
}): BackspaceStreamAnalysis {
  let motorNeighborCount = 0;
  let semanticBurstCount = 0;
  let abortedFalseStartsCount = 0;
  let totalBackspacesChars = 0;

  for (const s of params.samples) {
    if (!Number.isFinite(s.deletedCharsCount) || s.deletedCharsCount <= 0) {
      continue;
    }
    totalBackspacesChars += s.deletedCharsCount;
    const category = classifyBackspaceEvent(s);
    if (category === 'MOTOR_NEIGHBOR_TYPO') {
      motorNeighborCount += 1;
    } else if (category === 'ABORTED_FALSE_START') {
      abortedFalseStartsCount += 1;
    } else {
      semanticBurstCount += 1;
    }
  }

  const rawTotalKeys = Number.isFinite(params.totalKeystrokesCount)
    ? Math.max(0, Math.round(params.totalKeystrokesCount))
    : 0;
  const safeTotalKeys = Math.max(1, rawTotalKeys, totalBackspacesChars);
  const backspaceRatioPct = Math.round((totalBackspacesChars / safeTotalKeys) * 100);
  const totalEvents = motorNeighborCount + semanticBurstCount + abortedFalseStartsCount;
  const motorNeighborSharePct =
    totalEvents > 0 ? Math.round((motorNeighborCount / totalEvents) * 100) : 0;

  return {
    motorNeighborCount,
    semanticBurstCount,
    abortedFalseStartsCount,
    totalBackspacesChars,
    totalKeystrokesCount: safeTotalKeys,
    backspaceRatioPct,
    motorNeighborSharePct,
    triggersWrittenPressureThreshold: backspaceRatioPct > 25,
  };
}

/**
 * 4. Cinématique Souris / Trackpad selon la Loi de Fitts (Tome 3 §1.2 Étape 2 & §1.4) :
 * Mesure la rectitude de trajectoire et le dépassement de cible (Overshoot) lors du clic sur les bulles.
 */
export function analyzeFittsTrajectory(params: {
  points: FittsTrajectoryPoint[];
  targetCenter: { x: number; y: number };
  targetRadiusPx?: number;
}): FittsTargetClickAnalysis {
  const { points, targetCenter } = params;
  const targetRadius =
    params.targetRadiusPx !== undefined &&
    Number.isFinite(params.targetRadiusPx) &&
    params.targetRadiusPx > 0
      ? params.targetRadiusPx
      : 28;

  if (points.length < 2) {
    return {
      idealDistancePx: 0,
      actualPathDistancePx: 0,
      trajectoryStraightnessRatio: 1,
      didOvershootTarget: false,
      overshootDistancePx: 0,
      movementDurationMs: 0,
    };
  }

  const start = points[0];
  const end = points[points.length - 1];
  const idealDistancePx = Math.hypot(targetCenter.x - start.x, targetCenter.y - start.y);
  const straightLineDistancePx = Math.hypot(end.x - start.x, end.y - start.y);

  let actualPathDistancePx = 0;
  let maxProjectionBeyondTargetPx = 0;
  let maxProjectionAlongAxis = 0;

  const dirX = idealDistancePx > 1 ? (targetCenter.x - start.x) / idealDistancePx : 1;
  const dirY = idealDistancePx > 1 ? (targetCenter.y - start.y) / idealDistancePx : 0;

  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1];
    const curr = points[i];
    actualPathDistancePx += Math.hypot(curr.x - prev.x, curr.y - prev.y);

    // Projection scalaire sur l'axe Départ -> Cible pour détecter un dépassement (Overshoot) suivi d'un retour
    const relX = curr.x - start.x;
    const relY = curr.y - start.y;
    const projectionAlongAxis = relX * dirX + relY * dirY;
    if (projectionAlongAxis > maxProjectionAlongAxis) {
      maxProjectionAlongAxis = projectionAlongAxis;
    }
    const overshoot = projectionAlongAxis - idealDistancePx;
    if (overshoot > maxProjectionBeyondTargetPx) {
      maxProjectionBeyondTargetPx = overshoot;
    }
  }

  const endProjectionAlongAxis = (end.x - start.x) * dirX + (end.y - start.y) * dirY;
  const didPullBackAfterOvershoot = maxProjectionAlongAxis > endProjectionAlongAxis + 4;

  const effectiveChordDistancePx =
    straightLineDistancePx > 1e-6 ? straightLineDistancePx : idealDistancePx;
  const straightness =
    actualPathDistancePx > 1e-6
      ? Math.min(1, Number((effectiveChordDistancePx / actualPathDistancePx).toFixed(2)))
      : idealDistancePx <= targetRadius
      ? 1
      : 0;

  // Il y a dépassement (Overshoot) si le curseur a dépassé le centre/bord de la cible ET est revenu en arrière pour cliquer
  const didOvershootTarget =
    maxProjectionBeyondTargetPx > Math.max(10, targetRadius * 0.45) &&
    (didPullBackAfterOvershoot || maxProjectionBeyondTargetPx > targetRadius);

  return {
    idealDistancePx: Math.round(idealDistancePx),
    actualPathDistancePx: Math.round(actualPathDistancePx),
    trajectoryStraightnessRatio: straightness,
    didOvershootTarget,
    overshootDistancePx: Math.round(Math.max(0, maxProjectionBeyondTargetPx)),
    movementDurationMs: Math.max(0, Math.round(end.timestampMs - start.timestampMs)),
  };
}

/**
 * 5. Table de Décision Automatique de Calibration Invisible (Tome 3 §1.4) :
 * Traduit les variables observées sur les Séances 1 à 3 en réglages activés automatiquement.
 */
export function evaluateInvisibleCalibrationDecisions(
  input: InvisibleCalibrationProfileInput
): InvisibleCalibrationDecisions {
  const triggeredRulesSummary: string[] = [];
  const safeWithoutStarter = Number.isFinite(input.ttfkWithoutStarterMs)
    ? Math.max(0, input.ttfkWithoutStarterMs)
    : 0;
  const safeWithStarter = Number.isFinite(input.ttfkWithStarterMs)
    ? Math.max(0, input.ttfkWithStarterMs)
    : 0;
  const safeAbortedStarts = Number.isFinite(input.abortedFalseStartsCount)
    ? Math.max(0, input.abortedFalseStartsCount)
    : 0;

  // Règle 1 : TTFK sans amorce > 18s (18000ms) OU >= 2 faux-départs avortés, ET baisse du TTFK > 50% avec amorce
  const ttfkDropPct =
    safeWithoutStarter > 0
      ? ((safeWithoutStarter - safeWithStarter) / safeWithoutStarter) * 100
      : 0;
  const activatePrePriming50Pct =
    (safeWithoutStarter > 18000 || safeAbortedStarts >= 2) &&
    ttfkDropPct >= 50;

  if (activatePrePriming50Pct) {
    triggeredRulesSummary.push(
      `Pré-amorçage 50 % activé par défaut (TTFK sans amorce ${(safeWithoutStarter / 1000).toFixed(1)}s → ${(safeWithStarter / 1000).toFixed(1)}s avec amorce, -${Math.round(ttfkDropPct)} %)`
    );
  }

  // Règle 2 : Allers-retours curseur Énoncé/Réponse > 4 OU oubli de la 2e consigne > 30%
  const activateAtomicSlicingAndSpotlight =
    input.statementAnswerPingPongCount > 4 || input.secondInstructionOmissionRatePct > 30;

  if (activateAtomicSlicingAndSpotlight) {
    triggeredRulesSummary.push(
      `Découpage Atomique Strict (1 verbe max) + Masque Spotlight activés (${input.statementAnswerPingPongCount} allers-retours curseur, ${input.secondInstructionOmissionRatePct} % d'oubli 2e consigne)`
    );
  }

  // Règle 3 : Rafales de Backspace > 25% des frappes OU ralentissement IKI > +35% après X minutes
  const activateTelegraphModeCap =
    input.backspaceRatioPct > 25 || input.ikiSlowdownPct > 35;
  const fatigueMinute =
    input.fatigueOnsetMinute !== undefined &&
    input.fatigueOnsetMinute !== null &&
    Number.isFinite(input.fatigueOnsetMinute)
      ? input.fatigueOnsetMinute
      : 8;
  const maxFreeKeyboardMinutesBeforeTelegraph = activateTelegraphModeCap
    ? Math.max(3, fatigueMinute - 2)
    : 12;

  if (activateTelegraphModeCap) {
    triggeredRulesSummary.push(
      `Plafonnement clavier libre à ${maxFreeKeyboardMinutesBeforeTelegraph} min puis bascule Mode Télégraphe / Étiquettes (Backspace ${input.backspaceRatioPct} %, ralentissement IKI +${input.ikiSlowdownPct} %)`
    );
  }

  // Règle 4 : Dépassement de cible souris (Overshoot) > 20% OU trajectoires courbes/hésitantes (< 0.72)
  const activateEnlargedTargets40Pct =
    input.overshootRatePct > 20 || input.trajectoryStraightnessRatio < 0.72;

  if (activateEnlargedTargets40Pct) {
    triggeredRulesSummary.push(
      `Mode Cibles Élargies (+40 %) + Aimantation douce + Raccourcis 1/2/3 activés (Overshoot ${input.overshootRatePct} %, rectitude ${Math.round(input.trajectoryStraightnessRatio * 100)} %)`
    );
  }

  // Règle 5 : Temps de lecture lent (< 90 mots/min)
  const activateDysDecoderSpacingAndTts = input.functionalReadingSpeedWpm < 90;

  if (activateDysDecoderSpacingAndTts) {
    triggeredRulesSummary.push(
      `Espacement inter-lignes/lettres + Mots-pivots en gras + Lecture vocale 1-clic activés (vitesse de lecture ${input.functionalReadingSpeedWpm} mots/min < 90)`
    );
  }

  return {
    activatePrePriming50Pct,
    activateAtomicSlicingAndSpotlight,
    activateTelegraphModeCap,
    maxFreeKeyboardMinutesBeforeTelegraph,
    activateEnlargedTargets40Pct,
    activateDysDecoderSpacingAndTts,
    triggeredRulesSummary,
  };
}

/**
 * 6. Sanctuarisation du Flow (Flow Guard — Tome 1, Tome 3 & Tome 6) :
 * Interdit toute pop-up, interruption ou conseil non sollicité quand l'enfant est en élan d'hyperfocus.
 */
export function evaluateFlowGuardState(params: {
  manualF5SanctuaryActive: boolean;
  recentTtfkMs: number;
  ikiSlowdownPct: number;
  semanticBackspaceBurstCount: number;
  consecutiveFluidStepsCount: number;
}): FlowGuardState {
  if (params.manualF5SanctuaryActive) {
    return {
      isFlowStateActive: true,
      flowConfidenceScore: 1.0,
      sanctuaryReason: 'Touche F5 (« 🔥 Laisse-moi finir seul ! ») activée par l’enfant.',
      forbidInterruptionsAndPopups: true,
    };
  }

  const isAutoFlow =
    params.consecutiveFluidStepsCount >= 2 &&
    params.recentTtfkMs <= 6500 &&
    params.ikiSlowdownPct <= 15 &&
    params.semanticBackspaceBurstCount === 0;

  if (isAutoFlow) {
    return {
      isFlowStateActive: true,
      flowConfidenceScore: 0.88,
      sanctuaryReason:
        'Hyperfocus implicite détecté (frappe régulière, TTFK court, zéro effacement anxieux).',
      forbidInterruptionsAndPopups: true,
    };
  }

  return {
    isFlowStateActive: false,
    flowConfidenceScore: 0.25,
    sanctuaryReason: 'Mode accompagnement attentif nominal.',
    forbidInterruptionsAndPopups: false,
  };
}
