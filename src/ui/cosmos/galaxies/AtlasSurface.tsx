'use client';

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AU_METERS } from '@/engines/cosmos/physics/constants';
import type { FrameHierarchyState, Vec3 } from '@/engines/cosmos/types';
import {
  add, atlasBodies, atlasFocal, atlasProject, atlasRelative, clamp, dot, normalize, scale, type AtlasCamera,
} from '@/engines/cosmos/galaxies/atlas';
import { buildAtlasClouds, projectAtlasClouds, seededAtlasRandom, type AtlasQuality } from '@/engines/cosmos/galaxies/atlas-populations';
import { atlasStarLights, stellarPoint, sunlightAtDistanceAu } from '@/engines/cosmos/galaxies/atlas-stars';
import { createAtlasGpuSurface, paintAtlasLights2D } from '@/engines/cosmos/galaxies/atlas-render';

interface SurfaceProps {
  camera: AtlasCamera;
  hierarchy: FrameHierarchyState;
  width: number;
  height: number;
  quality: AtlasQuality;
  dust: boolean;
  force2D?: boolean;
}

type GpuSurface = Awaited<ReturnType<typeof createAtlasGpuSurface>>;
type GpuStatus = 'initializing' | 'ready' | 'unavailable' | 'lost';

const craterRandom = seededAtlasRandom(204);
const craters = Array.from({ length: 350 }, () => {
  const angle = craterRandom() * Math.PI * 2;
  const z = 1 - craterRandom() * 2;
  const r = Math.sqrt(1 - z * z);
  return { normal: [r * Math.cos(angle), r * Math.sin(angle), z] as Vec3, fraction: 0.006 + craterRandom() ** 4 * 0.08 };
});

