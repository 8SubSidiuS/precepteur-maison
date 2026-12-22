/**
 * Graine neutre d'un nouveau profil enfant : aucune mission, aucun souvenir, aucune copie, aucun
 * contrôle, passions vides jusqu'à la rencontre, mesures au milieu de l'échelle (vecteur 6D,
 * confiance) ou « pas encore mesurées » (bouclier anti-bluff). Prénom et classe arrivent avec l'étape
 * du parent ; l'âge (palier d'interface) vit dans le profil d'affichage.
 */

import { getDefault6eValidatedGenome, type GenomeMutationRecord } from '@/ai/genome-loader';
import {
  evaluateCriticalSensors5D,
  NEUTRAL_CRITICAL_SENSORS_INPUT,
} from '@/engines/critical-ai/critical-sensors-5d';
import { NEUTRAL_6E_CONCEPT_NODES } from '@/engines/data-intelligence/knowledge-graph';
import { DEFAULT_NEUTRAL_6D_VECTOR } from '@/engines/telemetry-n1/universal-vector-6d';
import { CURRENT_CRAN_SEMANTICS } from '../cranSemantics';
import { DEFAULT_SYNC_CHILD_KEY } from '../syncRecipients';
import type { PrecepteurDataState } from '../usePrecepteurStore';
import { buildCleanTelemetrySampleForState, deriveSeedContextState } from './derive';

/** Mesures de calibration par défaut, avant la rencontre (valeurs de référence des moteurs). */
export const NEUTRAL_CALIBRATION = {
  neutralIkiMs: 230,
  fittsOvershootRatePct: 12,
  functionalReadingSpeedWpm: 105,
} as const;

/** Confiance épistémique de départ : ni acquise, ni en alerte. */
export const NEUTRAL_EPISTEMIC_CONFIDENCE_PCT = 50;

