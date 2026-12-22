/// <reference types="@webgpu/types" />

/**
 * Custom WebGPU Render Pipeline Orchestrator for Précepteur's Observatoire cosmique.
 *
 * - Single WebGPU engine consuming the exact confirmed `WorldSnapshot` revision
 *   published by `physics/world.ts`.
 * - Dual synchronized viewports: Main view + optional PiP "Depuis la Terre" view,
 *   each with completely independent `CameraExposureController` (manual + auto).
 * - Photorealistic WGSL shaders:
 *   - `sun.wgsl.ts` (animated 3D granulation, sunspots, limb darkening + Reverse-Z occluded solar corona)
 *   - `earth.wgsl.ts` (WGS84 oblate Earth with satellite surface maps + exact analytical solar eclipse umbra/penumbra)
 *   - `moon.wgsl.ts` (lunar regolith BRDF + Glenar Earthshine + analytical Earth shadow & coppery umbral glow)
 *   - `shadow_cone.wgsl.ts` (optional pedagogical 3D umbra/penumbra frustum overlay in orbital view)
 *   - `starfield.wgsl.ts`, `scale_proxy.wgsl.ts`, `postprocess.wgsl.ts` (Bloom + AgX + dithering)
 * - Witness vs Variant 3D lunar orbit trails when an `Expérimenter` branch is active.
 * - Zero per-frame GPU buffer/bindGroup allocations (256-byte dynamic uniform slots & pre-allocated cone buffers).
 * - Automatic background pause on `visibilitychange` and `contentvisibilityautostatechange`
 *   with wall-clock origin reset on resume (no giant delta-time catch-up).
 * - Clean `device.lost` notification + explicit `retry()` + deterministic `destroy()`.
 */

import { computeMoonIrradiances } from '../physics/lunarLight';
import { MOON_ALBEDO_MAP, MOON_TERRAIN_MAP, moonPreview } from './moonSurface';
import { CLOUD_TILE_SIZE, cloudDetailTile } from '../physics/earthClouds';
import { loadEarthOptics } from './earthOpticsLoader';
import { OPTICS_WIDTH, OPTICS_HEIGHT } from '../physics/earthOptics';
import { uploadTopography } from './earthTerrainTexture';
import { loadTopography } from './earthTopography';
import { EARTH_DIAGRAM_MAP, EARTH_MATERIAL_MAP, earthPreview } from './earthSurface';
import type {
  BodyId,
  CameraMode,
  CosmosWorldApi,
  ExposureSettings,
  HierarchicalPosition,
  Quat,
  RendererBackendStatus,
  ScaleStratum,
  ShadowConeGeometry3D,
  SkyTargetBody,
  Vec3,
  WorldSnapshot,
} from '../types';
import {
  AU_METERS,
  EARTH_MEAN_RADIUS_M,
  LUNAR_ECLIPSE_UMBRA_SCALE_FACTOR,
  SUN_NOMINAL_RADIUS_M,
  SPEED_OF_LIGHT_M_PER_S,
  SECONDS_PER_DAY,
  WGS84_FLATTENING,
} from '../physics/constants';
import { solarActiveRegions } from '../physics/solarPhotosphere';
import { dot3, normalize3, norm3, sub3, mat3ColumnsToUnitQuat, solarBodyAxes } from '../physics/ephemeris';
import {
  buildTopocentricCameraState,
  CameraExposureController,
  computeCommonFrameRteOffset,
  computeStarfieldHandoffWeights,
  conjugateQuat,
  createModelMatrix64,
  dotVec3,
  EARTH_WGS84_A,
  KPC_METERS,
  M31_DISTANCE_METERS,
  mat4ToFloat32,
  projectPointMat4,
  MOON_MEAN_RADIUS_METERS,
  multiplyMat4_64,
  normalizeVec3,
  OrbitalCamera,
  REVERSE_Z_DEPTH_CONFIG,
  rotateVec3ByQuat,
  type CameraFrameState,
} from './camera';
import {
  computeAnalyticalShadowConeMetrics,
  CONE_VERTEX_BUFFER_LAYOUT,
  CONE_VERTEX_FLOATS,
  createIcosphereMesh,
  createOrbitPolylineGeometry,
  createShadowConeMesh,
  LINE_VERTEX_BUFFER_LAYOUT,
  SPHERE_VERTEX_BUFFER_LAYOUT,
} from './geometry';
import {
  GpuContext,
  type GpuInitFailure,
  type GpuLostEvent,
  type GpuResourceCategory,
  type GpuVramBreakdown,
} from './gpu-context';
import {
  BLOOM_DOWNSAMPLE_WGSL,
  computeApparentGeocentricOffsetM,
  EARTH_UNIFORM_BYTES,
  EARTH_WGSL,
  LINE_OVERLAY_UNIFORM_BYTES,
  LINE_OVERLAY_WGSL,
  MOON_REFLECTANCE_MODE_LAMBERTIAN,
  MOON_REFLECTANCE_MODE_REGOLITH,
  MOON_UNIFORM_BYTES,
  MOON_WGSL,
  POSTPROCESS_COMPOSITE_WGSL,
  POSTPROCESS_UNIFORM_BYTES,
  PROXY_KIND_GALAXY,
  PROXY_KIND_SUN,
  SCALE_PROXY_SPHERE_WGSL,
  SCALE_PROXY_UNIFORM_BYTES,
  SHADOW_CONE_UNIFORM_BYTES,
  SHADOW_CONE_WGSL,
  STARFIELD_UNIFORM_BYTES,
  STARFIELD_WGSL,
  SUN_CORONA_UNIFORM_BYTES,
  SUN_CORONA_WGSL,
  SUN_PHOTOSPHERE_WGSL,
  SUN_UNIFORM_BYTES,
} from './shaders';
import { TextureManager } from './texture-manager';

const UNIFORM_SLOT_STRIDE = 256; // WebGPU standard minUniformBufferOffsetAlignment
const MAX_PROXY_SLOTS = 16; // 8 per view (main + PiP)
const MAX_LINE_SLOTS = 8; // 4 per view (active/variant orbit + witness orbit + extras)
const SHADOW_CONE_SEGMENTS = 48;
const SHADOW_CONE_MAX_VERTICES = (SHADOW_CONE_SEGMENTS + 1) * 2 * 2;
const SHADOW_CONE_MAX_INDICES = SHADOW_CONE_SEGMENTS * 6 * 2;
const IDENTITY_QUAT: Quat = [0, 0, 0, 1];
// Solar rotation north pole in ICRF (IAU 2015: RA 286.13°, Dec +63.87°)
const SOLAR_NORTH_ICRF = solarBodyAxes(0).zAxis;

const ORBIT_BUFFER_SCALE_M = 1_000_000; // 1 Mm = 1,000 km -> Float32 precision ~30 m at 384,400 km
const DEFAULT_PIP_FOV_DEG = 1.2; // Zoomed Earth-view PiP (~75 px Moon/Sun disc for crisp terminator/eclipse)

// Official W3C WebGPU bitmask fallbacks so mocked Node/Vitest runs never throw ReferenceError
const BUF_COPY_DST = typeof GPUBufferUsage !== 'undefined' ? GPUBufferUsage.COPY_DST : 0x0008;
const BUF_INDEX = typeof GPUBufferUsage !== 'undefined' ? GPUBufferUsage.INDEX : 0x0010;
const BUF_VERTEX = typeof GPUBufferUsage !== 'undefined' ? GPUBufferUsage.VERTEX : 0x0020;
const BUF_UNIFORM = typeof GPUBufferUsage !== 'undefined' ? GPUBufferUsage.UNIFORM : 0x0040;
const TEX_BINDING = typeof GPUTextureUsage !== 'undefined' ? GPUTextureUsage.TEXTURE_BINDING : 0x04;
const TEX_RENDER = typeof GPUTextureUsage !== 'undefined' ? GPUTextureUsage.RENDER_ATTACHMENT : 0x10;
const STAGE_VERTEX = typeof GPUShaderStage !== 'undefined' ? GPUShaderStage.VERTEX : 0x1;
const STAGE_FRAGMENT = typeof GPUShaderStage !== 'undefined' ? GPUShaderStage.FRAGMENT : 0x2;

export { computeMoonIrradiances } from '../physics/lunarLight';
export type MoonReflectanceMode = 'regolith' | 'lambertian';
export type ShadowConeDisplayMode = 'auto' | 'solar' | 'lunar';

export type MapBody = 'earth' | 'moon' | 'sun';
export type PlaceMapLabel = (body: MapBody, x: number, y: number, visible: boolean) => void;

export interface CosmosRendererOptions {
  onMapLabel?: PlaceMapLabel;
  mainCanvas: HTMLCanvasElement;
  pipCanvas?: HTMLCanvasElement | null;
  /** Optional host element with `content-visibility: auto` for pause/resume listening. */
  visibilityHost?: HTMLElement | null;
  initialSnapshot?: WorldSnapshot | null;
  world?: CosmosWorldApi | null;
  /** Optional Earth-relative 3D ICRF lunar orbit polyline points (in meters) from ephemeris. */
  lunarOrbitPointsM?: readonly Vec3[];
  /** Optional reference/witness 3D ICRF lunar orbit polyline points (in meters) for experiment comparison. */
  witnessOrbitPointsM?: readonly Vec3[];
  /** Optional initial vertical FOV (degrees) for the topocentric Earth-view PiP (default 1.2°). */
  pipFovDeg?: number;
  /** Optional initial target body tracked by Earth-surface sky views (`'moon'` or `'sun'`). */
  pipTargetBody?: SkyTargetBody;
  /** Toggle translucent 3D umbra/penumbra shadow cones in orbital view (default `false`). */
  showShadowCones?: boolean;
  /** Choose whether 3D shadow cones follow `'auto'`, `'solar'` (Moon->Earth), or `'lunar'` (Earth->Moon). */
  shadowConeMode?: ShadowConeDisplayMode;
  /** Optional pause reasons active immediately upon construction (e.g. `['mode-2d']`). */
  initialPausedReasons?: readonly string[];
  reducedMotion?: boolean;
  mainExposure?: ExposureSettings;
  pipExposure?: ExposureSettings;
  reflectanceMode?: MoonReflectanceMode;
  onStatusChange?: (status: RendererBackendStatus) => void;
  onFrameRendered?: (metrics: FrameRenderMetrics) => void;
  /** Optional GPU override for testing. */
  gpu?: GPU;
}

export interface FrameRenderMetrics {
  revision: number;
  stratum: ScaleStratum;
  frameDurationMs: number;
  mainExposureEv: number;
  pipExposureEv: number;
  pipRendered: boolean;
  vram: GpuVramBreakdown;
}

interface ViewportRenderTargets {
  width: number;
  height: number;
  bloomWidth: number;
  bloomHeight: number;
  hdrTexId: string;
  bloomTexId: string;
  depthTexId: string;
  hdrTexture: GPUTexture;
  hdrView: GPUTextureView;
  bloomTexture: GPUTexture;
  bloomView: GPUTextureView;
  depthTexture: GPUTexture;
  depthView: GPUTextureView;
  bloomBindGroup: GPUBindGroup;
  postBindGroup: GPUBindGroup;
}

interface GpuPipelineBundle {
  starfieldPipeline: GPURenderPipeline;
  moonPipeline: GPURenderPipeline;
  sunPipeline: GPURenderPipeline;
  sunCoronaPipeline: GPURenderPipeline;
  earthPipeline: GPURenderPipeline;
  atmospherePipeline: GPURenderPipeline;
  proxyPipeline: GPURenderPipeline;
  linePipeline: GPURenderPipeline;
  shadowConePipeline: GPURenderPipeline;
  bloomPipeline: GPURenderPipeline;
  postPipeline: GPURenderPipeline;

  linearSampler: GPUSampler;
  texSampler: GPUSampler;

  sphereVertexBuffer: GPUBuffer;
  sphereIndexBuffer: GPUBuffer;
  sphereIndexCount: number;
  lineVertexBuffer: GPUBuffer | null;
  lineVertexCount: number;
  witnessLineVertexBuffer: GPUBuffer | null;
  witnessLineVertexCount: number;
  shadowConeVertexBuffer: GPUBuffer;
  shadowConeIndexBuffer: GPUBuffer;

  starfieldUniformBuffer: GPUBuffer;
  moonUniformBuffer: GPUBuffer;
  sunUniformBuffer: GPUBuffer;
  sunCoronaUniformBuffer: GPUBuffer;
  earthUniformBuffer: GPUBuffer;
  proxyUniformBuffer: GPUBuffer;
  lineUniformBuffer: GPUBuffer;
  shadowConeUniformBuffer: GPUBuffer;
  postUniformBuffer: GPUBuffer;

  starfieldBindGroup: GPUBindGroup;
  moonBindGroup: GPUBindGroup;
  bindMoonSurface: (color: GPUTextureView, relief: GPUTextureView) => GPUBindGroup;
  surfaceRequested: boolean;
  earthMapsRequested: boolean;
  bindEarthSurface: (day: GPUTextureView, fields: GPUTextureView, terrain?:GPUTextureView) => GPUBindGroup;
  earthDay: GPUTextureView;
  earthMaterial: GPUTextureView;
  sunBindGroup: GPUBindGroup;
  sunCoronaBindGroup: GPUBindGroup;
  earthBindGroup: GPUBindGroup;
  proxyBindGroup: GPUBindGroup;
  lineBindGroup: GPUBindGroup;
  shadowConeBindGroup: GPUBindGroup;

  bloomBindGroupLayout: GPUBindGroupLayout;
  postBindGroupLayout: GPUBindGroupLayout;
}

/**
 * Manages the WebGPU rendering lifecycle for both main view and synchronized PiP view.
 */
export class CosmosWebGpuPipeline {
  readonly mainCamera: OrbitalCamera;
  readonly mainExposure: CameraExposureController;
  readonly pipExposure: CameraExposureController;

  private mainCanvas: HTMLCanvasElement;
  private pipCanvas: HTMLCanvasElement | null;
  private visibilityHost: HTMLElement | null;
  private readonly gpuOverride?: GPU;

  private gpuContext: GpuContext | null = null;
  private mainCanvasContext: GPUCanvasContext | null = null;
  private pipCanvasContext: GPUCanvasContext | null = null;
  private textureManager: TextureManager | null = null;
  private bundle: GpuPipelineBundle | null = null;

  private mainTargets: ViewportRenderTargets | null = null;
  private pipTargets: ViewportRenderTargets | null = null;

  private snapshot: WorldSnapshot | null = null;
  private attachedWorld: CosmosWorldApi | null = null;
  private unsubscribeWorld: (() => void) | null = null;
  private reflectanceMode: MoonReflectanceMode;
  private reducedMotion: boolean;
  private pipOrientationConvention: 'local-vertical' | 'celestial-north-to-east' = 'local-vertical';
  private pipFovDeg: number;
  private skyTargetBody: SkyTargetBody;
  private showShadowCones: boolean;
  private shadowConeMode: ShadowConeDisplayMode;
  private lunarOrbitPointsM: readonly Vec3[] = [];
  private observerOrbitPointsM: readonly Vec3[] = [];
  private witnessOrbitPointsM: readonly Vec3[] = [];
  private lastSyncedDatasetKey = '';
  private lastSyncedVariantOrbitRef: readonly Vec3[] | null = null;
  private lastSyncedWitnessOrbitRef: readonly Vec3[] | null = null;
  private lastUploadedConeKey = '';
  private lastUploadedConeIndexCount = 0;

  private status: RendererBackendStatus = {
    mode: '2d',
    gpuReady: false,
    gpuError: null,
    deviceLost: false,
  };

  private readonly onStatusChange?: (status: RendererBackendStatus) => void;
  private enlargeMapBodies = false;
  private readonly onMapLabel?: PlaceMapLabel;
  private readonly onFrameRendered?: (metrics: FrameRenderMetrics) => void;

