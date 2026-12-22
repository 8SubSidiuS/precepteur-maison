import { dot3, norm3, normalize3, scale3 } from '../physics/ephemeris';
import type { Vec3 } from '../types';
import { halleyDustPhase, screenClouds, type HalleyEnvironment, type CometView } from './halleyFlight';
import { hitNucleus, nucleusAxes, toNucleusAxes } from './halleySurface';

export function halleyFrame(
  env: HalleyEnvironment,
  camera: CometView,
  w: number,
  h: number,
  dust: boolean,
  ions: boolean,
) {
  const axes = nucleusAxes(env.toLocal),
    body = (v: Vec3) => toNucleusAxes(v, axes);
  const range = norm3(camera.eye),
    clouds = screenClouds(env, camera, w, h, dust, ions);
  // A camera exposed for a nearby dark nucleus must reduce the gain on intervening dust.
  const gain = 0.00065 + 0.99935 / (1 + (350000 / range) ** 0.85);
  return {
    w,
    h,
    f: camera.focal,
    clouds,
    eye: body(camera.eye),
    right: body(camera.right),
    up: body(camera.up),
    look: body(scale3(camera.front, -1)),
    sun: body([-1, 0, 0]),
    // Local parallel sunlight, in camera coordinates. Evaluate the phase along
    // each ray even when the camera is embedded in the emitting volume.
    phaseSun: [-camera.right[0], -camera.up[0], camera.front[0]] as Vec3,
    solarAu: env.distanceAu,
    gain,
    near: range < camera.focal * 35,
  };
}
export type HalleyFrame = ReturnType<typeof halleyFrame>;
// Approximation to the standard normal CDF, with exact asymptotes away from the cloud.
function cdf(x: number) {
  if (x < -4.2) return 0;
  if (x > 4.2) return 1;
  return 0.5 + 0.5 * Math.tanh(0.79788456 * x * (1 + 0.044715 * x * x));
}
// Integral of an affine weight against a standard normal. Three intervals
// give each finite filament a flat core and two continuously fading ends.
function rampIntegral(lo: number, hi: number, slope: number, offset: number) {
  if (hi <= lo) return 0;
  return (
    offset * (cdf(hi) - cdf(lo)) + slope * 0.39894228 * (Math.exp(-0.5 * lo * lo) - Math.exp(-0.5 * hi * hi))
  );
}
function column(lo: number, hi: number, axisAtMean: number, axisPerSigma: number, clip: number) {
  lo = Math.max(-4.2, lo);
  hi = Math.min(4.2, hi);
  if (lo >= hi) return 0;
  if (clip < 0) return cdf(hi) - cdf(lo);
  if (axisPerSigma < 0) {
    axisAtMean = -axisAtMean;
    axisPerSigma = -axisPerSigma;
  }
  const middle = clip * 0.53,
    edge = clip - middle;
  if (axisPerSigma < 1e-5)
    return (cdf(hi) - cdf(lo)) * Math.min(1, Math.max(0, (clip - Math.abs(axisAtMean)) / edge));
  const z0 = (-clip - axisAtMean) / axisPerSigma,
    z1 = (-middle - axisAtMean) / axisPerSigma;
  const z2 = (middle - axisAtMean) / axisPerSigma,
    z3 = (clip - axisAtMean) / axisPerSigma;
  if (hi <= z0 || lo >= z3) return 0;
  const left = Math.max(lo, z1),
    right = Math.min(hi, z2);
  return Math.max(
    0,
    rampIntegral(Math.max(lo, z0), Math.min(hi, z1), axisPerSigma / edge, (clip + axisAtMean) / edge) +
      (right > left ? cdf(right) - cdf(left) : 0) +
      rampIntegral(Math.max(lo, z2), Math.min(hi, z3), -axisPerSigma / edge, (clip - axisAtMean) / edge),
  );
}
export function halleyPixels(frame: HalleyFrame) {
  const { w, h, f, eye, look, up, right, sun, solarAu } = frame,
    n = w * h;
  const phases = new Float32Array(n);
  const linear = new Float32Array(n * 3),
    depth = new Float32Array(n).fill(Infinity);
  if (frame.near) {
    const z = -dot3(eye, look),
      cx = w / 2 - (f * dot3(eye, right)) / z,
      cy = h / 2 + (f * dot3(eye, up)) / z;
    const bound = (12 * f) / Math.max(0.1, z - 9.2);
    for (let y = Math.max(0, Math.floor(cy - bound)); y < Math.min(h, cy + bound); y++)
      for (let x = Math.max(0, Math.floor(cx - bound)); x < Math.min(w, cx + bound); x++) {
        const u = (x + 0.5 - w / 2) / f,
          v = (h / 2 - y - 0.5) / f;
        const dir = normalize3([
          look[0] + u * right[0] + v * up[0],
          look[1] + u * right[1] + v * up[1],
          look[2] + u * right[2] + v * up[2],
        ]);
        const hit = hitNucleus(eye, dir, sun, solarAu);
        if (hit) {
          const idx = y * w + x;
          depth[idx] = hit.distance / Math.sqrt(1 + u * u + v * v);
          linear.set([hit.light, hit.light * 0.925, hit.light * 0.84], 3 * idx);
        }
      }
  }
  for (const cloud of frame.clouds) {
    const {
      centre: [cx, cy, cz],
      axis: [ax, ay, az],
      ratio,
      clip,
      width,
      light,
      bounds: [left, top, end, bottom],
    } = cloud;
    const r2 = ratio * ratio,
      k = 1 - r2;
    for (let y = top; y < bottom; y++) {
      const v = (h / 2 - y - 0.5) / f,
        py = (v * cz - cy) / width;
      for (let x = left; x < end; x++) {
        const u = (x + 0.5 - w / 2) / f,
          px = (u * cz - cx) / width,
          ds = u * u + v * v + 1,
          da = u * ax + v * ay + az,
          pa = px * ax + py * ay;
        const A = ds - k * da * da,
          B = px * u + py * v - k * pa * da,
          shift = B / A;
        const mx = px - u * shift,
          my = py - v * shift,
          mz = -shift,
          ma = mx * ax + my * ay + mz * az;
        const perp = (mx - ma * ax) ** 2 + (my - ma * ay) ** 2 + (mz - ma * az) ** 2 + r2 * ma * ma;
        if (perp > 12.6) continue;
        const root = Math.sqrt(A),
          idx = y * w + x;
        const vis = column(
          (-cz / width + shift) * root,
          ((depth[idx] - cz) / width + shift) * root,
          pa - da * shift,
          da / root,
          clip,
        );
        if (vis <= 0) continue;
        let weight = Math.exp(-0.5 * perp) * Math.sqrt(ds / A) * vis * frame.gain;
        if (cloud.scatters) {
          if (!phases[idx]) {
            const s = frame.phaseSun;
            phases[idx] = halleyDustPhase(-(u * s[0] + v * s[1] + s[2]) / Math.sqrt(ds));
          }
          weight *= phases[idx];
        }
        for (let c = 0; c < 3; c++) linear[idx * 3 + c] += light[c] * weight;
      }
    }
  }
  const out = new Uint8ClampedArray(n * 4);
  for (let i = 0; i < n; i++) {
    const r = Math.sqrt(-Math.expm1(-linear[i * 3])),
      g = Math.sqrt(-Math.expm1(-linear[i * 3 + 1])),
      b = Math.sqrt(-Math.expm1(-linear[i * 3 + 2]));
    const a = Number.isFinite(depth[i]) ? 1 : Math.max(r, g, b);
    if (a) {
      out[i * 4] = (255 * r) / a;
      out[i * 4 + 1] = (255 * g) / a;
      out[i * 4 + 2] = (255 * b) / a;
      out[i * 4 + 3] = 255 * a;
    }
  }
  return out;
}

export function paintHalleyFallback(frame: HalleyFrame, settled: boolean) {
  const scale = Math.min(1, Math.sqrt((settled ? 150000 : 19000) / (frame.w * frame.h)));
  const w = Math.max(1, Math.round(frame.w * scale)),
    h = Math.max(1, Math.round(frame.h * scale));
  const clouds = frame.clouds.map((cloud) => ({
    ...cloud,
    bounds: cloud.bounds.map((v, i) => {
      const value = v * (i % 2 ? h / frame.h : w / frame.w);
      return i < 2 ? Math.floor(value) : Math.ceil(value);
    }),
  }));
  return { width: w, height: h, buffer: halleyPixels({ ...frame, w, h, f: frame.f * scale, clouds }).buffer };
}
