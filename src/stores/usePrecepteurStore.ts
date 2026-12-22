'use client';

import { readWelcomeTrials, reviewDue, type WelcomeTrials, type TrialSkill, type TrialLevel, type TrialOutcome } from '@/engines/learning/welcome-trials';
import { importedLessonSchema, type ImportedLesson, type AgentDelivery } from '@/shared/agent/schema';
import { requiresMissionFlash } from './soute';
import { applyAgentDelivery, isAgentMissionRetracted, isUsableAgentReceipt, receiptKey, reconcileWithdrawnLessons, type AgentReceipt } from './agentContent';
import { unwrittenValue } from './storageHealth';
import { readStartedLessonIds } from './lessonProgressRecords';

/**
 * [JALON 1 — TOMES 1 à 7] Store Central Temps Réel (Zustand)
 * [MULTI-ENFANTS] Un état par profil : l'état initial est la graine neutre (`seeds/neutral.ts`) ;
 * la graine de démonstration de l’enfant (`seeds/learnerDemo.ts`) n'est chargée que pour le profil démo.
 * Pilote à < 16 ms :
 * - L'état matériel Windows de l'enfant (Trackpad Clic-Clic vs Souris Externe, Auto-Chiffres AZERTY sans Maj, Clavier-Radar F/J).
 * - L'arbitre de la double tâche (`arbitrateDualTaskLoad`).
 * - Le Vecteur de Contexte Situationnel C(t) (Météo 1-clic 🧗‍♀️/⛴️/⛺, SEDS, retour escalade, TCLI) & Z-score contextuel.
 * - La Télécommande Co-Chercheuse (F1 à F6, dont F6 = 🚨 Tu dis n'importe quoi !) avec mesure réelle de latence Δt.
 * - Le Génome Pédagogique Auto-Évolutif versionné (avec Rêve Consolidateur 02h00, Rollback 1-clic sans collision, et Quarantaine "Journée Hors-Piste").
 */

import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import {
  classifyPointingDevice,
  classifyPointerMoveSamples,
  detectPointerWiperOverload,
  type PointerMoveKinematicsSample,
  type PointingDeviceType,
  type WheelSignalSample,
} from '@/engines/hardware-ergonomics/pointer-detector';
import {
  processRemoteKeyTrigger,
  type RemoteKeyId,
  type RemoteTriggerResult,
} from '@/engines/hardware-ergonomics/remote-f1-f6';
import {
  arbitrateDualTaskLoad,
  type DualTaskArbitrationResult,
} from '@/engines/hardware-ergonomics/dual-task-arbiter';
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
import {
  createNightlyConsolidatedGenomeVersion,
  type GenomeMutationRecord,
  type PedagogicalGenome,
} from '@/ai/genome-loader';
import {
  SlicedHomeworkMissionSchema,
  type SlicedHomeworkMission,
  type SubjectBridgeColor,
} from '@/ai/schemas/monoconsigne.schema';
import {
  getPreset6eHomeworkMissions,
  sliceRawHomeworkIntoMonoconsigneMission,
} from '@/engines/scaffolding-6e/monoconsigne-slicer';
import {
  buildAutoTaggedSchoolFilename,
  DOJO_5_LEVELS_CURRICULUM,
  evaluateDojoTransferForHomeworkStep,
  type DojoHomeworkTransferDecision,
  type DojoLevelNumber,
} from '@/engines/hardware-ergonomics/dojo-engine';
import {
  computePolymorphicWorkspaceDirective,
} from '@/engines/data-intelligence/polymorphic-sdui';
import type { WorkspaceLayoutDirective } from '@/ai/schemas/sdui.schema';
import {
  deriveMultiProfileToolkitAdaptations,
  isComfortNeedEnabled,
  migrateLegacyComfortToolkit,
  updateUniversal6DVectorBayesian,
  type AnchorChannelPreference,
  type MultiProfileToolkitAdaptations,
  type NeuroUniversalArchetype,
  type Universal6DVector,
} from '@/engines/telemetry-n1/universal-vector-6d';
import {
  DECLARED_FATIGUE_STAND_INS,
  declaredFatigueStandIns,
  evaluateEveningFatigueRegulation,
  type DeclaredEveningFacts,
  type EveningFatigueRegulationDecision,
} from '@/engines/telemetry-n1/fatigue-regulator';
import {
  evaluateAntiSpoonfeedingQuadrant,
  selectActiveAutonomyTier,
  type AntiSpoonfeedingDecision,
  type AutonomyTier1To4,
  type IntraStepScaffoldingCran,
} from '@/engines/scaffolding-6e/fading-4-stages';

type AutonomyTierNumber = AutonomyTier1To4;
import {
  evaluateCriticalSensors5D,
  type CriticalSensors5DInput,
  type CriticalSensors5DReport,
} from '@/engines/critical-ai/critical-sensors-5d';
import type { DivergentNuggetEntry } from '@/engines/critical-ai/double-sieve-eval';
import {
  PRESET_JIT_WIDGETS_CATALOG,
  synthesizeChildCoDesignedJitWidget,
  type CompiledJitWidgetInstance,
} from '@/engines/data-intelligence/jit-widget-compiler';
import type { StudioCreationPostcard } from '@/engines/daily-life/studio-director';
import {
  analyzeGradedExamCopy,
  type GradedExamCopySample,
} from '@/engines/daily-life/exam-debriefer';
import {
  buildHorizonMicroStopoversForExam,
  recentExamsForDay, type RecentExam,
  refreshHorizonExamForDay,
  refreshHorizonExamsForDay,
  toggleHorizonStopoverCompletion,
  withHorizonExamDates,
  type HorizonAnnouncementSource,
  type UpcomingExamHorizonItem,
} from '@/engines/daily-life/horizon-radar';
import { sameExamTopic, type Discipline } from '@/engines/daily-life/exam-subject';
import { alignExamDates, planAfterExam } from '@/engines/daily-life/after-exam';
import { observe, revisitLessons } from '@/engines/daily-life/practice-history';
import { echoIdentity } from '@/engines/daily-life/questionIdentity';
import { isArithmetic } from '@/shared/agent/calculation-variants';
import { consecutiveMisses, hintWasShown, nextSeriesDate, shownCard, shownStage } from '@/engines/daily-life/recall-series';
import { eveningDayKey, localIsoDay, daysBetweenIsoDays } from '@/engines/daily-life/day-clock';
import {
  consultEcho,
  describeLessonEchoOutcome,
  ECHO_STAGE_DAYS,
  evaluateEcho20sResponse,
  mergeNewEchoes,
  planNextEcho,
  promoteDueEchoes,
  type Echo20sFlashChallenge,
  type Echo20sResolutionResult,
} from '@/engines/daily-life/echo-scheduler';
import type {
  KnowledgeGraphEdge,
  KnowledgeGraphNode,
} from '@/engines/data-intelligence/knowledge-graph';
import {
  runNightlyConsolidationDaemon,
  type NightlyDreamRunReport,
} from '@/engines/data-intelligence/nightly-dream-daemon';
import {
  buildRfcProposalFromToolingGapCluster,
  readableToolTitle,
  type ToolingClusterObservation,
} from '@/engines/data-intelligence/tooling-gap-rfc';
import {
  readToolingRfcTestsStatus,
  ToolingGapRfcProposalSchema,
  type ToolingGapRfcProposal,
} from '@/ai/schemas/why-trace.schema';
import { activeChildStorageKey, childJSONStorage, childStoreHandles, registerChildStore } from './childStorage';
import { sanitizeDecompositionPlan, sanitizeDecompositionPlans, type DecompositionPlan, type SavedDecomposition } from '@/engines/learning/active-decomposition';
import { cleanChildName } from './childName';
import { levelsUpTo, openedDojoLevels } from './dojoLevels';
import { EXAM_COPY_SEMANTIC_VECTOR, examCopyCanonicalKey, examCopyNodeId } from './examCopyNode';
import { createForeignHold } from './foreignRecords';
import { isRecord, keepSameShape } from './persistedShape';
import { parseHomeworkReceipt, type HomeworkReceipt } from '@/shared/homeworkSync';
import { CURRENT_CRAN_SEMANTICS, readCranSemantics, type CranSemantics } from './cranSemantics';
import { currentFlashScope, migrateLearningEvidence, type FlashEvidence } from './learningEvidence';
import { compactLog, evidence, guidedCount, type Observation } from '@/engines/daily-life/skills';
import { PERSISTED_PROGRESS_KEYS } from './persistedKeys';
import { useProfileStore } from './useProfileStore';
import { LISTS_WITH_ID, sanitizePersistedProgress } from './progressSanity';
import { buildCleanTelemetrySampleForState, measuredTelemetrySample } from './seeds/derive';
import { createNeutralProgressState } from './seeds/neutral';
import { normalizeMissions, type AnswerReviews, type HomeworkDecision } from './missionContinuity';
import { readMissionStepDraftEvidence } from '@/ui/mission/stepDraft';
import { doneStepCount, isMissionStarted, withoutMissionProgress } from './soute';
import { browserLocalStorage, CHILD_STORAGE_KEYS } from './storageKeys';
import { DEFAULT_SYNC_CHILD_KEY } from './syncRecipients';
import { selectActiveProfile, useFamilyStore } from './useFamilyStore';
import { journalTtfkMeasures, sameTtfkMeasures, type JournalTtfkMeasures } from './journalTtfk';
import {
  isEveningQuarantined,
  isEveningQuarantinedByParent,
  markTodayQuarantined,
  useJournalStore,
  type QuarantineAuthor,
} from './useJournalStore';

interface PendingMissionBluff {
  stepNumber: number;
  bluffId: string;
  caught: boolean;
}

/** Le bail d’affichage n’est jamais sauvegardé. */
interface VisibleMissionBluff {
  missionId: string;
  stepNumber: number;
  shownAt: number;
}

export interface ActivePassion {
  id: string;
  label: string;
  nuance: string;
  icon: string;
}

export type CollegeOutputMode =
  | 'NONE'
  | 'MODE_1_SEYES_MINIMAL_COPY'
  | 'MODE_2_PAP_16CM_STRIP';

export interface CartableFileEntry {
  id: string;
  displayLabel: string;
  normalizedPdfFilename: string;
  targetBridgeFolder: string;
  subjectBridgeColor: SubjectBridgeColor;
  createdAt: string;
}

/**
 * Un devoir retiré de la soute, avec de quoi le remettre exactement où il était (« Annuler »). Un devoir pas encore commencé n'a pas
 * d'avancement à garder. Un devoir commencé que le PARENT retire (`discardProgress`) perd le sien : on le remet, mais à zéro.
 */
export interface RemovedHomework {
  mission: SlicedHomeworkMission;
  decompositionPlan?: SavedDecomposition;
  /** Place qu'il occupait dans la soute (0 = tout en haut). */
  index: number;
  /** Nombre d'étapes déjà faites, perdues avec le devoir ; absent (ou 0) pour un devoir pas encore commencé. */
  lostSteps?: number;
}

interface PrecepteurState {
  // 1. Profil Enfant & Passions Dynamiques (Règle 20/80)
  learnerName: string;
  gradeLevel: string;
  passions: ActivePassion[];
  passionDosageMode: 'IMMERSIF_20_80' | 'TOUCHES_DISCRETES' | 'SOBRE_NEUTRE';

  // 2. État Matériel Windows (< 16 ms) & Arbitrage Double Tâche
  pointingDevice: PointingDeviceType;
  /** [REFONTE UX] Choix manuel (enfant ou parent) prioritaire sur la détection automatique. */
  pointingDeviceManuallySet: boolean;
  clickClickMagneticMode: boolean;
  minTargetSizePx: number;
  autoDigitsWithoutShift: boolean;
  lastAutoConvertedDigitsCount: number;
  dualTaskArbitration: DualTaskArbitrationResult;
  pointerSamplesBuffer: PointerMoveKinematicsSample[];
  statementWiperXBuffer: number[];

  // 3. Vecteur de Contexte C(t) & Désambiguïsation Causale (Tome 7)
  energyCheckin: EnergyCheckinState;
  postClimbingActive: boolean;
  hadGradedTestToday: boolean;
  situationalContextCt: SituationalContextVectorCt;
  latestTelemetrySample: TelemetryObservationSample;
  clinicalVerdict: ContextualSenseMakingVerdict;
  isSessionQuarantinedOutlier: boolean;
  /**
   * Soirée (`AAAA-MM-JJ`, bascule à 4 h) à laquelle appartiennent l'énergie, « après le sport », « contrôle aujourd'hui »,
   * « ce soir ne compte pas » et la soirée orageuse posés à la main ; `null` quand tout est au repos. Ces états ne sont pas
   * enregistrés : une application laissée ouverte d'un soir à l'autre (PWA jamais fermée) les gardait le lendemain.
   * `syncWithCalendar` les remet au repos quand la soirée est finie.
   */
  eveningContextKey: string | null;

  // 4. Télécommande Co-Chercheuse F1-F6 & Glitch Pédagogique Loyal (D1)
  intentionalGlitchActive: boolean;
  pendingMissionBluffs: Record<string, PendingMissionBluff>;
  visibleMissionBluff: VisibleMissionBluff | null;
  lastAiTurnTimestampMs: number;
  hoveredTerm: string | undefined;
  lastRemoteTrigger: RemoteTriggerResult | null;
  remoteTriggerHistory: RemoteTriggerResult[];

  // 5. Génome Pédagogique Auto-Évolutif (Glass-Box & Rollback 1-clic)
  activeGenome: PedagogicalGenome;
  genomeHistory: GenomeMutationRecord[];
  lastQuarantineNotice: string | null;

  // 6. [JALON 2] Pipeline du Soir : Soute du Ferry (D13), Découpeur Monoconsigne & Sortie Collège
  ferryHoldMissions: SlicedHomeworkMission[];
  /** Numéro du dernier devoir reçu du serveur (synchronisation parent → enfant, Tome 6 §1). */
  importedLessons: ImportedLesson[];
  agentReceipts: Record<string, AgentReceipt>;
  receiveAgentDelivery: (entry: AgentDelivery, lessonStarted?: boolean, missionStarted?: boolean) => AgentReceipt;
  remoteHomeworkCursor: number;
  /**
   * Clé d'enfant (serveur) à laquelle se rapporte ce numéro. Si le profil change de destinataire,
   * le rattrapage repart de zéro pour la nouvelle clé (voir `remoteHomeworkCursorFor`).
   */
  remoteHomeworkCursorKey: string;
  /** Identité de la boîte qui a attribué le curseur, vide pour un ancien profil. */
  remoteHomeworkInboxId: string;
  /** Devoirs effectivement traités avec ce destinataire, y compris les doublons. */
  remoteHomeworkReceipts: HomeworkReceipt[];
  /** Devoirs arrivés d'un autre appareil pendant cette visite, pour l'annoncer une fois dans la soute. */
  lastRemoteHomeworkArrival: { missionIds: string[]; atIso: string } | null;
  activeMissionId: string;
  activeStepIndex: number;
  completedStepsMap: Record<string, Record<number, string>>;
  flashRetries: Record<string, import('./missionContinuity').FlashRetry>;
  answerReviews: AnswerReviews;
  correctionAttempts: import('./missionContinuity').CorrectionAttempts;
  homeworkDecisions: Record<string, HomeworkDecision>;
  childDraftTracesMap: Record<string, Record<number, string>>;
  decompositionPlans: Record<string, SavedDecomposition>;
  flashValidationPassedMap: Record<string, boolean>;
  flashEvidenceMap: Record<string, FlashEvidence>;
  learningEvidenceVersion: 1;
  activeCollegeOutputMode: CollegeOutputMode;
  visualSpanCursorIndex: number;
  includeChildDraftInPap: boolean;

  // 7. [JALON 3] Permis PC / Dojo Ergothérapie (5 Niveaux), Matrice de Transfert & Cartable Ponts-Couleurs
  unlockedDojoLevels: DojoLevelNumber[];
  completedDojoSkills: Record<string, boolean>;
  dojoTransferDecision: DojoHomeworkTransferDecision;
  cartableFiles: CartableFileEntry[];

  // 8. [JALON 4] Onboarding 2m30, Deep Metadata, Vecteur 6D, Poste Polymorphe SDUI, Désétayage 4 Paliers & Passions 20/80
  onboardingCompleted: boolean;
  welcomeTrials: WelcomeTrials;
  isOnboardingModalOpen: boolean;
  onboardingNeutralIkiMs: number;
  onboardingFittsOvershootRatePct: number;
  onboardingF1CrashTestPassed: boolean;
  universal6DVector: Universal6DVector;
  multiProfileToolkit: MultiProfileToolkitAdaptations;
  sduiLayoutDirective: WorkspaceLayoutDirective;
  baselineAutonomyTier: AutonomyTier1To4;
  activeAutonomyTier: AutonomyTier1To4;
  stormyEveningSafetyNetActive: boolean;
  activeIntraStepCran: IntraStepScaffoldingCran;
  cranSemantics: CranSemantics;
  consecutiveAuthenticWinsAtCran: number;
  lastAntiSpoonfeedingDecision: AntiSpoonfeedingDecision | null;
  /**
   * « Mode direct ce soir » : passions mises de côté pour une soirée seulement. Il ne modifie pas
   * `passionDosageMode` (le réglage durable) et s'éteint seul le lendemain (`syncWithCalendar`).
   */
  directModeTonightActive: boolean;
  /** Soirée (`AAAA-MM-JJ`, bascule à 4 h) où le mode direct a été activé ; `null` s'il est éteint. */
  directModeTonightEveningKey: string | null;
  consecutivePassionFastSkips: number;
  elapsedSessionMinutes: number;
  eveningFatigueDecision: EveningFatigueRegulationDecision;

  // 9. [JALON 5] Esprit Critique (Zéro Sycophancy, Glitches F6, 5 Capteurs), Micro-Outils JIT & Studio de Direction d'Idées
  criticalSensorsInput: CriticalSensors5DInput;
  criticalSensorsReport: CriticalSensors5DReport;
  epistemicConfidenceIndexPct: number;
  divergentNuggetsArchive: DivergentNuggetEntry[];
  compiledJitWidgets: CompiledJitWidgetInstance[];
  activeJitWidgetId: string;
  studioPostcards: StudioCreationPostcard[];
  highSyntacticBaselinePct: number;

  // 10. [JALON 6] Graphe Cognitif & Épisodique, Rêve Consolidateur 02h00, Sas Copie Corrigée, Radar J+7, Écho 20s & Portail Parent Glass-Box
  knowledgeGraphNodes: KnowledgeGraphNode[];
  knowledgeGraphEdges: KnowledgeGraphEdge[];
  gradedExamCopies: GradedExamCopySample[];
  recentExams: RecentExam[];
  horizonExams: UpcomingExamHorizonItem[];
  practiceLog: Observation[];
  echo20sCatalog: Echo20sFlashChallenge[];
  echo20sResultsMap: Record<string, Echo20sResolutionResult>;
  isAutonomyFrozenByParent: boolean;
  /** `null` tant qu'aucun rêve nocturne n'a tourné pour cet enfant. */
  lastNightlyDreamReport: NightlyDreamRunReport | null;
  toolingGapRfcs: ToolingGapRfcProposal[];

  // Actions
  setEnergyCheckin: (energy: EnergyCheckinState) => void;
  /**
   * Recalcule, d'après la progression relue, les réglages que l'écran de l'enfant en tire et que `persist` n'enregistre pas
   * (contexte, verdict, arbitrage de la saisie, transfert du Dojo, disposition de l'écran, taille minimale des cibles, rythme du
   * soir). Appelé à chaque relecture ; en mémoire seulement, rien n'est réécrit.
   */
  refreshDerivedFromProgress: (now?: Date) => void;
  /** [REFONTE UX] Synchronisé avec le profil d'affichage (prénom saisi par le parent / l'enfant). */
  setLearnerName: (name: string) => void;
  setGradeLevel: (gradeLevel: string) => void;
  updateLearnerProfile: (changes: { learnerName?: string; gradeLevel?: string }) => string | undefined;
  togglePostClimbing: () => void;
  toggleHadGradedTestToday: () => void;
  simulateClinicalContextScenario: (
    scenario: 'CAS_A_ESCALADE' | 'CAS_B_DETTE_6E' | 'CAS_C_FICHE_DENSE' | 'CAS_D_CRUX_MATHS'
  ) => void;
  /**
   * Remet à zéro le contexte de la soirée : « après le sport », « contrôle aujourd'hui », les mesures et la télécommande. Elle ne
   * touche ni à la soirée houleuse (réglage du parent), ni à l'énergie déclarée, sauf si l'appelant en dit une (`energy`) : le bouton
   * de l'enfant (« je suis en forme ») déclare « à fond », celui de l'Espace Parents qui referme une soirée simulée, l'énergie au repos.
   */
  rectifyContextAsFresh: (options?: { energy?: EnergyCheckinState }) => void;
  /**
   * « Soirée mise de côté » / « Ne pas compter ce soir ». `by` : qui la décide (le parent par défaut). L'enfant ne reprend pas en compte
   * une soirée que le parent a mise de côté (sans effet) ; le parent reprend toutes les soirées.
   */
  toggleSessionQuarantineOutlier: (by?: QuarantineAuthor) => void;
  /**
   * Met l'interrupteur de la soirée en accord avec le journal, qui est ce qui est enregistré : une page rechargée garde la soirée mise
   * de côté (avant, l'interrupteur repartait éteint alors que le journal l'écartait toujours), une soirée reprise en compte
   * ailleurs (« Compter de nouveau », une autre fenêtre) éteint l'interrupteur.
   */
  syncSessionQuarantine: () => void;
  detectHardwareFromWheel: (sample: WheelSignalSample) => void;
  recordPointerMoveSample: (sample: PointerMoveKinematicsSample) => void;
  recordStatementPointerX: (x: number) => void;
  setPointingDeviceManual: (device: PointingDeviceType) => void;
  enablePointingDeviceAutoDetection: () => void;
  incrementAutoConvertedDigits: () => void;
  setHoveredTerm: (term?: string) => void;
  resetAiTurnTimer: () => void;
  showMissionBluff: (missionId: string, stepNumber: number, bluffId: string) => (() => void) | undefined;
  triggerRemoteKey: (key: RemoteKeyId, latencyMs?: number, hoveredWord?: string) => void;
  clearRemoteDirective: () => void;
  toggleIntentionalGlitch: () => void;
  addPassion: (label: string, nuance: string, icon?: string) => void;
  removePassion: (passionId: string) => void;
  setPassionDosageMode: (mode: 'IMMERSIF_20_80' | 'TOUCHES_DISCRETES' | 'SOBRE_NEUTRE') => void;
  runNightlyConsolidationDream: () => void;
  rollbackGenomeToVersion: (versionNumber: number) => void;

  // Actions Jalon 2
  selectMissionFromHold: (missionId: string) => void;
  preOnboardNewHomeworkMission: (params: {
    rawStatementText: string;
    subjectBridgeColor: SubjectBridgeColor;
    exerciseReference?: string;
    title?: string;
    sourceOrigin?: 'PARENT_PRE_ONBOARDING_D13' | 'WINDOWS_CLIPBOARD_CAPTURE' | 'PRONOTE_PASTE';
  }) => SlicedHomeworkMission;
  /**
   * Range dans la soute les devoirs reçus du serveur (déjà découpés là-bas) pour la clé d'enfant
   * `childKey` (`default` par défaut) et avance le curseur de cette clé.
   * Un devoir déjà présent (même identifiant, ou même énoncé dans la même matière) est ignoré :
   * la progression de l'enfant n'est jamais écrasée. Renvoie les identifiants réellement ajoutés.
   */
  importRemoteHomework: (entries: Array<{ seq: number; mission: SlicedHomeworkMission }>, childKey?: string) => string[];
  dismissRemoteHomeworkArrival: () => void;
  /**
   * Retire de la soute un devoir PAS ENCORE COMMENCÉ (saisi par erreur, doublon, mauvaise matière) et renvoie de quoi
   * le remettre (`restoreHomeworkMission`). Un devoir commencé n'est retiré que si l'appelant, le parent, accepte d'en perdre
   * l'avancement (`discardProgress`) : étapes faites, traces et Défi Flash partent avec lui (sans quoi `pickNextMission` préfère
   * un devoir commencé et il ne partirait jamais). Un devoir bouclé n'est jamais retiré : `null`, rien ne change.
   */
  removeHomeworkMission: (missionId: string, options?: { discardProgress?: boolean }) => RemovedHomework | null;
  /** Remet à sa place un devoir retiré. Sans effet s'il est déjà revenu (même identifiant ou même énoncé). */
  restoreHomeworkMission: (removed: RemovedHomework) => void;
  completeCurrentMonoconsigneStep: (finalNotebookLine: string, childDraftTrace: string, adultReview?: boolean | "paper") => void;
  /** Renvoie vrai uniquement lorsque le plan a été relu après écriture sur l'appareil. */
  saveDecompositionPlan: (missionId: string, plan: DecompositionPlan) => boolean;
  goToMonoconsigneStep: (stepIndex: number) => void;
  resetMissionProgress: (missionId?: string) => void;
  passFlashValidation15s: () => void;
  openCollegeOutputMode: (mode: CollegeOutputMode) => void;
  advanceVisualSpanCursor: (totalChunksCount: number) => void;
  retreatVisualSpanCursor: () => void;
  resetVisualSpanCursor: () => void;
  setVisualSpanCursorIndex: (cursorIndex: number) => void;
  toggleIncludeChildDraftInPap: () => void;

  // Actions Jalon 3
  completeDojoSubSkill: (skillId: string, level: DojoLevelNumber) => void;
  unlockDojoLevel: (level: DojoLevelNumber) => void;
  fileDocumentInBridgeCartable: (params: {
    subjectBridgeColor: SubjectBridgeColor;
    exerciseNumber: string;
    childKeyword: string;
  }) => CartableFileEntry;

  // Actions Jalon 4
  openOnboardingModal: () => void;
  closeOnboardingModal: () => void;
  recordWelcomeTrial: (skill: TrialSkill, level: TrialLevel, outcome: TrialOutcome, useCue: boolean, review: boolean) => void;
  setWelcomeCue: (skill: TrialSkill, enabled: boolean) => void;
  declineWelcomeReview: (skill: TrialSkill) => void;
  completeOnboardingCalibration: (params: {
    learnerName: string;
    neutralIkiMs: number | null;
    fittsOvershootRatePct: number | null;
    f1CrashTestPassed: boolean;
  }) => void;
  setBaselineAutonomyTier: (tier: AutonomyTier1To4) => void;
  setIntraStepCran: (cran: IntraStepScaffoldingCran) => void;
  toggleStormyEveningSafetyNet: () => void;
  recordFlashAndExerciseFluidityForFading: (params: {
    missionId?: string;
    wasExerciseFluid: boolean;
    wasFlash15sPassed: boolean;
  }) => AntiSpoonfeedingDecision;
  toggleDirectModeTonight: () => void;
  /**
   * Remet l'état à la date réelle : jours restants du radar, contrôles passés retirés, escale du
   * jour, et fin du « Mode direct ce soir » le lendemain. Appelé au chargement, au retour sur
   * l'onglet et chaque minute ; sans effet si rien n'a changé.
   */
  syncWithCalendar: (now?: Date) => void;
  recordPassionFastSkipUnder2s: () => void;
  updateSessionElapsedMinutes: (minutes: number) => void;
  applyBayesian6DCalibrationObservation: (params: {
    observedTtfkWithoutStarterMs: number;
    observedPingPongCount: number;
    observedBackspaceRatioPct: number;
    observedIkiSlowdownPct: number;
    winningChannel?: AnchorChannelPreference;
    explicitArchetypes?: NeuroUniversalArchetype[];
  }) => void;
  toggleNeuroArchetype: (archetype: NeuroUniversalArchetype) => void;
  confirmComfortNeed: (archetype: NeuroUniversalArchetype) => void;

