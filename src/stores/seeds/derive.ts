/**
 * Calcul des états dérivés de départ (contexte C(t), verdict, arbitrage, directive d'écran…) à partir
 * des réglages de base d'une graine. Partagé par la graine neutre et la graine de démonstration.
 */

import type { WorkspaceLayoutDirective } from '@/ai/schemas/sdui.schema';
import {
  buildSituationalContextVector,
  type EnergyCheckinState,
  type SituationalContextVectorCt,
} from '@/engines/data-intelligence/context-vector-ct';
import {
  disambiguateTelemetryWithContext,
  type ContextualSenseMakingVerdict,
  type TelemetryObservationSample,
} from '@/engines/data-intelligence/contextual-zscore';
import { computePolymorphicWorkspaceDirective } from '@/engines/data-intelligence/polymorphic-sdui';
import type { JournalTtfkMeasures } from '../journalTtfk';
import {
  arbitrateDualTaskLoad,
  type DualTaskArbitrationResult,
} from '@/engines/hardware-ergonomics/dual-task-arbiter';
import {
  evaluateDojoTransferForHomeworkStep,
  type DojoHomeworkTransferDecision,
  type DojoLevelNumber,
} from '@/engines/hardware-ergonomics/dojo-engine';
import type { PointingDeviceType } from '@/engines/hardware-ergonomics/pointer-detector';
import {
  evaluateEveningFatigueRegulation,
  type EveningFatigueRegulationDecision,
} from '@/engines/telemetry-n1/fatigue-regulator';
import {
  deriveMultiProfileToolkitAdaptations,
  type MultiProfileToolkitAdaptations,
  type Universal6DVector,
} from '@/engines/telemetry-n1/universal-vector-6d';

/**
 * Ce qu'un vrai profil a vraiment mesuré d'une séance. Au départ : RIEN. Les effacements et la voix ne sont relevés par aucun
 * écran ; le temps de démarrage vient du journal, une fois la soirée assez avancée (la médiane des étapes réussies, voir
 * `journalTtfk.ts`) ; le balayage du pointeur sur l'énoncé est compté, et seulement quand il y en a eu. Une mesure absente reste
 * ABSENTE : le moteur du verdict juge alors d'après le contexte déclaré (sport, journée chargée, énoncé dense) et n'écrit aucun
 * chiffre de séance.
 */
export function measuredTelemetrySample(
  measures: { pointerWiperSweeps?: number } & JournalTtfkMeasures = {}
): TelemetryObservationSample {
  const sample: Partial<TelemetryObservationSample> = {};
  const sweeps = measures.pointerWiperSweeps;
  // « 0 balayage » ne vient que de la valeur de départ : le capteur ne signale que les balayages qu'il a comptés.
  if (typeof sweeps === 'number' && Number.isFinite(sweeps) && sweeps > 0) sample.pointerWiperSweeps = sweeps;
  // Le temps de démarrage du soir et la référence de l'enfant : seulement ce que le journal a relevé (jamais un chiffre d'office).
  if (typeof measures.ttfkMs === 'number' && Number.isFinite(measures.ttfkMs) && measures.ttfkMs >= 0) {
    sample.ttfkMs = measures.ttfkMs;
    if (typeof measures.ttfkStepCount === 'number' && measures.ttfkStepCount >= 1) sample.ttfkStepCount = measures.ttfkStepCount;
  }
  if (typeof measures.ttfkReferenceMs === 'number' && measures.ttfkReferenceMs > 0) sample.ttfkReferenceMs = measures.ttfkReferenceMs;
  // Depuis le troisième passage du moteur, toutes les mesures sont facultatives : ce type-ci n'est plus qu'un rappel.
  return sample as TelemetryObservationSample;
}

/**
 * Échantillon de télémétrie pour un contexte donné.
 * - Profil de démonstration (`withExampleValues`) : des valeurs d'EXEMPLE (démarrage lent après le sport, effacements…), pour
 *   que la démonstration montre les différents verdicts. Ce ne sont pas des mesures.
 * - Vrai profil (défaut) : seulement ce qui a été mesuré (voir `measuredTelemetrySample`), jamais un chiffre d'office.
 */
