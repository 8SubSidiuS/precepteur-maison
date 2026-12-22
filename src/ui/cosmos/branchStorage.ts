/**
 * Stockage local durable de l'Observatoire cosmique (IndexedDB par profil + garde de génération
 * et de révision de session).
 *
 * Règles du plan d'architecture (Jalons 1 & 2) :
 * - Les sessions (progression indépendante de chaque atelier guidé) et les branches expérimentales
 *   sont enregistrées sur cet appareil (hors sauvegarde familiale JSON de 1 Mio).
 * - Chaque enregistrement stocke `profileId`, `profileGeneration`, `sessionRevision` (monotone)
 *   ou `branchRevision`, les métadonnées de version (`schemaVersion`, `datasetId`, `datasetVersion`,
 *   `modelId@version`) et l'état initial + les commandes sérialisées.
 * - Migration v1 -> v2 vérifiée vers une nouvelle copie ; toute version de schéma ou de modèle
 *   inconnue est refusée explicitement avant tout calcul et l'original reste intact dans le stockage.
 * - L'enregistrement n'est confirmé qu'après validation de la transaction IndexedDB.
 * - Une génération partagée par profil (en mémoire + `localStorage` hors clés enfant + IndexedDB)
 *   est incrémentée lors de toute purge (`scheduleProfileCosmosDeletion`, appelée par `deleteProfile`
 *   dans `src/stores/profiles.ts`).
 * - À l'intérieur de la transaction `readwrite` de `saveSession()`, `existing.sessionRevision` est
 *   comparée à `expectedSessionRevision` : un onglet obsolète est refusé (`STALE_SESSION_REVISION`)
 *   et reçoit `latestSession` afin de ne jamais écraser une leçon terminée dans un autre onglet.
 *   Seule une réinitialisation intentionnelle (« Recommencer », `forceReset: true`) écrase explicitement
 *   en incrémentant `sessionRevision`.
 */

import type { CosmosCommand } from '@/engines/cosmos/types';
import { browserLocalStorage } from '@/stores/storageKeys';

export const COSMOS_BRANCH_SCHEMA_VERSION_V1 = 'cosmos-branch/1.0' as const;
export const COSMOS_BRANCH_SCHEMA_VERSION = 'cosmos-branch/2.0' as const;
export const COSMOS_SESSION_SCHEMA_VERSION_V1 = 'cosmos-session/1.0' as const;
export const COSMOS_SESSION_SCHEMA_VERSION = 'cosmos-session/2.0' as const;

export type SupportedCosmosBranchSchemaVersion =
  | typeof COSMOS_BRANCH_SCHEMA_VERSION_V1
  | typeof COSMOS_BRANCH_SCHEMA_VERSION;

export type SupportedCosmosSessionSchemaVersion =
  | typeof COSMOS_SESSION_SCHEMA_VERSION_V1
  | typeof COSMOS_SESSION_SCHEMA_VERSION;

/** Clé hors clés enfant : survit à `removeChildKeys(profileId)` pour empêcher toute écriture tardive. */
export const COSMOS_PROFILE_GENERATIONS_KEY = 'precepteur-cosmos-profile-generations-v1';

const DB_NAME = 'precepteur-cosmos-branches-v1';
const DB_VERSION = 2;
const STORE_BRANCHES = 'branches';
const STORE_SESSIONS = 'sessions';
const STORE_GENERATIONS = 'profileGenerations';

/** Instantané minimal de l'état initial d'une branche expérimentale sauvegardée. */
export interface SavedBranchInitialState {
  readonly instantTdbSec: number;
  readonly instantUtcIso: string;
  readonly siteId: string;
  readonly datasetId: string;
  readonly datasetVersion: string;
  readonly sceneId?: string;
  readonly parameters?: Readonly<Record<string, number>>;
}

export interface SavedCosmosBranch {
  readonly key: string;
  readonly profileId: string;
  readonly profileGeneration: number;
  readonly branchId: string;
  readonly branchRevision: number;
  readonly schemaVersion: SupportedCosmosBranchSchemaVersion;
  readonly modelId: string;
  readonly modelVersion: string;
  /** Identifiant versionné `modelId@modelVersion`. */
  readonly modelKey: string;
  readonly datasetId: string;
  readonly datasetVersion: string;
  readonly sceneId?: string;
  readonly labelFr?: string;
  readonly initialInstantTdbSec: number;
  readonly siteId: string;
  readonly initialState: SavedBranchInitialState;
  readonly commands: readonly CosmosCommand[];
  readonly highestSequence?: number;
  /** Pas Verlet final atteint avant sauvegarde (permet de rejouer les pas après les commandes). */
  readonly targetTick?: number;
  /** Pas fixe Verlet (en secondes) de la branche sauvegardée. */
  readonly stepSec?: number;
  readonly savedAtIso: string;
  readonly migratedFromVersion?: string;
}

export interface SaveBranchInput {
  readonly profileId: string;
  readonly expectedProfileGeneration: number;
  readonly branchId: string;
  readonly expectedBranchRevision: number | null;
  readonly modelId: string;
  readonly modelVersion: string;
  readonly datasetId?: string;
  readonly datasetVersion: string;
  readonly sceneId?: string;
  readonly labelFr?: string;
  readonly initialInstantTdbSec: number;
  readonly initialUtcIso?: string;
  readonly siteId: string;
  readonly initialState?: SavedBranchInitialState;
  readonly commands: readonly CosmosCommand[];
  readonly highestSequence?: number;
  readonly targetTick?: number;
  readonly stepSec?: number;
}

