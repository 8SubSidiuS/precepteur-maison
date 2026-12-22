
import type { EarthRegion } from './earthRegion';
import { uploadTopography, uploadRegion } from './earthTerrainTexture';
import { loadTopography } from './earthTopography';
import { noiseLattice } from './terrainNoise';
import { AIRGLOW_TOP_KM } from '../physics/earthAirglow';
import { airHeight, airWidth, airObserver, viewAir } from './earthFlightAir';
import { earthFlightMatrix } from './earthFlightLens';
import { CLOUD_TILE_SIZE, cloudSamples, cloudDetailTile } from '../physics/earthClouds';
import { RADIUS_KM } from '../physics/earthAtmosphere';
import { AU_METERS, SUN_NOMINAL_RADIUS_M, WGS84_A_METERS, WGS84_FLATTENING } from '../physics/constants';
import { OPTICS_WIDTH, OPTICS_HEIGHT } from '../physics/earthOptics';
import { loadEarthOptics } from './earthOpticsLoader';
import {
  EARTH_DISC_RADIUS,
  LIMB_EXPOSURE,
  type EarthWindow,
  type EarthView,
  type GlobePoint,
} from './earthDisc';
import { earthPreview, EARTH_DAY_MAP, EARTH_MATERIAL_MAP } from './earthSurface';
import { createIcosphereMesh, SPHERE_VERTEX_BUFFER_LAYOUT } from './geometry';
import { GpuContext } from './gpu-context';
import { TextureManager } from './texture-manager';
import type { EarthRelief } from './earthRelief';
import { earthShader, EARTH_UNIFORM_BYTES, EARTH_UNIFORM_FLOATS } from './shaders/earth.wgsl';

export interface EarthPortrait {
  surfaceQuality: 'preview' | 'satellite';
  terrainWidth?: number;
  setRegion(region?: EarthRegion): void;
  draw(view: EarthView, sun: GlobePoint, roll: number, framing?: EarthWindow): void;
  destroy(): void;
}

/** The orbital renderer's Earth shader and icosphere, with a finite camera for flight and parallel rays
 * for educational diagrams. No astronomical world is advanced by this view. */
