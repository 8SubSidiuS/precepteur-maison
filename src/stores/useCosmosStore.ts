'use client';

/**
 * Store Zustand d'interface de l'Observatoire cosmique.
 *
 * Responsabilités :
 * - Refléter la dernière révision scientifique confirmée par le moteur unique (`WorldSnapshot`),
 *   consommée simultanément par les vues 2D (lunaison et éclipses), la vue WebGPU principale et
 *   la vue PiP « Depuis la Terre ».
 * - Gérer la sélection de scène (`lunation-2026-05`, `eclipse-solaire-2026-08-12`,
 *   `eclipse-lunaire-2025-03-14`), d'échelle, d'astre, de site d'observation, de mode de rendu
 *   (`2d` | `webgpu`), de zoom optique PiP (`1.2°` agrandi / `3.5°` champ large), d'affichage des
 *   cônes d'ombre, la divulgation progressive du HUD et l'avancement durable indépendant de chaque
 *   atelier guidé (Atelier 1 · Phases de la Lune, Atelier 2 · Éclipses solaires et lunaires).
 * - Isoler strictement chaque session par profil actif (`activeProfileId`, `profileGeneration`,
 *   `sessionId`) : un basculement A -> B -> A incrémente `profileGeneration` et renouvelle `sessionId`,
 *   rejetant toute réponse asynchrone tardive émise pour la session précédente de A.
 *
 * Volontairement NON inscrit dans `registerChildStore` (`CHILD_STORAGE_KEYS` / sauvegarde familiale JSON
 * de 1 Mio) : la progression durable et les branches expérimentales sont enregistrées sur cet appareil
 * dans IndexedDB (`src/ui/cosmos/branchStorage.ts`), gardées par génération de profil et purgées par
 * `deleteProfile`.
 */

import { create } from 'zustand';
import type {
  BodyId,
  CameraMode,
  CosmosSceneId,
  RendererBackendStatus,
  ScaleStratum,
  SkyTargetBody,
  WorldSnapshot,
} from '@/engines/cosmos/types';
import type {
  LabProgressRecord,
  SavedCosmosBranch,
  SavedCosmosSession,
} from '@/ui/cosmos/branchStorage';

export type CosmosPersistenceStatus = 'idle' | 'saving' | 'saved' | 'error';

export type CosmosPanelMode = 'guided' | 'free';

/** Zooms optiques proposés pour la vue terrestre PiP (champ vertical en degrés). */
export const PIP_FOV_ZOOMED_DEG = 1.2;
export const PIP_FOV_WIDE_DEG = 3.5;

/** Enveloppe d'identification exigée pour toute mise à jour asynchrone liée à un profil. */
export interface CosmosSessionToken {
  readonly profileId: string | null;
  readonly profileGeneration: number;
  readonly sessionId: string;
}

let sessionCounter = 0;

function mintSessionId(profileId: string | null, generation: number): string {
  sessionCounter += 1;
  return `cosmos-${profileId ?? 'anon'}-g${generation}-s${sessionCounter}`;
}

export function createEmptyLabProgress(): LabProgressRecord {
  return {
    activeStepIndex: 0,
    selectedChoiceByStep: {},
    completedSteps: {},
    sliderTouched: false,
    comparisonExplanation: '',
    comparisonSameInstant: false,
    sameInstantChoiceId: null,
    sameInstantCorrect: false,
    variantTested: false,
    returnedToObserver: false,
  };
}

function extractCurrentLabProgress(s: CosmosUiState): LabProgressRecord {
  return {
    activeStepIndex: s.activeStepIndex,
    selectedChoiceByStep: { ...s.selectedChoiceByStep },
    completedSteps: { ...s.completedSteps },
    sliderTouched: s.sliderTouched,
    comparisonExplanation: s.comparisonExplanation,
    comparisonSameInstant: s.comparisonSameInstant,
    sameInstantChoiceId: s.sameInstantChoiceId,
    sameInstantCorrect: s.sameInstantCorrect,
    variantTested: s.variantTested,
    returnedToObserver: s.returnedToObserver,
  };
}

export function defaultSkyTargetForScene(sceneId: CosmosSceneId): SkyTargetBody {
  return sceneId === 'eclipse-solaire-2026-08-12' ? 'sun' : 'moon';
}

