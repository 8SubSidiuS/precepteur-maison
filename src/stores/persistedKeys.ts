/**
 * Champs réellement enregistrés par chaque store d'un enfant (ce que `persist` écrit dans `state`).
 * Module PUR, partagé par les stores et par le format de sauvegarde (`backupFormat.ts`, importable côté
 * serveur) : une sauvegarde reçue du réseau ou d'un fichier ne garde, dans `state`, que ces champs. Un
 * fichier ne peut donc jamais réécrire le nom d'une action du store (`completeWelcome`, `setChildName`…
 * remplacés par du texte au moment de la relecture).
 *
 * Un test (`backup.dom.test.ts`) compare cette table aux stores eux-mêmes : ajouter un champ à un store
 * sans l'ajouter ici fait échouer la suite, au lieu de le laisser disparaître d'une restauration.
 */

import { CHILD_STORAGE_KEYS } from './storageKeys';

/**
 * [REFONTE UX] Champs sauvegardés localement : la progression de l'enfant ne doit jamais
 * disparaître au rechargement (auto-sauvegarde permanente). Les dérivés de contexte
 * (C(t), verdicts, directives SDUI) sont recalculés et ne sont donc pas persistés.
 * [MULTI-ENFANTS] Sauvegarde propre à chaque profil (`precepteur-progression@<profil>`), y compris
 * les mesures qui lui appartiennent : calibration, vecteur 6D, bouclier, confiance, micro-outils.
 * Utilisée par `usePrecepteurStore` (`partialize`) : la liste ne peut pas diverger du store.
 */
export const PERSISTED_PROGRESS_KEYS = [
  'learnerName',
  'gradeLevel',
  'passions',
  'passionDosageMode',
  'directModeTonightActive',
  'directModeTonightEveningKey',
  'pointingDevice',
  'pointingDeviceManuallySet',
  'ferryHoldMissions',
  'importedLessons',
  'agentReceipts',
  'remoteHomeworkCursor',
  'remoteHomeworkCursorKey',
  'remoteHomeworkInboxId',
  'remoteHomeworkReceipts',
  'activeMissionId',
  'activeStepIndex',
  'completedStepsMap',
  'flashRetries',
  'answerReviews',
  'correctionAttempts',
  'homeworkDecisions',
  'pendingMissionBluffs',
  'childDraftTracesMap',
  'decompositionPlans',
  'flashValidationPassedMap',
  'flashEvidenceMap',
  'learningEvidenceVersion',
  'includeChildDraftInPap',
  'unlockedDojoLevels',
  'completedDojoSkills',
  'cartableFiles',
  'onboardingCompleted',
  'welcomeTrials',
  'baselineAutonomyTier',
  'isAutonomyFrozenByParent',
  'divergentNuggetsArchive',
  'studioPostcards',
  'knowledgeGraphNodes',
  'knowledgeGraphEdges',
  'gradedExamCopies',
  'recentExams',
  'horizonExams',
  'echo20sResultsMap',
  'activeGenome',
  'genomeHistory',
  'onboardingNeutralIkiMs',
  'onboardingFittsOvershootRatePct',
  'onboardingF1CrashTestPassed',
  'universal6DVector',
  'multiProfileToolkit',
  'activeAutonomyTier',
  'activeIntraStepCran',
  'cranSemantics',
  'consecutiveAuthenticWinsAtCran',
  'criticalSensorsInput',
  'epistemicConfidenceIndexPct',
  'compiledJitWidgets',
  'activeJitWidgetId',
  'highSyntacticBaselinePct',
  'practiceLog',
  'echo20sCatalog',
  'toolingGapRfcs',
  'lastNightlyDreamReport',
] as const;

/** Clé de base d'un store → champs de son `state` qui sont enregistrés. */
export const PERSISTED_STATE_KEYS: Readonly<Record<string, readonly string[]>> = {
  [CHILD_STORAGE_KEYS.profil]: [
    'childName',
    'parentNickname',
    'age',
    'ageBandOverride',
    'colorMode',
    'accent',
    'readingFont',
    'textScale',
    'extraSpacing',
    'reducedMotion',
    'soundOn',
    'readAloudOn',
    'autoReadOn',
    'ambient',
    'companion',
    'univers',
    'hasCompletedWelcome',
    'workedDays',
    'freedMinutesTotal',
    'carnetCosmetics',
    'mascotLook',
    'mascotCalm',
    'mascotStageSeen',
    'writingHand',
    'gradeLevel',
  ],
  [CHILD_STORAGE_KEYS.progression]: PERSISTED_PROGRESS_KEYS,
  [CHILD_STORAGE_KEYS.lecons]: ['done', 'resume', 'maps', 'resumeExamIds', 'puzzles', 'roles', 'practice', 'shelf', 'createdAt'],
  [CHILD_STORAGE_KEYS.astuces]: ['tips'],
  [CHILD_STORAGE_KEYS.horsPiste]: ['manches', 'resolus', 'brouillons', 'brouillonPhares', 'brouillonRobot', 'brouillonMachine', 'brouillonFabrique', 'brouillonFlatterie', 'brouillonEstimation', 'brouillonBluff', 'croquis'],
  [CHILD_STORAGE_KEYS.carnet]: ['stamps', 'fresh', 'opened', 'welcome', 'milestonesSeen', 'milestonesNew'],
  [CHILD_STORAGE_KEYS.outils]: ['drafts'],
  [CHILD_STORAGE_KEYS.dojoEssais]: ['attempted'],
  [CHILD_STORAGE_KEYS.journal]: ['events', 'quarantinedDays', 'parentQuarantinedDays'],
};

/**
 * Champs qu'une version précédente enregistrait et que celle-ci n'enregistre plus, par store. L'état partagé de la famille
 * (`src/ui/sync/sharedState.ts`) prend un champ inconnu pour celui d'une version plus récente et attend sa mise à jour : sans cette
 * liste, retirer un champ d'un store arrêterait le partage sur tous les appareils à jour tant qu'un appareil resté à l'ancienne
 * version l'enverrait. Retirer un champ de la table ci-dessus, c'est l'ajouter ici.
 */
export const RETIRED_STATE_KEYS: Readonly<Record<string, readonly string[]>> = {};
