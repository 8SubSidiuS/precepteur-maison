/// <reference types="@webgpu/types" />

/**
 * Progressive Texture Manager & Procedural GPU Fallback for Observatoire cosmique.
 *
 * - Explicit sRGB (`rgba8unorm-srgb`) vs linear data (`rgba8unorm`) encoding
 * - VRAM budget enforcement with scene-priority LRU eviction
 * - Strict cancellation of stale loads on scene change, profile switch, or destroy
 * - Immediate procedural Moon regolith fallback textures (albedo sRGB + normal/height linear)
 *   so missing/offline external maps still render a realistic Moon with zero stall
 * - Mipmap chain generation & exact VRAM byte accounting via GpuResourceTracker
 */

import {
  computeMipLevelCount,
  computeTextureBytes,
  type GpuContext,
  type GpuResourceTracker,
} from './gpu-context';

export type TextureColorSpace = 'srgb' | 'linear';
export type TextureSemantic = 'albedo' | 'normal' | 'height' | 'emission' | 'radar' | 'optics' | 'material';

export interface TextureDescriptorMeta {
  id: string;
  url: string;
  sceneId: string;
  colorSpace: TextureColorSpace;
  semantic: TextureSemantic;
  /** Optional provenance metadata for auditability */
  credit?: string;
  license?: string;
  generateMipmaps?: boolean;
}

export interface ManagedTextureEntry {
  id: string;
  sceneId: string;
  colorSpace: TextureColorSpace;
  semantic: TextureSemantic;
  format: GPUTextureFormat;
  width: number;
  height: number;
  mipLevelCount: number;
  bytes: number;
  isProceduralFallback: boolean;
  lastUsedTick: number;
  texture: GPUTexture | null;
  view: GPUTextureView | null;
}

export interface DecodedTexturePayload {
  width: number;
  height: number;
  /** Either an ImageBitmap (browser) or raw RGBA8 byte array (Node / procedural). */
  source: ImageBitmap | Uint8Array;
}

export type TextureFetcher = (
  url: string,
  signal: AbortSignal,
) => Promise<DecodedTexturePayload>;

export interface TextureManagerOptions {
  /** Maximum VRAM bytes allowed for cached textures. Default: 64 MiB. */
  maxBudgetBytes?: number;
  /** Optional custom fetcher for deterministic testing in Node/Vitest. */
  fetcher?: TextureFetcher;
}

export function gpuFormatForColorSpace(colorSpace: TextureColorSpace): GPUTextureFormat {
  return colorSpace === 'srgb' ? 'rgba8unorm-srgb' : 'rgba8unorm';
}

export interface ProceduralLunarFeature {
  readonly id: string;
  /** Strictly unit-length selenographic Z-up direction (`+X` sub-Earth, `+Y` East, `+Z` North). */
  readonly dir: readonly [number, number, number];
  readonly angularRadiusRad: number;
  readonly depth: number;
}

function normalizeUnit3(x: number, y: number, z: number): readonly [number, number, number] {
  const len = Math.hypot(x, y, z) || 1;
  return [x / len, y / len, z / len];
}

/**
 * Normalized procedural lunar reference landmark near the sub-Earth prime meridian
 * (Sinus Medii region). Exported so tests can verify its unit norm and presence
 * directly in the generated albedo & normal/height RGBA buffers.
 */
export const PROCEDURAL_MOON_REFERENCE_LANDMARK: ProceduralLunarFeature = {
  id: 'sinus-medii-reference',
  dir: normalizeUnit3(0.99, 0.04, 0.06),
  angularRadiusRad: 0.08,
  depth: 0.22,
};

const PROCEDURAL_MOON_MARIA: readonly ProceduralLunarFeature[] = [
  { id: 'mare-imbrium', dir: normalizeUnit3(0.78, -0.25, 0.57), angularRadiusRad: 0.44, depth: 0.38 },
  { id: 'mare-serenitatis', dir: normalizeUnit3(0.84, 0.27, 0.47), angularRadiusRad: 0.34, depth: 0.34 },
  { id: 'mare-tranquillitatis', dir: normalizeUnit3(0.83, 0.53, 0.15), angularRadiusRad: 0.36, depth: 0.33 },
  { id: 'oceanus-procellarum', dir: normalizeUnit3(0.64, -0.74, 0.21), angularRadiusRad: 0.46, depth: 0.32 },
  { id: 'mare-crisium', dir: normalizeUnit3(0.54, 0.80, 0.27), angularRadiusRad: 0.22, depth: 0.30 },
  { id: 'south-pole-aitken', dir: normalizeUnit3(-0.55, -0.45, -0.70), angularRadiusRad: 0.45, depth: 0.22 },
];