export interface CosmosUiState {
  // --- Garde de profil & de session ---
  activeProfileId: string | null;
  profileGeneration: number;
  sessionId: string;

  // --- État confirmé par le moteur physique unique ---
  snapshot: WorldSnapshot | null;
  confirmedRevision: number;
  dataError: string | null;
  windowBoundaryNotice: string | null;

  // --- Scène, navigation & sélection ---
  activeSceneId: CosmosSceneId;
  selectedScale: ScaleStratum;
  selectedBodyId: BodyId;
  selectedSiteId: string;
  cameraMode: CameraMode;
  skyTargetBody: SkyTargetBody;
  showShadowCones: boolean;

  // --- Horloge de lecture ---
  isPlaying: boolean;
  /** Vitesse de lecture (secondes simulées par seconde réelle ; défaut 24 h / s = 86 400). */
  timeSpeedSecPerRealSec: number;
  pausedByBackground: boolean;

  // --- Visibilité & panneaux simples ---
  hudVisible: boolean;
  /** En mode guidé, les commandes avancées sont repliées par défaut pour afficher la question dès l'ouverture. */
  hudExpanded: boolean;
  pipVisible: boolean;
  /** Champ vertical de la vue terrestre PiP (`1.2°` agrandi par défaut pour lire le terminateur). */
  pipFovDeg: number;
  panelMode: CosmosPanelMode;

  // --- Ateliers guidés (Jalon 1 : Phases de la Lune + Jalon 2 : Éclipses solaires et lunaires) ---
  activeLabId: string;
  activeStepIndex: number;
  selectedChoiceByStep: Readonly<Record<string, string>>;
  completedSteps: Readonly<Record<string, boolean>>;
  sliderTouched: boolean;
  comparisonExplanation: string;
  /** Étape 3 Atelier 1 : `false` = Paris 23 mai vs León 8 juin ; `true` = Paris vs León au même instant. */
  comparisonSameInstant: boolean;
  /** Réponse sélectionnée pour la question dédiée « même instant entre deux villes ». */
  sameInstantChoiceId: string | null;
  sameInstantCorrect: boolean;
  /** Étape 2 Atelier 2 : suivi de l'expérimentation d'une variante puis retour à Observer. */
  variantTested: boolean;
  returnedToObserver: boolean;
  /** Progression indépendante par atelier (`lab-1-phases-lune`, `lab-2-eclipses`, ...). */
  labProgressByLabId: Readonly<Record<string, LabProgressRecord>>;

  // --- Branches expérimentales enregistrées sur cet appareil ---
  savedBranches: readonly SavedCosmosBranch[];
  branchNotice: string | null;

  // --- État de persistance locale (IndexedDB sur cet appareil) ---
  persistenceStatus: CosmosPersistenceStatus;

  // --- État du backend de rendu (2D disponible immédiatement + WebGPU progressif) ---
  renderer: RendererBackendStatus;
  /** Préférence explicite de l'utilisateur (`2d` si passage volontaire en 2D, `webgpu` sinon). */
  preferredRendererMode: '2d' | 'webgpu';
  gpuRetryNonce: number;

  // --- Annonces d'accessibilité (`aria-live="polite"`) ---
  announcement: string;
  announcementSeq: number;

  // --- Actions ---
  getSessionToken: () => CosmosSessionToken;
  isCurrentSession: (token: CosmosSessionToken) => boolean;
  syncActiveProfile: (profileId: string | null) => CosmosSessionToken;
  applyConfirmedSnapshot: (snapshot: WorldSnapshot, token: CosmosSessionToken) => boolean;
  restoreSavedSession: (session: SavedCosmosSession, token: CosmosSessionToken) => boolean;
  setPersistenceStatus: (status: CosmosPersistenceStatus, token: CosmosSessionToken) => boolean;
  setDataError: (error: string | null, token: CosmosSessionToken) => boolean;
  setWindowBoundaryNotice: (notice: string | null) => void;

  setActiveSceneId: (sceneId: CosmosSceneId) => void;
  setSelectedScale: (scale: ScaleStratum) => void;
  setSelectedBodyId: (bodyId: BodyId) => void;
  setSelectedSiteId: (siteId: string) => void;
  setCameraMode: (mode: CameraMode) => void;
  setSkyTargetBody: (target: SkyTargetBody) => void;
  setShowShadowCones: (show: boolean) => void;
  toggleShowShadowCones: () => void;