  // Actions Jalon 5
  recordCriticalSensorObservation: (
    patch: Partial<CriticalSensors5DInput>
  ) => CriticalSensors5DReport;
  recordGlitchResolution: (didCatchWithF6: boolean) => void;
  archiveDivergentNugget: (nugget: DivergentNuggetEntry) => void;
  coDesignNewJitWidget: (childPromptFr: string) => CompiledJitWidgetInstance;
  selectActiveJitWidget: (widgetId: string) => void;
  saveStudioCreationPostcard: (postcard: StudioCreationPostcard) => void;

  // Actions Jalon 6
  recordNewEpisodicBreakthroughNode: (params: {
    labelFr: string;
    linkedConceptKey: string;
    childBreakthroughQuoteFr: string;
    /**
     * `parent` : le souvenir est noté par le parent (Espace Parents). Il porte son auteur : l'enfant le voit « noté par » son parent, jamais
     * comme ses propres mots, et il ne crée ni tampon ni exploit (ceux-là se gagnent). Un souvenir de l'enfant n'est jamais remplacé par
     * celui du parent, ni l'inverse, même avec la même phrase.
     */
    addedBy?: 'parent';
  }) => void;
  addGradedExamCopy: (copy: GradedExamCopySample) => void;
  /** Retire une copie corrigée et la notion que sa saisie a créée dans le graphe. `false` si elle n'existe plus. */
  removeGradedExamCopy: (copyId: string) => boolean;
  /** Retire un contrôle annoncé (avec ses trois escales, faites ou non) et recalcule le contexte. `false` s'il n'existe plus. */
  removeHorizonExam: (examId: string) => boolean;
  addHorizonExam: (params: Discipline & {
    subject: UpcomingExamHorizonItem['subject'];
    topicTitleFr: string;
    revisionLesson?: UpcomingExamHorizonItem['revisionLesson'];
    /** Date du contrôle (`AAAA-MM-JJ`) ; sinon `daysUntilExam` compté depuis aujourd'hui. */
    examDateIso?: string;
    daysUntilExam?: number;
    /** Qui l'annonce : `CHILD_ENTRY` depuis l'espace enfant, `PARENT_ENTRY` depuis l'espace parents. */
    announcedBySource?: HorizonAnnouncementSource;
  }) => UpcomingExamHorizonItem;
  toggleHorizonStopover: (examId: string, stopoverId: string) => void;
  revealEchoChoices: (shown: Echo20sFlashChallenge) => void;
  requestEchoHint: (echoId: string) => void;
  viewEchoSolution: (shown: Echo20sFlashChallenge) => void;
  submitEcho20sAnswer: (params: {
    echoId: string;
    selectedOptionId: string;
    responseTimeMs: number;
    hadEpistemicHesitation?: boolean;
    producedNumber?: boolean;
    producedEnglish?: 'written'|'spoken';
    pickedChoice?: boolean;
    usedReviewHint?: boolean;
  }) => Echo20sResolutionResult | null;
  /**
   * Programme des questions de révision (tirées des leçons terminées, voir `ui/mission-end/lesson-echoes.ts`) : un écho dont
   * l'identifiant existe déjà, ou qui n'a pas de question utilisable, est ignoré. Renvoie le nombre d'échos ajoutés. Le jour dit,
   * `syncWithCalendar` les passe en `DUE_TONIGHT`, 2 par soirée au plus.
   */
  addEchoes: (echoes: Echo20sFlashChallenge[], extra?: Observation[]) => number;
  toggleAutonomyFreezeByParent: () => void;
  runFullNightlyDreamPipeline: () => NightlyDreamRunReport;
  updateToolingGapRfcStatus: (
    rfcId: string,
    status: ToolingGapRfcProposal['status']
  ) => void;
  submitToolingGapClusterRfc: (
    obs: ToolingClusterObservation
  ) => ToolingGapRfcProposal | null;
}

export type PrecepteurStoreState = PrecepteurState;

type DataKeys<T> = {
  [K in keyof T]-?: T[K] extends (...args: never[]) => unknown ? never : K;
}[keyof T];

/** État sans les actions : forme commune de la graine neutre et de la graine de démonstration. */
export type PrecepteurDataState = Pick<PrecepteurState, DataKeys<PrecepteurState>>;

function effectiveComfortNeeds(toolkit: MultiProfileToolkitAdaptations): NeuroUniversalArchetype[] {
  return toolkit.activeArchetypes.filter((code) => isComfortNeedEnabled(toolkit, code));
}

function resolveEffectiveSduiReadingAndOvershoot(
  state: Pick<
    PrecepteurState,
    'onboardingFittsOvershootRatePct' | 'multiProfileToolkit'
  >,
  overrides?: {
    overshootRatePct?: number;
    activeArchetypes?: NeuroUniversalArchetype[];
  }
): {
  overshootRatePct: number;
  functionalReadingSpeedWpm?: number;
  declaredDecodingSupport?: boolean;
  declaredInputSupport?: boolean;
} {
  const archetypes =
    overrides?.activeArchetypes ?? effectiveComfortNeeds(state.multiProfileToolkit);
  const overshootRatePct =
    overrides?.overshootRatePct ?? state.onboardingFittsOvershootRatePct;
  const readingSupport = archetypes.includes('LECTURE_ACCOMPAGNEE');
  const inputSupport = archetypes.includes('SAISIE_ALLEGEE');
  // Aucun écran ne chronomètre la lecture : 82 mots par minute (aide « lecture accompagnée ») ou 105 n'ont jamais été une mesure. Le
  // profil de démonstration garde ce chiffre d'exemple ; un vrai profil transmet seulement que l'aide est activée, et la phrase le dit.
  if (isDemoProfileActive()) {
    return {
      overshootRatePct: inputSupport ? Math.max(22, overshootRatePct) : overshootRatePct,
      functionalReadingSpeedWpm: readingSupport ? 82 : 105,
    };
  }
  return {
    overshootRatePct,
    ...(readingSupport ? { declaredDecodingSupport: true } : {}),
    ...(inputSupport ? { declaredInputSupport: true } : {}),
  };
}

function resolveEffectiveMinTargetSizePx(params: {
  pointingDevice: PointingDeviceType;
  overshootRatePct: number;
  activeArchetypes: NeuroUniversalArchetype[];
  trackpadGenomeMinPx?: number;
  hardwareDetectedMinPx?: number;
}): number {
  if (params.overshootRatePct > 20 || params.activeArchetypes.includes('SAISIE_ALLEGEE')) {
    return 56;
  }
  if (params.hardwareDetectedMinPx !== undefined) {
    return params.hardwareDetectedMinPx;
  }
  return params.pointingDevice === 'TRACKPAD_INTERNAL'
    ? (params.trackpadGenomeMinPx ?? 52)
    : 42;
}

function applyActiveF4MotorOverrideToVerdict(
  verdict: ContextualSenseMakingVerdict,
  activeRemoteKey?: RemoteKeyId | null
): ContextualSenseMakingVerdict {
  if (activeRemoteKey === 'F4') {
    return {
      ...verdict,
      workspaceMutationDirective: 'MUTATE_TO_VOICE_AND_MAGNETIC_BRICKS',
    };
  }
  return verdict;
}

function resolveEffectiveFingerFatigue(
  ct: SituationalContextVectorCt,
  activeRemoteKey?: RemoteKeyId | null
): number {
  return activeRemoteKey === 'F4'
    ? Math.max(0.85, ct.postPhysicalActivity.expectedMotorFatigue)
    : ct.postPhysicalActivity.expectedMotorFatigue;
}

export function gradedCopyPatch(state:PrecepteurState, copy:GradedExamCopySample) {
  const analysis = analyzeGradedExamCopy(copy);
  const isProtectedFromPenalty =
    state.isSessionQuarantinedOutlier || state.isAutonomyFrozenByParent;
  // Une copie ne mesure que son contrôle, sur papier : elle a sa propre notion, nommée d'après lui, et n'écrit RIEN sur les
  // autres notions de la matière (un contrôle de périmètres ne dit rien de la proportionnalité). Ni l'écran ni le délai de
  // rappel n'y sont posés : le formulaire n'en recueille aucun, ce ne seraient que des valeurs par défaut lues comme des mesures.
  const nodeId = examCopyNodeId(copy.id);
  const previous = state.knowledgeGraphNodes.find((n) => n.nodeId === nodeId);
  const prevVerified =
    typeof previous?.properties.masteryPaperVerifiedPct === 'number' ? previous.properties.masteryPaperVerifiedPct : 0;
  const effectiveVerified = isProtectedFromPenalty
    ? Math.max(prevVerified, analysis.realMasteryOnAttemptedPct)
    : analysis.realMasteryOnAttemptedPct;
  const conceptNode: KnowledgeGraphNode = {
    nodeId,
    nodeType: 'CONCEPT',
    canonicalKey: examCopyCanonicalKey(copy),
    labelFr: `${copy.subject} — ${copy.examTitleFr}`,
    properties: {
      subject: copy.subject,
      ...(analysis.canMeasureAttempts ? { masteryPaperVerifiedPct: effectiveVerified } : {}),
    },
    semanticVector8d: previous?.semanticVector8d ?? EXAM_COPY_SEMANTIC_VECTOR,
  };

  return {
    gradedExamCopies: [
      copy,
      ...state.gradedExamCopies.filter((c) => c.id !== copy.id),
    ],
    knowledgeGraphNodes: previous
      ? state.knowledgeGraphNodes.map((n) => (n.nodeId === nodeId ? conceptNode : n))
      : [...state.knowledgeGraphNodes, conceptNode],
  };
}

/** null crée une préparation distincte. Un déplacement désigne un seul contrôle. */
export function prepareHorizonExam(state:PrecepteurState, params:Parameters<PrecepteurState['addHorizonExam']>[0], todayIso:string, move?:string|null) {
  const created = buildHorizonMicroStopoversForExam({...params,todayIso});
  const previous = state.horizonExams.find(e=>move === undefined ? sameExamTopic(e,created) : e.examId===move);
  const exam = previous
    ? refreshHorizonExamForDay({...previous,examDateIso:created.examDateIso,
        ...(created.revisionLesson && {revisionLesson:created.revisionLesson})},todayIso)
    : created;
  const others = state.horizonExams.filter(e=>e.examId!==exam.examId);
  const horizon=[exam,...others];
  const practiceLog=alignExamDates(state.practiceLog,horizon);
  const catalog=planAfterExam(state.echo20sCatalog,practiceLog,horizon);
  return {exam,replaced:!!previous,patch:{...horizonContextPatch(state,horizon),
    ...(practiceLog!==state.practiceLog && {practiceLog}),
    ...(catalog!==state.echo20sCatalog && {echo20sCatalog:catalog})}};
}

/** Proximité du premier contrôle à préparer. */
function examProximityDaysFor(exams: UpcomingExamHorizonItem[]): number | null {
  const safeDays = (exam: UpcomingExamHorizonItem) =>
    Number.isFinite(exam.daysUntilExam) ? exam.daysUntilExam : 3;
  const unencodedExams = exams.filter((e) => e.encodedReadinessPct < 90);
  if (unencodedExams.length > 0) return Math.min(...unencodedExams.map(safeDays));
  if (exams.length > 0) return Math.min(...exams.map((e) => Math.max(3, safeDays(e))));
  return null;
}

/** Le radar change : C(t), verdict, palier d'autonomie et poste SDUI suivent la proximité du contrôle. */
export function horizonContextPatch(
  state: PrecepteurState,
  nextExams: UpcomingExamHorizonItem[]
): Pick<
  PrecepteurState,
  'horizonExams' | 'situationalContextCt' | 'clinicalVerdict' | 'sduiLayoutDirective' | 'activeAutonomyTier'
> {
  const activeKey = state.lastRemoteTrigger?.key;
  const examProximityDays = examProximityDaysFor(nextExams.filter(e=>e.daysUntilExam>0));
  const nextCt: SituationalContextVectorCt = {
    ...state.situationalContextCt,
    examProximityDays,
  };
  const baseVerdict = disambiguateTelemetryWithContext(state.latestTelemetrySample, nextCt, {
    isQuarantinedOutlier: state.isSessionQuarantinedOutlier,
  });
  const verdict = applyActiveF4MotorOverrideToVerdict(baseVerdict, activeKey);
  const tierRes = selectActiveAutonomyTier({
    baselineTier: state.baselineAutonomyTier,
    stormyEveningSafetyNetActive: state.stormyEveningSafetyNetActive,
    inferredEnergyScore: nextCt.inferredEnergyScore,
    examProximityDays,
  });
  const nextAutonomyTier: AutonomyTierNumber = state.isAutonomyFrozenByParent
    ? state.activeAutonomyTier
    : state.isSessionQuarantinedOutlier
      ? (Math.min(state.baselineAutonomyTier, tierRes.activeTier) as AutonomyTierNumber)
      : tierRes.activeTier;
  const sduiLayoutDirective = computePolymorphicWorkspaceDirective({
    contextVectorCt: nextCt,
    clinicalVerdict: verdict,
    backspaceMotorNeighborCount: state.latestTelemetrySample.backspaceMotorNeighborCount,
    pointerWiperSweeps: state.latestTelemetrySample.pointerWiperSweeps,
    ...resolveEffectiveSduiReadingAndOvershoot(state),
    activeRemoteKeyOverride: activeKey,
    stormyEveningSafetyNetActive: state.stormyEveningSafetyNetActive,
    activeAutonomyTier: nextAutonomyTier,
  });
  return {
    horizonExams: nextExams,
    situationalContextCt: nextCt,
    clinicalVerdict: verdict,
    sduiLayoutDirective,
    activeAutonomyTier: nextAutonomyTier,
  };
}

/**
 * Le profil actif est-il la démonstration ? Elle porte ses propres valeurs d'exemple (temps de démarrage, effacements, voix) ;
 * un vrai profil n'en a aucune au départ, et le verdict de contexte ne reçoit que ce qui a été mesuré (voir `seeds/derive.ts`).
 */
function isDemoProfileActive(): boolean {
  return Boolean(selectActiveProfile(useFamilyStore.getState())?.demo);
}

/** La soirée de l'enfant actif, pour retenir qu'il a exercé son droit de rectification (« Non, je suis en forme »). */
function eveningRectificationKey(now: Date): string {
  return `${useFamilyStore.getState().activeProfileId ?? ''}:${eveningDayKey(now)}`;
}

/** Soirée où l'enfant a rectifié le contexte : le temps de démarrage de cette soirée ne juge plus rien. En mémoire seulement. */
let rectifiedEvening: string | null = null;

/**
 * Ce que le journal a relevé du temps de démarrage pour le verdict de contexte d'un vrai profil : la médiane des étapes réussies de
 * la soirée (à partir de 3 étapes) et la médiane habituelle de l'enfant sur 4 semaines (à partir de 10 étapes) ; voir `journalTtfk.ts`.
 * Vide pour la démonstration, qui porte ses propres valeurs d'exemple, et pour le reste d'une soirée que l'enfant a rectifiée.
 */
function journalMeasures(now: Date = new Date()): JournalTtfkMeasures {
  if (isDemoProfileActive()) return {};
  if (rectifiedEvening === eveningRectificationKey(now)) return {};
  const { events, quarantinedDays } = useJournalStore.getState();
  return journalTtfkMeasures(events, quarantinedDays, now);
}

/** Le même échantillon, avec le temps de démarrage et la référence que le journal relève maintenant (les autres mesures sont gardées). */
function withJournalTtfk(sample: TelemetryObservationSample, now: Date = new Date()): TelemetryObservationSample {
  // La démonstration garde ses valeurs d'exemple.
  if (isDemoProfileActive()) return sample;
  const { ttfkMs: _ttfk, ttfkStepCount: _steps, ttfkReferenceMs: _reference, ...others } = sample;
  return { ...others, ...measuredTelemetrySample(journalMeasures(now)) };
}

/** Ce que l'échantillon porte du journal, pour savoir si le journal a changé ce qu'il lui apporte. */
function ttfkMeasuresOf(sample: TelemetryObservationSample): JournalTtfkMeasures {
  return { ttfkMs: sample.ttfkMs, ttfkStepCount: sample.ttfkStepCount, ttfkReferenceMs: sample.ttfkReferenceMs };
}

/**
 * Ce que le régulateur de fatigue du soir reçoit pour décider. Aucun écran ne relève la frappe de l'enfant : un vrai profil passe ce
 * qui est DÉCLARÉ (énergie, « après le sport », « contrôle aujourd'hui »), les seuils de décision sont posés par le régulateur lui-même
 * (`declaredFatigueStandIns`, inchangés : le disjoncteur se déclenche dans les mêmes situations) et la phrase du parent dit le motif
 * au lieu de recopier ces seuils comme des mesures. Le profil de démonstration passe ses chiffres d'exemple, écrits tels quels.
 */
function eveningFatigueInputs(
  facts: DeclaredEveningFacts,
  /** Les chiffres d'exemple propres à une situation de démonstration (un scénario du Laboratoire), à la place des chiffres communs. */
  demoValues?: ReturnType<typeof declaredFatigueStandIns>
): { declaredFacts: DeclaredEveningFacts } | ReturnType<typeof declaredFatigueStandIns> {
  return isDemoProfileActive() ? (demoValues ?? declaredFatigueStandIns(facts)) : { declaredFacts: facts };
}

/**
 * La fatigue de saisie transmise à l'écran de l'enfant (poste polymorphe) : après le sport, à la fin de soirée en douceur et quand
 * l'exercice a été laborieux, la saisie est allégée. Pas de mesure du clavier derrière : un vrai profil transmet les motifs (« après
 * le sport », « 28 minutes de travail », « exercice laborieux »), la phrase du parent les écrit ; le profil de démonstration transmet
 * ses chiffres d'exemple. Les mêmes situations allègent la saisie qu'avant.
 */
function writtenFatigueForScreen(params: {
  afterSport: boolean;
  landing: boolean;
  laborious: boolean;
  elapsedMinutes: number;
}): { backspaceRatioPct: number; ikiSlowdownPct: number } | { declaredWrittenFatigueReasons: string[] } | Record<string, never> {
  if (isDemoProfileActive()) {
    const motor =
      params.afterSport || params.landing || params.laborious
        ? DECLARED_FATIGUE_STAND_INS.afterSport
        : DECLARED_FATIGUE_STAND_INS.rested;
    return { backspaceRatioPct: motor.backspaceRatioPct, ikiSlowdownPct: motor.ikiSlowdownPct };
  }
  const reasons: string[] = [];
  if (params.afterSport) reasons.push('après le sport');
  if (params.landing) reasons.push(`fin de soirée en douceur après ${Math.round(params.elapsedMinutes)} minutes de travail`);
  if (params.laborious) reasons.push('exercice difficile');
  return reasons.length > 0 ? { declaredWrittenFatigueReasons: reasons } : {};
}

function normalizedStatement(mission: SlicedHomeworkMission): string {
  return mission.rawStatementText.trim().toLowerCase();
}

/**
 * « Un devoir vient d'arriver » ne compte que des devoirs encore dans la soute : un devoir retiré ou rangé depuis
 * ne gonfle pas le nombre annoncé. `null` quand il n'en reste aucun.
 */
function arrivalWithin(
  arrival: PrecepteurState['lastRemoteHomeworkArrival'],
  hold: SlicedHomeworkMission[]
): PrecepteurState['lastRemoteHomeworkArrival'] {
  if (!arrival) return null;
  const present = new Set(hold.map((m) => m.missionId));
  const missionIds = arrival.missionIds.filter((id) => present.has(id));
  if (missionIds.length === arrival.missionIds.length) return arrival;
  return missionIds.length > 0 ? { ...arrival, missionIds } : null;
}

/**
 * Dernier devoir reçu pour cette clé d'enfant. Une autre clé (le profil a changé de destinataire)
 * repart de zéro : les numéros sont communs à toute la famille, un devoir déjà envoyé à la nouvelle
 * clé ne doit pas être sauté. Les sauvegardes d'avant la liste famille comptent pour `default`.
 */
export function remoteHomeworkCursorFor(
  state: Pick<PrecepteurState, 'remoteHomeworkCursor' | 'remoteHomeworkCursorKey'>,
  childKey: string
): number {
  return state.remoteHomeworkCursorKey === childKey ? state.remoteHomeworkCursor : 0;
}

const REMOTE_HOMEWORK_RECEIPT_LIMIT = 200;

function homeworkReceipts(values: unknown, cursor: number): HomeworkReceipt[] {
  if (!Array.isArray(values)) return [];
  const receipts = new Map<number, HomeworkReceipt>();
  for (const value of values) {
    const receipt = parseHomeworkReceipt(value);
    if (receipt && receipt.seq <= cursor) receipts.set(receipt.seq, receipt);
  }
  return [...receipts.values()].sort((a, b) => a.seq - b.seq).slice(-REMOTE_HOMEWORK_RECEIPT_LIMIT);
}

/**
 * Ajoute en tête de soute les devoirs qui n'y sont pas encore. Un doublon est ignoré pour ne jamais écraser la
 * progression de l'enfant : même identifiant (un rejeu), ou même énoncé dans la même matière qu'un devoir pas
 * encore bouclé (un envoi en double). Un énoncé déjà bouclé qui revient est un nouveau devoir : « Revoir les verbes
 * irréguliers de la leçon », envoyé deux semaines de suite, ne doit pas être avalé en laissant le parent lire
 * « Arrivé » (`finished` dit si un devoir de la soute est bouclé).
 */
function mergeIncomingHomework(
  hold: SlicedHomeworkMission[],
  incoming: SlicedHomeworkMission[],
  finished: (mission: SlicedHomeworkMission) => boolean
): { hold: SlicedHomeworkMission[]; addedIds: string[] } {
  const known = new Set(hold.map((m) => m.missionId));
  const knownStatements = new Set(
    hold.filter((m) => !finished(m)).map((m) => `${m.subjectBridgeColor}|${normalizedStatement(m)}`)
  );
  const added: SlicedHomeworkMission[] = [];
  for (const mission of incoming) {
    const statementKey = `${mission.subjectBridgeColor}|${normalizedStatement(mission)}`;
    if (known.has(mission.missionId) || knownStatements.has(statementKey)) continue;
    known.add(mission.missionId);
    knownStatements.add(statementKey);
    added.push(mission);
  }
  if (added.length === 0) return { hold, addedIds: [] };
  // Le plus récent en premier, comme un pré-embarquement fait sur cet appareil.
  return { hold: [...added.reverse(), ...hold], addedIds: added.map((m) => m.missionId) };
}

/**
 * Missions bouclées gardées dans la soute (les plus récentes). Une mission rangée pèse environ 7 Ko
 * (étapes, plans A et B, traces) : sans plafond, une année de devoirs dépasse 1 Mo, la limite d'une
 * sauvegarde, et le profil ne peut plus être sauvegardé (fichier ni coffre) ; plus tard, le stockage du
 * navigateur lui-même se remplit. Les tampons du carnet, eux, restent (`useStampBook` : jamais retirés).
 * Une mission pas encore bouclée n'est jamais retirée.
 */
export const MAX_FINISHED_MISSIONS_KEPT = 50;

function withoutDecision<T>(map: Record<string, T>, id: string) {
  const copy = { ...map };
  delete copy[id];
  return copy;
}

type HoldBookkeeping = Pick<
  PrecepteurState,
  'ferryHoldMissions' | 'completedStepsMap' | 'childDraftTracesMap' | 'flashValidationPassedMap' | 'flashEvidenceMap'
>;

/** Mission bouclée : toutes ses étapes et le Défi Flash (la même règle que `missionProgress`, `ui/missions.ts`). */
export function isMissionFinished(
  mission: SlicedHomeworkMission,
  completedStepsMap: PrecepteurState['completedStepsMap'],
  flashValidationPassedMap: PrecepteurState['flashValidationPassedMap']
): boolean {
  const done = Object.keys(completedStepsMap[mission.missionId] ?? {}).length;
  return done >= mission.steps.length && (!requiresMissionFlash(mission) || Boolean(flashValidationPassedMap[mission.missionId]));
}

/**
 * Retire de la soute les plus anciennes missions bouclées au-delà de `MAX_FINISHED_MISSIONS_KEPT`, avec
 * leurs étapes validées, traces et Défi Flash. La soute range le plus récent en premier : on retire par la
 * fin. La mission en cours reste toujours. Rend le même état (mêmes références) quand rien ne part.
 */
type HoldExtras = Partial<Pick<PrecepteurState, 'correctionAttempts' | 'answerReviews' | 'homeworkDecisions'>>;
export function trimFinishedHold(state: HoldBookkeeping & HoldExtras & Pick<PrecepteurState, 'activeMissionId'>): HoldBookkeeping & HoldExtras {
  const { ferryHoldMissions, completedStepsMap, childDraftTracesMap, flashValidationPassedMap, flashEvidenceMap } = state;
  const finishedIds = ferryHoldMissions
    .filter((m) => isMissionFinished(m, completedStepsMap, flashValidationPassedMap))
    .map((m) => m.missionId);
  if (finishedIds.length <= MAX_FINISHED_MISSIONS_KEPT) {
    return { ferryHoldMissions, completedStepsMap, childDraftTracesMap, flashValidationPassedMap, flashEvidenceMap };
  }
  const finished = new Set(finishedIds);
  const retired = new Set<string>();
  for (let i = ferryHoldMissions.length - 1; i >= 0 && finished.size - retired.size > MAX_FINISHED_MISSIONS_KEPT; i -= 1) {
    const id = ferryHoldMissions[i].missionId;
    if (finished.has(id) && id !== state.activeMissionId &&
        !Object.values(state.answerReviews?.[id] ?? {}).some(r => !r.checkedLine)) retired.add(id);
  }
  const without = <T,>(map: Record<string, T>): Record<string, T> =>
    Object.fromEntries(Object.entries(map).filter(([id]) => !retired.has(id)));
  return {
    ferryHoldMissions: ferryHoldMissions.filter((m) => !retired.has(m.missionId)),
    completedStepsMap: without(completedStepsMap),
    childDraftTracesMap: without(childDraftTracesMap),
    flashValidationPassedMap: without(flashValidationPassedMap),
    flashEvidenceMap: without(flashEvidenceMap),
    ...(state.correctionAttempts ? { correctionAttempts: without(state.correctionAttempts) } : {}),
    ...(state.answerReviews ? { answerReviews: without(state.answerReviews) } : {}),
    ...(state.homeworkDecisions ? { homeworkDecisions: without(state.homeworkDecisions) } : {}),
  };
}

/**
 * Versions du génome gardées (les plus récentes, plus la version de départ). Chaque version porte une photo complète du génome
 * (environ 3 Ko) : sans plafond, la liste grossit à chaque rêve, dans le stockage de l'appareil et dans la sauvegarde du profil.
 */
export const MAX_GENOME_VERSIONS_KEPT = 30;

/** La liste des versions (la plus récente en premier), réduite aux plus récentes ; la version de départ reste toujours. */
export function trimGenomeHistory(history: GenomeMutationRecord[]): GenomeMutationRecord[] {
  if (history.length <= MAX_GENOME_VERSIONS_KEPT) return history;
  const seed = history.find((record) => record.author === 'INITIAL_SEED');
  const others = history.filter((record) => record !== seed);
  return seed ? [...others.slice(0, MAX_GENOME_VERSIONS_KEPT - 1), seed] : others.slice(0, MAX_GENOME_VERSIONS_KEPT);
}

/**
 * Champs sauvegardés localement : voir `persistedKeys.ts` (liste commune au store et au format de
 * sauvegarde, pour qu'elles ne divergent jamais). Chacun doit rester une clé de l'état.
 */
PERSISTED_PROGRESS_KEYS satisfies ReadonlyArray<keyof PrecepteurState>;

type PersistedProgress = Pick<PrecepteurState, (typeof PERSISTED_PROGRESS_KEYS)[number]>;

/**
 * v2 : radar daté et mode direct quotidien. Les contrôles enregistrés sans date reçoivent une
 * date de contrôle comptée depuis aujourd'hui avec leurs jours restants connus.
 * v4 : provenance des crans et des Flash, choix de confort explicites ; normalisation aussi à la fusion.
 * v3 : les besoins de confort ont des noms descriptifs (l’ancien nom devient
 * `DEMARRAGE_ETAPES_COURTES`, `dyslexiaSupport` devient `readingSupport`…). Une sauvegarde du coffre ou d'un
 * fichier garde la version de son enregistrement : elle passe donc aussi par ici à la restauration.
 */
