import { DEG_TO_RAD as rad, LIGHT_YEAR_METERS, PARSEC_METERS } from '../physics/constants';
import { terrain } from '../renderer/terrainNoise';
import { atlasGalaxies, smooth } from './atlas';
import type { Vec3 } from '../types';

// Reid et al. (2019), Table 2. Beta increases clockwise from the Sun as seen
// from Galactic north. In disk coordinates the bar's near end points along +x.
export const milkyWayArmSource = 'https://arxiv.org/abs/1910.03357';
export const barAngle = 27 * rad;
const kpcToRadius = (1000 * PARSEC_METERS) / (atlasGalaxies[0].radiusLy * LIGHT_YEAR_METERS);
type Anchor = readonly [betaDeg: number, radiusKpc: number];
function logArm(beta: number, kink: Anchor, before: number, after: number) {
  return kink[1] * Math.exp(-(beta - kink[0]) * rad * Math.tan(rad * (beta < kink[0] ? before : after)));
}
// Between the measured segments and on the far side, these joins are
// illustrative. The outer part of Norma crosses the solar meridian one turn later.
const normaKink: Anchor = [18, 4.46];
const outerKink: Anchor = [18, 12.24];
const widthSlope = 0.042; // kpc of width per kpc of Galactocentric radius
const widthAtRadius = (radiusKpc: number, reference: number, width: number) =>
  width + widthSlope * (radiusKpc - reference);

export function normaOuterWidthKpc(beta: number, radiusKpc: number) {
  // The single illustrative turn connects two independently measured widths.
  const norma = widthAtRadius(radiusKpc, normaKink[1], 0.14);
  const outer = widthAtRadius(radiusKpc, outerKink[1], 0.65);
  const t = smooth(-289, -25, beta);
  return outer + t * (norma - outer);
}
function norma(beta: number) {
  if (beta < -289) return logArm(beta + 360, outerKink, 3, 9.4);
  if (beta > -25) return logArm(beta, normaKink, -1, 19.5);
  const a = logArm(71, outerKink, 3, 9.4);
  const b = logArm(-25, normaKink, -1, 19.5);
  const t = (beta + 289) / 264;
  return Math.exp(Math.log(a) * (1 - t) + Math.log(b) * t);
}
function sagittarius(beta: number) {
  if (beta < -33) return logArm(beta, [-33, logArm(-33, [24, 6.04], 17.1, 1)], 10, 10);
  if (beta > 97) return logArm(beta, [97, logArm(97, [24, 6.04], 17.1, 1)], 12, 12);
  return logArm(beta, [24, 6.04], 17.1, 1);
}
const arms = [
  { start: -460, end: 74, width: 0.14, reference: 4.46, radius: norma },
  {
    start: -298,
    end: 109,
    width: 0.23,
    reference: 4.91,
    radius: (b: number) => logArm(b, [23, 4.91], 14.1, 12.1),
  },
  { start: -255, end: 210, width: 0.27, reference: 6.04, radius: sagittarius },
  { start: -178, end: 248, width: 0.35, reference: 8.87, radius: (b: number) => logArm(b, [40, 8.87], 10.3, 8.7) },
  { start: -15, end: 43, width: 0.31, reference: 8.26, radius: (b: number) => logArm(b, [9, 8.26], 11.4, 11.4) },
];
interface ArmSample {
  x: number;
  y: number;
  nx: number;
  ny: number;
  width: number;
  ds: number;
  strength: number;
  grain: number;
  weight: number;
}
let samples: ArmSample[] | undefined;
function tracks() {
  if (samples) return samples;
  const list: ArmSample[] = [];
  let weight = 0;
  for (const [index, arm] of arms.entries()) {
    let previous: number[] | undefined;
    for (let beta = arm.start; beta <= arm.end; beta += 0.375) {
      const r = arm.radius(beta) * kpcToRadius,
        angle = barAngle - beta * rad;
      const radiusKpc = r / kpcToRadius;
      const widthKpc = index === 0
        ? normaOuterWidthKpc(beta, radiusKpc)
        : widthAtRadius(radiusKpc, arm.reference, arm.width);
      const width = widthKpc * kpcToRadius;
      const braid = terrain(beta * 0.046 + 6, index * 7.5, 10);
      const meander = (braid - 0.5) * width * 2.6;
      const x = (r + meander) * Math.cos(angle),
        y = (r + meander) * Math.sin(angle);
      if (previous) {
        const dx = x - previous[0],
          dy = y - previous[1],
          ds = Math.hypot(dx, dy);
        const taper =
          smooth(arm.start, arm.start + (index === 4 ? 8 : 23), beta) *
          (1 - smooth(arm.end - (index === 4 ? 9 : 22), arm.end, beta));
        const grain = terrain(beta * 0.19, index * 8.3, 3);
        const complexes = 0.26 + 1.9 * terrain(beta * 0.026 + 6, index * 8.5, 1) ** 1.7;
        const strength =
          taper * complexes * (0.3 + 1.4 * grain) * (0.55 + 1.8 * Math.exp(-2.3 * r)) * (1 - smooth(0.77, 1.2, r));
        weight += ds * strength * (0.36 + 1.35 * grain);
        list.push({
          x: (previous[0] + x) / 2,
          y: (previous[1] + y) / 2,
          nx: -dy / ds,
          ny: dx / ds,
          width: width * (0.75 + 0.57 * braid),
          ds,
          strength,
          grain,
          weight,
        });
      }
      previous = [x, y];
    }
  }
  return (samples = list);
}
export function sampleMilkyWayArm(random: () => number, gas: boolean): Vec3 {
  const path = tracks(),
    target = random() * path[path.length - 1].weight;
  let lo = 0,
    hi = path.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (path[mid].weight < target) lo = mid + 1;
    else hi = mid;
  }
  const p = path[lo];
  const across = (random() + random() + random() + random() - 2) * p.width * (gas ? 1.25 : 2.3);
  const along = (random() - 0.5) * p.ds;
  return [
    p.x + across * p.nx + along * p.ny,
    p.y + across * p.ny - along * p.nx,
    (random() + random() + random() - 1.5) * (gas ? 0.007 : 0.019),
  ];
}

