'use client';

/**
 * Propriétaire du cycle de vie de l'Observatoire cosmique (Jalons 1 & 2).
 *
 * Responsabilités :
 * - Se monte dans `FocusShell` (mode Bulle) avec une origine de sortie strictement bornée
 *   à `'hors-piste'` ou `'outils'` (`'/hors-piste'` par défaut sur accès direct).
 * - Supporte les scènes **Lunaison mai–juin 2026**, **Éclipse solaire (12 août 2026)** et
 *   **Éclipse de Lune (14 mars 2025)** en Exploration libre ET dans les ateliers guidés
 *   (**Atelier 1 · Phases de la Lune**, **Atelier 2 · Éclipses solaires et lunaires**),
 *   y compris par paramètres URL (`?atelier=phases-lune|eclipses`, `?scene=...`).
 * - Instancie UN SEUL moteur physique (`CosmosWorldApi`) alimentant simultanément les vues 2D
 *   autonomes (`LunarOrbitalDiagram2D`, `ShadowConeDiagram2D`, `EclipseSkyFromSite2D`),
 *   la vue WebGPU principale et la vue PiP « Depuis la Terre » (`targetBody: 'moon' | 'sun'`,
 *   cônes d'ombre 3D, trace orbitale témoin/variante) à partir de la même révision confirmée.
 * - Met en page intelligemment selon la largeur d'écran SANS dupliquer ni démonter le `<canvas>` :
 *   - sur téléphone (390 × 844) : **Consigne → Schéma → Choix de réponse** ;
 *   - sur desktop (1 512 × 764) : Consigne + Choix à gauche, Schéma (+ PiP) à droite.
 * - Persiste durablement par profil dans IndexedDB la progression indépendante de chaque atelier
 *   (`sessionRevision` monotone) et les branches expérimentales (`initialState`, `commands`,
 *   `branchRevision`, `datasetId`, `modelId@version`, migration v1->v2 sécurisée).
 */

import Link from 'next/link';
import { LunarEclipseQuestion } from './EclipseQuestion';
import { SolarEclipseQuestion } from './SolarEclipseQuestion';
import { SolarSafety } from './SolarSafety';
import { SkyQuestions } from './SkyQuestions';
import { OrbitalMap } from './OrbitalMap';
import { craterMorning } from '@/engines/cosmos/physics/lunarLandmark';
import { GuidedMoonOrbit } from './GuidedSky';
import { LunationDiscovery } from './LunationDiscovery';
import { Orbit, ArrowUpRight } from 'lucide-react';
import { SkyMapGestures } from './SkyMapGestures';
import { ChevronLeft, Compass, Eye, EyeOff, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  CosmosCommand,
  CosmosDatasetId,
  CosmosSceneId,
  CosmosWorldApi,
  EclipseContactEvent,
  EphemerisDataset,
  ExperimentReplayState,
  GuidedLabChoice,
  GuidedLabScenario,
  GuidedLabStep,
  ObserverSite,
  RendererBackendStatus,
  ScaleStratum,
  SkyTargetBody,
  Vec3,
  WorldSnapshot,
} from '@/engines/cosmos/types';
import { ANNULAR_AXIS_DISTANCE_M, ANNULAR_AXIS_UTC, annularDistanceCommand, locateAnnularAxis } from '@/engines/cosmos/labs/annularAxis';
import {
  GUIDED_LAB_SCENARIOS,
  LAB_1_LUNAR_PHASES,
  SAME_INSTANT_COMPARISON_QUESTION,
} from '@/engines/cosmos/labs/scenarios';
import {
  DEFAULT_OBSERVER_SITES,
  getObserverSiteById,
  OBSERVER_SITE_LEON,
  OBSERVER_SITE_PARIS,
} from '@/engines/cosmos/physics/constants';
import {
  computeObserverSolarStateAndEclipse,
  findLunarEclipseContacts,
  findSolarEclipseContacts,
} from '@/engines/cosmos/physics/eclipses';
import {
  computeObserverLunarObservables,
  getLunationPrincipalPhases,
  sampleLunarOrbitGeocentric,
  utcIsoToTdbSec,
} from '@/engines/cosmos/physics/ephemeris';
import { createCosmosWorld } from '@/engines/cosmos/physics/world';
import type { MapBody, PlaceMapLabel } from '@/engines/cosmos/renderer/pipeline';
import { CosmosWebGpuPipeline } from '@/engines/cosmos/renderer';
import {
  defaultSkyTargetForScene,
  PIP_FOV_ZOOMED_DEG,
  useCosmosStore,
  type CosmosSessionToken,
} from '@/stores/useCosmosStore';
import { useFamilyStore } from '@/stores/useFamilyStore';
import { useAgeUi } from '@/ui/age';
import { cn } from '@/ui/cn';
import { useCalmMotion } from '@/ui/hooks';
import { Button, Card } from '@/ui/kit';
import { ObservatoryPortrait } from './ObservatoryPortrait';
import { ObservatoryNavigation } from './ObservatoryNavigation';
import { FocusShell } from '@/ui/shell/FocusShell';
import {
  formatModelKey,
  getCosmosBranchRepository,
  migrateSavedBranch,
  type CosmosBranchRepository,
  type SavedBranchInitialState,
  type SavedCosmosBranch,
  type SavedCosmosSession,
} from './branchStorage';
import { CosmosHud } from './CosmosHud';
import { EarthViewPip } from './EarthViewPip';
import { ShadowConeDiagram2D } from './EclipseDiagram2D';
import { resolveObservatoireOrigin } from './entryOrigin';
import {
  formatAngleDegFr,
  formatBranchNameFr,
  formatDistanceKmFr,
  formatPhasePercentFr,
  formatSiteClockFr,
  formatUtcDateTimeFr,
  formatSiteLocalDateTimeFr,
  formatUtcTimeWithSecFr,
} from './formatTime';
import { atCity } from './solar/solarControls';
import {
  GuidedLabInteractiveCard,
  GuidedLabPromptCard,
  type ComparisonVignetteData,
  type PrincipalPhaseShortcut,
  type SolarEclipseVignetteData,
} from './GuidedLabPanel';
import { LunarOrbitalDiagram2D } from './LunarDiagram2D';
import { PhysicsSandboxPanel } from './PhysicsSandboxPanel';
import { GalaxyAtlas } from './galaxies/Atlas';
import { ExcursionLabs } from './galaxies/ExcursionLabs';
import { galaxyHref } from './galaxies/topics';
import { selectScaleStratum } from '@/engines/cosmos/renderer/camera';
import { solarHref } from './solar/topics';
import {
  atelierSlugForLabId,
  datasetIdToSceneId,
  getSceneConfig,
  resolveAtelierParam,
  resolveSceneIdParam,
} from './sceneConfig';

// Les corrections astrométriques v2 conservent l'époque TDB, les dates et les réponses de cet atelier.
function canRestoreInstantForDataset(savedVersion: string, currentVersion: string): boolean {
  return (
    savedVersion === currentVersion ||
    (savedVersion === '2026.05.de441.v1' && currentVersion === '2026.05.de441.v2')
  );
}

function inferSceneOfSavedRecord(saved: SavedCosmosSession): CosmosSceneId {
  if (
    saved.activeSceneId === 'lunation-2026-05' ||
    saved.activeSceneId === 'eclipse-solaire-2026-08-12' ||
    saved.activeSceneId === 'eclipse-lunaire-2025-03-14'
  ) {
    return saved.activeSceneId;
  }
  if (saved.datasetVersion.startsWith('2026.08.')) return 'eclipse-solaire-2026-08-12';
  if (saved.datasetVersion.startsWith('2025.03.')) return 'eclipse-lunaire-2025-03-14';
  return 'lunation-2026-05';
}

function inferTargetSceneForSession(
  saved: SavedCosmosSession,
  scenarios: readonly GuidedLabScenario[]
): CosmosSceneId {
  if (saved.panelMode === 'guided') {
    const scen =
      scenarios.find((s) => s.id === saved.activeLabId) ?? scenarios[0] ?? LAB_1_LUNAR_PHASES;
    const prog = saved.labProgressByLabId?.[saved.activeLabId];
    const stepIdx = Math.max(
      0,
      Math.min(scen.steps.length - 1, prog?.activeStepIndex ?? saved.activeStepIndex)
    );
    const step = scen.steps[stepIdx];
    return step?.sceneId ?? datasetIdToSceneId(step?.datasetId ?? scen.datasetId);
  }
  return inferSceneOfSavedRecord(saved);
}

function maxSavedVarianteNumber(branches: readonly SavedCosmosBranch[]): number {
  let maxN = 0;
  for (const b of branches) {
    const m = /^variante-(\d+)$/.exec(b.branchId);
    if (m) maxN = Math.max(maxN, Number(m[1]));
  }
  return maxN;
}

export const DEFAULT_LUNATION_EPHEMERIS_URL = '/cosmos/ephemeris/lunation-2026-05-de441.v1.json';

const SCALE_ORDER: readonly ScaleStratum[] = [
  'body',
  'earth-moon',
  'solar-system',
  'galaxy',
  'local-group',
];

/** Interface minimale d'un pilote de rendu GPU (implémentée par `CosmosWebGpuPipeline` et testable). */
export interface CosmosGpuRendererHandle {
  init(): Promise<RendererBackendStatus>;
  retry?(): Promise<RendererBackendStatus>;
  start(): void;
  pause(reason?: string): void;
  resume(reason?: string): void;
  setPipCanvas(canvas: HTMLCanvasElement | null): void;
  setPipFovDeg?(fovDeg: number): void;
  setPipTargetBody?(target: SkyTargetBody): void;
  setShowShadowCones?(visible: boolean): void;
  setShadowConeMode?(mode: 'auto' | 'solar' | 'lunar'): void;
  setLunarOrbitPolyline?(pointsM: readonly Vec3[]): void;
  setWitnessOrbitPolyline?(pointsM: readonly Vec3[] | null): void;
  setReducedMotion(reduced: boolean): void;
  setScaleStratum(stratum: ScaleStratum): void;
  resetMapCamera?(): void;
  setMapBodiesEnlarged?(enlarged: boolean): void;
  orbitMainCamera?(deltaYawRad: number, deltaPitchRad: number): void;
  zoomMainCamera?(wheelStep: number): number | void;
  getSubmitCount?(): number;
  destroy(): void;
}

export interface GpuRendererFactoryArgs {
  readonly onMapLabel?: PlaceMapLabel;
  readonly mainCanvas: HTMLCanvasElement;
  readonly pipCanvas: HTMLCanvasElement | null;
  readonly visibilityHost: HTMLElement | null;
  readonly world: CosmosWorldApi;
  readonly lunarOrbitPointsM?: readonly Vec3[];
  readonly pipFovDeg: number;
  readonly pipTargetBody: SkyTargetBody;
  readonly showShadowCones: boolean;
  readonly shadowConeMode: 'auto' | 'solar' | 'lunar';
  readonly initialPausedReasons: readonly string[];
  readonly reducedMotion: boolean;
  readonly onStatusChange: (status: RendererBackendStatus) => void;
}

export interface ObservatoireViewProps {
  /** Valeur brute du paramètre `?depuis=…` (strictement filtrée par `resolveObservatoireOrigin`). */
  entryOriginParam?: string | null;
  /** Mode demandé par le lien d’entrée. Une entrée sans mode restaure le dernier choix. */
  initialPanelMode?: 'guided' | 'free';
  /** Paramètre `?atelier=phases-lune|eclipses` pour sélectionner un atelier dès l'ouverture. */
  initialAtelierParam?: string | null;
  /** Paramètre `?scene=lunation-2026-05|eclipse-solaire-2026-08-12|eclipse-lunaire-2025-03-14`. */
  initialSceneParam?: string | null;
  /** Jeu de données déjà disponible (évite un fetch réseau ; idéal pour tests et préchargement). */
  initialDataset?: EphemerisDataset;
  /** Jeux de données préchargés par `datasetId` (tests multi-scènes sans réseau). */
  initialDatasets?: Partial<Record<CosmosDatasetId, EphemerisDataset>>;
  /** Chargeur d'éphémérides injectable (défaut : `fetch` sur l'URL canonique du jeu demandé). */
  loadDataset?: (signal: AbortSignal, datasetId?: CosmosDatasetId) => Promise<EphemerisDataset>;
  /** Fabrique de moteur physique injectable (défaut : `createCosmosWorld`). */
  worldFactory?: (options: {
    dataset: EphemerisDataset;
    initialUtcIso?: string;
    initialSite?: ObserverSite;
  }) => CosmosWorldApi;
  /** Fabrique du moteur WebGPU injectable (défaut : `new CosmosWebGpuPipeline(...)`). */
  gpuRendererFactory?: (args: GpuRendererFactoryArgs) => CosmosGpuRendererHandle;
  /** Dépôt de persistance injectable (défaut : IndexedDB via `getCosmosBranchRepository()`). */
  branchRepository?: CosmosBranchRepository;
  /** Scénario guidé forcé (rétrocompatibilité Jalon 1). */
  scenario?: GuidedLabScenario;
  /** Liste des scénarios guidés disponibles (défaut : `GUIDED_LAB_SCENARIOS`). */
  scenarios?: readonly GuidedLabScenario[];
  /** Sites d'observation WGS84 proposés (défaut : Paris, León, Sydney). */
  sites?: readonly ObserverSite[];
  /** Date UTC initiale explicite (désactive la restauration de session pour les tests ciblés d'instant). */
  initialUtcIso?: string;
  /** Identifiant du site initial explicite. */
  initialSiteId?: string;
}

async function fetchDatasetById(
  signal: AbortSignal,
  datasetId: CosmosDatasetId = 'lunation-2026-05-de441'
): Promise<EphemerisDataset> {
  const sceneId = datasetIdToSceneId(datasetId);
  const url = getSceneConfig(sceneId).datasetUrl;
  const response = await fetch(url, {
    signal,
    cache: 'force-cache',
  });
  if (!response.ok) {
    throw new Error(
      `« ${getSceneConfig(sceneId).labelFr} » : le fichier du ciel n’a pas pu être chargé (code ${response.status}).`
    );
  }
  return (await response.json()) as EphemerisDataset;
}

function defaultGpuRendererFactory(args: GpuRendererFactoryArgs): CosmosGpuRendererHandle {
  return new CosmosWebGpuPipeline({
    mainCanvas: args.mainCanvas,
    onMapLabel: args.onMapLabel,
    pipCanvas: args.pipCanvas,
    visibilityHost: args.visibilityHost,
    world: args.world,
    lunarOrbitPointsM: args.lunarOrbitPointsM,
    pipFovDeg: args.pipFovDeg,
    pipTargetBody: args.pipTargetBody,
    showShadowCones: args.showShadowCones,
    shadowConeMode: args.shadowConeMode,
    initialPausedReasons: args.initialPausedReasons,
    reducedMotion: args.reducedMotion,
    onStatusChange: args.onStatusChange,
  });
}

function isNativeInteractiveTarget(target: EventTarget | null, container: EventTarget): boolean {
  if (!(target instanceof HTMLElement) || target === container) return false;
  const tag = target.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    tag === 'BUTTON' ||
    tag === 'A' ||
    target.isContentEditable
  );
}

function shadowModeForScene(sceneId: CosmosSceneId): 'auto' | 'solar' | 'lunar' {
  if (sceneId === 'eclipse-solaire-2026-08-12') return 'solar';
  if (sceneId === 'eclipse-lunaire-2025-03-14') return 'lunar';
  return 'auto';
}

type BranchWriter = { revision: number | null; pending: Promise<void> };

interface ObservationBeforeShortcut {
  scene: CosmosSceneId;
  site: ObserverSite;
  instantTdbSec: number;
  replay: ExperimentReplayState | null;
  writer: BranchWriter;
  sequence: number;
  initialState: SavedBranchInitialState | null;
  pipVisible: boolean;
  pipFovDeg: number;
  skyTarget: SkyTargetBody;
  speed: number;
  urlScene: string | null;
}

function replayBranchCommands(world: CosmosWorldApi, commands: readonly CosmosCommand[], targetTick?: number) {
  const advanceTo = (tick: number) => {
    const current = world.getSnapshot().meta.tick;
    if (tick > current) world.stepExperiment?.(tick - current);
    return world.getSnapshot().meta.tick === tick;
  };
  return commands.every((cmd) => advanceTo(cmd.tick) && world.dispatchCommand(cmd).accepted)
    && advanceTo(targetTick ?? world.getSnapshot().meta.tick);
}

function replaceSceneParam(scene: string | null) {
  const url = new URL(window.location.href);
  if (url.pathname !== '/observatoire') return;
  if (scene) url.searchParams.set('scene', scene);
  else url.searchParams.delete('scene');
  window.history.replaceState(null, '', url);
}

