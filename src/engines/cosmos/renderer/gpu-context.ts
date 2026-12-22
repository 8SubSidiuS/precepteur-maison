/// <reference types="@webgpu/types" />

/**
 * Native WebGPU Context & VRAM Resource Accounting for Précepteur's Observatoire cosmique.
 *
 * - Pure WebGPU (no Three.js / Babylon.js)
 * - Explicit adapter/device capability detection
 * - Clean `device.lost` notification + explicit retry hook
 * - Separate VRAM byte accounting for: textures, buffers, hdrTargets, depth, secondView
 * - Deterministic `destroy()` freeing all tracked GPU resources on profile switch or unmount
 */

export type GpuResourceCategory =
  | 'textures'
  | 'buffers'
  | 'hdrTargets'
  | 'depth'
  | 'secondView';

export interface GpuVramBreakdown {
  textures: number;
  buffers: number;
  hdrTargets: number;
  depth: number;
  secondView: number;
  total: number;
}

export interface GpuTrackedResource {
  id: string;
  category: GpuResourceCategory;
  bytes: number;
  label?: string;
}

export function computeMipLevelCount(width: number, height: number): number {
  const maxDim = Math.max(1, Math.floor(width), Math.floor(height));
  return Math.floor(Math.log2(maxDim)) + 1;
}

/**
 * Computes exact GPU memory bytes for a 2D texture including its mipmap chain.
 * For 2048 x 1024 RGBA8 (4 bpp) with full mipmaps (12 levels):
 *   2048*1024*4 + 1024*512*4 + ... + 1*1*4 = 11,184,812 bytes (~10.67 MiB).
 */
export function computeTextureBytes(
  width: number,
  height: number,
  bytesPerPixel: number,
  mipLevels = 1,
): number {
  const w0 = Math.max(1, Math.floor(width));
  const h0 = Math.max(1, Math.floor(height));
  const bpp = Math.max(1, bytesPerPixel);
  const maxLevels = computeMipLevelCount(w0, h0);
  const levels = Math.max(1, Math.min(Math.floor(mipLevels), maxLevels));

  let total = 0;
  for (let level = 0; level < levels; level++) {
    const w = Math.max(1, w0 >> level);
    const h = Math.max(1, h0 >> level);
    total += w * h * bpp;
  }
  return total;
}

export function bytesPerPixelForFormat(format: GPUTextureFormat): number {
  switch (format) {
    case 'rgba16float':
    case 'rgba16uint':
      return 8;
    case 'rgba32float':
      return 16;
    case 'depth32float':
    case 'rgba8unorm':
    case 'rgba8unorm-srgb':
    case 'bgra8unorm':
    case 'bgra8unorm-srgb':
    case 'depth24plus':
    case 'depth24plus-stencil8':
    case 'rg11b10ufloat':
      return 4;
    case 'depth16unorm':
    case 'rg8unorm':
    case 'r16float':
    case 'r16uint':
      return 2;
    case 'r8unorm':
      return 1;
    default:
      return 4;
  }
}

/**
 * Pure VRAM / GPU memory ledger tracking allocations separately by resource category.
 * Testable in Node without a WebGPU device.
 */
export class GpuResourceTracker {
  private readonly entries = new Map<string, GpuTrackedResource>();

  allocate(
    id: string,
    category: GpuResourceCategory,
    bytes: number,
    label?: string,
  ): void {
    const safeBytes = Math.max(0, Math.floor(bytes));
    this.entries.set(id, { id, category, bytes: safeBytes, label });
  }

  release(id: string): boolean {
    return this.entries.delete(id);
  }

  has(id: string): boolean {
    return this.entries.has(id);
  }

  get(id: string): GpuTrackedResource | undefined {
    return this.entries.get(id);
  }

  getCategoryBytes(category: GpuResourceCategory): number {
    let sum = 0;
    for (const entry of this.entries.values()) {
      if (entry.category === category) {
        sum += entry.bytes;
      }
    }
    return sum;
  }

  getTotalBytes(): number {
    let sum = 0;
    for (const entry of this.entries.values()) {
      sum += entry.bytes;
    }
    return sum;
  }

