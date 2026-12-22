import { sampleMilkyWayArm } from '../galaxies/milky-way-arms';
import { galaxyArmAngle, seededAtlasRandom } from '../galaxies/atlas-populations';
import type { AtlasGalaxy, AtlasGalaxyId } from '../galaxies/atlas';
import type { StellarNursery } from './galaxyRegions';
import { noise } from './terrainNoise';

interface Spur {
  radius: number;
  angle: number;
  length: number;
  pitch: number;
  width: number;
  wave: number;
  seed: number;
  bend: number;
}
const cache = new Map<AtlasGalaxyId, Spur[]>();
function branches(galaxy: AtlasGalaxy) {
  const cached = cache.get(galaxy.id);
  if (cached) return cached;
  const arms = galaxy.kind === 'barred' ? 4 : galaxy.kind === 'spiral' ? 2 : 0;
  const random = seededAtlasRandom(Math.round(9747 * galaxy.ra));
  const spurs = Array.from({ length: arms * 9 }, (_, i) => {
    let radius = 0.22 + (0.76 / 9) * (Math.floor(i / arms) + random());
    let angle = galaxyArmAngle(galaxy, radius) + (2 * Math.PI * (i % arms)) / arms;
    angle -= (0.68 * Math.sin(3 * angle + 0.8)) / arms;
    if (galaxy.id === 'milky-way') {
      const [x, y] = sampleMilkyWayArm(random, true);
      radius = Math.hypot(x, y);
      angle = Math.atan2(y, x);
    }
    return {
      radius,
      angle,
      length: 0.047 + 0.13 * random(),
      pitch: 0.55 + 1.05 * random(),
      width: 0.0035 + 0.004 * random(),
      wave: random() * 2 * Math.PI,
      seed: Math.floor(random() * 30000),
      bend: 0,
    };
  });
  // Follow coherent smaller branches at the same positions when resolving
  // a giant molecular complex. Different spurs split at different radii.
  const twigs = spurs.flatMap((spur) => {
    const rng = seededAtlasRandom(spur.seed + 193);
    return Array.from({ length: rng() > 0.38 ? 2 : 1 }, (_, i) => {
      const t = 0.2 + 0.36 * i + 0.18 * rng(),
        [x, y] = spine(spur, t);
      return {
        radius: Math.hypot(x, y),
        angle: Math.atan2(y, x),
        pitch: spur.pitch,
        length: spur.length * (0.23 + 0.35 * rng()),
        width: spur.width * (0.44 + 0.25 * rng()),
        bend: (i === 0 ? -1 : 1) * (0.028 + 0.063 * rng()),
        wave: rng() * 2 * Math.PI,
        seed: Math.floor(rng() * 30000),
      };
    });
  });
  const paths = [...spurs, ...twigs];
  cache.set(galaxy.id, paths);
  return paths;
}
function spine(spur: Spur, t: number) {
  const r = spur.radius + spur.length * t;
  const a =
    spur.angle +
    spur.pitch * Math.log(r / spur.radius) +
    0.018 * Math.sin(5 * t + spur.wave) * t +
    spur.bend * t * t;
  return [r * Math.cos(a), r * Math.sin(a)] as const;
}
function knotAlong(spur: Spur) {
  return 0.38 + 0.4 * noise(0.5, spur.seed, 7);
}
/** Gas and its embedded young associations follow the same oblique offshoot. */
export function spurNurseries(galaxy: AtlasGalaxy): StellarNursery[] {
  return branches(galaxy).flatMap((spur) => {
    const rng = seededAtlasRandom(spur.seed);
    return Array.from({ length: spur.bend === 0 ? 2 : 1 }, () => {
      const t = spur.bend === 0 ? 0.12 + 0.74 * rng() : knotAlong(spur);
      const [x, y] = spine(spur, t);
      return {
        center: [x, y, (rng() - 0.5) * 0.014],
        radius: spur.bend === 0 ? 0.003 + 0.005 * rng() : spur.width * (0.72 + 0.5 * rng()),
        seed: Math.floor(rng() * 0x7fffffff),
      } satisfies StellarNursery;
    });
  });
}
/** Integrate a narrow dust lane and a broader, offset stellar ridge into the
 * galactic disk. Arc-length weights keep the brightness independent of sampling. */
export function addSpurLight(grid: Float32Array, size: number, extent: number, galaxy: AtlasGalaxy) {
  const pass = spurLightPass(grid, size, extent, galaxy, () => false);
  while (!pass.next().done) { /* Synchronous integration. */ }
}

export function* spurLightPass(
  grid: Float32Array,
  size: number,
  extent: number,
  galaxy: AtlasGalaxy,
  expired: () => boolean,
) {
  const step = (2 * extent) / size;
  for (const spur of branches(galaxy)) {
    const samples = Math.ceil((spur.length * Math.hypot(1, spur.pitch)) / (step * 0.55));
    let prev = spine(spur, 0);
    for (let i = 1; i <= samples; i++) {
      if (expired()) yield;
      const t = i / samples,
        next = spine(spur, t);
      const dx = next[0] - prev[0],
        dy = next[1] - prev[1],
        ds = Math.hypot(dx, dy);
      const x = (next[0] + prev[0]) * 0.5,
        y = (next[1] + prev[1]) * 0.5;
      prev = next;
      const knots = noise(11 * t, spur.seed, 1);
      const bead = spur.bend === 0 ? 0 : Math.exp(-(((t - knotAlong(spur)) / 0.13) ** 2));
      const w = spur.width * (0.8 + 0.65 * knots + 0.58 * bead),
        halo = w * 1.6;
      const taper = Math.sin(Math.PI * t) ** 0.7;
      const gx = (x + extent) / step - 0.5,
        gy = (y + extent) / step - 0.5,
        span = Math.ceil((4.8 * w) / step);
      for (let row = Math.max(0, Math.floor(gy - span)); row <= Math.min(size - 1, Math.ceil(gy + span)); row++)
        for (
          let col = Math.max(0, Math.floor(gx - span));
          col <= Math.min(size - 1, Math.ceil(gx + span));
          col++
        ) {
          const px = (col - gx) * step,
            py = (row - gy) * step;
          const ex = px + (1.5 * w * dy) / ds,
            ey = py - (1.5 * w * dx) / ds;
          const young =
            ((taper * (0.1 + 1.45 * knots ** 3 + 1.55 * bead) * ds) / (2.5066 * halo)) *
            Math.exp(-(ex * ex + ey * ey) / (2 * halo * halo));
          const dust =
            ((taper * (0.95 + 2.7 * knots + 3 * bead) * ds) / (2.5066 * w)) *
            Math.exp(-(px * px + py * py) / (2 * w * w));
          const k = 4 * (row * size + col);
          grid[k] += 0.42 * young;
          grid[k + 1] += 0.7 * young;
          grid[k + 2] += 1.26 * young;
          grid[k + 3] += dust;
        }
    }
  }
}