const PROGRESS_STORAGE_VERSION = 4;

export function migratePersistedProgress(persisted: unknown, version: number): PersistedProgress {
  const progress = migrateLearningEvidence(isRecord(persisted) ? persisted : {}) as Partial<PersistedProgress>;
  if (progress.decompositionPlans !== undefined) progress.decompositionPlans = sanitizeDecompositionPlans(progress.decompositionPlans);
  if (progress.activeIntraStepCran !== undefined || progress.cranSemantics !== undefined) {
    progress.cranSemantics = readCranSemantics(progress.cranSemantics);
  }
  if (version < 2 && Array.isArray(progress.horizonExams)) {
    const todayIso = localIsoDay(new Date());
    // Un élément qui n'est pas un objet (un fichier modifié) est laissé tel quel pour `merge`, qui l'écarte : `withHorizonExamDates` lève
    // une erreur dessus, zustand l'avale, la progression restait celle de départ et la première écriture écrasait celle de l'enfant.
    progress.horizonExams = progress.horizonExams.map((exam) => (isRecord(exam) ? withHorizonExamDates(exam, todayIso) : exam));
  }
  if (progress.welcomeTrials !== undefined) progress.welcomeTrials = readWelcomeTrials(progress.welcomeTrials);
  if (progress.multiProfileToolkit !== undefined) {
    progress.multiProfileToolkit = migrateLegacyComfortToolkit(
      progress.multiProfileToolkit
    ) as PersistedProgress['multiProfileToolkit'];
  }
  return progress as PersistedProgress;
}

// Les « avis du Précepteur » sont lus tels quels par le parent (Laboratoire › Rêve nocturne) : des phrases de tous les jours, sans le
// jargon des moteurs ni le titre technique d'une version.
const AUTONOMY_FROZEN_NOTICE = 'Niveau d’aide bloqué par vous : Précepteur ne change ni l’aide ni les réglages tout seul.';
const QUARANTINE_NOTICE =
  'Soirée mise de côté : elle ne compte pas dans le suivi et ne change aucun réglage.';

/** Le titre d'une version des réglages sans son préfixe de commit (« feat(genome-v2) : … » devient « … »). */
function plainVersionTitle(title: string): string {
  return title.replace(/^[a-z]+\([^)]*\):\s*/iu, '').trim();
}

function rollbackNotice(version: number, commitTitle: string): string {
  const title = plainVersionTitle(commitTitle);
  return `Retour en arrière fait par vous : les réglages sont ceux de la version ${version}${title ? ` (${title})` : ''}.`;
}

/**
 * Ce que cette version ne sait pas lire dans la progression (voir `foreignRecords.ts`) : un devoir, une leçon ou un contrôle écrit par
 * une version plus récente ne passe pas le contrôle strict de la relecture ; il reste sur le disque, hors de ce que les écrans lisent.
 */
const foreign = createForeignHold();
/** Les listes d'objets que la relecture contrôle, avec la clé qui identifie chaque élément. */
const FOREIGN_LISTS: ReadonlyArray<readonly [field: string, idKey: string]> = [
  ['ferryHoldMissions', 'missionId'],
  ['importedLessons', 'lessonId'],
  ['passions', 'id'],
  ...LISTS_WITH_ID,
];

function restoreImportedLesson(raw: unknown): ImportedLesson[] {
  const lesson = importedLessonSchema.safeParse(raw);
  if (lesson.success) return [lesson.data];
  if (!isRecord(raw) || raw.subjectBridgeColor === 'VIOLET_ANGLAIS' ||
      typeof raw.lessonId !== 'string' || !raw.lessonId.startsWith('lecon-agent-')) return [];
  // Older classifications could change the subject without clearing the English clips.
  const [issue] = lesson.error.issues;
  if (lesson.error.issues.length !== 1 || issue.code !== 'custom' ||
      issue.path.length !== 1 || issue.path[0] !== 'pronunciation') return [];
  const { pronunciation: _staleClips, ...withoutClips } = raw;
  const repaired = importedLessonSchema.safeParse(withoutClips);
  return repaired.success ? [repaired.data] : [];
}

const PERSISTED_PROGRESS_SET: ReadonlySet<string> = new Set(PERSISTED_PROGRESS_KEYS);
let inMemoryOnlyDepth = 0;
let lessonReconciliation: 'unchanged' | 'deferred' | 'changed' = 'unchanged';
let profileAwaitingLessonSignets: string | null = null;
let queuedSignetProfile: string | null = null;
let migrationAttempted = false;
const progressStorage = childJSONStorage<PersistedProgress>(
  () => inMemoryOnlyDepth > 0 || lessonReconciliation === 'deferred',
);

export function isAgentReceiptSaved(profileKey: string, deliveryKey: string, receipt: AgentReceipt): boolean {
  if (unwrittenValue(profileKey) !== null) return false;
  try {
    const saved = JSON.parse(browserLocalStorage()?.getItem(profileKey) ?? 'null');
    return saved?.state?.agentReceipts?.[deliveryKey] === receipt;
  } catch { return false; }
}

/** Une copie vide fait relire au sélecteur la progression durable, y compris après une nouvelle tentative sur un enfant inactif. */
export function gradeLevelForProfileCopy(): string {
  const key = activeChildStorageKey(CHILD_STORAGE_KEYS.progression);
  return key && unwrittenValue(key) === null ? usePrecepteurStore.getState().gradeLevel : '';
}

function persistableProgress(state: PrecepteurState): PersistedProgress {
  return Object.fromEntries(
    PERSISTED_PROGRESS_KEYS.map(key => {
      const value = state[key] as unknown;
      if (key === 'agentReceipts') return [key, foreign.withHeldEntries(key, value as Record<string, unknown>)];
      // Les enregistrements d'une version plus récente que cette version ne sait pas lire sont réécrits à la suite des autres.
      return [key, FOREIGN_LISTS.some(([field]) => field === key) ? foreign.withHeld(key, value as unknown[]) : value];
    }),
  ) as PersistedProgress;
}

/**
 * `set` pour un changement qui ne touche aucun champ enregistré (tampons des capteurs du pointeur, rapport recalculé) : il
 * reste en mémoire et n'est pas réécrit dans le stockage. Sans cela, chaque mouvement de la souris (40 par seconde)
 * sérialisait et réécrivait toute la progression de l'enfant (15 à 60 Ko). Si le changement touche un champ enregistré, il
 * est écrit comme d'habitude.
 */
function setInMemory(set: (patch: Partial<PrecepteurState>) => void, patch: Partial<PrecepteurState>): void {
  if (Object.keys(patch).some((key) => PERSISTED_PROGRESS_SET.has(key))) {
    set(patch);
    return;
  }
  inMemoryOnlyDepth += 1;
  try {
    set(patch);
  } finally {
    inMemoryOnlyDepth -= 1;
  }
}

/**
 * Ce qui change quand « Soirée mise de côté » s'allume ou s'éteint (`nextQuarantine`) : le verdict (sans pénalité), le palier d'autonomie
 * (jamais au-dessus du niveau choisi), le poste de l'écran et l'avis. Commun au geste (`toggleSessionQuarantineOutlier`) et à la
 * relecture du journal (`syncSessionQuarantine`) : un interrupteur rétabli après un rechargement a les mêmes effets que l'allumer.
 */
function sessionQuarantinePatch(state: PrecepteurState, nextQuarantine: boolean): Partial<PrecepteurState> {
  const activeKey = state.lastRemoteTrigger?.key;
  const baseVerdict = disambiguateTelemetryWithContext(state.latestTelemetrySample, state.situationalContextCt, {
    isQuarantinedOutlier: nextQuarantine,
  });
  const updatedVerdict = applyActiveF4MotorOverrideToVerdict(baseVerdict, activeKey);
  const tierRes = selectActiveAutonomyTier({
    baselineTier: state.baselineAutonomyTier,
    stormyEveningSafetyNetActive: state.stormyEveningSafetyNetActive,
    inferredEnergyScore: state.situationalContextCt.inferredEnergyScore,
    examProximityDays: state.situationalContextCt.examProximityDays,
  });
  const nextAutonomyTier: AutonomyTierNumber = state.isAutonomyFrozenByParent
    ? state.activeAutonomyTier
    : nextQuarantine
      ? (Math.min(state.baselineAutonomyTier, tierRes.activeTier) as AutonomyTierNumber)
      : tierRes.activeTier;
  const sduiLayoutDirective = computePolymorphicWorkspaceDirective({
    contextVectorCt: state.situationalContextCt,
    clinicalVerdict: updatedVerdict,
    backspaceMotorNeighborCount: state.latestTelemetrySample.backspaceMotorNeighborCount,
    pointerWiperSweeps: state.latestTelemetrySample.pointerWiperSweeps,
    ...resolveEffectiveSduiReadingAndOvershoot(state),
    activeRemoteKeyOverride: activeKey,
    stormyEveningSafetyNetActive: state.stormyEveningSafetyNetActive,
    activeAutonomyTier: nextAutonomyTier,
  });
  return {
    isSessionQuarantinedOutlier: nextQuarantine,
    clinicalVerdict: updatedVerdict,
    activeAutonomyTier: nextAutonomyTier,
    sduiLayoutDirective,
    lastQuarantineNotice: nextQuarantine ? QUARANTINE_NOTICE : state.isAutonomyFrozenByParent ? AUTONOMY_FROZEN_NOTICE : null,
  };
}

export function selectVisibleMissionBluff(state: PrecepteurDataState): VisibleMissionBluff | null {
  const visible = state.visibleMissionBluff;
  if (!visible || visible.missionId !== state.activeMissionId) return null;
  const mission = state.ferryHoldMissions.find(m => m.missionId === visible.missionId);
  const pending = state.pendingMissionBluffs[visible.missionId];
  return mission?.steps[state.activeStepIndex]?.stepNumber === visible.stepNumber &&
    pending?.stepNumber === visible.stepNumber ? visible : null;
}

function withoutPendingBluff(state: PrecepteurDataState, missionId: string) {
  const pendingMissionBluffs = { ...state.pendingMissionBluffs };
  delete pendingMissionBluffs[missionId];
  return pendingMissionBluffs;
}

function glitchResolution(state: PrecepteurDataState, caught: boolean) {
  const criticalSensorsInput: CriticalSensors5DInput = {
    ...state.criticalSensorsInput,
    glitchesInjectedCount: state.criticalSensorsInput.glitchesInjectedCount + 1,
    glitchesCaughtCount: state.criticalSensorsInput.glitchesCaughtCount + Number(caught),
    verifiedGlitchesProposed: (state.criticalSensorsInput.verifiedGlitchesProposed ?? 0) + 1,
    verifiedGlitchesCaught: (state.criticalSensorsInput.verifiedGlitchesCaught ?? 0) + Number(caught),
  };
  return {
    criticalSensorsInput,
    criticalSensorsReport: evaluateCriticalSensors5D(criticalSensorsInput),
    epistemicConfidenceIndexPct: caught
      ? Math.min(99, state.epistemicConfidenceIndexPct + 4)
      : state.epistemicConfidenceIndexPct,
  };
}

