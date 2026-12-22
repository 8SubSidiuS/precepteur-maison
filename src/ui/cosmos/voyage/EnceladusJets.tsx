'use client';

import { useLayoutEffect, useRef } from 'react';
import type { Vec3 } from '@/engines/cosmos/types';
import { dot3, normalize3, scale3, sub3 } from '@/engines/cosmos/physics/ephemeris';
import { iceRadius, type IceMoon } from '@/engines/cosmos/renderer/enceladus';
import type { FlightCamera } from '@/engines/cosmos/renderer/planetFlight';
import { directLight, type FlightBlocker } from '@/engines/cosmos/renderer/flightShadow';

import { iceOccludes, plumeSamples } from '@/engines/cosmos/renderer/enceladusPlumes';
import { getSolarSlopes } from '@/engines/cosmos/renderer/solarTerrain';
import { plumeField } from '@/engines/cosmos/renderer/plumeField';

// Sample a steady column of micron-sized ice grains around each measured jet axis.
// Width, falloff and scattering are illustrative. Samples are world-space volumes.
export function EnceladusJets({
  moon,
  moving,
  centre,
  camera,
  w,
  h,
  blocker,
  solarRadius,
}: {
  moon: IceMoon;
  moving: boolean;
  centre: Vec3;
  camera: FlightCamera;
  w: number;
  h: number;
  blocker: FlightBlocker | null;
  solarRadius: number;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const kernelRef = useRef<HTMLCanvasElement | null>(null);
  const lights = useRef<{
    samples: ReturnType<typeof plumeSamples>;
    key: string;
    power: Float32Array;
  } | null>(null);
  const field = useRef<ReturnType<typeof plumeField>>(null);
  const shape = getSolarSlopes('enceladus')?.shape;
  useLayoutEffect(() => {
    field.current = plumeField();
    return () => {
      field.current?.release();
      field.current = null;
    };
  }, []);
  useLayoutEffect(() => {
    const el = canvas.current,
      ctx = el?.getContext('2d');
    if (!el || !ctx) return;
    if (w < 1 || h < 1) return;
    const density = Math.min(
      2,
      window.devicePixelRatio || 1,
      moving ? Math.sqrt((field.current ? 260000 : 80000) / (w * h)) : Infinity,
    );
    const width = Math.max(1, Math.round(w * density)),
      height = Math.max(1, Math.round(h * density));
    if (el.width !== width) el.width = width;
    if (el.height !== height) el.height = height;
    ctx.resetTransform();
    ctx.clearRect(0, 0, width, height);
    ctx.scale(el.width / w, el.height / h);
    ctx.globalCompositeOperation = 'lighter';
    const local = (v: Vec3): Vec3 => [dot3(v, moon.zero), dot3(v, moon.east), dot3(v, moon.north)];
    const eye = local(scale3(sub3(camera.eye, centre), 1 / iceRadius));
    const sun = local(normalize3(scale3(centre, -1)));
    const shadows = blocker ? [blocker] : [];
    const key = JSON.stringify([sun, solarRadius, blocker]);
    const samples = plumeSamples(shape);
    if (!lights.current || lights.current.key !== key || lights.current.samples !== samples) {
      lights.current = { samples, key, power: new Float32Array(samples.length).fill(-1) };
    }
    const { power } = lights.current;
    // Transform the three camera axes once. A cold field can contain tens
    // of thousands of samples. Reject them before allocating world vectors.
    const front = local(camera.front),
      right = local(camera.right),
      up = local(camera.up);
    const discs: number[] = [];
    for (let i = 0; i < samples.length; i++) {
      const { p, width, weight, preview } = samples[i];
      if ((moving && !preview) || power[i] === 0) continue;
      const a = eye[0] - p[0],
        b = eye[1] - p[1],
        c = eye[2] - p[2];
      const depth = a * front[0] + b * front[1] + c * front[2];
      if (depth <= 0) continue;
      const scale = camera.focal / depth;
      const radius = width * scale;
      const x = camera.cx - scale * (a * right[0] + b * right[1] + c * right[2]);
      if (x < -radius || x > w + radius) continue;
      const y = camera.cy + scale * (a * up[0] + b * up[1] + c * up[2]);
      if (y < -radius || y > h + radius) continue;
      const distance = Math.sqrt(a * a + b * b + c * c);
      const phase =
        0.045 + 0.955 * Math.exp(-3.6 * (1 + (a * sun[0] + b * sun[1] + c * sun[2]) / distance));
      if (weight * 1.55e-7 * phase < 0.0015) continue;
      // Illumination depends on the Sun, terrain and eclipse but not the
      // pilot. Resolve only potentially visible samples, then reuse it.
      if (power[i] < 0)
        power[i] = iceOccludes(p, sun, Infinity, shape)
          ? 0
          : weight * 1.55e-7 * directLight(shadows, sun, solarRadius, ...p);
      const strength = power[i] * phase;
      if (strength < 0.0015) continue;
      const toEye: Vec3 = [a / distance, b / distance, c / distance];
      if (iceOccludes(p, toEye, distance, shape, moving)) continue;
      discs.push(x, y, radius, Math.min(0.46, strength * (moving ? 5 : 1)));
    }
    el.dataset.samples = String(discs.length / 4);
    if (field.current?.draw(ctx, discs, w, h)) {
      el.dataset.backend = 'webgl2';
      return;
    }
    el.dataset.backend = 'software';
    const kernel = kernelRef.current ?? document.createElement('canvas');
    if (!kernelRef.current) {
      kernelRef.current = kernel;
      kernel.width = kernel.height = 64;
      const brush = kernel.getContext('2d')!;
      const glow = brush.createRadialGradient(32, 32, 0, 32, 32, 32);
      for (const [r, a] of [
        [0, 1],
        [0.23, 0.76],
        [0.5, 0.27],
        [0.75, 0.047],
        [1, 0],
      ])
        glow.addColorStop(r, `rgba(202,218,229,${a})`);
      brush.fillStyle = glow;
      brush.fillRect(0, 0, 64, 64);
    }
    for (let i = 0; i < discs.length; i += 4) {
      const radius = discs[i + 2];
      ctx.globalAlpha = discs[i + 3];
      ctx.drawImage(kernel, discs[i] - radius, discs[i + 1] - radius, 2 * radius, 2 * radius);
    }
  }, [moon, centre, camera, w, h, blocker, solarRadius, shape, moving]);
  return <canvas aria-hidden="true" className="enceladus-jets" ref={canvas} />;
}
