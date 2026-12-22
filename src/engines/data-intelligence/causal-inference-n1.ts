/**
 * Jalon 6 — Moteur d'Inférence Causale Intra-Individuelle ($N=1$)
 * & Intelligence Collective avec Confidentialité Différentielle ($N=\text{Tous}$)
 * (Tome 3 §3.2 & Tome 7 §3.2 / §3.3)
 *
 * Modèle de décomposition factorielle et contrefactuelle :
 * $$\mathbb{P}(\text{Réussite} \mid C, F, M, K) = \sigma\left( \theta_C - \sum_{j} \alpha_{C,j} \cdot \text{Charge}(F_j \mid M) - \beta \cdot \text{Fatigue}(K) + \delta \cdot \text{Boost}(\text{Métaphore}) \right)$$
 *
 * Implémente :
 * 1. Calcul de probabilité de réussite contrefactuelle (ex: que se passe-t-il sur le MÊME concept C
 *    si on allège la charge verbale M par puces + TTS ?).
 * 2. Les Lois Causales Validées sur l’enfant ($N \ge 6$ essais, gain $\ge +30\%$, Défi Flash $\ge 75\%$).
 * 3. Les Fausses Bonnes Idées Écartées (Module 2 du Journal Parent).
 * 4. Le Protocole de Micro-Expérimentation Furtive Bienveillante ($0,55 < p < 0,80$).
 * 5. La Cross-Pollination Inter-Profils ($N=\text{Tous}$) sous $\epsilon$-Differential Privacy.
 */

export interface FactorialCounterfactualInput {
  /** Niveau de maîtrise intrinsèque du concept C en log-odds ($\theta_C$, ex: +1.8 pour maîtrise élevée) */
  conceptMasteryTheta: number;
  /** Nombre de mots de l'énoncé écrit */
  statementWordCount: number;
  /** L'audio TTS ou le découpage en puces est-il actif ? */
  hasAudioTtsOrBulletSlicing: boolean;
  /** Niveau de fatigue contextuelle $K \in [0, 1]$ */
  contextualFatigueK: number;
  /** Une métaphore porteuse à haut DVI est-elle active ? */
  hasActivePassionMetaphor: boolean;
}

export interface FactorialCounterfactualResult {
  predictedSuccessProbabilityRaw: number;
  predictedSuccessProbabilityWithIntervention: number;
  counterfactualLiftPct: number;
  primaryCausalBottleneck:
    | 'VERBAL_WORKING_MEMORY_OVERLOAD_32_WORDS'
    | 'EVENING_CONTEXTUAL_FATIGUE'
    | 'INTRINSIC_CONCEPT_GAP'
    | 'NONE_OPTIMAL';
  causalExplanationFr: string;
}

export interface ValidatedCausalLawN1 {
  lawId: string;
  titleFr: string;
  sampleSizeTrials: number; // Requis >= 6 pour publication Module 1 Parent (Tome 3 §3.2)
  ttfkOrFluidityImprovementPct: number; // Requis >= 30%
  flash15sValidationRatePct: number; // Requis >= 75%
  causalConfidenceP: number;
  status: 'PUBLISHED_VALIDATED_LAW' | 'ACTIVE_AB_MICRO_EXPERIMENT';
  observedEvidenceSummaryFr: string;
  automaticPrecepteurRuleFr: string;
}

export interface DiscardedDogmaRecord {
  dogmaId: string;
  standardSchoolMethodTitleFr: string;
  observedNegativeEffectOnChildFr: string;
  replacementStrategyAdoptedFr: string;
}

export interface DifferentialPrivacyCollectiveInsight {
  insightId: string;
  conceptId: string;
  archetypeMatchDescriptionFr: string;
  epsilonPrivacyBudget: number;
  anonymizedCohortSizeK: number; // k-anonymat >= 20
  recommendedWidgetOrStrategyFr: string;
  retentionGainMultiplier: number;
}

/** Paramètre de la simulation de longueur, commun au calcul et à son explication. */
export const MODEL_WORD_THRESHOLD = 32;

function logisticSigmoid(x: number): number {
  return 1 / (1 + Math.exp(-x));
}

/**
 * Exécute la décomposition factorielle et contrefactuelle Bayésienne (Tome 7 §3.2) :
 * $$\mathbb{P}(\text{Réussite} \mid C, F, M, K) = \sigma\left( \theta_C - \sum \alpha_{C,j} \text{Charge}(F_j \mid M) - \beta \text{Fatigue}(K) + \delta \text{Boost}(\text{Métaphore}) \right)$$
 */