export const usePrecepteurStore = create<PrecepteurState>()(
  persist(
    (set, get) => ({
  ...createNeutralProgressState(),

  saveDecompositionPlan: (missionId, candidate) => {
    const state = get();
    const mission = state.ferryHoldMissions.find((entry) => entry.missionId === missionId);
    const plan = sanitizeDecompositionPlan(candidate);
    if (!mission || !plan || plan.sourceText !== mission.rawStatementText) return false;
    if (!Object.hasOwn(state.decompositionPlans, missionId) && Object.keys(state.decompositionPlans).length >= 100) return false;
    const entry = { plan, savedAt: new Date().toISOString() };
    set({ decompositionPlans: { ...state.decompositionPlans, [missionId]: entry } });
    const key = activeChildStorageKey(CHILD_STORAGE_KEYS.progression);
    try {
      const raw = key ? browserLocalStorage()?.getItem(key) : null;
      return Boolean(raw && JSON.stringify(JSON.parse(raw).state?.decompositionPlans?.[missionId]) === JSON.stringify(entry));
    } catch { return false; }
  },

  setEnergyCheckin: (energy) => {
    const state = get();
    const activeKey = state.lastRemoteTrigger?.key;
    const activeMission = state.ferryHoldMissions.find(
      (m) => m.missionId === state.activeMissionId
    );
    const ct = buildSituationalContextVector({
      energyCheckin: energy,
      schedule: {
        classHoursCount: state.hadGradedTestToday ? 6 : 5,
        roomChangesCount: state.hadGradedTestToday ? 5 : 4,
        hadGradedTestToday: state.hadGradedTestToday,
      },
      postClimbingMinutesAgo: state.postClimbingActive ? 20 : null,
      rawStatementText: activeMission?.rawStatementText,
      examProximityDays: state.situationalContextCt.examProximityDays,
      inputHardware: state.pointingDevice,
    });
    const sample = buildCleanTelemetrySampleForState({
      postClimbingActive: state.postClimbingActive,
      hadGradedTestToday: state.hadGradedTestToday,
      pointerWiperSweeps: state.latestTelemetrySample.pointerWiperSweeps,
      withExampleValues: isDemoProfileActive(),
      ...journalMeasures(),
    });
    const baseVerdict = disambiguateTelemetryWithContext(sample, ct, {
      isQuarantinedOutlier: state.isSessionQuarantinedOutlier,
    });
    const verdict = applyActiveF4MotorOverrideToVerdict(baseVerdict, activeKey);
    const effectiveFingerFatigue = resolveEffectiveFingerFatigue(ct, activeKey);
    const arbitration = arbitrateDualTaskLoad({
      scholasticTaskDifficulty: activeMission?.tcliScore ?? 0.65,
      availableCapacityThreshold: ct.inferredEnergyScore,
      expectedFingerFatigue: effectiveFingerFatigue,
    });
    const dojoTransferDecision = evaluateDojoTransferForHomeworkStep({
      scholasticDifficultyScore:
        activeKey === 'F4'
          ? Math.max(0.55, activeMission?.tcliScore ?? 0.65)
          : (activeMission?.tcliScore ?? 0.65),
      inferredEnergyScore: activeKey === 'F4' ? Math.min(0.4, ct.inferredEnergyScore) : ct.inferredEnergyScore,
      expectedFingerFatigue: effectiveFingerFatigue,
      unlockedDojoLevels: state.unlockedDojoLevels,
    });
    const effectiveStormySafetyNet =
      state.stormyEveningSafetyNetActive || energy === 'BIVOUAC_LOW';
    const tierRes = selectActiveAutonomyTier({
      baselineTier: state.baselineAutonomyTier,
      stormyEveningSafetyNetActive: effectiveStormySafetyNet,
      inferredEnergyScore: ct.inferredEnergyScore,
      examProximityDays: ct.examProximityDays,
    });
    const nextAutonomyTier: AutonomyTierNumber = state.isAutonomyFrozenByParent
      ? state.activeAutonomyTier
      : state.isSessionQuarantinedOutlier
        ? (Math.min(state.baselineAutonomyTier, tierRes.activeTier) as AutonomyTierNumber)
        : tierRes.activeTier;
    const sduiLayoutDirective = computePolymorphicWorkspaceDirective({
      contextVectorCt: ct,
      clinicalVerdict: verdict,
      backspaceMotorNeighborCount: sample.backspaceMotorNeighborCount,
      pointerWiperSweeps: sample.pointerWiperSweeps,
      ...resolveEffectiveSduiReadingAndOvershoot(state),
      activeRemoteKeyOverride: activeKey,
      stormyEveningSafetyNetActive: state.stormyEveningSafetyNetActive,
      activeAutonomyTier: nextAutonomyTier,
    });
    const eveningFatigueDecision = evaluateEveningFatigueRegulation({
      elapsedSessionMinutes: state.elapsedSessionMinutes,
      optimalSprintMinutes: state.universal6DVector.optimalSprintMinutes,
      isFlowStateProtected: activeKey === 'F5',
      ...eveningFatigueInputs({ energyCheckin: energy, afterSport: state.postClimbingActive, gradedTestToday: state.hadGradedTestToday }),
      inferredEnergyScore: ct.inferredEnergyScore,
    });
    set({
      energyCheckin: energy,
      situationalContextCt: ct,
      latestTelemetrySample: sample,
      clinicalVerdict: verdict,
      dualTaskArbitration: arbitration,
      dojoTransferDecision,
      sduiLayoutDirective,
      activeAutonomyTier: nextAutonomyTier,
      eveningFatigueDecision,
    });
  },

  // Même calcul que `setEnergyCheckin` (le contexte déclaré tel qu'il est en mémoire), sans rien décider de nouveau. L'échantillon de
  // mesures reprend du journal le temps de démarrage de la soirée (médiane des étapes réussies) et le rythme habituel de l'enfant : le
  // verdict est recalculé au chargement et à chaque étape réussie. Le palier d'autonomie ACTIF est recalculé lui aussi : il est enregistré,
  // mais pas les interrupteurs qui le fixent (soirée houleuse, énergie déclarée, soirée mise de côté, contrôle annoncé) : relu tel quel, il
  // restait à 1 avec la soirée houleuse éteinte. Seul le gel de l'autonomie garde le palier enregistré (c'est son rôle). Rien de ce qui est
  // calculé ici n'est écrit.
  refreshDerivedFromProgress: (now = new Date()) => {
    const state = get();
    const sample = withJournalTtfk(state.latestTelemetrySample, now);
    const activeKey = state.lastRemoteTrigger?.key;
    const activeMission = state.ferryHoldMissions.find((m) => m.missionId === state.activeMissionId);
    const ct = buildSituationalContextVector({
      energyCheckin: state.energyCheckin,
      schedule: {
        classHoursCount: state.hadGradedTestToday ? 6 : 5,
        roomChangesCount: state.hadGradedTestToday ? 5 : 4,
        hadGradedTestToday: state.hadGradedTestToday,
      },
      postClimbingMinutesAgo: state.postClimbingActive ? 20 : null,
      rawStatementText: activeMission?.rawStatementText,
      examProximityDays: state.situationalContextCt.examProximityDays,
      inputHardware: state.pointingDevice,
    });
    const baseVerdict = disambiguateTelemetryWithContext(sample, ct, {
      isQuarantinedOutlier: state.isSessionQuarantinedOutlier,
    });
    const verdict = applyActiveF4MotorOverrideToVerdict(baseVerdict, activeKey);
    const effectiveFingerFatigue = resolveEffectiveFingerFatigue(ct, activeKey);
    const arbitration = arbitrateDualTaskLoad({
      scholasticTaskDifficulty: activeMission?.tcliScore ?? 0.65,
      availableCapacityThreshold: ct.inferredEnergyScore,
      expectedFingerFatigue: effectiveFingerFatigue,
    });
    const dojoTransferDecision = evaluateDojoTransferForHomeworkStep({
      scholasticDifficultyScore:
        activeKey === 'F4'
          ? Math.max(0.55, activeMission?.tcliScore ?? 0.65)
          : (activeMission?.tcliScore ?? 0.65),
      inferredEnergyScore: activeKey === 'F4' ? Math.min(0.4, ct.inferredEnergyScore) : ct.inferredEnergyScore,
      expectedFingerFatigue: effectiveFingerFatigue,
      unlockedDojoLevels: state.unlockedDojoLevels,
    });
    const tierRes = selectActiveAutonomyTier({
      baselineTier: state.baselineAutonomyTier,
      stormyEveningSafetyNetActive: state.stormyEveningSafetyNetActive,
      inferredEnergyScore: ct.inferredEnergyScore,
      examProximityDays: ct.examProximityDays,
    });
    const activeAutonomyTier: AutonomyTierNumber = state.isAutonomyFrozenByParent
      ? state.activeAutonomyTier
      : state.isSessionQuarantinedOutlier
        ? (Math.min(state.baselineAutonomyTier, tierRes.activeTier) as AutonomyTierNumber)
        : tierRes.activeTier;
    const sduiLayoutDirective = computePolymorphicWorkspaceDirective({
      contextVectorCt: ct,
      clinicalVerdict: verdict,
      backspaceMotorNeighborCount: sample.backspaceMotorNeighborCount,
      pointerWiperSweeps: sample.pointerWiperSweeps,
      ...resolveEffectiveSduiReadingAndOvershoot(state),
      activeRemoteKeyOverride: activeKey,
      stormyEveningSafetyNetActive: state.stormyEveningSafetyNetActive,
      activeAutonomyTier,
    });
    const eveningFatigueDecision = evaluateEveningFatigueRegulation({
      elapsedSessionMinutes: state.elapsedSessionMinutes,
      optimalSprintMinutes: state.universal6DVector.optimalSprintMinutes,
      isFlowStateProtected: activeKey === 'F5',
      ...eveningFatigueInputs({
        energyCheckin: state.energyCheckin,
        afterSport: state.postClimbingActive,
        gradedTestToday: state.hadGradedTestToday,
      }),
      inferredEnergyScore: ct.inferredEnergyScore,
    });
    // Le palier est un champ enregistré : `setInMemory` l'écrirait. Une relecture n'écrit rien (voir plus haut) : on le pose sans l'écrire.
    inMemoryOnlyDepth += 1;
    try {
      set({ activeAutonomyTier });
    } finally {
      inMemoryOnlyDepth -= 1;
    }
    setInMemory(set, {
      latestTelemetrySample: sample,
      situationalContextCt: ct,
      clinicalVerdict: verdict,
      dualTaskArbitration: arbitration,
      dojoTransferDecision,
      sduiLayoutDirective,
      eveningFatigueDecision,
      minTargetSizePx: resolveEffectiveMinTargetSizePx({
        pointingDevice: state.pointingDevice,
        overshootRatePct: state.onboardingFittsOvershootRatePct,
        activeArchetypes: effectiveComfortNeeds(state.multiProfileToolkit),
        trackpadGenomeMinPx: state.activeGenome.double_task_arbitration.target_min_size_trackpad_px,
      }),
    });
  },

  setLearnerName: (name) => {
    const trimmed = cleanChildName(name);
    if (trimmed) set({ learnerName: trimmed });
  },

  setGradeLevel: (gradeLevel) => {
    const trimmed = gradeLevel.trim().slice(0, 12);
    if (!trimmed) return;
    set({ gradeLevel: trimmed });
    // Le résumé des autres enfants lit la classe dans le profil d'affichage (petit) plutôt que dans cette progression entière.
    useProfileStore.getState().rememberGradeLevel(gradeLevelForProfileCopy());
  },

  updateLearnerProfile: ({ learnerName, gradeLevel }) => {
    const patch: { learnerName?: string; gradeLevel?: string } = {};
    if (learnerName !== undefined) {
      const name = cleanChildName(learnerName);
      if (name && name !== get().learnerName) patch.learnerName = name;
    }
    const grade = gradeLevel?.trim().slice(0, 12);
    if (grade && grade !== get().gradeLevel) patch.gradeLevel = grade;
    if (Object.keys(patch).length === 0) return;
    const key = activeChildStorageKey(CHILD_STORAGE_KEYS.progression);
    set(patch);
    if (!key || activeChildStorageKey(CHILD_STORAGE_KEYS.progression) !== key) return;
    return gradeLevelForProfileCopy();
  },

  togglePostClimbing: () => {
    const state = get();
    const activeKey = state.lastRemoteTrigger?.key;
    const nextPostClimbing = !state.postClimbingActive;
    const activeMission = state.ferryHoldMissions.find(
      (m) => m.missionId === state.activeMissionId
    );
    const ct = buildSituationalContextVector({
      energyCheckin: state.energyCheckin,
      schedule: {
        classHoursCount: state.hadGradedTestToday ? 6 : 5,
        roomChangesCount: state.hadGradedTestToday ? 5 : 4,
        hadGradedTestToday: state.hadGradedTestToday,
      },
      postClimbingMinutesAgo: nextPostClimbing ? 20 : null,
      rawStatementText: activeMission?.rawStatementText,
      examProximityDays: state.situationalContextCt.examProximityDays,
      inputHardware: state.pointingDevice,
    });
    const exampleValues = isDemoProfileActive();
    const sample = buildCleanTelemetrySampleForState({
      postClimbingActive: nextPostClimbing,
      hadGradedTestToday: state.hadGradedTestToday,
      pointerWiperSweeps: exampleValues ? 1 : state.latestTelemetrySample.pointerWiperSweeps,
      withExampleValues: exampleValues,
      ...journalMeasures(),
    });
    const baseVerdict = disambiguateTelemetryWithContext(sample, ct, {
      isQuarantinedOutlier: state.isSessionQuarantinedOutlier,
    });
    const verdict = applyActiveF4MotorOverrideToVerdict(baseVerdict, activeKey);
    const effectiveFingerFatigue = resolveEffectiveFingerFatigue(ct, activeKey);
    const arbitration = arbitrateDualTaskLoad({
      scholasticTaskDifficulty: activeMission?.tcliScore ?? 0.65,
      availableCapacityThreshold: ct.inferredEnergyScore,
      expectedFingerFatigue: effectiveFingerFatigue,
    });
    const dojoTransferDecision = evaluateDojoTransferForHomeworkStep({
      scholasticDifficultyScore:
        activeKey === 'F4'
          ? Math.max(0.55, activeMission?.tcliScore ?? 0.65)
          : (activeMission?.tcliScore ?? 0.65),
      inferredEnergyScore: activeKey === 'F4' ? Math.min(0.4, ct.inferredEnergyScore) : ct.inferredEnergyScore,
      expectedFingerFatigue: effectiveFingerFatigue,
      unlockedDojoLevels: state.unlockedDojoLevels,
    });
    const tierRes = selectActiveAutonomyTier({
      baselineTier: state.baselineAutonomyTier,
      stormyEveningSafetyNetActive: state.stormyEveningSafetyNetActive,
      inferredEnergyScore: ct.inferredEnergyScore,
      examProximityDays: ct.examProximityDays,
    });
    const nextAutonomyTier: AutonomyTierNumber = state.isAutonomyFrozenByParent
      ? state.activeAutonomyTier
      : state.isSessionQuarantinedOutlier
        ? (Math.min(state.baselineAutonomyTier, tierRes.activeTier) as AutonomyTierNumber)
        : tierRes.activeTier;
    const sduiLayoutDirective = computePolymorphicWorkspaceDirective({
      contextVectorCt: ct,
      clinicalVerdict: verdict,
      backspaceMotorNeighborCount: sample.backspaceMotorNeighborCount,
      pointerWiperSweeps: sample.pointerWiperSweeps,
      ...resolveEffectiveSduiReadingAndOvershoot(state),
      activeRemoteKeyOverride: activeKey,
      stormyEveningSafetyNetActive: state.stormyEveningSafetyNetActive,
      activeAutonomyTier: nextAutonomyTier,
    });
    const eveningFatigueDecision = evaluateEveningFatigueRegulation({
      elapsedSessionMinutes: state.elapsedSessionMinutes,
      optimalSprintMinutes: state.universal6DVector.optimalSprintMinutes,
      isFlowStateProtected: activeKey === 'F5',
      ...eveningFatigueInputs({ energyCheckin: state.energyCheckin, afterSport: nextPostClimbing, gradedTestToday: state.hadGradedTestToday }),
      inferredEnergyScore: ct.inferredEnergyScore,
    });
    set({
      postClimbingActive: nextPostClimbing,
      situationalContextCt: ct,
      latestTelemetrySample: sample,
      clinicalVerdict: verdict,
      dualTaskArbitration: arbitration,
      dojoTransferDecision,
      sduiLayoutDirective,
      activeAutonomyTier: nextAutonomyTier,
      eveningFatigueDecision,
    });
  },

  toggleHadGradedTestToday: () => {
    const state = get();
    const activeKey = state.lastRemoteTrigger?.key;
    const nextTest = !state.hadGradedTestToday;
    const activeMission = state.ferryHoldMissions.find(
      (m) => m.missionId === state.activeMissionId
    );
    const ct = buildSituationalContextVector({
      energyCheckin: state.energyCheckin,
      schedule: {
        classHoursCount: nextTest ? 6 : 5,
        roomChangesCount: nextTest ? 5 : 4,
        hadGradedTestToday: nextTest,
      },
      postClimbingMinutesAgo: state.postClimbingActive ? 20 : null,
      rawStatementText: activeMission?.rawStatementText,
      examProximityDays: state.situationalContextCt.examProximityDays,
      inputHardware: state.pointingDevice,
    });
    const sample = buildCleanTelemetrySampleForState({
      postClimbingActive: state.postClimbingActive,
      hadGradedTestToday: nextTest,
      pointerWiperSweeps: state.latestTelemetrySample.pointerWiperSweeps,
      withExampleValues: isDemoProfileActive(),
      ...journalMeasures(),
    });
    const baseVerdict = disambiguateTelemetryWithContext(sample, ct, {
      isQuarantinedOutlier: state.isSessionQuarantinedOutlier,
    });
    const verdict = applyActiveF4MotorOverrideToVerdict(baseVerdict, activeKey);
    const effectiveFingerFatigue = resolveEffectiveFingerFatigue(ct, activeKey);
    const arbitration = arbitrateDualTaskLoad({
      scholasticTaskDifficulty: activeMission?.tcliScore ?? 0.65,
      availableCapacityThreshold: ct.inferredEnergyScore,
      expectedFingerFatigue: effectiveFingerFatigue,
    });
    const dojoTransferDecision = evaluateDojoTransferForHomeworkStep({
      scholasticDifficultyScore:
        activeKey === 'F4'
          ? Math.max(0.55, activeMission?.tcliScore ?? 0.65)
          : (activeMission?.tcliScore ?? 0.65),
      inferredEnergyScore: activeKey === 'F4' ? Math.min(0.4, ct.inferredEnergyScore) : ct.inferredEnergyScore,
      expectedFingerFatigue: effectiveFingerFatigue,
      unlockedDojoLevels: state.unlockedDojoLevels,
    });
    const tierRes = selectActiveAutonomyTier({
      baselineTier: state.baselineAutonomyTier,
      stormyEveningSafetyNetActive: state.stormyEveningSafetyNetActive,
      inferredEnergyScore: ct.inferredEnergyScore,
      examProximityDays: ct.examProximityDays,
    });
    const nextAutonomyTier: AutonomyTierNumber = state.isAutonomyFrozenByParent
      ? state.activeAutonomyTier
      : state.isSessionQuarantinedOutlier
        ? (Math.min(state.baselineAutonomyTier, tierRes.activeTier) as AutonomyTierNumber)
        : tierRes.activeTier;
    const sduiLayoutDirective = computePolymorphicWorkspaceDirective({
      contextVectorCt: ct,
      clinicalVerdict: verdict,
      backspaceMotorNeighborCount: sample.backspaceMotorNeighborCount,
      pointerWiperSweeps: sample.pointerWiperSweeps,
      ...resolveEffectiveSduiReadingAndOvershoot(state),
      activeRemoteKeyOverride: activeKey,
      stormyEveningSafetyNetActive: state.stormyEveningSafetyNetActive,
      activeAutonomyTier: nextAutonomyTier,
    });
    const eveningFatigueDecision = evaluateEveningFatigueRegulation({
      elapsedSessionMinutes: state.elapsedSessionMinutes,
      optimalSprintMinutes: state.universal6DVector.optimalSprintMinutes,
      isFlowStateProtected: activeKey === 'F5',
      ...eveningFatigueInputs({ energyCheckin: state.energyCheckin, afterSport: state.postClimbingActive, gradedTestToday: nextTest }),
      inferredEnergyScore: ct.inferredEnergyScore,
    });
    set({
      hadGradedTestToday: nextTest,
      situationalContextCt: ct,
      latestTelemetrySample: sample,
      clinicalVerdict: verdict,
      dualTaskArbitration: arbitration,
      dojoTransferDecision,
      sduiLayoutDirective,
      activeAutonomyTier: nextAutonomyTier,
      eveningFatigueDecision,
    });
  },

  simulateClinicalContextScenario: (scenario) => {
    const state = get();
    const qOpts = { isQuarantinedOutlier: state.isSessionQuarantinedOutlier };
    const proxDays = state.situationalContextCt.examProximityDays;
    const activeMission = state.ferryHoldMissions.find(
      (m) => m.missionId === state.activeMissionId
    );
    const activeDifficulty = activeMission?.tcliScore ?? 0.65;

    if (scenario === 'CAS_A_ESCALADE') {
      const ct = buildSituationalContextVector({
        energyCheckin: 'CRUISE_MEDIUM',
        schedule: { classHoursCount: 5, roomChangesCount: 3, hadGradedTestToday: false },
        postClimbingMinutesAgo: 20,
        rawStatementText: activeMission?.rawStatementText,
        examProximityDays: proxDays,
        inputHardware: state.pointingDevice,
      });
      const sample: TelemetryObservationSample = {
        ttfkMs: 16400,
        backspaceMotorNeighborCount: 11,
        backspaceSemanticBurstCount: 0,
        pointerWiperSweeps: 1,
        vocalPitchDeltaPct: 12,
      };
      const verdict = disambiguateTelemetryWithContext(sample, ct, qOpts);
      const tierRes = selectActiveAutonomyTier({
        baselineTier: state.baselineAutonomyTier,
        stormyEveningSafetyNetActive: state.stormyEveningSafetyNetActive,
        inferredEnergyScore: ct.inferredEnergyScore,
        examProximityDays: ct.examProximityDays,
      });
      const nextAutonomyTier: AutonomyTierNumber = state.isAutonomyFrozenByParent
        ? state.activeAutonomyTier
        : state.isSessionQuarantinedOutlier
          ? (Math.min(state.baselineAutonomyTier, tierRes.activeTier) as AutonomyTierNumber)
          : tierRes.activeTier;
      const sduiLayoutDirective = computePolymorphicWorkspaceDirective({
        contextVectorCt: ct,
        clinicalVerdict: verdict,
        backspaceMotorNeighborCount: sample.backspaceMotorNeighborCount,
        pointerWiperSweeps: sample.pointerWiperSweeps,
        ...resolveEffectiveSduiReadingAndOvershoot(state),
        stormyEveningSafetyNetActive: state.stormyEveningSafetyNetActive,
        activeAutonomyTier: nextAutonomyTier,
      });
      const eveningFatigueDecision = evaluateEveningFatigueRegulation({
        elapsedSessionMinutes: state.elapsedSessionMinutes,
        optimalSprintMinutes: state.universal6DVector.optimalSprintMinutes,
        isFlowStateProtected: false,
        ...eveningFatigueInputs({ energyCheckin: 'CRUISE_MEDIUM', afterSport: true, gradedTestToday: false }),
        inferredEnergyScore: ct.inferredEnergyScore,
      });
      set({
        energyCheckin: 'CRUISE_MEDIUM',
        postClimbingActive: true,
        hadGradedTestToday: false,
        lastRemoteTrigger: null,
        statementWiperXBuffer: [],
        situationalContextCt: ct,
        latestTelemetrySample: sample,
        clinicalVerdict: verdict,
        sduiLayoutDirective,
        activeAutonomyTier: nextAutonomyTier,
        eveningFatigueDecision,
        dualTaskArbitration: arbitrateDualTaskLoad({
          scholasticTaskDifficulty: activeDifficulty,
          availableCapacityThreshold: ct.inferredEnergyScore,
          expectedFingerFatigue: ct.postPhysicalActivity.expectedMotorFatigue,
        }),
        dojoTransferDecision: evaluateDojoTransferForHomeworkStep({
          scholasticDifficultyScore: activeDifficulty,
          inferredEnergyScore: ct.inferredEnergyScore,
          expectedFingerFatigue: ct.postPhysicalActivity.expectedMotorFatigue,
          unlockedDojoLevels: state.unlockedDojoLevels,
        }),
      });
    } else if (scenario === 'CAS_B_DETTE_6E') {
      const ct = buildSituationalContextVector({
        energyCheckin: 'BIVOUAC_LOW',
        schedule: { classHoursCount: 6, roomChangesCount: 5, hadGradedTestToday: true },
        postClimbingMinutesAgo: null,
        rawStatementText: activeMission?.rawStatementText,
        examProximityDays: proxDays,
        inputHardware: state.pointingDevice,
      });
      const sample: TelemetryObservationSample = {
        ttfkMs: 16400,
        backspaceMotorNeighborCount: 1,
        backspaceSemanticBurstCount: 3,
        pointerWiperSweeps: 2,
        vocalPitchDeltaPct: -18,
      };
      const verdict = disambiguateTelemetryWithContext(sample, ct, qOpts);
      const nextAutonomyTier: AutonomyTierNumber = state.isAutonomyFrozenByParent
        ? state.activeAutonomyTier
        : 1;
      const sduiLayoutDirective = computePolymorphicWorkspaceDirective({
        contextVectorCt: ct,
        clinicalVerdict: verdict,
        backspaceMotorNeighborCount: sample.backspaceMotorNeighborCount,
        pointerWiperSweeps: sample.pointerWiperSweeps,
        ...resolveEffectiveSduiReadingAndOvershoot(state),
        stormyEveningSafetyNetActive: state.stormyEveningSafetyNetActive,
        activeAutonomyTier: nextAutonomyTier,
      });
      const eveningFatigueDecision = evaluateEveningFatigueRegulation({
        elapsedSessionMinutes: state.elapsedSessionMinutes,
        optimalSprintMinutes: state.universal6DVector.optimalSprintMinutes,
        isFlowStateProtected: false,
        ...eveningFatigueInputs(
          { energyCheckin: 'BIVOUAC_LOW', afterSport: false, gradedTestToday: true },
          { ikiSlowdownPct: 30, backspaceRatioPct: 24, recentErrorsCount: 2 }
        ),
        inferredEnergyScore: ct.inferredEnergyScore,
      });
      set({
        energyCheckin: 'BIVOUAC_LOW',
        postClimbingActive: false,
        hadGradedTestToday: true,
        lastRemoteTrigger: null,
        statementWiperXBuffer: [],
        situationalContextCt: ct,
        latestTelemetrySample: sample,
        clinicalVerdict: verdict,
        sduiLayoutDirective,
        activeAutonomyTier: nextAutonomyTier,
        eveningFatigueDecision,
        dualTaskArbitration: arbitrateDualTaskLoad({
          scholasticTaskDifficulty: activeDifficulty,
          availableCapacityThreshold: ct.inferredEnergyScore,
          expectedFingerFatigue: ct.postPhysicalActivity.expectedMotorFatigue,
        }),
        dojoTransferDecision: evaluateDojoTransferForHomeworkStep({
          scholasticDifficultyScore: activeDifficulty,
          inferredEnergyScore: ct.inferredEnergyScore,
          expectedFingerFatigue: ct.postPhysicalActivity.expectedMotorFatigue,
          unlockedDojoLevels: state.unlockedDojoLevels,
        }),
      });
    } else if (scenario === 'CAS_C_FICHE_DENSE') {
      // Énoncé de 38 mots (> seuil syntaxique de 32 mots) avec 5 verbes d'action -> TCLI = 0.95
      const denseText =
        'Calcule la fraction restante des passagers du navire, justifie ta démarche par deux étapes distinctes, compare le résultat obtenu avec le pont supérieur, déduis la masse totale en tonnes et conclus en précisant l’unité réglementaire.';
      const ct = buildSituationalContextVector({
        energyCheckin: 'SUMMIT_HIGH',
        schedule: { classHoursCount: 3, roomChangesCount: 1, hadGradedTestToday: false },
        postClimbingMinutesAgo: null,
        rawStatementText: denseText,
        examProximityDays: proxDays,
        inputHardware: state.pointingDevice,
      });
      const sample: TelemetryObservationSample = {
        ttfkMs: 16400,
        backspaceMotorNeighborCount: 2,
        backspaceSemanticBurstCount: 0,
        pointerWiperSweeps: 6,
        vocalPitchDeltaPct: 0,
      };
      const verdict = disambiguateTelemetryWithContext(sample, ct, qOpts);
      const tierRes = selectActiveAutonomyTier({
        baselineTier: state.baselineAutonomyTier,
        stormyEveningSafetyNetActive: state.stormyEveningSafetyNetActive,
        inferredEnergyScore: ct.inferredEnergyScore,
        examProximityDays: ct.examProximityDays,
      });
      const nextAutonomyTier: AutonomyTierNumber = state.isAutonomyFrozenByParent
        ? state.activeAutonomyTier
        : state.isSessionQuarantinedOutlier
          ? (Math.min(state.baselineAutonomyTier, tierRes.activeTier) as AutonomyTierNumber)
          : tierRes.activeTier;
      const sduiLayoutDirective = computePolymorphicWorkspaceDirective({
        contextVectorCt: ct,
        clinicalVerdict: verdict,
        backspaceMotorNeighborCount: sample.backspaceMotorNeighborCount,
        pointerWiperSweeps: sample.pointerWiperSweeps,
        ...resolveEffectiveSduiReadingAndOvershoot(state),
        stormyEveningSafetyNetActive: state.stormyEveningSafetyNetActive,
        activeAutonomyTier: nextAutonomyTier,
      });
      const eveningFatigueDecision = evaluateEveningFatigueRegulation({
        elapsedSessionMinutes: state.elapsedSessionMinutes,
        optimalSprintMinutes: state.universal6DVector.optimalSprintMinutes,
        isFlowStateProtected: false,
        ...eveningFatigueInputs({ energyCheckin: 'SUMMIT_HIGH', afterSport: false, gradedTestToday: false }),
        inferredEnergyScore: ct.inferredEnergyScore,
      });
      set({
        energyCheckin: 'SUMMIT_HIGH',
        postClimbingActive: false,
        hadGradedTestToday: false,
        lastRemoteTrigger: null,
        statementWiperXBuffer: [],
        situationalContextCt: ct,
        latestTelemetrySample: sample,
        clinicalVerdict: verdict,
        sduiLayoutDirective,
        activeAutonomyTier: nextAutonomyTier,
        eveningFatigueDecision,
        dualTaskArbitration: arbitrateDualTaskLoad({
          scholasticTaskDifficulty: 0.75,
          availableCapacityThreshold: ct.inferredEnergyScore,
          expectedFingerFatigue: ct.postPhysicalActivity.expectedMotorFatigue,
        }),
        dojoTransferDecision: evaluateDojoTransferForHomeworkStep({
          scholasticDifficultyScore: 0.75,
          inferredEnergyScore: ct.inferredEnergyScore,
          expectedFingerFatigue: ct.postPhysicalActivity.expectedMotorFatigue,
          unlockedDojoLevels: state.unlockedDojoLevels,
        }),
      });
    } else {
      // CAS_D_CRUX_MATHS : Dimanche 11h00 (0h de cours au collège -> SEDS = 0)
      const ct = buildSituationalContextVector({
        energyCheckin: 'SUMMIT_HIGH',
        schedule: { classHoursCount: 0, roomChangesCount: 0, hadGradedTestToday: false },
        postClimbingMinutesAgo: null,
        rawStatementText: 'Calcule 3/4 + 1/8.',
        examProximityDays: proxDays,
        inputHardware: state.pointingDevice,
        dayOfWeek: 7,
        hourOfDay: 11,
      });
      const sample: TelemetryObservationSample = {
        ttfkMs: 16400,
        backspaceMotorNeighborCount: 0,
        backspaceSemanticBurstCount: 4,
        pointerWiperSweeps: 1,
        vocalPitchDeltaPct: -4,
      };
      const verdict = disambiguateTelemetryWithContext(sample, ct, qOpts);
      const tierRes = selectActiveAutonomyTier({
        baselineTier: state.baselineAutonomyTier,
        stormyEveningSafetyNetActive: state.stormyEveningSafetyNetActive,
        inferredEnergyScore: ct.inferredEnergyScore,
        examProximityDays: ct.examProximityDays,
      });
      const nextAutonomyTier: AutonomyTierNumber = state.isAutonomyFrozenByParent
        ? state.activeAutonomyTier
        : state.isSessionQuarantinedOutlier
          ? (Math.min(state.baselineAutonomyTier, tierRes.activeTier) as AutonomyTierNumber)
          : tierRes.activeTier;
      const sduiLayoutDirective = computePolymorphicWorkspaceDirective({
        contextVectorCt: ct,
        clinicalVerdict: verdict,
        backspaceMotorNeighborCount: sample.backspaceMotorNeighborCount,
        pointerWiperSweeps: sample.pointerWiperSweeps,
        ...resolveEffectiveSduiReadingAndOvershoot(state),
        stormyEveningSafetyNetActive: state.stormyEveningSafetyNetActive,
        activeAutonomyTier: nextAutonomyTier,
      });
      const eveningFatigueDecision = evaluateEveningFatigueRegulation({
        elapsedSessionMinutes: state.elapsedSessionMinutes,
        optimalSprintMinutes: state.universal6DVector.optimalSprintMinutes,
        isFlowStateProtected: false,
        ...eveningFatigueInputs({ energyCheckin: 'SUMMIT_HIGH', afterSport: false, gradedTestToday: false }),
        inferredEnergyScore: ct.inferredEnergyScore,
      });
      set({
        energyCheckin: 'SUMMIT_HIGH',
        postClimbingActive: false,
        hadGradedTestToday: false,
        lastRemoteTrigger: null,
        statementWiperXBuffer: [],
        situationalContextCt: ct,
        latestTelemetrySample: sample,
        clinicalVerdict: verdict,
        sduiLayoutDirective,
        activeAutonomyTier: nextAutonomyTier,
        eveningFatigueDecision,
        dualTaskArbitration: arbitrateDualTaskLoad({
          scholasticTaskDifficulty: 0.8,
          availableCapacityThreshold: ct.inferredEnergyScore,
          expectedFingerFatigue: ct.postPhysicalActivity.expectedMotorFatigue,
        }),
        dojoTransferDecision: evaluateDojoTransferForHomeworkStep({
          scholasticDifficultyScore: 0.8,
          inferredEnergyScore: ct.inferredEnergyScore,
          expectedFingerFatigue: ct.postPhysicalActivity.expectedMotorFatigue,
          unlockedDojoLevels: state.unlockedDojoLevels,
        }),
      });
    }
  },

  rectifyContextAsFresh: (options) => {
    const state = get();
    // L'énergie n'est changée que si l'appelant en déclare une : sinon elle reste celle que l'enfant a déclarée.
    const energy = options?.energy ?? state.energyCheckin;
    // « Non, je suis en forme » : le reste de la soirée, les temps de démarrage du journal ne jugent plus (sinon la prochaine étape
    // réussie ramènerait le verdict que l'enfant vient de refuser).
    rectifiedEvening = eveningRectificationKey(new Date());
    const activeMission = state.ferryHoldMissions.find(
      (m) => m.missionId === state.activeMissionId
    );
    const ct = buildSituationalContextVector({
      energyCheckin: energy,
      schedule: { classHoursCount: 3, roomChangesCount: 1, hadGradedTestToday: false },
      postClimbingMinutesAgo: null,
      rawStatementText: activeMission?.rawStatementText,
      examProximityDays: state.situationalContextCt.examProximityDays,
      inputHardware: state.pointingDevice,
    });
    const sample: TelemetryObservationSample = isDemoProfileActive()
      ? {
          ttfkMs: 5100,
          backspaceMotorNeighborCount: 1,
          backspaceSemanticBurstCount: 0,
          pointerWiperSweeps: 0,
        }
      : measuredTelemetrySample();
    const verdict = disambiguateTelemetryWithContext(sample, ct, {
      isQuarantinedOutlier: state.isSessionQuarantinedOutlier,
    });
    const arbitration = arbitrateDualTaskLoad({
      scholasticTaskDifficulty: activeMission?.tcliScore ?? 0.65,
      availableCapacityThreshold: ct.inferredEnergyScore,
      expectedFingerFatigue: ct.postPhysicalActivity.expectedMotorFatigue,
    });
    const dojoTransferDecision = evaluateDojoTransferForHomeworkStep({
      scholasticDifficultyScore: activeMission?.tcliScore ?? 0.65,
      inferredEnergyScore: ct.inferredEnergyScore,
      expectedFingerFatigue: ct.postPhysicalActivity.expectedMotorFatigue,
      unlockedDojoLevels: state.unlockedDojoLevels,
    });
    const tierRes = selectActiveAutonomyTier({
      baselineTier: state.baselineAutonomyTier,
      stormyEveningSafetyNetActive: state.stormyEveningSafetyNetActive,
      inferredEnergyScore: ct.inferredEnergyScore,
      examProximityDays: ct.examProximityDays,
    });
    const nextAutonomyTier: AutonomyTierNumber = state.isAutonomyFrozenByParent
      ? state.activeAutonomyTier
      : state.isSessionQuarantinedOutlier
        ? (Math.min(state.baselineAutonomyTier, tierRes.activeTier) as AutonomyTierNumber)
        : tierRes.activeTier;
    const sduiLayoutDirective = computePolymorphicWorkspaceDirective({
      contextVectorCt: ct,
      clinicalVerdict: verdict,
      backspaceMotorNeighborCount: sample.backspaceMotorNeighborCount,
      pointerWiperSweeps: sample.pointerWiperSweeps,
      ...resolveEffectiveSduiReadingAndOvershoot(state),
      stormyEveningSafetyNetActive: state.stormyEveningSafetyNetActive,
      activeAutonomyTier: nextAutonomyTier,
    });
    const eveningFatigueDecision = evaluateEveningFatigueRegulation({
      elapsedSessionMinutes: state.elapsedSessionMinutes,
      optimalSprintMinutes: state.universal6DVector.optimalSprintMinutes,
      isFlowStateProtected: false,
      ...eveningFatigueInputs(
        { energyCheckin: energy, afterSport: false, gradedTestToday: false },
        { ikiSlowdownPct: 10, backspaceRatioPct: 10, recentErrorsCount: 0 }
      ),
      inferredEnergyScore: ct.inferredEnergyScore,
    });
    set({
      energyCheckin: energy,
      postClimbingActive: false,
      hadGradedTestToday: false,
      lastRemoteTrigger: null,
      statementWiperXBuffer: [],
      situationalContextCt: ct,
      latestTelemetrySample: sample,
      clinicalVerdict: verdict,
      sduiLayoutDirective,
      activeAutonomyTier: nextAutonomyTier,
      eveningFatigueDecision,
      dualTaskArbitration: arbitration,
      dojoTransferDecision,
    });
  },

  toggleSessionQuarantineOutlier: (by = 'parent') => {
    const state = get();
    const nextQuarantine = !state.isSessionQuarantinedOutlier;
    // L'enfant ne reprend pas en compte une soirée que le parent a mise de côté : il la voit comme une information.
    if (!nextQuarantine && by === 'enfant' && isEveningQuarantinedByParent()) return;
    set(sessionQuarantinePatch(state, nextQuarantine));
    // Le journal des séances (Espace Parents) met la soirée de côté, ou la reprend en compte, en retenant qui l'a décidé.
    markTodayQuarantined(nextQuarantine, by);
  },

  syncSessionQuarantine: () => {
    const state = get();
    const shouldBe = isEveningQuarantined();
    if (shouldBe === state.isSessionQuarantinedOutlier) return;
    // Rien n'est écrit : le journal est ce qui est enregistré, et la progression n'est pas toujours relue à ce moment (changement de
    // profil : le journal est relu avant elle). Écrire ici poserait l'état de départ de la progression sur celle de l'enfant.
    inMemoryOnlyDepth += 1;
    try {
      set(sessionQuarantinePatch(state, shouldBe));
    } finally {
      inMemoryOnlyDepth -= 1;
    }
  },

  detectHardwareFromWheel: (sample) => {
    const state = get();
    if (state.pointingDeviceManuallySet) return;
    const activeKey = state.lastRemoteTrigger?.key;
    const profile = classifyPointingDevice(sample);
    const effectiveMinPx = resolveEffectiveMinTargetSizePx({
      pointingDevice: profile.deviceType,
      overshootRatePct: state.onboardingFittsOvershootRatePct,
      activeArchetypes: effectiveComfortNeeds(state.multiProfileToolkit),
      hardwareDetectedMinPx: profile.minTargetSizePx,
    });
    if (profile.deviceType === state.pointingDevice) {
      // Une molette qui tourne confirme l'appareil déjà reconnu : rien à changer, rien à notifier ni à écrire.
      if (state.clickClickMagneticMode !== true || state.minTargetSizePx !== effectiveMinPx) {
        setInMemory(set, { clickClickMagneticMode: true, minTargetSizePx: effectiveMinPx });
      }
      return;
    }
    const nextCt: SituationalContextVectorCt = {
      ...state.situationalContextCt,
      inputHardware: profile.deviceType,
    };
    const baseVerdict = disambiguateTelemetryWithContext(
      state.latestTelemetrySample,
      nextCt,
      { isQuarantinedOutlier: state.isSessionQuarantinedOutlier }
    );
    const nextVerdict = applyActiveF4MotorOverrideToVerdict(baseVerdict, activeKey);
    const sduiLayoutDirective = computePolymorphicWorkspaceDirective({
      contextVectorCt: nextCt,
      clinicalVerdict: nextVerdict,
      backspaceMotorNeighborCount: state.latestTelemetrySample.backspaceMotorNeighborCount,
      pointerWiperSweeps: state.latestTelemetrySample.pointerWiperSweeps,
      ...resolveEffectiveSduiReadingAndOvershoot(state),
      activeRemoteKeyOverride: activeKey,
      stormyEveningSafetyNetActive: state.stormyEveningSafetyNetActive,
      activeAutonomyTier: state.activeAutonomyTier,
    });
    set({
      pointerSamplesBuffer: [],
      pointingDevice: profile.deviceType,
      clickClickMagneticMode: true,
      minTargetSizePx: effectiveMinPx,
      situationalContextCt: nextCt,
      clinicalVerdict: nextVerdict,
      sduiLayoutDirective,
    });
  },

  recordPointerMoveSample: (sample) => {
    if (get().pointingDeviceManuallySet) return;
    if (
      !sample ||
      !Number.isFinite(sample.x) ||
      !Number.isFinite(sample.y) ||
      !Number.isFinite(sample.timestampMs)
    ) {
      return;
    }
    const state = get();
    const activeKey = state.lastRemoteTrigger?.key;
    const nextBuffer = [...state.pointerSamplesBuffer, sample].slice(-12);
    const classified = classifyPointerMoveSamples(nextBuffer);
    if (classified) {
      const effectiveMinPx = resolveEffectiveMinTargetSizePx({
        pointingDevice: classified.deviceType,
        overshootRatePct: state.onboardingFittsOvershootRatePct,
        activeArchetypes: effectiveComfortNeeds(state.multiProfileToolkit),
        hardwareDetectedMinPx: classified.minTargetSizePx,
      });
      if (classified.deviceType !== state.pointingDevice) {
        const nextCt: SituationalContextVectorCt = {
          ...state.situationalContextCt,
          inputHardware: classified.deviceType,
        };
        const baseVerdict = disambiguateTelemetryWithContext(
          state.latestTelemetrySample,
          nextCt,
          { isQuarantinedOutlier: state.isSessionQuarantinedOutlier }
        );
        const nextVerdict = applyActiveF4MotorOverrideToVerdict(baseVerdict, activeKey);
        const sduiLayoutDirective = computePolymorphicWorkspaceDirective({
          contextVectorCt: nextCt,
          clinicalVerdict: nextVerdict,
          backspaceMotorNeighborCount: state.latestTelemetrySample.backspaceMotorNeighborCount,
          pointerWiperSweeps: state.latestTelemetrySample.pointerWiperSweeps,
          ...resolveEffectiveSduiReadingAndOvershoot(state),
          activeRemoteKeyOverride: activeKey,
          stormyEveningSafetyNetActive: state.stormyEveningSafetyNetActive,
          activeAutonomyTier: state.activeAutonomyTier,
        });
        set({
          pointerSamplesBuffer: nextBuffer,
          pointingDevice: classified.deviceType,
          minTargetSizePx: effectiveMinPx,
          situationalContextCt: nextCt,
          clinicalVerdict: nextVerdict,
          sduiLayoutDirective,
        });
      } else {
        setInMemory(set, {
          pointerSamplesBuffer: nextBuffer,
          minTargetSizePx: effectiveMinPx,
        });
      }
    } else {
      setInMemory(set, { pointerSamplesBuffer: nextBuffer });
    }
  },

  recordStatementPointerX: (x) => {
    if (!Number.isFinite(x)) return;
    const state = get();
    const activeKey = state.lastRemoteTrigger?.key;
    const nextX = [...state.statementWiperXBuffer, x].slice(-24);
    const wiper = detectPointerWiperOverload(nextX, 90, 4500);
    if (
      wiper.isInstructionOverloadDetected ||
      (nextX.length >= 6 && (state.latestTelemetrySample.pointerWiperSweeps ?? 0) >= 4)
    ) {
      const nextSample: TelemetryObservationSample = {
        ...state.latestTelemetrySample,
        pointerWiperSweeps: wiper.wiperSweepsCount,
      };
      const baseVerdict = disambiguateTelemetryWithContext(nextSample, state.situationalContextCt, {
        isQuarantinedOutlier: state.isSessionQuarantinedOutlier,
      });
      const verdict = applyActiveF4MotorOverrideToVerdict(baseVerdict, activeKey);
      const sduiLayoutDirective = computePolymorphicWorkspaceDirective({
        contextVectorCt: state.situationalContextCt,
        clinicalVerdict: verdict,
        backspaceMotorNeighborCount: nextSample.backspaceMotorNeighborCount,
        pointerWiperSweeps: nextSample.pointerWiperSweeps,
        ...resolveEffectiveSduiReadingAndOvershoot(state),
        activeRemoteKeyOverride: activeKey,
        stormyEveningSafetyNetActive: state.stormyEveningSafetyNetActive,
        activeAutonomyTier: state.activeAutonomyTier,
      });
      setInMemory(set, {
        statementWiperXBuffer: nextX,
        latestTelemetrySample: nextSample,
        clinicalVerdict: verdict,
        sduiLayoutDirective,
      });
    } else {
      setInMemory(set, { statementWiperXBuffer: nextX });
    }
  },

  enablePointingDeviceAutoDetection: () => set({ pointingDeviceManuallySet: false, pointerSamplesBuffer: [] }),

  setPointingDeviceManual: (device) => {
    const state = get();
    const activeKey = state.lastRemoteTrigger?.key;
    const nextCt: SituationalContextVectorCt = {
      ...state.situationalContextCt,
      inputHardware: device,
    };
    const baseVerdict = disambiguateTelemetryWithContext(
      state.latestTelemetrySample,
      nextCt,
      { isQuarantinedOutlier: state.isSessionQuarantinedOutlier }
    );
    const nextVerdict = applyActiveF4MotorOverrideToVerdict(baseVerdict, activeKey);
    const sduiLayoutDirective = computePolymorphicWorkspaceDirective({
      contextVectorCt: nextCt,
      clinicalVerdict: nextVerdict,
      backspaceMotorNeighborCount: state.latestTelemetrySample.backspaceMotorNeighborCount,
      pointerWiperSweeps: state.latestTelemetrySample.pointerWiperSweeps,
      ...resolveEffectiveSduiReadingAndOvershoot(state),
      activeRemoteKeyOverride: activeKey,
      stormyEveningSafetyNetActive: state.stormyEveningSafetyNetActive,
      activeAutonomyTier: state.activeAutonomyTier,
    });
    const effectiveMinPx = resolveEffectiveMinTargetSizePx({
      pointingDevice: device,
      overshootRatePct: state.onboardingFittsOvershootRatePct,
      activeArchetypes: effectiveComfortNeeds(state.multiProfileToolkit),
      trackpadGenomeMinPx:
        state.activeGenome.double_task_arbitration.target_min_size_trackpad_px,
    });
    set({
      pointerSamplesBuffer: [],
      pointingDevice: device,
      pointingDeviceManuallySet: true,
      clickClickMagneticMode: true,
      minTargetSizePx: effectiveMinPx,
      situationalContextCt: nextCt,
      clinicalVerdict: nextVerdict,
      sduiLayoutDirective,
    });
  },

  incrementAutoConvertedDigits: () =>
    set((state) => ({ lastAutoConvertedDigitsCount: state.lastAutoConvertedDigitsCount + 1 })),

  setHoveredTerm: (term) => set({ hoveredTerm: term }),

  resetAiTurnTimer: () => set({ lastAiTurnTimestampMs: Date.now() }),

  showMissionBluff: (missionId, stepNumber, bluffId) => {
    const state = get();
    if (!state.intentionalGlitchActive || state.activeMissionId !== missionId || state.completedStepsMap[missionId]?.[stepNumber]) return;
    const pending = state.pendingMissionBluffs[missionId];
    const visible = { missionId, stepNumber, shownAt: Date.now() };
    set({
      visibleMissionBluff: visible,
      pendingMissionBluffs: pending?.stepNumber === stepNumber && pending.bluffId === bluffId
        ? state.pendingMissionBluffs
        : { ...state.pendingMissionBluffs, [missionId]: { stepNumber, bluffId, caught: false } },
    });
    return () => {
      if (get().visibleMissionBluff === visible) set({ visibleMissionBluff: null });
    };
  },

  triggerRemoteKey: (key, latencyMs, hoveredWord) => {
    const state = get();
    const visible = key === 'F6' ? selectVisibleMissionBluff(state) : null;
    const pending = visible ? state.pendingMissionBluffs[visible.missionId] : null;
    const turnAt = visible?.shownAt ?? state.lastAiTurnTimestampMs;
    const measuredLatencyMs =
      latencyMs !== undefined && Number.isFinite(latencyMs)
        ? Math.max(0, latencyMs)
        : turnAt > 0 ? Math.max(visible ? 0 : 250, Date.now() - turnAt) : 4200;
    const effectiveHovered = hoveredWord ?? state.hoveredTerm;

    const result = processRemoteKeyTrigger({
      key,
      latencySinceAiTurnMs: measuredLatencyMs,
      wasIntentionalGlitchActive: Boolean(pending),
      hoveredWord: effectiveHovered,
    });

    const baseVerdict = disambiguateTelemetryWithContext(
      state.latestTelemetrySample,
      state.situationalContextCt,
      { isQuarantinedOutlier: state.isSessionQuarantinedOutlier }
    );

    const nextVerdict = applyActiveF4MotorOverrideToVerdict(baseVerdict, key);
    const effectiveFingerFatigue = resolveEffectiveFingerFatigue(
      state.situationalContextCt,
      key
    );

    const activeMission = state.ferryHoldMissions.find(
      (m) => m.missionId === state.activeMissionId
    );
    const nextDualTaskArbitration = arbitrateDualTaskLoad({
      scholasticTaskDifficulty: activeMission?.tcliScore ?? 0.65,
      availableCapacityThreshold: state.situationalContextCt.inferredEnergyScore,
      expectedFingerFatigue: effectiveFingerFatigue,
    });

    const nextDojoTransfer = evaluateDojoTransferForHomeworkStep({
      scholasticDifficultyScore:
        key === 'F4'
          ? Math.max(0.55, activeMission?.tcliScore ?? 0.65)
          : (activeMission?.tcliScore ?? 0.65),
      inferredEnergyScore:
        key === 'F4'
          ? Math.min(0.4, state.situationalContextCt.inferredEnergyScore)
          : state.situationalContextCt.inferredEnergyScore,
      expectedFingerFatigue: effectiveFingerFatigue,
      unlockedDojoLevels: state.unlockedDojoLevels,
    });

    const nextEveningFatigue = evaluateEveningFatigueRegulation({
      elapsedSessionMinutes: state.elapsedSessionMinutes,
      optimalSprintMinutes: state.universal6DVector.optimalSprintMinutes,
      isFlowStateProtected: key === 'F5',
      ...eveningFatigueInputs({ energyCheckin: state.energyCheckin, afterSport: state.postClimbingActive, gradedTestToday: state.hadGradedTestToday }),
      inferredEnergyScore: state.situationalContextCt.inferredEnergyScore,
    });

    const nextSduiDirective = computePolymorphicWorkspaceDirective({
      contextVectorCt: state.situationalContextCt,
      clinicalVerdict: nextVerdict,
      backspaceMotorNeighborCount: state.latestTelemetrySample.backspaceMotorNeighborCount,
      pointerWiperSweeps: state.latestTelemetrySample.pointerWiperSweeps,
      ...resolveEffectiveSduiReadingAndOvershoot(state),
      activeRemoteKeyOverride: key,
      stormyEveningSafetyNetActive: state.stormyEveningSafetyNetActive,
      activeAutonomyTier: state.activeAutonomyTier,
    });

    set({
      lastRemoteTrigger: result,
      remoteTriggerHistory: [result, ...state.remoteTriggerHistory].slice(0, 8),
      clinicalVerdict: nextVerdict,
      dualTaskArbitration: nextDualTaskArbitration,
      dojoTransferDecision: nextDojoTransfer,
      eveningFatigueDecision: nextEveningFatigue,
      sduiLayoutDirective: nextSduiDirective,
      ...(pending && visible && !pending.caught ? {
        pendingMissionBluffs: { ...state.pendingMissionBluffs, [visible.missionId]: { ...pending, caught: true } },
      } : {}),
      lastAiTurnTimestampMs: Date.now(),
    });
  },

  clearRemoteDirective: () => {
    const state = get();
    const activeMission = state.ferryHoldMissions.find(
      (m) => m.missionId === state.activeMissionId
    );
    const baseVerdict = disambiguateTelemetryWithContext(
      state.latestTelemetrySample,
      state.situationalContextCt,
      { isQuarantinedOutlier: state.isSessionQuarantinedOutlier }
    );
    const baseDualTaskArbitration = arbitrateDualTaskLoad({
      scholasticTaskDifficulty: activeMission?.tcliScore ?? 0.65,
      availableCapacityThreshold: state.situationalContextCt.inferredEnergyScore,
      expectedFingerFatigue:
        state.situationalContextCt.postPhysicalActivity.expectedMotorFatigue,
    });
    const baseDojoTransfer = evaluateDojoTransferForHomeworkStep({
      scholasticDifficultyScore: activeMission?.tcliScore ?? 0.65,
      inferredEnergyScore: state.situationalContextCt.inferredEnergyScore,
      expectedFingerFatigue:
        state.situationalContextCt.postPhysicalActivity.expectedMotorFatigue,
      unlockedDojoLevels: state.unlockedDojoLevels,
    });
    const baseEveningFatigue = evaluateEveningFatigueRegulation({
      elapsedSessionMinutes: state.elapsedSessionMinutes,
      optimalSprintMinutes: state.universal6DVector.optimalSprintMinutes,
      isFlowStateProtected: false,
      ...eveningFatigueInputs({ energyCheckin: state.energyCheckin, afterSport: state.postClimbingActive, gradedTestToday: state.hadGradedTestToday }),
      inferredEnergyScore: state.situationalContextCt.inferredEnergyScore,
    });
    const sduiLayoutDirective = computePolymorphicWorkspaceDirective({
      contextVectorCt: state.situationalContextCt,
      clinicalVerdict: baseVerdict,
      backspaceMotorNeighborCount: state.latestTelemetrySample.backspaceMotorNeighborCount,
      pointerWiperSweeps: state.latestTelemetrySample.pointerWiperSweeps,
      ...resolveEffectiveSduiReadingAndOvershoot(state),
      activeRemoteKeyOverride: null,
      stormyEveningSafetyNetActive: state.stormyEveningSafetyNetActive,
      activeAutonomyTier: state.activeAutonomyTier,
    });
    set({
      lastRemoteTrigger: null,
      clinicalVerdict: baseVerdict,
      dualTaskArbitration: baseDualTaskArbitration,
      dojoTransferDecision: baseDojoTransfer,
      eveningFatigueDecision: baseEveningFatigue,
      sduiLayoutDirective,
    });
  },

  toggleIntentionalGlitch: () =>
    set((state) => ({
      intentionalGlitchActive: !state.intentionalGlitchActive,
      lastAiTurnTimestampMs: Date.now(),
    })),

  addPassion: (label, nuance, icon = '✨') =>
    set((state) => {
      const trimmedLabel = label.trim();
      const trimmedNuance = nuance.trim();
      if (!trimmedLabel) return state;

      const normalizedLabel = trimmedLabel.toLowerCase();
      const baseId =
        normalizedLabel
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/(^-|-$)/g, '') || `passion-${Date.now()}`;

      const existingIndex = state.passions.findIndex(
        (p) =>
          p.id === baseId ||
          p.label.trim().toLowerCase() === normalizedLabel ||
          (normalizedLabel.includes('escalade') && p.id === 'escalade') ||
          // « Ferry », « Ferries »… mais pas « Ferrari » ni « Ferrure ».
          (/\bferr(y|ys|ies)\b/.test(normalizedLabel) && p.id === 'ferries')
      );

      let nextPassions = state.passions;
      if (existingIndex >= 0) {
        nextPassions = [...state.passions];
        nextPassions[existingIndex] = {
          id: nextPassions[existingIndex].id,
          label: trimmedLabel,
          nuance: trimmedNuance,
          icon,
        };
      } else {
        nextPassions = [
          ...state.passions,
          {
            id: baseId,
            label: trimmedLabel,
            nuance: trimmedNuance,
            icon,
          },
        ];
      }

      const nextActivePassions = nextPassions.map((p, idx) => {
        const existingInGenome = state.activeGenome.passions_20_80_policy.active_passions.find(
          (gp) => gp.id === p.id
        );
        return {
          id: p.id,
          label: p.label,
          nuance: p.nuance || p.label,
          dvi_velocity_score: existingInGenome?.dvi_velocity_score ?? 0.85,
          status:
            existingInGenome?.status ??
            (idx === 0 ? ('BOOSTED_PRIMARY' as const) : ('ACTIVE_SECONDARY' as const)),
        };
      });

      const nextGenome: PedagogicalGenome = {
        ...state.activeGenome,
        passions_20_80_policy: {
          ...state.activeGenome.passions_20_80_policy,
          active_passions: nextActivePassions,
        },
      };

      return {
        passions: nextPassions,
        activeGenome: nextGenome,
      };
    }),

  removePassion: (passionId) =>
    set((state) => {
      if (state.passions.length <= 1 || !state.passions.some((p) => p.id === passionId)) {
        return state;
      }
      const nextPassions = state.passions.filter((p) => p.id !== passionId);
      const filteredGenomePassions =
        state.activeGenome.passions_20_80_policy.active_passions.filter(
          (gp) => gp.id !== passionId
        );
      const hasBoostedPrimary = filteredGenomePassions.some(
        (gp) => gp.status === 'BOOSTED_PRIMARY'
      );
      const promotedGenomePassions =
        !hasBoostedPrimary && filteredGenomePassions.length > 0
          ? filteredGenomePassions.map((gp, idx) =>
              idx === 0 ? { ...gp, status: 'BOOSTED_PRIMARY' as const } : gp
            )
          : filteredGenomePassions;
      const nextGenome: PedagogicalGenome = {
        ...state.activeGenome,
        passions_20_80_policy: {
          ...state.activeGenome.passions_20_80_policy,
          active_passions: promotedGenomePassions,
        },
      };
      return {
        passions: nextPassions,
        activeGenome: nextGenome,
      };
    }),

  // Choisir un dosage est un réglage durable : il remplace le « Mode direct ce soir » s'il était actif.
  setPassionDosageMode: (mode) =>
    set((state) => ({
      passionDosageMode: mode,
      directModeTonightActive: false,
      directModeTonightEveningKey: null,
      consecutivePassionFastSkips:
        mode === 'IMMERSIF_20_80' ? 0 : state.consecutivePassionFastSkips,
    })),

  runNightlyConsolidationDream: () => {
    get().runFullNightlyDreamPipeline();
  },

  rollbackGenomeToVersion: (versionNumber) => {
    const state = get();
    const targetRecord = state.genomeHistory.find((r) => r.version === versionNumber);
    if (!targetRecord) return;
    // [REFONTE UX] Le retour arrière ne concerne que les réglages pédagogiques : le prénom, la classe et les passions
    // appartiennent à l'enfant et restent ceux d'aujourd'hui, pas ceux de la version d'alors (les passions retirées depuis
    // revenaient dans le génome, et la version de départ rendait « Élève 6e » au lieu du prénom).
    const restoredGenome: PedagogicalGenome = {
      ...targetRecord.genomeSnapshot,
      display_name: state.activeGenome.display_name,
      grade_level: state.activeGenome.grade_level,
      passions_20_80_policy: {
        ...targetRecord.genomeSnapshot.passions_20_80_policy,
        active_passions: state.activeGenome.passions_20_80_policy.active_passions,
      },
      updated_at: new Date().toISOString(),
      updated_by: 'PARENT_MANUAL_ROLLBACK',
    };
    set({
      activeGenome: restoredGenome,
      autoDigitsWithoutShift:
        restoredGenome.double_task_arbitration.auto_digits_without_shift_in_math,
      clickClickMagneticMode:
        restoredGenome.double_task_arbitration.trackpad_click_click_mode,
      minTargetSizePx: resolveEffectiveMinTargetSizePx({
        pointingDevice: state.pointingDevice,
        overshootRatePct: state.onboardingFittsOvershootRatePct,
        activeArchetypes: effectiveComfortNeeds(state.multiProfileToolkit),
        trackpadGenomeMinPx:
          restoredGenome.double_task_arbitration.target_min_size_trackpad_px,
      }),
      lastQuarantineNotice: rollbackNotice(versionNumber, targetRecord.commitTitle),
    });
  },

  selectMissionFromHold: (missionId) => {
    const state = get();
    const activeKey = state.lastRemoteTrigger?.key;
    const target = state.ferryHoldMissions.find((m) => m.missionId === missionId);
    if (!target) return;

    const cleanTelemetrySample = buildCleanTelemetrySampleForState({
      postClimbingActive: state.postClimbingActive,
      hadGradedTestToday: state.hadGradedTestToday,
      pointerWiperSweeps: 0,
      withExampleValues: isDemoProfileActive(),
      ...journalMeasures(),
    });

    const ct = buildSituationalContextVector({
      energyCheckin: state.energyCheckin,
      schedule: {
        classHoursCount: state.hadGradedTestToday ? 6 : 5,
        roomChangesCount: state.hadGradedTestToday ? 5 : 4,
        hadGradedTestToday: state.hadGradedTestToday,
      },
      postClimbingMinutesAgo: state.postClimbingActive ? 20 : null,
      rawStatementText: target.rawStatementText,
      examProximityDays: state.situationalContextCt.examProximityDays,
      inputHardware: state.pointingDevice,
    });

    const baseVerdict = disambiguateTelemetryWithContext(cleanTelemetrySample, ct, {
      isQuarantinedOutlier: state.isSessionQuarantinedOutlier,
    });
    const verdict = applyActiveF4MotorOverrideToVerdict(baseVerdict, activeKey);
    const effectiveFingerFatigue = resolveEffectiveFingerFatigue(ct, activeKey);

    const arbitration = arbitrateDualTaskLoad({
      scholasticTaskDifficulty: target.tcliScore,
      availableCapacityThreshold: ct.inferredEnergyScore,
      expectedFingerFatigue: effectiveFingerFatigue,
    });

    const dojoTransferDecision = evaluateDojoTransferForHomeworkStep({
      scholasticDifficultyScore:
        activeKey === 'F4' ? Math.max(0.55, target.tcliScore) : target.tcliScore,
      inferredEnergyScore: activeKey === 'F4' ? Math.min(0.4, ct.inferredEnergyScore) : ct.inferredEnergyScore,
      expectedFingerFatigue: effectiveFingerFatigue,
      unlockedDojoLevels: state.unlockedDojoLevels,
    });

    const tierRes = selectActiveAutonomyTier({
      baselineTier: state.baselineAutonomyTier,
      stormyEveningSafetyNetActive: state.stormyEveningSafetyNetActive,
      inferredEnergyScore: ct.inferredEnergyScore,
      examProximityDays: ct.examProximityDays,
    });
    const nextAutonomyTier: AutonomyTierNumber = state.isAutonomyFrozenByParent
      ? state.activeAutonomyTier
      : state.isSessionQuarantinedOutlier
        ? (Math.min(state.baselineAutonomyTier, tierRes.activeTier) as AutonomyTierNumber)
        : tierRes.activeTier;

    const sduiLayoutDirective = computePolymorphicWorkspaceDirective({
      contextVectorCt: ct,
      clinicalVerdict: verdict,
      backspaceMotorNeighborCount: cleanTelemetrySample.backspaceMotorNeighborCount,
      pointerWiperSweeps: cleanTelemetrySample.pointerWiperSweeps,
      ...resolveEffectiveSduiReadingAndOvershoot(state),
      activeRemoteKeyOverride: activeKey,
      stormyEveningSafetyNetActive: state.stormyEveningSafetyNetActive,
      activeAutonomyTier: nextAutonomyTier,
    });

    const eveningFatigueDecision = evaluateEveningFatigueRegulation({
      elapsedSessionMinutes: state.elapsedSessionMinutes,
      optimalSprintMinutes: state.universal6DVector.optimalSprintMinutes,
      isFlowStateProtected: activeKey === 'F5',
      ...eveningFatigueInputs({ energyCheckin: state.energyCheckin, afterSport: state.postClimbingActive, gradedTestToday: state.hadGradedTestToday }),
      inferredEnergyScore: ct.inferredEnergyScore,
    });

    set({
      activeMissionId: missionId,
      activeStepIndex: 0,
      activeCollegeOutputMode: state.flashValidationPassedMap[missionId]
        ? 'MODE_1_SEYES_MINIMAL_COPY'
        : 'NONE',
      visualSpanCursorIndex: 0,
      lastAntiSpoonfeedingDecision: null,
      statementWiperXBuffer: [],
      latestTelemetrySample: cleanTelemetrySample,
      situationalContextCt: ct,
      clinicalVerdict: verdict,
      dualTaskArbitration: arbitration,
      dojoTransferDecision,
      sduiLayoutDirective,
      activeAutonomyTier: nextAutonomyTier,
      eveningFatigueDecision,
      lastAiTurnTimestampMs: Date.now(),
    });
  },

  receiveAgentDelivery: (entry, lessonStarted = false, missionStarted = false) => {
    const state = get();
    const result = applyAgentDelivery(state, entry, lessonStarted, missionStarted);
    const key = activeChildStorageKey(CHILD_STORAGE_KEYS.progression);
    const deliveryKey = receiptKey(entry);
    // Un rejeu déjà enregistré ne doit pas écraser la progression plus récente d’un autre onglet.
    if (Object.keys(result.patch).length || (key && state.agentReceipts[deliveryKey] === result.receipt &&
      !isAgentReceiptSaved(key, deliveryKey, result.receipt))) set(result.patch);
    return result.receipt;
  },

  importRemoteHomework: (entries, childKey = DEFAULT_SYNC_CHILD_KEY) => {
    const state = get();
    const cursor = remoteHomeworkCursorFor(state, childKey);
    const previous = state.remoteHomeworkCursorKey === childKey ? state.remoteHomeworkReceipts : [];
    const received = new Set(previous.map(({ seq }) => seq));
    const fresh = entries.filter((entry) => Number.isSafeInteger(entry.seq) && entry.seq > 0 &&
      (entry.seq > cursor || (
        state.remoteHomeworkCursorKey === childKey && state.remoteHomeworkInboxId &&
        !received.has(entry.seq)
      )));
    if (fresh.length === 0) return [];
    const merged = mergeIncomingHomework(
      state.ferryHoldMissions,
      [...fresh].sort((a, b) => a.seq - b.seq).map((entry) => entry.mission),
      (mission) => isMissionFinished(mission, state.completedStepsMap, state.flashValidationPassedMap)
    );
    const trimmed = trimFinishedHold({ ...state, ferryHoldMissions: merged.hold });
    const remoteHomeworkCursor = Math.max(cursor, ...fresh.map((entry) => entry.seq));
    set({
      ...trimmed,
      decompositionPlans: Object.fromEntries(Object.entries(state.decompositionPlans).filter(([id]) => trimmed.ferryHoldMissions.some((mission) => mission.missionId === id))),
      remoteHomeworkCursor,
      remoteHomeworkCursorKey: childKey,
      remoteHomeworkInboxId: state.remoteHomeworkCursorKey === childKey ? state.remoteHomeworkInboxId : '',
      remoteHomeworkReceipts: homeworkReceipts([
        ...previous,
        ...fresh.map((entry) => ({ seq: entry.seq, missionId: entry.mission.missionId })),
      ], remoteHomeworkCursor),
      ...(merged.addedIds.length > 0
        ? {
            lastRemoteHomeworkArrival: arrivalWithin(
              {
                missionIds: [...merged.addedIds, ...(state.lastRemoteHomeworkArrival?.missionIds ?? [])],
                atIso: new Date().toISOString(),
              },
              trimmed.ferryHoldMissions
            ),
          }
        : {}),
    });
    return merged.addedIds;
  },

  dismissRemoteHomeworkArrival: () => set({ lastRemoteHomeworkArrival: null }),

  removeHomeworkMission: (missionId, options) => {
    const state = get();
    const index = state.ferryHoldMissions.findIndex((m) => m.missionId === missionId);
    if (index === -1) return null;
    const mission = state.ferryHoldMissions[index];
    // Un devoir pas encore commencé s'en va sans rien perdre. Un devoir commencé ne part que si le parent accepte d'en perdre l'avancement
    // (il a confirmé) : l'avancement de l'enfant ne se perd jamais d'un clic. Un devoir bouclé reste toujours.
    const started = isMissionStarted(mission, state.completedStepsMap, state.flashValidationPassedMap)
      || readMissionStepDraftEvidence(missionId) === true;
    if (started && !(options?.discardProgress && !isMissionFinished(mission, state.completedStepsMap, state.flashValidationPassedMap))) return null;
    const lostSteps = started ? doneStepCount(mission, state.completedStepsMap) : 0;
    const hold = state.ferryHoldMissions.filter((m) => m.missionId !== missionId);
    set({
      ferryHoldMissions: hold,
      ...withoutMissionProgress(state, [missionId]),
      flashRetries: withoutDecision(state.flashRetries, missionId),
      correctionAttempts: withoutDecision(state.correctionAttempts, missionId),
      answerReviews: withoutDecision(state.answerReviews, missionId),
      homeworkDecisions: withoutDecision(state.homeworkDecisions, missionId),
      pendingMissionBluffs: withoutPendingBluff(state, missionId),
      decompositionPlans: Object.fromEntries(Object.entries(state.decompositionPlans).filter(([id]) => id !== missionId)),
      lastRemoteHomeworkArrival: arrivalWithin(state.lastRemoteHomeworkArrival, hold),
      // Le devoir retiré était celui d'une mission ouverte : plus de mission ouverte (état d'une soute neuve).
      ...(state.activeMissionId === missionId
        ? {
            activeMissionId: '',
            activeStepIndex: 0,
            activeCollegeOutputMode: 'NONE' as const,
            visualSpanCursorIndex: 0,
          }
        : {}),
    });
    return {
      mission,
      index,
      ...(lostSteps > 0 ? { lostSteps } : {}),
      ...(state.decompositionPlans[missionId] ? { decompositionPlan: state.decompositionPlans[missionId] } : {}),
    };
  },

  restoreHomeworkMission: ({ mission, index, decompositionPlan }) => {
    const state = get();
    if (isAgentMissionRetracted(mission.missionId, state.agentReceipts)) return;
    const statementKey = `${mission.subjectBridgeColor}|${normalizedStatement(mission)}`;
    const alreadyBack = state.ferryHoldMissions.some(
      (m) => m.missionId === mission.missionId || `${m.subjectBridgeColor}|${normalizedStatement(m)}` === statementKey
    );
    if (alreadyBack) return;
    const at = Math.max(0, Math.min(Math.trunc(index) || 0, state.ferryHoldMissions.length));
    set({
      ferryHoldMissions: [...state.ferryHoldMissions.slice(0, at), mission, ...state.ferryHoldMissions.slice(at)],
      ...(decompositionPlan ? { decompositionPlans: { ...state.decompositionPlans, [mission.missionId]: decompositionPlan } } : {}),
    });
  },

  preOnboardNewHomeworkMission: (params) => {
    const state = get();
    const activeKey = state.lastRemoteTrigger?.key;
    const newMission = sliceRawHomeworkIntoMonoconsigneMission(params);

    // Le même énoncé dans la même matière est déjà dans la soute et pas encore bouclé : on n'en fait pas un second et,
    // surtout, on n'efface pas ce que l'enfant en a déjà fait (avant, la copie neuve remplaçait l'ancienne et
    // repartait de zéro). Le devoir qui existe est rendu : l'écran y arrive et l'enfant reprend où elle en était.
    // Un devoir déjà bouclé, lui, reste dans l'historique : le même énoncé donné une autre semaine est un nouveau devoir.
    const sameStatement = state.ferryHoldMissions.find(
      (m) =>
        m.subjectBridgeColor === newMission.subjectBridgeColor &&
        normalizedStatement(m) === normalizedStatement(newMission) &&
        !isMissionFinished(m, state.completedStepsMap, state.flashValidationPassedMap)
    );
    if (sameStatement) return sameStatement;

    const cleanTelemetrySample = buildCleanTelemetrySampleForState({
      postClimbingActive: state.postClimbingActive,
      hadGradedTestToday: state.hadGradedTestToday,
      pointerWiperSweeps: 0,
      withExampleValues: isDemoProfileActive(),
      ...journalMeasures(),
    });

    const ct = buildSituationalContextVector({
      energyCheckin: state.energyCheckin,
      schedule: {
        classHoursCount: state.hadGradedTestToday ? 6 : 5,
        roomChangesCount: state.hadGradedTestToday ? 5 : 4,
        hadGradedTestToday: state.hadGradedTestToday,
      },
      postClimbingMinutesAgo: state.postClimbingActive ? 20 : null,
      rawStatementText: newMission.rawStatementText,
      examProximityDays: state.situationalContextCt.examProximityDays,
      inputHardware: state.pointingDevice,
    });

    const baseVerdict = disambiguateTelemetryWithContext(cleanTelemetrySample, ct, {
      isQuarantinedOutlier: state.isSessionQuarantinedOutlier,
    });
    const verdict = applyActiveF4MotorOverrideToVerdict(baseVerdict, activeKey);
    const effectiveFingerFatigue = resolveEffectiveFingerFatigue(ct, activeKey);

    const arbitration = arbitrateDualTaskLoad({
      scholasticTaskDifficulty: newMission.tcliScore,
      availableCapacityThreshold: ct.inferredEnergyScore,
      expectedFingerFatigue: effectiveFingerFatigue,
    });

    const dojoTransferDecision = evaluateDojoTransferForHomeworkStep({
      scholasticDifficultyScore:
        activeKey === 'F4' ? Math.max(0.55, newMission.tcliScore) : newMission.tcliScore,
      inferredEnergyScore: activeKey === 'F4' ? Math.min(0.4, ct.inferredEnergyScore) : ct.inferredEnergyScore,
      expectedFingerFatigue: effectiveFingerFatigue,
      unlockedDojoLevels: state.unlockedDojoLevels,
    });

    const tierRes = selectActiveAutonomyTier({
      baselineTier: state.baselineAutonomyTier,
      stormyEveningSafetyNetActive: state.stormyEveningSafetyNetActive,
      inferredEnergyScore: ct.inferredEnergyScore,
      examProximityDays: ct.examProximityDays,
    });
    const nextAutonomyTier: AutonomyTierNumber = state.isAutonomyFrozenByParent
      ? state.activeAutonomyTier
      : state.isSessionQuarantinedOutlier
        ? (Math.min(state.baselineAutonomyTier, tierRes.activeTier) as AutonomyTierNumber)
        : tierRes.activeTier;

    const sduiLayoutDirective = computePolymorphicWorkspaceDirective({
      contextVectorCt: ct,
      clinicalVerdict: verdict,
      backspaceMotorNeighborCount: cleanTelemetrySample.backspaceMotorNeighborCount,
      pointerWiperSweeps: cleanTelemetrySample.pointerWiperSweeps,
      ...resolveEffectiveSduiReadingAndOvershoot(state),
      activeRemoteKeyOverride: activeKey,
      stormyEveningSafetyNetActive: state.stormyEveningSafetyNetActive,
      activeAutonomyTier: nextAutonomyTier,
    });

    const eveningFatigueDecision = evaluateEveningFatigueRegulation({
      elapsedSessionMinutes: state.elapsedSessionMinutes,
      optimalSprintMinutes: state.universal6DVector.optimalSprintMinutes,
      isFlowStateProtected: activeKey === 'F5',
      ...eveningFatigueInputs({ energyCheckin: state.energyCheckin, afterSport: state.postClimbingActive, gradedTestToday: state.hadGradedTestToday }),
      inferredEnergyScore: ct.inferredEnergyScore,
    });

    // Toujours plus récent que ce qui est déjà là ; la soute ne garde que les dernières missions bouclées.
    const trimmed = trimFinishedHold({
      ferryHoldMissions: [newMission, ...state.ferryHoldMissions],
      completedStepsMap: state.completedStepsMap,
      childDraftTracesMap: state.childDraftTracesMap,
      flashValidationPassedMap: state.flashValidationPassedMap,
      flashEvidenceMap: state.flashEvidenceMap,
      answerReviews: state.answerReviews,
      correctionAttempts: state.correctionAttempts,
      homeworkDecisions: state.homeworkDecisions,
      activeMissionId: newMission.missionId,
    });

    set({
      ...trimmed,
      decompositionPlans: Object.fromEntries(Object.entries(state.decompositionPlans).filter(([id]) => trimmed.ferryHoldMissions.some((mission) => mission.missionId === id))),
      lastRemoteHomeworkArrival: arrivalWithin(state.lastRemoteHomeworkArrival, trimmed.ferryHoldMissions),
      activeMissionId: newMission.missionId,
      activeStepIndex: 0,
      activeCollegeOutputMode: 'NONE',
      visualSpanCursorIndex: 0,
      lastAntiSpoonfeedingDecision: null,
      statementWiperXBuffer: [],
      latestTelemetrySample: cleanTelemetrySample,
      situationalContextCt: ct,
      clinicalVerdict: verdict,
      dualTaskArbitration: arbitration,
      dojoTransferDecision,
      sduiLayoutDirective,
      activeAutonomyTier: nextAutonomyTier,
      eveningFatigueDecision,
      lastAiTurnTimestampMs: Date.now(),
    });

    return newMission;
  },

  completeCurrentMonoconsigneStep: (finalNotebookLine, childDraftTrace, adultReview) => {
    const state = get();
    const activeMission = state.ferryHoldMissions.find(
      (m) => m.missionId === state.activeMissionId
    );
    if (!activeMission) return;

    const currentStep = activeMission.steps[state.activeStepIndex];
    if (!currentStep) return;

    const rawNotebook = (finalNotebookLine ?? '').trim();
    const rawDraft = (childDraftTrace ?? '').trim();
    const safeNotebookLine =
      rawNotebook.length > 0
        ? rawNotebook
        : currentStep.completedLineForNotebook;
    const safeDraftTrace =
      rawDraft.length > 0
        ? rawDraft
        : currentStep.initialChildDraftTrace;

    const missionCompletedSteps = {
      ...(state.completedStepsMap[activeMission.missionId] ?? {}),
      [currentStep.stepNumber]: safeNotebookLine,
    };

    const missionDraftTraces = {
      ...(state.childDraftTracesMap[activeMission.missionId] ?? {}),
      [currentStep.stepNumber]: safeDraftTrace,
    };

    const nextStepIndex =
      state.activeStepIndex + 1 < activeMission.steps.length
        ? state.activeStepIndex + 1
        : state.activeStepIndex;

    const updatedFerryHoldMissions = state.ferryHoldMissions.map((m) =>
      m.missionId === activeMission.missionId
        ? {
            ...m,
            steps: m.steps.map((s) =>
              s.stepNumber === currentStep.stepNumber
                ? {
                    ...s,
                    completedLineForNotebook: safeNotebookLine,
                    initialChildDraftTrace: safeDraftTrace,
                  }
                : s
            ),
          }
        : m
    );

    const resolved = state.pendingMissionBluffs[activeMission.missionId];
    const resolvesBluff = resolved?.stepNumber === currentStep.stepNumber;
    const alreadyCompleted = Boolean(state.completedStepsMap[activeMission.missionId]?.[currentStep.stepNumber]);
    set({
      ...(resolvesBluff && !alreadyCompleted ? glitchResolution(state, resolved.caught) : {}),
      ...(resolvesBluff ? {
        pendingMissionBluffs: withoutPendingBluff(state, activeMission.missionId),
        visibleMissionBluff: null,
      } : {}),
      ferryHoldMissions: updatedFerryHoldMissions,
      ...(adultReview ? { answerReviews: { ...state.answerReviews, [activeMission.missionId]: {
        ...state.answerReviews[activeMission.missionId],
        [currentStep.stepNumber]: adultReview === 'paper' ? { lines: [], traces: [], deferred: 'family' }
          : { lines: [safeNotebookLine], traces: [safeDraftTrace] },
      } } } : {}),
      completedStepsMap: {
        ...state.completedStepsMap,
        [activeMission.missionId]: missionCompletedSteps,
      },
      childDraftTracesMap: {
        ...state.childDraftTracesMap,
        [activeMission.missionId]: missionDraftTraces,
      },
      activeStepIndex: nextStepIndex,
      statementWiperXBuffer: [],
      lastAiTurnTimestampMs: Date.now(),
    });
  },

  goToMonoconsigneStep: (stepIndex) =>
    set((state) => {
      const activeMission = state.ferryHoldMissions.find(
        (m) => m.missionId === state.activeMissionId
      );
      const maxIdx = Math.max(0, (activeMission?.steps.length ?? 1) - 1);
      const safeIdx = Number.isFinite(stepIndex)
        ? Math.max(0, Math.min(maxIdx, Math.round(stepIndex)))
        : 0;
      return {
        activeStepIndex: safeIdx,
        statementWiperXBuffer:
          safeIdx !== state.activeStepIndex ? [] : state.statementWiperXBuffer,
        lastAiTurnTimestampMs: Date.now(),
      };
    }),

  resetMissionProgress: (missionId) =>
    set((state) => {
      const activeKey = state.lastRemoteTrigger?.key;
      const targetId = missionId ?? state.activeMissionId;
      const isCurrentMission = targetId === state.activeMissionId;
      const nextCompleted = { ...state.completedStepsMap };
      delete nextCompleted[targetId];
      const nextDrafts = { ...state.childDraftTracesMap };
      delete nextDrafts[targetId];
      const nextDecompositionPlans = { ...state.decompositionPlans };
      delete nextDecompositionPlans[targetId];
      const nextFlash = { ...state.flashValidationPassedMap };
      delete nextFlash[targetId];
      const nextEvidence = { ...state.flashEvidenceMap };
      delete nextEvidence[targetId];

      const presetMatch = getPreset6eHomeworkMissions().find(
        (p) => p.missionId === targetId
      );
      const restoredMissions = state.ferryHoldMissions.map((m) => {
        if (m.missionId !== targetId || m.aidsSource === 'agent') return m;
        if (presetMatch) {
          return {
            ...m,
            steps: presetMatch.steps.map((s) => ({ ...s })),
          };
        }
        // La préparation publiée a déjà été relue. Recommencer efface uniquement les réponses,
        // jamais les consignes, amorces ou indices que le parent a conservés.
        if (m.sourceOrigin === 'PARENT_CLAUDE_REVIEWED') return {
          ...m,
          steps: m.steps.map((step) => ({
            ...step,
            completedLineForNotebook: `${step.stepNumber}) …`,
            initialChildDraftTrace: '',
          })),
        };
        const reSliced = sliceRawHomeworkIntoMonoconsigneMission({
          rawStatementText: m.rawStatementText,
          subjectBridgeColor: m.subjectBridgeColor,
          title: m.title,
          exerciseReference: m.exerciseReference,
        });
        return {
          ...m,
          steps: reSliced.steps.map((s) => ({ ...s })),
        };
      });

      const nextTelemetry: TelemetryObservationSample = isCurrentMission
        ? buildCleanTelemetrySampleForState({
            postClimbingActive: state.postClimbingActive,
            hadGradedTestToday: state.hadGradedTestToday,
            pointerWiperSweeps: 0,
            withExampleValues: isDemoProfileActive(),
            ...journalMeasures(),
          })
        : state.latestTelemetrySample;
      const baseVerdict = isCurrentMission
        ? disambiguateTelemetryWithContext(nextTelemetry, state.situationalContextCt, {
            isQuarantinedOutlier: state.isSessionQuarantinedOutlier,
          })
        : state.clinicalVerdict;
      const nextVerdict = isCurrentMission
        ? applyActiveF4MotorOverrideToVerdict(baseVerdict, activeKey)
        : state.clinicalVerdict;
      const nextSdui = isCurrentMission
        ? computePolymorphicWorkspaceDirective({
            contextVectorCt: state.situationalContextCt,
            clinicalVerdict: nextVerdict,
            backspaceMotorNeighborCount: nextTelemetry.backspaceMotorNeighborCount,
            pointerWiperSweeps: nextTelemetry.pointerWiperSweeps,
            ...resolveEffectiveSduiReadingAndOvershoot(state),
            activeRemoteKeyOverride: activeKey,
            stormyEveningSafetyNetActive: state.stormyEveningSafetyNetActive,
            activeAutonomyTier: state.activeAutonomyTier,
          })
        : state.sduiLayoutDirective;

      return {
        ferryHoldMissions: restoredMissions,
        completedStepsMap: nextCompleted,
        flashRetries: withoutDecision(state.flashRetries, targetId),
        correctionAttempts: withoutDecision(state.correctionAttempts, targetId),
      answerReviews: withoutDecision(state.answerReviews, targetId),
        homeworkDecisions: withoutDecision(state.homeworkDecisions, targetId),
        pendingMissionBluffs: withoutPendingBluff(state, targetId),
        visibleMissionBluff: isCurrentMission ? null : state.visibleMissionBluff,
        childDraftTracesMap: nextDrafts,
        decompositionPlans: nextDecompositionPlans,
        flashValidationPassedMap: nextFlash,
        flashEvidenceMap: nextEvidence,
        activeStepIndex: isCurrentMission ? 0 : state.activeStepIndex,
        activeCollegeOutputMode: isCurrentMission ? 'NONE' : state.activeCollegeOutputMode,
        visualSpanCursorIndex: isCurrentMission ? 0 : state.visualSpanCursorIndex,
        lastAntiSpoonfeedingDecision: isCurrentMission
          ? null
          : state.lastAntiSpoonfeedingDecision,
        statementWiperXBuffer: isCurrentMission ? [] : state.statementWiperXBuffer,
        latestTelemetrySample: nextTelemetry,
        clinicalVerdict: nextVerdict,
        sduiLayoutDirective: nextSdui,
        lastAiTurnTimestampMs: Date.now(),
      };
    }),

  passFlashValidation15s: () =>
    set((state) => ({
      flashRetries: withoutDecision(state.flashRetries, state.activeMissionId),
      flashValidationPassedMap: {
        ...state.flashValidationPassedMap,
        [state.activeMissionId]: true,
      },
      flashEvidenceMap: {
        ...state.flashEvidenceMap,
        [state.activeMissionId]: {
          scope: currentFlashScope(state.activeMissionId, state.ferryHoldMissions.find(m => m.missionId === state.activeMissionId)), source: 'current-flash',
          passed: true, observedAt: new Date().toISOString(),
        },
      },
      activeCollegeOutputMode: 'MODE_1_SEYES_MINIMAL_COPY',
      visualSpanCursorIndex: 0,
    })),

  openCollegeOutputMode: (mode) =>
    set({
      activeCollegeOutputMode: mode,
      visualSpanCursorIndex: 0,
    }),

  advanceVisualSpanCursor: (totalChunksCount) =>
    set((state) => {
      const currentIdx = Number.isFinite(state.visualSpanCursorIndex)
        ? Math.max(0, Math.round(state.visualSpanCursorIndex))
        : 0;
      const safeMax = Number.isFinite(totalChunksCount)
        ? Math.max(0, Math.round(totalChunksCount))
        : currentIdx + 1;
      return {
        visualSpanCursorIndex: Math.min(safeMax, currentIdx + 1),
      };
    }),

  retreatVisualSpanCursor: () =>
    set((state) => {
      const currentIdx = Number.isFinite(state.visualSpanCursorIndex)
        ? Math.max(0, Math.round(state.visualSpanCursorIndex))
        : 0;
      return {
        visualSpanCursorIndex: Math.max(0, currentIdx - 1),
      };
    }),

  resetVisualSpanCursor: () => set({ visualSpanCursorIndex: 0 }),

  setVisualSpanCursorIndex: (cursorIndex) =>
    set({
      visualSpanCursorIndex: Number.isFinite(cursorIndex)
        ? Math.max(0, Math.round(cursorIndex))
        : 0,
    }),

  toggleIncludeChildDraftInPap: () =>
    set((state) => ({ includeChildDraftInPap: !state.includeChildDraftInPap })),

  completeDojoSubSkill: (skillId, level) => {
    const state = get();
    const activeKey = state.lastRemoteTrigger?.key;
    const updatedSkills = {
      ...state.completedDojoSkills,
      [skillId]: true,
    };
    const matchedCurriculum = DOJO_5_LEVELS_CURRICULUM.find((l) =>
      l.subSkills.some((s) => s.skillId === skillId)
    );
    const rawLevel = matchedCurriculum?.level ?? level;
    const safeLevel = (
      Number.isFinite(rawLevel)
        ? Math.max(1, Math.min(5, Math.round(rawLevel)))
        : 1
    ) as DojoLevelNumber;

    // La compétence est enregistrée quoi qu'il arrive ; son niveau, lui, ne s'ouvre que si le précédent l'est (une compétence
    // du niveau 4 réussie depuis les outils n'ouvre pas le 4 tant que le 2 et le 3 sont fermés), et un niveau entièrement
    // acquis ouvre le suivant (`openedDojoLevels`).
    const nextLevels = openedDojoLevels([...state.unlockedDojoLevels, safeLevel], updatedSkills);

    if (
      state.completedDojoSkills[skillId] &&
      nextLevels.length === state.unlockedDojoLevels.length &&
      nextLevels.every((lvl, idx) => lvl === state.unlockedDojoLevels[idx])
    ) {
      return;
    }

    const activeMission = state.ferryHoldMissions.find(
      (m) => m.missionId === state.activeMissionId
    );
    const effectiveFingerFatigue = resolveEffectiveFingerFatigue(
      state.situationalContextCt,
      activeKey
    );
    const dojoTransferDecision = evaluateDojoTransferForHomeworkStep({
      scholasticDifficultyScore:
        activeKey === 'F4'
          ? Math.max(0.55, activeMission?.tcliScore ?? 0.65)
          : (activeMission?.tcliScore ?? 0.65),
      inferredEnergyScore:
        activeKey === 'F4'
          ? Math.min(0.4, state.situationalContextCt.inferredEnergyScore)
          : state.situationalContextCt.inferredEnergyScore,
      expectedFingerFatigue: effectiveFingerFatigue,
      unlockedDojoLevels: nextLevels,
    });

    set({
      completedDojoSkills: updatedSkills,
      unlockedDojoLevels: nextLevels,
      dojoTransferDecision,
    });
  },

  unlockDojoLevel: (level) => {
    const state = get();
    const activeKey = state.lastRemoteTrigger?.key;
    if (!Number.isFinite(level) || level < 1 || level > 5) return;
    const safeLevel = Math.round(level) as DojoLevelNumber;
    if (state.unlockedDojoLevels.includes(safeLevel)) return;
    // Ouvrir un niveau ouvre aussi ceux d'en dessous : la suite des niveaux ouverts n'a jamais de trou.
    const nextLevels = openedDojoLevels(
      [...state.unlockedDojoLevels, ...levelsUpTo(safeLevel)],
      state.completedDojoSkills
    );
    const activeMission = state.ferryHoldMissions.find(
      (m) => m.missionId === state.activeMissionId
    );
    const effectiveFingerFatigue = resolveEffectiveFingerFatigue(
      state.situationalContextCt,
      activeKey
    );
    const dojoTransferDecision = evaluateDojoTransferForHomeworkStep({
      scholasticDifficultyScore:
        activeKey === 'F4'
          ? Math.max(0.55, activeMission?.tcliScore ?? 0.65)
          : (activeMission?.tcliScore ?? 0.65),
      inferredEnergyScore:
        activeKey === 'F4'
          ? Math.min(0.4, state.situationalContextCt.inferredEnergyScore)
          : state.situationalContextCt.inferredEnergyScore,
      expectedFingerFatigue: effectiveFingerFatigue,
      unlockedDojoLevels: nextLevels,
    });
    set({
      unlockedDojoLevels: nextLevels,
      dojoTransferDecision,
    });
  },

  fileDocumentInBridgeCartable: (params) => {
    const state = get();
    // Jour local, comme partout ailleurs : `toISOString()` donnait la veille entre minuit et 1-2 h du matin.
    const todayIso = localIsoDay(new Date());
    const tagged = buildAutoTaggedSchoolFilename({
      dateIso: todayIso,
      subjectBridgeColor: params.subjectBridgeColor,
      exerciseNumber: params.exerciseNumber,
      childKeyword: params.childKeyword,
    });

    const existing = state.cartableFiles.find(
      (f) => f.normalizedPdfFilename === tagged.normalizedPdfFilename
    );
    if (existing) {
      return existing;
    }

    const newEntry: CartableFileEntry = {
      id: `cartable-${Date.now()}`,
      displayLabel: tagged.displayLabel,
      normalizedPdfFilename: tagged.normalizedPdfFilename,
      targetBridgeFolder: tagged.targetBridgeFolder,
      subjectBridgeColor: params.subjectBridgeColor,
      createdAt: new Date().toISOString(),
    };

    set({
      cartableFiles: [newEntry, ...state.cartableFiles],
    });

    return newEntry;
  },

  // --- ACTIONS JALON 4 ---
  openOnboardingModal: () => set({ isOnboardingModalOpen: true }),
  closeOnboardingModal: () => set({ isOnboardingModalOpen: false }),

  recordWelcomeTrial: (skill, level, outcome, useCue, review) => {
    const { welcomeTrials } = get();
    const previous = welcomeTrials[skill];
    const day = localIsoDay(new Date());
    if (review) {
      if (!previous || previous.level !== level || !reviewDue(previous, day)) return;
      set({ welcomeTrials: { ...welcomeTrials, [skill]: { ...previous, review: outcome, useCue } } });
    } else if (!previous) {
      set({ welcomeTrials: { ...welcomeTrials, [skill]: { level, day, first: outcome, review: null, useCue } } });
    }
  },
  setWelcomeCue: (skill, enabled) => {
    const { welcomeTrials } = get();
    const entry = welcomeTrials[skill];
    if (entry) set({ welcomeTrials: { ...welcomeTrials, [skill]: { ...entry, useCue: enabled } } });
  },
  declineWelcomeReview: (skill) => {
    const { welcomeTrials } = get();
    const entry = welcomeTrials[skill];
    if (entry && reviewDue(entry, localIsoDay(new Date()))) {
      set({ welcomeTrials: { ...welcomeTrials, [skill]: { ...entry, review: 'declined' } } });
    }
  },

  completeOnboardingCalibration: (params) => {
    const state = get();
    const safeLearnerName = params.learnerName.trim() || state.learnerName;
    const safeNeutralIkiMs = params.neutralIkiMs !== null && Number.isFinite(params.neutralIkiMs)
      ? Math.max(50, Math.min(2000, Math.round(params.neutralIkiMs)))
      : state.onboardingNeutralIkiMs;
    const safeOvershootPct = params.fittsOvershootRatePct !== null && Number.isFinite(params.fittsOvershootRatePct)
      ? Math.max(0, Math.min(100, Math.round(params.fittsOvershootRatePct)))
      : state.onboardingFittsOvershootRatePct;
    const updatedToolkit = deriveMultiProfileToolkitAdaptations({
      vector6D: state.universal6DVector,
      overshootRatePct: safeOvershootPct,
      explicitArchetypeOverrides: state.multiProfileToolkit.activeArchetypes,
      previousToolkit: state.multiProfileToolkit,
    });
    const recomputedVerdict = disambiguateTelemetryWithContext(
      state.latestTelemetrySample,
      state.situationalContextCt,
      { isQuarantinedOutlier: state.isSessionQuarantinedOutlier }
    );
    const activeMission = state.ferryHoldMissions.find(
      (m) => m.missionId === state.activeMissionId
    );
    const nominalFingerFatigue = resolveEffectiveFingerFatigue(
      state.situationalContextCt,
      undefined
    );
    const recomputedArbitration = arbitrateDualTaskLoad({
      scholasticTaskDifficulty: activeMission?.tcliScore ?? 0.65,
      availableCapacityThreshold: state.situationalContextCt.inferredEnergyScore,
      expectedFingerFatigue: nominalFingerFatigue,
    });
    const recomputedDojoTransfer = evaluateDojoTransferForHomeworkStep({
      scholasticDifficultyScore: activeMission?.tcliScore ?? 0.65,
      inferredEnergyScore: state.situationalContextCt.inferredEnergyScore,
      expectedFingerFatigue: nominalFingerFatigue,
      unlockedDojoLevels: state.unlockedDojoLevels,
    });
    const updatedSdui = computePolymorphicWorkspaceDirective({
      contextVectorCt: state.situationalContextCt,
      clinicalVerdict: recomputedVerdict,
      backspaceMotorNeighborCount: state.latestTelemetrySample.backspaceMotorNeighborCount,
      pointerWiperSweeps: state.latestTelemetrySample.pointerWiperSweeps,
      ...resolveEffectiveSduiReadingAndOvershoot(state, {
        activeArchetypes: effectiveComfortNeeds(updatedToolkit),
        overshootRatePct: safeOvershootPct,
      }),
      activeRemoteKeyOverride: null,
      stormyEveningSafetyNetActive: state.stormyEveningSafetyNetActive,
      activeAutonomyTier: state.activeAutonomyTier,
    });
    const nextMinTargetSizePx = resolveEffectiveMinTargetSizePx({
      pointingDevice: state.pointingDevice,
      overshootRatePct: safeOvershootPct,
      activeArchetypes: effectiveComfortNeeds(updatedToolkit),
      trackpadGenomeMinPx:
        state.activeGenome.double_task_arbitration.target_min_size_trackpad_px,
    });
    set({
      learnerName: safeLearnerName,
      activeGenome: {
        ...state.activeGenome,
        display_name: safeLearnerName,
      },
      onboardingCompleted: true,
      isOnboardingModalOpen: false,
      onboardingNeutralIkiMs: safeNeutralIkiMs,
      onboardingFittsOvershootRatePct: safeOvershootPct,
      onboardingF1CrashTestPassed: state.onboardingF1CrashTestPassed || params.f1CrashTestPassed,
      multiProfileToolkit: updatedToolkit,
      clinicalVerdict: recomputedVerdict,
      dualTaskArbitration: recomputedArbitration,
      dojoTransferDecision: recomputedDojoTransfer,
      sduiLayoutDirective: updatedSdui,
      lastRemoteTrigger: null,
      minTargetSizePx: nextMinTargetSizePx,
    });
  },

  setBaselineAutonomyTier: (tier) => {
    if (tier !== 1 && tier !== 2 && tier !== 3 && tier !== 4) {
      return;
    }
    const state = get();
    if (state.isAutonomyFrozenByParent || state.isSessionQuarantinedOutlier) {
      return;
    }
    // Choisir un niveau de départ ne touche pas à la soirée houleuse : c'est un autre réglage du parent, qui garde sa propre main.
    const nextSafetyNet = state.stormyEveningSafetyNetActive;
    const effectiveEnergyScore =
      tier > 1
        ? Math.max(0.55, state.situationalContextCt.inferredEnergyScore)
        : state.situationalContextCt.inferredEnergyScore;
    const tierRes = selectActiveAutonomyTier({
      baselineTier: tier,
      stormyEveningSafetyNetActive: nextSafetyNet,
      inferredEnergyScore: effectiveEnergyScore,
      examProximityDays:
        tier === 4 ? state.situationalContextCt.examProximityDays : null,
    });
    const sduiLayoutDirective = computePolymorphicWorkspaceDirective({
      contextVectorCt: state.situationalContextCt,
      clinicalVerdict: state.clinicalVerdict,
      backspaceMotorNeighborCount: state.latestTelemetrySample.backspaceMotorNeighborCount,
      pointerWiperSweeps: state.latestTelemetrySample.pointerWiperSweeps,
      ...resolveEffectiveSduiReadingAndOvershoot(state),
      activeRemoteKeyOverride: state.lastRemoteTrigger?.key,
      stormyEveningSafetyNetActive: nextSafetyNet,
      activeAutonomyTier: tierRes.activeTier,
    });
    set({
      baselineAutonomyTier: tier,
      activeAutonomyTier: tierRes.activeTier,
      sduiLayoutDirective,
    });
  },

  toggleStormyEveningSafetyNet: () => {
    const state = get();
    const nextSafetyNet = !state.stormyEveningSafetyNetActive;
    const tierRes = selectActiveAutonomyTier({
      baselineTier: state.baselineAutonomyTier,
      stormyEveningSafetyNetActive: nextSafetyNet,
      inferredEnergyScore: state.situationalContextCt.inferredEnergyScore,
      examProximityDays: state.situationalContextCt.examProximityDays,
    });
    const nextAutonomyTier: AutonomyTierNumber = state.isAutonomyFrozenByParent
      ? state.activeAutonomyTier
      : state.isSessionQuarantinedOutlier
        ? (Math.min(state.baselineAutonomyTier, tierRes.activeTier) as AutonomyTierNumber)
        : tierRes.activeTier;
    const sduiLayoutDirective = computePolymorphicWorkspaceDirective({
      contextVectorCt: state.situationalContextCt,
      clinicalVerdict: state.clinicalVerdict,
      backspaceMotorNeighborCount: state.latestTelemetrySample.backspaceMotorNeighborCount,
      pointerWiperSweeps: state.latestTelemetrySample.pointerWiperSweeps,
      ...resolveEffectiveSduiReadingAndOvershoot(state),
      activeRemoteKeyOverride: state.lastRemoteTrigger?.key,
      stormyEveningSafetyNetActive: nextSafetyNet,
      activeAutonomyTier: nextAutonomyTier,
    });
    set({
      stormyEveningSafetyNetActive: nextSafetyNet,
      activeAutonomyTier: nextAutonomyTier,
      sduiLayoutDirective,
    });
  },

  setIntraStepCran: (cran) => {
    if (!['E1', 'E2', 'E3', 'E4'].includes(cran) || get().isAutonomyFrozenByParent || get().isSessionQuarantinedOutlier) return;
    set({ activeIntraStepCran: cran, cranSemantics: CURRENT_CRAN_SEMANTICS,
      consecutiveAuthenticWinsAtCran: 0, lastAntiSpoonfeedingDecision: null });
  },

  recordFlashAndExerciseFluidityForFading: (params) => {
    const state = get();
    const missionId = params.missionId ?? state.activeMissionId;
    const scope = currentFlashScope(missionId, state.ferryHoldMissions.find(m => m.missionId === missionId));
    const decision = evaluateAntiSpoonfeedingQuadrant({
      currentCran: state.activeIntraStepCran,
      wasExerciseFluid: params.wasExerciseFluid,
      wasFlash15sPassed: params.wasFlash15sPassed,
      consecutiveAuthenticWinsAtCurrentCran: 0,
      observationScope: scope,
    });
    // Ni rapidité, ni relecture, ni une réponse isolée ne prouvent le transfert.
    // Aucun changement automatique de cran, palier ou aide d'accès à partir de ce Flash.
    set({
      flashEvidenceMap: { ...state.flashEvidenceMap, [missionId]: {
        scope, source: 'current-flash', passed: params.wasFlash15sPassed,
        observedAt: new Date().toISOString(),
      } },
      consecutiveAuthenticWinsAtCran: 0,
      lastAntiSpoonfeedingDecision: decision,
    });
    return decision;
  },

  // Le dosage durable (`passionDosageMode`) n'est jamais touché : éteindre le mode direct, ou
  // attendre le lendemain, rend exactement le dosage d'avant.
  toggleDirectModeTonight: () =>
    set((state) => {
      const nextDirect = !state.directModeTonightActive;
      return {
        directModeTonightActive: nextDirect,
        directModeTonightEveningKey: nextDirect ? eveningDayKey(new Date()) : null,
        consecutivePassionFastSkips: !nextDirect ? 0 : state.consecutivePassionFastSkips,
      };
    }),

  syncWithCalendar: (now = new Date()) => {
    // La soirée des états posés à la main est finie (application restée ouverte d'un soir à l'autre) : « ce soir ne compte
    // pas », « après le sport », « contrôle aujourd'hui », la soirée orageuse et l'énergie déclarée ne se reportent pas au
    // lendemain. Le contexte est recalculé avant le reste, qui repart de l'état remis au repos.
    const staleEvening = get().eveningContextKey;
    if (staleEvening !== null && staleEvening !== eveningDayKey(now)) {
      set({
        postClimbingActive: false,
        hadGradedTestToday: false,
        isSessionQuarantinedOutlier: false,
        stormyEveningSafetyNetActive: false,
        eveningContextKey: null,
        lastQuarantineNotice: get().isAutonomyFrozenByParent ? AUTONOMY_FROZEN_NOTICE : null,
        // Les balayages comptés sur l'énoncé de la veille ne disent rien de la soirée qui commence.
        statementWiperXBuffer: [],
        latestTelemetrySample: buildCleanTelemetrySampleForState({
          postClimbingActive: false,
          hadGradedTestToday: false,
          pointerWiperSweeps: 0,
          withExampleValues: isDemoProfileActive(),
          ...journalMeasures(),
        }),
      });
      get().setEnergyCheckin(RESTING_ENERGY);
    }
    const state = get();
    const patch: Partial<PrecepteurState> = {};

    if (
      state.directModeTonightActive &&
      state.directModeTonightEveningKey !== eveningDayKey(now)
    ) {
      patch.directModeTonightActive = false;
      patch.directModeTonightEveningKey = null;
      patch.consecutivePassionFastSkips = 0;
    }

    const today = localIsoDay(now);
    const recent = recentExamsForDay(state.recentExams,state.horizonExams,today);
    if (recent!==state.recentExams) patch.recentExams=recent;
    const nextExams = refreshHorizonExamsForDay(state.horizonExams, today);
    if (
      nextExams !== state.horizonExams ||
      examProximityDaysFor(nextExams.filter(e=>e.daysUntilExam>0)) !== state.situationalContextCt.examProximityDays
    ) {
      Object.assign(patch, horizonContextPatch(state, nextExams));
    }

    // Les questions de révision dont le jour est arrivé passent en « prêtes pour ce soir », 2 par soirée au plus (le reste
    // glisse au lendemain). Sans rien à passer, les listes ne bougent pas et rien n'est réécrit.
    const practiceLog=alignExamDates(state.practiceLog,nextExams);
    if (practiceLog!==state.practiceLog) patch.practiceLog=practiceLog;
    const examCatalog=planAfterExam(state.echo20sCatalog,practiceLog,nextExams);
    const echoes = promoteDueEchoes({
      guidedCount: guidedCount(state.practiceLog,eveningDayKey(now)),
      catalog: examCatalog,
      results: state.echo20sResultsMap,
      eveningKey: eveningDayKey(now),
    });
    if (echoes.changed || examCatalog!==state.echo20sCatalog) {
      patch.echo20sCatalog = echoes.catalog;
      patch.echo20sResultsMap = echoes.results;
    }

    if (Object.keys(patch).length > 0) set(patch);

    // Une soirée qui commence (ou qui finit) change ce que le journal apporte au verdict : le temps de démarrage du soir repart de
    // zéro. Le verdict n'est recalculé que si ce relevé a changé.
    if (!isDemoProfileActive() && !sameTtfkMeasures(ttfkMeasuresOf(get().latestTelemetrySample), journalMeasures(now))) {
      get().refreshDerivedFromProgress(now);
    }
  },

  recordPassionFastSkipUnder2s: () =>
    set((state) => {
      const nextSkips = state.consecutivePassionFastSkips + 1;
      const shouldCoolDownToDiscreet =
        nextSkips >= 3 && state.passionDosageMode === 'IMMERSIF_20_80';
      return {
        consecutivePassionFastSkips: nextSkips,
        passionDosageMode: shouldCoolDownToDiscreet
          ? 'TOUCHES_DISCRETES'
          : state.passionDosageMode,
      };
    }),

  updateSessionElapsedMinutes: (minutes) => {
    const state = get();
    const safeMinutes = Number.isFinite(minutes)
      ? Math.max(0, minutes)
      : state.elapsedSessionMinutes;
    const isFlowProtected = state.lastRemoteTrigger?.key === 'F5';
    const fatigueDecision = evaluateEveningFatigueRegulation({
      elapsedSessionMinutes: safeMinutes,
      optimalSprintMinutes: state.universal6DVector.optimalSprintMinutes,
      isFlowStateProtected: isFlowProtected,
      ...eveningFatigueInputs({
        energyCheckin: state.energyCheckin,
        afterSport: state.postClimbingActive,
        gradedTestToday: state.hadGradedTestToday,
      }),
      inferredEnergyScore: state.situationalContextCt.inferredEnergyScore,
    });
    const isCircuitBreakerLanding =
      fatigueDecision.action === 'TRIGGER_EVENING_CIRCUIT_BREAKER_FAST_LANDING';
    const sduiLayoutDirective = computePolymorphicWorkspaceDirective({
      contextVectorCt: state.situationalContextCt,
      clinicalVerdict: state.clinicalVerdict,
      backspaceMotorNeighborCount: state.latestTelemetrySample.backspaceMotorNeighborCount,
      ...writtenFatigueForScreen({
        afterSport: state.postClimbingActive,
        landing: isCircuitBreakerLanding,
        laborious: false,
        elapsedMinutes: safeMinutes,
      }),
      pointerWiperSweeps: state.latestTelemetrySample.pointerWiperSweeps,
      ...resolveEffectiveSduiReadingAndOvershoot(state),
      activeRemoteKeyOverride: state.lastRemoteTrigger?.key,
      stormyEveningSafetyNetActive:
        state.stormyEveningSafetyNetActive || isCircuitBreakerLanding,
      activeAutonomyTier: state.activeAutonomyTier,
    });
    set({
      elapsedSessionMinutes: safeMinutes,
      eveningFatigueDecision: fatigueDecision,
      sduiLayoutDirective,
    });
  },

  applyBayesian6DCalibrationObservation: (params) => {
    const state = get();
    const next6D = updateUniversal6DVectorBayesian({
      currentVector: state.universal6DVector,
      observedTtfkWithoutStarterMs: params.observedTtfkWithoutStarterMs,
      observedPingPongCount: params.observedPingPongCount,
      observedBackspaceRatioPct: params.observedBackspaceRatioPct,
      observedIkiSlowdownPct: params.observedIkiSlowdownPct,
      winningChannel: params.winningChannel,
    });
    const nextToolkit = deriveMultiProfileToolkitAdaptations({
      vector6D: next6D,
      overshootRatePct: state.onboardingFittsOvershootRatePct,
      explicitArchetypeOverrides: params.explicitArchetypes ?? state.multiProfileToolkit.activeArchetypes,
      previousToolkit: state.multiProfileToolkit,
    });
    const nextFatigueDecision = evaluateEveningFatigueRegulation({
      elapsedSessionMinutes: state.elapsedSessionMinutes,
      optimalSprintMinutes: next6D.optimalSprintMinutes,
      isFlowStateProtected: state.lastRemoteTrigger?.key === 'F5',
      ikiSlowdownPct: params.observedIkiSlowdownPct,
      backspaceRatioPct: params.observedBackspaceRatioPct,
      recentErrorsCount: state.hadGradedTestToday ? 2 : 0,
      inferredEnergyScore: state.situationalContextCt.inferredEnergyScore,
    });
    const nextSdui = computePolymorphicWorkspaceDirective({
      contextVectorCt: state.situationalContextCt,
      clinicalVerdict: state.clinicalVerdict,
      backspaceMotorNeighborCount: state.latestTelemetrySample.backspaceMotorNeighborCount,
      backspaceRatioPct: params.observedBackspaceRatioPct,
      ikiSlowdownPct: params.observedIkiSlowdownPct,
      pointerWiperSweeps: state.latestTelemetrySample.pointerWiperSweeps,
      ...resolveEffectiveSduiReadingAndOvershoot(state, {
        activeArchetypes: effectiveComfortNeeds(nextToolkit),
      }),
      activeRemoteKeyOverride: state.lastRemoteTrigger?.key,
      stormyEveningSafetyNetActive: state.stormyEveningSafetyNetActive,
      activeAutonomyTier: state.activeAutonomyTier,
    });
    const nextMinTargetSizePx = resolveEffectiveMinTargetSizePx({
      pointingDevice: state.pointingDevice,
      overshootRatePct: state.onboardingFittsOvershootRatePct,
      activeArchetypes: effectiveComfortNeeds(nextToolkit),
      trackpadGenomeMinPx:
        state.activeGenome.double_task_arbitration.target_min_size_trackpad_px,
    });
    set({
      universal6DVector: next6D,
      multiProfileToolkit: nextToolkit,
      eveningFatigueDecision: nextFatigueDecision,
      sduiLayoutDirective: nextSdui,
      minTargetSizePx: nextMinTargetSizePx,
    });
  },

  confirmComfortNeed: (archetype) => set((state) => ({
    multiProfileToolkit: { ...state.multiProfileToolkit,
      pendingConfirmation: state.multiProfileToolkit.pendingConfirmation.filter((code) => code !== archetype),
    },
  })),

  toggleNeuroArchetype: (archetype) => {
    const state = get();
    const currentList = state.multiProfileToolkit.activeArchetypes;
    const exists = isComfortNeedEnabled(state.multiProfileToolkit, archetype);
    const nextArchetypes: NeuroUniversalArchetype[] = [
      ...currentList.filter((a) => a !== archetype),
      ...(exists ? [] : [archetype]),
    ];
    const nextToolkit = deriveMultiProfileToolkitAdaptations({
      vector6D: state.universal6DVector,
      overshootRatePct: state.onboardingFittsOvershootRatePct,
      explicitArchetypeOverrides: nextArchetypes,
      previousToolkit: state.multiProfileToolkit,
      changedNeed: archetype,
    });
    const nextSdui = computePolymorphicWorkspaceDirective({
      contextVectorCt: state.situationalContextCt,
      clinicalVerdict: state.clinicalVerdict,
      backspaceMotorNeighborCount: state.latestTelemetrySample.backspaceMotorNeighborCount,
      pointerWiperSweeps: state.latestTelemetrySample.pointerWiperSweeps,
      ...resolveEffectiveSduiReadingAndOvershoot(state, {
        activeArchetypes: effectiveComfortNeeds(nextToolkit),
      }),
      activeRemoteKeyOverride: state.lastRemoteTrigger?.key,
      stormyEveningSafetyNetActive: state.stormyEveningSafetyNetActive,
      activeAutonomyTier: state.activeAutonomyTier,
    });
    const nextMinTargetSizePx = resolveEffectiveMinTargetSizePx({
      pointingDevice: state.pointingDevice,
      overshootRatePct: state.onboardingFittsOvershootRatePct,
      activeArchetypes: effectiveComfortNeeds(nextToolkit),
      trackpadGenomeMinPx:
        state.activeGenome.double_task_arbitration.target_min_size_trackpad_px,
    });
    set({
      multiProfileToolkit: nextToolkit,
      sduiLayoutDirective: nextSdui,
      minTargetSizePx: nextMinTargetSizePx,
    });
  },

  // --- ACTIONS JALON 5 ---
  recordCriticalSensorObservation: (patch) => {
    const state = get();
    const safePatch: Partial<CriticalSensors5DInput> = {};
    for (const [k, v] of Object.entries(patch)) {
      if (typeof v === 'boolean') {
        (safePatch as Record<string, unknown>)[k] = v;
      } else if (typeof v === 'number' && Number.isFinite(v)) {
        (safePatch as Record<string, unknown>)[k] = Math.max(0, v);
      }
    }
    const nextInput: CriticalSensors5DInput = {
      ...state.criticalSensorsInput,
      ...safePatch,
    };
    if (Object.keys(safePatch).every((key) => key === 'didSelectSuggestedData')) {
      set({ criticalSensorsInput: nextInput });
      return state.criticalSensorsReport;
    }
    const nextReport = evaluateCriticalSensors5D(nextInput);
    const nextConfidence = Math.min(
      99,
      Math.max(40, Math.round(nextReport.overallSovereigntyIndexPct * 0.92 + 8))
    );
    set({
      criticalSensorsInput: nextInput,
      criticalSensorsReport: nextReport,
      epistemicConfidenceIndexPct: nextConfidence,
    });
    return nextReport;
  },

  recordGlitchResolution: (didCatchWithF6) => set(glitchResolution(get(), didCatchWithF6)),

  archiveDivergentNugget: (nugget) =>
    set((state) => {
      const baseNuggetId = nugget.id.trim() || `nugget-${Date.now()}`;
      const stampedNugget: DivergentNuggetEntry = {
        ...nugget,
        id: baseNuggetId,
        capturedAtIso: new Date().toISOString(),
      };
      return {
        divergentNuggetsArchive: [
          stampedNugget,
          ...state.divergentNuggetsArchive.filter(
            (n) =>
              n.id !== baseNuggetId &&
              !n.id.startsWith(`${baseNuggetId}-`) &&
              (n.subject !== nugget.subject ||
                n.exercisePromptSummary !== nugget.exercisePromptSummary ||
                n.childRawDivergentIdea.trim().toLowerCase() !== nugget.childRawDivergentIdea.trim().toLowerCase())
          ),
        ],
      };
    }),

  coDesignNewJitWidget: (childPromptFr) => {
    const compiled = synthesizeChildCoDesignedJitWidget(childPromptFr);
    const inventor = get().learnerName || 'l’enfant';
    const coDesignedRfc = ToolingGapRfcProposalSchema.parse({
      rfcId: `rfc-codesign-${compiled.widgetId}`,
      titleFr: `RFC Co-Conception ${inventor} — « ${compiled.dsl.title} » (\`${compiled.widgetId}\`)`,
      targetSubject6e: compiled.dsl.concept_target_6e,
      contextualDataFindingFr: `Outil inventé par ${inventor} dans le Studio de Direction d’Idées : « ${childPromptFr.trim()} ».`,
      proposedWidgetName: compiled.widgetId,
      proposedWidgetSpecFr: `${compiled.dsl.title} (${compiled.dsl.widget_type}) — domaine : ${compiled.dsl.metaphor_domain}.`,
      gitBranchName: `feat/co-design-${compiled.widgetId.slice(0, 24)}`,
      unitTestsStatus: 'NOT_WRITTEN',
      status: 'PENDING_PARENT_APPROVAL',
      sourceOrigin: 'CHILD_CO_DESIGN_STUDIO',
    });
    set((state) => ({
      compiledJitWidgets: [
        compiled,
        ...state.compiledJitWidgets.filter(
          (w) =>
            w.widgetId !== compiled.widgetId &&
            w.dsl.title.trim().toLowerCase() !==
              compiled.dsl.title.trim().toLowerCase()
        ),
      ],
      activeJitWidgetId: compiled.widgetId,
      toolingGapRfcs: [
        coDesignedRfc,
        ...state.toolingGapRfcs.filter(
          (r) =>
            r.rfcId !== coDesignedRfc.rfcId &&
            r.contextualDataFindingFr !== coDesignedRfc.contextualDataFindingFr
        ),
      ],
    }));
    return compiled;
  },

  selectActiveJitWidget: (widgetId) =>
    set((state) => {
      if (!state.compiledJitWidgets.some((w) => w.widgetId === widgetId)) {
        return state;
      }
      return {
        activeJitWidgetId: widgetId,
      };
    }),

  saveStudioCreationPostcard: (postcard) =>
    set((state) => {
      const score = postcard.highSyntacticBaselineScorePct;
      const safePostcardScore = typeof score === 'number' && Number.isFinite(score)
        ? Math.max(0, Math.min(100, score))
        : null;
      return {
        studioPostcards: [
          { ...postcard, highSyntacticBaselineScorePct: safePostcardScore },
          ...state.studioPostcards.filter((p) => p.postcardId !== postcard.postcardId),
        ],
        highSyntacticBaselinePct:
          safePostcardScore === null ? state.highSyntacticBaselinePct : Math.max(state.highSyntacticBaselinePct, safePostcardScore),
      };
    }),

  // --- ACTIONS JALON 6 ---
  recordNewEpisodicBreakthroughNode: (params) =>
    set((state) => {
      const trimmedLabel = (params.labelFr ?? '').trim();
      const trimmedQuote = (params.childBreakthroughQuoteFr ?? '').trim();
      const trimmedConcept = (params.linkedConceptKey ?? '').trim();
      if (!trimmedLabel || !trimmedQuote || !trimmedConcept) {
        return state;
      }

      const targetConceptNode = state.knowledgeGraphNodes.find(
        (n) => n.nodeType === 'CONCEPT' && n.canonicalKey === trimmedConcept
      );
      const vector8d: [number, number, number, number, number, number, number, number] =
        targetConceptNode
          ? [...targetConceptNode.semanticVector8d]
          : [0.9, 0.83, 0.78, 0.17, 0.69, 0.24, 0.86, 0.41];

      const normQuote = trimmedQuote.toLowerCase();
      const author = params.addedBy === 'parent' ? 'parent' : undefined;
      const evictedNodeIds = new Set<string>();
      const deduplicatedNodes = state.knowledgeGraphNodes.filter((n) => {
        if (
          n.nodeType === 'EPISODIC_MEMORY' &&
          n.properties.addedBy === author &&
          n.properties.linkedConceptKey === trimmedConcept &&
          (n.properties.childBreakthroughQuoteFr ?? '').trim().toLowerCase() === normQuote
        ) {
          evictedNodeIds.add(n.nodeId);
          return false;
        }
        return true;
      });

      const nowMs = Date.now();
      const existingNodeIds = new Set(deduplicatedNodes.map((n) => n.nodeId));
      let newNodeId = `node-episode-${nowMs}`;
      let suffix = 1;
      while (existingNodeIds.has(newNodeId)) {
        newNodeId = `node-episode-${nowMs}-${suffix++}`;
      }

      const newEpisode: KnowledgeGraphNode = {
        nodeId: newNodeId,
        nodeType: 'EPISODIC_MEMORY',
        canonicalKey: `ep_${localIsoDay(new Date(nowMs))}_${trimmedConcept}_${nowMs}`,
        labelFr: trimmedLabel,
        properties: {
          episodeDateIso: localIsoDay(new Date(nowMs)),
          linkedConceptKey: trimmedConcept,
          linkedMetaphorKey: state.passions[0]?.id,
          childBreakthroughQuoteFr: trimmedQuote,
          ...(author ? { addedBy: author } : {}),
          breakthroughJoyScore: 0.96,
          analogicalDomainTags: [trimmedConcept],
        },
        semanticVector8d: vector8d,
      };

      const deduplicatedEdges = state.knowledgeGraphEdges.filter(
        (e) => !evictedNodeIds.has(e.sourceNodeId) && !evictedNodeIds.has(e.targetNodeId)
      );

      const newEdge: KnowledgeGraphEdge | null = targetConceptNode
        ? {
            edgeId: `edge-${newNodeId}`,
            sourceNodeId: newNodeId,
            targetNodeId: targetConceptNode.nodeId,
            relationType: 'PRODUCED_BREAKTHROUGH_ON',
            causalWeight: 0.96,
            confidenceInterval: 0.04,
            sampleSize: 1,
            descriptionFr: `Un déclic noté sur « ${targetConceptNode.labelFr} » : « ${trimmedQuote} ».`,
          }
        : null;

      return {
        knowledgeGraphNodes: [newEpisode, ...deduplicatedNodes],
        knowledgeGraphEdges: newEdge
          ? [newEdge, ...deduplicatedEdges]
          : deduplicatedEdges,
      };
    }),

  addGradedExamCopy: (copy) => set(state=>gradedCopyPatch(state,copy)),

  removeGradedExamCopy: (copyId) => {
    const state = get();
    if (!state.gradedExamCopies.some((copy) => copy.id === copyId)) return false;
    // La copie est saisie avec sa propre notion dans le graphe (`addGradedExamCopy`) : elle part avec elle, sinon « Où en sont les notions »
    // garderait la maîtrise papier d'une copie qui n'existe plus.
    const nodeId = examCopyNodeId(copyId);
    set({
      gradedExamCopies: state.gradedExamCopies.filter((copy) => copy.id !== copyId),
      knowledgeGraphNodes: state.knowledgeGraphNodes.filter((node) => node.nodeId !== nodeId),
      knowledgeGraphEdges: state.knowledgeGraphEdges.filter((edge) => edge.sourceNodeId !== nodeId && edge.targetNodeId !== nodeId),
    });
    return true;
  },

  removeHorizonExam: (examId) => {
    const state = get();
    if (!state.horizonExams.some((exam) => exam.examId === examId)) return false;
    // Le contrôle le plus proche pèse sur le contexte et le palier d'autonomie : retiré, ils sont recalculés comme à chaque changement du radar.
    set(horizonContextPatch(state, state.horizonExams.filter((exam) => exam.examId !== examId)));
    return true;
  },

  addHorizonExam: (params) => {
    const {exam,patch} = prepareHorizonExam(get(),params,localIsoDay(new Date()));
    set(patch);
    return exam;
  },

  toggleHorizonStopover: (examId, stopoverId) =>
    set((state) =>
      horizonContextPatch(
        state,
        state.horizonExams.map((ex) =>
          ex.examId === examId ? toggleHorizonStopoverCompletion(ex, stopoverId) : ex
        )
      )
    ),

  // Ouvrir un indice ne valide aucune réponse. La marque suit uniquement
  // cette présentation, même si on ferme puis rouvre le rappel.
  revealEchoChoices: (shown) => {
    const s=get();
    const card=s.echo20sCatalog.find(e=>e.echoId===shown.echoId);
    if (!card?.series || card.choicesSeen || card.completedStatus!=='DUE_TONIGHT' ||
        card.question20sFr!==shown.question20sFr || card.promotedOnIso!==shown.promotedOnIso ||
        card.contentRevision!==shown.contentRevision || s.echo20sResultsMap[card.echoId]) return;
    set({echo20sCatalog:s.echo20sCatalog.map(e=>e===card ? {...e,choicesSeen:true as const} : e)});
  },

  requestEchoHint: (echoId) => {
    const state = get();
    const card = state.echo20sCatalog.find(e => e.echoId === echoId);
    if (!card || card.completedStatus !== 'DUE_TONIGHT' || state.echo20sResultsMap[echoId] ||
        !card.promotedOnIso || hintWasShown(card) || !shownCard(card)?.hint) return;
    set({ echo20sCatalog: state.echo20sCatalog.map(e => e === card ? { ...e, hintOnIso: e.promotedOnIso } : e) });
  },

  // Seul le clic explicite sur la solution met fin à cette présentation.
  // Une fenêtre restée ouverte ne doit pas dévoiler la variante d’un autre jour ou d'une autre édition.
  viewEchoSolution: (shown) => {
    const state = get();
    const echo = state.echo20sCatalog.find(e => e.echoId === shown.echoId);
    const today = eveningDayKey(new Date());
    if (!echo || !(echo.sourceLessonId || echo.sourceMissionId) || echo.completedStatus !== 'DUE_TONIGHT' ||
        echo.promotedOnIso !== today || state.echo20sResultsMap[echo.echoId] || shown.promotedOnIso !== today ||
        echo.contentRevision !== shown.contentRevision || echo.question20sFr !== shown.question20sFr) return;
    const updated = consultEcho(echo, today);
    const note: Observation | undefined = echo.practice && !state.isSessionQuarantinedOutlier && !state.isAutonomyFrozenByParent
      ? {
          day: today, kind: 'review', outcome: 'shown', consultedOnly: true, source: echo.echoId, questionKey: echoIdentity(echo),
          notion: echo.practice.notion, subject: echo.subject === 'Autre matière' ? echo.subjectLabel ?? echo.subject : echo.subject,
          ...(echo.contentRevision !== undefined && { contentRevision: echo.contentRevision }),
          ...(echo.lessonSubject && { lessonSubject: echo.lessonSubject }),
        }
      : undefined;
    set({
      echo20sCatalog: state.echo20sCatalog.map(e => e === echo ? updated : e),
      ...(note && { practiceLog: compactLog([...state.practiceLog, note]) }),
    });
  },

  submitEcho20sAnswer: (params) => {
    const state = get();
    const challenge = state.echo20sCatalog.find((e) => e.echoId === params.echoId);
    if (!challenge || challenge.completedStatus !== 'DUE_TONIGHT' || state.echo20sResultsMap[params.echoId]) return null;

    const usedReviewHint = params.usedReviewHint || hintWasShown(challenge);
    const numeric=isArithmetic(challenge.practice?.notion);
    const produced=!!params.producedNumber && numeric && !challenge.choicesSeen;
    const english = challenge.series && !challenge.choicesSeen && challenge.subject==='Anglais' ? params.producedEnglish : undefined;
    const recognized=!produced && !english && (!!challenge.series || numeric || !!challenge.choicesSeen || !!params.pickedChoice);
    const rawResult = evaluateEcho20sResponse({
      challenge,
      producedNumber:produced, recognized,
      selectedOptionId: params.selectedOptionId,
      responseTimeMs: params.responseTimeMs,
      hadEpistemicHesitation: params.hadEpistemicHesitation || usedReviewHint,
    });

    const isProtectedFromPenalty =
      state.isSessionQuarantinedOutlier || state.isAutonomyFrozenByParent;
    const keepStage = !rawResult.isCorrect && isProtectedFromPenalty;
    const effectiveHalfLifeDays = keepStage
      ? challenge.currentEbbinghausHalfLifeDays
      : rawResult.updatedEbbinghausHalfLifeDays;
    // Une série a son propre calendrier à partir du jour de la séance.
    // Les autres questions gardent les intervalles historiques après chaque essai.
    const today = eveningDayKey(new Date());
    const plan = challenge.series
      ? nextSeriesDate(challenge.series, challenge.intervalStage, rawResult.isCorrect && !rawResult.hadEpistemicHesitation, today,
          !rawResult.isCorrect && !isProtectedFromPenalty ? consecutiveMisses(challenge) + 1 : 0)
      : planNextEcho({
          stage: challenge.intervalStage,
          isCorrect: rawResult.isCorrect,
          hesitated: rawResult.hadEpistemicHesitation,
          nextIntervalStage: rawResult.nextIntervalStage,
          keepStage,
          eveningKey: today,
        });

    const result: Echo20sResolutionResult = {
      ...rawResult,
      updatedEbbinghausHalfLifeDays: effectiveHalfLifeDays,
      nextIntervalStage: plan.intervalStage,
      // Le message du moteur ne connaît pas la date du prochain passage : pour une question tirée d'une leçon,
      // le parent lit ce qui s'est passé et quand la question revient.
      ...(challenge.sourceLessonId || challenge.sourceMissionId
        ? {
            celebrationOrReanchorMessageFr: describeLessonEchoOutcome({
              isCorrect: rawResult.isCorrect,
              hesitated: rawResult.hadEpistemicHesitation,
              series: !!challenge.series,
              recognized,
              alternate: !!shownStage(challenge)?.retry && (!rawResult.isCorrect || rawResult.hadEpistemicHesitation),
              plan,
            }),
          }
        : {}),
    };

    const nextCatalog = state.echo20sCatalog.map((e): Echo20sFlashChallenge => {
      if (e.echoId !== params.echoId) return e;
      const { dueOnIso: _previousDue, hintOnIso: _previousHint, ...withoutDate } = e;
      return {
        ...withoutDate,
        ...(e.practice && !isProtectedFromPenalty && { practice: observe(e.practice, today, rawResult.isCorrect ? usedReviewHint ? 'hint' : 'correct' : 'miss',
          echoIdentity(e), rawResult.farTransferValidated && !usedReviewHint && !e.practice.events.some(v => v.questionKey === echoIdentity(e)),
          produced ? 'number' : english ?? (recognized ? 'choice' : undefined)) }),
        currentEbbinghausHalfLifeDays: effectiveHalfLifeDays,
        intervalStage: plan.intervalStage,
        daysSinceInitialLearning: e.series ? daysBetweenIsoDays(e.series.start,plan.dueOnIso ?? today) : ECHO_STAGE_DAYS[plan.intervalStage],
        completedStatus: plan.completedStatus,
        ...(plan.dueOnIso ? { dueOnIso: plan.dueOnIso } : {}),
      };
    });

    // Le délai de rappel d'une notion du graphe suit l'écho qui la porte. Une question tirée d'une leçon n'écrit rien dans le
    // graphe, qui n'a pas de notion pour elle : en créer une y poserait une « maîtrise » que personne n'a mesurée. Une notion
    // absente du graphe n'est jamais inventée non plus.
    const nextNodes = challenge.sourceLessonId || challenge.sourceMissionId
      ? state.knowledgeGraphNodes
      : state.knowledgeGraphNodes.map((n) =>
          n.nodeType === 'CONCEPT' && n.canonicalKey === challenge.conceptCanonicalKey
            ? { ...n, properties: { ...n.properties, ebbinghausHalfLifeDays: effectiveHalfLifeDays } }
            : n
        );

    set({
      practiceLog: isProtectedFromPenalty ? state.practiceLog :
        compactLog([...state.practiceLog, ...nextCatalog.filter(e => e.echoId === challenge.echoId).flatMap(evidence)
          .map(event => event.day === today ? { ...event, kind: 'review' as const } : event)]),
      echo20sCatalog: nextCatalog,
      echo20sResultsMap: {
        ...state.echo20sResultsMap,
        [params.echoId]: result,
      },
      knowledgeGraphNodes: nextNodes,
    });

    return result;
  },

  addEchoes: (echoes, extra = []) => {
    const state = get();
    const catalog = revisitLessons(state.echo20sCatalog, echoes);
    const merged = mergeNewEchoes(catalog, echoes, eveningDayKey(new Date()));
    const protectedSession = state.isSessionQuarantinedOutlier || state.isAutonomyFrozenByParent;
    const observations = protectedSession ? [] : [...extra, ...echoes.flatMap(evidence)];
    if (merged.added === 0 && catalog === state.echo20sCatalog && !observations.length) return 0;
    const practiceLog = compactLog([...state.practiceLog, ...catalog.flatMap(evidence), ...observations]);
    const removed = new Set(merged.removedIds);
    const results = Object.fromEntries(Object.entries(state.echo20sResultsMap).filter(([id]) => !removed.has(id)));
    // Un écho dont le jour est déjà arrivé passe tout de suite en `DUE_TONIGHT` (dans la limite de la soirée).
    const eveningKey = eveningDayKey(new Date());
    const planned = promoteDueEchoes({ catalog: planAfterExam(merged.catalog,practiceLog,state.horizonExams), results, eveningKey, guidedCount:guidedCount(practiceLog,eveningKey) });
    set({ practiceLog, echo20sCatalog: planned.catalog, echo20sResultsMap: planned.results });
    return merged.added;
  },

  toggleAutonomyFreezeByParent: () =>
    set((state) => {
      const nextFrozen = !state.isAutonomyFrozenByParent;
      const tierRes = selectActiveAutonomyTier({
        baselineTier: state.baselineAutonomyTier,
        stormyEveningSafetyNetActive: state.stormyEveningSafetyNetActive,
        inferredEnergyScore: state.situationalContextCt.inferredEnergyScore,
        examProximityDays: state.situationalContextCt.examProximityDays,
      });
      const nextAutonomyTier: AutonomyTierNumber = nextFrozen
        ? state.activeAutonomyTier
        : state.isSessionQuarantinedOutlier
          ? (Math.min(state.baselineAutonomyTier, tierRes.activeTier) as AutonomyTierNumber)
          : tierRes.activeTier;
      const sduiLayoutDirective = computePolymorphicWorkspaceDirective({
        contextVectorCt: state.situationalContextCt,
        clinicalVerdict: state.clinicalVerdict,
        backspaceMotorNeighborCount: state.latestTelemetrySample.backspaceMotorNeighborCount,
        pointerWiperSweeps: state.latestTelemetrySample.pointerWiperSweeps,
        ...resolveEffectiveSduiReadingAndOvershoot(state),
        activeRemoteKeyOverride: state.lastRemoteTrigger?.key,
        stormyEveningSafetyNetActive: state.stormyEveningSafetyNetActive,
        activeAutonomyTier: nextAutonomyTier,
      });

      return {
        isAutonomyFrozenByParent: nextFrozen,
        activeAutonomyTier: nextAutonomyTier,
        sduiLayoutDirective,
        lastQuarantineNotice: nextFrozen
          ? AUTONOMY_FROZEN_NOTICE
          : state.isSessionQuarantinedOutlier
            ? QUARANTINE_NOTICE
            : null,
      };
    }),

  runFullNightlyDreamPipeline: () => {
    const state = get();
    const maxVersionInHistory = state.genomeHistory.reduce(
      (max, item) => Math.max(max, item.version),
      state.activeGenome.version
    );
    const nextVersionNumber = maxVersionInHistory + 1;

    const report = runNightlyConsolidationDaemon({
      isSessionQuarantinedOutlier: state.isSessionQuarantinedOutlier,
      isAutonomyFrozenByParent: state.isAutonomyFrozenByParent,
      currentGenomeVersion: state.activeGenome.version,
      targetGenomeVersion: nextVersionNumber,
      currentGenome: state.activeGenome,
    });

    const baseMutation = createNightlyConsolidatedGenomeVersion(state.activeGenome, {
      isQuarantinedOutlier: state.isSessionQuarantinedOutlier,
      isAutonomyFrozenByParent: state.isAutonomyFrozenByParent,
      nextVersionNumber,
    });
    const mutation = report.mutatedGenome
      ? {
          ...baseMutation,
          timestamp: report.mutatedGenome.updated_at,
          genomeSnapshot: report.mutatedGenome,
        }
      : baseMutation;

    if (mutation.blockedByQuarantine) {
      set({
        lastNightlyDreamReport: report,
        lastQuarantineNotice: mutation.whyTraceParent,
      });
      return report;
    }

    const nextGenome = mutation.genomeSnapshot;
    set({
      activeGenome: nextGenome,
      autoDigitsWithoutShift:
        nextGenome.double_task_arbitration.auto_digits_without_shift_in_math,
      clickClickMagneticMode:
        nextGenome.double_task_arbitration.trackpad_click_click_mode,
      minTargetSizePx: resolveEffectiveMinTargetSizePx({
        pointingDevice: state.pointingDevice,
        overshootRatePct: state.onboardingFittsOvershootRatePct,
        activeArchetypes: effectiveComfortNeeds(state.multiProfileToolkit),
        trackpadGenomeMinPx:
          nextGenome.double_task_arbitration.target_min_size_trackpad_px,
      }),
      genomeHistory: trimGenomeHistory([mutation, ...state.genomeHistory]),
      lastNightlyDreamReport: report,
      lastQuarantineNotice: null,
    });

    return report;
  },

  updateToolingGapRfcStatus: (rfcId, status) =>
    set((state) => {
      const nextRfcs = state.toolingGapRfcs.map((rfc) =>
        rfc.rfcId === rfcId ? { ...rfc, status } : rfc
      );

      const targetRfc = state.toolingGapRfcs.find((r) => r.rfcId === rfcId);
      if (!targetRfc) {
        return { toolingGapRfcs: nextRfcs };
      }

      if (status !== 'APPROVED_ACTIVE') {
        // Les micro-outils de base (catalogue de la démonstration) ne dépendent d'aucune RFC.
        const initialWidgetIds = new Set(
          PRESET_JIT_WIDGETS_CATALOG.map((dsl) => dsl.widget_id).filter(Boolean)
        );
        const nextCompiled = state.compiledJitWidgets.filter(
          (w) =>
            initialWidgetIds.has(w.widgetId) ||
            (w.widgetId !== targetRfc.proposedWidgetName &&
              w.dsl.title !== targetRfc.titleFr)
        );
        const nextActiveId = nextCompiled.some(
          (w) => w.widgetId === state.activeJitWidgetId
        )
          ? state.activeJitWidgetId
          : (nextCompiled[0]?.widgetId ?? state.activeJitWidgetId);
        return {
          toolingGapRfcs: nextRfcs,
          compiledJitWidgets: nextCompiled,
          activeJitWidgetId: nextActiveId,
        };
      }

      const existingWidget = state.compiledJitWidgets.find(
        (w) =>
          w.widgetId === targetRfc.proposedWidgetName ||
          w.dsl.title === targetRfc.titleFr
      );
      if (existingWidget) {
        return {
          toolingGapRfcs: nextRfcs,
          activeJitWidgetId: existingWidget.widgetId,
        };
      }

      const synthesized = synthesizeChildCoDesignedJitWidget(
        `${targetRfc.titleFr} ${targetRfc.proposedWidgetSpecFr}`
      );
      const newWidgetId = targetRfc.proposedWidgetName || synthesized.widgetId;
      const approvedWidget: CompiledJitWidgetInstance = {
        ...synthesized,
        widgetId: newWidgetId,
        dsl: {
          ...synthesized.dsl,
          widget_id: newWidgetId,
          // Le titre que l'enfant lira (pas « RFC Auto — … (`…MorpherWidget`) »), et « Inventé par toi » seulement si c'est lui
          // qui a imaginé l'outil (Studio de Direction d'Idées) : une proposition du parent ou du détecteur n'est pas la sienne.
          title: readableToolTitle(targetRfc.titleFr),
          co_designed_by_child: targetRfc.sourceOrigin === 'CHILD_CO_DESIGN_STUDIO',
        },
      };

      const filteredWidgets = state.compiledJitWidgets.filter(
        (w) =>
          w.widgetId !== approvedWidget.widgetId &&
          w.dsl.title !== approvedWidget.dsl.title
      );

      return {
        toolingGapRfcs: nextRfcs,
        compiledJitWidgets: [approvedWidget, ...filteredWidgets],
        activeJitWidgetId: approvedWidget.widgetId,
      };
    }),

  submitToolingGapClusterRfc: (obs) => {
    // Seul le formulaire du Laboratoire (« Soumettre une nouvelle proposition ») appelle cette action : la proposition
    // vient du parent, pas du détecteur de la nuit.
    const proposal = buildRfcProposalFromToolingGapCluster(obs, { origin: 'PARENT_SUBMISSION' });
    if (!proposal) return null;
    set((state) => ({
      toolingGapRfcs: [
        proposal,
        ...state.toolingGapRfcs.filter(
          (r) =>
            r.rfcId !== proposal.rfcId &&
            r.gitBranchName !== proposal.gitBranchName
        ),
      ],
    }));
    return proposal;
  },
}),
    {
      name: CHILD_STORAGE_KEYS.progression,
      version: PROGRESS_STORAGE_VERSION,
      storage: progressStorage,
      migrate: (persisted, version) => {
        migrationAttempted = true;
        return migratePersistedProgress(persisted, version);
      },
      // Au chargement, l'état sauvegardé hier est remis à la date du jour (radar, mode direct).
      // Changer d'enfant relit sa progression (`activateProfile`) : elle passe aussi par ici.
      onRehydrateStorage: () => {
        lessonReconciliation = 'unchanged';
        migrationAttempted = false;
        return state => {
          try {
            // Zustand already writes migrated records. Persist a repaired record of the current version too.
            if (state && lessonReconciliation === 'changed' && !migrationAttempted) {
              progressStorage?.setItem(CHILD_STORAGE_KEYS.progression, {
                state: persistableProgress(state), version: PROGRESS_STORAGE_VERSION,
              });
            }
            state?.syncWithCalendar();
            // « Soirée mise de côté » est ce que le journal enregistre pour ce soir : l'interrupteur le suit après un rechargement.
            state?.syncSessionQuarantine();
            // Les réglages dérivés de la progression ne sont pas enregistrés : relus, ils repartaient du neutre (une aide « lecture
            // accompagnée » ou « saisie allégée », une mission en cours, des niveaux de Dojo ouverts) jusqu'à la prochaine action qui les recalcule.
            state?.refreshDerivedFromProgress();
          } finally {
            lessonReconciliation = 'unchanged';
          }
        };
      },
      partialize: persistableProgress,
      // Le rapport des capteurs se recalcule depuis les mesures sauvegardées (jamais l'inverse).
      merge: (persisted, current) => {
        const profileId = useFamilyStore.getState().activeProfileId;
        if (!isRecord(persisted) && profileId && profileId === profileAwaitingLessonSignets) {
          // Une tentative de reprise n’a pas pu relire la progression. Garder la
          // réserve de ce profil et attendre un autre signal avant de réécrire.
          lessonReconciliation = 'deferred';
          return current;
        }
        // Chaque relecture repart d'une réserve vide (voir `foreignRecords.ts`) : celle de l'enfant précédent ne suit pas le suivant.
        foreign.begin();
        profileAwaitingLessonSignets = null;
        // Un stockage vide est un profil neuf, pas un historique à la provenance inconnue.
        if (!isRecord(persisted)) return current;
        // Ce qui est relu n'est jamais cru sur parole : un champ qui n'a pas le genre de sa valeur de départ est écarté
        // (voir `persistedShape.ts`), et les listes de la soute et des passions ne gardent que des éléments bien formés.
        // Sanitize aussi une sauvegarde de même version (ou dont la version est erronée).
        const normalized = migratePersistedProgress(persisted, PROGRESS_STORAGE_VERSION);
        const saved = keepSameShape(normalizeMissions(normalized), current) as Partial<PersistedProgress>;
        saved.remoteHomeworkReceipts = homeworkReceipts(saved.remoteHomeworkReceipts, saved.remoteHomeworkCursor ?? 0);
        // Ce que le contrôle ci-dessous écarte et qui ressemble à un enregistrement (un objet qui porte son identifiant) est gardé en
        // réserve : c'est peut-être d'une version plus récente.
        const unchecked = { ...saved } as Record<string, unknown>;
        if (Array.isArray(saved.ferryHoldMissions)) {
          saved.ferryHoldMissions = saved.ferryHoldMissions.filter(
            // Une mission dont les étapes ou les plans sont abîmés ne doit pas rendre toute la soute inutilisable.
            // On garde l'objet d'origine valide, y compris les champs ajoutés par une version plus récente.
            (mission) => SlicedHomeworkMissionSchema.safeParse(mission).success
          );
        }
        if (Array.isArray(saved.importedLessons)) saved.importedLessons = saved.importedLessons.flatMap(restoreImportedLesson);
        if (saved.agentReceipts) saved.agentReceipts = Object.fromEntries(Object.entries(saved.agentReceipts).filter(([key, value]) => isUsableAgentReceipt(key, value)));
        if (Array.isArray(saved.passions)) {
          saved.passions = saved.passions.filter(
            (passion) => isRecord(passion) && typeof passion.id === 'string' && typeof passion.label === 'string'
          );
        }
        // Les autres listes d'objets (cartable, pépites, cartes postales, graphe, copies, contrôles, échos, outils, réglages
        // du Précepteur) : un élément qui n'est pas un objet portant son identifiant est écarté, sinon l'écran qui parcourt la
        // liste plante à chaque ouverture. Les objets à la forme fixe sont réparés champ par champ contre leur valeur de départ.
        sanitizePersistedProgress(saved as Record<string, unknown>, current as unknown as Record<string, unknown>);
        // Aucun rêve nocturne ne tourne pour un vrai profil : le rapport est celui d'une simulation sur des échanges d'exemple (échanges,
        // plan du lendemain et explications écrits d'avance), réservée à la démonstration. Un rapport trouvé dans les données d'un vrai
        // profil (sauvegarde, version qui laissait lancer la simulation) n'est pas relu : il ne serait jamais le rêve de cet enfant.
        const readProfile = selectActiveProfile(useFamilyStore.getState());
        if (readProfile && !readProfile.demo && saved.lastNightlyDreamReport) saved.lastNightlyDreamReport = null;
        // Une proposition d'outil enregistrée avant l'état des tests portait `unitTestsPassing: true`, posé d'office : aucun test
        // n'avait jamais tourné. Elle est relue « pas encore écrits ».
        if (Array.isArray(saved.toolingGapRfcs)) {
          saved.toolingGapRfcs = saved.toolingGapRfcs
            .filter((rfc) => isRecord(rfc) && typeof rfc.rfcId === 'string')
            .map((rfc) => {
              const next = { ...rfc, unitTestsStatus: readToolingRfcTestsStatus(rfc) } as ToolingGapRfcProposal & {
                unitTestsPassing?: unknown;
              };
              delete next.unitTestsPassing;
              return next;
            });
        }
        for (const [field, idKey] of FOREIGN_LISTS) foreign.holdRejected(field, unchecked[field], (saved as Record<string, unknown>)[field], idKey);
        foreign.holdRejectedEntries('agentReceipts', unchecked.agentReceipts, saved.agentReceipts);
        if (saved.importedLessons?.length && saved.agentReceipts && Object.values(saved.agentReceipts).includes('retracted')) {
          const evidence = readStartedLessonIds();
          if (!evidence.complete) profileAwaitingLessonSignets = profileId;
          const { importedLessons, agentReceipts } = reconcileWithdrawnLessons(saved.importedLessons, saved.agentReceipts, evidence);
          if (importedLessons.length !== saved.importedLessons.length || agentReceipts !== saved.agentReceipts) {
            lessonReconciliation = 'changed';
          } else if (!evidence.complete) {
            // Keep the legacy record for a later read if the lesson signets were not available.
            lessonReconciliation = 'deferred';
          }
          saved.importedLessons = importedLessons;
          saved.agentReceipts = agentReceipts;
        }
        const merged: PrecepteurState = { ...current, ...saved };
        merged.pendingMissionBluffs = Object.fromEntries(merged.ferryHoldMissions.flatMap(mission => {
          const id = mission.missionId;
          const pending = merged.pendingMissionBluffs[id];
          if (!pending || typeof pending.bluffId !== 'string' || typeof pending.caught !== 'boolean' ||
              merged.completedStepsMap[id]?.[pending.stepNumber] ||
              !mission.steps.some(step => step.stepNumber === pending.stepNumber)) return [];
          return [[id, pending]];
        }));
        // Un état enregistré avec un trou (« 1 et 4 », ouvert avant que les compétences des outils respectent la suite des
        // niveaux) ou en retard sur les compétences acquises est remis d'aplomb à la relecture.
        if (saved.unlockedDojoLevels !== undefined) {
          merged.unlockedDojoLevels = openedDojoLevels(saved.unlockedDojoLevels, merged.completedDojoSkills);
        }
        if (saved.criticalSensorsInput) {
          merged.criticalSensorsReport = evaluateCriticalSensors5D(saved.criticalSensorsInput);
        }
        return merged;
      },
    }
  )
);