  getBreakdown(): GpuVramBreakdown {
    const breakdown: GpuVramBreakdown = {
      textures: 0,
      buffers: 0,
      hdrTargets: 0,
      depth: 0,
      secondView: 0,
      total: 0,
    };
    for (const entry of this.entries.values()) {
      breakdown[entry.category] += entry.bytes;
      breakdown.total += entry.bytes;
    }
    return breakdown;
  }

  list(): GpuTrackedResource[] {
    return Array.from(this.entries.values());
  }

  clear(): void {
    this.entries.clear();
  }
}

export interface GpuCapabilities {
  preferredCanvasFormat: GPUTextureFormat;
  hdrFormat: 'rgba16float';
  depthFormat: 'depth32float';
  maxTextureDimension2D: number;
  maxBufferSize: number;
  maxStorageBufferBindingSize: number;
  supportsTimestampQuery: boolean;
  supportsFloat32Filterable: boolean;
  isFallbackAdapter: boolean;
  adapterDescription: string;
}

export type GpuInitErrorCode =
  | 'unsupported'
  | 'no-adapter'
  | 'device-failed'
  | 'canvas-context-failed';

export interface GpuInitFailure {
  code: GpuInitErrorCode;
  message: string;
  cause?: unknown;
}

export type GpuInitResult =
  | { ok: true; context: GpuContext }
  | { ok: false; error: GpuInitFailure };

export interface GpuLostEvent {
  reason: 'destroyed' | 'unknown';
  message: string;
  intentional: boolean;
}

export interface GpuContextOptions {
  powerPreference?: GPUPowerPreference;
  label?: string;
  onLost?: (event: GpuLostEvent) => void;
  onUncapturedError?: (error: GPUError) => void;
  /** Optional custom GPU object for testing/mocking without touching global navigator. */
  gpu?: GPU;
}

export type GpuContextState = 'ready' | 'lost' | 'destroyed';

interface ManagedGpuObject {
  id: string;
  destroy(): void;
}

/**
 * Owns a WebGPU adapter + device, configured canvases, and tracked GPU resources.
 * Guarantees zero leaked buffers/textures when `destroy()` is called.
 */
export class GpuContext {
  readonly adapter: GPUAdapter;
  readonly device: GPUDevice;
  readonly capabilities: GpuCapabilities;
  readonly tracker: GpuResourceTracker;

  private state: GpuContextState = 'ready';
  private intentionalDestroy = false;
  private readonly managedResources = new Map<string, ManagedGpuObject>();
  private readonly attachedCanvases = new Map<string, GPUCanvasContext>();
  private readonly onLostCallback?: (event: GpuLostEvent) => void;
  private readonly onUncapturedErrorCallback?: (error: GPUError) => void;
  private readonly uncapturedErrorListener: (ev: Event) => void;
  private resourceCounter = 0;

  private constructor(
    adapter: GPUAdapter,
    device: GPUDevice,
    capabilities: GpuCapabilities,
    options: GpuContextOptions,
  ) {
    this.adapter = adapter;
    this.device = device;
    this.capabilities = capabilities;
    this.tracker = new GpuResourceTracker();
    this.onLostCallback = options.onLost;
    this.onUncapturedErrorCallback = options.onUncapturedError;

    this.uncapturedErrorListener = (ev: Event) => {
      const gpuErrEvent = ev as GPUUncapturedErrorEvent;
      if (gpuErrEvent.error && this.onUncapturedErrorCallback) {
        this.onUncapturedErrorCallback(gpuErrEvent.error);
      }
    };

    if (typeof device.addEventListener === 'function') {
      device.addEventListener('uncapturederror', this.uncapturedErrorListener);
    }

    // Monitor device loss cleanly
    if (device.lost && typeof device.lost.then === 'function') {
      void device.lost.then((info) => {
        if (this.state === 'destroyed' || this.intentionalDestroy) {
          return;
        }
        this.state = 'lost';
        const reason: 'destroyed' | 'unknown' =
          info.reason === 'destroyed' ? 'destroyed' : 'unknown';
        this.onLostCallback?.({
          reason,
          message: info.message || 'Le périphérique WebGPU a été perdu.',
          intentional: false,
        });
      });
    }
  }