export async function createEarthPortrait(
  canvas: HTMLCanvasElement,
  signal: AbortSignal,
  onLost: () => void,
  relief?: EarthRelief,
  terrainWidth: 4096 | 8192 = 4096,
): Promise<EarthPortrait | null> {
  const result = await GpuContext.create({
    label: 'cosmos-earth-portrait',
    powerPreference: 'low-power',
    onLost: (event) => {
      if (!event.intentional && !signal.aborted) onLost();
    },
    onUncapturedError: () => {
      if (!signal.aborted) onLost();
    },
  });
  if (!result.ok) return null;
  const ctx = result.context,
    device = ctx.device;
  const manager = new TextureManager(ctx);
  const surface = canvas.getContext('webgpu');
  let disposed = false,
    configured = false;
  function destroy() {
    if (disposed) return;
    disposed = true;
    manager.destroy();
    if (configured) surface?.unconfigure();
    ctx.destroy();
    signal.removeEventListener('abort', destroy);
  }
  if (!surface || signal.aborted) {
    destroy();
    return null;
  }
  signal.addEventListener('abort', destroy, { once: true });
  try {
    const format = ctx.capabilities.preferredCanvasFormat;
    const srgb = (format + '-srgb') as GPUTextureFormat;
    surface.configure({ device, format, viewFormats: [srgb], alphaMode: 'premultiplied' });
    configured = true;
    const module = device.createShaderModule({ code: earthShader(!!relief, true) });
    const layout = device.createBindGroupLayout({
      entries: [
        {
          binding: 0,
          visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT,
          buffer: { type: 'uniform' },
        },
        { binding: 1, visibility: GPUShaderStage.FRAGMENT, sampler: { type: 'filtering' } },
        ...(relief
          ? [
              {
                binding: 6,
                visibility: GPUShaderStage.FRAGMENT,
                buffer: { type: 'read-only-storage' as const },
              },
            ]
          : []),
        { binding: 9, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'uint' } },
        { binding: 8, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'uint' } },
        ...[2, 3, 4, 5, 7].map((binding) => ({
          binding,
          visibility: GPUShaderStage.FRAGMENT,
          texture: { sampleType: 'float' as const },
        })),
      ],
    });
    const pipelineLayout = device.createPipelineLayout({ bindGroupLayouts: [layout] });
    const create = (vertex: string, fragment: string, cullMode: GPUCullMode = 'back') =>
      device.createRenderPipelineAsync({
        layout: pipelineLayout,
        vertex: { module, entryPoint: vertex, buffers: [SPHERE_VERTEX_BUFFER_LAYOUT] },
        fragment: { module, entryPoint: fragment, targets: [{ format: srgb }] },
        primitive: { topology: 'triangle-list', cullMode },
      });
    const dayMap = {
      id: 'earth-ground',
      url: EARTH_DAY_MAP,
      sceneId: 'lunation',
      colorSpace: 'srgb',
      semantic: 'albedo',
    } as const;
    const fieldMap = {
      id: 'earth-fields',
      url: EARTH_MATERIAL_MAP,
      sceneId: 'lunation',
      colorSpace: 'linear',
      semantic: 'material',
    } as const;

    const [groundPipeline, skyPipeline, innerGround, innerSky, atlas, topography] =
      await Promise.all([
        create('vs_main', 'fs_main'),
        create('vs_atmosphere', 'fs_atmosphere'),
        create('vs_main', 'fs_main', 'none'),
        create('vs_atmosphere', 'fs_atmosphere', 'none'),

        loadEarthOptics(),
        loadTopography(terrainWidth).catch(() =>
          terrainWidth === 8192 ? loadTopography(4096).catch(() => undefined) : undefined,
        ),
      ]);
    if (signal.aborted || !ctx.isUsable()) {
      destroy();
      return null;
    }
    const preview = earthPreview();
    function embedded(meta: typeof dayMap | typeof fieldMap, key: 'ground' | 'material') {
      const map = preview[key];
      return manager.uploadRawRgba8(meta, map.width, map.height, Uint8Array.from(map.data), true);
    }
    const ground = embedded(dayMap, 'ground');
    const material = embedded(fieldMap, 'material');
    const optics = manager.uploadRawRgba8(
      {
        id: 'earth-optics',
        url: '',
        sceneId: 'lunation',
        colorSpace: 'linear',
        semantic: 'optics',
        generateMipmaps: false,
      },
      OPTICS_WIDTH,
      OPTICS_HEIGHT,
      atlas,
    );
    const billows = manager.uploadRawRgba8(
      {
        id: 'cloud-relief',
        url: '',
        sceneId: 'lunation',
        colorSpace: 'linear',
        semantic: 'material',
        generateMipmaps: false,
      },
      CLOUD_TILE_SIZE,
      CLOUD_TILE_SIZE,
      cloudDetailTile(),
    );
    const uniform = ctx.createTrackedBuffer({
      size: EARTH_UNIFORM_BYTES + 16,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    }).buffer;
    const mesh = createIcosphereMesh(5);
    function upload(data: Float32Array | Uint32Array, usage: number) {
      const buffer = ctx.createTrackedBuffer({
        size: data.byteLength,
        usage: usage | GPUBufferUsage.COPY_DST,
      }).buffer;
      device.queue.writeBuffer(buffer, 0, data.buffer as ArrayBuffer, data.byteOffset, data.byteLength);
      return buffer;
    }
    const vertices = upload(mesh.vertices, GPUBufferUsage.VERTEX),
      indices = upload(mesh.indices, GPUBufferUsage.INDEX);
    const sampler = device.createSampler({
      minFilter: 'linear',
      magFilter: 'linear',
      mipmapFilter: 'linear',
      addressModeU: 'repeat',
      addressModeV: 'clamp-to-edge',
    });
    const airTexture = ctx.createTrackedTexture({
      size: [airWidth, airHeight],
      format: 'rgba8unorm',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    });
    let lastAir: Uint8Array | undefined;
    let reliefBuffer: GPUBuffer | undefined;
    if (relief) {
      const values = new Float32Array(relief.nodes.length + relief.bounds.length + noiseLattice.length);
      for (let i = 0; i < relief.nodes.length; i++) values[i] = relief.nodes[i] * 0.001;
      for (let i = 0; i < relief.bounds.length; i++)
        values[i + relief.nodes.length] = relief.bounds[i] * 0.001;
      values.set(noiseLattice, relief.nodes.length + relief.bounds.length);
      reliefBuffer = upload(values, GPUBufferUsage.STORAGE);
    }
    const terrainView = uploadTopography(ctx, topography);
    const groupFor = (region?: EarthRegion) =>
      device.createBindGroup({
        layout,
        entries: [
          { binding: 0, resource: { buffer: uniform } },
          { binding: 1, resource: sampler },
          { binding: 2, resource: ground.view! },
          { binding: 3, resource: material.view! },
          { binding: 4, resource: optics.view! },
          { binding: 5, resource: billows.view! },
          { binding: 8, resource: terrainView },
          { binding: 9, resource: uploadRegion(ctx, region) },
          { binding: 7, resource: airTexture.texture.createView() },
          ...(reliefBuffer ? [{ binding: 6, resource: { buffer: reliefBuffer } }] : []),
        ],
      });
    let region: EarthRegion | undefined,
      group = groupFor();
    const u = new Float32Array(EARTH_UNIFORM_FLOATS + 4);
    const polar = 1 - WGS84_FLATTENING,
      rad = Math.PI / 180;
    u.set([1, 1, polar, 1.2], 32);
    u[51] = 1;
    return {
      terrainWidth: topography?.width,
      setRegion(next) {
        if (next === region || !ctx.isUsable()) return;
        group = groupFor(next);
        region = next;
        u.set(next ? [next.u, next.v, next.du, next.dv] : [0, 0, 0, 0], 56);
      },
      surfaceQuality: 'preview',
      destroy,
      draw(view, sun, roll, framing) {
        if (!ctx.isUsable() || signal.aborted || document.hidden) return;
        const lon = view.longitude * rad,
          lat = view.latitude * rad;
        const ca = Math.cos(roll * rad),
          sa = Math.sin(roll * rad);
        const front = [Math.cos(lon) * Math.cos(lat), Math.sin(lon) * Math.cos(lat), Math.sin(lat)];
        const right = [-Math.sin(lon), Math.cos(lon), 0];
        const up = [-Math.cos(lon) * Math.sin(lat), -Math.sin(lon) * Math.sin(lat), Math.cos(lat)];
        const inv = 1 / (view.distanceRadii ?? Infinity);
        const angularScale = Math.sqrt(1 - inv * inv);
        u[12] = framing ? (-2 * (framing.centerX ?? 0)) / framing.span : 0;
        u[13] = framing ? (-2 * framing.centerY * framing.aspect) / framing.span : 0;
        for (let i = 0; i < 3; i++) {
          const axis = i === 2 ? polar : 1;
          const scale = axis * angularScale * (framing ? 2 / framing.span : EARTH_DISC_RADIUS);
          // Homogeneous division by 1-z/d gives the same ray as the software globe.
          u[4 * i + 3] = -inv * axis * front[i];
          u[4 * i] = scale * (ca * right[i] - sa * up[i]) + u[12] * u[4 * i + 3];
          u[4 * i + 1] = scale * (sa * right[i] + ca * up[i]) * (framing?.aspect ?? 1) + u[13] * u[4 * i + 3];
          u[4 * i + 2] = 0.5 * u[4 * i + 3] - 0.4 * (1 - inv) * axis * front[i];
        }
        u[35] = framing ? (framing.exposure ?? LIMB_EXPOSURE) : 1.2;
        u[52] = framing?.flight ? 2 + (framing.nightExposure ?? 0) : framing ? 1 : 0;
        u[53] = ((framing?.span ?? 2 / EARTH_DISC_RADIUS) * RADIUS_KM) / canvas.width;
        u[54] = cloudSamples(framing?.span);
        u[55] = framing?.clearSky ? 2 : framing?.hideGroundShadows ? 1 : 0;
        let observerKm = Infinity;
        if (framing?.flight) {
          const atm = airObserver(
            view.latitude,
            view.distanceRadii ?? Infinity,
            sun.latitude,
            sun.longitude - view.longitude,
          );
          observerKm = atm.height;
          if (atm.height > 0 && atm.height < 80) {
            const pixels = viewAir(atm.height, atm.muSun);
            if (lastAir !== pixels) {
              device.queue.writeTexture(
                { texture: airTexture.texture },
                pixels,
                { bytesPerRow: 4 * airWidth },
                [airWidth, airHeight],
              );
              lastAir = pixels;
            }
          }
        }
        u[14] = 0.5;
        u[15] = 1;
        if (framing?.flight && view.distanceRadii)
          earthFlightMatrix(
            framing.flight,
            framing.aspect,
            view.distanceRadii,
            view.longitude,
            view.latitude,
            u,
          );
        u[50] = inv ? -1 : 1;
        u.set(inv ? front.map((v) => v / inv) : front, 36);
        const d = ((sun.distanceAu ?? 1) * AU_METERS) / WGS84_A_METERS,
          slon = sun.longitude * rad,
          slat = sun.latitude * rad;
        u.set(
          [
            d * Math.cos(slon) * Math.cos(slat),
            d * Math.sin(slon) * Math.cos(slat),
            d * Math.sin(slat),
            SUN_NOMINAL_RADIUS_M / WGS84_A_METERS,
          ],
          40,
        );
        u[49] = 1 / (sun.distanceAu ?? 1) ** 2;
        device.queue.writeBuffer(uniform, 0, u);
        const cmd = device.createCommandEncoder();
        const pass = cmd.beginRenderPass({
          colorAttachments: [
            {
              view: surface.getCurrentTexture().createView({ format: srgb }),
              clearValue: { r: 0, g: 0, b: 0, a: 0 },
              loadOp: 'clear',
              storeOp: 'store',
            },
          ],
        });
        pass.setVertexBuffer(0, vertices);
        pass.setIndexBuffer(indices, 'uint32');
        // The camera can be inside either bounding mesh. Rasterize its far
        // faces there, then intersect only the forward half of the physical ray.
        for (const pipeline of [
          observerKm < AIRGLOW_TOP_KM + 2 ? innerSky : skyPipeline,
          observerKm < 22 ? innerGround : groundPipeline,
        ]) {
          pass.setPipeline(pipeline);
          pass.setBindGroup(0, group);
          pass.drawIndexed(mesh.indices.length);
        }
        pass.end();
        device.queue.submit([cmd.finish()]);
      },
    };
  } catch {
    destroy();
    return null;
  }
}