  setIsPlaying: (playing: boolean) => void;
  togglePlaying: () => void;
  setTimeSpeedSecPerRealSec: (speed: number) => void;
  setPausedByBackground: (paused: boolean) => void;

  setHudVisible: (visible: boolean) => void;
  toggleHudVisible: () => void;
  setHudExpanded: (expanded: boolean) => void;
  toggleHudExpanded: () => void;
  setPipVisible: (visible: boolean) => void;
  setPipFovDeg: (fovDeg: number) => void;
  setPanelMode: (mode: CosmosPanelMode) => void;

  setActiveLabId: (labId: string) => void;
  setActiveStepIndex: (index: number) => void;
  selectChoiceForStep: (stepId: string, choiceId: string, isCorrect: boolean) => void;
  markSliderTouched: () => void;
  markVariantTested: () => void;
  markReturnedToObserver: () => void;
  completeStep: (stepId: string) => void;
  setComparisonExplanation: (text: string) => void;
  setComparisonSameInstant: (sameInstant: boolean) => void;
  selectSameInstantChoice: (choiceId: string, isCorrect: boolean) => void;
  resetLabProgress: () => void;

  setSavedBranches: (branches: readonly SavedCosmosBranch[], token: CosmosSessionToken) => boolean;
  setBranchNotice: (notice: string | null) => void;

  setRendererMode: (mode: '2d' | 'webgpu') => void;
  reportGpuReady: (token: CosmosSessionToken) => boolean;
  reportGpuFallback: (
    errorMessage: string,
    options: { readonly deviceLost?: boolean; readonly token: CosmosSessionToken }
  ) => boolean;
  requestGpuRetry: () => void;

  announce: (message: string) => void;
  resetSessionState: () => void;
}

const DEFAULT_RENDERER_STATUS: RendererBackendStatus = {
  mode: '2d',
  gpuReady: false,
  gpuError: null,
  deviceLost: false,
};

function createTransientDefaults() {
  return {
    snapshot: null as WorldSnapshot | null,
    confirmedRevision: 0,
    dataError: null as string | null,
    windowBoundaryNotice: null as string | null,
    activeSceneId: 'lunation-2026-05' as CosmosSceneId,
    selectedScale: 'earth-moon' as ScaleStratum,
    selectedBodyId: 'moon' as BodyId,
    selectedSiteId: 'paris',
    cameraMode: 'orbital' as CameraMode,
    skyTargetBody: 'moon' as SkyTargetBody,
    showShadowCones: true,
    isPlaying: false,
    timeSpeedSecPerRealSec: 86_400,
    pausedByBackground: false,
    hudVisible: true,
    hudExpanded: false,
    pipVisible: true,
    pipFovDeg: PIP_FOV_ZOOMED_DEG,
    panelMode: 'guided' as CosmosPanelMode,
    activeLabId: 'lab-1-phases-lune',
    activeStepIndex: 0,
    selectedChoiceByStep: {} as Readonly<Record<string, string>>,
    completedSteps: {} as Readonly<Record<string, boolean>>,
    sliderTouched: false,
    comparisonExplanation: '',
    comparisonSameInstant: false,
    sameInstantChoiceId: null as string | null,
    sameInstantCorrect: false,
    variantTested: false,
    returnedToObserver: false,
    labProgressByLabId: {} as Readonly<Record<string, LabProgressRecord>>,
    savedBranches: [] as readonly SavedCosmosBranch[],
    branchNotice: null as string | null,
    persistenceStatus: 'idle' as CosmosPersistenceStatus,
    renderer: { ...DEFAULT_RENDERER_STATUS },
    preferredRendererMode: 'webgpu' as '2d' | 'webgpu',
    gpuRetryNonce: 0,
    announcement: '',
    announcementSeq: 0,
  };
}

function withSyncedLabMap(
  s: CosmosUiState,
  patch: Partial<LabProgressRecord>
): Partial<CosmosUiState> {
  const merged: LabProgressRecord = {
    ...extractCurrentLabProgress(s),
    ...patch,
  };
  return {
    activeStepIndex: merged.activeStepIndex,
    selectedChoiceByStep: merged.selectedChoiceByStep,
    completedSteps: merged.completedSteps,
    sliderTouched: merged.sliderTouched,
    comparisonExplanation: merged.comparisonExplanation,
    comparisonSameInstant: merged.comparisonSameInstant,
    sameInstantChoiceId: merged.sameInstantChoiceId,
    sameInstantCorrect: merged.sameInstantCorrect,
    variantTested: merged.variantTested === true,
    returnedToObserver: merged.returnedToObserver === true,
    labProgressByLabId: {
      ...s.labProgressByLabId,
      [s.activeLabId]: merged,
    },
  };
}

