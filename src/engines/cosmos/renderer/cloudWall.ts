// A radial cross section through a model H II region. A young association
// illuminates the inner surface of a partly open cavity. Dense knots protrude
// into the cavity. Use a continuous spherical field, fixed in the cloud frame.
import { noise, terrain } from './terrainNoise';
import { normalize3, cross3, add3, scale3 } from '../physics/ephemeris';
import type { Vec3 } from '../types';

// Direction of the largest sunward projection, in the material frame.
export const wallTip = normalize3([-0.43, 0.78, 0.45]);
const pillars = [
  { axis: wallTip, radius: 0.19, length: 0.24 },
  { axis: normalize3([-0.04, 0.9, 0.49]), radius: 0.121, length: 0.19 },
  { axis: normalize3([-0.7, 0.54, 0.39]), radius: 0.105, length: 0.135 },
  { axis: normalize3([0.43, 0.12, 0.8]), radius: 0.13, length: 0.19 },
  { axis: normalize3([-0.82, -0.39, 0.27]), radius: 0.2, length: 0.21 },
  { axis: normalize3([0.16, 0.56, -0.78]), radius: 0.16, length: 0.19 },
];
export const wallSize = 240;
const clamp = (x: number) => Math.min(1, Math.max(0, x));
const sign = (x: number) => (x < 0 ? -1 : 1);
let atlas: Uint8Array | undefined;

export function cloudWallMap() {
  if (atlas) return atlas;
  const data = new Uint8Array(wallSize * wallSize * 4);
  for (let j = 0; j < wallSize; j++)
    for (let i = 0; i < wallSize; i++) {
      // Octahedral encoding covers the sphere with no singularity at the poles.
      let x = (2 * i) / (wallSize - 1) - 1,
        y = (2 * j) / (wallSize - 1) - 1;
      let z = 1 - Math.abs(x) - Math.abs(y);
      if (z < 0) {
        const u = x;
        x = sign(x) * (1 - Math.abs(y));
        y = sign(y) * (1 - Math.abs(u));
      }
      const length = Math.hypot(x, y, z);
      x /= length;
      y /= length;
      z /= length;
      const billow = terrain(2.3 * x + 7, 2.1 * y + 3, 2.5 * z);
      const fold = terrain(5 * x + 1.8 * billow, 7 * y + 3 * billow, 5 * z + 4);
      const tuft = noise(17 * x + 3 * fold, 19 * y + 4 * billow, 24 * z + 3 * fold);
      const grain = noise(42 * x + 6 * fold, 51 * y + 9 * tuft, 39 * z);
      // Erosion is uneven: deep and shallow folds share the same large wall.
      const head = clamp((fold - 0.43) * 4.3);
      let finger = 0,
        headRim = 0;
      for (const p of pillars) {
        const dx = x - p.axis[0],
          dy = y - p.axis[1],
          dz = z - p.axis[2];
        const r2 = (dx * dx + dy * dy + dz * dz) / (p.radius * (0.9 + 0.28 * tuft)) ** 2;
        finger += p.length * Math.exp(-0.72 * r2);
        headRim += Math.exp(-((r2 - 1.5) ** 2) / 1.8);
      }
      const pocket = clamp(0.5 - 0.69 * x + 0.23 * y + 0.38 * z + 2.8 * (billow - 0.5) + 0.65 * finger);
      const filament = clamp(1 - Math.abs(fold + 0.18 * tuft + 0.056 * grain - 0.63) * 19) ** 2;
      const radius =
        0.38 +
        0.31 * billow +
        0.13 * fold -
        0.12 * head ** 3 -
        finger +
        0.051 * (tuft - 0.5) +
        0.015 * (grain - 0.5);
      const lace = clamp(1 - 7 * Math.abs(tuft + 0.32 * (grain - 0.5) - 0.52));
      const k = (j * wallSize + i) * 4;
      data[k] = Math.round(255 * radius);
      data[k + 1] = Math.round(
        255 * clamp(pocket * (0.16 + 0.52 * head + 0.26 * tuft + 1.2 * finger + 0.25 * filament)),
      );
      data[k + 2] = Math.round(
        255 *
          clamp(
            pocket *
              (0.055 + 0.56 * fold ** 2 + 0.28 * lace + 0.24 * grain ** 3 + 0.46 * filament + 0.33 * headRim),
          ),
      );
      data[k + 3] = Math.round(255 * clamp(0.24 + 0.53 * tuft + 0.18 * grain));
    }
  return (atlas = data);
}

/** Sample normalized radius, swept-up gas, rim emission and fine folds.
 * Coordinates are relative to the ionizing source in units of cloud radius. */