export type SaveBranchResult =
  | { readonly ok: true; readonly record: SavedCosmosBranch }
  | {
      readonly ok: false;
      readonly reason: 'STALE_PROFILE_GENERATION' | 'STALE_BRANCH_REVISION' | 'STORAGE_ERROR';
      readonly messageFr: string;
    };

export type MigrateBranchResult =
  | {
      readonly ok: true;
      readonly branch: SavedCosmosBranch;
      readonly migrated: boolean;
    }
  | {
      readonly ok: false;
      readonly reason: 'UNKNOWN_SCHEMA_VERSION' | 'UNSUPPORTED_MODEL_VERSION' | 'CORRUPTED_BRANCH';
      readonly messageFr: string;
      /** Enregistrement brut conservé intact afin de ne jamais détruire une archive incompatible. */
      readonly preservedRaw: unknown;
    };

/** Progression indépendante sauvegardée pour un atelier guidé donné (Atelier 1, Atelier 2, etc.). */
export interface LabProgressRecord {
  readonly activeStepIndex: number;
  readonly selectedChoiceByStep: Readonly<Record<string, string>>;
  readonly completedSteps: Readonly<Record<string, boolean>>;
  readonly sliderTouched: boolean;
  readonly comparisonExplanation: string;
  readonly comparisonSameInstant: boolean;
  readonly sameInstantChoiceId: string | null;
  readonly sameInstantCorrect: boolean;
  readonly variantTested?: boolean;
  readonly returnedToObserver?: boolean;
}

/** Progression durable d'un enfant dans l'Observatoire cosmique (par profil, sur cet appareil). */
export interface SavedCosmosSession {
  readonly profileId: string;
  readonly profileGeneration: number;
  /** Révision monotone vérifiée dans la transaction IndexedDB (empêche un ancien onglet d'écraser un onglet avancé). */
  readonly sessionRevision: number;
  readonly schemaVersion: SupportedCosmosSessionSchemaVersion;
  readonly datasetVersion: string;
  readonly activeLabId: string;
  readonly activeSceneId?: string;
  readonly activeStepIndex: number;
  readonly selectedChoiceByStep: Readonly<Record<string, string>>;
  readonly completedSteps: Readonly<Record<string, boolean>>;
  readonly sliderTouched: boolean;
  readonly comparisonExplanation: string;
  readonly comparisonSameInstant: boolean;
  readonly sameInstantChoiceId: string | null;
  readonly sameInstantCorrect: boolean;
  /** Progression indépendante par identifiant d'atelier guidé (`lab-1-phases-lune`, `lab-2-eclipses`, ...). */
  readonly labProgressByLabId: Readonly<Record<string, LabProgressRecord>>;
  readonly panelMode: 'guided' | 'free';
  readonly instantTdbSec: number;
  readonly siteId: string;
  readonly preferredRendererMode: '2d' | 'webgpu';
  readonly pipFovDeg: number;
  readonly savedAtIso: string;
}

export interface SaveSessionInput {
  readonly profileId: string;
  readonly expectedProfileGeneration: number;
  /** Dernière révision de session connue par cet onglet (0 si aucune session encore chargée). */
  readonly expectedSessionRevision?: number;
  /** Vrai uniquement sur clic intentionnel « Recommencer » : autorise la remise à zéro avec incrément de révision. */
  readonly forceReset?: boolean;
  readonly datasetVersion: string;
  readonly activeLabId: string;
  readonly activeSceneId?: string;
  readonly activeStepIndex: number;
  readonly selectedChoiceByStep: Readonly<Record<string, string>>;
  readonly completedSteps: Readonly<Record<string, boolean>>;
  readonly sliderTouched: boolean;
  readonly comparisonExplanation: string;
  readonly comparisonSameInstant?: boolean;
  readonly sameInstantChoiceId?: string | null;
  readonly sameInstantCorrect?: boolean;
  readonly labProgressByLabId?: Readonly<Record<string, LabProgressRecord>>;
  readonly panelMode: 'guided' | 'free';
  readonly instantTdbSec: number;
  readonly siteId: string;
  readonly preferredRendererMode: '2d' | 'webgpu';
  readonly pipFovDeg: number;
}

export type SaveSessionResult =
  | { readonly ok: true; readonly record: SavedCosmosSession }
  | {
      readonly ok: false;
      readonly reason: 'STALE_SESSION_REVISION';
      readonly latestSession: SavedCosmosSession;
      readonly messageFr: string;
    }
  | {
      readonly ok: false;
      readonly reason: 'STALE_PROFILE_GENERATION' | 'SESSION_REMOVED' | 'STORAGE_ERROR';
      readonly messageFr: string;
    };

export interface CosmosBranchRepository {
  getProfileGeneration(profileId: string): Promise<number>;
  saveBranch(input: SaveBranchInput): Promise<SaveBranchResult>;
  listBranches(profileId: string): Promise<readonly SavedCosmosBranch[]>;
  /** Charge une branche brute (pour contrôle/migration sécurisée sans altérer l'original). */
  loadRawBranch?(profileId: string, branchId: string): Promise<unknown | null>;
  /** Injecte un enregistrement brut en test (ex. v1 ou version future inconnue) sans altération. */
  putRawBranchForTest?(profileId: string, branchId: string, rawRecord: unknown): Promise<void>;
  saveSession(input: SaveSessionInput): Promise<SaveSessionResult>;
  loadSession(profileId: string): Promise<SavedCosmosSession | null>;
  purgeProfile(
    profileId: string,
    minNextGeneration?: number
  ): Promise<{ readonly nextGeneration: number }>;
  resetForTest?(): Promise<void>;
}