function paintBodies(canvas: HTMLCanvasElement, { camera, hierarchy, width, height }: SurfaceProps) {
  if (!('CanvasRenderingContext2D' in window)) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.clearRect(0, 0, width, height);
  const bodies = atlasBodies.map((body) => ({
    ...body, center: atlasRelative(camera, { frame: 'body', anchorId: body.id, localPosM: [0, 0, 0] }, hierarchy),
  })).sort((a, b) => b.center[2] - a.center[2]);

  for (const { id, radius, center, color } of bodies) {
    const p = atlasProject(center, width, height);
    if (!p || center[2] <= radius) continue;
    // At the optical axis this is f tan(arcsin(R / d)); all bodies use the same focal length.
    const projectedRadius = atlasFocal(width, height) * radius / Math.sqrt(center[2] ** 2 - radius ** 2);
    if (id === 'sun' && projectedRadius < 2.1) {
      const point = stellarPoint(sunlightAtDistanceAu(Math.hypot(...center) / AU_METERS));
      ctx.fillStyle = `rgba(255,246,219,${point.opacity})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, point.radius, 0, 2 * Math.PI);
      ctx.fill();
      continue;
    }
    if (projectedRadius < 0.45 || p.x < -projectedRadius || p.y < -projectedRadius
      || p.x > width + projectedRadius || p.y > height + projectedRadius) continue;
    const glow = id === 'sun' ? 0.22 : 0.10;
    const atmosphere = ctx.createRadialGradient(p.x, p.y, projectedRadius * 0.94, p.x, p.y, projectedRadius * 1.28);
    atmosphere.addColorStop(0, `rgba(146, 172, 241, ${glow})`);
    atmosphere.addColorStop(1, 'rgba(146, 172, 241, 0)');
    if (id !== 'moon') {
      ctx.fillStyle = atmosphere;
      ctx.fillRect(p.x - projectedRadius * 1.3, p.y - projectedRadius * 1.3, projectedRadius * 2.6, projectedRadius * 2.6);
    }
    const gradient = ctx.createRadialGradient(
      p.x - projectedRadius * 0.32, p.y - projectedRadius * 0.35, projectedRadius * 0.02, p.x, p.y, projectedRadius * 1.07,
    );
    gradient.addColorStop(0, id === 'earth' ? '#81c7e8' : id === 'moon' ? '#d1cbc4' : '#fff6db');
    gradient.addColorStop(0.65, color);
    gradient.addColorStop(1, id === 'sun' ? '#ff9d53' : '#1b1d26');
    ctx.save();
    ctx.beginPath();
    ctx.arc(p.x, p.y, projectedRadius, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, width, height);
    if (id === 'moon') {
      // Fixed synthetic relief landmarks on the sphere; keeps the same detail through a return.
      const drawCrater = (x: number, y: number, r: number, shape: number) => {
        if (r < 0.7 || x < -2 * r || x > width + 2 * r || y < -2 * r || y > height + 2 * r) return;
        const relief = ctx.createLinearGradient(x - r, y - r, x + r, y + r);
        relief.addColorStop(0, 'rgba(40,37,35,0.24)');
        relief.addColorStop(0.6, 'rgba(93,87,80,0.16)');
        relief.addColorStop(1, 'rgba(239,233,221,0.34)');
        ctx.fillStyle = relief;
        ctx.beginPath();
        ctx.ellipse(x, y, r, r * shape, -0.4, 0, Math.PI * 2);
        ctx.fill();
      };
      for (const { normal, fraction } of craters) {
        const local = [dot(camera.right, normal), dot(camera.up, normal), -dot(camera.backward, normal)] as Vec3;
        const peak = add(center, scale(local, radius));
        if (dot(local, scale(peak, -1)) <= 0) continue;
        const place = atlasProject(peak, width, height);
        if (place) drawCrater(place.x, place.y, radius * fraction * place.pixelsPerMeter, clamp(-local[2], 0.2, 1));
      }
      // Dense local terrain at the preserved 10 km point, using a common spherical surface.
      const detail = seededAtlasRandom(34312);
      const nearNormal = normalize(scale(center, -1));
      const terrainWeight = clamp(1 - (center[2] - radius) / 500_000);
      for (let i = 0; i < 180 && terrainWeight > 0; i++) {
        const a = (detail() - 0.5) * 0.16;
        const b = (detail() - 0.5) * 0.16;
        const size = (0.00012 + 0.005 * detail() ** 4) * terrainWeight;
        const normal = normalize(add(nearNormal, [a, b, 0]));
        const place = atlasProject(add(center, scale(normal, radius)), width, height);
        if (place) drawCrater(place.x, place.y, radius * size * place.pixelsPerMeter, 0.83);
      }
    }
    ctx.restore();
  }
}

export function AtlasSurface(props: SurfaceProps) {
  const { camera, hierarchy, width, height, quality, dust, force2D } = props;
  const glCanvas = useRef<HTMLCanvasElement>(null);
  const cpuCanvas = useRef<HTMLCanvasElement>(null);
  const bodies = useRef<HTMLCanvasElement>(null);
  const surface = useRef<GpuSurface | null>(null);
  const [status, changeStatus] = useState<GpuStatus>('initializing');
  const [revision, setRevision] = useState(0);
  const clouds = useMemo(() => buildAtlasClouds(quality), [quality]);
  const lights = useMemo(() => [
    ...atlasStarLights(camera, hierarchy, width, height), ...projectAtlasClouds(camera, hierarchy, width, height, clouds, dust),
  ], [camera, width, height, hierarchy, clouds, dust]);

  useEffect(() => {
    if (force2D) return;
    let active = true;
    let failed = false;
    let device: GPUDevice | undefined;
    let context: GPUCanvasContext | null = null;
    let attached: GpuSurface | undefined;
    function fail() {
      if (!active) return;
      failed = true;
      surface.current = null;
      changeStatus('lost');
    }
    async function initialize() {
      const gpu = navigator.gpu;
      const adapter = await gpu?.requestAdapter();
      if (!active) return;
      if (!gpu || !adapter) { changeStatus('unavailable'); return; }
      device = await adapter.requestDevice();
      if (!active) { device.destroy(); return; }
      context = glCanvas.current?.getContext('webgpu') ?? null;
      if (!context) { changeStatus('unavailable'); return; }
      device.addEventListener('uncapturederror', fail);
      void device.lost.then(fail);
      const format = gpu.getPreferredCanvasFormat();
      context.configure({ device, format });
      attached = await createAtlasGpuSurface(device, context, format);
      if (!active || failed) { attached.destroy(); return; }
      surface.current = attached;
      changeStatus('ready');
    }
    void initialize().catch(fail);
    return () => {
      active = false;
      surface.current = null;
      attached?.destroy();
      device?.removeEventListener('uncapturederror', fail);
      context?.unconfigure();
      device?.destroy();
    };
  }, [revision, force2D]);

  useLayoutEffect(() => {
    if (!force2D && status === 'ready' && surface.current) {
      try {
        surface.current.paint(lights, width, height);
        return;
      } catch {
        surface.current = null;
        changeStatus('lost');
      }
    }
    if (!('CanvasRenderingContext2D' in window)) return;
    const ctx = cpuCanvas.current?.getContext('2d');
    if (ctx) paintAtlasLights2D(ctx, lights, width, height);
  }, [status, lights, width, height, force2D]);
  useLayoutEffect(() => {
    if (bodies.current) paintBodies(bodies.current, { camera, hierarchy, width, height, quality, dust });
  }, [camera, hierarchy, width, height, quality, dust]);

  const showingGpu = !force2D && status === 'ready';
  const canvasClass = 'pointer-events-none absolute inset-0 h-full w-full';
  return <>
    <canvas ref={glCanvas} aria-hidden="true" width={width} height={height} className={`${canvasClass} ${showingGpu ? 'visible' : 'invisible'}`} />
    <canvas ref={cpuCanvas} aria-hidden="true" width={width} height={height} className={`${canvasClass} ${showingGpu ? 'invisible' : 'visible'}`} />
    <canvas ref={bodies} aria-hidden="true" width={width} height={height} className={canvasClass} />
    {!force2D && status === 'lost' && <div className="absolute bottom-3 right-3 z-20 flex flex-wrap items-center gap-2 rounded-md bg-[#080e1c]/90 px-2.5 py-1.5 text-xs text-slate-200">
      <span role="status">L’affichage rapide s’est arrêté. La carte peut bouger moins bien.</span>
      <button type="button" className="underline focus-visible:outline-cyan-300" onClick={() => {
        changeStatus('initializing');
        setRevision((previous) => previous + 1);
      }}>Relancer l’affichage rapide</button>
    </div>}
  </>;
}
