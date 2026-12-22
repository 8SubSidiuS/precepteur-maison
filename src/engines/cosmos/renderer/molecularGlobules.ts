import { skinLevels, addSkin, fibreVolume, fibreClip, sampleFibres, fibreExtinction } from './dustFibres';
import { sampleVolume } from './volumeSample';
import { add3, cross3, dot3, normalize3, scale3, sub3 } from '../physics/ephemeris';
import type { Vec3 } from '../types';
import { fromMaterial, wallTip } from './cloudWall';
import { noise, terrain } from './terrainNoise';

export const globuleSize = 128;
// Position of the illuminating association in coordinates of the embedded volume.
export const globuleLamp: Vec3 = [-0.26, 0.13, -1.12];
const across = normalize3(cross3(wallTip, [0, 0, 1])),
  up = cross3(wallTip, across);
const clamp = (x: number) => Math.max(0, Math.min(1, x));
const frames = new Map<number, ReturnType<typeof makeFrame>>();
function makeFrame(variant: number) {
  const radius = 0.177 + 0.012 * (variant % 4);
  const axes = [fromMaterial(across, variant), fromMaterial(up, variant), fromMaterial(wallTip, variant)] as const;
  const offset = scale3(
    add3(scale3(axes[0], globuleLamp[0]), add3(scale3(axes[1], globuleLamp[1]), scale3(axes[2], globuleLamp[2]))),
    -radius,
  );
  return { radius, axes, offset };
}
export function globuleFrame(variant: number) {
  let f = frames.get(variant);
  if (!f) {
    f = makeFrame(variant);
    frames.set(variant, f);
  }
  return f;
}

let material: Uint8Array | undefined;
/** Embedded cold gas. The z axis points away from the ionizing association.
 * RGB stores thin surface emission, extinction and scattered starlight.
 * The shapes and relative positions inside the region are illustrative. */