const memoryGenerationFloor = new Map<string, number>();

function readGenerationFloorFromStorage(): Record<string, number> {
  try {
    const raw = browserLocalStorage()?.getItem(COSMOS_PROFILE_GENERATIONS_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof v === 'number' && Number.isInteger(v) && v >= 0) out[k] = v;
    }
    return out;
  } catch {
    return {};
  }
}

/**
 * Lit la génération minimale partagée entre onglets pour `profileId`.
 * Garantit qu'une purge exécutée depuis un autre onglet invalide immédiatement les écritures tardives.
 */
export function getSharedCosmosProfileGeneration(profileId: string): number {
  const fromStorage = readGenerationFloorFromStorage()[profileId] ?? 0;
  const fromMemory = memoryGenerationFloor.get(profileId) ?? 0;
  return Math.max(fromStorage, fromMemory);
}

/** Synchronise sans ré-incrémenter le plancher de génération partagé (`Math.max(current, floor)`). */
function syncSharedCosmosProfileGenerationFloor(profileId: string, floor: number): number {
  const synced = Math.max(getSharedCosmosProfileGeneration(profileId), floor);
  memoryGenerationFloor.set(profileId, synced);
  try {
    const storage = browserLocalStorage();
    if (storage) {
      const map = readGenerationFloorFromStorage();
      map[profileId] = Math.max(map[profileId] ?? 0, synced);
      storage.setItem(COSMOS_PROFILE_GENERATIONS_KEY, JSON.stringify(map));
    }
  } catch {
    // Stockage plein ou indisponible : le plancher mémoire reste actif.
  }
  return synced;
}

function advanceSharedCosmosProfileGeneration(profileId: string, minNext?: number): number {
  const next = Math.max(getSharedCosmosProfileGeneration(profileId) + 1, minNext ?? 0);
  return syncSharedCosmosProfileGenerationFloor(profileId, next);
}

export function resetSharedCosmosGenerationsForTest(): void {
  memoryGenerationFloor.clear();
  try {
    browserLocalStorage()?.removeItem(COSMOS_PROFILE_GENERATIONS_KEY);
  } catch {
    // Rien à nettoyer.
  }
}

function branchKey(profileId: string, branchId: string): string {
  return `${profileId}::${branchId}`;
}

export function formatModelKey(modelId: string, modelVersion: string): string {
  return `${modelId}@${modelVersion}`;
}

/**
 * Valide et migre une branche sauvegardée (v1 -> v2) vers une nouvelle copie vérifiée.
 * - Préserve strictement l'original en cas de version inconnue ou de modèle non pris en charge.
 * - Produit un message explicite en français avant tout calcul.
 */