const PROCEDURAL_MOON_CRATERS: readonly ProceduralLunarFeature[] = [
  { id: 'tycho', dir: normalizeUnit3(0.71, -0.14, -0.69), angularRadiusRad: 0.13, depth: 0.30 },
  { id: 'copernicus', dir: normalizeUnit3(0.92, -0.34, 0.17), angularRadiusRad: 0.11, depth: 0.26 },
  PROCEDURAL_MOON_REFERENCE_LANDMARK,
  { id: 'kepler', dir: normalizeUnit3(0.81, -0.57, 0.14), angularRadiusRad: 0.09, depth: 0.18 },
  { id: 'far-side-north', dir: normalizeUnit3(-0.81, 0.34, 0.48), angularRadiusRad: 0.15, depth: 0.22 },
  { id: 'far-side-south', dir: normalizeUnit3(-0.31, -0.78, -0.54), angularRadiusRad: 0.13, depth: 0.21 },
];

/**
 * Generates deterministic procedural lunar regolith albedo (sRGB RGBA8) and
 * micro-relief normal/height (linear RGBA8) textures so the Moon renders
 * immediately offline or before optional HD maps finish loading.
 */
export function generateProceduralMoonTextures(
  width = 256,
  height = 128,
): {
  albedoSrgb: Uint8Array;
  normalHeightLinear: Uint8Array;
  width: number;
  height: number;
} {
  const albedoSrgb = new Uint8Array(width * height * 4);
  const normalHeightLinear = new Uint8Array(width * height * 4);
  const heights = new Float32Array(width * height);

  for (let y = 0; y < height; y++) {
    const v = (y + 0.5) / height;
    const lat = (0.5 - v) * Math.PI;
    const cosLat = Math.cos(lat);
    const sinLat = Math.sin(lat);

    for (let x = 0; x < width; x++) {
      const u = (x + 0.5) / width;
      const lon = (u - 0.5) * Math.PI * 2;
      // Selenographic Z-up unit direction matching createIcosphereMesh
      const dx = cosLat * Math.cos(lon);
      const dy = cosLat * Math.sin(lon);
      const dz = sinLat;

      // Multi-octave 3D trigonometric hash fBM (zero polar seam)
      const fbm =
        0.50 * valueNoise3D(dx * 5.3, dy * 5.3, dz * 5.3) +
        0.28 * valueNoise3D(dx * 11.7 + 13.1, dy * 11.7 + 7.4, dz * 11.7 + 2.9) +
        0.15 * valueNoise3D(dx * 24.3 + 4.7, dy * 24.3 + 19.2, dz * 24.3 + 11.8) +
        0.07 * valueNoise3D(dx * 49.1 + 9.2, dy * 49.1 + 3.1, dz * 49.1 + 27.5);

      let mariaFactor = 0;
      for (const m of PROCEDURAL_MOON_MARIA) {
        const [mx, my, mz] = m.dir;
        const dot = Math.max(-1, Math.min(1, dx * mx + dy * my + dz * mz));
        const ang = Math.acos(dot);
        if (ang < m.angularRadiusRad) {
          const t = 1 - ang / m.angularRadiusRad;
          mariaFactor = Math.max(mariaFactor, t * t * (3 - 2 * t) * m.depth);
        }
      }

      let craterRelief = 0;
      let ejecta = 0;
      for (const c of PROCEDURAL_MOON_CRATERS) {
        const [cx, cy, cz] = c.dir;
        const dot = Math.max(-1, Math.min(1, dx * cx + dy * cy + dz * cz));
        const ang = Math.acos(dot);
        const q = ang / c.angularRadiusRad;
        if (q < 1.0) {
          // Parabolic crater bowl
          craterRelief -= (1 - q * q) * c.depth;
        } else if (q < 1.45) {
          // Raised crater rim
          const rimT = 1 - (q - 1.0) / 0.45;
          craterRelief += rimT * rimT * c.depth * 0.35;
          ejecta = Math.max(ejecta, rimT * 0.16);
        }
      }

      const hVal = Math.max(0, Math.min(1, 0.55 + (fbm - 0.5) * 0.32 - mariaFactor * 0.45 + craterRelief));
      heights[y * width + x] = hVal;

      // Realistic lunar geometric albedo (~0.07 in maria, ~0.16 in highlands) encoded in sRGB
      const linearAlbedo = Math.max(
        0.045,
        Math.min(0.28, 0.145 + (fbm - 0.5) * 0.045 - mariaFactor * 0.19 + ejecta * 0.08),
      );
      // Slight warm-neutral lunar tint (regolith is subtly brownish-grey)
      const rLin = linearAlbedo * 1.03;
      const gLin = linearAlbedo * 1.00;
      const bLin = linearAlbedo * 0.95;

      const idx = (y * width + x) * 4;
      albedoSrgb[idx] = linearToSrgbByte(rLin);
      albedoSrgb[idx + 1] = linearToSrgbByte(gLin);
      albedoSrgb[idx + 2] = linearToSrgbByte(bLin);
      albedoSrgb[idx + 3] = 255;
    }
  }

  // Derive tangent-space normals from height field
  for (let y = 0; y < height; y++) {
    const yPrev = Math.max(0, y - 1);
    const yNext = Math.min(height - 1, y + 1);
    for (let x = 0; x < width; x++) {
      const xPrev = (x - 1 + width) % width;
      const xNext = (x + 1) % width;

      const dhdx = (heights[y * width + xNext] - heights[y * width + xPrev]) * 2.2;
      const dhdy = (heights[yNext * width + x] - heights[yPrev * width + x]) * 2.2;
      const len = Math.hypot(-dhdx, -dhdy, 1.0) || 1.0;
      const nx = -dhdx / len;
      const ny = -dhdy / len;
      const nz = 1.0 / len;

      const idx = (y * width + x) * 4;
      normalHeightLinear[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      normalHeightLinear[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      normalHeightLinear[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      normalHeightLinear[idx + 3] = Math.round(heights[y * width + x] * 255);
    }
  }

  return { albedoSrgb, normalHeightLinear, width, height };
}

/**
 * Manages GPU texture lifecycle, VRAM budget, scene-priority eviction, and stale load cancellation.
 * Works both with a live `GpuContext` and in headless/Node test mode (using a `GpuResourceTracker`).
 */
export class TextureManager {
  readonly maxBudgetBytes: number;
  private readonly gpuContext: GpuContext | null;
  private readonly tracker: GpuResourceTracker;
  private readonly fetcher: TextureFetcher;

  private activeSceneId = 'lunation';
  private generation = 0;
  private accessTick = 0;
  private destroyed = false;

  private readonly entries = new Map<string, ManagedTextureEntry>();
  private readonly inFlight = new Map<string, { generation: number; controller: AbortController }>();
  private readonly mipmapPipelines = new Map<GPUTextureFormat, GPURenderPipeline>();
  private mipmapShaderModule: GPUShaderModule | null = null;
  private mipmapSampler: GPUSampler | null = null;

  constructor(
    gpuContextOrTracker: GpuContext | GpuResourceTracker,
    options: TextureManagerOptions = {},
  ) {
    this.maxBudgetBytes = options.maxBudgetBytes ?? 64 * 1024 * 1024;
    if ('device' in gpuContextOrTracker) {
      this.gpuContext = gpuContextOrTracker;
      this.tracker = gpuContextOrTracker.tracker;
    } else {
      this.gpuContext = null;
      this.tracker = gpuContextOrTracker;
    }
    this.fetcher = options.fetcher ?? defaultBrowserTextureFetcher;
  }

  getActiveSceneId(): string {
    return this.activeSceneId;
  }

  getGeneration(): number {
    return this.generation;
  }

  getUsedBytes(): number {
    return this.tracker.getCategoryBytes('textures');
  }

  getEntry(id: string): ManagedTextureEntry | undefined {
    const entry = this.entries.get(id);
    if (entry) {
      entry.lastUsedTick = ++this.accessTick;
    }
    return entry;
  }

  hasEntry(id: string): boolean {
    return this.entries.has(id);
  }

  getInFlightCount(): number {
    return this.inFlight.size;
  }

  /**
   * Switches the active scene, increments generation, and cancels all pending loads
   * belonging to previous scenes so stale responses can never pollute the cache.
   */
  setActiveScene(sceneId: string): void {
    if (sceneId === this.activeSceneId) return;
    this.activeSceneId = sceneId;
    this.cancelAllPendingLoads();
  }

  /**
   * Cancels all in-flight asynchronous texture loads (e.g. on scene change or profile switch).
   */
  cancelAllPendingLoads(): void {
    this.generation += 1;
    for (const pending of this.inFlight.values()) {
      pending.controller.abort();
    }
    this.inFlight.clear();
  }

  /**
   * Registers immediate procedural fallback textures (Moon albedo sRGB + normal/height linear).
   * Always succeeds synchronously without network access.
   */
  registerProceduralMoonFallback(
    sceneId = this.activeSceneId,
    width = 256,
    height = 128,
  ): { albedo: ManagedTextureEntry; normalHeight: ManagedTextureEntry } {
    const { albedoSrgb, normalHeightLinear } = generateProceduralMoonTextures(width, height);
    const albedo = this.uploadRawRgba8(
      {
        id: 'moon-albedo-fallback',
        url: 'procedural://moon-albedo',
        sceneId,
        colorSpace: 'srgb',
        semantic: 'albedo',
        generateMipmaps: true,
      },
      width,
      height,
      albedoSrgb,
      true,
    );
    const normalHeight = this.uploadRawRgba8(
      {
        id: 'moon-normal-fallback',
        url: 'procedural://moon-normal',
        sceneId,
        colorSpace: 'linear',
        semantic: 'normal',
        generateMipmaps: true,
      },
      width,
      height,
      normalHeightLinear,
      true,
    );
    return { albedo, normalHeight };
  }

  /**
   * Progressively loads an external verified texture.
   * - Returns `null` if cancelled/stale (scene changed, profile switched, or destroyed)
   *   or if the fetch fails (caller seamlessly keeps procedural fallback).
   * - Enforces VRAM budget by evicting lower-priority LRU entries first.
   */
  async loadTexture(meta: TextureDescriptorMeta, canUpload?: () => boolean): Promise<ManagedTextureEntry | null> {
    if (this.destroyed) return null;

    const existing = this.entries.get(meta.id);
    if (existing && !existing.isProceduralFallback) {
      existing.lastUsedTick = ++this.accessTick;
      return existing;
    }

    // Cancel any older load for the same ID
    const prevPending = this.inFlight.get(meta.id);
    if (prevPending) {
      prevPending.controller.abort();
      this.inFlight.delete(meta.id);
    }

    const loadGeneration = this.generation;
    const expectedScene = meta.sceneId;
    const controller = new AbortController();
    this.inFlight.set(meta.id, { generation: loadGeneration, controller });

    try {
      const decoded = await this.fetcher(meta.url, controller.signal);

      // Strict stale-load guard: drop immediately if scene/profile changed, aborted, or destroyed
      if (
        this.destroyed ||
        controller.signal.aborted ||
        loadGeneration !== this.generation ||
        expectedScene !== this.activeSceneId ||
        (canUpload && !canUpload())
      ) {
        if ('close' in decoded.source && typeof decoded.source.close === 'function') {
          decoded.source.close();
        }
        return null;
      }

      const entry = this.commitDecodedTexture(meta, decoded, false);
      if ('close' in decoded.source && typeof decoded.source.close === 'function') {
        decoded.source.close();
      }
      return entry;
    } catch {
      return null;
    } finally {
      const current = this.inFlight.get(meta.id);
      if (current && current.controller === controller) {
        this.inFlight.delete(meta.id);
      }
    }
  }

  uploadRawRgba8(
    meta: TextureDescriptorMeta,
    width: number,
    height: number,
    data: Uint8Array,
    isProceduralFallback = false,
  ): ManagedTextureEntry {
    return this.commitDecodedTexture(
      meta,
      { width, height, source: data },
      isProceduralFallback,
    );
  }

  evict(id: string): boolean {
    const existing = this.entries.get(id);
    if (!existing) return false;
    if (this.gpuContext) {
      this.gpuContext.destroyResource(`texmgr:${id}`);
    } else {
      this.tracker.release(`texmgr:${id}`);
    }
    this.entries.delete(id);
    return true;
  }

  destroy(): void {
    this.destroyed = true;
    this.cancelAllPendingLoads();
    for (const id of Array.from(this.entries.keys())) {
      this.evict(id);
    }
    this.mipmapPipelines.clear();
    this.mipmapShaderModule = null;
    this.mipmapSampler = null;
  }

  private commitDecodedTexture(
    meta: TextureDescriptorMeta,
    decoded: DecodedTexturePayload,
    isProceduralFallback: boolean,
  ): ManagedTextureEntry {
    const format = gpuFormatForColorSpace(meta.colorSpace);
    const wantMips = meta.generateMipmaps ?? true;
    const mipLevelCount = wantMips
      ? computeMipLevelCount(decoded.width, decoded.height)
      : 1;
    const requiredBytes = computeTextureBytes(decoded.width, decoded.height, 4, mipLevelCount);

    // Free previous entry with same id first
    if (this.entries.has(meta.id)) {
      this.evict(meta.id);
    }

    // Evict LRU entries until we fit within maxBudgetBytes (prefer evicting non-active scenes first)
    this.ensureBudget(requiredBytes, meta.sceneId);

    let gpuTexture: GPUTexture | null = null;
    let gpuView: GPUTextureView | null = null;

    if (this.gpuContext && this.gpuContext.isUsable()) {
      const texBinding =
        typeof GPUTextureUsage !== 'undefined' ? GPUTextureUsage.TEXTURE_BINDING : 0x04;
      const copyDst =
        typeof GPUTextureUsage !== 'undefined' ? GPUTextureUsage.COPY_DST : 0x02;
      const renderAttachment =
        typeof GPUTextureUsage !== 'undefined' ? GPUTextureUsage.RENDER_ATTACHMENT : 0x10;
      const usage = texBinding | copyDst | (mipLevelCount > 1 ? renderAttachment : 0);

      const created = this.gpuContext.createTrackedTexture(
        {
          label: `cosmos-tex-${meta.id}`,
          size: { width: decoded.width, height: decoded.height, depthOrArrayLayers: 1 },
          format,
          mipLevelCount,
          usage,
        },
        'textures',
        `texmgr:${meta.id}`,
      );
      gpuTexture = created.texture;

      if (decoded.source instanceof Uint8Array) {
        // Upload full CPU box-filtered mipmap pyramid via queue.writeTexture
        // so procedural fallback initialization performs ZERO GPUQueue.submit calls
        // (essential for 0 GPU submits when mounted in hidden tab or 2D mode).
        let levelData = decoded.source;
        let levelW = decoded.width;
        let levelH = decoded.height;
        for (let level = 0; level < mipLevelCount; level++) {
          this.gpuContext.device.queue.writeTexture(
            { texture: gpuTexture, mipLevel: level },
            levelData.buffer,
            {
              offset: levelData.byteOffset,
              bytesPerRow: levelW * 4,
              rowsPerImage: levelH,
            },
            { width: levelW, height: levelH, depthOrArrayLayers: 1 },
          );
          if (level + 1 < mipLevelCount) {
            const nextW = Math.max(1, levelW >> 1);
            const nextH = Math.max(1, levelH >> 1);
            levelData = downsampleRgba8Box2x2(levelData, levelW, levelH, nextW, nextH);
            levelW = nextW;
            levelH = nextH;
          }
        }
      } else {
        this.gpuContext.device.queue.copyExternalImageToTexture(
          { source: decoded.source },
          { texture: gpuTexture, mipLevel: 0 },
          { width: decoded.width, height: decoded.height },
        );
        if (mipLevelCount > 1) {
          this.generateMipmapsGpu(gpuTexture, format, mipLevelCount);
        }
      }
      gpuView = gpuTexture.createView();
    } else {
      // Headless / Node accounting path
      this.tracker.allocate(`texmgr:${meta.id}`, 'textures', requiredBytes, meta.id);
    }

    const entry: ManagedTextureEntry = {
      id: meta.id,
      sceneId: meta.sceneId,
      colorSpace: meta.colorSpace,
      semantic: meta.semantic,
      format,
      width: decoded.width,
      height: decoded.height,
      mipLevelCount,
      bytes: requiredBytes,
      isProceduralFallback,
      lastUsedTick: ++this.accessTick,
      texture: gpuTexture,
      view: gpuView,
    };

    this.entries.set(meta.id, entry);
    return entry;
  }

  private ensureBudget(neededBytes: number, prioritySceneId: string): void {
    while (this.getUsedBytes() + neededBytes > this.maxBudgetBytes && this.entries.size > 0) {
      // Pass 1: evict oldest non-active-scene, non-fallback texture
      // Pass 2: evict oldest non-active-scene fallback texture
      // Pass 3: evict oldest active-scene non-fallback texture
      let candidate: ManagedTextureEntry | null = null;
      let candidateRank = Infinity;

      for (const entry of this.entries.values()) {
        const isSameScene = entry.sceneId === prioritySceneId;
        const rank = (isSameScene ? 2 : 0) + (entry.isProceduralFallback ? 1 : 0);
        if (
          rank < candidateRank ||
          (rank === candidateRank && candidate && entry.lastUsedTick < candidate.lastUsedTick)
        ) {
          candidateRank = rank;
          candidate = entry;
        }
      }

      if (!candidate) break;
      this.evict(candidate.id);
    }
  }

  private generateMipmapsGpu(
    texture: GPUTexture,
    format: GPUTextureFormat,
    mipLevelCount: number,
  ): void {
    if (!this.gpuContext || !this.gpuContext.isUsable()) return;
    // WebGPU mipmap blit requires renderable format (rgba8unorm / rgba8unorm-srgb are both renderable)
    const device = this.gpuContext.device;

    if (!this.mipmapSampler) {
      this.mipmapSampler = device.createSampler({
        minFilter: 'linear',
        magFilter: 'linear',
        mipmapFilter: 'linear',
      });
    }

    if (!this.mipmapShaderModule) {
      this.mipmapShaderModule = device.createShaderModule({
        label: 'cosmos-mipmap-blit',
        code: MIPMAP_BLIT_WGSL,
      });
    }

    let pipeline = this.mipmapPipelines.get(format);
    if (!pipeline) {
      pipeline = device.createRenderPipeline({
        label: `cosmos-mipmap-pipeline-${format}`,
        layout: 'auto',
        vertex: { module: this.mipmapShaderModule, entryPoint: 'vs_main' },
        fragment: {
          module: this.mipmapShaderModule,
          entryPoint: 'fs_main',
          targets: [{ format }],
        },
        primitive: { topology: 'triangle-list' },
      });
      this.mipmapPipelines.set(format, pipeline);
    }

    const encoder = device.createCommandEncoder({ label: 'cosmos-mipmap-encoder' });
    for (let level = 1; level < mipLevelCount; level++) {
      const srcView = texture.createView({
        baseMipLevel: level - 1,
        mipLevelCount: 1,
      });
      const dstView = texture.createView({
        baseMipLevel: level,
        mipLevelCount: 1,
      });

      const bindGroup = device.createBindGroup({
        layout: pipeline.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: this.mipmapSampler },
          { binding: 1, resource: srcView },
        ],
      });

      const pass = encoder.beginRenderPass({
        colorAttachments: [
          {
            view: dstView,
            loadOp: 'clear',
            storeOp: 'store',
            clearValue: { r: 0, g: 0, b: 0, a: 1 },
          },
        ],
      });
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, bindGroup);
      pass.draw(3);
      pass.end();
    }
    device.queue.submit([encoder.finish()]);
  }
}