  private rafId: number | null = null;
  private running = false;
  private pausedReasons = new Set<string>();
  private lastFrameTimeMs: number | null = null;
  private frameIndex = 0;
  private submitCount = 0;
  private initGeneration = 0;
  private destroyed = false;

  // Reusable scratch buffers to keep per-frame allocations near zero
  private readonly starScratch = new Float32Array(STARFIELD_UNIFORM_BYTES / 4);
  private readonly moonScratch = new Float32Array(MOON_UNIFORM_BYTES / 4);
  private readonly sunScratch = new Float32Array(SUN_UNIFORM_BYTES / 4);
  private readonly sunCoronaScratch = new Float32Array(SUN_CORONA_UNIFORM_BYTES / 4);
  private readonly earthScratch = new Float32Array(EARTH_UNIFORM_BYTES / 4);
  private readonly proxyScratch = new Float32Array(SCALE_PROXY_UNIFORM_BYTES / 4);
  private readonly lineScratch = new Float32Array(LINE_OVERLAY_UNIFORM_BYTES / 4);
  private readonly shadowConeScratch = new Float32Array(SHADOW_CONE_UNIFORM_BYTES / 4);
  private readonly postScratch = new Float32Array(POSTPROCESS_UNIFORM_BYTES / 4);

  private readonly retrySurfaceMaps = () => {
    if (!this.bundle) return;
    this.bundle.earthMapsRequested = false;
    this.bundle.surfaceRequested = false;
    if (!this.running && !this.isPaused()) this.renderFrame(0);
  };
  private readonly handleVisibilityChange: () => void;
  private readonly handleContentVisibilityChange: (ev: Event) => void;