export function migrateSavedBranch(
  raw: unknown,
  supportedModelKeys?: readonly string[]
): MigrateBranchResult {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      ok: false,
      reason: 'CORRUPTED_BRANCH',
      messageFr: 'Ce réglage enregistré est abîmé. Il ne peut pas s’ouvrir. Tu peux en créer un nouveau.',
      preservedRaw: raw,
    };
  }

  const candidate = raw as Record<string, unknown>;
  const schemaVersion = candidate.schemaVersion;

  if (
    schemaVersion !== COSMOS_BRANCH_SCHEMA_VERSION &&
    schemaVersion !== COSMOS_BRANCH_SCHEMA_VERSION_V1
  ) {
    return {
      ok: false,
      reason: 'UNKNOWN_SCHEMA_VERSION',
      messageFr: 'Ce réglage vient d’une autre version de l’Observatoire. Il ne peut pas s’ouvrir ici, mais il reste enregistré sur cet appareil.',
      preservedRaw: raw,
    };
  }

  const profileId = typeof candidate.profileId === 'string' ? candidate.profileId : '';
  const branchId = typeof candidate.branchId === 'string' ? candidate.branchId : '';
  const modelId = typeof candidate.modelId === 'string' ? candidate.modelId : '';
  const modelVersion = typeof candidate.modelVersion === 'string' ? candidate.modelVersion : '';
  const datasetVersion =
    typeof candidate.datasetVersion === 'string' ? candidate.datasetVersion : '';
  const siteId = typeof candidate.siteId === 'string' ? candidate.siteId : '';
  const initialInstantTdbSec =
    typeof candidate.initialInstantTdbSec === 'number' &&
    Number.isFinite(candidate.initialInstantTdbSec)
      ? candidate.initialInstantTdbSec
      : Number.NaN;

  if (
    !profileId ||
    !branchId ||
    !modelId ||
    !modelVersion ||
    !datasetVersion ||
    !siteId ||
    !Number.isFinite(initialInstantTdbSec) ||
    !Array.isArray(candidate.commands)
  ) {
    return {
      ok: false,
      reason: 'CORRUPTED_BRANCH',
      messageFr: 'Il manque des informations dans ce réglage enregistré. Il ne peut pas s’ouvrir. Tu peux en créer un nouveau.',
      preservedRaw: raw,
    };
  }

  const modelKey =
    typeof candidate.modelKey === 'string' && candidate.modelKey.includes('@')
      ? candidate.modelKey
      : formatModelKey(modelId, modelVersion);

  if (
    supportedModelKeys &&
    supportedModelKeys.length > 0 &&
    !supportedModelKeys.includes(modelKey)
  ) {
    return {
      ok: false,
      reason: 'UNSUPPORTED_MODEL_VERSION',
      messageFr: 'Ce réglage a été fait avec une autre version des calculs. Il ne peut pas s’ouvrir ici, mais il reste enregistré sur cet appareil.',
      preservedRaw: raw,
    };
  }

  const datasetId =
    typeof candidate.datasetId === 'string' && candidate.datasetId.length > 0
      ? candidate.datasetId
      : datasetVersion.includes('2026.05')
        ? 'lunation-2026-05-de441'
        : datasetVersion;

  const rawInitial =
    candidate.initialState && typeof candidate.initialState === 'object'
      ? (candidate.initialState as Partial<SavedBranchInitialState>)
      : null;

  const initialState: SavedBranchInitialState = {
    instantTdbSec:
      typeof rawInitial?.instantTdbSec === 'number' && Number.isFinite(rawInitial.instantTdbSec)
        ? rawInitial.instantTdbSec
        : initialInstantTdbSec,
    instantUtcIso:
      typeof rawInitial?.instantUtcIso === 'string' && rawInitial.instantUtcIso.length > 0
        ? rawInitial.instantUtcIso
        : '',
    siteId:
      typeof rawInitial?.siteId === 'string' && rawInitial.siteId.length > 0
        ? rawInitial.siteId
        : siteId,
    datasetId:
      typeof rawInitial?.datasetId === 'string' && rawInitial.datasetId.length > 0
        ? rawInitial.datasetId
        : datasetId,
    datasetVersion:
      typeof rawInitial?.datasetVersion === 'string' && rawInitial.datasetVersion.length > 0
        ? rawInitial.datasetVersion
        : datasetVersion,
    sceneId:
      typeof rawInitial?.sceneId === 'string'
        ? rawInitial.sceneId
        : typeof candidate.sceneId === 'string'
          ? candidate.sceneId
          : undefined,
    parameters:
      rawInitial?.parameters && typeof rawInitial.parameters === 'object'
        ? { ...rawInitial.parameters }
        : undefined,
  };

  const migrated = schemaVersion === COSMOS_BRANCH_SCHEMA_VERSION_V1;
  const branch: SavedCosmosBranch = {
    key:
      typeof candidate.key === 'string' && candidate.key.length > 0
        ? candidate.key
        : branchKey(profileId, branchId),
    profileId,
    profileGeneration:
      typeof candidate.profileGeneration === 'number' &&
      Number.isInteger(candidate.profileGeneration) &&
      candidate.profileGeneration >= 0
        ? candidate.profileGeneration
        : 0,
    branchId,
    branchRevision:
      typeof candidate.branchRevision === 'number' &&
      Number.isInteger(candidate.branchRevision) &&
      candidate.branchRevision >= 0
        ? candidate.branchRevision
        : 1,
    schemaVersion: COSMOS_BRANCH_SCHEMA_VERSION,
    modelId,
    modelVersion,
    modelKey,
    datasetId,
    datasetVersion,
    sceneId: typeof candidate.sceneId === 'string' ? candidate.sceneId : initialState.sceneId,
    labelFr: typeof candidate.labelFr === 'string' ? candidate.labelFr : undefined,
    initialInstantTdbSec,
    siteId,
    initialState,
    commands: [...(candidate.commands as CosmosCommand[])],
    highestSequence: typeof candidate.highestSequence === 'number' &&
      Number.isSafeInteger(candidate.highestSequence) && candidate.highestSequence >= 0
      ? candidate.highestSequence : undefined,
    targetTick:
      typeof candidate.targetTick === 'number' &&
      Number.isInteger(candidate.targetTick) &&
      candidate.targetTick >= 0
        ? candidate.targetTick
        : undefined,
    stepSec:
      typeof candidate.stepSec === 'number' &&
      Number.isFinite(candidate.stepSec) &&
      candidate.stepSec > 0
        ? candidate.stepSec
        : undefined,
    savedAtIso:
      typeof candidate.savedAtIso === 'string' ? candidate.savedAtIso : new Date().toISOString(),
    migratedFromVersion: migrated
      ? COSMOS_BRANCH_SCHEMA_VERSION_V1
      : typeof candidate.migratedFromVersion === 'string'
        ? candidate.migratedFromVersion
        : undefined,
  };

  return { ok: true, branch, migrated };
}

// Les enregistrements v1 sans révision sont aussi migrés vers la révision 1 à la lecture.
function storedBranchRevision(record: Partial<SavedCosmosBranch> | undefined): number | null {
  if (!record) return null;
  const revision = record.branchRevision;
  return typeof revision === 'number' && Number.isSafeInteger(revision) && revision >= 0 ? revision : 1;
}