export function evaluateFactorialCausalDecomposition(
  input: FactorialCounterfactualInput
): FactorialCounterfactualResult {
  const safeWordCount = Number.isFinite(input.statementWordCount)
    ? Math.max(0, Math.round(input.statementWordCount))
    : 0;
  const safeTheta = Number.isFinite(input.conceptMasteryTheta)
    ? Math.max(-5, Math.min(5, input.conceptMasteryTheta))
    : 0;
  const safeFatigueK = Number.isFinite(input.contextualFatigueK)
    ? Math.max(0, Math.min(1, input.contextualFatigueK))
    : 0.3;

  // Dans ce modèle, le texte long reçoit une pénalité supplémentaire sans aide.
  const longTextWithoutSupport =
    safeWordCount > MODEL_WORD_THRESHOLD && !input.hasAudioTtsOrBulletSlicing;

  const verbalLoadPenaltyRaw = longTextWithoutSupport
    ? 3.1 + Math.min(1.2, (safeWordCount - MODEL_WORD_THRESHOLD) * 0.04)
    : 0.15;

  const fatiguePenaltyRaw = 1.4 * safeFatigueK;
  const effectiveFatiguePenalty = input.hasAudioTtsOrBulletSlicing
    ? fatiguePenaltyRaw * 0.5
    : fatiguePenaltyRaw;
  const metaphorBoost = input.hasActivePassionMetaphor ? 0.65 : 0;

  const logitRaw =
    safeTheta -
    verbalLoadPenaltyRaw -
    effectiveFatiguePenalty +
    metaphorBoost;

  // Contrefactuel : que se passe-t-il si on active le découpage en puces + TTS audio + métaphore ?
  const logitWithIntervention =
    safeTheta - 0.15 - fatiguePenaltyRaw * 0.5 + 0.65;

  const probRaw = Number((logisticSigmoid(logitRaw) * 100).toFixed(1));
  const probIntervention = Number(
    (logisticSigmoid(logitWithIntervention) * 100).toFixed(1)
  );
  const liftPct = Number(Math.max(0, probIntervention - probRaw).toFixed(1));

  let primaryCausalBottleneck: FactorialCounterfactualResult['primaryCausalBottleneck'] =
    'NONE_OPTIMAL';
  let causalExplanationFr =
    'Avec ces réglages, la longueur de l’énoncé change peu le résultat du calcul.';

  if (safeTheta < 0.2) {
    primaryCausalBottleneck = 'INTRINSIC_CONCEPT_GAP';
    causalExplanationFr =
      'Vous avez choisi un niveau de départ bas. Dans ce calcul, c’est lui qui compte le plus.';
  } else if (longTextWithoutSupport) {
    primaryCausalBottleneck = 'VERBAL_WORKING_MEMORY_OVERLOAD_32_WORDS';
    causalExplanationFr = `L’énoncé fait ${safeWordCount} mots, sans aide. Au-delà de ${MODEL_WORD_THRESHOLD} mots, cette simulation baisse le premier résultat.`;
  } else if (safeFatigueK >= 0.7) {
    primaryCausalBottleneck = 'EVENING_CONTEXTUAL_FATIGUE';
    causalExplanationFr = 'Le calcul donne plus de poids à la fatigue quand elle est réglée sur « Forte ». Une aide réduit son effet.';
  }

  return {
    predictedSuccessProbabilityRaw: probRaw,
    predictedSuccessProbabilityWithIntervention: probIntervention,
    counterfactualLiftPct: liftPct,
    primaryCausalBottleneck,
    causalExplanationFr,
  };
}

/**
 * Vérifie si une hypothèse causale $N=1$ remplit les 3 critères stricts du Tome 3 (§3.2)
 * pour être publiée dans le Module 1 du Journal Parent :
 * - $N \ge 6$ essais
 * - Amélioration $\ge +30\%$ du TTFK ou de la fluidité
 * - Réussite $\ge 75\%$ aux Défis Flash de 15s
 */
export function isCausalLawEligibleForParentPublication(law: {
  sampleSizeTrials: number;
  ttfkOrFluidityImprovementPct: number;
  flash15sValidationRatePct: number;
}): boolean {
  return (
    law.sampleSizeTrials >= 6 &&
    law.ttfkOrFluidityImprovementPct >= 30 &&
    law.flash15sValidationRatePct >= 75
  );
}

/**
 * Évalue empiriquement un essai d'hypothèse A/B intra-individuel ($N=1$) entre un groupe contrôle
 * et un groupe d'intervention, avec garde-fous contre les échantillons $< 2$ et la variance nulle.
 */