function wallDirection(data: Uint8Array, x: number, y: number, z: number, out: Float32Array) {
  const length = Math.abs(x) + Math.abs(y) + Math.abs(z);
  let u = x / length,
    v = y / length;
  if (z < 0) {
    const a = u;
    u = sign(u) * (1 - Math.abs(v));
    v = sign(v) * (1 - Math.abs(a));
  }
  const s = (0.5 + 0.5 * u) * (wallSize - 1),
    t = (0.5 + 0.5 * v) * (wallSize - 1);
  const i = Math.min(wallSize - 2, Math.floor(s)),
    j = Math.min(wallSize - 2, Math.floor(t));
  const a = s - i,
    b = t - j,
    k = 4 * (j * wallSize + i),
    next = k + 4 * wallSize;
  for (let c = 0; c < 4; c++)
    out[c] =
      ((1 - b) * ((1 - a) * data[k + c] + a * data[k + 4 + c]) +
        b * ((1 - a) * data[next + c] + a * data[next + 4 + c])) /
      255;
}

// Invert the identical signed permutation used when sampling the wall.
export function fromMaterial(q: Vec3, variant: number): Vec3 {
  const a = q[0],
    b = q[1] * (variant % 2 ? -1 : 1),
    c = q[2];
  return variant % 3 === 0 ? [a, b, c] : variant % 3 === 1 ? [c, a, b] : [b, c, a];
}
export function toMaterial(q: Vec3, variant: number): Vec3 {
  const [x, y, z] = q,
    flip = variant % 2 ? -1 : 1;
  return variant % 3 === 0 ? [x, flip * y, z] : variant % 3 === 1 ? [y, flip * z, x] : [z, flip * x, y];
}
export function sampleWall(q: Vec3, out: Float32Array) {
  wallDirection(cloudWallMap(), ...q, out);
}
export function wallLandmark(variant: number, lamp: Vec3) {
  const s = new Float32Array(4);
  wallDirection(cloudWallMap(), ...wallTip, s);
  const axis = fromMaterial(wallTip, variant),
    tangent = fromMaterial(normalize3(cross3(wallTip, [0, 0, 1])), variant);
  return {
    center: add3(lamp, scale3(axis, s[0])),
    // Enter the cavity on the lit side and look obliquely across the crest.
    eye: normalize3(add3(scale3(axis, -0.56), scale3(tangent, 0.83))),
  };
}

export function resolveCloudWall(
  material: Float32Array,
  detail: Float32Array,
  lamp: Vec3,
  variant: number,
  x: number,
  y: number,
  z: number,
  weight: number,
  step: number,
) {
  const dx = x - lamp[0],
    dy = y - lamp[1],
    dz = z - lamp[2];
  const d2 = dx * dx + dy * dy + dz * dz;
  if (d2 > 0.78 * 0.78 || d2 < 1e-12 || weight <= 0) return;
  // Cube symmetries give the separate chambers fixed, distinct orientations.
  const flip = variant % 2 ? -1 : 1;
  wallDirection(
    cloudWallMap(),
    variant % 3 === 0 ? dx : variant % 3 === 1 ? dy : dz,
    flip * (variant % 3 === 0 ? dy : variant % 3 === 1 ? dz : dx),
    variant % 3 === 0 ? dz : variant % 3 === 1 ? dx : dy,
    detail,
  );
  const offset = Math.sqrt(d2) - detail[0],
    knot = detail[1],
    line = detail[2],
    fold = detail[3];
  const width = 0.013 + 0.017 * knot,
    sigma = Math.hypot(width, step * 0.29);
  // Broaden an unresolved skin by the ray interval and preserve its column.
  const q = (offset + 0.012) / sigma,
    glow = (Math.exp(-0.5 * q * q) * width) / sigma;
  const back = (offset - 0.03) / (0.028 + 0.055 * knot);
  const dust = Math.exp(-0.5 * back * back) * knot;
  const crease = (offset + 0.049 + 0.026 * fold) / (0.009 + 0.6 * sigma);
  const seam = Math.exp(-0.5 * crease * crease) * fold;
  const hollow = clamp(-offset / 0.09) * weight * (0.5 + 0.5 * knot);
  material[0] = material[0] * (1 - 0.79 * hollow) + weight * line * (3.8 * glow + 1.35 * seam);
  material[1] = material[1] * (1 - 0.93 * hollow) + weight * 3.2 * dust;
  material[2] =
    material[2] * (1 - 0.56 * hollow) + weight * (0.1 + 0.58 * fold) * line * (0.28 * glow + 0.63 * seam);
}
