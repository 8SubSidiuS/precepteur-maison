import shape from './halley-shape.json';
import { add3, cross3, dot3, scale3, normalize3 } from '../physics/ephemeris';
import { halleyState, HALLEY_PERIHELION_JD_TDB } from '../labs/comet';
import type { Vec3 } from '../types';
import { noise } from './terrainNoise';

// The source grid runs around the long axis. Kilometres, one radius per 5 degrees.
export const halleyRadii = Float32Array.from(shape.radiusMetres.flat(), (r) => r / 1000);
const bound = 9.2;
const ref = halleyState(HALLEY_PERIHELION_JD_TDB);
const radial = normalize3(ref.posM),
  pole = normalize3(cross3(radial, ref.velMPerS)),
  along = cross3(pole, radial);
const long = normalize3(add3(scale3(radial, 0.81), add3(scale3(along, -0.2), scale3(pole, 0.55))));
const x = normalize3(cross3(pole, long)),
  y = cross3(long, x);
// Surface attitude is illustrative, fixed in inertial space in this historical view.
export function nucleusAxes(toLocal: (v: Vec3) => Vec3) {
  return [x, y, long].map(toLocal);
}
export function toNucleusAxes(v: Vec3, axes: Vec3[]): Vec3 {
  return [dot3(v, axes[0]), dot3(v, axes[1]), dot3(v, axes[2])];
}
function radius(px: number, py: number, pz: number, r: number) {
  const u = ((Math.atan2(py, px) * 36) / Math.PI + 72) % 72;
  const t = (Math.asin(Math.max(-1, Math.min(1, pz / r))) / Math.PI + 0.5) * 36;
  const i = Math.floor(u),
    j = Math.min(35, Math.floor(t)),
    a = u - i,
    b = t - j,
    k = j * 72,
    next = (i + 1) % 72;
  return (
    (1 - b) * (halleyRadii[k + i] * (1 - a) + halleyRadii[k + next] * a) +
    b * (halleyRadii[k + 72 + i] * (1 - a) + halleyRadii[k + 72 + next] * a)
  );
}
export function nucleusSurfaceRadius(unitDirection: Vec3, axes: Vec3[]) {
  const p = toNucleusAxes(unitDirection, axes);
  return radius(p[0], p[1], p[2], 1);
}
function field(x: number, y: number, z: number, rough = false) {
  const r = Math.hypot(x, y, z);
  if (r < 2) return -1;
  const smooth = r - radius(x, y, z, r);
  return rough
    ? smooth - 0.055 * (noise(4 * x, 4 * y, 4 * z) - 0.5) - 0.016 * (noise(13 * x, 13 * y, 13 * z) - 0.5)
    : smooth;
}
export function hitNucleus(eye: Vec3, ray: Vec3, sun: Vec3, solarAu: number) {
  const centre = -dot3(eye, ray),
    forward = cross3(eye, ray),
    det = bound * bound - dot3(forward, forward);
  if (det <= 0 || centre <= 0) return null;
  const half = Math.sqrt(det),
    near = Math.max(0, centre - half),
    step = (2 * half) / 36;
  let prior = near;
  for (let i = 1; i <= 36; i++) {
    const t = near + step * i;
    if (field(eye[0] + t * ray[0], eye[1] + t * ray[1], eye[2] + t * ray[2]) <= 0) {
      let lo = prior,
        hi = t;
      for (let j = 0; j < 7; j++) {
        const m = (lo + hi) / 2;
        if (field(eye[0] + m * ray[0], eye[1] + m * ray[1], eye[2] + m * ray[2]) > 0) lo = m;
        else hi = m;
      }
      const h = (lo + hi) / 2,
        px = eye[0] + h * ray[0],
        py = eye[1] + h * ray[1],
        pz = eye[2] + h * ray[2],
        d = 0.025;
      const n = normalize3([
        field(px + d, py, pz, true) - field(px - d, py, pz, true),
        field(px, py + d, pz, true) - field(px, py - d, pz, true),
        field(px, py, pz + d, true) - field(px, py, pz - d, true),
      ]);
      const lit = Math.max(0, dot3(n, sun)),
        mu = Math.max(0.015, -dot3(n, ray));
      let sunlight = lit;
      if (lit > 0)
        for (let s = 0.12; s < 16; s = s * 1.5 + 0.09) {
          if (
            field(
              px + sun[0] * s + n[0] * 0.035,
              py + sun[1] * s + n[1] * 0.035,
              pz + sun[2] * s + n[2] * 0.035,
            ) < -0.015
          ) {
            sunlight = 0;
            break;
          }
        }
      const grain =
        0.72 + 0.31 * noise(px * 2.3, py * 2.3, pz * 2.3) + 0.18 * noise(px * 27, py * 27, pz * 27);
      const light =
        (0.03 * 6 * grain * (0.008 + 0.6 * sunlight + (0.4 * sunlight) / (lit + mu))) / (solarAu * solarAu);
      return { distance: h, light };
    }
    prior = t;
  }
  return null;
}