function buildBranchRecord(
  input: SaveBranchInput,
  currentGen: number,
  key: string
): SavedCosmosBranch {
  const datasetId =
    input.datasetId && input.datasetId.length > 0
      ? input.datasetId
      : input.datasetVersion.includes('2026.05')
        ? 'lunation-2026-05-de441'
        : input.datasetVersion;
  const initialState: SavedBranchInitialState = input.initialState
    ? {
        ...input.initialState,
        parameters: input.initialState.parameters ? { ...input.initialState.parameters } : undefined,
      }
    : {
        instantTdbSec: input.initialInstantTdbSec,
        instantUtcIso: input.initialUtcIso ?? '',
        siteId: input.siteId,
        datasetId,
        datasetVersion: input.datasetVersion,
        sceneId: input.sceneId,
      };
  return {
    key,
    profileId: input.profileId,
    profileGeneration: currentGen,
    branchId: input.branchId,
    branchRevision: (input.expectedBranchRevision ?? 0) + 1,
    schemaVersion: COSMOS_BRANCH_SCHEMA_VERSION,
    modelId: input.modelId,
    modelVersion: input.modelVersion,
    modelKey: formatModelKey(input.modelId, input.modelVersion),
    datasetId,
    datasetVersion: input.datasetVersion,
    sceneId: input.sceneId ?? initialState.sceneId,
    labelFr: input.labelFr,
    initialInstantTdbSec: input.initialInstantTdbSec,
    siteId: input.siteId,
    initialState,
    commands: [...input.commands],
    highestSequence: input.highestSequence,
    targetTick:
      typeof input.targetTick === 'number' &&
      Number.isInteger(input.targetTick) &&
      input.targetTick >= 0
        ? input.targetTick
        : undefined,
    stepSec:
      typeof input.stepSec === 'number' && Number.isFinite(input.stepSec) && input.stepSec > 0
        ? input.stepSec
        : undefined,
    savedAtIso: new Date().toISOString(),
  };
}

function normalizeLabProgressRecord(raw: Partial<LabProgressRecord>): LabProgressRecord {
  return {
    activeStepIndex:
      typeof raw.activeStepIndex === 'number' && Number.isFinite(raw.activeStepIndex)
        ? Math.max(0, Math.floor(raw.activeStepIndex))
        : 0,
    selectedChoiceByStep:
      raw.selectedChoiceByStep && typeof raw.selectedChoiceByStep === 'object'
        ? { ...raw.selectedChoiceByStep }
        : {},
    completedSteps:
      raw.completedSteps && typeof raw.completedSteps === 'object' ? { ...raw.completedSteps } : {},
    sliderTouched: raw.sliderTouched === true,
    comparisonExplanation:
      typeof raw.comparisonExplanation === 'string' ? raw.comparisonExplanation : '',
    comparisonSameInstant: raw.comparisonSameInstant === true,
    sameInstantChoiceId:
      typeof raw.sameInstantChoiceId === 'string' ? raw.sameInstantChoiceId : null,
    sameInstantCorrect: raw.sameInstantCorrect === true,
    variantTested: raw.variantTested === true,
    returnedToObserver: raw.returnedToObserver === true,
  };
}

function normalizeLoadedSession(raw: SavedCosmosSession): SavedCosmosSession {
  const activeProgress: LabProgressRecord = normalizeLabProgressRecord({
    activeStepIndex: raw.activeStepIndex,
    selectedChoiceByStep: raw.selectedChoiceByStep,
    completedSteps: raw.completedSteps,
    sliderTouched: raw.sliderTouched,
    comparisonExplanation: raw.comparisonExplanation,
    comparisonSameInstant: raw.comparisonSameInstant,
    sameInstantChoiceId: raw.sameInstantChoiceId,
    sameInstantCorrect: raw.sameInstantCorrect,
  });

  const normalizedMap: Record<string, LabProgressRecord> = {};
  if (raw.labProgressByLabId && typeof raw.labProgressByLabId === 'object') {
    for (const [labId, prog] of Object.entries(raw.labProgressByLabId)) {
      if (prog && typeof prog === 'object') {
        normalizedMap[labId] = normalizeLabProgressRecord(prog);
      }
    }
  }
  if (!normalizedMap[raw.activeLabId]) {
    normalizedMap[raw.activeLabId] = activeProgress;
  }

  return {
    ...raw,
    sessionRevision:
      typeof raw.sessionRevision === 'number' &&
      Number.isInteger(raw.sessionRevision) &&
      raw.sessionRevision >= 0
        ? raw.sessionRevision
        : 1,
    comparisonSameInstant: raw.comparisonSameInstant === true,
    sameInstantChoiceId:
      typeof raw.sameInstantChoiceId === 'string' ? raw.sameInstantChoiceId : null,
    sameInstantCorrect: raw.sameInstantCorrect === true,
    labProgressByLabId: normalizedMap,
  };
}

function isSupportedSessionSchema(version: unknown): version is SupportedCosmosSessionSchemaVersion {
  return (
    version === COSMOS_SESSION_SCHEMA_VERSION || version === COSMOS_SESSION_SCHEMA_VERSION_V1
  );
}

function buildSessionRecord(
  input: SaveSessionInput,
  currentGen: number,
  nextRev: number
): SavedCosmosSession {
  const currentLabProg = normalizeLabProgressRecord({
    activeStepIndex: input.activeStepIndex,
    selectedChoiceByStep: input.selectedChoiceByStep,
    completedSteps: input.completedSteps,
    sliderTouched: input.sliderTouched,
    comparisonExplanation: input.comparisonExplanation,
    comparisonSameInstant: input.comparisonSameInstant,
    sameInstantChoiceId: input.sameInstantChoiceId,
    sameInstantCorrect: input.sameInstantCorrect,
    variantTested: input.labProgressByLabId?.[input.activeLabId]?.variantTested,
    returnedToObserver: input.labProgressByLabId?.[input.activeLabId]?.returnedToObserver,
  });
  const labProgressByLabId: Record<string, LabProgressRecord> = {};
  if (input.labProgressByLabId) {
    for (const [labId, prog] of Object.entries(input.labProgressByLabId)) {
      labProgressByLabId[labId] = normalizeLabProgressRecord(prog);
    }
  }
  labProgressByLabId[input.activeLabId] = currentLabProg;

  return {
    profileId: input.profileId,
    profileGeneration: currentGen,
    sessionRevision: nextRev,
    schemaVersion: COSMOS_SESSION_SCHEMA_VERSION,
    datasetVersion: input.datasetVersion,
    activeLabId: input.activeLabId,
    activeSceneId: input.activeSceneId,
    activeStepIndex: input.activeStepIndex,
    selectedChoiceByStep: { ...input.selectedChoiceByStep },
    completedSteps: { ...input.completedSteps },
    sliderTouched: input.sliderTouched,
    comparisonExplanation: input.comparisonExplanation,
    comparisonSameInstant: input.comparisonSameInstant === true,
    sameInstantChoiceId: input.sameInstantChoiceId ?? null,
    sameInstantCorrect: input.sameInstantCorrect === true,
    labProgressByLabId,
    panelMode: input.panelMode,
    instantTdbSec: input.instantTdbSec,
    siteId: input.siteId,
    preferredRendererMode: input.preferredRendererMode,
    pipFovDeg: input.pipFovDeg,
    savedAtIso: new Date().toISOString(),
  };
}