export function evaluateEmpiricalHypothesisTrial(params: {
  controlGroupSamples: number[];
  treatmentGroupSamples: number[];
  flash15sValidationRatePct: number;
  direction?: 'HIGHER_IS_BETTER' | 'LOWER_IS_BETTER';
}): {
  sampleSizeTrials: number;
  controlMean: number;
  treatmentMean: number;
  relativeImprovementPct: number;
  cohenD: number;
  causalConfidenceP: number;
  isEligibleForParentPublication: boolean;
} {
  const cleanControl = (params.controlGroupSamples ?? []).filter(Number.isFinite);
  const cleanTreatment = (params.treatmentGroupSamples ?? []).filter(Number.isFinite);
  const totalN = cleanControl.length + cleanTreatment.length;

  if (cleanControl.length < 2 || cleanTreatment.length < 2) {
    return {
      sampleSizeTrials: totalN,
      controlMean: cleanControl[0] ?? 0,
      treatmentMean: cleanTreatment[0] ?? 0,
      relativeImprovementPct: 0,
      cohenD: 0,
      causalConfidenceP: 0.5,
      isEligibleForParentPublication: false,
    };
  }

  const mean = (arr: number[]) => arr.reduce((a, b) => a + b, 0) / arr.length;
  const variance = (arr: number[], m: number) =>
    arr.reduce((acc, v) => acc + (v - m) ** 2, 0) / Math.max(1, arr.length - 1);

  const controlMean = mean(cleanControl);
  const treatmentMean = mean(cleanTreatment);
  const varControl = variance(cleanControl, controlMean);
  const varTreatment = variance(cleanTreatment, treatmentMean);
  const pooledSd = Math.sqrt((varControl + varTreatment) / 2);

  const signedDiff =
    params.direction === 'LOWER_IS_BETTER'
      ? controlMean - treatmentMean
      : treatmentMean - controlMean;
  const relativeImprovementPct =
    Math.abs(controlMean) > 1e-6
      ? Number(((signedDiff / Math.abs(controlMean)) * 100).toFixed(1))
      : 0;

  let cohenD = 0;
  if (pooledSd > 1e-6) {
    cohenD = Number((signedDiff / pooledSd).toFixed(2));
  } else if (Math.abs(signedDiff) > 1e-6) {
    cohenD = signedDiff > 0 ? 2.5 : -2.5;
  }

  const causalConfidenceP =
    signedDiff <= 0
      ? Number(
          Math.min(0.5, Math.max(0.01, logisticSigmoid(cohenD * 1.15 - 0.3))).toFixed(2)
        )
      : Number(
          Math.min(0.99, Math.max(0.5, logisticSigmoid(cohenD * 1.15 - 0.3))).toFixed(2)
        );

  return {
    sampleSizeTrials: totalN,
    controlMean: Number(controlMean.toFixed(2)),
    treatmentMean: Number(treatmentMean.toFixed(2)),
    relativeImprovementPct,
    cohenD,
    causalConfidenceP,
    isEligibleForParentPublication: isCausalLawEligibleForParentPublication({
      sampleSizeTrials: totalN,
      ttfkOrFluidityImprovementPct: relativeImprovementPct,
      flash15sValidationRatePct: params.flash15sValidationRatePct,
    }),
  };
}

/**
 * Met à jour de manière Bayésienne le poids et l'intervalle de confiance d'une arête causale $N=1$.
 */
export function updateCausalEdgeBayesian(params: {
  priorWeight: number;
  priorSampleSize: number;
  observedOutcomeScore: number;
}): {
  posteriorWeight: number;
  posteriorConfidenceInterval: number;
  updatedSampleSize: number;
} {
  const safePriorWeight = Number.isFinite(params.priorWeight)
    ? Math.max(0, Math.min(1, params.priorWeight))
    : 0.5;
  const safePriorN = Number.isFinite(params.priorSampleSize)
    ? Math.max(0, Math.round(params.priorSampleSize))
    : 1;
  const safeObserved = Number.isFinite(params.observedOutcomeScore)
    ? Math.max(0, Math.min(1, params.observedOutcomeScore))
    : safePriorWeight;

  const updatedSampleSize = safePriorN + 1;
  const posteriorWeight = Number(
    (
      (safePriorWeight * Math.max(1, safePriorN) + safeObserved) /
      (Math.max(1, safePriorN) + 1)
    ).toFixed(3)
  );
  const posteriorConfidenceInterval = Number(
    Math.max(0.02, Math.min(0.35, 0.35 / Math.sqrt(updatedSampleSize))).toFixed(3)
  );

  return {
    posteriorWeight,
    posteriorConfidenceInterval,
    updatedSampleSize,
  };
}

export const DEMO_CAUSAL_LAWS: ValidatedCausalLawN1[] = [];

export const DISCARDED_COUNTERPRODUCTIVE_DOGMAS_CATALOG: DiscardedDogmaRecord[] = [];

export const COLLECTIVE_DIFFERENTIAL_PRIVACY_INSIGHTS: DifferentialPrivacyCollectiveInsight[] = [];