export const useCosmosStore = create<CosmosUiState>((set, get) => ({
  activeProfileId: null,
  profileGeneration: 0,
  sessionId: mintSessionId(null, 0),
  ...createTransientDefaults(),

  getSessionToken: () => {
    const { activeProfileId, profileGeneration, sessionId } = get();
    return { profileId: activeProfileId, profileGeneration, sessionId };
  },

  isCurrentSession: (token) => {
    const s = get();
    return (
      s.activeProfileId === token.profileId &&
      s.profileGeneration === token.profileGeneration &&
      s.sessionId === token.sessionId
    );
  },

  syncActiveProfile: (profileId) => {
    const prev = get();
    const nextGeneration = prev.profileGeneration + 1;
    const nextSessionId = mintSessionId(profileId, nextGeneration);
    set({
      activeProfileId: profileId,
      profileGeneration: nextGeneration,
      sessionId: nextSessionId,
      ...createTransientDefaults(),
    });
    return {
      profileId,
      profileGeneration: nextGeneration,
      sessionId: nextSessionId,
    };
  },

  applyConfirmedSnapshot: (snapshot, token) => {
    if (!get().isCurrentSession(token)) return false;
    const prev = get();
    // Refuse une révision obsolète pour une même branche si elle arrive en retard.
    if (
      prev.snapshot !== null &&
      prev.snapshot.meta.branchId === snapshot.meta.branchId &&
      prev.snapshot.meta.datasetId === snapshot.meta.datasetId &&
      snapshot.meta.revision < prev.confirmedRevision
    ) {
      return false;
    }
    set({
      snapshot,
      confirmedRevision: snapshot.meta.revision,
      selectedSiteId: snapshot.meta.site.id,
      dataError: null,
    });
    return true;
  },

  restoreSavedSession: (saved, token) => {
    if (!get().isCurrentSession(token)) return false;
    set((s) => {
      const targetLabId = saved.activeLabId;
      const savedMap: Record<string, LabProgressRecord> = {
        ...(saved.labProgressByLabId ?? {}),
      };
      const activeProg = savedMap[targetLabId] ?? {
        activeStepIndex: Math.max(0, saved.activeStepIndex),
        selectedChoiceByStep: { ...saved.selectedChoiceByStep },
        completedSteps: { ...saved.completedSteps },
        sliderTouched: saved.sliderTouched,
        comparisonExplanation: saved.comparisonExplanation,
        comparisonSameInstant: saved.comparisonSameInstant === true,
        sameInstantChoiceId: saved.sameInstantChoiceId ?? null,
        sameInstantCorrect: saved.sameInstantCorrect === true,
        variantTested: false,
        returnedToObserver: false,
      };
      savedMap[targetLabId] = activeProg;
      const restoredSceneId: CosmosSceneId =
        saved.activeSceneId === 'eclipse-solaire-2026-08-12' ||
        saved.activeSceneId === 'eclipse-lunaire-2025-03-14' ||
        saved.activeSceneId === 'lunation-2026-05'
          ? saved.activeSceneId
          : s.activeSceneId;

      return {
        isPlaying: false,
        activeLabId: targetLabId,
        activeSceneId: restoredSceneId,
        skyTargetBody: defaultSkyTargetForScene(restoredSceneId),
        activeStepIndex: Math.max(0, activeProg.activeStepIndex),
        selectedChoiceByStep: { ...activeProg.selectedChoiceByStep },
        completedSteps: { ...activeProg.completedSteps },
        sliderTouched: activeProg.sliderTouched,
        comparisonExplanation: activeProg.comparisonExplanation,
        comparisonSameInstant: activeProg.comparisonSameInstant === true,
        sameInstantChoiceId: activeProg.sameInstantChoiceId ?? null,
        sameInstantCorrect: activeProg.sameInstantCorrect === true,
        variantTested: activeProg.variantTested === true,
        returnedToObserver: activeProg.returnedToObserver === true,
        labProgressByLabId: savedMap,
        panelMode: saved.panelMode,
        hudExpanded: saved.panelMode === 'free',
        selectedSiteId: saved.siteId,
        preferredRendererMode: saved.preferredRendererMode,
        pipFovDeg:
          Number.isFinite(saved.pipFovDeg) && saved.pipFovDeg >= 0.8 && saved.pipFovDeg <= 10
            ? saved.pipFovDeg
            : PIP_FOV_ZOOMED_DEG,
        renderer: {
          ...s.renderer,
          mode: saved.preferredRendererMode === 'webgpu' && s.renderer.gpuReady ? 'webgpu' : '2d',
        },
        persistenceStatus: 'saved',
      };
    });
    return true;
  },

  setPersistenceStatus: (persistenceStatus, token) => {
    if (!get().isCurrentSession(token)) return false;
    set({ persistenceStatus });
    return true;
  },

  setDataError: (error, token) => {
    if (!get().isCurrentSession(token)) return false;
    set({ dataError: error });
    return true;
  },

  setWindowBoundaryNotice: (windowBoundaryNotice) => set({ windowBoundaryNotice }),

  setActiveSceneId: (activeSceneId) =>
    set({
      activeSceneId,
      skyTargetBody: defaultSkyTargetForScene(activeSceneId),
      isPlaying: false,
      timeSpeedSecPerRealSec:
        activeSceneId === 'lunation-2026-05' ? 86_400 : 120,
    }),
  setSelectedScale: (selectedScale) => set({ selectedScale }),
  setSelectedBodyId: (selectedBodyId) => set({ selectedBodyId }),
  setSelectedSiteId: (selectedSiteId) => set({ selectedSiteId }),
  setCameraMode: (cameraMode) => set({ cameraMode }),
  setSkyTargetBody: (skyTargetBody) => set({ skyTargetBody }),
  setShowShadowCones: (showShadowCones) => set({ showShadowCones }),
  toggleShowShadowCones: () => set((s) => ({ showShadowCones: !s.showShadowCones })),

  setIsPlaying: (isPlaying) => set({ isPlaying }),
  togglePlaying: () => set((s) => ({ isPlaying: !s.isPlaying })),
  setTimeSpeedSecPerRealSec: (timeSpeedSecPerRealSec) =>
    set({ timeSpeedSecPerRealSec: Math.max(10, Math.min(86_400 * 14, timeSpeedSecPerRealSec)) }),
  setPausedByBackground: (pausedByBackground) => set({ pausedByBackground }),

  setHudVisible: (hudVisible) => set({ hudVisible }),
  toggleHudVisible: () => set((s) => ({ hudVisible: !s.hudVisible })),
  setHudExpanded: (hudExpanded) => set({ hudExpanded }),
  toggleHudExpanded: () => set((s) => ({ hudExpanded: !s.hudExpanded })),
  setPipVisible: (pipVisible) => set({ pipVisible }),
  setPipFovDeg: (fovDeg) =>
    set({
      pipFovDeg: Math.max(0.8, Math.min(10, Number.isFinite(fovDeg) ? fovDeg : PIP_FOV_ZOOMED_DEG)),
    }),
  setPanelMode: (panelMode) =>
    set({
      panelMode,
      // En exploration libre, ouvrir automatiquement les commandes de temps/lieu/échelle.
      hudExpanded: panelMode === 'free',
    }),

  setActiveLabId: (nextLabId) =>
    set((s) => {
      if (s.activeLabId === nextLabId) return s;
      const savedCurrent = extractCurrentLabProgress(s);
      const nextMap: Record<string, LabProgressRecord> = {
        ...s.labProgressByLabId,
        [s.activeLabId]: savedCurrent,
      };
      const targetProg = nextMap[nextLabId] ?? createEmptyLabProgress();
      nextMap[nextLabId] = targetProg;
      return {
        activeLabId: nextLabId,
        activeStepIndex: Math.max(0, targetProg.activeStepIndex),
        selectedChoiceByStep: { ...targetProg.selectedChoiceByStep },
        completedSteps: { ...targetProg.completedSteps },
        sliderTouched: targetProg.sliderTouched,
        comparisonExplanation: targetProg.comparisonExplanation,
        comparisonSameInstant: targetProg.comparisonSameInstant,
        sameInstantChoiceId: targetProg.sameInstantChoiceId,
        sameInstantCorrect: targetProg.sameInstantCorrect,
        variantTested: targetProg.variantTested === true,
        returnedToObserver: targetProg.returnedToObserver === true,
        labProgressByLabId: nextMap,
      };
    }),

  setActiveStepIndex: (activeStepIndex) =>
    set((s) => withSyncedLabMap(s, { activeStepIndex: Math.max(0, activeStepIndex) })),

  selectChoiceForStep: (stepId, choiceId, isCorrect) =>
    set((s) =>
      withSyncedLabMap(s, {
        selectedChoiceByStep: { ...s.selectedChoiceByStep, [stepId]: choiceId },
        // Recalcule toujours l'état de réussite depuis le choix actuel : choisir une réponse fausse après une bonne efface le badge terminé.
        completedSteps: { ...s.completedSteps, [stepId]: isCorrect },
      })
    ),

  markSliderTouched: () => set((s) => withSyncedLabMap(s, { sliderTouched: true })),

  markVariantTested: () => set((s) => withSyncedLabMap(s, { variantTested: true })),

  markReturnedToObserver: () => set((s) => withSyncedLabMap(s, { returnedToObserver: true })),

  completeStep: (stepId) =>
    set((s) =>
      withSyncedLabMap(s, {
        completedSteps: { ...s.completedSteps, [stepId]: true },
      })
    ),

  setComparisonExplanation: (comparisonExplanation) =>
    set((s) => withSyncedLabMap(s, { comparisonExplanation })),

  setComparisonSameInstant: (comparisonSameInstant) =>
    set((s) => withSyncedLabMap(s, { comparisonSameInstant })),

  selectSameInstantChoice: (sameInstantChoiceId, sameInstantCorrect) =>
    set((s) => withSyncedLabMap(s, { sameInstantChoiceId, sameInstantCorrect })),

  resetLabProgress: () =>
    set((s) => {
      const empty = createEmptyLabProgress();
      return {
        activeStepIndex: 0,
        selectedChoiceByStep: {},
        completedSteps: {},
        sliderTouched: false,
        comparisonExplanation: '',
        comparisonSameInstant: false,
        sameInstantChoiceId: null,
        sameInstantCorrect: false,
        variantTested: false,
        returnedToObserver: false,
        labProgressByLabId: {
          ...s.labProgressByLabId,
          [s.activeLabId]: empty,
        },
      };
    }),

  setSavedBranches: (savedBranches, token) => {
    if (!get().isCurrentSession(token)) return false;
    set({ savedBranches });
    return true;
  },

  setBranchNotice: (branchNotice) => set({ branchNotice }),

  setRendererMode: (mode) =>
    set((s) => ({
      preferredRendererMode: mode,
      renderer: {
        ...s.renderer,
        mode: mode === 'webgpu' && !s.renderer.gpuReady ? '2d' : mode,
      },
    })),

  reportGpuReady: (token) => {
    if (!get().isCurrentSession(token)) return false;
    set((s) => ({
      renderer: {
        mode: s.preferredRendererMode === '2d' ? '2d' : 'webgpu',
        gpuReady: true,
        gpuError: null,
        deviceLost: false,
      },
    }));
    return true;
  },

  reportGpuFallback: (errorMessage, { deviceLost = false, token }) => {
    if (!get().isCurrentSession(token)) return false;
    // Conserve intacte la révision scientifique confirmée, l'étape et les commandes.
    set({
      renderer: {
        mode: '2d',
        gpuReady: false,
        gpuError: errorMessage,
        deviceLost,
      },
    });
    return true;
  },

  requestGpuRetry: () =>
    set((s) => ({
      preferredRendererMode: 'webgpu',
      gpuRetryNonce: s.gpuRetryNonce + 1,
      renderer: {
        ...s.renderer,
        gpuError: null,
        deviceLost: false,
      },
    })),

  announce: (message) =>
    set((s) => ({
      announcement: message,
      announcementSeq: s.announcementSeq + 1,
    })),

  resetSessionState: () => {
    const nextGeneration = get().profileGeneration + 1;
    const profileId = get().activeProfileId;
    set({
      profileGeneration: nextGeneration,
      sessionId: mintSessionId(profileId, nextGeneration),
      ...createTransientDefaults(),
    });
  },
}));