  static async create(options: GpuContextOptions = {}): Promise<GpuInitResult> {
    const gpu: GPU | undefined =
      options.gpu ??
      (typeof navigator !== 'undefined'
        ? (navigator as Navigator & { gpu?: GPU }).gpu
        : undefined);

    if (!gpu) {
      return {
        ok: false,
        error: {
          code: 'unsupported',
          message: 'WebGPU n’est pas disponible dans ce navigateur.',
        },
      };
    }

    let adapter: GPUAdapter | null = null;
    try {
      adapter = await gpu.requestAdapter({
        powerPreference: options.powerPreference ?? 'high-performance',
      });
    } catch (cause) {
      return {
        ok: false,
        error: {
          code: 'no-adapter',
          message: 'Impossible d’obtenir un adaptateur WebGPU.',
          cause,
        },
      };
    }

    if (!adapter) {
      return {
        ok: false,
        error: {
          code: 'no-adapter',
          message: 'Aucun adaptateur WebGPU compatible n’a été détecté.',
        },
      };
    }

    const requiredFeatures: GPUFeatureName[] = [];
    const supportsTimestampQuery = adapter.features?.has('timestamp-query') ?? false;
    const supportsFloat32Filterable =
      adapter.features?.has('float32-filterable') ?? false;

    let device: GPUDevice;
    try {
      device = await adapter.requestDevice({
        label: options.label ?? 'precepteur-cosmos-device',
        requiredFeatures,
      });
    } catch (cause) {
      return {
        ok: false,
        error: {
          code: 'device-failed',
          message: 'Échec de la création du périphérique WebGPU.',
          cause,
        },
      };
    }

    const preferredCanvasFormat: GPUTextureFormat =
      typeof gpu.getPreferredCanvasFormat === 'function'
        ? gpu.getPreferredCanvasFormat()
        : 'bgra8unorm';

    const adapterInfo = (
      adapter as GPUAdapter & {
        info?: { vendor?: string; architecture?: string; description?: string };
        isFallbackAdapter?: boolean;
      }
    );
    const infoParts = [
      adapterInfo.info?.vendor,
      adapterInfo.info?.architecture,
      adapterInfo.info?.description,
    ].filter((s): s is string => Boolean(s && s.trim().length > 0));

    const capabilities: GpuCapabilities = {
      preferredCanvasFormat,
      hdrFormat: 'rgba16float',
      depthFormat: 'depth32float',
      maxTextureDimension2D: adapter.limits?.maxTextureDimension2D ?? 8192,
      maxBufferSize: adapter.limits?.maxBufferSize ?? 256 * 1024 * 1024,
      maxStorageBufferBindingSize:
        adapter.limits?.maxStorageBufferBindingSize ?? 128 * 1024 * 1024,
      supportsTimestampQuery,
      supportsFloat32Filterable,
      isFallbackAdapter: Boolean(adapterInfo.isFallbackAdapter),
      adapterDescription: infoParts.join(' · ') || 'WebGPU Adapter',
    };

    return {
      ok: true,
      context: new GpuContext(adapter, device, capabilities, options),
    };
  }

  getState(): GpuContextState {
    return this.state;
  }

  isUsable(): boolean {
    return this.state === 'ready';
  }

  configureCanvas(
    key: string,
    canvas: HTMLCanvasElement | OffscreenCanvas,
    alphaMode: GPUCanvasAlphaMode = 'opaque',
  ): GPUCanvasContext {
    if (!this.isUsable()) {
      throw new Error(`Cannot configure canvas '${key}' when GpuContext is ${this.state}.`);
    }
    const ctx = canvas.getContext('webgpu') as GPUCanvasContext | null;
    if (!ctx) {
      throw new Error(`Failed to acquire WebGPU canvas context for '${key}'.`);
    }
    ctx.configure({
      device: this.device,
      format: this.capabilities.preferredCanvasFormat,
      alphaMode,
      usage:
        typeof GPUTextureUsage !== 'undefined' ? GPUTextureUsage.RENDER_ATTACHMENT : 0x10,
    });
    this.attachedCanvases.set(key, ctx);
    return ctx;
  }