/** Integrate the light of a broader stellar ridge and two ragged molecular
 * lanes across the same tracks used to sample the resolved stars and gas. */
export function* milkyWayArmPass(size: number, extent: number, expired: () => boolean) {
  const field = new Float32Array(size * size * 4);
  const pixel = (2 * extent) / size;
  for (const p of tracks()) {
    if (expired()) yield;
    if (p.strength < 0.008) continue;
    const w = p.width,
      window = w * 4.4;
    const ix = (p.x + extent) / pixel - 0.5,
      iy = (p.y + extent) / pixel - 0.5,
      span = Math.ceil(window / pixel);
    const step = (p.strength * p.ds) / (2.50663 * w);
    for (let row = Math.max(0, Math.floor(iy - span)); row <= Math.min(size - 1, iy + span); row++) {
      for (let col = Math.max(0, Math.floor(ix - span)); col <= Math.min(size - 1, ix + span); col++) {
        const x = ((col - ix) * pixel) / w,
          y = ((row - iy) * pixel) / w;
        const along = x * p.ny - y * p.nx,
          cross = x * p.nx + y * p.ny;
        const slice = step * Math.exp(-0.5 * along * along);
        const broad = Math.exp(-0.22 * cross * cross),
          spine = Math.exp(-0.8 * (cross - 0.26) ** 2);
        const dust = Math.exp(-2.8 * (cross + 0.92 + 0.62 * (p.grain - 0.5)) ** 2);
        const split = Math.exp(-4.4 * (cross - 0.55 - 1.15 * p.grain) ** 2);
        const k = 4 * (row * size + col);
        field[k] += slice * (0.55 * broad + 1.2 * spine);
        field[k + 1] += slice * (3.4 * dust + 1.65 * split);
        field[k + 2] += slice * spine * Math.max(0, 3.2 * (p.grain - 0.48));
        field[k + 3] += slice * broad;
      }
    }
  }
  return field;
}