export function createNeutralProgressState(
  params: { learnerName?: string; gradeLevel?: string } = {}
): PrecepteurDataState {
  const genome = getDefault6eValidatedGenome();
  const seedRecord: GenomeMutationRecord = {
    version: genome.version,
    timestamp: genome.updated_at,
    author: 'INITIAL_SEED',
    commitTitle: 'seed(genome-6e-v1): réglages de départ',
    diffSummary: [
      '+ Début de la réponse déjà écrit ou non, selon le niveau d’aide choisi',
      `+ Phrases courtes : ${genome.linguistic_calibration.max_words_per_ai_turn} mots au plus par message, avec un seul verbe en gras`,
      '+ Aides de lecture : aucune n’est imposée, votre enfant choisit les siennes',
    ],
    pepsGainPct: 0,
    whyTraceParent: 'Réglages de départ, les mêmes pour tous. Ils ne disent rien des capacités de votre enfant.',
    whyTraceChild:
      'Je démarre avec des phrases courtes et des aides simples. C’est toi qui choisis ce qui t’aide à lire et à réfléchir.',
    genomeSnapshot: genome,
  };
  const telemetrySample = buildCleanTelemetrySampleForState({
    postClimbingActive: false,
    hadGradedTestToday: false,
  });
  const derived = deriveSeedContextState({
    energyCheckin: 'CRUISE_MEDIUM',
    schedule: { classHoursCount: 5, roomChangesCount: 4, hadGradedTestToday: false },
    postClimbingMinutesAgo: null,
    examProximityDays: null,
    pointingDevice: 'TRACKPAD_INTERNAL',
    telemetrySample,
    scholasticDifficulty: 0.65,
    unlockedDojoLevels: [1],
    vector6D: DEFAULT_NEUTRAL_6D_VECTOR,
    overshootRatePct: NEUTRAL_CALIBRATION.fittsOvershootRatePct,
    functionalReadingSpeedWpm: NEUTRAL_CALIBRATION.functionalReadingSpeedWpm,
    elapsedSessionMinutes: 0,
    ikiSlowdownPct: 12,
    backspaceRatioPct: 14,
  });

  return {
    learnerName: params.learnerName?.trim().slice(0, 24) ?? '',
    gradeLevel: params.gradeLevel?.trim().slice(0, 12) ?? '',
    passions: [],
    passionDosageMode: 'IMMERSIF_20_80',

    pointingDevice: 'TRACKPAD_INTERNAL',
    pointingDeviceManuallySet: false,
    clickClickMagneticMode: genome.double_task_arbitration.trackpad_click_click_mode,
    minTargetSizePx: genome.double_task_arbitration.target_min_size_trackpad_px,
    autoDigitsWithoutShift: genome.double_task_arbitration.auto_digits_without_shift_in_math,
    lastAutoConvertedDigitsCount: 0,
    dualTaskArbitration: derived.dualTaskArbitration,
    pointerSamplesBuffer: [],
    statementWiperXBuffer: [],

    energyCheckin: 'CRUISE_MEDIUM',
    postClimbingActive: false,
    hadGradedTestToday: false,
    situationalContextCt: derived.situationalContextCt,
    latestTelemetrySample: derived.latestTelemetrySample,
    clinicalVerdict: derived.clinicalVerdict,
    isSessionQuarantinedOutlier: false,
    eveningContextKey: null,

    // Le « glitch loyal » reste un réglage pédagogique par défaut (désactivable dans le Laboratoire).
    intentionalGlitchActive: true,
    pendingMissionBluffs: {},
    visibleMissionBluff: null,
    lastAiTurnTimestampMs: 0,
    hoveredTerm: undefined,
    lastRemoteTrigger: null,
    remoteTriggerHistory: [],

    activeGenome: genome,
    genomeHistory: [seedRecord],
    lastQuarantineNotice: null,

    ferryHoldMissions: [],
    importedLessons: [],
    agentReceipts: {},
    remoteHomeworkCursor: 0,
    remoteHomeworkCursorKey: DEFAULT_SYNC_CHILD_KEY,
    remoteHomeworkInboxId: '',
    remoteHomeworkReceipts: [],
    lastRemoteHomeworkArrival: null,
    activeMissionId: '',
    activeStepIndex: 0,
    completedStepsMap: {},
    flashRetries: {},
    answerReviews: {},
    correctionAttempts: {},
    homeworkDecisions: {},
    childDraftTracesMap: {},
    decompositionPlans: {},
    flashValidationPassedMap: {},
    flashEvidenceMap: {},
    learningEvidenceVersion: 1,
    activeCollegeOutputMode: 'NONE',
    visualSpanCursorIndex: 0,
    // Faux d'office : « tes idées de départ ne sont montrées que si tu choisis » (Mon espace › Ce que voient tes parents). L'enfant
    // les joint à sa bandelette en le décidant ; un choix déjà fait est gardé tel quel par le stockage, cette valeur n'est que le départ.
    includeChildDraftInPap: false,

    unlockedDojoLevels: [1],
    completedDojoSkills: {},
    dojoTransferDecision: derived.dojoTransferDecision,
    cartableFiles: [],

    welcomeTrials: {},
    onboardingCompleted: false,
    isOnboardingModalOpen: false,
    onboardingNeutralIkiMs: NEUTRAL_CALIBRATION.neutralIkiMs,
    onboardingFittsOvershootRatePct: NEUTRAL_CALIBRATION.fittsOvershootRatePct,
    onboardingF1CrashTestPassed: false,
    universal6DVector: DEFAULT_NEUTRAL_6D_VECTOR,
    multiProfileToolkit: derived.multiProfileToolkit,
    sduiLayoutDirective: derived.sduiLayoutDirective,
    // Palier 1 et aide maximale (cran E4) : le désétayage part du soutien le plus fort (semaines 1 à 3).
    baselineAutonomyTier: 1,
    activeAutonomyTier: 1,
    stormyEveningSafetyNetActive: false,
    activeIntraStepCran: 'E4',
    cranSemantics: CURRENT_CRAN_SEMANTICS,
    consecutiveAuthenticWinsAtCran: 0,
    lastAntiSpoonfeedingDecision: null,
    directModeTonightActive: false,
    directModeTonightEveningKey: null,
    consecutivePassionFastSkips: 0,
    elapsedSessionMinutes: 0,
    eveningFatigueDecision: derived.eveningFatigueDecision,

    criticalSensorsInput: NEUTRAL_CRITICAL_SENSORS_INPUT,
    criticalSensorsReport: evaluateCriticalSensors5D(NEUTRAL_CRITICAL_SENSORS_INPUT),
    epistemicConfidenceIndexPct: NEUTRAL_EPISTEMIC_CONFIDENCE_PCT,
    divergentNuggetsArchive: [],
    compiledJitWidgets: [],
    activeJitWidgetId: '',
    studioPostcards: [],
    highSyntacticBaselinePct: 0,

    // Les notions de 6e servent de repères (sans mesure) ; aucun souvenir de victoire.
    knowledgeGraphNodes: NEUTRAL_6E_CONCEPT_NODES,
    knowledgeGraphEdges: [],
    recentExams: [],
    gradedExamCopies: [],
    horizonExams: [],
    practiceLog: [],
    echo20sCatalog: [],
    echo20sResultsMap: {},
    isAutonomyFrozenByParent: false,
    lastNightlyDreamReport: null,
    toolingGapRfcs: [],
  };
}
