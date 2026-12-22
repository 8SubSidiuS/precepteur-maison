'use client';

import { useEffect, useRef, useState } from 'react';
import type { Vec3 } from '@/engines/cosmos/types';

export interface PlanetDisc {
  readonly center: readonly [number, number];
  readonly radius: number;
  readonly color: string;
  /** Unit vector from the body toward the Sun in camera axes (+Y up, +Z toward the viewer). */
  readonly sunlight: Vec3;
  readonly emissive: boolean;
}

const shader = `
struct Disc { centerRadius: vec4f, color: vec4f, sunlight: vec4f }
@group(0) @binding(0) var<storage, read> discs: array<Disc>;
struct Output {
  @builtin(position) clip: vec4f,
  @location(0) local: vec2f,
  @location(1) @interpolate(flat) index: u32,
}
@vertex fn vertex(@builtin(vertex_index) i: u32, @builtin(instance_index) index: u32) -> Output {
  let corner = vec2f(f32(i % 2u), f32(i / 2u)) * 2.0 - 1.0;
  let d = discs[index].centerRadius;
  var out: Output;
  out.clip = vec4f(d.xy + corner * d.zw, 0.0, 1.0);
  out.local = corner;
  out.index = index;
  return out;
}
@fragment fn fragment(in: Output) -> @location(0) vec4f {
  let r2 = dot(in.local, in.local);
  if (r2 > 1.0) { discard; }
  let normal = vec3f(in.local, sqrt(max(0.0, 1.0 - r2)));
  let disc = discs[in.index];
  let diffuse = max(0.0, dot(normal, disc.sunlight.xyz));
  let lit = select(0.035 + 0.965 * diffuse, 0.65 + 0.35 * normal.z, disc.sunlight.w > 0.5);
  return vec4f(disc.color.rgb * pow(lit, 1.0 / 2.2), 1.0);
}`;
interface Resources {
  device: GPUDevice;
  context: GPUCanvasContext;
  pipeline: GPURenderPipeline;
  buffer: GPUBuffer;
  bindGroup: GPUBindGroup;
}
const MAX_DISCS = 32;

function paint(resources: Resources, discs: readonly PlanetDisc[], width: number, height: number) {
  const {device, context, pipeline, buffer, bindGroup} = resources;
  const values = new Float32Array(discs.length * 12);
  discs.forEach(({ center: [x, y], radius, color, sunlight, emissive }, i) => {
    const rgb = parseInt(color.slice(1), 16);
    values.set([2 * x / width - 1, 1 - 2 * y / height, 2 * radius / width, 2 * radius / height,
      (rgb >>> 16) / 255, ((rgb >> 8) & 255) / 255, (rgb & 255) / 255, 1,
      ...sunlight, Number(emissive)], i * 12);
  });
  device.queue.writeBuffer(buffer, 0, values);
  const encoder = device.createCommandEncoder();
  const pass = encoder.beginRenderPass({colorAttachments: [{view: context.getCurrentTexture().createView(),
    clearValue: [0, 0, 0, 0], loadOp: 'clear', storeOp: 'store'}]});
  pass.setPipeline(pipeline);
  pass.setBindGroup(0, bindGroup);
  pass.draw(4, discs.length);
  pass.end();
  device.queue.submit([encoder.finish()]);
}

export function GpuPlanetDiscs({ discs, width, height, onReady }: {
  discs: readonly PlanetDisc[]; width: number; height: number; onReady: (ready: boolean) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const live = useRef<Resources | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [retry, setRetry] = useState(0);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    let device: GPUDevice | undefined;
    let context: GPUCanvasContext | null = null;
    function fail() {
      if (!active) return;
      live.current = null;
      onReady(false);
      setLoaded(false);
      setFailed(true);
    }
    async function init() {
      if (!navigator.gpu) return;
      const adapter = await navigator.gpu.requestAdapter();
      if (!adapter || !active) return;
      device = await adapter.requestDevice();
      if (!active) { device.destroy(); return; }
      context = canvas.current?.getContext('webgpu') ?? null;
      if (!context) { fail(); return; }
      device.addEventListener('uncapturederror', fail);
      void device.lost.then(fail);
      const format = navigator.gpu.getPreferredCanvasFormat();
      context.configure({device, format, alphaMode: 'premultiplied'});
      const module = device.createShaderModule({label: 'Sphères du planétaire', code: shader});
      const pipeline = await device.createRenderPipelineAsync({
        layout: 'auto', vertex: {module, entryPoint: 'vertex'}, fragment: {module, entryPoint: 'fragment', targets: [{format}]},
        primitive: {topology: 'triangle-strip'},
      });
      if (!active) return;
      const buffer = device.createBuffer({size: MAX_DISCS * 48, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST});
      const bindGroup = device.createBindGroup({layout: pipeline.getBindGroupLayout(0), entries: [{binding: 0, resource: {buffer}}]});
      live.current = {device, context, pipeline, buffer, bindGroup};
      setLoaded(true);
    }
    void init().catch(fail);
    return () => {
      active = false;
      live.current = null;
      device?.removeEventListener('uncapturederror', fail);
      context?.unconfigure();
      device?.destroy();
      onReady(false);
    };
  }, [retry, onReady]);

  useEffect(() => {
    function render() {
      if (!loaded || !live.current || document.hidden) return;
      try {
        if (discs.length > MAX_DISCS) throw new Error('Capacité du planétaire dépassée');
        paint(live.current, discs, width, height);
        onReady(true);
      } catch {
        onReady(false);
        setFailed(true);
        setLoaded(false);
      }
    }
    render();
    document.addEventListener('visibilitychange', render);
    return () => document.removeEventListener('visibilitychange', render);
  }, [discs, width, height, loaded, onReady]);
  return <>
    <canvas ref={canvas} width={2 * width} height={2 * height} aria-hidden="true"
      data-testid="planetarium-gpu" className="pointer-events-none absolute inset-0 h-full w-full"
      style={{ visibility: loaded ? 'visible' : 'hidden' }} />
    {failed && <button type="button" className="absolute bottom-2 right-2 rounded-btn bg-slate-900 px-2 py-1 text-xs text-white"
      onClick={() => { setFailed(false); setRetry((n) => n + 1); }}>Réessayer l’affichage en relief</button>}
  </>;
}