function sessionWriteConflict(
  existing: SavedCosmosSession | null,
  input: SaveSessionInput
): Exclude<SaveSessionResult, { ok: true }> | null {
  if (input.forceReset || (existing?.sessionRevision ?? 0) === (input.expectedSessionRevision ?? 0)) {
    return null;
  }
  if (!existing) {
    return {
      ok: false,
      reason: 'SESSION_REMOVED',
      messageFr: 'Cette progression a été supprimée.',
    };
  }
  return {
    ok: false,
    reason: 'STALE_SESSION_REVISION',
    latestSession: existing,
    messageFr: 'La progression enregistrée a changé dans un autre onglet.',
  };
}

/**
 * Dépôt en mémoire utilisé dans les environnements sans IndexedDB (SSR, jsdom) et comme
 * référence déterministe pour les tests de concurrence multi-onglets.
 */
export function createMemoryCosmosBranchRepository(): CosmosBranchRepository {
  const generations = new Map<string, number>();
  const branches = new Map<string, unknown>();
  const sessions = new Map<string, SavedCosmosSession>();

  const effectiveGen = (profileId: string): number =>
    Math.max(generations.get(profileId) ?? 0, getSharedCosmosProfileGeneration(profileId));

  return {
    async getProfileGeneration(profileId) {
      return effectiveGen(profileId);
    },

    async saveBranch(input) {
      const currentGen = effectiveGen(input.profileId);
      if (input.expectedProfileGeneration !== currentGen) {
        return {
          ok: false,
          reason: 'STALE_PROFILE_GENERATION',
          messageFr: 'Rien n’a été enregistré, car le profil a changé entre-temps. Recharge la page, puis réessaie.',
        };
      }
      const key = branchKey(input.profileId, input.branchId);
      const existingRaw = branches.get(key) as Partial<SavedCosmosBranch> | undefined;
      if (storedBranchRevision(existingRaw) !== input.expectedBranchRevision) {
        return {
          ok: false,
          reason: 'STALE_BRANCH_REVISION',
          messageFr:
            'Ce réglage a été modifié dans un autre onglet. Il n’a pas été remplacé.',
        };
      }
      const record = buildBranchRecord(input, currentGen, key);
      branches.set(key, record);
      return { ok: true, record };
    },

    async listBranches(profileId) {
      const currentGen = effectiveGen(profileId);
      const out: SavedCosmosBranch[] = [];
      for (const raw of branches.values()) {
        const res = migrateSavedBranch(raw);
        if (
          res.ok &&
          res.branch.profileId === profileId &&
          res.branch.profileGeneration === currentGen
        ) {
          out.push(res.branch);
        }
      }
      return out.sort((a, b) => b.savedAtIso.localeCompare(a.savedAtIso));
    },

    async loadRawBranch(profileId, branchId) {
      const key = branchKey(profileId, branchId);
      return branches.get(key) ?? null;
    },

    async putRawBranchForTest(profileId, branchId, rawRecord) {
      branches.set(branchKey(profileId, branchId), rawRecord);
    },

    async saveSession(input) {
      const currentGen = effectiveGen(input.profileId);
      if (input.expectedProfileGeneration !== currentGen) {
        return {
          ok: false,
          reason: 'STALE_PROFILE_GENERATION',
          messageFr: 'Rien n’a été enregistré, car le profil a changé entre-temps. Recharge la page, puis réessaie.',
        };
      }

      const rawExisting = sessions.get(input.profileId);
      const existing =
        rawExisting &&
        rawExisting.profileGeneration === currentGen &&
        isSupportedSessionSchema(rawExisting.schemaVersion)
          ? normalizeLoadedSession(rawExisting)
          : null;
      const conflict = sessionWriteConflict(existing, input);
      if (conflict) return conflict;

      const nextRev = (existing?.sessionRevision ?? 0) + 1;
      const record = buildSessionRecord(input, currentGen, nextRev);
      sessions.set(input.profileId, record);
      return { ok: true, record };
    },

    async loadSession(profileId) {
      const currentGen = effectiveGen(profileId);
      const record = sessions.get(profileId);
      if (
        !record ||
        record.profileGeneration !== currentGen ||
        !isSupportedSessionSchema(record.schemaVersion)
      ) {
        return null;
      }
      return normalizeLoadedSession(record);
    },

    async purgeProfile(profileId, minNextGeneration) {
      const currentMem = generations.get(profileId) ?? 0;
      const currentShared = getSharedCosmosProfileGeneration(profileId);
      const nextGeneration =
        minNextGeneration !== undefined
          ? Math.max(minNextGeneration, currentMem + 1, currentShared)
          : Math.max(currentMem, currentShared) + 1;
      syncSharedCosmosProfileGenerationFloor(profileId, nextGeneration);
      generations.set(profileId, nextGeneration);
      sessions.delete(profileId);
      for (const [key, raw] of branches.entries()) {
        if ((raw as Partial<SavedCosmosBranch>)?.profileId === profileId) branches.delete(key);
      }
      return { nextGeneration };
    },

    async resetForTest() {
      generations.clear();
      branches.clear();
      sessions.clear();
      resetSharedCosmosGenerationsForTest();
    },
  };
}

function openCosmosDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_BRANCHES)) {
        const store = db.createObjectStore(STORE_BRANCHES, { keyPath: 'key' });
        store.createIndex('byProfile', 'profileId', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_SESSIONS)) {
        db.createObjectStore(STORE_SESSIONS, { keyPath: 'profileId' });
      }
      if (!db.objectStoreNames.contains(STORE_GENERATIONS)) {
        db.createObjectStore(STORE_GENERATIONS, { keyPath: 'profileId' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Impossible d’ouvrir IndexedDB'));
  });
}

function requestToPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Erreur IndexedDB'));
  });
}

function transactionDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error ?? new Error('Transaction IndexedDB annulée'));
    tx.onerror = () => reject(tx.error ?? new Error('Erreur de transaction IndexedDB'));
  });
}

/** Dépôt IndexedDB réel, avec vérification transactionnelle de génération et révision de session. */
export function createIndexedDbCosmosBranchRepository(): CosmosBranchRepository {
  return {
    async getProfileGeneration(profileId) {
      const sharedFloor = getSharedCosmosProfileGeneration(profileId);
      const db = await openCosmosDb();
      try {
        const tx = db.transaction(STORE_GENERATIONS, 'readonly');
        const row = (await requestToPromise(tx.objectStore(STORE_GENERATIONS).get(profileId))) as
          | { profileId: string; generation: number }
          | undefined;
        await transactionDone(tx);
        const idbGen = typeof row?.generation === 'number' ? row.generation : 0;
        return Math.max(idbGen, sharedFloor);
      } finally {
        db.close();
      }
    },

    async saveBranch(input) {
      try {
        const db = await openCosmosDb();
        try {
          const tx = db.transaction([STORE_GENERATIONS, STORE_BRANCHES], 'readwrite');
          const genStore = tx.objectStore(STORE_GENERATIONS);
          const branchStore = tx.objectStore(STORE_BRANCHES);

          const genRow = (await requestToPromise(genStore.get(input.profileId))) as
            | { profileId: string; generation: number }
            | undefined;
          const idbGen = typeof genRow?.generation === 'number' ? genRow.generation : 0;
          const currentGen = Math.max(idbGen, getSharedCosmosProfileGeneration(input.profileId));
          if (input.expectedProfileGeneration !== currentGen) {
            tx.abort();
            return {
              ok: false,
              reason: 'STALE_PROFILE_GENERATION',
              messageFr: 'Rien n’a été enregistré, car le profil a changé entre-temps. Recharge la page, puis réessaie.',
            };
          }

          const key = branchKey(input.profileId, input.branchId);
          const existing = (await requestToPromise(branchStore.get(key))) as
            | Partial<SavedCosmosBranch>
            | undefined;
          if (storedBranchRevision(existing) !== input.expectedBranchRevision) {
            tx.abort();
            return {
              ok: false,
              reason: 'STALE_BRANCH_REVISION',
              messageFr:
                'Ce réglage a été modifié dans un autre onglet. Il n’a pas été remplacé.',
            };
          }

          const record = buildBranchRecord(input, currentGen, key);
          branchStore.put(record);
          await transactionDone(tx);
          return { ok: true, record };
        } finally {
          db.close();
        }
      } catch {
        return {
          ok: false,
          reason: 'STORAGE_ERROR',
          messageFr: 'Ton réglage n’a pas pu être enregistré sur cet appareil. Réessaie.',
        };
      }
    },

    async listBranches(profileId) {
      const db = await openCosmosDb();
      try {
        const tx = db.transaction([STORE_GENERATIONS, STORE_BRANCHES], 'readonly');
        const genRow = (await requestToPromise(
          tx.objectStore(STORE_GENERATIONS).get(profileId)
        )) as { profileId: string; generation: number } | undefined;
        const idbGen = typeof genRow?.generation === 'number' ? genRow.generation : 0;
        const currentGen = Math.max(idbGen, getSharedCosmosProfileGeneration(profileId));
        const all = (await requestToPromise(
          tx.objectStore(STORE_BRANCHES).index('byProfile').getAll(profileId)
        )) as unknown[];
        await transactionDone(tx);
        const out: SavedCosmosBranch[] = [];
        for (const raw of all) {
          const res = migrateSavedBranch(raw);
          if (res.ok && res.branch.profileGeneration === currentGen) {
            out.push(res.branch);
          }
        }
        return out.sort((a, b) => b.savedAtIso.localeCompare(a.savedAtIso));
      } finally {
        db.close();
      }
    },

    async loadRawBranch(profileId, branchId) {
      const db = await openCosmosDb();
      try {
        const tx = db.transaction(STORE_BRANCHES, 'readonly');
        const raw = await requestToPromise(
          tx.objectStore(STORE_BRANCHES).get(branchKey(profileId, branchId))
        );
        await transactionDone(tx);
        return raw ?? null;
      } finally {
        db.close();
      }
    },

    async saveSession(input) {
      try {
        const db = await openCosmosDb();
        try {
          const tx = db.transaction([STORE_GENERATIONS, STORE_SESSIONS], 'readwrite');
          const genStore = tx.objectStore(STORE_GENERATIONS);
          const sessionStore = tx.objectStore(STORE_SESSIONS);

          const genRow = (await requestToPromise(genStore.get(input.profileId))) as
            | { profileId: string; generation: number }
            | undefined;
          const idbGen = typeof genRow?.generation === 'number' ? genRow.generation : 0;
          const currentGen = Math.max(idbGen, getSharedCosmosProfileGeneration(input.profileId));
          if (input.expectedProfileGeneration !== currentGen) {
            tx.abort();
            return {
              ok: false,
              reason: 'STALE_PROFILE_GENERATION',
              messageFr: 'Rien n’a été enregistré, car le profil a changé entre-temps. Recharge la page, puis réessaie.',
            };
          }

          const rawExisting = (await requestToPromise(
            sessionStore.get(input.profileId)
          )) as SavedCosmosSession | undefined;
          const existing =
            rawExisting &&
            rawExisting.profileGeneration === currentGen &&
            isSupportedSessionSchema(rawExisting.schemaVersion)
              ? normalizeLoadedSession(rawExisting)
              : null;
          const conflict = sessionWriteConflict(existing, input);
          if (conflict) {
            tx.abort();
            return conflict;
          }

          const nextRev = (existing?.sessionRevision ?? 0) + 1;
          const record = buildSessionRecord(input, currentGen, nextRev);
          sessionStore.put(record);
          await transactionDone(tx);
          return { ok: true, record };
        } finally {
          db.close();
        }
      } catch {
        return {
          ok: false,
          reason: 'STORAGE_ERROR',
          messageFr: 'Impossible d’enregistrer la progression de l’Observatoire sur cet appareil.',
        };
      }
    },

    async loadSession(profileId) {
      const db = await openCosmosDb();
      try {
        const tx = db.transaction([STORE_GENERATIONS, STORE_SESSIONS], 'readonly');
        const genRow = (await requestToPromise(
          tx.objectStore(STORE_GENERATIONS).get(profileId)
        )) as { profileId: string; generation: number } | undefined;
        const idbGen = typeof genRow?.generation === 'number' ? genRow.generation : 0;
        const currentGen = Math.max(idbGen, getSharedCosmosProfileGeneration(profileId));
        const record = (await requestToPromise(
          tx.objectStore(STORE_SESSIONS).get(profileId)
        )) as SavedCosmosSession | undefined;
        await transactionDone(tx);
        if (
          !record ||
          !isSupportedSessionSchema(record.schemaVersion) ||
          record.profileGeneration !== currentGen
        ) {
          return null;
        }
        return normalizeLoadedSession(record);
      } finally {
        db.close();
      }
    },

    async purgeProfile(profileId, minNextGeneration) {
      const currentShared = getSharedCosmosProfileGeneration(profileId);
      const fallbackNext =
        minNextGeneration !== undefined
          ? Math.max(minNextGeneration, currentShared)
          : currentShared + 1;
      syncSharedCosmosProfileGenerationFloor(profileId, fallbackNext);
      try {
        const db = await openCosmosDb();
        try {
          const tx = db.transaction(
            [STORE_GENERATIONS, STORE_BRANCHES, STORE_SESSIONS],
            'readwrite'
          );
          const genStore = tx.objectStore(STORE_GENERATIONS);
          const branchStore = tx.objectStore(STORE_BRANCHES);
          const sessionStore = tx.objectStore(STORE_SESSIONS);
          const genRow = (await requestToPromise(genStore.get(profileId))) as
            | { profileId: string; generation: number }
            | undefined;
          const idbGen = typeof genRow?.generation === 'number' ? genRow.generation : 0;
          const nextGeneration = Math.max(fallbackNext, idbGen + 1);
          syncSharedCosmosProfileGenerationFloor(profileId, nextGeneration);
          genStore.put({ profileId, generation: nextGeneration });
          sessionStore.delete(profileId);
          const keys = (await requestToPromise(
            branchStore.index('byProfile').getAllKeys(profileId)
          )) as IDBValidKey[];
          for (const key of keys) branchStore.delete(key);
          await transactionDone(tx);
          return { nextGeneration };
        } finally {
          db.close();
        }
      } catch {
        return { nextGeneration: fallbackNext };
      }
    },
  };
}

let activeRepo: CosmosBranchRepository | null = null;

export function getCosmosBranchRepository(): CosmosBranchRepository {
  if (activeRepo) return activeRepo;
  activeRepo =
    typeof window === 'undefined'
      ? createMemoryCosmosBranchRepository()
      : createIndexedDbCosmosBranchRepository();
  return activeRepo;
}

/** Permet aux tests d'injecter un dépôt contrôlé (mémoire ou simulacre). */
export function setCosmosBranchRepositoryForTest(repo: CosmosBranchRepository | null): void {
  activeRepo = repo;
}

/**
 * Appelé par `deleteProfile(profileId)` dans `src/stores/profiles.ts` :
 * incrémente immédiatement la génération partagée du profil pour bloquer toute écriture tardive
 * (y compris depuis un autre onglet), puis purge les sessions et branches IndexedDB.
 */
export function scheduleProfileCosmosDeletion(
  profileId: string
): Promise<{ readonly nextGeneration: number }> {
  const bumped = advanceSharedCosmosProfileGeneration(profileId);
  return getCosmosBranchRepository().purgeProfile(profileId, bumped);
}