registerChildStore(usePrecepteurStore);

export function retryDeferredLessonReconciliation(): void {
  const profileId = useFamilyStore.getState().activeProfileId;
  if (!profileId || profileId !== profileAwaitingLessonSignets || queuedSignetProfile === profileId) return;
  queuedSignetProfile = profileId;
  // Une notification Zustand précède l’écriture des signets. Une relecture d’un
  // autre onglet suspend aussi les écritures jusqu’à la fin de son événement.
  queueMicrotask(() => {
    if (queuedSignetProfile !== profileId) return;
    queuedSignetProfile = null;
    if (profileAwaitingLessonSignets !== profileId || useFamilyStore.getState().activeProfileId !== profileId) return;
    const evidence = readStartedLessonIds();
    if (!evidence.complete && evidence.started.size === 0) return;
    // Repartir de la progression la plus récente, y compris une écriture en attente.
    childStoreHandles().find(handle => handle.name === CHILD_STORAGE_KEYS.progression)?.rehydrate();
  });
}

/* ---------- États de la soirée posés à la main ---------- */

/** Énergie au repos : celle d'un profil neuf, tant que l'enfant n'a rien déclaré. */
const RESTING_ENERGY: EnergyCheckinState = 'CRUISE_MEDIUM';

type EveningFlags = Pick<
  PrecepteurState,
  'energyCheckin' | 'postClimbingActive' | 'hadGradedTestToday' | 'isSessionQuarantinedOutlier' | 'stormyEveningSafetyNetActive'