export function buildCleanTelemetrySampleForState(
  params: {
    postClimbingActive: boolean;
    hadGradedTestToday: boolean;
    pointerWiperSweeps?: number;
    withExampleValues?: boolean;
  } & JournalTtfkMeasures
): TelemetryObservationSample {
  if (!params.withExampleValues) {
    return measuredTelemetrySample({
      pointerWiperSweeps: params.pointerWiperSweeps,
      ttfkMs: params.ttfkMs,
      ttfkStepCount: params.ttfkStepCount,
      ttfkReferenceMs: params.ttfkReferenceMs,
    });
  }
  return {
    ttfkMs: params.postClimbingActive ? 14200 : 5600,
    backspaceMotorNeighborCount: params.postClimbingActive ? 9 : 1,
    backspaceSemanticBurstCount: 0,
    pointerWiperSweeps: params.pointerWiperSweeps ?? 0,
    vocalPitchDeltaPct: params.hadGradedTestToday
      ? -14
      : params.postClimbingActive
        ? 10
        : 6,
  };
}

export interface SeedContextInput {
  energyCheckin: EnergyCheckinState;
  schedule: { classHoursCount: number; roomChangesCount: number; hadGradedTestToday: boolean };
  postClimbingMinutesAgo: number | null;
  rawStatementText?: string;
  examProximityDays: number | null;
  pointingDevice: PointingDeviceType;
  telemetrySample: TelemetryObservationSample;
  /** Difficulté de la mission active (TCLI), 0,65 par défaut sans mission. */
  scholasticDifficulty: number;
  unlockedDojoLevels: DojoLevelNumber[];
  vector6D: Universal6DVector;
  overshootRatePct: number;
  functionalReadingSpeedWpm: number;
  elapsedSessionMinutes: number;
  ikiSlowdownPct: number;
  backspaceRatioPct: number;
}

export interface SeedDerivedState {
  situationalContextCt: SituationalContextVectorCt;
  latestTelemetrySample: TelemetryObservationSample;
  clinicalVerdict: ContextualSenseMakingVerdict;
  dualTaskArbitration: DualTaskArbitrationResult;
  dojoTransferDecision: DojoHomeworkTransferDecision;
  multiProfileToolkit: MultiProfileToolkitAdaptations;
  sduiLayoutDirective: WorkspaceLayoutDirective;
  eveningFatigueDecision: EveningFatigueRegulationDecision;
}

export function deriveSeedContextState(input: SeedContextInput): SeedDerivedState {
  const ct = buildSituationalContextVector({
    energyCheckin: input.energyCheckin,
    schedule: input.schedule,
    postClimbingMinutesAgo: input.postClimbingMinutesAgo,
    rawStatementText: input.rawStatementText,
    examProximityDays: input.examProximityDays,
    inputHardware: input.pointingDevice,
  });
  const sample = input.telemetrySample;
  const verdict = disambiguateTelemetryWithContext(sample, ct, { isQuarantinedOutlier: false });
  const fingerFatigue = ct.postPhysicalActivity.expectedMotorFatigue;

  return {
    situationalContextCt: ct,
    latestTelemetrySample: sample,
    clinicalVerdict: verdict,
    dualTaskArbitration: arbitrateDualTaskLoad({
      scholasticTaskDifficulty: 0.65,
      availableCapacityThreshold: ct.inferredEnergyScore,
      expectedFingerFatigue: fingerFatigue,
    }),
    dojoTransferDecision: evaluateDojoTransferForHomeworkStep({
      scholasticDifficultyScore: input.scholasticDifficulty,
      inferredEnergyScore: ct.inferredEnergyScore,
      expectedFingerFatigue: fingerFatigue,
      unlockedDojoLevels: input.unlockedDojoLevels,
    }),
    multiProfileToolkit: deriveMultiProfileToolkitAdaptations({
      vector6D: input.vector6D,
      functionalReadingSpeedWpm: input.functionalReadingSpeedWpm,
      overshootRatePct: input.overshootRatePct,
    }),
    sduiLayoutDirective: computePolymorphicWorkspaceDirective({
      contextVectorCt: ct,
      clinicalVerdict: verdict,
      backspaceMotorNeighborCount: sample.backspaceMotorNeighborCount,
      pointerWiperSweeps: sample.pointerWiperSweeps,
      overshootRatePct: input.overshootRatePct,
      functionalReadingSpeedWpm: input.functionalReadingSpeedWpm,
    }),
    eveningFatigueDecision: evaluateEveningFatigueRegulation({
      elapsedSessionMinutes: input.elapsedSessionMinutes,
      optimalSprintMinutes: input.vector6D.optimalSprintMinutes,
      isFlowStateProtected: false,
      ikiSlowdownPct: input.ikiSlowdownPct,
      backspaceRatioPct: input.backspaceRatioPct,
      recentErrorsCount: 0,
      inferredEnergyScore: ct.inferredEnergyScore,
    }),
  };
}