const MIPMAP_BLIT_WGSL = /* wgsl */ `
struct VsOut {
  @builtin(position) pos: vec4<f32>,
  @location(0) uv: vec2<f32>,
};

@vertex
fn vs_main(@builtin(vertex_index) idx: u32) -> VsOut {
  var positions = array<vec2<f32>, 3>(
    vec2<f32>(-1.0, -1.0),
    vec2<f32>( 3.0, -1.0),
    vec2<f32>(-1.0,  3.0)
  );
  var uvs = array<vec2<f32>, 3>(
    vec2<f32>(0.0, 1.0),
    vec2<f32>(2.0, 1.0),
    vec2<f32>(0.0, -1.0)
  );
  var out: VsOut;
  out.pos = vec4<f32>(positions[idx], 0.0, 1.0);
  out.uv = uvs[idx];
  return out;
}

@group(0) @binding(0) var mipSampler: sampler;
@group(0) @binding(1) var mipTex: texture_2d<f32>;

@fragment
fn fs_main(in: VsOut) -> @location(0) vec4<f32> {
  return textureSample(mipTex, mipSampler, in.uv);
}
`;

async function defaultBrowserTextureFetcher(
  url: string,
  signal: AbortSignal,
): Promise<DecodedTexturePayload> {
  const response = await fetch(url, { signal });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} loading texture ${url}`);
  }
  const blob = await response.blob();
  if (signal.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }
  const bitmap = await createImageBitmap(blob, { colorSpaceConversion: 'none' });
  return { width: bitmap.width, height: bitmap.height, source: bitmap };
}

export function downsampleRgba8Box2x2(
  src: Uint8Array,
  srcW: number,
  srcH: number,
  dstW: number,
  dstH: number,
): Uint8Array {
  const dst = new Uint8Array(dstW * dstH * 4);
  for (let y = 0; y < dstH; y++) {
    const sy0 = Math.min(srcH - 1, y * 2);
    const sy1 = Math.min(srcH - 1, sy0 + 1);
    for (let x = 0; x < dstW; x++) {
      const sx0 = Math.min(srcW - 1, x * 2);
      const sx1 = Math.min(srcW - 1, sx0 + 1);
      const i00 = (sy0 * srcW + sx0) * 4;
      const i10 = (sy0 * srcW + sx1) * 4;
      const i01 = (sy1 * srcW + sx0) * 4;
      const i11 = (sy1 * srcW + sx1) * 4;
      const o = (y * dstW + x) * 4;
      dst[o] = (src[i00] + src[i10] + src[i01] + src[i11] + 2) >> 2;
      dst[o + 1] = (src[i00 + 1] + src[i10 + 1] + src[i01 + 1] + src[i11 + 1] + 2) >> 2;
      dst[o + 2] = (src[i00 + 2] + src[i10 + 2] + src[i01 + 2] + src[i11 + 2] + 2) >> 2;
      dst[o + 3] = (src[i00 + 3] + src[i10 + 3] + src[i01 + 3] + src[i11 + 3] + 2) >> 2;
    }
  }
  return dst;
}

function linearToSrgbByte(linear: number): number {
  const c = Math.max(0, Math.min(1, linear));
  const srgb = c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
  return Math.round(Math.max(0, Math.min(1, srgb)) * 255);
}

function hash3(x: number, y: number, z: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

function valueNoise3D(x: number, y: number, z: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fy = y - iy;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const uz = fz * fz * (3 - 2 * fz);

  const n000 = hash3(ix, iy, iz);
  const n100 = hash3(ix + 1, iy, iz);
  const n010 = hash3(ix, iy + 1, iz);
  const n110 = hash3(ix + 1, iy + 1, iz);
  const n001 = hash3(ix, iy, iz + 1);
  const n101 = hash3(ix + 1, iy, iz + 1);
  const n011 = hash3(ix, iy + 1, iz + 1);
  const n111 = hash3(ix + 1, iy + 1, iz + 1);

  const nx00 = n000 + (n100 - n000) * ux;
  const nx10 = n010 + (n110 - n010) * ux;
  const nx01 = n001 + (n101 - n001) * ux;
  const nx11 = n011 + (n111 - n011) * ux;
  const nxy0 = nx00 + (nx10 - nx00) * uy;
  const nxy1 = nx01 + (nx11 - nx01) * uy;
  return nxy0 + (nxy1 - nxy0) * uz;
}