  constructor(options: CosmosRendererOptions) {
    this.mainCanvas = options.mainCanvas;
    this.pipCanvas = options.pipCanvas ?? null;
    this.visibilityHost = options.visibilityHost ?? null;
    this.gpuOverride = options.gpu;
    this.reducedMotion = options.reducedMotion ?? false;
    this.reflectanceMode = options.reflectanceMode ?? 'regolith';
    this.pipFovDeg = clampPipFovDeg(options.pipFovDeg ?? DEFAULT_PIP_FOV_DEG);
    this.skyTargetBody = options.pipTargetBody ?? 'moon';
    this.showShadowCones = options.showShadowCones ?? false;
    this.shadowConeMode = options.shadowConeMode ?? 'auto';
    if (options.lunarOrbitPointsM && options.lunarOrbitPointsM.length >= 2) {
      this.lunarOrbitPointsM = options.lunarOrbitPointsM;
      this.observerOrbitPointsM = options.lunarOrbitPointsM;
    }
    if (options.witnessOrbitPointsM && options.witnessOrbitPointsM.length >= 2) {
      this.witnessOrbitPointsM = options.witnessOrbitPointsM;
    }
    if (options.initialPausedReasons) {
      for (const reason of options.initialPausedReasons) {
        this.pausedReasons.add(reason);
      }
    }
    this.onStatusChange = options.onStatusChange;
    this.onMapLabel = options.onMapLabel;
    this.onFrameRendered = options.onFrameRendered;

    this.mainCamera = new OrbitalCamera({
      anchorFrame: 'body',
      anchorId: 'moon',
      distanceM: MOON_MEAN_RADIUS_METERS * 4.2,
      minDistanceM: MOON_MEAN_RADIUS_METERS + 10_000,
    });

    // Strictly separate exposure controllers for main and PiP cameras
    this.mainExposure = new CameraExposureController(
      options.mainExposure ?? { mode: 'auto', manualEv: 0 },
    );
    this.pipExposure = new CameraExposureController(
      options.pipExposure ?? { mode: 'auto', manualEv: 0 },
    );

    if (options.initialSnapshot) {
      this.snapshot = options.initialSnapshot;
    }
    if (options.world) {
      this.attachWorld(options.world);
    }

    this.handleVisibilityChange = () => {
      if (isDocumentHidden()) {
        this.pause('document-hidden');
      } else {
        this.resume('document-hidden');
      }
    };

    this.handleContentVisibilityChange = (ev: Event) => {
      const skipped = (ev as Event & { skipped?: boolean }).skipped;
      if (skipped) {
        this.pause('content-visibility-skipped');
      } else {
        this.resume('content-visibility-skipped');
      }
    };

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.handleVisibilityChange);
      document.defaultView?.addEventListener('online', this.retrySurfaceMaps);
      if (isDocumentHidden()) {
        this.pausedReasons.add('document-hidden');
      }
    }
    if (this.visibilityHost && typeof this.visibilityHost.addEventListener === 'function') {
      this.visibilityHost.addEventListener(
        'contentvisibilityautostatechange',
        this.handleContentVisibilityChange,
      );
    }
  }

  /**
   * Initializes native WebGPU device, shaders, procedural Moon fallback textures,
   * and offscreen HDR/Reverse-Z targets. Never throws on missing adapter; reports
   * structured status so the UI seamlessly keeps the 2D view and offers Retry.
   */
  async init(): Promise<RendererBackendStatus> {
    if (this.destroyed) {
      return this.getBackendStatus();
    }

    const gen = ++this.initGeneration;
    this.teardownGpuResourcesOnly();

    const initResult = await GpuContext.create({
      powerPreference: 'high-performance',
      label: 'precepteur-cosmos-renderer',
      gpu: this.gpuOverride,
      onLost: (ev: GpuLostEvent) => {
        if (this.destroyed || gen !== this.initGeneration || ev.intentional) return;
        this.pause('device-lost');
        this.stopLoop();
        this.updateStatus({
          mode: '2d',
          gpuReady: false,
          gpuError: ev.message,
          deviceLost: true,
        });
      },
      onUncapturedError: (error: GPUError) => {
        if (this.destroyed || gen !== this.initGeneration) return;
        this.pause('gpu-error');
        this.stopLoop();
        this.updateStatus({
          mode: '2d',
          gpuReady: false,
          gpuError: error.message || 'Erreur WebGPU non capturée.',
          deviceLost: false,
        });
      },
    });

    // Guard against destroy() or a newer overlapping init()/retry() while awaiting adapter/device
    if (this.destroyed || gen !== this.initGeneration) {
      if (initResult.ok) {
        initResult.context.destroy();
      }
      return this.getBackendStatus();
    }

    if (!initResult.ok) {
      this.reportInitFailure(initResult.error);
      return this.getBackendStatus();
    }

    const atlas = await loadEarthOptics();
    if (this.destroyed || gen !== this.initGeneration) {
      initResult.context.destroy();
      return this.getBackendStatus();
    }
    this.gpuContext = initResult.context;

    try {
      this.mainCanvasContext = this.gpuContext.configureCanvas('main', this.mainCanvas);
      if (this.pipCanvas) {
        this.pipCanvasContext = this.gpuContext.configureCanvas('pip', this.pipCanvas);
      }

      this.textureManager = new TextureManager(this.gpuContext, {
        maxBudgetBytes: 64 * 1024 * 1024,
      });
      const lowMoon = moonPreview();
      const lowMap = (id: string, map: typeof lowMoon.terrain, colorSpace: 'srgb' | 'linear') =>
        this.textureManager!.uploadRawRgba8({ id, url: '', sceneId: 'lunation', colorSpace,
          semantic: colorSpace === 'srgb' ? 'albedo' : 'normal' }, map.width, map.height, map.data, true);
      const fallback = { albedo: lowMap('moon-albedo-fallback', lowMoon.color, 'srgb'),
        normalHeight: lowMap('moon-normal-fallback', lowMoon.terrain, 'linear') };

      const preview = earthPreview();
      const earthDay = this.textureManager.uploadRawRgba8(
        { id: 'earth-day-preview', url: '', sceneId: 'lunation', colorSpace: 'srgb', semantic: 'albedo' },
        preview.ground.width, preview.ground.height, new Uint8Array(preview.ground.data), true,
      );
      const earthMaterial = this.textureManager.uploadRawRgba8(
        { id: 'earth-fields-preview', url: '', sceneId: 'lunation', colorSpace: 'linear', semantic: 'material' },
        preview.material.width, preview.material.height, new Uint8Array(preview.material.data), true,
      );

      const atmosphere = this.textureManager.uploadRawRgba8(
        { id: 'earth-atmosphere-transfer', url: '', sceneId: 'lunation', colorSpace: 'linear', semantic: 'optics', generateMipmaps: false },
        OPTICS_WIDTH, OPTICS_HEIGHT, atlas, true,
      );
      const billows = this.textureManager.uploadRawRgba8({ id:'cloud-relief', url:'', sceneId:'lunation', colorSpace:'linear', semantic:'material', generateMipmaps:false }, CLOUD_TILE_SIZE,CLOUD_TILE_SIZE,cloudDetailTile(),true);
      this.bundle = this.buildPipelinesAndGeometry(
        this.gpuContext,
        fallback.albedo.view!,
        fallback.normalHeight.view!,
        earthDay.view!, earthMaterial.view!, atmosphere.view!, billows.view!,
      );

      this.ensureMainTargets();
      if (this.pipCanvas) {
        this.ensurePipTargets();
      }

      this.pausedReasons.delete('device-lost');
      this.pausedReasons.delete('gpu-error');
      this.updateStatus({
        mode: 'webgpu',
        gpuReady: true,
        gpuError: null,
        deviceLost: false,
      });
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Impossible d’initialiser le pipeline WebGPU.';
      this.pause('gpu-error');
      this.teardownGpuResourcesOnly();
      this.updateStatus({
        mode: '2d',
        gpuReady: false,
        gpuError: message,
        deviceLost: false,
      });
    }

    return this.getBackendStatus();
  }

  /**
   * Explicit retry hook after adapter failure or `device.lost`.
   * Preserves the confirmed `WorldSnapshot`, camera state, and exposure settings.
   */
  async retry(): Promise<RendererBackendStatus> {
    if (this.destroyed) return this.getBackendStatus();
    const status = await this.init();
    if (status.gpuReady) {
      this.start();
    }
    return status;
  }

  getBackendStatus(): RendererBackendStatus {
    return { ...this.status };
  }

  getVramBreakdown(): GpuVramBreakdown {
    return (
      this.gpuContext?.getVramBreakdown() ?? {
        textures: 0,
        buffers: 0,
        hdrTargets: 0,
        depth: 0,
        secondView: 0,
        total: 0,
      }
    );
  }

  getSnapshot(): WorldSnapshot | null {
    return this.snapshot;
  }

  /**
   * Publishes the confirmed engine snapshot to BOTH main view and PiP view atomically.
   */
  setSnapshot(snapshot: WorldSnapshot): void {
    this.snapshot = snapshot;
    this.syncBranchOrbitsFromSnapshot(snapshot);
    if (this.status.gpuReady && !this.running && !this.isPaused()) {
      this.renderFrame(0);
    }
  }

  attachWorld(world: CosmosWorldApi): void {
    this.unsubscribeWorld?.();
    this.attachedWorld = world;
    this.snapshot = world.getSnapshot();
    this.lastSyncedDatasetKey = `${this.snapshot.meta.datasetId ?? ''}:${this.snapshot.meta.datasetVersion}`;
    if (
      this.lunarOrbitPointsM.length < 2 &&
      typeof world.getLunarOrbitGeocentric === 'function'
    ) {
      const traj = world.getLunarOrbitGeocentric(192);
      if (traj && traj.pointsM.length >= 2) {
        this.setLunarOrbitPolyline(traj.pointsM);
      }
    }
    this.syncBranchOrbitsFromSnapshot(this.snapshot);
    this.unsubscribeWorld = world.subscribe((nextSnapshot) => {
      this.setSnapshot(nextSnapshot);
    });
  }

  setPipCanvas(canvas: HTMLCanvasElement | null): void {
    if (this.pipCanvas === canvas) return;
    if (this.gpuContext) {
      this.gpuContext.unconfigureCanvas('pip');
      this.destroyViewportTargets(this.pipTargets);
      this.pipTargets = null;
    }
    this.pipCanvas = canvas;
    this.pipCanvasContext = null;

    if (canvas && this.gpuContext && this.gpuContext.isUsable()) {
      try {
        this.pipCanvasContext = this.gpuContext.configureCanvas('pip', canvas);
        this.ensurePipTargets();
      } catch {
        this.pipCanvasContext = null;
      }
    }
  }

  setReducedMotion(reduced: boolean): void {
    this.reducedMotion = reduced;
  }

  setReflectanceMode(mode: MoonReflectanceMode): void {
    this.reflectanceMode = mode;
  }

  setCameraMode(mode: CameraMode): void {
    this.mainCamera.setMode(mode);
  }

  setScaleStratum(stratum: ScaleStratum): void {
    this.mainCamera.jumpToStratum(stratum, this.reducedMotion);
  }

  setMapBodiesEnlarged(enlarged: boolean): void {
    this.enlargeMapBodies = enlarged;
  }

  resetMapCamera(): void {
    this.mainCamera.resetOrientation();
    this.mainCamera.jumpToStratum('earth-moon', true);
  }

  setMainExposure(settings: ExposureSettings): void {
    this.mainExposure.setSettings(settings);
  }

  setPipExposure(settings: ExposureSettings): void {
    this.pipExposure.setSettings(settings);
  }

  setPipOrientationConvention(
    convention: 'local-vertical' | 'celestial-north-to-east',
  ): void {
    this.pipOrientationConvention = convention;
  }

  /**
   * Configures the vertical FOV (degrees) of the topocentric Earth-view PiP camera
   * (e.g. `1.2` for zoomed ~75 px Moon/Sun disc or `3.5` for wider sky/horizon context).
   */
  setPipFovDeg(fovDeg: number): void {
    this.pipFovDeg = clampPipFovDeg(fovDeg);
  }

  getPipFovDeg(): number {
    return this.pipFovDeg;
  }

  /**
   * Selects whether the Earth-surface sky camera (`EarthViewPip` & main `'earth-surface'` mode)
   * tracks `'sun'` (solar eclipses) or `'moon'` (lunar phases & lunar eclipses).
   */
  setPipTargetBody(target: SkyTargetBody): void {
    this.skyTargetBody = target === 'sun' ? 'sun' : 'moon';
  }

  getPipTargetBody(): SkyTargetBody {
    return this.skyTargetBody;
  }

  setSkyTargetBody(target: SkyTargetBody): void {
    this.setPipTargetBody(target);
  }

  getSkyTargetBody(): SkyTargetBody {
    return this.skyTargetBody;
  }

  /**
   * Toggles the pedagogical translucent 3D umbra/penumbra shadow cone overlay in orbital view.
   */
  setShowShadowCones(visible: boolean): void {
    this.showShadowCones = Boolean(visible);
  }

  getShowShadowCones(): boolean {
    return this.showShadowCones;
  }

  setShadowConeMode(mode: ShadowConeDisplayMode): void {
    this.shadowConeMode = mode;
    this.lastUploadedConeKey = '';
  }

  getShadowConeMode(): ShadowConeDisplayMode {
    return this.shadowConeMode;
  }

  /**
   * Uploads the real 3D Earth-relative ICRF lunar orbit polyline (in meters)
   * sampled from the embedded DE441 ephemeris or active experimental branch.
   * Drawn ONLY in the orbital view.
   */
  setLunarOrbitPolyline(pointsM: readonly Vec3[]): void {
    this.lunarOrbitPointsM = pointsM.length >= 2 ? pointsM : [];
    if (this.lastSyncedVariantOrbitRef !== pointsM) {
      this.observerOrbitPointsM = this.lunarOrbitPointsM;
    }
    if (this.gpuContext && this.gpuContext.isUsable() && this.bundle) {
      this.uploadOrbitLineBuffer(this.gpuContext, this.bundle);
    }
  }

  getLunarOrbitPolyline(): readonly Vec3[] {
    return this.lunarOrbitPointsM;
  }

  /**
   * Uploads the reference/witness 3D Earth-relative ICRF lunar orbit polyline (in meters)
   * so an `Expérimenter` variant orbit can be compared side-by-side in 3D against the witness orbit.
   * Pass an empty array `[]` to hide the witness trail.
   */
  setWitnessOrbitPolyline(pointsM: readonly Vec3[]): void {
    this.witnessOrbitPointsM = pointsM.length >= 2 ? pointsM : [];
    if (this.gpuContext && this.gpuContext.isUsable() && this.bundle) {
      this.uploadWitnessOrbitLineBuffer(this.gpuContext, this.bundle);
    }
  }

  getWitnessOrbitPolyline(): readonly Vec3[] {
    return this.witnessOrbitPointsM;
  }

  /** Returns the total number of `GPUQueue.submit` calls issued by `renderFrame`. */
  getSubmitCount(): number {
    return this.submitCount;
  }

  getPauseReasons(): readonly string[] {
    return Array.from(this.pausedReasons);
  }

  hasActiveRafLoop(): boolean {
    return this.rafId !== null;
  }

  orbitMainCamera(deltaYawRad: number, deltaPitchRad: number): void {
    this.mainCamera.orbitBy(deltaYawRad, deltaPitchRad, this.reducedMotion);
  }

  zoomMainCamera(wheelStep: number): number {
    this.mainCamera.zoomByLogStep(wheelStep, 0.14, this.reducedMotion);
    return this.mainCamera.getTargetDistanceM();
  }

  start(): void {
    if (this.destroyed || this.running || !this.status.gpuReady) return;
    if (isDocumentHidden()) {
      this.pausedReasons.add('document-hidden');
    }
    this.running = true;
    this.lastFrameTimeMs = null;
    if (!this.isPaused()) {
      this.scheduleNextRaf();
    }
  }

  stopLoop(): void {
    this.running = false;
    this.lastFrameTimeMs = null;
    if (this.rafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  pause(reason = 'manual'): void {
    this.pausedReasons.add(reason);
    // Reset wall-clock origin so resume NEVER suffers a giant catch-up delta
    this.lastFrameTimeMs = null;
    if (this.rafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  resume(reason = 'manual'): void {
    this.pausedReasons.delete(reason);
    if (isDocumentHidden()) {
      this.pausedReasons.add('document-hidden');
    }
    if (!this.isPaused()) {
      this.lastFrameTimeMs = null;
      if (this.running && this.status.gpuReady && !this.destroyed) {
        this.scheduleNextRaf();
      }
    }
  }

  isPaused(): boolean {
    return this.pausedReasons.size > 0;
  }

  /**
   * Renders one complete synchronized frame for the main canvas and (if attached)
   * the secondary Earth-surface PiP canvas from the exact same `WorldSnapshot`.
   * Strictly performs ZERO `GPUQueue.submit` calls while paused (2D mode, hidden tab,
   * content-visibility skipped, or device lost).
   */
  renderFrame(dtSeconds: number): FrameRenderMetrics | null {
    if (
      this.destroyed ||
      this.isPaused() ||
      isDocumentHidden() ||
      !this.gpuContext ||
      !this.gpuContext.isUsable() ||
      !this.bundle ||
      !this.mainCanvasContext ||
      !this.snapshot
    ) {
      return null;
    }

    const tStart = typeof performance !== 'undefined' ? performance.now() : 0;
    const clampedDt = Math.max(0, Math.min(0.1, Number.isFinite(dtSeconds) ? dtSeconds : 0));
    this.frameIndex += 1;
    // Cette édition utilise les aperçus embarqués de la Terre et de la Lune.
    this.mainCamera.update(clampedDt, this.reducedMotion);

    const mainTargets = this.ensureMainTargets();
    if (!mainTargets) return null;

    const mainAspect = mainTargets.width / Math.max(1, mainTargets.height);
    const mainCamState: CameraFrameState =
      this.mainCamera.getMode() === 'earth-surface'
        ? buildTopocentricCameraState(this.snapshot, mainAspect, {
            targetBodyId: this.skyTargetBody,
            fovYDeg: this.skyTargetBody === 'sun' ? 3.5 : 10.0,
            orientationConvention: this.pipOrientationConvention,
          })
        : this.mainCamera.buildFrameState(mainAspect);

    if (this.onMapLabel) {
      for (const body of ['earth', 'moon', 'sun'] as const) {
        if (mainCamState.mode !== 'orbital' || !this.snapshot.bodies[body]?.alive) {
          this.onMapLabel(body, 0, 0, false);
          continue;
        }
        const target = { frame: 'body', anchorId: body, localPosM: [0, 0, 0] } as const;
        const unit = mainCamState.stratum.unitMeters;
        const { deltaM } = computeCommonFrameRteOffset(mainCamState.eye, target, this.snapshot.frames, unit);
        const { clip, ndc } = projectPointMat4(mainCamState.viewProj64, deltaM[0]/unit, deltaM[1]/unit, deltaM[2]/unit);
        let y = (1 - ndc[1]) / 2;
        if (body === 'earth' && clip[3] > 0) {
          const radius = this.snapshot.bodies.earth.radiusM * EARTH_WGS84_A / EARTH_MEAN_RADIUS_M;
          const depth = clip[3] * unit;
          const mag = computeVisualBodyMagnification('orbital', this.mapMagnification(mainCamState, this.snapshot), norm3(deltaM), radius);
          const ratio = Math.min(.99, mag * radius / depth);
          const screenRadius = mainCamState.proj64[5] * ratio / (2 * Math.sqrt(1 - ratio * ratio));
          y += y + screenRadius < .90 ? screenRadius : -screenRadius - .09;
        }
        this.onMapLabel(body, (1 + ndc[0]) / 2, y, clip[3] > 0 && Math.abs(ndc[0]) < .97 && y > .02 && y < .95);
      }
    }

    // Independent auto-exposure estimate for Main camera
    const mainKeyLuma = this.estimateViewKeyLuminance(mainCamState, this.snapshot);
    const mainExposureMult = this.mainExposure.updateAuto(
      mainKeyLuma,
      clampedDt,
      this.reducedMotion,
    );

    const encoder = this.gpuContext.device.createCommandEncoder({
      label: `cosmos-frame-${this.frameIndex}`,
    });

    const mainSwapTexture = this.mainCanvasContext.getCurrentTexture();
    this.encodeViewport(
      encoder,
      mainCamState,
      this.snapshot,
      mainTargets,
      mainSwapTexture.createView(),
      mainExposureMult,
      0, // uniform slot base for main view
    );

    // Optional synchronized secondary PiP "Depuis la Terre" view
    let pipRendered = false;
    if (this.pipCanvas && this.pipCanvasContext) {
      const pipTargets = this.ensurePipTargets();
      if (pipTargets) {
        const pipAspect = pipTargets.width / Math.max(1, pipTargets.height);
        const pipCamState = buildTopocentricCameraState(this.snapshot, pipAspect, {
          targetBodyId: this.skyTargetBody,
          fovYDeg: this.pipFovDeg,
          orientationConvention: this.pipOrientationConvention,
        });
        // Independent auto-exposure estimate for PiP camera
        const pipKeyLuma = this.estimateViewKeyLuminance(pipCamState, this.snapshot);
        const pipExposureMult = this.pipExposure.updateAuto(
          pipKeyLuma,
          clampedDt,
          this.reducedMotion,
        );
        const pipSwapTexture = this.pipCanvasContext.getCurrentTexture();
        this.encodeViewport(
          encoder,
          pipCamState,
          this.snapshot,
          pipTargets,
          pipSwapTexture.createView(),
          pipExposureMult,
          1, // separate uniform slot base for PiP view
        );
        pipRendered = true;
      }
    }

    this.gpuContext.device.queue.submit([encoder.finish()]);
    this.submitCount += 1;

    const tEnd = typeof performance !== 'undefined' ? performance.now() : 0;
    const metrics: FrameRenderMetrics = {
      revision: this.snapshot.meta.revision,
      stratum: mainCamState.stratum.id,
      frameDurationMs: Math.max(0, tEnd - tStart),
      mainExposureEv: this.mainExposure.getCurrentEv(),
      pipExposureEv: this.pipExposure.getCurrentEv(),
      pipRendered,
      vram: this.getVramBreakdown(),
    };
    this.onFrameRendered?.(metrics);
    return metrics;
  }

  /**
   * Completely destroys the renderer, detaches all DOM/world listeners, cancels async loads,
   * and frees all WebGPU buffers, textures, HDR targets, depth targets, and device.
   */
  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.initGeneration += 1;
    this.stopLoop();

    this.unsubscribeWorld?.();
    this.unsubscribeWorld = null;
    this.attachedWorld = null;

    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.handleVisibilityChange);
      document.defaultView?.removeEventListener('online', this.retrySurfaceMaps);
    }
    if (this.visibilityHost && typeof this.visibilityHost.removeEventListener === 'function') {
      this.visibilityHost.removeEventListener(
        'contentvisibilityautostatechange',
        this.handleContentVisibilityChange,
      );
    }

    this.teardownGpuResourcesOnly();
  }

  private syncBranchOrbitsFromSnapshot(snapshot: WorldSnapshot | null): void {
    if (!snapshot) return;
    const datasetKey = `${snapshot.meta.datasetId ?? ''}:${snapshot.meta.datasetVersion}`;
    if (
      this.attachedWorld &&
      datasetKey !== this.lastSyncedDatasetKey &&
      typeof this.attachedWorld.getLunarOrbitGeocentric === 'function'
    ) {
      this.lastSyncedDatasetKey = datasetKey;
      const traj = this.attachedWorld.getLunarOrbitGeocentric(192);
      if (traj && traj.pointsM.length >= 2) {
        this.observerOrbitPointsM = traj.pointsM;
        if (!snapshot.experimentBranch) {
          this.setLunarOrbitPolyline(traj.pointsM);
        }
      }
    }

    const branch = snapshot.experimentBranch;
    if (branch) {
      if (branch.variantLunarOrbitM && branch.variantLunarOrbitM !== this.lastSyncedVariantOrbitRef) {
        this.lastSyncedVariantOrbitRef = branch.variantLunarOrbitM;
        this.setLunarOrbitPolyline(branch.variantLunarOrbitM);
      }
      if (branch.witnessLunarOrbitM && branch.witnessLunarOrbitM !== this.lastSyncedWitnessOrbitRef) {
        this.lastSyncedWitnessOrbitRef = branch.witnessLunarOrbitM;
        this.setWitnessOrbitPolyline(branch.witnessLunarOrbitM);
      }
    } else if (this.lastSyncedWitnessOrbitRef !== null || this.lastSyncedVariantOrbitRef !== null) {
      this.lastSyncedWitnessOrbitRef = null;
      this.lastSyncedVariantOrbitRef = null;
      this.setWitnessOrbitPolyline([]);
      if (this.observerOrbitPointsM.length >= 2) {
        this.setLunarOrbitPolyline(this.observerOrbitPointsM);
      }
    }
  }

  private scheduleNextRaf(): void {
    if (this.rafId !== null || typeof requestAnimationFrame !== 'function') return;
    this.rafId = requestAnimationFrame((nowMs) => {
      this.rafId = null;
      if (this.destroyed || !this.running || this.isPaused()) return;
      const dtSec =
        this.lastFrameTimeMs === null ? 0 : Math.min(0.1, Math.max(0, (nowMs - this.lastFrameTimeMs) / 1000));
      this.lastFrameTimeMs = nowMs;
      this.renderFrame(dtSec);
      if (this.running && !this.isPaused()) {
        this.scheduleNextRaf();
      }
    });
  }

  private encodeViewport(
    encoder: GPUCommandEncoder,
    cam: CameraFrameState,
    snapshot: WorldSnapshot,
    targets: ViewportRenderTargets,
    swapView: GPUTextureView,
    exposureMultiplier: number,
    viewSlot: 0 | 1,
  ): void {
    const device = this.gpuContext!.device;
    const bundle = this.bundle!;
    const unitMeters = cam.stratum.unitMeters;
    const preExposure = 1.0; // Linear physical radiance in [0, ~60] written safely to rgba16float
    const handoff = computeStarfieldHandoffWeights(cam.distanceToAnchorM);
    const wrappedTimeSec = ((snapshot.meta.instantTdbSec % 3600) + 3600) % 3600;
    const enableHorizonClip = cam.mode === 'earth-surface' && Boolean(cam.zenithIcrf);
    const zenith = cam.zenithIcrf ?? [0, 0, 1];

    // 1. Update Starfield uniforms
    const tanHalfFovY = Math.tan(cam.fovYRad * 0.5);
    const tanHalfFovX = tanHalfFovY * cam.aspect;
    const s = this.starScratch;
    s[0] = cam.basis.right[0];
    s[1] = cam.basis.right[1];
    s[2] = cam.basis.right[2];
    s[3] = tanHalfFovX;
    s[4] = cam.basis.up[0];
    s[5] = cam.basis.up[1];
    s[6] = cam.basis.up[2];
    s[7] = tanHalfFovY;
    s[8] = cam.basis.forward[0];
    s[9] = cam.basis.forward[1];
    s[10] = cam.basis.forward[2];
    s[11] = preExposure;
    s[12] = handoff.skyboxWeight;
    s[13] = handoff.skyboxWeight;
    s[14] = cam.mode === 'earth-surface' ? 1.0 : 0.0;
    s[15] = 1.0;
    s[16] = zenith[0];
    s[17] = zenith[1];
    s[18] = zenith[2];
    s[19] = wrappedTimeSec;
    s[20] = 0.0005;
    s[21] = 0.0007;
    s[22] = 0.0014;
    s[23] = 0.0;
    device.queue.writeBuffer(
      bundle.starfieldUniformBuffer,
      viewSlot * UNIFORM_SLOT_STRIDE,
      s.buffer,
      s.byteOffset,
      STARFIELD_UNIFORM_BYTES,
    );

    // 2. Begin HDR + Reverse-Z geometry pass
    const scenePass = encoder.beginRenderPass({
      label: `cosmos-hdr-pass-view-${viewSlot}`,
      colorAttachments: [
        {
          view: targets.hdrView,
          loadOp: 'clear',
          storeOp: 'store',
          clearValue: { r: 0, g: 0, b: 0, a: 1 },
        },
      ],
      depthStencilAttachment: {
        view: targets.depthView,
        depthLoadOp: 'clear',
        depthStoreOp: 'store',
        depthClearValue: REVERSE_Z_DEPTH_CONFIG.depthClearValue, // 0.0 in Reverse-Z
      },
    });

    scenePass.setViewport(
      0,
      0,
      targets.width,
      targets.height,
      REVERSE_Z_DEPTH_CONFIG.viewportMinDepth,
      REVERSE_Z_DEPTH_CONFIG.viewportMaxDepth,
    );

    // Pass 1: Deep-space skybox
    if (handoff.skyboxWeight > 0.001) {
      scenePass.setPipeline(bundle.starfieldPipeline);
      scenePass.setBindGroup(0, bundle.starfieldBindGroup, [
        viewSlot * UNIFORM_SLOT_STRIDE,
      ]);
      scenePass.draw(3);
    }

    // Bind shared icosphere geometry for 3D bodies & scale proxies
    scenePass.setVertexBuffer(0, bundle.sphereVertexBuffer);
    scenePass.setIndexBuffer(bundle.sphereIndexBuffer, 'uint32');

    const moonBody = snapshot.bodies['moon'];
    const sunBody = snapshot.bodies['sun'];
    const earthBody = snapshot.bodies['earth'];
    const solarObscuration = snapshot.solarEclipse?.obscuration ?? 0;

    // Pass 2A: Moon (photorealistic procedural regolith + analytical Earth shadow OR Lambertian reference)
    // Only the Moon lesson's orbital map uses enlarged bodies. Eclipse shadows,
    // observations from the ground, and user-controlled experiments keep their own geometry.
    const mapMagnification = this.mapMagnification(cam, snapshot);
    const moonOccludedByEarthHorizon =
      cam.mode === 'earth-surface' &&
      snapshot.lunar.topocentric.discHorizonStatus === 'below';
    if (
      moonBody &&
      moonBody.alive &&
      !moonOccludedByEarthHorizon &&
      cam.stratum.renderedKinds.includes('moon')
    ) {
      const moonTarget: HierarchicalPosition = {
        frame: 'body',
        anchorId: 'moon',
        localPosM: [0, 0, 0],
      };
      const moonOffsetM = cam.apparentMoonOffsetM ?? computeCommonFrameRteOffset(
        cam.eye, moonTarget, snapshot.frames, unitMeters,
      ).deltaM;
      const moonVisualMag = computeVisualBodyMagnification(
        cam.mode,
        mapMagnification,
        Math.hypot(...moonOffsetM),
        moonBody.radiusM,
      );
      const visualMoonRadiusM = moonBody.radiusM * moonVisualMag;
      const moonRadiusUnits = visualMoonRadiusM / unitMeters;
      const geometricOrientation = moonBody.orientationBodyToIcrf ?? moonBody.orientation;
      const moonOrientation = cam.mode === 'earth-surface'
        ? snapshot.lunar.orientationBodyToIcrfAtEmission ?? geometricOrientation
        : geometricOrientation;
      const model64 = createModelMatrix64(
        [moonOffsetM[0] / unitMeters, moonOffsetM[1] / unitMeters, moonOffsetM[2] / unitMeters],
        moonOrientation,
        [moonRadiusUnits, moonRadiusUnits, moonRadiusUnits],
      );
      const mv64 = multiplyMat4_64(cam.viewRot64, model64);
      const mvp64 = multiplyMat4_64(cam.proj64, mv64);

      const lunarShadow = snapshot.lunarEclipse;
      const shadowLightPath = lunarShadow?.phase !== 'none' ? lunarShadow?.shadowLightPathFromMoonM : undefined;
      // During the eclipse, use the same light path as the contact model.
      const invMoonQuat = conjugateQuat(moonOrientation);
      const sunDirObj = normalizeVec3(
        rotateVec3ByQuat(shadowLightPath ? normalize3(shadowLightPath.sun) : snapshot.lunar.sunDirFromMoon, invMoonQuat),
      );
      const camOffsetFromMoonM: Vec3 = [
        -moonOffsetM[0] / visualMoonRadiusM,
        -moonOffsetM[1] / visualMoonRadiusM,
        -moonOffsetM[2] / visualMoonRadiusM,
      ];
      const camPosObj = rotateVec3ByQuat(camOffsetFromMoonM, invMoonQuat);

      const physMoonR = Math.max(moonBody.radiusM, 1);
      const earthPosM = earthBody?.positionM ?? [0, 0, 0];
      const sunPosM = sunBody?.positionM ?? [AU_METERS, 0, 0];
      const earthRadiusM = earthBody?.radiusM ?? EARTH_MEAN_RADIUS_M;
      // Danjon/NASA lunar eclipse umbral model is defined on WGS84_A_METERS (matching physics/eclipses.ts)
      const physicalEarthEqRadiusM = EARTH_WGS84_A * (earthRadiusM / EARTH_MEAN_RADIUS_M);
      const sunRadiusM = sunBody?.radiusM ?? SUN_NOMINAL_RADIUS_M;
      const earthDistFromMoonM = norm3(shadowLightPath?.earth ?? sub3(earthPosM, moonBody.positionM));
      const sunDistFromMoonM = norm3(shadowLightPath?.sun ?? sub3(sunPosM, moonBody.positionM));
      const effectiveEarthRadiusM =
        lunarShadow?.effectiveEarthShadowRadiusM ?? physicalEarthEqRadiusM * LUNAR_ECLIPSE_UMBRA_SCALE_FACTOR;
      const copperTint = lunarShadow?.illustrativeCopperTintRgb ?? [0.88, 0.24, 0.06];
      const enableLunarEclipseShadow =
        this.reflectanceMode === 'regolith' &&
        lunarShadow?.phase !== 'none' &&
        Boolean(earthBody?.alive) &&
        Boolean(sunBody?.alive);

      const m = this.moonScratch;
      m.set(mat4ToFloat32(mvp64), 0); // offset 0..63: modelViewProj
      m.set(mat4ToFloat32(model64), 16); // offset 64..127: modelRte (Moon body -> ICRF RTE)
      m[32] = zenith[0];
      m[33] = zenith[1];
      m[34] = zenith[2];
      m[35] = enableHorizonClip ? 1.0 : 0.0;
      m[36] = sunDirObj[0];
      m[37] = sunDirObj[1];
      m[38] = sunDirObj[2];
      m[39] =
        this.reflectanceMode === 'lambertian'
          ? MOON_REFLECTANCE_MODE_LAMBERTIAN
          : MOON_REFLECTANCE_MODE_REGOLITH;
      m[40] = camPosObj[0];
      m[41] = camPosObj[1];
      m[42] = camPosObj[2];
      m[43] = preExposure;
      m[44] = 0.85; // regolith roughness
      m[45] = 1.0; // micro-normal detail strength
      m[46] = 1.0; // albedoScale
      m[47] = this.reflectanceMode === 'lambertian' ? 1.0 : 0.0;
      const light = computeMoonIrradiances(
        sunPosM,
        earthPosM,
        moonBody.positionM,
        earthRadiusM,
      );
      const earthDir = shadowLightPath ? normalize3(shadowLightPath.earth) : light.earthDir;
      m.set(rotateVec3ByQuat(earthDir, invMoonQuat), 48);
      m[51] = 1.0; // scalarEclipseTransmission (per-fragment shadow handles lunar eclipse)
      m[52] = sunBody?.alive ? light.solar : 0;
      m[53] = sunBody?.alive && earthBody?.alive ? light.reflected : 0;
      m[54] = earthDistFromMoonM / physMoonR;
      m[55] = sunDistFromMoonM / physMoonR;
      // eclipseParams (floats 56..59)
      m[56] = effectiveEarthRadiusM / physMoonR;
      m[57] = sunRadiusM / physMoonR;
      m[58] = enableLunarEclipseShadow ? 1.0 : 0.0;
      m[59] = 0.18; // illustrative Danjon copper twilight strength inside umbra
      // eclipseCopperColor (floats 60..63)
      m[60] = copperTint[0];
      m[61] = copperTint[1];
      m[62] = copperTint[2];
      // Subtle Earthshine visibility boost strictly during total solar eclipse sky view
      m[63] = cam.mode === 'earth-surface' && solarObscuration > 0.98 ? 3.5 : 1.0;

      device.queue.writeBuffer(
        bundle.moonUniformBuffer,
        viewSlot * UNIFORM_SLOT_STRIDE,
        m.buffer,
        m.byteOffset,
        MOON_UNIFORM_BYTES,
      );

      scenePass.setPipeline(bundle.moonPipeline);
      scenePass.setBindGroup(0, bundle.moonBindGroup, [
        viewSlot * UNIFORM_SLOT_STRIDE,
      ]);
      scenePass.drawIndexed(bundle.sphereIndexCount);
    }

    // Pass 2B: Photorealistic Sun Photosphere (icosphere with granulation, sunspots & limb darkening)
    const sunOccludedByEarthHorizon =
      cam.mode === 'earth-surface' &&
      (snapshot.sunTopocentric?.discHorizonStatus === 'below' ||
        snapshot.solarEclipse?.horizonVisibility === 'below');
    let sunDrawInfo: { centerRteUnits: Vec3; radiusUnits: number } | null = null;
    if (
      sunBody &&
      sunBody.alive &&
      !sunOccludedByEarthHorizon &&
      cam.stratum.renderedKinds.includes('sun-proxy')
    ) {
      const sunRadiusM = sunBody.radiusM || SUN_NOMINAL_RADIUS_M;
      const sunOffsetM =
        cam.mode === 'earth-surface' && cam.apparentSunOffsetM
          ? cam.apparentSunOffsetM
          : computeCommonFrameRteOffset(
              cam.eye,
              { frame: 'body', anchorId: 'sun', localPosM: [0, 0, 0] },
              snapshot.frames,
              unitMeters,
            ).deltaM;

      if (cam.stratum.id !== 'galaxy') {
        const sunRadiusUnits = sunRadiusM / unitMeters;
        const centerRteUnits: Vec3 = [
          sunOffsetM[0] / unitMeters,
          sunOffsetM[1] / unitMeters,
          sunOffsetM[2] / unitMeters,
        ];
        const emitted = snapshot.meta.instantTdbSec - (cam.mode === 'earth-surface' ? norm3(sunOffsetM)/SPEED_OF_LIGHT_M_PER_S : 0);
        const axes = solarBodyAxes(emitted);
        const orientation = mat3ColumnsToUnitQuat(axes.xAxis, axes.yAxis, axes.zAxis);
        const model64 = createModelMatrix64(centerRteUnits, orientation, [sunRadiusUnits, sunRadiusUnits, sunRadiusUnits]);
        const mv64 = multiplyMat4_64(cam.viewRot64, model64);
        const mvp64 = multiplyMat4_64(cam.proj64, mv64);

        const su = this.sunScratch;
        su.set(mat4ToFloat32(mvp64), 0); // 0..15: modelViewProj
        su.set(mat4ToFloat32(model64), 16); // 16..31: modelRte
        su[32] = zenith[0];
        su[33] = zenith[1];
        su[34] = zenith[2];
        su[35] = enableHorizonClip ? 1.0 : 0.0;
        const toEye: Vec3 = [-sunOffsetM[0]/sunRadiusM, -sunOffsetM[1]/sunRadiusM, -sunOffsetM[2]/sunRadiusM];
        su.set(rotateVec3ByQuat(toEye, conjugateQuat(orientation)), 36);
        su[39] = preExposure;
        su[40] = wrappedTimeSec;
        su[41] = 20.0; // HDR solar photosphere radiance boost
        su[42] = 1.0; // active regions, sizes carried in their own uniforms
        su[43] = 1.0; // measured continuum limb darkening

        solarActiveRegions(emitted / SECONDS_PER_DAY).forEach((spot,i) => {
          su.set(spot.normal, 44+4*i);
          su[47+4*i] = spot.radius;
        });

        device.queue.writeBuffer(
          bundle.sunUniformBuffer,
          viewSlot * UNIFORM_SLOT_STRIDE,
          su.buffer,
          su.byteOffset,
          SUN_UNIFORM_BYTES,
        );

        scenePass.setPipeline(bundle.sunPipeline);
        scenePass.setBindGroup(0, bundle.sunBindGroup, [
          viewSlot * UNIFORM_SLOT_STRIDE,
        ]);
        scenePass.drawIndexed(bundle.sphereIndexCount);

        sunDrawInfo = { centerRteUnits, radiusUnits: sunRadiusUnits };
      }
    }

    // Pass 2C: Photorealistic PBR Earth + Exact Analytical Solar Eclipse Shadow (orbital view)
    if (
      earthBody &&
      earthBody.alive &&
      cam.mode !== 'earth-surface' &&
      cam.stratum.renderedKinds.includes('earth-proxy')
    ) {
      const physicalEqRadiusM = EARTH_WGS84_A * (earthBody.radiusM / EARTH_MEAN_RADIUS_M);
      const rteEarth = computeCommonFrameRteOffset(
        cam.eye,
        { frame: 'body', anchorId: 'earth', localPosM: [0, 0, 0] },
        snapshot.frames,
        unitMeters,
      );
      const earthMag = computeVisualBodyMagnification(
        cam.mode,
        mapMagnification,
        rteEarth.distanceM,
        physicalEqRadiusM,
      );
      const visualEqRadiusM = physicalEqRadiusM * earthMag;
      const sx = visualEqRadiusM / unitMeters;
      const sy = visualEqRadiusM / unitMeters;
      const sz = (visualEqRadiusM * (1 - WGS84_FLATTENING)) / unitMeters;

      const model64 = createModelMatrix64(
        [
          rteEarth.deltaM[0] / unitMeters,
          rteEarth.deltaM[1] / unitMeters,
          rteEarth.deltaM[2] / unitMeters,
        ],
        snapshot.earthOrientationItrsToGcrs,
        [sx, sy, sz],
      );
      const mv64 = multiplyMat4_64(cam.viewRot64, model64);
      const mvp64 = multiplyMat4_64(cam.proj64, mv64);

      const invEarthQ = conjugateQuat(snapshot.earthOrientationItrsToGcrs);
      const camObj = rotateVec3ByQuat(
        [
          -rteEarth.deltaM[0] / visualEqRadiusM,
          -rteEarth.deltaM[1] / visualEqRadiusM,
          -rteEarth.deltaM[2] / visualEqRadiusM,
        ],
        invEarthQ,
      );

      // Physical Sun & Moon coordinates relative to Earth in ITRS units of PHYSICAL equatorial radius:
      // In Observer mode, apply retarded light-time + relativistic stellar aberration so the 3D Earth
      // umbral spot matches topocentric C2/C3 contacts (~20.5" = ~37 km solar aberration); keep
      // instantaneous positions in Experiment mode per the sandbox instantaneous-geometry contract.
      const invPhysEq = 1 / physicalEqRadiusM;
      const isObserverMode = snapshot.meta.mode === 'observer';
      const sunDeltaIcrf = sunBody
        ? computeApparentGeocentricOffsetM(
            sunBody.positionM,
            sunBody.velocityMPerS,
            earthBody.positionM,
            earthBody.velocityMPerS,
            isObserverMode,
          )
        : ([AU_METERS, 0, 0] as const);
      const moonDeltaIcrf = moonBody
        ? computeApparentGeocentricOffsetM(
            moonBody.positionM,
            moonBody.velocityMPerS,
            earthBody.positionM,
            earthBody.velocityMPerS,
            isObserverMode,
          )
        : ([384_400_000, 0, 0] as const);
      const sunItrsEq = rotateVec3ByQuat(
        [sunDeltaIcrf[0] * invPhysEq, sunDeltaIcrf[1] * invPhysEq, sunDeltaIcrf[2] * invPhysEq],
        invEarthQ,
      );
      const moonItrsEq = rotateVec3ByQuat(
        [moonDeltaIcrf[0] * invPhysEq, moonDeltaIcrf[1] * invPhysEq, moonDeltaIcrf[2] * invPhysEq],
        invEarthQ,
      );
      const sunDistEarthM = Math.max(norm3(sunDeltaIcrf), 1);
      const solarIrradianceEarth = (AU_METERS / sunDistEarthM) ** 2;

      const eu = this.earthScratch;
      eu.set(mat4ToFloat32(mvp64), 0); // 0..15: modelViewProj
      eu.set(mat4ToFloat32(mv64), 16); // 16..31: modelView (WGS84 ellipsoid axes)
      eu[32] = 1.0;
      eu[33] = 1.0;
      eu[34] = 1 - WGS84_FLATTENING;
      eu[35] = preExposure;
      eu[36] = camObj[0];
      eu[37] = camObj[1];
      eu[38] = camObj[2];
      eu[39] = wrappedTimeSec;
      eu[40] = sunItrsEq[0];
      eu[41] = sunItrsEq[1];
      eu[42] = sunItrsEq[2];
      eu[43] = (sunBody?.radiusM ?? SUN_NOMINAL_RADIUS_M) * invPhysEq;
      eu[44] = moonItrsEq[0];
      eu[45] = moonItrsEq[1];
      eu[46] = moonItrsEq[2];
      eu[47] = (moonBody?.radiusM ?? MOON_MEAN_RADIUS_METERS) * invPhysEq;
      eu[48] = sunBody?.alive && moonBody?.alive ? 1.0 : 0.0;
      eu[49] = sunBody?.alive ? solarIrradianceEarth : 0.0;
      eu[50] = 0; // perspective orbital camera
      eu[51] = 0.82; // nightLightsStrength

      device.queue.writeBuffer(
        bundle.earthUniformBuffer,
        viewSlot * UNIFORM_SLOT_STRIDE,
        eu.buffer,
        eu.byteOffset,
        EARTH_UNIFORM_BYTES,
      );

      scenePass.setPipeline(bundle.atmospherePipeline);
      scenePass.setBindGroup(0, bundle.earthBindGroup, [
        viewSlot * UNIFORM_SLOT_STRIDE,
      ]);
      scenePass.drawIndexed(bundle.sphereIndexCount);
      scenePass.setPipeline(bundle.earthPipeline);
      scenePass.setBindGroup(0, bundle.earthBindGroup, [viewSlot * UNIFORM_SLOT_STRIDE]);
      scenePass.drawIndexed(bundle.sphereIndexCount);
    }

    // Pass 2D: Multi-scale distant proxies (galactic Sun point, Milky Way, M31)
    let proxySlotOffset = viewSlot * 8;
    const drawProxy = (
      targetPos: HierarchicalPosition,
      orientation: Quat,
      scaleM: Vec3,
      kind: number,
      baseColor: Vec3,
      accentColor: Vec3,
      sunDirWorld: Vec3,
      opacity: number,
      emissionBoost: number,
    ) => {
      if (proxySlotOffset >= MAX_PROXY_SLOTS) return;
      const rte = computeCommonFrameRteOffset(
        cam.eye,
        targetPos,
        snapshot.frames,
        unitMeters,
      );
      const sx = scaleM[0] / unitMeters;
      const sy = scaleM[1] / unitMeters;
      const sz = scaleM[2] / unitMeters;
      const model64 = createModelMatrix64(
        [rte.deltaM[0] / unitMeters, rte.deltaM[1] / unitMeters, rte.deltaM[2] / unitMeters],
        orientation,
        [sx, sy, sz],
      );
      const mv64 = multiplyMat4_64(cam.viewRot64, model64);
      const mvp64 = multiplyMat4_64(cam.proj64, mv64);

      const invQ = conjugateQuat(orientation);
      const sunObj = normalizeVec3(rotateVec3ByQuat(sunDirWorld, invQ));
      const camObj = rotateVec3ByQuat([
        -rte.deltaM[0] / scaleM[0],
        -rte.deltaM[1] / scaleM[0],
        -rte.deltaM[2] / scaleM[0],
      ], invQ);

      const p = this.proxyScratch;
      p.set(mat4ToFloat32(mvp64), 0);
      p.set(mat4ToFloat32(mv64), 16);
      p[32] = baseColor[0];
      p[33] = baseColor[1];
      p[34] = baseColor[2];
      p[35] = kind;
      p[36] = sunObj[0];
      p[37] = sunObj[1];
      p[38] = sunObj[2];
      p[39] = preExposure;
      p[40] = camObj[0];
      p[41] = camObj[1];
      p[42] = camObj[2];
      p[43] = opacity;
      p[44] = accentColor[0];
      p[45] = accentColor[1];
      p[46] = accentColor[2];
      p[47] = emissionBoost;
      p.set([1, scaleM[1] / scaleM[0], scaleM[2] / scaleM[0]], 48);

      device.queue.writeBuffer(
        bundle.proxyUniformBuffer,
        proxySlotOffset * UNIFORM_SLOT_STRIDE,
        p.buffer,
        p.byteOffset,
        SCALE_PROXY_UNIFORM_BYTES,
      );

      scenePass.setPipeline(bundle.proxyPipeline);
      scenePass.setBindGroup(0, bundle.proxyBindGroup, [
        proxySlotOffset * UNIFORM_SLOT_STRIDE,
      ]);
      scenePass.drawIndexed(bundle.sphereIndexCount);
      proxySlotOffset += 1;
    };

    if (
      sunBody &&
      sunBody.alive &&
      cam.stratum.id === 'galaxy' &&
      cam.stratum.renderedKinds.includes('sun-proxy')
    ) {
      const r = sunBody.radiusM || SUN_NOMINAL_RADIUS_M;
      drawProxy(
        { frame: 'body', anchorId: 'sun', localPosM: [0, 0, 0] },
        IDENTITY_QUAT,
        [r, r, r],
        PROXY_KIND_SUN,
        [1.0, 0.96, 0.88],
        [1.0, 0.58, 0.18],
        [0, 0, 1],
        1.0,
        18.0,
      );
    }

    if (
      handoff.galaxyProxyWeight > 0.001 &&
      cam.stratum.renderedKinds.includes('milky-way-proxy')
    ) {
      const mwRadiusM = 16 * KPC_METERS;
      drawProxy(
        { frame: 'galaxy', anchorId: 'milky-way', localPosM: [0, 0, 0] },
        IDENTITY_QUAT,
        [mwRadiusM, mwRadiusM * 0.06, mwRadiusM],
        PROXY_KIND_GALAXY,
        [1.0, 0.88, 0.72],
        [0.45, 0.65, 1.0],
        [0, 1, 0],
        handoff.galaxyProxyWeight,
        2.4,
      );
    }

    if (
      handoff.galaxyProxyWeight > 0.001 &&
      cam.stratum.renderedKinds.includes('m31-proxy')
    ) {
      const m31RadiusM = 28 * KPC_METERS;
      const m31Pos: HierarchicalPosition = snapshot.frames.galaxiesInLocalGroupM?.['m31']
        ? { frame: 'galaxy', anchorId: 'm31', localPosM: [0, 0, 0] }
        : { frame: 'local-group', localPosM: [M31_DISTANCE_METERS, 0, 0] };
      drawProxy(
        m31Pos,
        [0.32, 0.14, 0.0, 0.937],
        [m31RadiusM, m31RadiusM * 0.07, m31RadiusM],
        PROXY_KIND_GALAXY,
        [1.0, 0.90, 0.78],
        [0.52, 0.72, 1.0],
        [0, 1, 0],
        handoff.galaxyProxyWeight,
        2.6,
      );
    }

    // Pass 2E: Real 3D Earth-relative lunar orbit polylines (Witness + Active/Variant; ONLY in orbital view)
    if (
      cam.mode !== 'earth-surface' &&
      earthBody &&
      moonBody &&
      cam.stratum.renderedKinds.includes('orbit-line')
    ) {
      const rteEarth = computeCommonFrameRteOffset(
        cam.eye,
        { frame: 'body', anchorId: 'earth', localPosM: [0, 0, 0] },
        snapshot.frames,
        unitMeters,
      );
      const scaleUnits = ORBIT_BUFFER_SCALE_M / unitMeters;
      const model64 = createModelMatrix64(
        [
          rteEarth.deltaM[0] / unitMeters,
          rteEarth.deltaM[1] / unitMeters,
          rteEarth.deltaM[2] / unitMeters,
        ],
        IDENTITY_QUAT,
        [scaleUnits, scaleUnits, scaleUnits],
      );
      const mvp64 = multiplyMat4_64(cam.viewProj64, model64);
      const hasWitness =
        Boolean(bundle.witnessLineVertexBuffer) && bundle.witnessLineVertexCount >= 2;
      let lineSlot = viewSlot * 4;

      const drawOrbitLine = (
        buffer: GPUBuffer,
        vertexCount: number,
        tintRgb: readonly [number, number, number],
      ) => {
        if (lineSlot >= MAX_LINE_SLOTS) return;
        const l = this.lineScratch;
        l.set(mat4ToFloat32(mvp64), 0);
        l[16] = tintRgb[0];
        l[17] = tintRgb[1];
        l[18] = tintRgb[2];
        l[19] = preExposure;
        device.queue.writeBuffer(
          bundle.lineUniformBuffer,
          lineSlot * UNIFORM_SLOT_STRIDE,
          l.buffer,
          l.byteOffset,
          LINE_OVERLAY_UNIFORM_BYTES,
        );
        scenePass.setPipeline(bundle.linePipeline);
        scenePass.setBindGroup(0, bundle.lineBindGroup, [
          lineSlot * UNIFORM_SLOT_STRIDE,
        ]);
        scenePass.setVertexBuffer(0, buffer);
        scenePass.draw(vertexCount);
        lineSlot += 1;
      };

      // Draw reference witness orbit first (subtle cool blue-silver) when comparing an experiment branch
      if (hasWitness && bundle.witnessLineVertexBuffer) {
        drawOrbitLine(bundle.witnessLineVertexBuffer, bundle.witnessLineVertexCount, [0.58, 0.74, 0.96]);
      }
      // Draw primary / variant orbit (warm amber-gold highlight when comparing against witness)
      if (bundle.lineVertexBuffer && bundle.lineVertexCount >= 2) {
        const primaryTint: readonly [number, number, number] =
          hasWitness || snapshot.meta.mode === 'experiment'
            ? [1.0, 0.80, 0.34]
            : [0.75, 0.88, 1.0];
        drawOrbitLine(bundle.lineVertexBuffer, bundle.lineVertexCount, primaryTint);
      }
    }

    // Pass 2F: Optional pedagogical 3D Shadow Cone Overlay (umbra + penumbra frustums, orbital view only)
    if (
      this.showShadowCones &&
      cam.mode !== 'earth-surface' &&
      sunBody?.alive &&
      earthBody?.alive &&
      moonBody?.alive &&
      cam.stratum.renderedKinds.includes('orbit-line')
    ) {
      this.encodeShadowConeDraw(scenePass, cam, snapshot, viewSlot, preExposure);
    }

    // Pass 2G: Volumetric Solar Corona Billboard (drawn AFTER Moon & Sun photosphere; hardware Reverse-Z
    // cleanly occludes inner corona behind BOTH Sun photosphere AND the Moon silhouette during totality!)
    const isSurfaceView = cam.mode === 'earth-surface';
    // From the ground the exposed photosphere outshines the corona, including the annular ring.
    if (sunDrawInfo && (!isSurfaceView || snapshot.solarEclipse?.kind === 'total')) {
      const coronaExtentRadii = 5.5;
      const halfSizeUnits = sunDrawInfo.radiusUnits * coronaExtentRadii;
      const chromosphereBoost = isSurfaceView ? 1 : 0.08;
      const coronaIntensity = isSurfaceView ? 2.4 : 1.15;

      const cu = this.sunCoronaScratch;
      cu.set(mat4ToFloat32(cam.viewProj64), 0); // 0..15: viewProj
      cu[16] = sunDrawInfo.centerRteUnits[0];
      cu[17] = sunDrawInfo.centerRteUnits[1];
      cu[18] = sunDrawInfo.centerRteUnits[2];
      cu[19] = halfSizeUnits;
      cu[20] = cam.basis.right[0];
      cu[21] = cam.basis.right[1];
      cu[22] = cam.basis.right[2];
      cu[23] = coronaExtentRadii;
      cu[24] = cam.basis.up[0];
      cu[25] = cam.basis.up[1];
      cu[26] = cam.basis.up[2];
      cu[27] = preExposure;
      cu[28] = zenith[0];
      cu[29] = zenith[1];
      cu[30] = zenith[2];
      cu[31] = enableHorizonClip ? 1.0 : 0.0;
      cu[32] = wrappedTimeSec;
      cu[33] = coronaIntensity;
      cu[34] = isSurfaceView ? solarObscuration : 0.0;
      cu[35] = chromosphereBoost;
      cu[36] = SOLAR_NORTH_ICRF[0];
      cu[37] = SOLAR_NORTH_ICRF[1];
      cu[38] = SOLAR_NORTH_ICRF[2];
      cu[39] = 0.0;

      device.queue.writeBuffer(
        bundle.sunCoronaUniformBuffer,
        viewSlot * UNIFORM_SLOT_STRIDE,
        cu.buffer,
        cu.byteOffset,
        SUN_CORONA_UNIFORM_BYTES,
      );

      scenePass.setPipeline(bundle.sunCoronaPipeline);
      scenePass.setBindGroup(0, bundle.sunCoronaBindGroup, [
        viewSlot * UNIFORM_SLOT_STRIDE,
      ]);
      scenePass.draw(6);
    }

    scenePass.end();

    // 3. Post-Process Uniforms (unique per viewSlot so Main & PiP exposures stay strictly independent)
    const applySrgb = this.gpuContext!.capabilities.preferredCanvasFormat.endsWith('-srgb')
      ? 0.0
      : 1.0;
    const pu = this.postScratch;
    pu[0] = exposureMultiplier;
    pu[1] = 0.14; // subtle photographic bloom
    pu[2] = applySrgb;
    pu[3] = 0.75; // subtle triangular dithering against dark-space banding
    pu[4] = targets.width;
    pu[5] = targets.height;
    pu[6] = 1.15; // HDR bloom threshold
    pu[7] = this.frameIndex;

    device.queue.writeBuffer(
      bundle.postUniformBuffer,
      viewSlot * UNIFORM_SLOT_STRIDE,
      pu.buffer,
      pu.byteOffset,
      POSTPROCESS_UNIFORM_BYTES,
    );

    // Pass 3: Bloom extract & downsample into quarter-res rgba16float
    const bloomPass = encoder.beginRenderPass({
      label: `cosmos-bloom-pass-view-${viewSlot}`,
      colorAttachments: [
        {
          view: targets.bloomView,
          loadOp: 'clear',
          storeOp: 'store',
          clearValue: { r: 0, g: 0, b: 0, a: 1 },
        },
      ],
    });
    bloomPass.setPipeline(bundle.bloomPipeline);
    bloomPass.setBindGroup(0, targets.bloomBindGroup, [
      viewSlot * UNIFORM_SLOT_STRIDE,
    ]);
    bloomPass.draw(3);
    bloomPass.end();

    // Pass 4: Composite + Independent Exposure + AgX + Dither -> Swapchain
    const postPass = encoder.beginRenderPass({
      label: `cosmos-post-pass-view-${viewSlot}`,
      colorAttachments: [
        {
          view: swapView,
          loadOp: 'clear',
          storeOp: 'store',
          clearValue: { r: 0, g: 0, b: 0, a: 1 },
        },
      ],
    });
    postPass.setPipeline(bundle.postPipeline);
    postPass.setBindGroup(0, targets.postBindGroup, [
      viewSlot * UNIFORM_SLOT_STRIDE,
    ]);
    postPass.draw(3);
    postPass.end();
  }

  private encodeShadowConeDraw(
    scenePass: GPURenderPassEncoder,
    cam: CameraFrameState,
    snapshot: WorldSnapshot,
    viewSlot: 0 | 1,
    preExposure: number,
  ): void {
    const device = this.gpuContext!.device;
    const bundle = this.bundle!;
    const sunBody = snapshot.bodies['sun']!;
    const earthBody = snapshot.bodies['earth']!;
    const moonBody = snapshot.bodies['moon']!;
    const unitMeters = cam.stratum.unitMeters;

    // Resolve cone mode: solar (Moon -> Earth) vs lunar (Earth -> Moon)
    let isLunarCone: boolean;
    const snapGeom: ShadowConeGeometry3D | null | undefined = snapshot.shadowGeometry;
    if (this.shadowConeMode === 'lunar') {
      isLunarCone = true;
    } else if (this.shadowConeMode === 'solar') {
      isLunarCone = false;
    } else if (snapGeom) {
      isLunarCone = snapGeom.kind === 'lunar-earth-on-moon';
    } else {
      // Auto fallback: check whether Moon is behind Earth (lunar eclipse geometry) or in front (solar)
      const sunToEarth = normalizeVec3(sub3(earthBody.positionM, sunBody.positionM));
      const earthToMoon = sub3(moonBody.positionM, earthBody.positionM);
      isLunarCone = dotVec3(sunToEarth, earthToMoon) > 0;
    }

    const occId: BodyId = isLunarCone ? 'earth' : 'moon';
    const occBody = isLunarCone ? earthBody : moonBody;
    const targetBody = isLunarCone ? moonBody : earthBody;
    const activeCone = snapGeom?.kind === (isLunarCone ? 'lunar-earth-on-moon' : 'solar-moon-on-earth')
      ? snapGeom
      : null;
    const sunRadiusM = sunBody.radiusM || SUN_NOMINAL_RADIUS_M;
    const occPhysicalRadiusM = activeCone?.occultorRadiusM ?? (
      isLunarCone
        ? snapshot.lunarEclipse?.effectiveEarthShadowRadiusM ??
          (EARTH_WGS84_A * (earthBody.radiusM / EARTH_MEAN_RADIUS_M) * LUNAR_ECLIPSE_UMBRA_SCALE_FACTOR)
        : moonBody.radiusM
    );

    const isObserverMode = snapshot.meta.mode === 'observer';
    const apparentSunDelta = computeApparentGeocentricOffsetM(
      sunBody.positionM,
      sunBody.velocityMPerS,
      earthBody.positionM,
      earthBody.velocityMPerS,
      isObserverMode,
    );
    const sunEffectivePosM: Vec3 = [
      earthBody.positionM[0] + apparentSunDelta[0],
      earthBody.positionM[1] + apparentSunDelta[1],
      earthBody.positionM[2] + apparentSunDelta[2],
    ];
    const apparentMoonDelta = computeApparentGeocentricOffsetM(
      moonBody.positionM,
      moonBody.velocityMPerS,
      earthBody.positionM,
      earthBody.velocityMPerS,
      isObserverMode,
    );
    const occEffectivePosM: Vec3 = activeCone?.occultorPosM ?? (isLunarCone
      ? earthBody.positionM
      : [
          earthBody.positionM[0] + apparentMoonDelta[0],
          earthBody.positionM[1] + apparentMoonDelta[1],
          earthBody.positionM[2] + apparentMoonDelta[2],
        ]);

    const metrics = activeCone
      ? {
          axisUnit: activeCone.axisUnitIcrf,
          targetDistanceAlongAxisM: activeCone.targetDistanceM,
          umbraApexLengthM: activeCone.umbraLengthM,
          umbraHalfAngleRad: activeCone.umbraHalfAngleRad,
          penumbraHalfAngleRad: activeCone.penumbraHalfAngleRad,
        }
      : computeAnalyticalShadowConeMetrics(
          sunEffectivePosM,
          sunRadiusM,
          occEffectivePosM,
          occPhysicalRadiusM,
          targetBody.positionM,
        );

    const drawPenumbraLenM = Math.max(
      metrics.targetDistanceAlongAxisM + targetBody.radiusM * 3.0,
      isLunarCone ? 520_000_000 : 440_000_000,
    );
    const drawUmbraLenM = Math.min(drawPenumbraLenM, metrics.umbraApexLengthM);
    const umbraEndRadiusM = Math.max(
      0,
      occPhysicalRadiusM - drawUmbraLenM * Math.tan(metrics.umbraHalfAngleRad),
    );
    const penumbraEndRadiusM =
      occPhysicalRadiusM + drawPenumbraLenM * Math.tan(metrics.penumbraHalfAngleRad);

    const coneKey = `${snapshot.meta.revision}:${occId}:${Math.round(drawUmbraLenM / 1e5)}`;
    if (coneKey !== this.lastUploadedConeKey) {
      const coneMesh = createShadowConeMesh({
        axisUnit: metrics.axisUnit,
        occultorRadiusM: occPhysicalRadiusM,
        umbraLengthM: metrics.umbraApexLengthM,
        drawUmbraLengthM: drawUmbraLenM,
        umbraEndRadiusM,
        drawPenumbraLengthM: drawPenumbraLenM,
        penumbraEndRadiusM,
        scaleDivisor: ORBIT_BUFFER_SCALE_M,
        segments: SHADOW_CONE_SEGMENTS,
        umbraColor: isLunarCone ? [0.76, 0.22, 0.14, 0.44] : [0.24, 0.20, 0.46, 0.48],
        penumbraColor: [0.46, 0.60, 0.90, 0.18],
      });
      device.queue.writeBuffer(
        bundle.shadowConeVertexBuffer,
        0,
        coneMesh.vertices.buffer,
        coneMesh.vertices.byteOffset,
        coneMesh.vertices.byteLength,
      );
      device.queue.writeBuffer(
        bundle.shadowConeIndexBuffer,
        0,
        coneMesh.indices.buffer,
        coneMesh.indices.byteOffset,
        coneMesh.indices.byteLength,
      );
      this.lastUploadedConeKey = coneKey;
      this.lastUploadedConeIndexCount = coneMesh.indexCount;
    }

    if (this.lastUploadedConeIndexCount === 0) return;

    const rteOcc = computeCommonFrameRteOffset(
      cam.eye,
      { frame: 'body', anchorId: occId, localPosM: [0, 0, 0] },
      snapshot.frames,
      unitMeters,
    );
    const occPathOffsetM = sub3(occEffectivePosM, occBody.positionM);
    const occViewOrigin: Vec3 = [
      (rteOcc.deltaM[0] + occPathOffsetM[0]) / unitMeters,
      (rteOcc.deltaM[1] + occPathOffsetM[1]) / unitMeters,
      (rteOcc.deltaM[2] + occPathOffsetM[2]) / unitMeters,
    ];
    const scaleUnits = ORBIT_BUFFER_SCALE_M / unitMeters;
    const model64 = createModelMatrix64(
      occViewOrigin,
      IDENTITY_QUAT,
      [scaleUnits, scaleUnits, scaleUnits],
    );
    const mvp64 = multiplyMat4_64(cam.viewProj64, model64);
    const camLocal: Vec3 = [
      -occViewOrigin[0] / scaleUnits,
      -occViewOrigin[1] / scaleUnits,
      -occViewOrigin[2] / scaleUnits,
    ];

    const sc = this.shadowConeScratch;
    sc.set(mat4ToFloat32(mvp64), 0);
    sc[16] = camLocal[0];
    sc[17] = camLocal[1];
    sc[18] = camLocal[2];
    sc[19] = preExposure;
    sc[20] = 1.0;
    sc[21] = 1.0;
    sc[22] = 1.0;
    sc[23] = 0.85;

    device.queue.writeBuffer(
      bundle.shadowConeUniformBuffer,
      viewSlot * UNIFORM_SLOT_STRIDE,
      sc.buffer,
      sc.byteOffset,
      SHADOW_CONE_UNIFORM_BYTES,
    );

    scenePass.setPipeline(bundle.shadowConePipeline);
    scenePass.setBindGroup(0, bundle.shadowConeBindGroup, [
      viewSlot * UNIFORM_SLOT_STRIDE,
    ]);
    scenePass.setVertexBuffer(0, bundle.shadowConeVertexBuffer);
    scenePass.setIndexBuffer(bundle.shadowConeIndexBuffer, 'uint32');
    scenePass.drawIndexed(this.lastUploadedConeIndexCount);

    // Restore shared icosphere buffers in case subsequent passes need them
    scenePass.setVertexBuffer(0, bundle.sphereVertexBuffer);
    scenePass.setIndexBuffer(bundle.sphereIndexBuffer, 'uint32');
  }

  private estimateViewKeyLuminance(
    cam: CameraFrameState,
    snapshot: WorldSnapshot,
  ): number {
    // Estimate physically grounded key luminance for this specific camera's view
    if (cam.mode === 'earth-surface') {
      if (cam.targetBodyId === 'sun') {
        const sunBelow =
          snapshot.sunTopocentric?.discHorizonStatus === 'below' ||
          snapshot.solarEclipse?.horizonVisibility === 'below';
        if (sunBelow) return 0.025;
        const obs = snapshot.solarEclipse?.obscuration ?? 0;
        // Full Sun -> bright stop-down; Totality (obs -> 1) -> opens cleanly for solar corona!
        return 0.16 + Math.pow(Math.max(0, 1 - obs), 0.65) * 3.1;
      }
      if (!snapshot.lunar.topocentric.isAboveHorizon) {
        return 0.025; // Dark ground/sky when Moon is below horizon
      }
      // The Moon shader produces radiance from reflectance × irradiance / π.
      // Meter the eyepiece in those same units, allowing the camera to open
      // continuously as the Earth shades the disk. Manual EV bypasses metering.
      const sunlitKey = (0.06 + 0.28 * snapshot.lunar.illuminatedFraction) / Math.PI;
      const transmission = snapshot.lunarEclipse?.luminousAttenuation ?? 1;
      const umbralKey = 0.022;
      return umbralKey + (sunlitKey - umbralKey) * transmission;
    }
    if (cam.stratum.id === 'body') {
      const moonToCam = normalizeVec3(cam.eye.localPosM);
      const sunlitAlignment = dotVec3(moonToCam, snapshot.lunar.sunDirFromMoon);
      const sunlitFactor = Math.max(0, (sunlitAlignment + 1) * 0.5);
      if (snapshot.lunarEclipse && snapshot.lunarEclipse.umbralObscuration > 0.2) {
        const atten = snapshot.lunarEclipse.luminousAttenuation;
        return 0.020 + sunlitFactor * atten * 0.32;
      }
      return 0.04 + sunlitFactor * 0.36;
    }
    if (cam.stratum.id === 'galaxy' || cam.stratum.id === 'local-group') {
      return 0.14;
    }
    return 0.18;
  }

  /** Optional local NASA maps. Keep the procedural material active until both maps are ready. */
  private async loadLunarSurface(bundle: GpuPipelineBundle, textures: TextureManager): Promise<void> {
    bundle.surfaceRequested = true;
    let deferred = false;
    const canUpload = () => {
      const visible = this.bundle === bundle && !!this.gpuContext?.isUsable() &&
        !this.destroyed && !this.isPaused() && !isDocumentHidden();
      if (!visible) deferred = true;
      return visible;
    };
    const [color, relief] = await Promise.all([
      textures.loadTexture({ id: 'moon-lroc-v2', url: MOON_ALBEDO_MAP,
        sceneId: 'lunation', colorSpace: 'srgb', semantic: 'albedo', credit: 'NASA/Goddard/LROC' }, canUpload),
      textures.loadTexture({ id: 'moon-terrain-v3', url: MOON_TERRAIN_MAP,
        sceneId: 'lunation', colorSpace: 'linear', semantic: 'normal', credit: 'NASA/Goddard/LOLA' }, canUpload),
    ]);
    if (this.bundle !== bundle) return;
    if (color?.view && relief?.view && canUpload()) {
      bundle.moonBindGroup = bundle.bindMoonSurface(color.view, relief.view);
      if (!this.running) this.renderFrame(0);
    } else if (deferred) {
      // A hidden view must issue zero GPU submissions, including mip generation.
      // A subsequent visible frame can finish the interrupted material load.
      bundle.surfaceRequested = false;
    }
  }

  private mapMagnification(cam: CameraFrameState, snapshot: WorldSnapshot) {
    return this.enlargeMapBodies && cam.mode === 'orbital' && cam.stratum.id === 'earth-moon'
      && snapshot.meta.mode === 'observer' && snapshot.meta.datasetId === 'lunation-2026-05-de441'
      ? 6 : snapshot.activeParameters?.['bodyMagnification'] ?? 1;
  }

  private async loadEarthSurface(bundle: GpuPipelineBundle, textures: TextureManager): Promise<void> {
    bundle.earthMapsRequested = true;
    let deferred = false;
    const canUpload = () => {
      const visible = this.bundle === bundle && !!this.gpuContext?.isUsable() &&
        !this.destroyed && !this.isPaused() && !isDocumentHidden();
      if (!visible) deferred = true;
      return visible;
    };
    const [day, fields, terrain] = await Promise.all([
      textures.loadTexture({ id: 'earth-blue-marble-v1', url: EARTH_DIAGRAM_MAP, sceneId: 'lunation',
        colorSpace: 'srgb', semantic: 'albedo', credit: 'NASA / Blue Marble' }, canUpload),
      textures.loadTexture({ id: 'earth-material-v1', url: EARTH_MATERIAL_MAP, sceneId: 'lunation',
        colorSpace: 'linear', semantic: 'material', credit: 'NASA / MODIS clouds and VIIRS lights' }, canUpload),
      loadTopography(4096).catch(()=>undefined),
    ]);
    if (this.bundle !== bundle) return;
    if (!canUpload() || deferred) { bundle.earthMapsRequested = false; return; }
    if (!day?.view && !fields?.view) return;
    // The shared eclipse scene keeps both lunar maps resident along with Earth's
    // albedo, material and elevation. A 2048-wide r16uint pyramid costs 5.33 MiB.
    const height = terrain && this.gpuContext
      ? uploadTopography(this.gpuContext, { width: 2048, levels: terrain.levels.slice(1) })
      : undefined;
    bundle.earthBindGroup = bundle.bindEarthSurface(
      day?.view ?? bundle.earthDay, fields?.view ?? bundle.earthMaterial, height,
    );
    if (!this.running) this.renderFrame(0);
  }

  private buildPipelinesAndGeometry(
    ctx: GpuContext,
    albedoView: GPUTextureView,
    normalHeightView: GPUTextureView,
    earthDay: GPUTextureView, earthMaterial: GPUTextureView, atmosphere: GPUTextureView, billows: GPUTextureView,
  ): GpuPipelineBundle {
    const device = ctx.device;
    const hdrFormat = ctx.capabilities.hdrFormat;
    const depthFormat = ctx.capabilities.depthFormat;
    const swapFormat = ctx.capabilities.preferredCanvasFormat;

    const linearSampler = device.createSampler({
      label: 'cosmos-linear-sampler',
      minFilter: 'linear',
      magFilter: 'linear',
      mipmapFilter: 'linear',
      addressModeU: 'clamp-to-edge',
      addressModeV: 'clamp-to-edge',
    });

    const texSampler = device.createSampler({
      label: 'cosmos-tex-sampler',
      minFilter: 'linear',
      magFilter: 'linear',
      mipmapFilter: 'linear',
      addressModeU: 'repeat',
      addressModeV: 'clamp-to-edge',
    });

    // High-density icosphere (subdivisions=4 => 5,120 uniform triangles, zero polar pinching)
    const sphere = createIcosphereMesh(4);
    const { buffer: sphereVertexBuffer } = ctx.createTrackedBuffer(
      {
        label: 'cosmos-icosphere-vb',
        size: sphere.vertices.byteLength,
        usage: BUF_VERTEX | BUF_COPY_DST,
      },
      'buffers',
      'geo:sphere-vb',
    );
    device.queue.writeBuffer(
      sphereVertexBuffer,
      0,
      sphere.vertices.buffer,
      sphere.vertices.byteOffset,
      sphere.vertices.byteLength,
    );

    const { buffer: sphereIndexBuffer } = ctx.createTrackedBuffer(
      {
        label: 'cosmos-icosphere-ib',
        size: sphere.indices.byteLength,
        usage: BUF_INDEX | BUF_COPY_DST,
      },
      'buffers',
      'geo:sphere-ib',
    );
    device.queue.writeBuffer(
      sphereIndexBuffer,
      0,
      sphere.indices.buffer,
      sphere.indices.byteOffset,
      sphere.indices.byteLength,
    );

    let lineVertexBuffer: GPUBuffer | null = null;
    let lineVertexCount = 0;
    if (this.lunarOrbitPointsM.length >= 2) {
      const orbitPoly = createOrbitPolylineGeometry(this.lunarOrbitPointsM, {
        scaleDivisor: ORBIT_BUFFER_SCALE_M,
        closed: false,
      });
      const createdLine = ctx.createTrackedBuffer(
        {
          label: 'cosmos-orbit-line-vb',
          size: orbitPoly.vertices.byteLength,
          usage: BUF_VERTEX | BUF_COPY_DST,
        },
        'buffers',
        'geo:line-vb',
      );
      lineVertexBuffer = createdLine.buffer;
      lineVertexCount = orbitPoly.vertexCount;
      device.queue.writeBuffer(
        lineVertexBuffer,
        0,
        orbitPoly.vertices.buffer,
        orbitPoly.vertices.byteOffset,
        orbitPoly.vertices.byteLength,
      );
    }

    let witnessLineVertexBuffer: GPUBuffer | null = null;
    let witnessLineVertexCount = 0;
    if (this.witnessOrbitPointsM.length >= 2) {
      const witnessPoly = createOrbitPolylineGeometry(this.witnessOrbitPointsM, {
        scaleDivisor: ORBIT_BUFFER_SCALE_M,
        color: [0.55, 0.72, 0.96, 0.45],
        closed: false,
      });
      const createdWitness = ctx.createTrackedBuffer(
        {
          label: 'cosmos-witness-orbit-line-vb',
          size: witnessPoly.vertices.byteLength,
          usage: BUF_VERTEX | BUF_COPY_DST,
        },
        'buffers',
        'geo:witness-line-vb',
      );
      witnessLineVertexBuffer = createdWitness.buffer;
      witnessLineVertexCount = witnessPoly.vertexCount;
      device.queue.writeBuffer(
        witnessLineVertexBuffer,
        0,
        witnessPoly.vertices.buffer,
        witnessPoly.vertices.byteOffset,
        witnessPoly.vertices.byteLength,
      );
    }

    // Pre-allocated shadow cone geometry buffers (zero per-frame GPU allocation)
    const { buffer: shadowConeVertexBuffer } = ctx.createTrackedBuffer(
      {
        label: 'cosmos-shadow-cone-vb',
        size: SHADOW_CONE_MAX_VERTICES * CONE_VERTEX_FLOATS * Float32Array.BYTES_PER_ELEMENT,
        usage: BUF_VERTEX | BUF_COPY_DST,
      },
      'buffers',
      'geo:shadow-cone-vb',
    );
    const { buffer: shadowConeIndexBuffer } = ctx.createTrackedBuffer(
      {
        label: 'cosmos-shadow-cone-ib',
        size: SHADOW_CONE_MAX_INDICES * Uint32Array.BYTES_PER_ELEMENT,
        usage: BUF_INDEX | BUF_COPY_DST,
      },
      'buffers',
      'geo:shadow-cone-ib',
    );
    this.lastUploadedConeKey = '';
    this.lastUploadedConeIndexCount = 0;

    // Dynamic-offset uniform buffers (256-byte aligned slots)
    const { buffer: starfieldUniformBuffer } = ctx.createTrackedBuffer(
      {
        label: 'cosmos-starfield-ub',
        size: UNIFORM_SLOT_STRIDE * 2,
        usage: BUF_UNIFORM | BUF_COPY_DST,
      },
      'buffers',
      'ub:starfield',
    );
    const { buffer: moonUniformBuffer } = ctx.createTrackedBuffer(
      {
        label: 'cosmos-moon-ub',
        size: UNIFORM_SLOT_STRIDE * 2,
        usage: BUF_UNIFORM | BUF_COPY_DST,
      },
      'buffers',
      'ub:moon',
    );
    const { buffer: sunUniformBuffer } = ctx.createTrackedBuffer(
      {
        label: 'cosmos-sun-ub',
        size: UNIFORM_SLOT_STRIDE * 2,
        usage: BUF_UNIFORM | BUF_COPY_DST,
      },
      'buffers',
      'ub:sun',
    );
    const { buffer: sunCoronaUniformBuffer } = ctx.createTrackedBuffer(
      {
        label: 'cosmos-sun-corona-ub',
        size: UNIFORM_SLOT_STRIDE * 2,
        usage: BUF_UNIFORM | BUF_COPY_DST,
      },
      'buffers',
      'ub:sun-corona',
    );
    const { buffer: earthUniformBuffer } = ctx.createTrackedBuffer(
      {
        label: 'cosmos-earth-ub',
        size: UNIFORM_SLOT_STRIDE * 2,
        usage: BUF_UNIFORM | BUF_COPY_DST,
      },
      'buffers',
      'ub:earth',
    );
    const { buffer: proxyUniformBuffer } = ctx.createTrackedBuffer(
      {
        label: 'cosmos-proxy-ub',
        size: UNIFORM_SLOT_STRIDE * MAX_PROXY_SLOTS,
        usage: BUF_UNIFORM | BUF_COPY_DST,
      },
      'buffers',
      'ub:proxy',
    );
    const { buffer: lineUniformBuffer } = ctx.createTrackedBuffer(
      {
        label: 'cosmos-line-ub',
        size: UNIFORM_SLOT_STRIDE * MAX_LINE_SLOTS,
        usage: BUF_UNIFORM | BUF_COPY_DST,
      },
      'buffers',
      'ub:line',
    );
    const { buffer: shadowConeUniformBuffer } = ctx.createTrackedBuffer(
      {
        label: 'cosmos-shadow-cone-ub',
        size: UNIFORM_SLOT_STRIDE * 2,
        usage: BUF_UNIFORM | BUF_COPY_DST,
      },
      'buffers',
      'ub:shadow-cone',
    );
    const { buffer: postUniformBuffer } = ctx.createTrackedBuffer(
      {
        label: 'cosmos-post-ub',
        size: UNIFORM_SLOT_STRIDE * 2,
        usage: BUF_UNIFORM | BUF_COPY_DST,
      },
      'buffers',
      'ub:post',
    );

    // Explicit BindGroupLayouts with dynamic uniform offsets
    const singleDynamicUbLayout = device.createBindGroupLayout({
      label: 'cosmos-single-dynamic-ub-bgl',
      entries: [
        {
          binding: 0,
          visibility: STAGE_VERTEX | STAGE_FRAGMENT,
          buffer: { type: 'uniform', hasDynamicOffset: true },
        },
      ],
    });

    const surfaceEntries: GPUBindGroupLayoutEntry[] = [
        {
          binding: 0,
          visibility: STAGE_VERTEX | STAGE_FRAGMENT,
          buffer: { type: 'uniform', hasDynamicOffset: true },
        },
        { binding: 1, visibility: STAGE_FRAGMENT, sampler: { type: 'filtering' } },
        { binding: 2, visibility: STAGE_FRAGMENT, texture: { sampleType: 'float' } },
        { binding: 3, visibility: STAGE_FRAGMENT, texture: { sampleType: 'float' } },
    ];
    const surfaceBgl = device.createBindGroupLayout({ label: 'cosmos-surface-bgl', entries: surfaceEntries });
    const earthBgl = device.createBindGroupLayout({ label: 'cosmos-earth-bgl', entries: [
      {binding:8,visibility:STAGE_FRAGMENT,texture:{sampleType:'uint'}},
      ...surfaceEntries, ...[4,5].map(binding => ({ binding, visibility:STAGE_FRAGMENT, texture:{sampleType:'float' as const} })),
    ] });

    const bloomBgl = device.createBindGroupLayout({
      label: 'cosmos-bloom-bgl',
      entries: [
        {
          binding: 0,
          visibility: STAGE_FRAGMENT,
          buffer: { type: 'uniform', hasDynamicOffset: true },
        },
        { binding: 1, visibility: STAGE_FRAGMENT, sampler: { type: 'filtering' } },
        { binding: 2, visibility: STAGE_FRAGMENT, texture: { sampleType: 'float' } },
      ],
    });

    const postBgl = device.createBindGroupLayout({
      label: 'cosmos-post-bgl',
      entries: [
        {
          binding: 0,
          visibility: STAGE_FRAGMENT,
          buffer: { type: 'uniform', hasDynamicOffset: true },
        },
        { binding: 1, visibility: STAGE_FRAGMENT, sampler: { type: 'filtering' } },
        { binding: 2, visibility: STAGE_FRAGMENT, texture: { sampleType: 'float' } },
        { binding: 3, visibility: STAGE_FRAGMENT, texture: { sampleType: 'float' } },
      ],
    });

    // Shader modules
    const starModule = device.createShaderModule({ label: 'starfield-wgsl', code: STARFIELD_WGSL });
    const moonModule = device.createShaderModule({ label: 'moon-wgsl', code: MOON_WGSL });
    const sunModule = device.createShaderModule({ label: 'sun-wgsl', code: SUN_PHOTOSPHERE_WGSL });
    const sunCoronaModule = device.createShaderModule({ label: 'sun-corona-wgsl', code: SUN_CORONA_WGSL });
    const earthModule = device.createShaderModule({ label: 'earth-wgsl', code: EARTH_WGSL });
    const proxyModule = device.createShaderModule({ label: 'proxy-wgsl', code: SCALE_PROXY_SPHERE_WGSL });
    const lineModule = device.createShaderModule({ label: 'line-wgsl', code: LINE_OVERLAY_WGSL });
    const shadowConeModule = device.createShaderModule({ label: 'shadow-cone-wgsl', code: SHADOW_CONE_WGSL });
    const bloomModule = device.createShaderModule({ label: 'bloom-wgsl', code: BLOOM_DOWNSAMPLE_WGSL });
    const postModule = device.createShaderModule({ label: 'post-wgsl', code: POSTPROCESS_COMPOSITE_WGSL });

    const singleDynamicLayout = device.createPipelineLayout({
      bindGroupLayouts: [singleDynamicUbLayout],
    });

    // Pipelines (strict Reverse-Z depthCompare: 'greater')
    const starfieldPipeline = device.createRenderPipeline({
      label: 'cosmos-starfield-pipeline',
      layout: singleDynamicLayout,
      vertex: { module: starModule, entryPoint: 'vs_main' },
      fragment: {
        module: starModule,
        entryPoint: 'fs_main',
        targets: [{ format: hdrFormat }],
      },
      primitive: { topology: 'triangle-list' },
      depthStencil: {
        format: depthFormat,
        depthWriteEnabled: false,
        depthCompare: 'always',
      },
    });

    const moonPipeline = device.createRenderPipeline({
      label: 'cosmos-moon-pipeline',
      layout: device.createPipelineLayout({ bindGroupLayouts: [surfaceBgl] }),
      vertex: {
        module: moonModule,
        entryPoint: 'vs_main',
        buffers: [SPHERE_VERTEX_BUFFER_LAYOUT],
      },
      fragment: {
        module: moonModule,
        entryPoint: 'fs_main',
        targets: [{ format: hdrFormat }],
      },
      primitive: {
        topology: 'triangle-list',
        cullMode: 'back',
        frontFace: 'ccw',
      },
      depthStencil: {
        format: depthFormat,
        depthWriteEnabled: REVERSE_Z_DEPTH_CONFIG.depthWriteEnabled,
        depthCompare: REVERSE_Z_DEPTH_CONFIG.depthCompare, // 'greater'
      },
    });

    const sunPipeline = device.createRenderPipeline({
      label: 'cosmos-sun-pipeline',
      layout: singleDynamicLayout,
      vertex: {
        module: sunModule,
        entryPoint: 'vs_main',
        buffers: [SPHERE_VERTEX_BUFFER_LAYOUT],
      },
      fragment: {
        module: sunModule,
        entryPoint: 'fs_main',
        targets: [{ format: hdrFormat }],
      },
      primitive: {
        topology: 'triangle-list',
        cullMode: 'back',
        frontFace: 'ccw',
      },
      depthStencil: {
        format: depthFormat,
        depthWriteEnabled: REVERSE_Z_DEPTH_CONFIG.depthWriteEnabled,
        depthCompare: REVERSE_Z_DEPTH_CONFIG.depthCompare, // 'greater'
      },
    });

    const sunCoronaPipeline = device.createRenderPipeline({
      label: 'cosmos-sun-corona-pipeline',
      layout: singleDynamicLayout,
      vertex: {
        module: sunCoronaModule,
        entryPoint: 'vs_main',
      },
      fragment: {
        module: sunCoronaModule,
        entryPoint: 'fs_main',
        targets: [
          {
            format: hdrFormat,
            blend: {
              color: {
                srcFactor: 'one',
                dstFactor: 'one',
                operation: 'add',
              },
              alpha: {
                srcFactor: 'one',
                dstFactor: 'one',
                operation: 'add',
              },
            },
          },
        ],
      },
      primitive: { topology: 'triangle-list' },
      depthStencil: {
        format: depthFormat,
        depthWriteEnabled: false,
        depthCompare: REVERSE_Z_DEPTH_CONFIG.depthCompare, // 'greater' -> occluded by Moon & Sun!
      },
    });

    const earthPipeline = device.createRenderPipeline({
      label: 'cosmos-earth-pipeline',
      layout: device.createPipelineLayout({ bindGroupLayouts: [earthBgl] }),
      vertex: {
        module: earthModule,
        entryPoint: 'vs_main',
        buffers: [SPHERE_VERTEX_BUFFER_LAYOUT],
      },
      fragment: {
        module: earthModule,
        entryPoint: 'fs_orbital',
        targets: [{ format: hdrFormat }],
      },
      primitive: {
        topology: 'triangle-list',
        cullMode: 'back',
        frontFace: 'ccw',
      },
      depthStencil: {
        format: depthFormat,
        depthWriteEnabled: REVERSE_Z_DEPTH_CONFIG.depthWriteEnabled,
        depthCompare: REVERSE_Z_DEPTH_CONFIG.depthCompare, // 'greater'
      },
    });

    const atmospherePipeline = device.createRenderPipeline({
      label: 'cosmos-earth-atmosphere',
      layout: device.createPipelineLayout({ bindGroupLayouts: [earthBgl] }),
      vertex: { module: earthModule, entryPoint: 'vs_atmosphere', buffers: [SPHERE_VERTEX_BUFFER_LAYOUT] },
      fragment: { module: earthModule, entryPoint: 'fs_atmosphere', targets: [{ format: hdrFormat, blend: {
        color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' }, alpha: { srcFactor: 'zero', dstFactor: 'one' },
      } }] },
      primitive: { topology: 'triangle-list', cullMode: 'back', frontFace: 'ccw' },
      depthStencil: { format: depthFormat, depthWriteEnabled: false, depthCompare: REVERSE_Z_DEPTH_CONFIG.depthCompare },
    });

    const proxyPipeline = device.createRenderPipeline({
      label: 'cosmos-proxy-pipeline',
      layout: singleDynamicLayout,
      vertex: {
        module: proxyModule,
        entryPoint: 'vs_main',
        buffers: [SPHERE_VERTEX_BUFFER_LAYOUT],
      },
      fragment: {
        module: proxyModule,
        entryPoint: 'fs_main',
        targets: [{ format: hdrFormat }],
      },
      primitive: {
        topology: 'triangle-list',
        cullMode: 'back',
        frontFace: 'ccw',
      },
      depthStencil: {
        format: depthFormat,
        depthWriteEnabled: REVERSE_Z_DEPTH_CONFIG.depthWriteEnabled,
        depthCompare: REVERSE_Z_DEPTH_CONFIG.depthCompare, // 'greater'
      },
    });

    const linePipeline = device.createRenderPipeline({
      label: 'cosmos-line-pipeline',
      layout: singleDynamicLayout,
      vertex: {
        module: lineModule,
        entryPoint: 'vs_main',
        buffers: [LINE_VERTEX_BUFFER_LAYOUT],
      },
      fragment: {
        module: lineModule,
        entryPoint: 'fs_main',
        targets: [
          {
            format: hdrFormat,
            blend: {
              color: {
                srcFactor: 'src-alpha',
                dstFactor: 'one-minus-src-alpha',
                operation: 'add',
              },
              alpha: {
                srcFactor: 'one',
                dstFactor: 'one-minus-src-alpha',
                operation: 'add',
              },
            },
          },
        ],
      },
      primitive: { topology: 'line-list' },
      depthStencil: {
        format: depthFormat,
        depthWriteEnabled: false,
        depthCompare: REVERSE_Z_DEPTH_CONFIG.depthCompare, // 'greater'
      },
    });

    const shadowConePipeline = device.createRenderPipeline({
      label: 'cosmos-shadow-cone-pipeline',
      layout: singleDynamicLayout,
      vertex: {
        module: shadowConeModule,
        entryPoint: 'vs_main',
        buffers: [CONE_VERTEX_BUFFER_LAYOUT],
      },
      fragment: {
        module: shadowConeModule,
        entryPoint: 'fs_main',
        targets: [
          {
            format: hdrFormat,
            blend: {
              color: {
                srcFactor: 'src-alpha',
                dstFactor: 'one-minus-src-alpha',
                operation: 'add',
              },
              alpha: {
                srcFactor: 'one',
                dstFactor: 'one-minus-src-alpha',
                operation: 'add',
              },
            },
          },
        ],
      },
      primitive: {
        topology: 'triangle-list',
        cullMode: 'none',
      },
      depthStencil: {
        format: depthFormat,
        depthWriteEnabled: false,
        depthCompare: REVERSE_Z_DEPTH_CONFIG.depthCompare, // 'greater'
      },
    });

    const bloomPipeline = device.createRenderPipeline({
      label: 'cosmos-bloom-pipeline',
      layout: device.createPipelineLayout({ bindGroupLayouts: [bloomBgl] }),
      vertex: { module: bloomModule, entryPoint: 'vs_main' },
      fragment: {
        module: bloomModule,
        entryPoint: 'fs_main',
        targets: [{ format: hdrFormat }],
      },
      primitive: { topology: 'triangle-list' },
    });

    const postPipeline = device.createRenderPipeline({
      label: 'cosmos-post-pipeline',
      layout: device.createPipelineLayout({ bindGroupLayouts: [postBgl] }),
      vertex: { module: postModule, entryPoint: 'vs_main' },
      fragment: {
        module: postModule,
        entryPoint: 'fs_main',
        targets: [{ format: swapFormat }],
      },
      primitive: { topology: 'triangle-list' },
    });

    // Static BindGroups (dynamic offsets choose view/proxy slot at draw time)
    const starfieldBindGroup = device.createBindGroup({
      layout: singleDynamicUbLayout,
      entries: [
        {
          binding: 0,
          resource: { buffer: starfieldUniformBuffer, offset: 0, size: STARFIELD_UNIFORM_BYTES },
        },
      ],
    });

    const bindMoonSurface = (color: GPUTextureView, relief: GPUTextureView) => device.createBindGroup({
      layout: surfaceBgl,
      entries: [
        {
          binding: 0,
          resource: { buffer: moonUniformBuffer, offset: 0, size: MOON_UNIFORM_BYTES },
        },
        { binding: 1, resource: texSampler },
        { binding: 2, resource: color },
        { binding: 3, resource: relief },
      ],
    });

    const sunBindGroup = device.createBindGroup({
      layout: singleDynamicUbLayout,
      entries: [
        {
          binding: 0,
          resource: { buffer: sunUniformBuffer, offset: 0, size: SUN_UNIFORM_BYTES },
        },
      ],
    });

    const sunCoronaBindGroup = device.createBindGroup({
      layout: singleDynamicUbLayout,
      entries: [
        {
          binding: 0,
          resource: { buffer: sunCoronaUniformBuffer, offset: 0, size: SUN_CORONA_UNIFORM_BYTES },
        },
      ],
    });

    const flatTerrain=uploadTopography(ctx);
    const bindEarthSurface = (day: GPUTextureView, fields: GPUTextureView, terrain=flatTerrain) => device.createBindGroup({
      layout: earthBgl,
      entries: [
        {
          binding: 0,
          resource: { buffer: earthUniformBuffer, offset: 0, size: EARTH_UNIFORM_BYTES },
        },
        { binding: 1, resource: texSampler },
        { binding: 2, resource: day },
        { binding: 3, resource: fields },
        { binding: 4, resource: atmosphere }, { binding: 5, resource: billows }, {binding:8,resource:terrain},
      ],
    });

    const proxyBindGroup = device.createBindGroup({
      layout: singleDynamicUbLayout,
      entries: [
        {
          binding: 0,
          resource: { buffer: proxyUniformBuffer, offset: 0, size: SCALE_PROXY_UNIFORM_BYTES },
        },
      ],
    });

    const lineBindGroup = device.createBindGroup({
      layout: singleDynamicUbLayout,
      entries: [
        {
          binding: 0,
          resource: { buffer: lineUniformBuffer, offset: 0, size: LINE_OVERLAY_UNIFORM_BYTES },
        },
      ],
    });

    const shadowConeBindGroup = device.createBindGroup({
      layout: singleDynamicUbLayout,
      entries: [
        {
          binding: 0,
          resource: { buffer: shadowConeUniformBuffer, offset: 0, size: SHADOW_CONE_UNIFORM_BYTES },
        },
      ],
    });

    return {
      starfieldPipeline,
      moonPipeline,
      sunPipeline,
      sunCoronaPipeline,
      earthPipeline,
      atmospherePipeline,
      proxyPipeline,
      linePipeline,
      shadowConePipeline,
      bloomPipeline,
      postPipeline,
      linearSampler,
      texSampler,
      sphereVertexBuffer,
      sphereIndexBuffer,
      sphereIndexCount: sphere.indexCount,
      lineVertexBuffer,
      lineVertexCount,
      witnessLineVertexBuffer,
      witnessLineVertexCount,
      shadowConeVertexBuffer,
      shadowConeIndexBuffer,
      starfieldUniformBuffer,
      moonUniformBuffer,
      sunUniformBuffer,
      sunCoronaUniformBuffer,
      earthUniformBuffer,
      proxyUniformBuffer,
      lineUniformBuffer,
      shadowConeUniformBuffer,
      postUniformBuffer,
      starfieldBindGroup,
      moonBindGroup: bindMoonSurface(albedoView, normalHeightView),
      bindMoonSurface,
      surfaceRequested: false,
      sunBindGroup,
      sunCoronaBindGroup,
      earthBindGroup: bindEarthSurface(earthDay, earthMaterial),
      bindEarthSurface, earthDay, earthMaterial, earthMapsRequested: false,
      proxyBindGroup,
      lineBindGroup,
      shadowConeBindGroup,
      bloomBindGroupLayout: bloomBgl,
      postBindGroupLayout: postBgl,
    };
  }

  private ensureMainTargets(): ViewportRenderTargets | null {
    const dims = this.measureCanvas(this.mainCanvas);
    if (
      this.mainTargets &&
      this.mainTargets.width === dims.width &&
      this.mainTargets.height === dims.height
    ) {
      return this.mainTargets;
    }
    this.destroyViewportTargets(this.mainTargets);
    this.mainTargets = this.createViewportTargets(
      'main',
      dims.width,
      dims.height,
      'hdrTargets',
      'depth',
    );
    return this.mainTargets;
  }

  private ensurePipTargets(): ViewportRenderTargets | null {
    if (!this.pipCanvas) return null;
    const dims = this.measureCanvas(this.pipCanvas);
    if (
      this.pipTargets &&
      this.pipTargets.width === dims.width &&
      this.pipTargets.height === dims.height
    ) {
      return this.pipTargets;
    }
    this.destroyViewportTargets(this.pipTargets);
    this.pipTargets = this.createViewportTargets(
      'pip',
      dims.width,
      dims.height,
      'secondView',
      'secondView',
    );
    return this.pipTargets;
  }

  private createViewportTargets(
    prefix: string,
    width: number,
    height: number,
    hdrCategory: GpuResourceCategory,
    depthCategory: GpuResourceCategory,
  ): ViewportRenderTargets | null {
    if (!this.gpuContext || !this.gpuContext.isUsable() || !this.bundle) return null;

    const maxDim = this.gpuContext.capabilities.maxTextureDimension2D;
    const w = Math.max(1, Math.min(maxDim, Math.floor(width)));
    const h = Math.max(1, Math.min(maxDim, Math.floor(height)));
    const bw = Math.max(1, Math.floor(w / 2));
    const bh = Math.max(1, Math.floor(h / 2));

    const hdrTexId = `rt:${prefix}:hdr`;
    const bloomTexId = `rt:${prefix}:bloom`;
    const depthTexId = `rt:${prefix}:depth`;

    const hdr = this.gpuContext.createTrackedTexture(
      {
        label: `cosmos-${prefix}-hdr`,
        size: { width: w, height: h, depthOrArrayLayers: 1 },
        format: this.gpuContext.capabilities.hdrFormat,
        usage: TEX_RENDER | TEX_BINDING,
      },
      hdrCategory,
      hdrTexId,
    );

    const bloom = this.gpuContext.createTrackedTexture(
      {
        label: `cosmos-${prefix}-bloom`,
        size: { width: bw, height: bh, depthOrArrayLayers: 1 },
        format: this.gpuContext.capabilities.hdrFormat,
        usage: TEX_RENDER | TEX_BINDING,
      },
      hdrCategory,
      bloomTexId,
    );

    const depth = this.gpuContext.createTrackedTexture(
      {
        label: `cosmos-${prefix}-depth`,
        size: { width: w, height: h, depthOrArrayLayers: 1 },
        format: this.gpuContext.capabilities.depthFormat,
        usage: TEX_RENDER,
      },
      depthCategory,
      depthTexId,
    );

    const hdrView = hdr.texture.createView();
    const bloomView = bloom.texture.createView();
    const depthView = depth.texture.createView();

    const device = this.gpuContext.device;
    const bloomBindGroup = device.createBindGroup({
      layout: this.bundle.bloomBindGroupLayout,
      entries: [
        {
          binding: 0,
          resource: {
            buffer: this.bundle.postUniformBuffer,
            offset: 0,
            size: POSTPROCESS_UNIFORM_BYTES,
          },
        },
        { binding: 1, resource: this.bundle.linearSampler },
        { binding: 2, resource: hdrView },
      ],
    });

    const postBindGroup = device.createBindGroup({
      layout: this.bundle.postBindGroupLayout,
      entries: [
        {
          binding: 0,
          resource: {
            buffer: this.bundle.postUniformBuffer,
            offset: 0,
            size: POSTPROCESS_UNIFORM_BYTES,
          },
        },
        { binding: 1, resource: this.bundle.linearSampler },
        { binding: 2, resource: hdrView },
        { binding: 3, resource: bloomView },
      ],
    });

    return {
      width: w,
      height: h,
      bloomWidth: bw,
      bloomHeight: bh,
      hdrTexId,
      bloomTexId,
      depthTexId,
      hdrTexture: hdr.texture,
      hdrView,
      bloomTexture: bloom.texture,
      bloomView,
      depthTexture: depth.texture,
      depthView,
      bloomBindGroup,
      postBindGroup,
    };
  }

  private destroyViewportTargets(targets: ViewportRenderTargets | null): void {
    if (!targets || !this.gpuContext) return;
    this.gpuContext.destroyResource(targets.hdrTexId);
    this.gpuContext.destroyResource(targets.bloomTexId);
    this.gpuContext.destroyResource(targets.depthTexId);
  }

  private measureCanvas(canvas: HTMLCanvasElement): { width: number; height: number } {
    const dpr = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1;
    const maxDim = this.gpuContext?.capabilities.maxTextureDimension2D ?? 8192;
    const rawWidth =
      canvas.clientWidth > 0
        ? Math.round(canvas.clientWidth * dpr)
        : Math.round(canvas.width || 640);
    const rawHeight =
      canvas.clientHeight > 0
        ? Math.round(canvas.clientHeight * dpr)
        : Math.round(canvas.height || 360);
    const width = Math.max(1, Math.min(maxDim, rawWidth));
    const height = Math.max(1, Math.min(maxDim, rawHeight));
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    return { width, height };
  }

  private teardownGpuResourcesOnly(): void {
    this.stopLoop();
    if (this.textureManager) {
      this.textureManager.destroy();
      this.textureManager = null;
    }
    this.mainTargets = null;
    this.pipTargets = null;
    this.bundle = null;
    this.mainCanvasContext = null;
    this.pipCanvasContext = null;
    this.lastUploadedConeKey = '';
    this.lastUploadedConeIndexCount = 0;
    if (this.gpuContext) {
      this.gpuContext.destroy();
      this.gpuContext = null;
    }
  }

  private reportInitFailure(failure: GpuInitFailure): void {
    this.updateStatus({
      mode: '2d',
      gpuReady: false,
      gpuError: failure.message,
      deviceLost: false,
    });
  }

  private uploadOrbitLineBuffer(ctx: GpuContext, bundle: GpuPipelineBundle): void {
    ctx.destroyResource('geo:line-vb');
    if (this.lunarOrbitPointsM.length < 2) {
      bundle.lineVertexBuffer = null;
      bundle.lineVertexCount = 0;
      return;
    }
    const orbitPoly = createOrbitPolylineGeometry(this.lunarOrbitPointsM, {
      scaleDivisor: ORBIT_BUFFER_SCALE_M,
      closed: false,
    });
    const createdLine = ctx.createTrackedBuffer(
      {
        label: 'cosmos-orbit-line-vb',
        size: orbitPoly.vertices.byteLength,
        usage: BUF_VERTEX | BUF_COPY_DST,
      },
      'buffers',
      'geo:line-vb',
    );
    ctx.device.queue.writeBuffer(
      createdLine.buffer,
      0,
      orbitPoly.vertices.buffer,
      orbitPoly.vertices.byteOffset,
      orbitPoly.vertices.byteLength,
    );
    bundle.lineVertexBuffer = createdLine.buffer;
    bundle.lineVertexCount = orbitPoly.vertexCount;
  }

  private uploadWitnessOrbitLineBuffer(ctx: GpuContext, bundle: GpuPipelineBundle): void {
    ctx.destroyResource('geo:witness-line-vb');
    if (this.witnessOrbitPointsM.length < 2) {
      bundle.witnessLineVertexBuffer = null;
      bundle.witnessLineVertexCount = 0;
      return;
    }
    const witnessPoly = createOrbitPolylineGeometry(this.witnessOrbitPointsM, {
      scaleDivisor: ORBIT_BUFFER_SCALE_M,
      color: [0.55, 0.72, 0.96, 0.45],
      closed: false,
    });
    const createdWitness = ctx.createTrackedBuffer(
      {
        label: 'cosmos-witness-orbit-line-vb',
        size: witnessPoly.vertices.byteLength,
        usage: BUF_VERTEX | BUF_COPY_DST,
      },
      'buffers',
      'geo:witness-line-vb',
    );
    ctx.device.queue.writeBuffer(
      createdWitness.buffer,
      0,
      witnessPoly.vertices.buffer,
      witnessPoly.vertices.byteOffset,
      witnessPoly.vertices.byteLength,
    );
    bundle.witnessLineVertexBuffer = createdWitness.buffer;
    bundle.witnessLineVertexCount = witnessPoly.vertexCount;
  }

  private updateStatus(next: RendererBackendStatus): void {
    this.status = next;
    this.onStatusChange?.({ ...next });
  }
}