export function ObservatoireView({
  entryOriginParam,
  initialPanelMode,
  initialAtelierParam,
  initialSceneParam,
  initialDataset,
  initialDatasets,
  loadDataset,
  worldFactory,
  gpuRendererFactory,
  branchRepository,
  scenario: scenarioProp,
  scenarios: scenariosProp,
  sites = DEFAULT_OBSERVER_SITES,
  initialUtcIso,
  initialSiteId,
}: ObservatoireViewProps) {
  const nav = useMemo(() => resolveObservatoireOrigin(entryOriginParam), [entryOriginParam]);
  const calmMotion = useCalmMotion();
  const { band } = useAgeUi();
  const activeProfileId = useFamilyStore((s) => s.activeProfileId);

  const availableScenarios = useMemo<readonly GuidedLabScenario[]>(() => {
    if (scenariosProp && scenariosProp.length > 0) return scenariosProp;
    if (scenarioProp) {
      const has = GUIDED_LAB_SCENARIOS.some((s) => s.id === scenarioProp.id);
      return has ? GUIDED_LAB_SCENARIOS : [scenarioProp, ...GUIDED_LAB_SCENARIOS];
    }
    return GUIDED_LAB_SCENARIOS;
  }, [scenariosProp, scenarioProp]);

  // Sélecteurs Zustand
  const snapshot = useCosmosStore((s) => s.snapshot);
  const dataError = useCosmosStore((s) => s.dataError);
  const windowBoundaryNotice = useCosmosStore((s) => s.windowBoundaryNotice);
  const activeSceneId = useCosmosStore((s) => s.activeSceneId);
  const selectedScale = useCosmosStore((s) => s.selectedScale);
  const skyTargetBody = useCosmosStore((s) => s.skyTargetBody);
  const showShadowCones = useCosmosStore((s) => s.showShadowCones);
  const isPlaying = useCosmosStore((s) => s.isPlaying);
  const timeSpeedSecPerRealSec = useCosmosStore((s) => s.timeSpeedSecPerRealSec);
  const pausedByBackground = useCosmosStore((s) => s.pausedByBackground);
  const hudVisible = useCosmosStore((s) => s.hudVisible);
  const hudExpanded = useCosmosStore((s) => s.hudExpanded);
  const pipVisible = useCosmosStore((s) => s.pipVisible);
  const pipFovDeg = useCosmosStore((s) => s.pipFovDeg);
  const panelMode = useCosmosStore((s) => s.panelMode);
  const activeLabId = useCosmosStore((s) => s.activeLabId);
  const activeStepIndex = useCosmosStore((s) => s.activeStepIndex);
  const selectedChoiceByStep = useCosmosStore((s) => s.selectedChoiceByStep);
  const completedSteps = useCosmosStore((s) => s.completedSteps);
  const sliderTouched = useCosmosStore((s) => s.sliderTouched);
  const comparisonExplanation = useCosmosStore((s) => s.comparisonExplanation);
  const comparisonSameInstant = useCosmosStore((s) => s.comparisonSameInstant);
  const sameInstantChoiceId = useCosmosStore((s) => s.sameInstantChoiceId);
  const variantTested = useCosmosStore((s) => s.variantTested);
  const returnedToObserver = useCosmosStore((s) => s.returnedToObserver);
  const savedBranches = useCosmosStore((s) => s.savedBranches);
  const branchNotice = useCosmosStore((s) => s.branchNotice);
  const persistenceStatus = useCosmosStore((s) => s.persistenceStatus);
  const renderer = useCosmosStore((s) => s.renderer);
  const preferredRendererMode = useCosmosStore((s) => s.preferredRendererMode);
  const gpuRetryNonce = useCosmosStore((s) => s.gpuRetryNonce);
  const announcement = useCosmosStore((s) => s.announcement);

  const scenario = useMemo<GuidedLabScenario>(() => {
    const found = availableScenarios.find((s) => s.id === activeLabId);
    return found ?? scenarioProp ?? availableScenarios[0] ?? LAB_1_LUNAR_PHASES;
  }, [availableScenarios, activeLabId, scenarioProp]);

  // Références impératives possédées par la session du profil actif
  const viewportRef = useRef<HTMLDivElement>(null);
  const bodyLabels = useRef<Partial<Record<MapBody, HTMLSpanElement | null>>>({});
  const mainCanvasRef = useRef<HTMLCanvasElement>(null);
  const pipCanvasRef = useRef<HTMLCanvasElement>(null);
  const worldRef = useRef<CosmosWorldApi | null>(null);
  const datasetRef = useRef<EphemerisDataset | null>(null);
  const datasetCacheRef = useRef<Map<string, EphemerisDataset>>(new Map());
  const sceneAbortRef = useRef<AbortController | null>(null);
  const orbitPointsRef = useRef<readonly Vec3[] | undefined>(undefined);
  const gpuRef = useRef<CosmosGpuRendererHandle | null>(null);
  const sessionTokenRef = useRef<CosmosSessionToken | null>(null);
  const storageGenerationRef = useRef<number | null>(null);
  const writerRef = useRef({ revision: 0, conflicts: 0, pending: Promise.resolve() });
  const contentSkippedRef = useRef(false);
  const lastPlayMsRef = useRef<number | null>(null);

  // Suivi des commandes de la branche expérimentale active (pour sauvegarde IndexedDB)
  const branchWriterRef = useRef<BranchWriter>({
    revision: null, pending: Promise.resolve(),
  });
  const branchSeqRef = useRef(0);
  const branchCountRef = useRef(0);
  const branchCommandsRef = useRef<CosmosCommand[]>([]);
  const branchInitialStateRef = useRef<SavedBranchInitialState | null>(null);

  const [expandedStudy, setExpandedStudy] = useState<string | null>(null);
  const [largeMapBodies, setLargeMapBodies] = useState(true);
  const largeMapBodiesRef = useRef(true);
  const [readyWorldSessionId, setReadyWorldSessionId] = useState<string | null>(null);
  const [loadedDataset, setLoadedDataset] = useState<EphemerisDataset | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [branchCommandCount, setBranchCommandCount] = useState(0);
  const [previousObservation, setPreviousObservation] = useState<ObservationBeforeShortcut | null>(null);
  const [annularError, setAnnularError] = useState<string | null>(null);
  const freeEarthViewRef = useRef<HTMLDivElement>(null);
  const annularButtonRef = useRef<HTMLButtonElement>(null);
  const [excursion, setExcursion] = useState<{
    startAt: 'moon' | 'milky-way' | 'local-group';
    solarPositionsM: Readonly<Record<string, Vec3>>;
    profileId: typeof activeProfileId;
    initialDistanceM?: number;
  } | null>(null);
  const excursionOpen = excursion !== null && excursion.profileId === activeProfileId;
  const excursionActiveRef = useRef(false);
  const excursionLauncherRef = useRef<HTMLElement | null>(null);
  const excursionHeadingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (excursionOpen) excursionHeadingRef.current?.focus();
  }, [excursionOpen]);

  const entryModeRef = useRef(initialPanelMode);
  const entryAtelierRef = useRef(resolveAtelierParam(initialAtelierParam));
  const entrySceneRef = useRef(resolveSceneIdParam(initialSceneParam));

  useEffect(() => {
    entryModeRef.current = initialPanelMode;
  }, [initialPanelMode]);
  useEffect(() => {
    entryAtelierRef.current = resolveAtelierParam(initialAtelierParam);
  }, [initialAtelierParam]);
  useEffect(() => {
    entrySceneRef.current = resolveSceneIdParam(initialSceneParam);
  }, [initialSceneParam]);

  // Règles pédagogiques de l'étape active
  const currentStep =
    scenario.steps[Math.min(Math.max(0, activeStepIndex), Math.max(0, scenario.steps.length - 1))];
  const hasSubmittedPrediction =
    currentStep?.kind === 'predict' ? Boolean(selectedChoiceByStep[currentStep.id]) : true;
  /** Masque réponses et vue terrestre AVANT le premier choix à l'étape 1 (Prédire). */
  const hidePredictionSpoilers =
    panelMode === 'guided' && currentStep?.kind === 'predict' && !hasSubmittedPrediction;
  /** Fige date et lieu de la question pendant l'étape 1 en mode guidé. */
  const lockQuestionInstant = panelMode === 'guided' && currentStep?.kind === 'predict';

  // During the final comparison the instrument map is a separate, optional view.
  const comparingSky = panelMode === 'guided' && currentStep?.kind === 'compare';
  const instrumentsClosed = comparingSky && expandedStudy !== currentStep.id;
  const instrumentsClosedRef = useRef(instrumentsClosed);
  instrumentsClosedRef.current = instrumentsClosed;

  // Raccourcis des 4 phases principales exactes calculées par le moteur DE441 (Atelier 1)
  const lunationEvents = useMemo(() => {
    if (!loadedDataset || activeSceneId !== 'lunation-2026-05') return null;
    try {
      return getLunationPrincipalPhases(loadedDataset);
    } catch { return null; }
  }, [loadedDataset, activeSceneId]);
  const principalPhases = useMemo<readonly PrincipalPhaseShortcut[]>(() => lunationEvents?.list.map(ev => ({
    id: ev.phaseKey + '-' + ev.utcIso, phaseKey: ev.phaseKey, label: ev.labelFr, utcIso: ev.utcIso,
  })) ?? [], [lunationEvents]);

  // Table de contacts d'éclipse pour la scène active (solaire par site, ou lunaire)
  const activeSiteForContacts = snapshot?.meta.site ?? OBSERVER_SITE_PARIS;
  const solarContactTable = useMemo(() => {
    if (!loadedDataset || activeSceneId !== 'eclipse-solaire-2026-08-12') return null;
    try {
      return findSolarEclipseContacts(loadedDataset, activeSiteForContacts);
    } catch {
      return null;
    }
  }, [loadedDataset, activeSceneId, activeSiteForContacts]);

  const lunarContactTable = useMemo(() => {
    if (!loadedDataset || activeSceneId !== 'eclipse-lunaire-2025-03-14') return null;
    try {
      return findLunarEclipseContacts(loadedDataset);
    } catch {
      return null;
    }
  }, [loadedDataset, activeSceneId]);

  const activeEclipseContacts = useMemo<readonly EclipseContactEvent[]>(() => {
    if (activeSceneId === 'eclipse-solaire-2026-08-12' && solarContactTable) {
      return solarContactTable.contacts;
    }
    if (activeSceneId === 'eclipse-lunaire-2025-03-14' && lunarContactTable) {
      return lunarContactTable.contacts;
    }
    return [];
  }, [activeSceneId, solarContactTable, lunarContactTable]);

  // Vignettes côte à côte réelles (DE441) pour Atelier 1 étape 3 (Comparer)
  const comparisonVignettes = useMemo<{
    readonly left: ComparisonVignetteData;
    readonly right: ComparisonVignetteData;
  } | null>(() => {
    if (
      !loadedDataset ||
      scenario.id !== LAB_1_LUNAR_PHASES.id ||
      currentStep?.kind !== 'compare'
    ) {
      return null;
    }
    try {
      const firstStep = scenario.steps[0];
      const simultaneous = SAME_INSTANT_COMPARISON_QUESTION;
      const firstUtc = comparisonSameInstant ? simultaneous.targetUtcIso : firstStep?.targetUtcIso;
      const secondUtc = comparisonSameInstant ? simultaneous.targetUtcIso : currentStep.targetUtcIso;
      if (!firstUtc || !secondUtc) return null;
      const firstSite = comparisonSameInstant
        ? simultaneous.siteAId
        : firstStep.siteId ?? scenario.defaultSiteId;
      const secondSite = comparisonSameInstant
        ? simultaneous.siteBId
        : currentStep.siteId ?? scenario.defaultSiteId;
      const vignette = (id: string, utc: string): ComparisonVignetteData => {
        const site = sites.find((candidate) => candidate.id === id) ?? getObserverSiteById(id);
        if (!site) throw new RangeError(`Lieu de comparaison inconnu : ${id}`);
        const tdb = utcIsoToTdbSec(utc, loadedDataset.taiMinusUtcSec);
        return {
          site,
          utcIso: utc,
          subtitle: formatUtcDateTimeFr(utc),
          lunar: computeObserverLunarObservables(loadedDataset, tdb, site),
        };
      };
      return { left: vignette(firstSite, firstUtc), right: vignette(secondSite, secondUtc) };
    } catch {
      return null;
    }
  }, [loadedDataset, currentStep, sites, scenario, comparisonSameInstant]);

  // Vignettes côte à côte réelles León et Paris aux maxima locaux pour Atelier 2 étape 1
  const eclipseComparisonVignettes = useMemo<{
    readonly leon: SolarEclipseVignetteData;
    readonly paris: SolarEclipseVignetteData;
  } | null>(() => {
    if (
      !loadedDataset ||
      loadedDataset.datasetId !== 'eclipse-solar-2026-08-12-de441' ||
      scenario.id !== 'lab-2-eclipses' ||
      currentStep?.kind !== 'predict'
    ) {
      return null;
    }
    try {
      const leonSite = sites.find((s) => s.id === 'leon') ?? OBSERVER_SITE_LEON;
      const parisSite = sites.find((s) => s.id === 'paris') ?? OBSERVER_SITE_PARIS;
      const leonTable = findSolarEclipseContacts(loadedDataset, leonSite);
      const parisTable = findSolarEclipseContacts(loadedDataset, parisSite);

      if (!leonTable.max || !parisTable.max) return null;
      const leonObs = computeObserverSolarStateAndEclipse(loadedDataset, leonTable.max.tdbSec, leonSite);
      const parisObs = computeObserverSolarStateAndEclipse(loadedDataset, parisTable.max.tdbSec, parisSite);

      return {
        leon: {
          site: leonSite,
          utcIso: leonTable.max.utcIso,
          subtitle: `Au plus fort de l’éclipse · ${formatSiteLocalDateTimeFr(leonTable.max.utcIso, leonSite.timeZone)}`,
          solarEclipse: leonObs.solarEclipse,
          sunTopocentric: leonObs.sunTopocentric,
          totalityDurationSec: leonTable.totalityDurationSec,
          maxObscuration: leonTable.maxObscuration,
        },
        paris: {
          site: parisSite,
          utcIso: parisTable.max.utcIso,
          subtitle: `Au plus fort de l’éclipse · ${formatSiteLocalDateTimeFr(parisTable.max.utcIso, parisSite.timeZone)}`,
          solarEclipse: parisObs.solarEclipse,
          sunTopocentric: parisObs.sunTopocentric,
          totalityDurationSec: parisTable.totalityDurationSec,
          maxObscuration: parisTable.maxObscuration,
        },
      };
    } catch {
      return null;
    }
  }, [loadedDataset, scenario.id, currentStep?.kind, sites]);

  /** Charge un dataset par ID (cache mémoire / `initialDatasets` / `loadDataset` / `fetch`). */
  const resolveDatasetForId = useCallback(
    async (datasetId: CosmosDatasetId, signal: AbortSignal): Promise<EphemerisDataset> => {
      const cached = datasetCacheRef.current.get(datasetId);
      if (cached) return cached;
      if (initialDatasets?.[datasetId]) {
        const ds = initialDatasets[datasetId]!;
        datasetCacheRef.current.set(datasetId, ds);
        return ds;
      }
      if (initialDataset && (initialDataset.datasetId === datasetId || datasetId === 'lunation-2026-05-de441')) {
        datasetCacheRef.current.set(initialDataset.datasetId, initialDataset);
        if (initialDataset.datasetId === datasetId) return initialDataset;
      }
      const loader = loadDataset ?? fetchDatasetById;
      const ds = await loader(signal, datasetId);
      signal.throwIfAborted();
      if (ds.datasetId !== datasetId) throw new Error('Les données reçues correspondent à une autre scène.');
      datasetCacheRef.current.set(datasetId, ds);
      return ds;
    },
    [initialDataset, initialDatasets, loadDataset]
  );

  /** Applique une session sauvegardée (hydratation initiale ou synchronisation après conflit inter-onglets). */
  const applyRestoredSessionToWorld = useCallback(
    (
      saved: SavedCosmosSession,
      world: CosmosWorldApi,
      token: CosmosSessionToken,
      targetDatasetVersion?: string
    ) => {
      useCosmosStore.getState().restoreSavedSession(saved, token);
      const restoredScenario =
        availableScenarios.find((s) => s.id === saved.activeLabId) ??
        availableScenarios[0] ??
        LAB_1_LUNAR_PHASES;
      const prog = saved.labProgressByLabId?.[saved.activeLabId];
      const stepIdx = Math.max(
        0,
        Math.min(restoredScenario.steps.length - 1, prog?.activeStepIndex ?? saved.activeStepIndex)
      );
      const step = restoredScenario.steps[stepIdx];
      const prediction = saved.panelMode === 'guided' && step?.kind === 'predict' ? step : null;
      const currentDsVersion = targetDatasetVersion ?? world.getSnapshot().meta.datasetVersion;
      const instantMatchesDataset = canRestoreInstantForDataset(
        saved.datasetVersion,
        currentDsVersion
      );

      const siteId =
        prediction?.siteId ??
        (!instantMatchesDataset && saved.panelMode === 'guided' && step
          ? step.siteId
          : saved.siteId);
      const restoredSite = sites.find((s) => s.id === siteId) ?? getObserverSiteById(siteId);
      if (restoredSite && world.getSnapshot().meta.site.id !== restoredSite.id) {
        world.setObserverSite(restoredSite);
      }
      if (prediction) {
        world.setInstantUtcIso(prediction.targetUtcIso);
      } else if (instantMatchesDataset) {
        const win = world.getSnapshot().validWindow;
        const clampedTdb = Math.max(
          win.startTdbSec,
          Math.min(win.endTdbSec, saved.instantTdbSec)
        );
        world.setInstantTdbSec(clampedTdb);
      } else if (saved.panelMode === 'guided' && step) {
        world.setInstantUtcIso(step.targetUtcIso);
      }
    },
    [availableScenarios, sites]
  );

  // Sauvegarde sérialisée et gardée par (profileGeneration, sessionRevision)
  const persistCurrentSession = useCallback(
    ({ forceReset = false }: { readonly forceReset?: boolean } = {}) => {
      const token = sessionTokenRef.current;
      const expectedGen = storageGenerationRef.current;
      const world = worldRef.current;
      if (
        !token ||
        !token.profileId ||
        expectedGen === null ||
        !world ||
        initialUtcIso ||
        initialSiteId
      ) {
        return;
      }

      const repo = branchRepository ?? getCosmosBranchRepository();
      const profileId = token.profileId;

      const writer = writerRef.current;
      const conflictsAtEdit = writer.conflicts;
      const store = useCosmosStore.getState();
      const snap = world.getSnapshot();
      const edit = {
        profileId,
        expectedProfileGeneration: expectedGen,
        forceReset,
        datasetVersion: snap.meta.datasetVersion,
        activeLabId: store.activeLabId,
        activeSceneId: store.activeSceneId,
        activeStepIndex: store.activeStepIndex,
        selectedChoiceByStep: store.selectedChoiceByStep,
        completedSteps: store.completedSteps,
        sliderTouched: store.sliderTouched,
        comparisonExplanation: store.comparisonExplanation,
        comparisonSameInstant: store.comparisonSameInstant,
        sameInstantChoiceId: store.sameInstantChoiceId,
        sameInstantCorrect: store.sameInstantCorrect,
        labProgressByLabId: store.labProgressByLabId,
        panelMode: store.panelMode,
        instantTdbSec: snap.meta.instantTdbSec,
        siteId: snap.meta.site.id,
        preferredRendererMode: store.preferredRendererMode,
        pipFovDeg: store.pipFovDeg,
      };

      store.setPersistenceStatus('saving', token);
      const pending = writer.pending
        .then(async () => {
          if (writer.conflicts !== conflictsAtEdit) return;
          const res = await repo.saveSession({ ...edit, expectedSessionRevision: writer.revision });
          if (res.ok) {
            writer.revision = res.record.sessionRevision;
            if (writer.pending === pending) store.setPersistenceStatus('saved', token);
            return;
          }
          if (res.reason === 'STALE_SESSION_REVISION') {
            writer.conflicts += 1;
            const latest = res.latestSession;
            writer.revision = latest.sessionRevision;
            if (worldRef.current === world && useCosmosStore.getState().isCurrentSession(token)) {
              const targetSceneId = inferTargetSceneForSession(latest, availableScenarios);
              const targetCfg = getSceneConfig(targetSceneId);
              if (datasetRef.current?.datasetId !== targetCfg.datasetId) {
                sceneAbortRef.current?.abort();
                const controller = new AbortController();
                sceneAbortRef.current = controller;
                try {
                  const nextDataset = await resolveDatasetForId(
                    targetCfg.datasetId,
                    controller.signal
                  );
                  if (
                    !controller.signal.aborted &&
                    worldRef.current === world &&
                    useCosmosStore.getState().isCurrentSession(token)
                  ) {
                    const site =
                      sites.find((s) => s.id === latest.siteId) ??
                      getObserverSiteById(latest.siteId) ??
                      OBSERVER_SITE_PARIS;
                    world.setDataset?.(nextDataset, {
                      initialUtcIso: targetCfg.defaultUtcIso,
                      initialSite: site,
                    });
                    datasetRef.current = nextDataset;
                    setLoadedDataset(nextDataset);
                    try {
                      const pts = sampleLunarOrbitGeocentric(nextDataset, 192).pointsM;
                      orbitPointsRef.current = pts;
                      gpuRef.current?.setLunarOrbitPolyline?.(pts);
                    } catch {
                      orbitPointsRef.current = undefined;
                    }
                    applyRestoredSessionToWorld(
                      { ...latest, activeSceneId: targetSceneId },
                      world,
                      token,
                      nextDataset.version
                    );
                    useCosmosStore
                      .getState()
                      .announce(
                        'Une progression plus récente a été chargée depuis un autre onglet.'
                      );
                    return;
                  }
                } catch {
                  if (controller.signal.aborted) return;
                  if (useCosmosStore.getState().isCurrentSession(token)) {
                    useCosmosStore.getState().restoreSavedSession(
                      { ...latest, activeSceneId: useCosmosStore.getState().activeSceneId },
                      token
                    );
                    useCosmosStore
                      .getState()
                      .setWindowBoundaryNotice(
                        `Ta progression d’un autre onglet est reprise ici. « ${targetCfg.labelFr} » ne peut pas s’ouvrir sans connexion.`
                      );
                    return;
                  }
                }
              } else {
                applyRestoredSessionToWorld(
                  { ...latest, activeSceneId: targetSceneId },
                  world,
                  token,
                  datasetRef.current?.version ?? edit.datasetVersion
                );
                useCosmosStore
                  .getState()
                  .announce('Une progression plus récente a été chargée depuis un autre onglet.');
                return;
              }
            }
            return;
          }
          if (writer.pending === pending) store.setPersistenceStatus('error', token);
        })
        .catch(() => {
          if (writer.pending === pending) store.setPersistenceStatus('error', token);
        });
      writer.pending = pending;
    },
    [
      branchRepository,
      initialUtcIso,
      initialSiteId,
      availableScenarios,
      sites,
      resolveDatasetForId,
      applyRestoredSessionToWorld,
    ]
  );

  /** Bascule le moteur unique vers une scène / un dataset donné sans perdre la session. */
  const switchWorldToScene = useCallback(
    async (
      targetSceneId: CosmosSceneId,
      options?: {
        readonly targetUtcIso?: string;
        readonly targetSiteId?: string;
        readonly announceText?: string;
        readonly forceReset?: boolean;
        readonly onReady?: () => void;
      }
    ): Promise<boolean> => {
      const token = sessionTokenRef.current;
      const world = worldRef.current;
      if (!token || !world) return false;

      sceneAbortRef.current?.abort();
      const controller = new AbortController();
      sceneAbortRef.current = controller;

      const cfg = getSceneConfig(targetSceneId);
      const targetSite =
        sites.find((s) => s.id === (options?.targetSiteId ?? cfg.defaultSiteId)) ??
        getObserverSiteById(options?.targetSiteId ?? cfg.defaultSiteId) ??
        OBSERVER_SITE_PARIS;
      const targetUtc = options?.targetUtcIso ?? cfg.defaultUtcIso;

      // Si le bon dataset est déjà monté dans le moteur
      if (datasetRef.current?.datasetId === cfg.datasetId) {
        if (world.getSnapshot().meta.mode === 'experiment') {
          world.resetToObserver();
        }
        useCosmosStore.getState().setActiveSceneId(targetSceneId);
        if (world.getSnapshot().meta.site.id !== targetSite.id) {
          world.setObserverSite(targetSite);
        }
        if (options?.targetUtcIso) {
          world.setInstantUtcIso(targetUtc);
        }
        useCosmosStore.getState().setWindowBoundaryNotice(null);
        if (options?.announceText) useCosmosStore.getState().announce(options.announceText);
        setPreviousObservation(null);
        setAnnularError(null);
        options?.onReady?.();
        persistCurrentSession({ forceReset: options?.forceReset === true });
        return true;
      }

      const applyDatasetToWorld = (nextDataset: EphemerisDataset) => {
        if (world.setDataset) {
          world.setDataset(nextDataset, {
            initialUtcIso: targetUtc,
            initialSite: targetSite,
          });
        } else {
          // Compatibilité si un worldFactory de test n'implémente pas `setDataset`
          world.setObserverSite(targetSite);
          world.setInstantUtcIso(targetUtc);
        }

        datasetRef.current = nextDataset;
        datasetCacheRef.current.set(nextDataset.datasetId, nextDataset);
        setLoadedDataset(nextDataset);
        useCosmosStore.getState().setActiveSceneId(targetSceneId);
        useCosmosStore.getState().setWindowBoundaryNotice(null);

        try {
          const pts = sampleLunarOrbitGeocentric(nextDataset, 192).pointsM;
          orbitPointsRef.current = pts;
          gpuRef.current?.setLunarOrbitPolyline?.(pts);
        } catch {
          orbitPointsRef.current = undefined;
        }

        if (options?.announceText) {
          useCosmosStore.getState().announce(options.announceText);
        }
        setPreviousObservation(null);
        setAnnularError(null);
        options?.onReady?.();
        persistCurrentSession({ forceReset: options?.forceReset === true });
      };

      const syncCached =
        datasetCacheRef.current.get(cfg.datasetId) ?? initialDatasets?.[cfg.datasetId];
      if (syncCached) {
        applyDatasetToWorld(syncCached);
        return true;
      }

      try {
        const nextDataset = await resolveDatasetForId(cfg.datasetId, controller.signal);
        if (controller.signal.aborted || !useCosmosStore.getState().isCurrentSession(token)) {
          return false;
        }
        if (worldRef.current !== world) return false;
        applyDatasetToWorld(nextDataset);
        return true;
      } catch {
        if (controller.signal.aborted || !useCosmosStore.getState().isCurrentSession(token)) {
          return false;
        }
        const msg = `« ${cfg.labelFr} » n’a pas pu s’ouvrir. Vérifie la connexion, puis réessaie. Ton observation reste affichée.`;
        // Résilience hors-ligne : la lunaison courante reste 100 % utilisable !
        useCosmosStore.getState().setWindowBoundaryNotice(msg);
        useCosmosStore.getState().announce(msg);
        return false;
      }
    },
    [resolveDatasetForId, initialDatasets, sites, persistCurrentSession]
  );

  // -------------------------------------------------------------------------
  // 1. Cycle de vie du moteur physique + hydratation durable par profil actif
  // -------------------------------------------------------------------------
  useEffect(() => {
    const store = useCosmosStore.getState();
    excursionActiveRef.current = false;
    setExcursion(null);
    const token = store.syncActiveProfile(activeProfileId);

    const requestedLabId =
      scenarioProp?.id ?? entryAtelierRef.current ?? availableScenarios[0]?.id ?? LAB_1_LUNAR_PHASES.id;
    const initialScenario =
      availableScenarios.find((s) => s.id === requestedLabId) ??
      scenarioProp ??
      LAB_1_LUNAR_PHASES;

    store.setActiveLabId(initialScenario.id);
    if (entryModeRef.current) store.setPanelMode(entryModeRef.current);

    const initialSceneFromParam = entrySceneRef.current;
    const derivedSceneId: CosmosSceneId =
      initialSceneFromParam ??
      (initialDataset
        ? datasetIdToSceneId(initialDataset.datasetId)
        : initialScenario.steps[0]?.sceneId ??
          datasetIdToSceneId(initialScenario.datasetId));

    store.setActiveSceneId(derivedSceneId);

    sessionTokenRef.current = token;
    storageGenerationRef.current = null;
    writerRef.current = { revision: 0, conflicts: 0, pending: Promise.resolve() };
    datasetCacheRef.current.clear();
    if (initialDataset) {
      datasetCacheRef.current.set(initialDataset.datasetId, initialDataset);
    }
    if (initialDatasets) {
      for (const [id, ds] of Object.entries(initialDatasets)) {
        if (ds) datasetCacheRef.current.set(id, ds);
      }
    }
    branchCommandsRef.current = [];
    branchInitialStateRef.current = null;
    setPreviousObservation(null);
    setAnnularError(null);
    branchSeqRef.current = 0;

    setReadyWorldSessionId(null);
    setLoadedDataset(null);
    datasetRef.current = null;
    orbitPointsRef.current = undefined;

    const abortController = new AbortController();
    let cancelled = false;
    let unsubscribeWorld: (() => void) | null = null;
    let localWorld: CosmosWorldApi | null = null;

    const sceneCfg = getSceneConfig(derivedSceneId);
    const firstStep = initialScenario.steps[0];
    const startUtcIso =
      initialUtcIso ??
      (initialSceneFromParam ? sceneCfg.defaultUtcIso : firstStep?.targetUtcIso ?? sceneCfg.defaultUtcIso);
    const startSiteId =
      initialSiteId ??
      (initialSceneFromParam ? sceneCfg.defaultSiteId : firstStep?.siteId ?? initialScenario.defaultSiteId);
    const startSite =
      sites.find((s) => s.id === startSiteId) ??
      getObserverSiteById(startSiteId) ??
      OBSERVER_SITE_PARIS;

    const mountWorld = (dataset: EphemerisDataset) => {
      if (cancelled || !useCosmosStore.getState().isCurrentSession(token)) return;
      const createWorld = worldFactory ?? createCosmosWorld;
      const world = createWorld({
        dataset,
        initialUtcIso: startUtcIso,
        initialSite: startSite,
      });

      if (cancelled || !useCosmosStore.getState().isCurrentSession(token)) {
        world.dispose();
        return;
      }

      localWorld = world;
      worldRef.current = world;
      datasetRef.current = dataset;
      datasetCacheRef.current.set(dataset.datasetId, dataset);
      setLoadedDataset(dataset);
      try {
        orbitPointsRef.current = sampleLunarOrbitGeocentric(dataset, 192).pointsM;
      } catch {
        orbitPointsRef.current = undefined;
      }

      const publishWorld = () => {
        useCosmosStore.getState().applyConfirmedSnapshot(world.getSnapshot(), token);
        unsubscribeWorld = world.subscribe((nextSnapshot: WorldSnapshot) => {
          if (cancelled || !useCosmosStore.getState().isCurrentSession(token)) return;
          const state = useCosmosStore.getState();
          const previous = state.snapshot?.experimentBranch;
          const next = nextSnapshot.experimentBranch;
          if (previous && next && previous.branchId === next.branchId &&
            (previous.originTdbSec !== next.originTdbSec || next.currentTick < previous.currentTick)) {
            const replay = world.getExperimentReplay?.();
            if (replay) {
              branchCommandsRef.current = [...replay.commands];
              branchSeqRef.current = Math.max(branchSeqRef.current, replay.highestSequence);
              setBranchCommandCount(replay.commands.length);
              if (previous.originTdbSec !== next.originTdbSec) {
                state.setBranchNotice('Ton réglage repart de cette date. La pente et la distance choisies sont gardées.');
              }
            }
          }
          state.applyConfirmedSnapshot(nextSnapshot, token);
        });
        setReadyWorldSessionId(token.sessionId);
      };

      // Attendre la progression et les branches sauvegardées avant d'afficher un quiz interactif.
      if (token.profileId && !initialUtcIso && !initialSiteId) {
        const repo = branchRepository ?? getCosmosBranchRepository();
        void Promise.all([
          repo.getProfileGeneration(token.profileId),
          repo.loadSession(token.profileId),
          repo.listBranches(token.profileId),
        ])
          .then(async ([gen, saved, branches]) => {
            if (cancelled || !useCosmosStore.getState().isCurrentSession(token)) return;
            storageGenerationRef.current = gen;
            writerRef.current.revision = saved?.sessionRevision ?? 0;
            branchCountRef.current = Math.max(
              branchCountRef.current,
              maxSavedVarianteNumber(branches)
            );
            useCosmosStore.getState().setSavedBranches(branches, token);

            if (saved && !scenarioProp) {
              const targetPanelMode: 'guided' | 'free' =
                entryModeRef.current ?? saved.panelMode;
              const targetLabId = entryAtelierRef.current ?? saved.activeLabId;
              const targetScenario =
                availableScenarios.find((s) => s.id === targetLabId) ?? initialScenario;
              const savedMap = saved.labProgressByLabId ?? {};
              const targetProg =
                savedMap[targetLabId] ??
                (targetLabId === saved.activeLabId
                  ? {
                      activeStepIndex: saved.activeStepIndex,
                      selectedChoiceByStep: saved.selectedChoiceByStep,
                      completedSteps: saved.completedSteps,
                      sliderTouched: saved.sliderTouched,
                      comparisonExplanation: saved.comparisonExplanation,
                      comparisonSameInstant: saved.comparisonSameInstant,
                      sameInstantChoiceId: saved.sameInstantChoiceId,
                      sameInstantCorrect: saved.sameInstantCorrect,
                    }
                  : undefined);
              const stepIdx = Math.max(
                0,
                Math.min(targetScenario.steps.length - 1, targetProg?.activeStepIndex ?? 0)
              );
              const restoredStep = targetScenario.steps[stepIdx] ?? targetScenario.steps[0];

              const savedSceneOfRecord = inferSceneOfSavedRecord(saved);
              const targetSceneId: CosmosSceneId =
                targetPanelMode === 'guided'
                  ? restoredStep?.sceneId ??
                    datasetIdToSceneId(restoredStep?.datasetId ?? targetScenario.datasetId)
                  : entrySceneRef.current ?? savedSceneOfRecord;
              const targetCfg = getSceneConfig(targetSceneId);
              const sameSceneAsSaved = savedSceneOfRecord === targetSceneId;
              const canReuseSavedInstantAndSite =
                sameSceneAsSaved &&
                (targetPanelMode === 'free'
                  ? !entrySceneRef.current || saved.panelMode === 'free'
                  : saved.activeLabId === targetLabId);
              const isImplicitReload = !entryAtelierRef.current && !entrySceneRef.current;

              const effectiveSaved: SavedCosmosSession = {
                ...saved,
                panelMode: targetPanelMode,
                activeLabId: targetLabId,
                activeSceneId: targetSceneId,
                activeStepIndex: stepIdx,
                selectedChoiceByStep: targetProg?.selectedChoiceByStep ?? {},
                completedSteps: targetProg?.completedSteps ?? {},
                sliderTouched: targetProg?.sliderTouched ?? false,
                comparisonExplanation: targetProg?.comparisonExplanation ?? '',
                comparisonSameInstant: targetProg?.comparisonSameInstant ?? false,
                sameInstantChoiceId: targetProg?.sameInstantChoiceId ?? null,
                sameInstantCorrect: targetProg?.sameInstantCorrect ?? false,
                labProgressByLabId: {
                  ...savedMap,
                  ...(targetProg ? { [targetLabId]: targetProg } : {}),
                },
                siteId: canReuseSavedInstantAndSite
                  ? saved.siteId
                  : targetPanelMode === 'guided'
                    ? restoredStep?.siteId ?? targetCfg.defaultSiteId
                    : targetCfg.defaultSiteId,
                datasetVersion: canReuseSavedInstantAndSite
                  ? saved.datasetVersion
                  : '__cross_scene_entry__',
              };

              if (targetCfg.datasetId === dataset.datasetId) {
                if (
                  !isImplicitReload ||
                  !sameSceneAsSaved ||
                  canRestoreInstantForDataset(saved.datasetVersion, dataset.version)
                ) {
                  applyRestoredSessionToWorld(
                    effectiveSaved,
                    world,
                    token,
                    dataset.version
                  );
                }
                publishWorld();
                return;
              }

              try {
                const targetDataset = await resolveDatasetForId(
                  targetCfg.datasetId,
                  abortController.signal
                );
                if (cancelled || !useCosmosStore.getState().isCurrentSession(token)) return;
                if (
                  isImplicitReload &&
                  sameSceneAsSaved &&
                  !canRestoreInstantForDataset(saved.datasetVersion, targetDataset.version)
                ) {
                  publishWorld();
                  return;
                }
                const restoredSite =
                  sites.find((s) => s.id === effectiveSaved.siteId) ??
                  getObserverSiteById(effectiveSaved.siteId) ??
                  OBSERVER_SITE_PARIS;
                if (world.setDataset) {
                  world.setDataset(targetDataset, {
                    initialUtcIso:
                      targetPanelMode === 'guided' && restoredStep
                        ? restoredStep.targetUtcIso
                        : targetCfg.defaultUtcIso,
                    initialSite: restoredSite,
                  });
                }
                datasetRef.current = targetDataset;
                setLoadedDataset(targetDataset);
                try {
                  orbitPointsRef.current = sampleLunarOrbitGeocentric(targetDataset, 192).pointsM;
                } catch {
                  orbitPointsRef.current = undefined;
                }
                applyRestoredSessionToWorld(
                  effectiveSaved,
                  world,
                  token,
                  targetDataset.version
                );
                publishWorld();
                return;
              } catch {
                if (cancelled || !useCosmosStore.getState().isCurrentSession(token)) return;
                // Pack éclipses absent hors ligne : préserver les progressions par atelier et garder le jeu courant actif.
                if (saved.labProgressByLabId) {
                  const existingProg = saved.labProgressByLabId[initialScenario.id];
                  useCosmosStore.setState((s) => ({
                    labProgressByLabId: { ...saved.labProgressByLabId, ...s.labProgressByLabId },
                    ...(existingProg
                      ? {
                          activeStepIndex: existingProg.activeStepIndex,
                          selectedChoiceByStep: { ...existingProg.selectedChoiceByStep },
                          completedSteps: { ...existingProg.completedSteps },
                          sliderTouched: existingProg.sliderTouched,
                          comparisonExplanation: existingProg.comparisonExplanation,
                          comparisonSameInstant: existingProg.comparisonSameInstant,
                          sameInstantChoiceId: existingProg.sameInstantChoiceId,
                          sameInstantCorrect: existingProg.sameInstantCorrect,
                          variantTested: existingProg.variantTested === true,
                          returnedToObserver: existingProg.returnedToObserver === true,
                        }
                      : {}),
                  }));
                }
                useCosmosStore
                  .getState()
                  .setWindowBoundaryNotice(
                    `« ${targetCfg.labelFr} » ne peut pas s’ouvrir sans connexion. Une autre scène est affichée à la place.`
                  );
                publishWorld();
                return;
              }
            } else if (saved && saved.labProgressByLabId) {
              // Si `scenarioProp` forcé en test unitaire, préserver néanmoins la map de progression par atelier !
              const existingProg = saved.labProgressByLabId[initialScenario.id];
              useCosmosStore.setState((s) => ({
                labProgressByLabId: { ...saved.labProgressByLabId, ...s.labProgressByLabId },
                ...(existingProg
                  ? {
                      activeStepIndex: existingProg.activeStepIndex,
                      selectedChoiceByStep: { ...existingProg.selectedChoiceByStep },
                      completedSteps: { ...existingProg.completedSteps },
                      sliderTouched: existingProg.sliderTouched,
                      comparisonExplanation: existingProg.comparisonExplanation,
                      comparisonSameInstant: existingProg.comparisonSameInstant,
                      sameInstantChoiceId: existingProg.sameInstantChoiceId,
                      sameInstantCorrect: existingProg.sameInstantCorrect,
                      variantTested: existingProg.variantTested === true,
                      returnedToObserver: existingProg.returnedToObserver === true,
                    }
                  : {}),
              }));
            }
            publishWorld();
          })
          .catch(() => {
            if (cancelled || !useCosmosStore.getState().isCurrentSession(token)) return;
            useCosmosStore.getState().setPersistenceStatus('error', token);
            publishWorld();
          });
      } else {
        publishWorld();
      }
    };

    const preloaded =
      (initialDatasets && initialDatasets[sceneCfg.datasetId]) ??
      (initialDataset &&
      (initialDataset.datasetId === sceneCfg.datasetId || !initialSceneFromParam)
        ? initialDataset
        : undefined);

    if (preloaded) {
      try {
        mountWorld(preloaded);
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Les données du ciel n’ont pas pu être préparées.';
        useCosmosStore.getState().setDataError(message, token);
      }
    } else {
      const loader = loadDataset ?? fetchDatasetById;
      void loader(abortController.signal, sceneCfg.datasetId)
        .then((dataset) => {
          mountWorld(dataset);
        })
        .catch((err: unknown) => {
          if (cancelled || abortController.signal.aborted) return;
          if (!useCosmosStore.getState().isCurrentSession(token)) return;
          const message =
            err instanceof Error
              ? err.message
              : 'Les données du ciel n’ont pas pu être chargées.';
          useCosmosStore.getState().setDataError(message, token);
        });
    }

    return () => {
      const current = useCosmosStore.getState();
      if (
        worldRef.current === localWorld &&
        current.isCurrentSession(token) &&
        current.isPlaying &&
        !current.pausedByBackground
      ) {
        persistCurrentSession();
      }
      cancelled = true;
      abortController.abort();
      sceneAbortRef.current?.abort();
      lastPlayMsRef.current = null;
      unsubscribeWorld?.();
      unsubscribeWorld = null;
      if (localWorld) {
        localWorld.dispose();
        if (worldRef.current === localWorld) worldRef.current = null;
        localWorld = null;
      }
      if (gpuRef.current) {
        gpuRef.current.destroy();
        gpuRef.current = null;
      }
      setReadyWorldSessionId(null);
    };
  }, [
    activeProfileId,
    availableScenarios,
    scenarioProp,
    sites,
    initialDataset,
    initialDatasets,
    loadDataset,
    worldFactory,
    branchRepository,
    initialUtcIso,
    initialSiteId,
    reloadNonce,
    applyRestoredSessionToWorld,
    persistCurrentSession,
  ]);

  // -------------------------------------------------------------------------
  // 2. Initialisation progressive WebGPU (0 submit en 2D / caché / erreur GPU)
  // -------------------------------------------------------------------------
  useEffect(() => {
    const token = sessionTokenRef.current;
    const world = worldRef.current;
    const mainCanvas = mainCanvasRef.current;
    if (!token || !world || !mainCanvas || readyWorldSessionId !== token.sessionId) {
      return undefined;
    }

    let cancelled = false;
    const factory = gpuRendererFactory ?? defaultGpuRendererFactory;

    const stateAtInit = useCosmosStore.getState();
    const initialPausedReasons: string[] = [];
    if (stateAtInit.preferredRendererMode === '2d') {
      initialPausedReasons.push('mode-2d');
    }
    if (instrumentsClosedRef.current) initialPausedReasons.push('guided-comparison');
    if (hidePredictionSpoilers) {
      initialPausedReasons.push('prediction-hidden');
    }
    if (
      (typeof document !== 'undefined' && document.visibilityState !== 'visible') ||
      contentSkippedRef.current
    ) {
      initialPausedReasons.push('host-background');
    }

    const handleStatus = (status: RendererBackendStatus) => {
      if (cancelled || !useCosmosStore.getState().isCurrentSession(token)) return;
      if (status.gpuReady && status.mode === 'webgpu' && !status.gpuError && !status.deviceLost) {
        gpuRef.current?.resume('gpu-error');
        useCosmosStore.getState().reportGpuReady(token);
      } else if (status.deviceLost || status.gpuError) {
        gpuRef.current?.pause(status.deviceLost ? 'device-lost' : 'gpu-error');
        const msg = status.gpuError ?? 'WebGPU ne répond plus.';
        useCosmosStore.getState().reportGpuFallback(msg, {
          deviceLost: status.deviceLost,
          token,
        });
        useCosmosStore
          .getState()
          .announce('La vue 3D s’est arrêtée. Le dessin en 2D prend le relais. Ta progression est gardée.');
      }
    };

    const gpu = factory({
      mainCanvas,
      onMapLabel: (body, x, y, visible) => {
        const label = bodyLabels.current[body];
        if (!label || cancelled) return;
        label.hidden = !visible;
        if (!visible) return;
        const left = (x*100).toFixed(2)+'%', top = (y*100).toFixed(2)+'%';
        if (label.style.left !== left) label.style.left = left;
        if (label.style.top !== top) label.style.top = top;
      },
      pipCanvas: pipCanvasRef.current,
      visibilityHost: viewportRef.current,
      world,
      lunarOrbitPointsM: orbitPointsRef.current,
      pipFovDeg: stateAtInit.pipFovDeg,
      pipTargetBody: stateAtInit.skyTargetBody,
      showShadowCones: stateAtInit.showShadowCones,
      shadowConeMode: shadowModeForScene(stateAtInit.activeSceneId),
      initialPausedReasons,
      reducedMotion: calmMotion,
      onStatusChange: handleStatus,
    });
    gpuRef.current = gpu;
    gpu.setMapBodiesEnlarged?.(largeMapBodiesRef.current);

    void gpu
      .init()
      .then((status) => {
        if (cancelled || !useCosmosStore.getState().isCurrentSession(token)) {
          gpu.destroy();
          if (gpuRef.current === gpu) gpuRef.current = null;
          return;
        }
        if (status.gpuReady) {
          useCosmosStore.getState().reportGpuReady(token);
          const state = useCosmosStore.getState();
          gpu.setScaleStratum(state.selectedScale);
          gpu.setReducedMotion(calmMotion);
          gpu.setPipFovDeg?.(state.pipFovDeg);
          gpu.setPipTargetBody?.(state.skyTargetBody);
          gpu.setShowShadowCones?.(state.showShadowCones);
          gpu.setShadowConeMode?.(shadowModeForScene(state.activeSceneId));
          if (orbitPointsRef.current) {
            gpu.setLunarOrbitPolyline?.(orbitPointsRef.current);
          }

          const isHidden =
            (typeof document !== 'undefined' && document.visibilityState !== 'visible') ||
            contentSkippedRef.current;
          const is2D = state.renderer.mode === '2d' || state.preferredRendererMode === '2d';
          const activeScen =
            availableScenarios.find((s) => s.id === state.activeLabId) ?? scenario;
          const stepAtReady =
            activeScen.steps[
              Math.min(state.activeStepIndex, Math.max(0, activeScen.steps.length - 1))
            ];
          const spoilersStillHidden =
            state.panelMode === 'guided' &&
            stepAtReady?.kind === 'predict' &&
            !state.selectedChoiceByStep[stepAtReady.id];

          if (excursionActiveRef.current) gpu.pause('galaxies');
          if (is2D) gpu.pause('mode-2d');
          if (spoilersStillHidden) gpu.pause('prediction-hidden');
          if (isHidden) gpu.pause('host-background');

          if (instrumentsClosedRef.current) gpu.pause('guided-comparison');
          else gpu.resume('guided-comparison');
          if (!is2D && !spoilersStillHidden && !isHidden && !instrumentsClosedRef.current) {
            gpu.start();
          }
        } else {
          gpu.pause('gpu-error');
          useCosmosStore.getState().reportGpuFallback(
            status.gpuError ?? 'Aucune carte graphique compatible avec WebGPU n’a été trouvée.',
            { deviceLost: status.deviceLost, token }
          );
        }
      })
      .catch((err: unknown) => {
        if (cancelled || !useCosmosStore.getState().isCurrentSession(token)) {
          gpu.destroy();
          if (gpuRef.current === gpu) gpuRef.current = null;
          return;
        }
        gpu.pause('gpu-error');
        const message =
          err instanceof Error ? err.message : 'WebGPU n’a pas pu démarrer.';
        useCosmosStore.getState().reportGpuFallback(message, { deviceLost: false, token });
      });

    return () => {
      cancelled = true;
      gpu.destroy();
      if (gpuRef.current === gpu) gpuRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [readyWorldSessionId, gpuRetryNonce, gpuRendererFactory]);

  // Synchronisation sans recréer le device GPU
  useEffect(() => {
    gpuRef.current?.setReducedMotion(calmMotion);
  }, [calmMotion]);

  useEffect(() => {
    gpuRef.current?.setScaleStratum(selectedScale);
  }, [selectedScale]);

  useEffect(() => {
    gpuRef.current?.setPipFovDeg?.(pipFovDeg);
  }, [pipFovDeg]);

  useEffect(() => {
    gpuRef.current?.setPipTargetBody?.(skyTargetBody);
  }, [skyTargetBody]);

  useEffect(() => {
    gpuRef.current?.setShowShadowCones?.(showShadowCones);
  }, [showShadowCones]);

  useEffect(() => {
    gpuRef.current?.setShadowConeMode?.(shadowModeForScene(activeSceneId));
  }, [activeSceneId]);

  useEffect(() => {
    const gpu = gpuRef.current;
    if (!gpu) return;
    if (renderer.gpuError || renderer.deviceLost) {
      gpu.pause('gpu-error');
      return;
    }
    if (!renderer.gpuReady) return;
    gpu.resume('gpu-error');
    if (renderer.mode === '2d') {
      gpu.pause('mode-2d');
    } else {
      gpu.resume('mode-2d');
    }
    if (hidePredictionSpoilers) {
      gpu.pause('prediction-hidden');
    } else {
      gpu.resume('prediction-hidden');
    }
    if (instrumentsClosed) gpu.pause('guided-comparison');
    else gpu.resume('guided-comparison');
    if (renderer.mode === 'webgpu' && !hidePredictionSpoilers && !instrumentsClosed) {
      const isHidden =
        (typeof document !== 'undefined' && document.visibilityState !== 'visible') ||
        contentSkippedRef.current;
      if (!isHidden) {
        gpu.start();
      }
    }
  }, [renderer.mode, renderer.gpuReady, renderer.gpuError, renderer.deviceLost, hidePredictionSpoilers, instrumentsClosed]);

  useEffect(() => {
    const showPipWebgpu =
      renderer.mode === 'webgpu' && pipVisible && !hidePredictionSpoilers && !instrumentsClosed;
    gpuRef.current?.setPipCanvas(showPipWebgpu ? pipCanvasRef.current : null);
  }, [renderer.mode, pipVisible, hidePredictionSpoilers, instrumentsClosed]);

  // -------------------------------------------------------------------------
  // 3. Pause en arrière-plan (`visibilitychange` + `contentvisibilityautostatechange`)
  // -------------------------------------------------------------------------
  useEffect(() => {
    const viewport = viewportRef.current;

    const evaluateBackgroundPause = () => {
      const hidden =
        (typeof document !== 'undefined' && document.visibilityState !== 'visible') ||
        contentSkippedRef.current;
      if (hidden) {
        const state = useCosmosStore.getState();
        if (state.isPlaying && !state.pausedByBackground) persistCurrentSession();
        lastPlayMsRef.current = null;
        useCosmosStore.getState().setPausedByBackground(true);
        gpuRef.current?.pause('host-background');
      } else {
        lastPlayMsRef.current = null;
        useCosmosStore.getState().setPausedByBackground(false);
        const state = useCosmosStore.getState();
        gpuRef.current?.resume('host-background');
        if (
          state.renderer.gpuReady &&
          state.renderer.mode === 'webgpu' &&
          !state.renderer.gpuError &&
          !state.renderer.deviceLost
        ) {
          gpuRef.current?.start();
        }
      }
    };

    const onVisibilityChange = () => evaluateBackgroundPause();
    const onContentVisibilityChange = (event: Event) => {
      const skipped = Boolean((event as Event & { skipped?: boolean }).skipped);
      contentSkippedRef.current = skipped;
      evaluateBackgroundPause();
    };

    if (typeof document !== 'undefined' && document.visibilityState !== 'visible') {
      evaluateBackgroundPause();
    }

    document.addEventListener('visibilitychange', onVisibilityChange);
    viewport?.addEventListener('contentvisibilityautostatechange', onContentVisibilityChange);

    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      viewport?.removeEventListener('contentvisibilityautostatechange', onContentVisibilityChange);
    };
  }, [persistCurrentSession]);

  // -------------------------------------------------------------------------
  // 4. Horloge de lecture (continue ou par étapes en mouvement réduit ; figée en étape 1)
  // -------------------------------------------------------------------------
  useEffect(() => {
    if (!isPlaying || excursionOpen || pausedByBackground || lockQuestionInstant || !worldRef.current) {
      lastPlayMsRef.current = null;
      return undefined;
    }

    const advance = (elapsedTdbSec: number) => {
      const world = worldRef.current;
      if (!world || excursionActiveRef.current) return false;
      const { meta, validWindow } = world.getSnapshot();
      if (meta.mode === 'experiment') {
        useCosmosStore.getState().setIsPlaying(false);
        return false;
      }
      const next = meta.instantTdbSec + elapsedTdbSec;
      world.setInstantTdbSec(Math.min(next, validWindow.endTdbSec));
      if (next < validWindow.endTdbSec) return true;

      const store = useCosmosStore.getState();
      store.setIsPlaying(false);
      store.setWindowBoundaryNotice(
        `Tu es à la dernière date disponible ici : ${formatUtcDateTimeFr(validWindow.endUtcIso)}.`
      );
      persistCurrentSession();
      return false;
    };

    if (calmMotion) {
      const stepSec = activeSceneId === 'lunation-2026-05' ? 6 * 3600 : 120;
      const intervalId = window.setInterval(() => advance(stepSec), 900);
      return () => window.clearInterval(intervalId);
    }

    let rafId = 0;
    lastPlayMsRef.current = null;

    const frame = (nowMs: number) => {
      const world = worldRef.current;
      const store = useCosmosStore.getState();
      if (!world || !store.isPlaying || store.pausedByBackground) {
        lastPlayMsRef.current = null;
        return;
      }
      const prevMs = lastPlayMsRef.current;
      lastPlayMsRef.current = nowMs;
      const dtSec = prevMs === null ? 0 : Math.min(0.1, Math.max(0, (nowMs - prevMs) / 1000));
      if (dtSec > 0 && !advance(dtSec * store.timeSpeedSecPerRealSec)) return;
      rafId = window.requestAnimationFrame(frame);
    };

    rafId = window.requestAnimationFrame(frame);
    return () => {
      window.cancelAnimationFrame(rafId);
      lastPlayMsRef.current = null;
    };
  }, [
    isPlaying,
    excursionOpen,
    pausedByBackground,
    lockQuestionInstant,
    calmMotion,
    timeSpeedSecPerRealSec,
    activeSceneId,
    persistCurrentSession,
  ]);

  // -------------------------------------------------------------------------
  // 5. Actions utilisateur (toutes relayées au moteur unique + persistance + aria-live)
  // -------------------------------------------------------------------------
  const rejectLockedChange = useCallback(() => {
    const msg =
      'Réponds d’abord à la question. La date et la ville restent bloquées jusqu’à l’étape suivante. Tu peux aussi ouvrir l’exploration libre.';
    useCosmosStore.getState().setWindowBoundaryNotice(msg);
    useCosmosStore.getState().announce(msg);
  }, []);

  const applyInstantTdb = useCallback(
    (tdbSec: number, announceText?: string, { bypassLock = false } = {}) => {
      if (lockQuestionInstant && !bypassLock) {
        rejectLockedChange();
        return;
      }
      const world = worldRef.current;
      if (!world) return;
      const res = world.setInstantTdbSec(tdbSec);
      if (!res.ok) {
        useCosmosStore.getState().setWindowBoundaryNotice(res.messageFr);
        useCosmosStore.getState().announce(res.messageFr);
        return;
      }
      useCosmosStore.getState().setWindowBoundaryNotice(null);
      if (announceText) useCosmosStore.getState().announce(announceText);
      persistCurrentSession();
    },
    [lockQuestionInstant, rejectLockedChange, persistCurrentSession]
  );

  const applyInstantUtc = useCallback(
    (utcIso: string, announceText?: string, { bypassLock = false } = {}) => {
      if (lockQuestionInstant && !bypassLock) {
        rejectLockedChange();
        return;
      }
      const world = worldRef.current;
      if (!world) return;
      const res = world.setInstantUtcIso(utcIso);
      if (!res.ok) {
        useCosmosStore.getState().setWindowBoundaryNotice(res.messageFr);
        useCosmosStore.getState().announce(res.messageFr);
        return;
      }
      useCosmosStore.getState().setWindowBoundaryNotice(null);
      if (announceText) useCosmosStore.getState().announce(announceText);
      persistCurrentSession();
    },
    [lockQuestionInstant, rejectLockedChange, persistCurrentSession]
  );

  const showFilmInstant = useCallback((utc: string, landmark: boolean) => {
    const store = useCosmosStore.getState();
    if (store.isPlaying) store.setIsPlaying(false);
    const world = worldRef.current;
    if (world && world.getSnapshot().meta.instantUtcIso !== utc) world.setInstantUtcIso(utc);
    if (landmark) persistCurrentSession();
  }, [persistCurrentSession]);

  const handleStepSeconds = useCallback(
    (seconds: number) => {
      if (lockQuestionInstant) {
        rejectLockedChange();
        return;
      }
      const world = worldRef.current;
      if (!world) return;
      const current = world.getSnapshot();
      const target = current.meta.instantTdbSec + seconds;
      const clamped = Math.max(
        current.validWindow.startTdbSec,
        Math.min(current.validWindow.endTdbSec, target)
      );
      if (clamped !== target) {
        useCosmosStore
          .getState()
          .setWindowBoundaryNotice('Impossible d’aller plus loin : les données du ciel s’arrêtent à cette date.');
      } else {
        useCosmosStore.getState().setWindowBoundaryNotice(null);
      }
      const res = world.setInstantTdbSec(clamped);
      if (res.ok) {
        const snap = res.snapshot;
        useCosmosStore
          .getState()
          .announce(
            `Date réglée au ${formatUtcDateTimeFr(snap.meta.instantUtcIso)}, phase : ${snap.lunar.calendarPhaseNameFr} (${formatPhasePercentFr(snap.lunar.illuminatedFraction)}).`
          );
        persistCurrentSession();
      }
    },
    [lockQuestionInstant, rejectLockedChange, persistCurrentSession]
  );

  const handleStepHours = useCallback(
    (hours: number) => handleStepSeconds(hours * 3600),
    [handleStepSeconds]
  );

  const handleSelectSite = useCallback(
    (site: ObserverSite) => {
      if (lockQuestionInstant) {
        rejectLockedChange();
        return;
      }
      const world = worldRef.current;
      if (!world) return;
      const next = world.setObserverSite(site);
      useCosmosStore.getState().setWindowBoundaryNotice(null);
      useCosmosStore
        .getState()
        .announce(
          useCosmosStore.getState().activeSceneId === 'eclipse-solaire-2026-08-12' && next.solarEclipse
            ? `Lieu changé pour ${site.nameFr}. ${next.solarEclipse.horizonVisibility === 'below' ? 'Le Soleil est sous l’horizon.' : next.solarEclipse.horizonVisibility === 'crossing' ? 'L’horizon coupe le Soleil.' : 'Le Soleil est au-dessus de l’horizon.'}`
            : next.lunar.horizonLabelFr
            ? `Lieu changé pour ${site.nameFr}. ${next.lunar.horizonLabelFr}.`
            : `Lieu changé pour ${site.nameFr}. La Lune est levée.`
        );
      persistCurrentSession();
    },
    [lockQuestionInstant, rejectLockedChange, persistCurrentSession]
  );

  const handleSelectScene = useCallback(
    (sceneId: CosmosSceneId) => {
      if (lockQuestionInstant) {
        rejectLockedChange();
        return;
      }
      const cfg = getSceneConfig(sceneId);
      void switchWorldToScene(sceneId, {
        onReady: () => {
          replaceSceneParam(sceneId);
        },
        targetUtcIso: cfg.defaultUtcIso,
        targetSiteId: cfg.defaultSiteId,
        announceText: `Scène chargée : ${cfg.labelFr}.`,
      });
    },
    [lockQuestionInstant, rejectLockedChange, switchWorldToScene]
  );

  const handleJumpToContact = useCallback(
    (contact: EclipseContactEvent) => {
      if (lockQuestionInstant) {
        rejectLockedChange();
        return;
      }
      const site = worldRef.current?.getSnapshot().meta.site;
      const time = site
        ? `${formatSiteClockFr(contact.utcIso, site.timeZone)} ${atCity(site.nameFr)}`
        : formatUtcTimeWithSecFr(contact.utcIso);
      applyInstantTdb(contact.tdbSec, `${contact.labelFr} : ${time}.`);
    },
    [lockQuestionInstant, rejectLockedChange, applyInstantTdb]
  );

  const openGalaxyAtlas = useCallback((startAt: 'moon' | 'milky-way' | 'local-group', initialDistanceM?: number) => {
    const current = worldRef.current?.getSnapshot();
    if (!current) return;
    const bodies = current.experimentBranch?.variant.bodies ?? current.bodies;
    const solarPositionsM = Object.fromEntries(Object.entries(bodies).map(([id, body]) => [id, body.positionM]));
    const launcher = document.activeElement;
    excursionLauncherRef.current = launcher instanceof HTMLElement && launcher !== document.body ? launcher : viewportRef.current;
    excursionActiveRef.current = true;
    gpuRef.current?.pause('galaxies');
    lastPlayMsRef.current = null;
    setExcursion({ startAt, initialDistanceM, solarPositionsM, profileId: activeProfileId });
  }, [activeProfileId]);

  function closeExcursion() {
    excursionActiveRef.current = false;
    lastPlayMsRef.current = null;
    setExcursion(null);
    gpuRef.current?.resume('galaxies');
  }

  function returnToObservation() {
    closeExcursion();
    requestAnimationFrame(() => (excursionLauncherRef.current ?? viewportRef.current)?.focus());
  }

  const handleSelectScale = useCallback((scale: ScaleStratum) => {
    if (scale === 'galaxy' || scale === 'local-group') {
      openGalaxyAtlas(scale === 'galaxy' ? 'milky-way' : 'local-group');
      return;
    }
    useCosmosStore.getState().setSelectedScale(scale);
    const label = { body: 'Lune à 10 km', 'earth-moon': 'système Terre-Lune', 'solar-system': 'Système solaire' }[scale];
    useCosmosStore.getState().announce(`Échelle changée : ${label}.`);
  }, [openGalaxyAtlas]);

  const handleTogglePlaying = useCallback(() => {
    if (lockQuestionInstant) {
      rejectLockedChange();
      return;
    }
    const store = useCosmosStore.getState();
    const next = !store.isPlaying;
    store.setIsPlaying(next);
    store.announce(next ? 'Le temps avance.' : 'Le temps est en pause.');
    if (!next) {
      persistCurrentSession();
    }
  }, [lockQuestionInstant, rejectLockedChange, persistCurrentSession]);

  const handleSetPanelMode = useCallback(
    async (mode: 'guided' | 'free') => {
      const store = useCosmosStore.getState();
      const finish = () => {
        if (mode === 'guided') {
          setPreviousObservation(null);
          setAnnularError(null);
        }
        store.setPanelMode(mode);
        store.setWindowBoundaryNotice(null);
        const url = new URL(window.location.href);
        if (url.pathname === '/observatoire') {
          url.searchParams.set('mode', mode === 'free' ? 'libre' : 'guide');
          if (mode === 'guided') url.searchParams.delete('scene');
          if (url.href !== window.location.href) window.history.replaceState(null, '', url);
        }
        store.announce(mode === 'free' ? 'Exploration libre ouverte.' : 'Retour à l’atelier guidé.');
      };
      const step = scenario.steps[store.activeStepIndex];
      if (mode === 'guided' && step && worldRef.current) {
        const target = step.sceneId ?? datasetIdToSceneId(step.datasetId ?? scenario.datasetId);
        if (target !== store.activeSceneId || step.kind === 'predict') {
          store.setIsPlaying(false);
          return switchWorldToScene(target, {
            targetUtcIso: step.targetUtcIso,
            targetSiteId: step.siteId,
            onReady: finish,
          });
        }
      }
      sceneAbortRef.current?.abort();
      finish();
      persistCurrentSession();
      return true;
    },
    [scenario, switchWorldToScene, persistCurrentSession]
  );

  const handleSelectLab = useCallback(
    async (nextLabId: string, openGuided = false) => {
      const target = availableScenarios.find((s) => s.id === nextLabId);
      if (!target) return false;
      const store = useCosmosStore.getState();
      const index = nextLabId === store.activeLabId ? store.activeStepIndex : store.labProgressByLabId[nextLabId]?.activeStepIndex ?? 0;
      const step = target.steps[index] ?? target.steps[0];
      if (!step) return false;
      store.setIsPlaying(false);
      return switchWorldToScene(step.sceneId ?? datasetIdToSceneId(step.datasetId ?? target.datasetId), {
        targetUtcIso: step.targetUtcIso,
        targetSiteId: step.siteId,
        announceText: `Atelier sélectionné : ${target.title[band]}.`,
        onReady: () => {
          store.setActiveLabId(nextLabId);
          if (openGuided) store.setPanelMode('guided');
          const url = new URL(window.location.href);
          if (url.pathname === '/observatoire') {
            url.searchParams.set('atelier', atelierSlugForLabId(nextLabId));
            if (openGuided) url.searchParams.set('mode', 'guide');
            url.searchParams.delete('scene');
            window.history.replaceState(null, '', url);
          }
        },
      });
    },
    [availableScenarios, band, switchWorldToScene]
  );

  // On initialise le monde une seule fois. Les liens entre ateliers lunaires et
  // le retour du navigateur changent ensuite la requête sur cette même page.
  const lunarRoute = `${initialPanelMode ?? ''}/${initialAtelierParam ?? ''}/${initialSceneParam ?? ''}`;
  const appliedLunarRoute = useRef(lunarRoute);
  useEffect(() => {
    if (appliedLunarRoute.current === lunarRoute) return;
    if (!readyWorldSessionId) {
      // Une première ouverture hors ligne peut échouer avant la création du monde.
      // Le menu reste disponible pour ouvrir une autre scène déjà sur l'appareil.
      if (dataError) {
        appliedLunarRoute.current = lunarRoute;
        setReloadNonce(n => n + 1);
      }
      return;
    }
    const state = useCosmosStore.getState();
    if (!state.snapshot) return;
    appliedLunarRoute.current = lunarRoute;
    sceneAbortRef.current?.abort();
    const requestedLab = resolveAtelierParam(initialAtelierParam);
    const requestedScene = resolveSceneIdParam(initialSceneParam);
    let change: Promise<boolean>;
    if (initialPanelMode === 'guided' && requestedLab && requestedLab !== state.activeLabId) {
      change = handleSelectLab(requestedLab, true);
    } else if (initialPanelMode === 'free' && requestedScene && requestedScene !== state.activeSceneId) {
      const config = getSceneConfig(requestedScene);
      change = switchWorldToScene(requestedScene, {
        targetUtcIso: config.defaultUtcIso,
        targetSiteId: config.defaultSiteId,
        onReady: () => { void handleSetPanelMode('free'); },
      });
    } else if (initialPanelMode && state.panelMode !== initialPanelMode) {
      change = handleSetPanelMode(initialPanelMode);
    } else {
      return;
    }

    const signal = sceneAbortRef.current?.signal;
    void change.then(opened => {
      if (opened || signal?.aborted || appliedLunarRoute.current !== lunarRoute) return;
      // Un pack absent ne doit pas laisser l'adresse pointer vers l'atelier refusé.
      const actual = useCosmosStore.getState();
      const url = new URL(window.location.href);
      if (url.pathname !== '/observatoire') return;
      url.searchParams.delete('atelier');
      url.searchParams.delete('scene');
      url.searchParams.set('mode', actual.panelMode === 'free' ? 'libre' : 'guide');
      if (actual.panelMode === 'free') url.searchParams.set('scene', actual.activeSceneId);
      else url.searchParams.set('atelier', atelierSlugForLabId(actual.activeLabId));
      window.history.replaceState(null, '', url);
      const notice = 'Cette page ne s’ouvre pas pour le moment. Ton observation est gardée. Pour réessayer, ouvre le menu « Parcourir ».';
      actual.setWindowBoundaryNotice(notice);
      actual.announce(notice);
    });
  }, [lunarRoute, readyWorldSessionId, dataError, initialPanelMode, initialAtelierParam, initialSceneParam,
    handleSelectLab, handleSetPanelMode, switchWorldToScene]);

  const handleGoToStep = useCallback(
    (index: number, { forceReset = false }: { readonly forceReset?: boolean } = {}) => {
      const clamped = Math.max(0, Math.min(scenario.steps.length - 1, index));
      const targetStep = scenario.steps[clamped];
      if (!targetStep) return;
      setExpandedStudy(null);
      const store = useCosmosStore.getState();
      store.setIsPlaying(false);
      const targetScene = targetStep.sceneId ?? datasetIdToSceneId(targetStep.datasetId ?? scenario.datasetId);
      void switchWorldToScene(targetScene, {
        targetUtcIso: targetStep.targetUtcIso,
        targetSiteId: targetStep.siteId,
        announceText: `Étape ${clamped + 1} : ${targetStep.title[band]}.`,
        forceReset,
        onReady: () => {
          store.setActiveStepIndex(clamped);
          if (targetStep.kind !== 'compare') store.setComparisonSameInstant(false);
          const previousFocus = document.activeElement;
          requestAnimationFrame(() => {
            if (
              document.activeElement &&
              document.activeElement !== previousFocus &&
              document.activeElement !== document.body
            ) {
              return;
            }
            const heading = document.getElementById('consigne-atelier-lunaire');
            if (heading?.closest('[data-step-id]')?.getAttribute('data-step-id') === targetStep.id) {
              heading.focus({ preventScroll: true });
              heading.scrollIntoView({ block: 'start' });
            }
          });
        },
      });
    },
    [scenario, band, switchWorldToScene]
  );

  const handleSelectChoice = useCallback(
    (step: GuidedLabStep, choice: GuidedLabChoice) => {
      const store = useCosmosStore.getState();
      const reveal = step.kind === 'predict' && !store.selectedChoiceByStep[step.id];
      store.selectChoiceForStep(step.id, choice.id, choice.isCorrect);
      store.announce(choice.feedback[band]);
      // On phones the answer and comparison now replace the sky above the controls.
      if (reveal && window.matchMedia?.('(max-width: 1023px)').matches) {
        requestAnimationFrame(() => {
          const target = document.getElementById('activite-atelier-lunaire');
          if (target?.dataset.stepId !== step.id) return;
          target.focus({preventScroll:true});
          target.scrollIntoView?.({block:'start',behavior:'instant'});
        });
      }
      persistCurrentSession();
    },
    [band, persistCurrentSession]
  );

  const handleSelectSameInstantChoice = useCallback(
    (choice: GuidedLabChoice) => {
      const store = useCosmosStore.getState();
      store.selectSameInstantChoice(choice.id, choice.isCorrect);
      store.announce(choice.feedback[band]);
      persistCurrentSession();
    },
    [band, persistCurrentSession]
  );

  const handleGuidedDate = useCallback(
    (utcIso: string, label?: string) => {
      const store = useCosmosStore.getState();
      const previous = worldRef.current?.getSnapshot().meta.instantUtcIso;
      if (previous && Date.parse(previous) !== Date.parse(utcIso)) {
        const step = scenario.steps[store.activeStepIndex];
        if (step?.kind === 'manipulate' && scenario.id === LAB_1_LUNAR_PHASES.id) {
          store.markSliderTouched();
          store.completeStep(step.id);
        }
      }
      applyInstantUtc(utcIso, label ? `Lune affichée : ${label}.` : undefined);
    },
    [applyInstantUtc, scenario.id, scenario.steps]
  );

  // -------------------------------------------------------------------------
  // 5b. Actions du bac à sable physique (Branches expérimentales + IndexedDB)
  // -------------------------------------------------------------------------
  const ensureExperimentBranchOpen = useCallback((): WorldSnapshot | null => {
    const world = worldRef.current;
    if (!world) return null;
    const snap = world.getSnapshot();
    if (snap.meta.mode === 'experiment') return snap;

    branchCountRef.current =
      Math.max(
        branchCountRef.current,
        maxSavedVarianteNumber(useCosmosStore.getState().savedBranches)
      ) + 1;
    const branchId = `variante-${branchCountRef.current}`;
    branchSeqRef.current = 0;
    branchCommandsRef.current = [];
    setBranchCommandCount(0);
    branchInitialStateRef.current = {
      instantTdbSec: snap.meta.instantTdbSec,
      instantUtcIso: snap.meta.instantUtcIso,
      siteId: snap.meta.site.id,
      datasetId: snap.meta.datasetId ?? datasetRef.current?.datasetId ?? 'lunation-2026-05-de441',
      datasetVersion: snap.meta.datasetVersion,
      sceneId: useCosmosStore.getState().activeSceneId,
    };
    branchWriterRef.current = { revision: null, pending: Promise.resolve() };
    const opened = world.openExperimentBranch(branchId, { stepSec: 60 });
    useCosmosStore.getState().setIsPlaying(false);
    useCosmosStore.getState().setBranchNotice(null);
    useCosmosStore
      .getState()
      .announce('Ton réglage est créé. Il part du vrai ciel que tu regardais.');
    return opened;
  }, []);

  const visitAnnularAxis = async () => {
    const world = worldRef.current;
    if (!world || useCosmosStore.getState().panelMode !== 'free') return;
    sceneAbortRef.current?.abort();
    const request = new AbortController();
    sceneAbortRef.current = request;
    setAnnularError(null);
    let axis: ObserverSite;
    try {
      const dataset = await resolveDatasetForId('eclipse-solar-2026-08-12-de441', request.signal);
      if (request.signal.aborted || world !== worldRef.current) return;
      axis = locateAnnularAxis(dataset);
    } catch {
      if (!request.signal.aborted) setAnnularError('L’éclipse en anneau n’a pas pu s’ouvrir. Vérifie la connexion, puis réessaie.');
      return;
    }

    const store = useCosmosStore.getState();
    const { meta } = world.getSnapshot();
    const previous: ObservationBeforeShortcut = {
      scene: store.activeSceneId, site: meta.site, instantTdbSec: meta.instantTdbSec,
      replay: world.getExperimentReplay?.() ?? null,
      writer: branchWriterRef.current, sequence: branchSeqRef.current,
      initialState: branchInitialStateRef.current, pipVisible: store.pipVisible,
      pipFovDeg: store.pipFovDeg, skyTarget: store.skyTargetBody, speed: store.timeSpeedSecPerRealSec,
      urlScene: new URL(window.location.href).searchParams.get('scene'),
    };
    await switchWorldToScene('eclipse-solaire-2026-08-12', {
      targetUtcIso: ANNULAR_AXIS_UTC,
      targetSiteId: axis.id,
      onReady: () => {
        setPreviousObservation(previous);
        const opened = ensureExperimentBranchOpen();
        if (!opened) return;
        const command = annularDistanceCommand(opened.meta.branchId);
        const receipt = world.dispatchCommand(command);
        if (!receipt.accepted) {
          setAnnularError('L’éclipse en anneau n’a pas pu s’ouvrir. Réessaie.');
          return;
        }
        branchCommandsRef.current = [command];
        branchSeqRef.current = command.sequence;
        setBranchCommandCount(1);
        store.setPipVisible(true);
        store.setPipFovDeg(PIP_FOV_ZOOMED_DEG);
        replaceSceneParam('eclipse-solaire-2026-08-12');
        store.announce('Éclipse annulaire simulée. Depuis cet endroit, le bord du Soleil forme un anneau autour de la Lune.');
      },
    });
  };

  const returnFromAnnularAxis = () => {
    const previous = previousObservation;
    const world = worldRef.current;
    if (!world || !previous) return;
    const { replay } = previous;
    void switchWorldToScene(previous.scene, {
      targetSiteId: replay?.originSite.id ?? previous.site.id,
      onReady: () => {
        world.setInstantTdbSec(replay?.originTdbSec ?? previous.instantTdbSec);
        if (replay) {
          world.openExperimentBranch(replay.branchId, { stepSec: replay.stepSec });
          if (!replayBranchCommands(world, replay.commands, replay.currentTick)) {
            world.resetToObserver();
            setAnnularError('Ton réglage n’a pas pu être retrouvé. Tu vois le vrai ciel.');
            return;
          }
        }
        world.setObserverSite(previous.site);
        branchWriterRef.current = previous.writer;
        branchSeqRef.current = previous.sequence;
        branchInitialStateRef.current = previous.initialState;
        branchCommandsRef.current = [...(replay?.commands ?? [])];
        setBranchCommandCount(branchCommandsRef.current.length);
        const store = useCosmosStore.getState();
        store.setBranchNotice(null);
        store.setPipVisible(previous.pipVisible);
        store.setPipFovDeg(previous.pipFovDeg);
        store.setSkyTargetBody(previous.skyTarget);
        store.setTimeSpeedSecPerRealSec(previous.speed);
        replaceSceneParam(previous.urlScene);
        store.announce('Ton observation précédente est de nouveau affichée.');
        annularButtonRef.current?.focus();
      },
    });
  };

  useEffect(() => {
    if (previousObservation) freeEarthViewRef.current?.focus();
  }, [previousObservation]);

  const handleOpenExperimentBranch = useCallback(() => {
    ensureExperimentBranchOpen();
  }, [ensureExperimentBranchOpen]);

  const dispatchSandboxParameter = useCallback(
    (parameter: string, value: number, unit: string, bodyId: string | undefined, summary: string) => {
      const world = worldRef.current;
      if (!world) return;
      const snap = ensureExperimentBranchOpen();
      if (!snap) return;

      branchSeqRef.current = Math.max(branchSeqRef.current, world.getExperimentReplay?.()?.highestSequence ?? 0) + 1;
      const cmd: CosmosCommand = {
        branchId: snap.meta.branchId,
        tick: snap.meta.tick,
        sequence: branchSeqRef.current,
        commandId: `${snap.meta.branchId}-cmd-${branchSeqRef.current}`,
        parameter,
        bodyId,
        value,
        unit,
      };
      const receipt = world.dispatchCommand(cmd);
      if (!receipt.accepted) {
        const msg = 'Ce réglage n’est pas possible ici. Essaie une autre valeur, ou reviens au vrai ciel.';
        useCosmosStore.getState().setBranchNotice(msg);
        useCosmosStore.getState().announce(msg);
        return;
      }

      branchCommandsRef.current = [...branchCommandsRef.current, cmd];
      setBranchCommandCount(branchCommandsRef.current.length);
      const store = useCosmosStore.getState();
      const experiment = world.getSnapshot().experimentBranch;
      const witness = experiment?.witness.solarEclipse;
      const variant = experiment?.variant.solarEclipse;
      const guidedManipulation = store.panelMode === 'guided' && scenario.id === 'lab-2-eclipses' &&
        scenario.steps[store.activeStepIndex]?.kind === 'manipulate';
      const lostTotality = witness?.kind === 'total' && witness.horizonVisibility !== 'below' &&
        variant && variant.kind !== 'total' && variant.horizonVisibility !== 'below' &&
        variant.obscuration < witness.obscuration;
      if (guidedManipulation && lostTotality) store.markVariantTested();
      store.setBranchNotice(guidedManipulation && !lostTotality
        ? 'Essaie « +5° ». Dans « Ton réglage », la barre raccourcit quand la Lune laisse voir une partie du Soleil.'
        : null);
      store.announce(summary);
      persistCurrentSession();
    },
    [ensureExperimentBranchOpen, persistCurrentSession, scenario]
  );

  const handleSetInclinationDeg = useCallback(
    (deg: number) => {
      dispatchSandboxParameter(
        'lunarOrbitalInclinationDeg',
        deg,
        'deg',
        undefined,
        `Dans ton réglage, le trajet de la Lune est penché de ${formatAngleDegFr(deg, 1, true)}.`
      );
    },
    [dispatchSandboxParameter]
  );

  const handleSetEarthMoonDistanceM = useCallback(
    (distanceM: number) => {
      dispatchSandboxParameter(
        'earthMoonDistanceM',
        distanceM,
        'm',
        undefined,
        `Dans ton réglage, la Lune est à ${formatDistanceKmFr(distanceM)} de la Terre.`
      );
    },
    [dispatchSandboxParameter]
  );

  const handleStepExperimentForward = useCallback(() => {
    const world = worldRef.current;
    if (!world || !world.stepExperiment) return;
    world.stepExperiment(1);
    useCosmosStore.getState().announce('Ton réglage a avancé d’une minute.');
  }, []);

  const handleRewindExperiment = useCallback(() => {
    const world = worldRef.current;
    if (!world) return;
    const branch = world.getSnapshot().experimentBranch;
    if (!branch) return;
    if (branch.currentTick > branch.earliestAvailableTick && world.rewindToTick) {
      const prevTick = Math.max(branch.earliestAvailableTick, branch.currentTick - 1);
      world.rewindToTick(prevTick);
      branchCommandsRef.current = branchCommandsRef.current.filter((c) => c.tick <= prevTick);
      setBranchCommandCount(branchCommandsRef.current.length);
      useCosmosStore.getState().announce('Ton réglage a reculé d’une minute.');
      return;
    }
    if (branch.currentTick !== 0) return;
    const effectiveCommands = world.getExperimentReplay?.()?.commands ?? branchCommandsRef.current;
    // Au pas 0 : revenir avant la dernière manipulation en rouvrant la branche et en rejouant les commandes précédentes
    if (effectiveCommands.length > 0) {
      const previousCommands = effectiveCommands.slice(0, -1);
      const originTdb = branch.originTdbSec;
      world.resetToObserver();
      world.setInstantTdbSec(originTdb);
      branchCountRef.current =
        Math.max(
          branchCountRef.current,
          maxSavedVarianteNumber(useCosmosStore.getState().savedBranches)
        ) + 1;
      const nextBranchId = `variante-${branchCountRef.current}`;
      branchWriterRef.current = { revision: null, pending: Promise.resolve() };
      world.openExperimentBranch(nextBranchId, { stepSec: branch.stepSec });
      branchCommandsRef.current = [];
      branchSeqRef.current = 0;
      for (const oldCmd of previousCommands) {
        branchSeqRef.current += 1;
        const replayed: CosmosCommand = {
          ...oldCmd,
          branchId: nextBranchId,
          tick: 0,
          sequence: branchSeqRef.current,
          commandId: `${nextBranchId}-cmd-${branchSeqRef.current}`,
        };
        const receipt = world.dispatchCommand(replayed);
        if (receipt.accepted) {
          branchCommandsRef.current = [...branchCommandsRef.current, replayed];
        }
      }
      useCosmosStore.getState().announce('Ton dernier changement est annulé.');
      setBranchCommandCount(branchCommandsRef.current.length);
    }
  }, []);

  const handleResetToObserver = useCallback(() => {
    const world = worldRef.current;
    if (!world) return;
    const restored = world.resetToObserver();
    branchCommandsRef.current = [];
    setBranchCommandCount(0);
    const store = useCosmosStore.getState();
    const eclipsePractice = store.panelMode === 'guided' && scenario.id === 'lab-2-eclipses' &&
      scenario.steps[store.activeStepIndex]?.kind === 'manipulate';
    store.setBranchNotice(eclipsePractice && !store.variantTested
      ? 'Tu as retrouvé le vrai ciel. Appuie sur « Créer mon réglage », puis sur « +5° ». Regarde la barre dans « Ton réglage », puis reviens au vrai ciel.'
      : null);
    if (store.panelMode === 'guided' && store.variantTested) {
      store.markReturnedToObserver();
      const step = scenario.steps[store.activeStepIndex];
      if (scenario.id === 'lab-2-eclipses' && step?.kind === 'manipulate') {
        store.completeStep(step.id);
      }
    }
    store.announce(
      `Tu vois de nouveau le vrai ciel du ${formatUtcDateTimeFr(restored.meta.instantUtcIso)}.`
    );
    persistCurrentSession();
  }, [scenario.id, scenario.steps, persistCurrentSession]);

  const handleSaveBranch = useCallback(() => {
    const token = sessionTokenRef.current;
    const expectedGen = storageGenerationRef.current;
    const world = worldRef.current;
    if (!token || !token.profileId || expectedGen === null || !world) return;

    const snap = world.getSnapshot();
    if (snap.meta.mode !== 'experiment') return;

    const repo = branchRepository ?? getCosmosBranchRepository();
    const incDeg = snap.experimentBranch?.activeParameters?.lunarOrbitalInclinationDeg ?? 0;
    const labelFr =
      Math.abs(incDeg) > 0.05
        ? `${formatBranchNameFr(snap.meta.branchId)} · pente ${formatAngleDegFr(incDeg, 1, true)}`
        : formatBranchNameFr(snap.meta.branchId);

    const replay = world.getExperimentReplay?.();
    const initialState: SavedBranchInitialState = {
      instantTdbSec: replay?.originTdbSec ?? snap.experimentBranch?.originTdbSec ?? snap.meta.instantTdbSec,
      instantUtcIso: replay?.originUtcIso ?? snap.experimentBranch?.originUtcIso ?? snap.meta.instantUtcIso,
      siteId: replay?.originSite.id ?? branchInitialStateRef.current?.siteId ?? snap.meta.site.id,
      datasetId: snap.meta.datasetId ?? datasetRef.current?.datasetId ?? 'lunation-2026-05-de441',
      datasetVersion: snap.meta.datasetVersion,
      sceneId: useCosmosStore.getState().activeSceneId,
    };

    const writer = branchWriterRef.current;
    const edit = {
      profileId: token.profileId,
      expectedProfileGeneration: expectedGen,
      branchId: snap.meta.branchId,
      modelId: snap.meta.modelId,
      modelVersion: snap.meta.modelVersion,
      datasetId: initialState.datasetId,
      datasetVersion: snap.meta.datasetVersion,
      sceneId: useCosmosStore.getState().activeSceneId,
      labelFr,
      initialInstantTdbSec: initialState.instantTdbSec,
      initialUtcIso: initialState.instantUtcIso,
      siteId: snap.meta.site.id,
      initialState,
      commands: replay?.commands ?? branchCommandsRef.current,
      highestSequence: Math.max(branchSeqRef.current, replay?.highestSequence ?? 0),
      targetTick: replay?.currentTick ?? snap.experimentBranch?.currentTick ?? snap.meta.tick,
      stepSec: snap.experimentBranch?.stepSec ?? 60,
    };
    const isActive = () => useCosmosStore.getState().isCurrentSession(token) &&
      writer === branchWriterRef.current && world.getSnapshot().meta.branchId === edit.branchId;
    writer.pending = writer.pending.then(async () => {
      const res = await repo.saveBranch({ ...edit, expectedBranchRevision: writer.revision });
      if (res.ok) writer.revision = res.record.branchRevision;
      if (!useCosmosStore.getState().isCurrentSession(token)) return;
      const list = await repo.listBranches(edit.profileId);
      if (!useCosmosStore.getState().isCurrentSession(token)) return;
      const store = useCosmosStore.getState();
      store.setSavedBranches(list, token);
      if (!isActive()) return;
      const notice = res.ok ? `« ${labelFr} » est enregistré sur cet appareil.` : res.messageFr;
      store.setBranchNotice(notice);
      store.announce(notice);
    }).catch(() => {
      if (isActive()) useCosmosStore.getState().setBranchNotice('Ton réglage n’a pas pu être enregistré sur cet appareil. Réessaie.');
    });
  }, [branchRepository]);

  const handleLoadSavedBranch = useCallback(
    (branch: SavedCosmosBranch) => {
      const world = worldRef.current;
      if (!world) return;
      const meta = world.getSnapshot().meta;
      const migrated = migrateSavedBranch(branch, [formatModelKey(meta.modelId, meta.modelVersion)]);
      if (!migrated.ok) {
        useCosmosStore.getState().setBranchNotice(migrated.messageFr);
        useCosmosStore.getState().announce(migrated.messageFr);
        return;
      }
      const b = migrated.branch;
      const targetScene = resolveSceneIdParam(b.sceneId) ?? datasetIdToSceneId(b.datasetId);

      void switchWorldToScene(targetScene, {
        targetSiteId: b.initialState.siteId,
        onReady: () => {
          const store = useCosmosStore.getState();
          const ds = datasetRef.current;
          if (!ds || ds.datasetId !== b.datasetId || !canRestoreInstantForDataset(b.datasetVersion, ds.version)) {
            store.setBranchNotice('Ce réglage date d’une ancienne version des données du ciel. Il ne peut plus s’ouvrir ici.');
            return;
          }
          if (!world.setInstantTdbSec(b.initialInstantTdbSec).ok) {
            store.setBranchNotice('La date de ce réglage n’est plus disponible ici.');
            return;
          }
          world.openExperimentBranch(b.branchId, { stepSec: b.stepSec ?? 60 });
          const commands = [...b.commands].sort((a, z) => a.tick - z.tick);
          if (!replayBranchCommands(world, commands, b.targetTick)) {
            world.resetToObserver();
            store.setBranchNotice('Ce réglage n’a pas pu être rouvert en entier. Il reste enregistré sur cet appareil.');
            return;
          }
          const site = sites.find((s) => s.id === b.siteId) ?? getObserverSiteById(b.siteId);
          if (site && site.id !== world.getSnapshot().meta.site.id) world.setObserverSite(site);
          branchWriterRef.current = { revision: b.branchRevision, pending: Promise.resolve() };
          branchInitialStateRef.current = b.initialState;
          branchCommandsRef.current = commands;
          branchSeqRef.current = commands.reduce((max, c) => Math.max(max, c.sequence), b.highestSequence ?? 0);
          setBranchCommandCount(commands.length);
          if (store.panelMode === 'free') replaceSceneParam(targetScene);
          const notice = `« ${b.labelFr ?? formatBranchNameFr(b.branchId)} » est de nouveau affiché.`;
          store.setBranchNotice(notice);
          store.announce(notice);
        },
      });
    },
    [switchWorldToScene, sites]
  );

  const handleToggleRendererMode = useCallback(
    (mode: '2d' | 'webgpu') => {
      useCosmosStore.getState().setRendererMode(mode);
      if (mode === '2d') {
        gpuRef.current?.pause('mode-2d');
      } else {
        gpuRef.current?.resume('mode-2d');
        const isHidden =
          (typeof document !== 'undefined' && document.visibilityState !== 'visible') ||
          contentSkippedRef.current;
        if (!isHidden) {
          gpuRef.current?.start();
        }
      }
      useCosmosStore
        .getState()
        .announce(mode === 'webgpu' ? 'Vue 3D activée.' : 'Vue 2D activée.');
      persistCurrentSession();
    },
    [persistCurrentSession]
  );

  const handleChangePipFovDeg = useCallback(
    (fovDeg: number) => {
      useCosmosStore.getState().setPipFovDeg(fovDeg);
      gpuRef.current?.setPipFovDeg?.(fovDeg);
      useCosmosStore
        .getState()
        .announce(
          fovDeg <= 2
            ? 'Vue rapprochée : tu vois 1,2 degré de ciel.'
            : 'Vue large : tu vois 3,5 degrés de ciel.'
        );
      persistCurrentSession();
    },
    [persistCurrentSession]
  );

  const handleRetryGpu = useCallback(() => {
    const store = useCosmosStore.getState();
    store.requestGpuRetry();
    store.announce('Nouvel essai de la vue 3D.');
  }, []);

  // -------------------------------------------------------------------------
  // 6. Raccourcis clavier strictement limités au focus de la zone de visualisation
  // -------------------------------------------------------------------------
  const handleViewportKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLDivElement>) => {
      if (instrumentsClosedRef.current || isNativeInteractiveTarget(event.target, event.currentTarget)) return;

      const orbitStepRad = calmMotion ? 0.26 : 0.18;
      const stepSec =
        useCosmosStore.getState().activeSceneId === 'lunation-2026-05' ? 6 * 3600 : 60;

      if ((event.shiftKey && event.key === 'ArrowLeft') || event.key === 'j' || event.key === 'J') {
        event.preventDefault();
        gpuRef.current?.orbitMainCamera?.(-orbitStepRad, 0);
        useCosmosStore.getState().announce('Caméra tournée vers la gauche.');
        return;
      }
      if ((event.shiftKey && event.key === 'ArrowRight') || event.key === 'l' || event.key === 'L') {
        event.preventDefault();
        gpuRef.current?.orbitMainCamera?.(orbitStepRad, 0);
        useCosmosStore.getState().announce('Caméra tournée vers la droite.');
        return;
      }
      if ((event.shiftKey && event.key === 'ArrowUp') || event.key === 'i' || event.key === 'I') {
        event.preventDefault();
        gpuRef.current?.orbitMainCamera?.(0, orbitStepRad);
        useCosmosStore.getState().announce('Caméra inclinée vers le haut.');
        return;
      }
      if ((event.shiftKey && event.key === 'ArrowDown') || event.key === 'k' || event.key === 'K') {
        event.preventDefault();
        gpuRef.current?.orbitMainCamera?.(0, -orbitStepRad);
        useCosmosStore.getState().announce('Caméra inclinée vers le bas.');
        return;
      }

      if (event.key === ' ' || event.code === 'Space') {
        event.preventDefault();
        handleTogglePlaying();
        return;
      }
      if (event.key === 'ArrowRight') {
        event.preventDefault();
        handleStepSeconds(stepSec);
        return;
      }
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        handleStepSeconds(-stepSec);
        return;
      }
      if (event.key === '+' || event.key === '=') {
        event.preventDefault();
        const idx = SCALE_ORDER.indexOf(useCosmosStore.getState().selectedScale);
        if (idx > 0) handleSelectScale(SCALE_ORDER[idx - 1]);
        if (!excursionActiveRef.current) gpuRef.current?.zoomMainCamera?.(-1);
        return;
      }
      if (event.key === '-' || event.key === '_') {
        event.preventDefault();
        const idx = SCALE_ORDER.indexOf(useCosmosStore.getState().selectedScale);
        if (idx >= 0 && idx < SCALE_ORDER.length - 1) handleSelectScale(SCALE_ORDER[idx + 1]);
        if (!excursionActiveRef.current) gpuRef.current?.zoomMainCamera?.(1);
        return;
      }
      if (event.key === 'h' || event.key === 'H') {
        event.preventDefault();
        useCosmosStore.getState().toggleHudVisible();
        const nowVisible = useCosmosStore.getState().hudVisible;
        useCosmosStore
          .getState()
          .announce(nowVisible ? 'Commandes affichées.' : 'Commandes masquées.');
      }
    },
    [calmMotion, handleTogglePlaying, handleStepSeconds, handleSelectScale]
  );

  const zoomLunarCamera = useCallback((logRatio: number) => {
    const distance = gpuRef.current?.zoomMainCamera?.(logRatio / 0.14);
    if (typeof distance === 'number' && selectScaleStratum(distance).id === 'galaxy') {
      openGalaxyAtlas('milky-way', distance);
    }
  }, [openGalaxyAtlas]);

  const isGuided = panelMode === 'guided';
  const sceneConfirmee = readyWorldSessionId && sessionTokenRef.current?.profileId === activeProfileId
    && snapshot?.meta.datasetId === getSceneConfig(activeSceneId).datasetId;
  const originSiteId = snapshot?.experimentBranch ? branchInitialStateRef.current?.siteId : undefined;
  const axisSite = snapshot?.meta.site.id.startsWith('axe-annulaire:') ? snapshot.meta.site
    : originSiteId?.startsWith('axe-annulaire:') ? getObserverSiteById(originSiteId) : undefined;
  const showWebgpuCanvas = renderer.mode === 'webgpu' && !hidePredictionSpoilers && !instrumentsClosed;
  const isSolarEclipseScene = activeSceneId === 'eclipse-solaire-2026-08-12';
  const isLunarEclipseScene = activeSceneId === 'eclipse-lunaire-2025-03-14';

  const hud = snapshot && hudVisible ? (
    <CosmosHud
      snapshot={snapshot}
      sites={axisSite ? [...sites, axisSite] : sites}
      activeSceneId={activeSceneId}
      eclipseContacts={activeEclipseContacts}
      showShadowCones={showShadowCones}
      selectedScale={selectedScale}
      isPlaying={isPlaying}
      pausedByBackground={pausedByBackground}
      timeSpeedSecPerRealSec={timeSpeedSecPerRealSec}
      renderer={renderer}
      windowBoundaryNotice={windowBoundaryNotice}
      expanded={hudExpanded}
      controlsLocked={lockQuestionInstant}
      freeExploration={panelMode === 'free'}
      hideSpoilers={hidePredictionSpoilers}
      persistenceStatus={persistenceStatus}
      onToggleExpanded={() => useCosmosStore.getState().toggleHudExpanded()}
      onOpenFreeExploration={() => handleSetPanelMode('free')}
      onSelectScene={handleSelectScene}
      onJumpToContact={handleJumpToContact}
      onToggleShadowCones={() => {
        useCosmosStore.getState().toggleShowShadowCones();
        const next = useCosmosStore.getState().showShadowCones;
        useCosmosStore
          .getState()
          .announce(next ? 'Cônes d’ombre affichés.' : 'Cônes d’ombre masqués.');
      }}
      onResetToObserver={handleResetToObserver}
      onSelectScale={handleSelectScale}
      onSelectSite={handleSelectSite}
      onTogglePlaying={handleTogglePlaying}
      onStepHours={handleStepHours}
      onStepSeconds={handleStepSeconds}
      onScrubTdbSec={(tdbSec) => applyInstantTdb(tdbSec)}
      onChangeSpeed={(spd) => useCosmosStore.getState().setTimeSpeedSecPerRealSec(spd)}
      onToggleRendererMode={handleToggleRendererMode}
      onRetryGpu={handleRetryGpu}
      onHideHud={() => {
        useCosmosStore.getState().setHudVisible(false);
        useCosmosStore.getState().announce('Commandes masquées.');
      }}
    />
  ) : null;

  return (
    <FocusShell
      exitHref={nav.exitHref}
      exitLabel={nav.exitLabel}
      title={<ObservatoryNavigation origin={nav.origin} guided={!excursionOpen && isGuided}
        here={excursionOpen ? 'voyage' : isGuided ? atelierSlugForLabId(scenario.id) : sceneConfirmee ? activeSceneId : 'lune'}
        onDestination={excursionOpen ? closeExcursion : undefined} />}
      showRemote={false}
      className="max-w-6xl pt-3"
    >
      {excursionOpen && <section className="min-w-0 space-y-3">
        <ObservatoryPortrait subject="andromeda" title="Voyage vers les galaxies" headingRef={excursionHeadingRef} compact>
          <button type="button" onClick={returnToObservation}>Revenir à mon observation</button>
        </ObservatoryPortrait>
        <GalaxyAtlas startAt={excursion.startAt} initialDistanceM={excursion.initialDistanceM} solarPositionsM={excursion.solarPositionsM}
          force2D={preferredRendererMode === '2d'} />
        <ExcursionLabs />
      </section>}
      {/* Région d'annonces polies pour lecteur d'écran */}
      <div
        role="status"
        aria-live="polite"
        aria-atomic="true"
        data-testid="cosmos-live-region"
        hidden={excursionOpen}
        className="sr-only"
      >
        {announcement}
      </div>

      <div hidden={excursionOpen} className={excursionOpen ? undefined : 'flex flex-col gap-3'}>
        {/* Barre de secours toujours joignable au toucher quand le HUD est masqué */}
        {!hudVisible ? (
          <div
            data-testid="hud-hidden-bar"
            className="flex flex-wrap items-center justify-between gap-2 rounded-card border border-line/70 bg-raised/95 px-3 py-2 shadow-soft"
          >
            <Link
              href={nav.exitHref}
              data-testid="hud-hidden-exit-link"
              className="tap inline-flex items-center gap-1.5 rounded-btn border border-line bg-surface px-3.5 py-2 text-[0.88rem] font-medium text-ink hover:border-accent"
            >
              <ChevronLeft className="size-4" aria-hidden="true" />
              Quitter vers {nav.exitLabel}
            </Link>
            <Button
              size="sm"
              variant="primary"
              icon={<Eye aria-hidden="true" />}
              onClick={() => {
                useCosmosStore.getState().setHudVisible(true);
                useCosmosStore.getState().announce('Commandes affichées.');
              }}
              data-testid="hud-show-button"
            >
              Afficher les commandes
            </Button>
          </div>
        ) : null}

        {/* État d'erreur de données */}
        {dataError ? (
          <Card
            tone="buoy"
            data-testid="cosmos-data-error"
            className="flex flex-wrap items-center justify-between gap-3"
          >
            <div>
              <h1 className="text-[1.1rem] font-semibold text-ink">
                Les données du ciel n’ont pas pu être chargées
              </h1>
              <p className="mt-1 text-[0.9rem] text-ink-soft">Vérifie la connexion, puis réessaie.</p>
              <details className="mt-1 text-[0.8rem] text-ink-faint">
                <summary className="cursor-pointer">Détail technique</summary>
                {dataError}
              </details>
            </div>
            <Button
              variant="secondary"
              icon={<RefreshCw aria-hidden="true" />}
              onClick={() => setReloadNonce((n) => n + 1)}
            >
              Réessayer
            </Button>
            {activeSceneId !== 'lunation-2026-05' ? (
              <Button variant="secondary" onClick={() => {
                entrySceneRef.current = 'lunation-2026-05';
                entryAtelierRef.current = undefined;
                entryModeRef.current = 'free';
                const url = new URL(window.location.href);
                url.searchParams.set('scene', 'lunation-2026-05');
                url.searchParams.set('mode', 'libre');
                url.searchParams.delete('atelier');
                window.history.replaceState(null, '', url);
                setReloadNonce((n) => n + 1);
              }}>
                Voir les phases de la Lune (mai–juin 2026)
              </Button>
            ) : null}
          </Card>
        ) : null}

        {persistenceStatus === 'error' ? (
          <p
            role="status"
            data-testid="cosmos-storage-error"
            className="rounded-btn bg-wax-soft px-3 py-2 text-ink"
          >
            Ta progression n’a pas pu être enregistrée sur cet appareil. Tu peux continuer, mais elle risque d’être perdue si tu fermes la page.
          </p>
        ) : null}

        {/* Chargement initial */}
        {!snapshot && !dataError ? (
          <Card tone="raised" data-testid="cosmos-loading" className="py-10 text-center">
            <p className="text-[1rem] font-medium text-ink">
              Préparation de l’Observatoire cosmique…
            </p>
            <p className="mt-1 text-[0.86rem] text-ink-soft">
              Je charge les positions du Soleil, de la Terre et de la Lune.
            </p>
          </Card>
        ) : null}

        {/* Start with the visible sky. The instrument controls and full map follow the question. */}
        {hudVisible && !isGuided && snapshot?.meta.mode === 'observer' && (
          isSolarEclipseScene ? (
            <SolarEclipseQuestion key={activeSceneId} snapshot={snapshot} contacts={solarContactTable}
              onSite={handleSelectSite} onDate={showFilmInstant} suspended={isPlaying || excursionOpen}/>
          ) : isLunarEclipseScene ? (
            <LunarEclipseQuestion key={activeSceneId} snapshot={snapshot} contacts={lunarContactTable}
              onSite={handleSelectSite} onDate={showFilmInstant} suspended={isPlaying || excursionOpen}/>
          ) : null
        )}
        {/* La question porte déjà l’avertissement. Sans elle (réglage, commandes masquées), il reste visible ici. */}
        {isSolarEclipseScene && !isGuided && snapshot && !(hudVisible && snapshot.meta.mode === 'observer') ? (
          <SolarSafety scene="eclipse" />
        ) : null}
        {!isGuided && hud}

        {snapshot && !isGuided && (
          <div className="flex flex-wrap items-center gap-2">
            <Button ref={annularButtonRef} size="sm" variant="soft"
              icon={<Compass aria-hidden="true" />}
              onClick={previousObservation ? returnFromAnnularAxis : visitAnnularAxis}>
              {previousObservation ? 'Revenir à mon observation' : 'Voir une éclipse en anneau (annulaire)'}
            </Button>
            {!previousObservation && (
              <span className="text-sm text-ink-soft">Simulation · Lune à {formatDistanceKmFr(ANNULAR_AXIS_DISTANCE_M)}</span>
            )}
            {annularError && <span role="status" className="text-sm text-ink-soft">{annularError}</span>}
          </div>
        )}

        {/*
         * Grille CSS adaptative à un seul arbre `<canvas>` :
         * - Sur mobile (`< lg`, 390 × 844) en mode guidé :
         *   1) Consigne (Question) -> 2) Schéma -> 3) Choix de réponse !
         * - Sur desktop (`>= lg`, 1 512 × 764) en mode guidé :
         *   Colonne gauche (`1..6`) = Consigne + Choix ; Colonne droite (`7..12`, row-span-2) = Schéma + PiP !
         * - En mode Exploration libre :
         *   Zone visuelle à gauche (`1..7`), PiP + Bac à sable + bandeau retour à droite (`8..12`).
         */}
        <div
          data-testid={isGuided ? 'guided-above-fold-layout' : 'free-exploration-layout'}
          data-guided-stage={isGuided ? (hidePredictionSpoilers ? 'predict' : 'study') : undefined}
          className={cn(
            'grid grid-cols-1 items-start gap-3 lg:grid-cols-12',
            isGuided && 'lg:grid-rows-[auto_1fr]',
            !snapshot && 'sr-only'
          )}
        >
          {/* Bloc 1 (ordre DOM #1) : Consigne / Question (en mode guidé) */}
          {snapshot && isGuided ? (
            <div className="lg:col-span-6 lg:col-start-1 lg:row-start-1">
              <GuidedLabPromptCard
                snapshot={snapshot}
                scenario={scenario}
                availableScenarios={availableScenarios}
                panelMode={panelMode}
                activeStepIndex={activeStepIndex}
                completedSteps={completedSteps}
                comparisonSameInstant={comparisonSameInstant}
                onSetPanelMode={handleSetPanelMode}
                onSelectLab={handleSelectLab}
                onGoToStep={handleGoToStep}
              />
            </div>
          ) : null}

          {/* Bloc 2 (ordre DOM #2) : Zone de visualisation (Schéma 2D + Canevas WebGPU unique + PiP) */}
          <div
            className={cn(
              'flex flex-col gap-3',
              isGuided
                ? 'guided-instruments lg:col-span-6 lg:col-start-7 lg:row-span-2 lg:row-start-1'
                : 'lg:col-span-7 lg:col-start-1 lg:row-start-1'
            )}
          >
            {isGuided && !instrumentsClosed && hud}
            <div
              ref={viewportRef}
              id={isGuided ? 'schema-atelier-lunaire' : 'carte-du-ciel'}
              tabIndex={0}
              role="region"
              aria-label={instrumentsClosed ? 'Schéma de comparaison' : 'Dessin du ciel. Au clavier, les flèches gauche et droite changent la date. Maj et une flèche, ou I, J, K, L, tournent la vue. Plus et moins changent l’échelle. Espace lance ou arrête le temps.'}
              data-testid="cosmos-viewport"
              data-renderer-mode={renderer.mode}
              data-preferred-renderer-mode={preferredRendererMode}
              onKeyDown={handleViewportKeyDown}
              style={{
                contentVisibility: isGuided ? 'visible' : 'auto',
                containIntrinsicSize: isGuided ? 'auto 280px' : 'auto 420px',
              }}
              className="cosmos-anchor relative flex flex-col gap-2 rounded-card focus:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2"
            >
              {/* Canevas WebGPU unique et stable */}
              <div
                className={cn(
                  'overflow-hidden rounded-card border border-line/70 bg-[#060b16]',
                  showWebgpuCanvas ? 'block' : 'hidden'
                )}
              >
                <SkyMapGestures available={showWebgpuCanvas && !excursionOpen}
                  onRotate={(dx, dy) => gpuRef.current?.orbitMainCamera?.(dx * 0.006, dy * 0.006)} onZoom={zoomLunarCamera}
                  onRecenter={() => { handleSelectScale('earth-moon'); gpuRef.current?.resetMapCamera?.(); }}>
                  <div className="relative overflow-hidden">
                  <canvas
                    ref={mainCanvasRef}
                    tabIndex={-1}
                    width={960}
                    height={540}
                    data-testid="cosmos-webgpu-main-canvas"
                    className={cn(
                      'block w-full',
                      isGuided ? 'h-[220px] sm:h-[250px]' : 'h-[320px] sm:h-[400px]'
                    )}
                  />
                  {(['earth','moon','sun'] as const).map(id => <span key={id} hidden data-body={id} className="sky-map-label"
                    ref={el => { bodyLabels.current[id] = el; }}>{ { earth:'Terre', moon:'Lune', sun:'Soleil' }[id] }</span>)}
                  </div>
                </SkyMapGestures>
                {snapshot?.meta.mode === 'observer' && activeSceneId === 'lunation-2026-05' && selectedScale === 'earth-moon' &&
                  <label className="flex min-h-11 items-center gap-2 px-3 text-sm text-slate-200">
                    <input type="checkbox" checked={largeMapBodies} onChange={event => {
                      const value = event.currentTarget.checked;
                      setLargeMapBodies(value); largeMapBodiesRef.current = value;
                      gpuRef.current?.setMapBodiesEnlarged?.(value);
                    }}/>Agrandir 6 fois la Terre et la Lune sur la carte
                  </label>}
              </div>

              {!showWebgpuCanvas && !isGuided && selectedScale === 'earth-moon' && activeSceneId === 'lunation-2026-05'
                && snapshot?.meta.mode === 'observer' && orbitPointsRef.current && <OrbitalMap snapshot={snapshot} orbit={orbitPointsRef.current} />}
              {!isGuided && selectedScale === 'solar-system' && <Link className="cosmos-question" href={solarHref(nav.origin, 'systeme-solaire')+'#carte-planetes'}><Orbit />Repérer les huit planètes sur la carte</Link>}
              {/* Schéma 2D autonome disponible immédiatement avant GPU et sans spoiler avant prédiction */}
              {snapshot ? (
                comparisonVignettes && instrumentsClosed ? (
                  <GuidedMoonOrbit {...comparisonVignettes} same={comparisonSameInstant} />
                ) : isSolarEclipseScene || isLunarEclipseScene ? (
                  <ShadowConeDiagram2D
                    snapshot={snapshot}
                    sceneKind={isSolarEclipseScene ? 'solar' : 'lunar'}
                    hideSpoilers={hidePredictionSpoilers}
                    compact={isGuided}
                  />
                ) : (
                  <LunarOrbitalDiagram2D
                    snapshot={snapshot}
                    selectedScale={selectedScale}
                    hidePhaseSpoilers={hidePredictionSpoilers}
                    compact={isGuided}
                  />
                )
              ) : null}

              {/* Légende repliable des commandes clavier (incluant rotation caméra) */}
              {snapshot && !instrumentsClosed ? (
                <details className="px-1 text-[0.75rem] text-ink-faint">
                  <summary className="tap inline-flex min-h-11 cursor-pointer items-center gap-1 font-medium underline decoration-dotted underline-offset-4 hover:text-ink-soft">
                    Raccourcis clavier
                  </summary>
                  <p data-testid="viewport-keyboard-help" className="pb-1">
                    Clique d’abord sur le dessin. Ensuite, les flèches gauche et droite changent la date.
                    Maj + flèches (ou I, J, K, L) tournent la vue. Les touches + et − changent l’échelle.
                    Espace lance ou arrête le temps. H cache ou montre les commandes.
                  </p>
                </details>
              ) : null}
            </div>

            {snapshot && comparingSky && <button type="button" className="guided-map-toggle"
              aria-expanded={!instrumentsClosed}
              onClick={() => {
                if (!instrumentsClosed) useCosmosStore.getState().setIsPlaying(false);
                setExpandedStudy(instrumentsClosed ? currentStep.id : null);
              }}>
              <Orbit size={18} aria-hidden />
              {instrumentsClosed ? 'Explorer la carte et les mesures' : 'Revenir à la comparaison'}
            </button>}
            {snapshot && isGuided && !instrumentsClosed ? (
              hidePredictionSpoilers ? (
                <div
                  data-testid="prediction-earth-hidden-card"
                  className="flex flex-wrap items-center justify-between gap-2 rounded-btn border border-line/60 bg-surface/80 px-3 py-1.5 text-[0.8rem] text-ink-soft"
                >
                  <span className="inline-flex min-w-0 flex-1 items-center gap-1.5">
                    <EyeOff className="size-3.5 shrink-0 text-accent" aria-hidden="true" />
                    <span>
                      Le ciel apparaîtra après ton choix.
                    </span>
                  </span>
                  <a href="#activite-atelier-lunaire" className="tap inline-flex min-h-11 items-center font-semibold text-accent underline underline-offset-4">
                    Répondre à la question
                  </a>
                </div>
              ) : (
                <EarthViewPip
                  snapshot={snapshot}
                  sceneId={activeSceneId}
                  totalityDurationSec={solarContactTable?.totalityDurationSec}
                  rendererMode={renderer.mode}
                  pipCanvasRef={pipCanvasRef}
                  pipFovDeg={pipFovDeg}
                  onChangePipFovDeg={handleChangePipFovDeg}
                  visible={pipVisible}
                  onToggleVisible={() => {
                    const next = !useCosmosStore.getState().pipVisible;
                    useCosmosStore.getState().setPipVisible(next);
                    useCosmosStore
                      .getState()
                      .announce(next ? 'Vue du ciel affichée.' : 'Vue du ciel masquée.');
                  }}
                />
              )
            ) : null}
          </div>

          {/* Bloc 3 (ordre DOM #3) : Choix de réponse / Manipulation / Comparaison (en mode guidé) */}
          {snapshot && isGuided ? (
            <div className="guided-response lg:col-span-6 lg:col-start-1 lg:row-start-2">
              <GuidedLabInteractiveCard
                scenario={scenario}
                snapshot={snapshot}
                activeSceneId={activeSceneId}
                principalPhases={principalPhases}
                comparisonVignettes={comparisonVignettes}
                eclipseComparisonVignettes={eclipseComparisonVignettes}
                eclipseContacts={activeEclipseContacts}
                comparisonSameInstant={comparisonSameInstant}
                sameInstantChoiceId={sameInstantChoiceId}
                variantTested={variantTested}
                returnedToObserver={returnedToObserver}
                canUndoManipulation={branchCommandCount > 0}
                savedBranches={savedBranches}
                branchNotice={branchNotice}
                panelMode={panelMode}
                activeStepIndex={activeStepIndex}
                selectedChoiceByStep={selectedChoiceByStep}
                completedSteps={completedSteps}
                sliderTouched={sliderTouched}
                persistenceStatus={persistenceStatus}
                comparisonExplanation={comparisonExplanation}
                onSetPanelMode={handleSetPanelMode}
                onGoToStep={handleGoToStep}
                onSelectChoice={handleSelectChoice}
                onSelectSameInstantChoice={handleSelectSameInstantChoice}
                onSliderDateUtc={handleGuidedDate}
                onJumpUtc={handleGuidedDate}
                onJumpToContact={handleJumpToContact}
                onOpenExperimentBranch={handleOpenExperimentBranch}
                onSetInclinationDeg={handleSetInclinationDeg}
                onSetEarthMoonDistanceM={handleSetEarthMoonDistanceM}
                onStepExperimentForward={handleStepExperimentForward}
                onRewindExperiment={handleRewindExperiment}
                onResetToObserver={handleResetToObserver}
                onSaveBranch={handleSaveBranch}
                onLoadSavedBranch={handleLoadSavedBranch}
                onChangeComparisonExplanation={(text) => {
                  useCosmosStore.getState().setComparisonExplanation(text);
                  persistCurrentSession();
                }}
                onToggleComparisonSameInstant={(same) => {
                  setExpandedStudy(null);
                  useCosmosStore.getState().setIsPlaying(false);
                  useCosmosStore.getState().setComparisonSameInstant(same);
                  useCosmosStore
                    .getState()
                    .announce(
                      same
                        ? 'Question affichée : Paris et León au même instant.'
                        : 'Retour à la comparaison entre Paris le 23 mai et León le 8 juin.'
                    );
                  persistCurrentSession();
                }}
                onResetLab={() => {
                  useCosmosStore.getState().resetLabProgress();
                  handleGoToStep(0, { forceReset: true });
                }}
              />
            </div>
          ) : null}

          {/* Mode Exploration libre : PiP + Bac à sable Expérimenter + bandeau retour atelier */}
          {snapshot && !isGuided ? (
            <div className="flex flex-col gap-3 lg:col-span-5 lg:col-start-8 lg:row-start-1">
              <div id="ciel-observe" ref={freeEarthViewRef} tabIndex={-1} className="scroll-mt-[var(--focus-header-h)]">
                {snapshot.meta.mode === 'experiment' && snapshot.meta.site.id.startsWith('axe-annulaire:') && (
                  <p className="mb-2 text-sm text-ink-soft">
                    Éclipse simulée · {formatAngleDegFr(snapshot.meta.site.latitudeDeg, 2)} de latitude,{' '}
                    {formatAngleDegFr(snapshot.meta.site.longitudeDeg, 2)} de longitude.
                    {snapshot.solarEclipse?.kind === 'annular' && ' La Lune laisse voir le bord du Soleil tout autour d’elle.'}
                  </p>
                )}
                <EarthViewPip
                  snapshot={snapshot}
                  sceneId={activeSceneId}
                  totalityDurationSec={solarContactTable?.totalityDurationSec}
                  rendererMode={renderer.mode}
                  pipCanvasRef={pipCanvasRef}
                  pipFovDeg={pipFovDeg}
                  onChangePipFovDeg={handleChangePipFovDeg}
                  visible={pipVisible}
                  onToggleVisible={() => {
                    const next = !useCosmosStore.getState().pipVisible;
                    useCosmosStore.getState().setPipVisible(next);
                    useCosmosStore
                      .getState()
                      .announce(next ? 'Vue du ciel affichée.' : 'Vue du ciel masquée.');
                  }}
                />
              </div>
              <PhysicsSandboxPanel
                snapshot={snapshot}
                sceneId={activeSceneId}
                savedBranches={savedBranches}
                branchNotice={branchNotice}
                canUndoManipulation={branchCommandCount > 0}
                onOpenBranch={handleOpenExperimentBranch}
                onSetInclinationDeg={handleSetInclinationDeg}
                onSetEarthMoonDistanceM={handleSetEarthMoonDistanceM}
                onStepForward={handleStepExperimentForward}
                onRewindStep={handleRewindExperiment}
                onResetToObserver={handleResetToObserver}
                onSaveBranch={handleSaveBranch}
                onLoadSavedBranch={handleLoadSavedBranch}
              />
              <GuidedLabPromptCard
                snapshot={snapshot}
                scenario={scenario}
                availableScenarios={availableScenarios}
                panelMode={panelMode}
                activeStepIndex={activeStepIndex}
                completedSteps={completedSteps}
                comparisonSameInstant={comparisonSameInstant}
                onSetPanelMode={handleSetPanelMode}
                onSelectLab={handleSelectLab}
                onGoToStep={handleGoToStep}
              />
            </div>
          ) : null}
        </div>
        {hudVisible && !isGuided && (
          snapshot && activeSceneId === 'lunation-2026-05' && snapshot.meta.mode === 'observer' ? (
            <>
              <p className="text-sm text-ink-soft">
                <Link className="tap inline-flex min-h-11 items-center underline" href={`/observatoire?depuis=${nav.origin}&mode=libre`}>
                  Observer la Lune aujourd’hui
                </Link>
              </p>
              <LunationDiscovery archived key={activeProfileId} snapshot={snapshot} phases={principalPhases} morningDate={() => loadedDataset && lunationEvents
                ? craterMorning(loadedDataset, snapshot.meta.site, lunationEvents.newMoon.tdbSec, lunationEvents.fullMoon.tdbSec) : null} cycleEnd={lunationEvents?.nextNewMoon?.utcIso} onFilmDate={showFilmInstant} onDate={utc => {
                useCosmosStore.getState().setIsPlaying(false);
                applyInstantUtc(utc);
              }} />
              <SkyQuestions origin={nav.origin} current="lunation-2026-05" />
              <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-ink-soft">
                <a className="tap inline-flex min-h-11 items-center gap-1 underline" href="#carte-du-ciel"><Compass size={16}/>Manipuler la carte du ciel</a>
                <a className="tap inline-flex min-h-11 items-center underline" href="#ciel-observe" onClick={() => useCosmosStore.getState().setPipVisible(true)}>Observer le ciel depuis {snapshot.meta.site.nameFr}</a>
                <Link className="tap inline-flex min-h-11 items-center underline" href={solarHref(nav.origin, 'systeme-solaire')}>Explorer le Système solaire</Link>
                <button type="button" className="tap inline-flex min-h-11 items-center gap-1 underline" onClick={() => openGalaxyAtlas('moon')}>Voyager vers les galaxies<ArrowUpRight size={15} /></button>
              </div>
            </>
          ) : (isSolarEclipseScene || isLunarEclipseScene) && snapshot?.meta.mode === 'observer' ? (
            <SkyQuestions origin={nav.origin} current={activeSceneId} />
          ) : (
            <>
              <ObservatoryPortrait subject="moon" title="La Lune et les éclipses" compact>
                {snapshot && (
                  <a href="#ciel-observe" onClick={() => useCosmosStore.getState().setPipVisible(true)}>
                    Observer le ciel depuis {snapshot.meta.site.nameFr}
                  </a>
                )}
                <Link href={solarHref(nav.origin, 'systeme-solaire', false)}>Explorer le Système solaire</Link>
                <button type="button" disabled={!snapshot} onClick={() => openGalaxyAtlas('moon')}>Voyager vers les galaxies</button>
              </ObservatoryPortrait>
              {activeSceneId !== 'lunation-2026-05' && <SkyQuestions origin={nav.origin} current={activeSceneId} />}
            </>
          )
        )}
        {hudVisible && isGuided && (
          <ObservatoryPortrait subject="moon" title="Poursuivre l’exploration" heading="h2" compact>
            <Link href={solarHref(nav.origin, 'systeme-solaire', true)}>Ateliers du Système solaire</Link>
            <Link href={galaxyHref(nav.origin, 'galaxies', true)}>Ateliers des galaxies</Link>
          </ObservatoryPortrait>
        )}
      </div>
    </FocusShell>
  );
}