>;

/** Aucun état de soirée posé : rien à rattacher à un jour. */
function eveningAtRest(flags: EveningFlags): boolean {
  return (
    flags.energyCheckin === RESTING_ENERGY &&
    !flags.postClimbingActive &&
    !flags.hadGradedTestToday &&
    !flags.isSessionQuarantinedOutlier &&
    !flags.stormyEveningSafetyNetActive
  );
}

// Dès qu'un de ces états change (quelle que soit l'action ou le lieu du changement), il est rattaché à la soirée en cours ;
// quand tous sont revenus au repos, plus rien n'est rattaché. En mémoire seulement : rien n'est écrit pour si peu.
usePrecepteurStore.subscribe((state, previous) => {
  if (
    state.energyCheckin === previous.energyCheckin &&
    state.postClimbingActive === previous.postClimbingActive &&
    state.hadGradedTestToday === previous.hadGradedTestToday &&
    state.isSessionQuarantinedOutlier === previous.isSessionQuarantinedOutlier &&
    state.stormyEveningSafetyNetActive === previous.stormyEveningSafetyNetActive
  ) {
    return;
  }
  const key = eveningAtRest(state) ? null : eveningDayKey(new Date());
  if (key === state.eveningContextKey) return;
  inMemoryOnlyDepth += 1;
  try {
    usePrecepteurStore.setState({ eveningContextKey: key });
  } finally {
    inMemoryOnlyDepth -= 1;
  }
});

