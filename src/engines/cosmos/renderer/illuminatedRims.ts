import type { GlobuleTransmission } from './molecularGlobules';
import { add3, cross3, dot3, norm3, normalize3, scale3, sub3 } from '../physics/ephemeris';
import type { Vec3 } from '../types';
import type { DiskView } from './galaxyLights';
import { drawGasKnots, type GasKnot } from './gasKnots';
import { wallTip, sampleWall, fromMaterial, toMaterial } from './cloudWall';
import { noise, terrain } from './terrainNoise';
import { cloudLamp } from './ionizedGas';

interface Patch {
  center: Vec3;
  bound: number;
  threshold: number;
  knots: GasKnot[];
}
let rims: Patch[] | undefined;
const amber: Vec3 = [1, 0.43, 0.19],
  pink: Vec3 = [0.91, 0.31, 0.29],
  cool: Vec3 = [0.39, 0.69, 1];
const sample = new Float32Array(4);

// Isocontours in the eroded wall, lifted onto its actual three-dimensional
// folds. A second, finer family resolves the fringes of the same illuminated gas.
const radiusAt = (p: Vec3) => {
  sampleWall(p, sample);
  return sample[0] - 0.025;
};

type RimScale = 'banks' | 'fibers' | 'crest';
interface WallNode {
  dir: Vec3;
  field: number;
}
function traceContour(knots: GasKnot[], nodes: WallNode[], tri: number[], level: number, scale: RimScale) {
  const crest = scale === 'crest',
    fine = scale !== 'banks';
  const ends: Vec3[] = [];
  for (let edge = 0; edge < 3; edge++) {
    const a = nodes[tri[edge]],
      b = nodes[tri[(edge + 1) % 3]];
    if (Math.min(a.field, b.field) >= level || Math.max(a.field, b.field) < level) continue;
    const t = (level - a.field) / (b.field - a.field);
    const q = normalize3(add3(scale3(a.dir, 1 - t), scale3(b.dir, t)));
    ends.push(q);
  }
  if (ends.length !== 2) return;
  let previous = scale3(ends[0], radiusAt(ends[0]));
  const divisions = fine ? 2 : 3;
  for (let j = 1; j <= divisions; j++) {
    const t = j / divisions;
    const dir = normalize3(add3(scale3(ends[0], 1 - t), scale3(ends[1], t)));
    const next = scale3(dir, radiusAt(dir)),
      delta = sub3(next, previous);
    const center = scale3(add3(next, previous), 0.5),
      length = norm3(delta);
    previous = next;
    if (length < 0.00001) continue;
    const [u, v, z] = dir,
      grain = noise(u * 23 + 7, v * 18, z * 27),
      tuft = noise(81 * u + 2 * grain, 95 * v, 64 * z);
    const gaps = terrain(7 * u + 8, 8 * v + 4, 6 * z);
    const width = (crest ? 0.00065 : fine ? 0.0016 : 0.0034) * (0.46 + 1.4 * grain);
    const power =
      (crest ? 1.08 : fine ? 0.83 : 1.26) *
      sample[2] *
      (0.16 + 1.8 * grain ** 2) *
      Math.max(0, 3.6 * (gaps - 0.28)) *
      (0.5 + 1.1 * tuft);
    const color = fine && noise(u * 4, v * 3, z * 3) > 0.48 ? cool : level > 0.49 ? amber : pink;
    const axis = scale3(delta, 0.73),
      spread = norm3(axis);
    const strength = (power * length) / (2.5066 * Math.hypot(spread, width));
    knots.push({ center, axis, length: spread, width, light: scale3(color, strength) });
    if (!fine)
      knots.push({
        center,
        axis,
        length: spread,
        width: width * 2.8,
        light: scale3(color, strength * 0.21),
      });
  }
}
function buildRims() {
  if (rims) return rims;
  const patches: Patch[] = [];
  const across = normalize3(cross3(wallTip, [0, 0, 1])),
    along = cross3(wallTip, across);
  for (const scale of ['banks', 'fibers', 'crest'] as const) {
    const crest = scale === 'crest',
      fine = scale !== 'banks';
    const n = crest ? 55 : fine ? 38 : 28;
    for (let face = 0; face < (crest ? 1 : 6); face++) {
      const nodes: WallNode[] = [];
      const axis = Math.floor(face / 2),
        sign = face % 2 === 0 ? 1 : -1;
      for (let y = 0; y <= n; y++)
        for (let x = 0; x <= n; x++) {
          const a = (2 * x) / n - 1,
            b = (2 * y) / n - 1;
          const v: Vec3 = crest
            ? add3(wallTip, add3(scale3(across, a * 0.6), scale3(along, b * 0.6)))
            : axis === 0
              ? [sign, a, b]
              : axis === 1
                ? [a, sign, b]
                : [a, b, sign];
          const dir = normalize3(v),
            [u, w, z] = dir;
          const curl = terrain(3.1 * u + 3, 3.9 * w, 3.3 * z + 5);
          const field = crest
            ? terrain(24 * u + 3.2 * curl, 33 * w - 1.8 * curl, 17 * z + 4 * curl)
            : fine
              ? terrain(10 * u + 3.4 * curl, 15 * w + 1.9 * curl, 11 * z + 3.2 * curl)
              : terrain(4 * u + 2.3 * curl, 7 * w + 2.7 * curl, 4.6 * z + 3);
          nodes.push({ dir, field });
        }
      for (let by = 0; by < n; by += 6)
        for (let bx = 0; bx < n; bx += 6) {
          const knots: GasKnot[] = [];
          for (let y = by; y < Math.min(n, by + 6); y++)
            for (let x = bx; x < Math.min(n, bx + 6); x++) {
              const k = y * (n + 1) + x;
              for (const tri of [
                [k, k + 1, k + n + 2],
                [k, k + n + 2, k + n + 1],
              ]) {
                for (const level of fine ? [0.48] : [0.36, 0.52, 0.64]) {
                  traceContour(knots, nodes, tri, level, scale);
                }
              }
            }
          if (knots.length) {
            const center = scale3(
              knots.reduce((sum, k) => add3(sum, k.center), [0, 0, 0] as Vec3),
              1 / knots.length,
            );
            const bound = knots.reduce(
              (r, k) => Math.max(r, norm3(sub3(k.center, center)) + 3.3 * (k.width + k.length)),
              0,
            );
            patches.push({ center, bound, knots, threshold: crest ? 112 : fine ? 60 : 18 });
          }
        }
    }
  }
  return (rims = patches);
}