  unconfigureCanvas(key: string): void {
    const ctx = this.attachedCanvases.get(key);
    if (ctx) {
      try {
        ctx.unconfigure();
      } catch {
        // Ignore errors if canvas was already detached
      }
      this.attachedCanvases.delete(key);
    }
  }

  createTrackedBuffer(
    descriptor: GPUBufferDescriptor,
    category: GpuResourceCategory = 'buffers',
    id?: string,
  ): { id: string; buffer: GPUBuffer } {
    if (!this.isUsable()) {
      throw new Error(`Cannot create buffer when GpuContext is ${this.state}.`);
    }
    const resourceId = id ?? `buf_${++this.resourceCounter}_${descriptor.label ?? 'anon'}`;
    this.destroyResource(resourceId);

    const buffer = this.device.createBuffer(descriptor);
    this.tracker.allocate(resourceId, category, descriptor.size, descriptor.label);
    this.managedResources.set(resourceId, {
      id: resourceId,
      destroy: () => buffer.destroy(),
    });
    return { id: resourceId, buffer };
  }

  createTrackedTexture(
    descriptor: GPUTextureDescriptor,
    category: GpuResourceCategory = 'textures',
    id?: string,
  ): { id: string; texture: GPUTexture; bytes: number } {
    if (!this.isUsable()) {
      throw new Error(`Cannot create texture when GpuContext is ${this.state}.`);
    }
    const resourceId = id ?? `tex_${++this.resourceCounter}_${descriptor.label ?? 'anon'}`;
    this.destroyResource(resourceId);

    const texture = this.device.createTexture(descriptor);
    const size = normalizeExtent3D(descriptor.size);
    const bpp = bytesPerPixelForFormat(descriptor.format);
    const mipLevels = descriptor.mipLevelCount ?? 1;
    const layers = size.depthOrArrayLayers;
    const samples = descriptor.sampleCount ?? 1;
    const bytes = computeTextureBytes(size.width, size.height, bpp, mipLevels) * layers * samples;

    this.tracker.allocate(resourceId, category, bytes, descriptor.label);
    this.managedResources.set(resourceId, {
      id: resourceId,
      destroy: () => texture.destroy(),
    });
    return { id: resourceId, texture, bytes };
  }

  destroyResource(id: string): boolean {
    const managed = this.managedResources.get(id);
    if (managed) {
      try {
        managed.destroy();
      } catch {
        // Ignore double-destroy or lost-device errors
      }
      this.managedResources.delete(id);
    }
    return this.tracker.release(id);
  }

  getVramBreakdown(): GpuVramBreakdown {
    return this.tracker.getBreakdown();
  }

  /**
   * Explicitly frees every tracked GPU buffer, texture, canvas binding, and destroys the GPUDevice.
   * Safe to call multiple times (idempotent).
   */
  destroy(): void {
    if (this.state === 'destroyed') {
      return;
    }
    this.intentionalDestroy = true;
    this.state = 'destroyed';

    for (const key of Array.from(this.attachedCanvases.keys())) {
      this.unconfigureCanvas(key);
    }

    for (const resource of this.managedResources.values()) {
      try {
        resource.destroy();
      } catch {
        // Ignore cleanup failures during teardown
      }
    }
    this.managedResources.clear();
    this.tracker.clear();

    if (typeof this.device.removeEventListener === 'function') {
      this.device.removeEventListener('uncapturederror', this.uncapturedErrorListener);
    }

    try {
      this.device.destroy();
    } catch {
      // Ignore if already destroyed
    }
  }
}

function normalizeExtent3D(size: GPUExtent3DStrict): {
  width: number;
  height: number;
  depthOrArrayLayers: number;
} {
  if (Array.isArray(size)) {
    return {
      width: size[0] ?? 1,
      height: size[1] ?? 1,
      depthOrArrayLayers: size[2] ?? 1,
    };
  }
  const dict = size as GPUExtent3DDict;
  return {
    width: dict.width,
    height: dict.height ?? 1,
    depthOrArrayLayers: dict.depthOrArrayLayers ?? 1,
  };
}