export function globuleVolume() {
  if (material) return material;
  const n = globuleSize,
    data = new Uint8Array(n ** 3 * 3);
  const slices = [new Float32Array(n * n), new Float32Array(n * n)];
  const cell = 2 / (n - 1);
  for (let iz = 0; iz < n; iz++) {
    const previous = slices[1 - (iz % 2)],
      column = slices[iz % 2];
    for (let iy = 0; iy < n; iy++)
      for (let ix = 0; ix < n; ix++) {
        const x = (2 * ix) / (n - 1) - 1,
          y = (2 * iy) / (n - 1) - 1,
          z = (2 * iz) / (n - 1) - 1;
        const r2 = x * x + y * y + z * z;
        const j = iy * n + ix;
        if (r2 >= 1) {
          column[j] = 0;
          continue;
        }
        const curl = terrain(2.9 * x + 3, 3.6 * y + 11, 3 * z + 2) - 0.5;
        const rough = terrain(9 * x + 2 * curl, 10 * y - 3 * curl, 7 * z + 4) - 0.5;
        const grain = noise(32 * x + 4 * rough, 39 * y - 5 * curl, 26 * z + 7) - 0.5;
        const drag = clamp(z + 0.23);
        const u = x + 0.035 - 0.28 * curl - 0.095 * rough - 0.12 * drag * Math.sin(6 * z);
        const v = y - 0.05 + 0.22 * curl - 0.078 * rough + 0.13 * drag;
        const head = Math.hypot(u / 0.3, v / 0.23, (z + 0.24) / 0.27);
        const lobe = Math.hypot((u - 0.175) / 0.16, (v + 0.045) / 0.18, (z + 0.17) / 0.2);
        const neck = 0.08 + 0.13 * (1 - drag) ** 2 + 0.024 * Math.sin(13 * z) + 0.035 * rough;
        const wake = Math.hypot((u + 0.015) / neck, (v - 0.015) / (0.8 * neck), Math.max(0, -z - 0.16) * 9);
        const split = Math.hypot(
          (u - 0.054 - 0.15 * drag) / (0.058 + 0.035 * drag),
          (v + 0.095) / 0.09,
          (z - 0.25) / 0.57,
        );
        const satellite = Math.hypot(
          (x + 0.5 - 0.09 * curl) / 0.13,
          (y - 0.19 + 0.05 * rough) / 0.11,
          (z + 0.04) / 0.21,
        );
        const fragment = Math.hypot(
          (x - 0.37 + 0.08 * curl) / 0.105,
          (y + 0.22 - 0.03 * grain) / 0.08,
          (z + 0.43) / 0.12,
        );
        const flute = noise(25 * u + 3 * curl, 20 * v - 4 * rough, 5 * z + 2 * curl) - 0.5;
        const edge =
          Math.min(head, lobe, wake, split, satellite, fragment) - 1 + 0.27 * rough + 0.1 * grain + 0.13 * flute;
        const fade = clamp((1 - r2) * 6);
        const rho = fade * clamp(0.49 - 3.5 * edge) * (0.82 + 0.5 * curl + 0.4 * rough);
        const i = 3 * (iz * n * n + j);
        // Trace toward the finite source through the preceding slice. Adjacent columns
        // diverge as they leave the lamp, allowing a knot to cast a widening shadow.
        const slopeX = (x - globuleLamp[0]) / (z - globuleLamp[2]),
          slopeY = (y - globuleLamp[1]) / (z - globuleLamp[2]);
        const px = Math.max(0, Math.min(n - 1, ix - slopeX)),
          py = Math.max(0, Math.min(n - 1, iy - slopeY));
        const bx = Math.min(n - 2, Math.floor(px)),
          by = Math.min(n - 2, Math.floor(py)),
          fx = px - bx,
          fy = py - by,
          at = by * n + bx;
        const incoming =
          (1 - fy) * ((1 - fx) * previous[at] + fx * previous[at + 1]) +
          fy * ((1 - fx) * previous[at + n] + fx * previous[at + n + 1]);
        const tau = rho * 26 * cell * Math.sqrt(1 + slopeX * slopeX + slopeY * slopeY);
        const direct = Math.exp(-incoming - 0.5 * tau);
        column[j] = incoming + tau;
        const skin = Math.exp(-(((edge - 0.15) / 0.13) ** 2));
        const lace = clamp(0.44 + 1.65 * rough + 0.84 * grain);
        const rind = Math.exp(-(((edge - 0.27) / 0.23) ** 2));
        const rib = Math.exp(-((8 * (flute + 0.3 * rough + 0.14 * grain)) ** 2));
        data[i] = 255 * clamp(fade * direct * (skin * (0.08 + 2.65 * lace * lace) + rind * 0.83 * rib));
        data[i + 1] = 255 * clamp(rho);
        data[i + 2] =
          255 *
          clamp(
            fade *
              (direct * (skin * 0.15 + rho * 0.16) * (0.38 + 1.3 * lace) +
                (0.025 + 0.19 * rib) * rind +
                0.22 * (1 - 0.55 * direct) * Math.exp(-((edge / 0.25) ** 2)) * (0.22 + 2.7 * lace * lace)),
          );
      }
  }
  return (material = data);
}

export function globuleObserver(eye: Vec3, center: Vec3, radius: number, variant: number, lamp: Vec3) {
  const frame = globuleFrame(variant);
  const origin = add3(center, scale3(add3(lamp, frame.offset), radius));
  const unit = radius * frame.radius;
  const orientation = (v: Vec3): Vec3 => [dot3(v, frame.axes[0]), dot3(v, frame.axes[1]), dot3(v, frame.axes[2])];
  const localEye = scale3(orientation(sub3(eye, origin)), 1 / unit);
  return { localEye, orientation, unit, origin, frame };
}

/** Forward chord in a unit ball, clipped to the actual emitter or to the
 * bounds of its parent cloud. Camera rays need not be unit vectors. */