// « Soirée mise de côté » suit le journal des séances, qui est ce qui est enregistré : une soirée mise de côté ou reprise en compte
// ailleurs (Espace Parents, une autre fenêtre, la relecture du journal après la progression) allume ou éteint l'interrupteur.
// (Le geste de l'interrupteur écrit d'abord son état, puis le journal : l'écho de ce dernier ne change rien.)
useJournalStore.subscribe((state, previous) => {
  if (state.quarantinedDays === previous.quarantinedDays) return;
  usePrecepteurStore.getState().syncSessionQuarantine();
});

/* ---------- Le journal nourrit le verdict du soir ---------- */

// Le journal apporte au verdict de contexte le temps de démarrage du soir et le rythme habituel de l'enfant (`journalTtfk.ts`). Dès
// qu'une étape réussie (ou une soirée mise de côté) change ce relevé, le verdict est recalculé : chaque étape rapproche le verdict de ce
// que l'enfant vit, et le journal peut se relire après la progression au chargement. En mémoire seulement : rien n'est écrit.
useJournalStore.subscribe((journal, previous) => {
  if (journal.events === previous.events && journal.quarantinedDays === previous.quarantinedDays) return;
  if (isDemoProfileActive()) return;
  const state = usePrecepteurStore.getState();
  if (!sameTtfkMeasures(ttfkMeasuresOf(state.latestTelemetrySample), journalMeasures())) state.refreshDerivedFromProgress();
});