export function drawIlluminatedRims(
  light: Float32Array,
  v: DiskView,
  center: Vec3,
  radius: number,
  variant: number,
  exposure: number,
  transmission: (p: Vec3) => number,
  coldTransmission?: GlobuleTransmission,
) {
  const lamp = cloudLamp(variant),
    origin = add3(center, scale3(lamp, radius));
  const fromEye = toMaterial(scale3(sub3(origin, v.eye), 1 / radius), variant);
  const view = {
    ...v,
    front: toMaterial(v.front, variant),
    right: toMaterial(v.right, variant),
    up: toMaterial(v.up, variant),
  };
  const depth = -dot3(fromEye, view.front);
  if (depth < -0.8) return;
  const world = (p: Vec3) => add3(origin, scale3(fromMaterial(p, variant), radius));
  const throughCore = coldTransmission ? (p: Vec3) => coldTransmission(world(p)) : undefined;
  const segment = coldTransmission ? (p: Vec3) => coldTransmission.segment(world(p)) : undefined;
  for (const patch of buildRims()) {
    const relative = add3(fromEye, patch.center),
      d = -dot3(relative, view.front);
    const r = patch.bound;
    if (d < -r) continue;
    if (d > r) {
      const sx = dot3(relative, view.right) / d,
        sy = -dot3(relative, view.up) / d;
      const bound = (view.focal * r) / (d - r),
        x = view.cx + sx * view.focal,
        y = view.cy + sy * view.focal;
      if (
        x < -bound * (1 + Math.abs(sx)) ||
        x > view.width + bound * (1 + Math.abs(sx)) ||
        y < -bound * (1 + Math.abs(sy)) ||
        y > view.height + bound * (1 + Math.abs(sy))
      )
        continue;
    }
    const angular = view.focal / (view.pixelRatio * Math.max(0.04, norm3(relative)));
    const resolved = Math.min(1, Math.max(0, (angular - patch.threshold) / patch.threshold));
    if (!resolved) continue;
    const pos = add3(origin, scale3(fromMaterial(patch.center, variant), radius));
    const edge = Math.min(1, Math.max(0, (1 - norm3(sub3(pos, center)) / radius) * 12));
    const gain = exposure * resolved * edge * transmission(pos);
    if (gain > 0.003) drawGasKnots(light, view, fromEye, patch.knots, gain, throughCore, segment);
  }
}