/**
 * Computes the presentation-only visual radius multiplier for a body in 3D rendering.
 *
 * - Strictly `1.0` in `'earth-surface'` (topocentric Earth view / PiP) and `'moon-flyby'`
 *   so apparent angular diameters, horizon clipping, and 10 km flyby altitudes are NEVER distorted.
 * - In `'orbital'` views, applies `bodyMagnification` (clamped to `[1, 20]`) while ensuring
 *   the magnified sphere never swallows the camera (`<= 0.65 * distanceToBodyM / physicalRadiusM`).
 * - Physical `body.radiusM` and all physical observables remain strictly unchanged.
 */
export function computeVisualBodyMagnification(
  cameraMode: CameraMode,
  rawMagnification: number,
  distanceToBodyM: number,
  physicalRadiusM: number,
): number {
  if (cameraMode !== 'orbital') return 1.0;
  if (!Number.isFinite(rawMagnification) || rawMagnification <= 1) return 1.0;
  const clamped = Math.min(20, rawMagnification);
  if (!(physicalRadiusM > 0) || !Number.isFinite(distanceToBodyM)) return clamped;
  const maxSafeMag = Math.max(1.0, (distanceToBodyM * 0.65) / physicalRadiusM);
  return Math.min(clamped, maxSafeMag);
}

function clampPipFovDeg(fovDeg: number): number {
  if (!Number.isFinite(fovDeg)) return DEFAULT_PIP_FOV_DEG;
  return Math.max(0.4, Math.min(45, fovDeg));
}


function isDocumentHidden(): boolean {
  if (typeof document === 'undefined') return false;
  return Boolean(document.hidden || document.visibilityState === 'hidden');
}

export type { BodyId, SkyTargetBody };