export function globuleClip(
  o: Vec3,
  dx: number,
  dy: number,
  dz: number,
  near: number,
  far: number,
  span: Float64Array,
) {
  const a = dx * dx + dy * dy + dz * dz;
  const b = o[0] * dx + o[1] * dy + o[2] * dz;
  const cx = o[1] * dz - o[2] * dy,
    cy = o[2] * dx - o[0] * dz,
    cz = o[0] * dy - o[1] * dx;
  const disc = a - cx * cx - cy * cy - cz * cz;
  if (disc <= 0 || a <= 0) return false;
  const root = Math.sqrt(disc);
  span[0] = Math.max(near, (-b - root) / a);
  span[1] = Math.min(far, (-b + root) / a);
  return span[1] > span[0];
}
/** A finite sightline already clipped to the unit globule in double precision. */
export interface DustSegment {
  start: Vec3;
  delta: Vec3;
  weight: number;
  fibreWeight: number;
}
export type GlobuleTransmission = ((p: Vec3) => number) & { segment(p: Vec3): DustSegment | null };
export function globuleTransmission(
  eye: Vec3,
  center: Vec3,
  radius: number,
  variant: number,
  lamp: Vec3,
  weight: number,
  fibreWeight = 1,
) {
  const { localEye: o, frame, unit } = globuleObserver(eye, center, radius, variant, lamp);
  const [across, up, axis] = frame.axes;
  const skinSample = new Float32Array(4),
    skinEnd = new Float32Array(4),
    skinNext = new Float32Array(4);
  const material = new Float32Array(3),
    span = new Float64Array(2);
  let dx = 0,
    dy = 0,
    dz = 0;
  function clip(p: Vec3) {
    const x = (p[0] - eye[0]) / unit,
      y = (p[1] - eye[1]) / unit,
      z = (p[2] - eye[2]) / unit;
    dx = x * across[0] + y * across[1] + z * across[2];
    dy = x * up[0] + y * up[1] + z * up[2];
    dz = x * axis[0] + y * axis[1] + z * axis[2];
    return globuleClip(o, dx, dy, dz, 0, 1, span);
  }
  function segment(p: Vec3): DustSegment | null {
    if (!clip(p)) return null;
    const t = span[0],
      dt = span[1] - t;
    return {
      start: [o[0] + t * dx, o[1] + t * dy, o[2] + t * dz],
      delta: [dt * dx, dt * dy, dt * dz],
      weight,
      fibreWeight,
    };
  }
  function transmission(p: Vec3) {
    if (!clip(p)) return 1;
    const ds = (span[1] - span[0]) / 24;
    let column = 0;
    const voxels = globuleVolume();
    for (let i = 0; i < 24; i++) {
      const t = span[0] + (i + 0.5) * ds;
      sampleVolume(voxels, o[0] + t * dx, o[1] + t * dy, o[2] + t * dz, material, globuleSize);
      column += material[1];
    }
    const length = Math.hypot(dx, dy, dz);
    let tau = 26 * column * ds * length;
    if (fibreWeight > 0 && fibreClip(o, dx, dy, dz, span[0], span[1], span)) {
      const spanLength = (span[1] - span[0]) * length;
      const n = Math.min(192, Math.max(1, Math.ceil(spanLength / 0.004)));
      let dust = 0;
      const data = fibreVolume(globuleLamp),
        layers = skinLevels(globuleLamp);
      const step = (span[1] - span[0]) / n,
        stepX = dx * step,
        stepY = dy * step,
        stepZ = dz * step;
      for (let j = 0; j < n; j++) {
        const t = span[0] + (j + 0.5) * step;
        const x = o[0] + t * dx,
          y = o[1] + t * dy,
          z = o[2] + t * dz;
        sampleFibres(data, x, y, z, material);
        addSkin(layers, x, y, z, stepX, stepY, stepZ, 0, material, skinSample, skinEnd, skinNext);
        dust += material[1];
      }
      tau += (fibreWeight * fibreExtinction * dust * spanLength) / n;
    }
    return Math.exp(-weight * tau);
  }
  return Object.assign(transmission, { segment });
}
