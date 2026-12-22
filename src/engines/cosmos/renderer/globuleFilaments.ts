import { add3, norm3, scale3, sub3 } from '../physics/ephemeris';
import type { Vec3 } from '../types';
import { seededAtlasRandom } from '../galaxies/atlas-populations';
import { drawGasKnots, type GasKnot } from './gasKnots';
import type { DiskView } from './galaxyLights';
import { globuleObserver, globuleSize, globuleVolume, type GlobuleTransmission } from './molecularGlobules';
import { noise } from './terrainNoise';
import { sampleVolume } from './volumeSample';

let strands: GasKnot[] | undefined;
function surfaceStrands() {
  if (strands) return strands;
  const material = globuleVolume(),
    sample = new Float32Array(3),
    rng = seededAtlasRandom(19372);
  const knots: GasKnot[] = [];
  // Trace short seams along the boundary of the same density field that blocks
  // starlight. A filament ends wherever this cross-section leaves the cloud.
  for (let i = 0; i < 80; i++) {
    const phase = rng() * 2 * Math.PI,
      z0 = -0.53 + 0.96 * rng(),
      length = 0.13 + 0.62 * rng(),
      seed = rng() * 80;
    const width = 0.0011 + 0.0035 * rng() ** 2;
    const count = Math.ceil(length / 0.014);
    let last: Vec3 | null = null;
    for (let j = 0; j <= count; j++) {
      const t = j / count,
        z = z0 + t * length;
      const theta = phase + 0.61 * (noise(6 * z, seed, 2) - 0.5) + 0.12 * (noise(23 * z, seed, 6) - 0.5);
      const a = Math.cos(theta),
        b = Math.sin(theta);
      const ox = -0.035 + 0.12 * Math.max(0, z + 0.23) * Math.sin(6 * z),
        oy = 0.05 - 0.13 * Math.max(0, z + 0.23);
      const read = (r: number) => {
        sampleVolume(material, ox + a * r, oy + b * r, z, sample, globuleSize);
        return sample[1];
      };
      let outer = 0.62;
      while (outer > 0.018 && read(outer - 0.018) < 0.14) outer -= 0.018;
      if (outer <= 0.018) {
        last = null;
        continue;
      }
      let inner = outer - 0.018;
      for (let k = 0; k < 5; k++) {
        const mid = (inner + outer) * 0.5;
        if (read(mid) > 0.14) inner = mid;
        else outer = mid;
      }
      const r = outer + 0.003;
      read(r);
      const next: Vec3 = [ox + a * r, oy + b * r, z];
      if (last) {
        const delta = sub3(next, last),
          ds = norm3(delta);
        if (ds > 0 && ds < 0.046) {
          const grain = noise(24 * z, seed, 8),
            taper = Math.sin(Math.PI * t) ** 0.8,
            lit = sample[0],
            cool = sample[2];
          const w = width * (0.56 + 0.7 * grain);
          const power = (taper * (0.065 + 1.24 * grain ** 2) * ds) / (2.5066 * Math.hypot(0.56 * ds, w));
          const glint = 0.055 + 1.22 * lit,
            reflection = 0.075 + 0.72 * cool;
          knots.push({
            center: scale3(add3(next, last), 0.5),
            axis: scale3(delta, 0.56),
            length: ds * 0.56,
            width: w,
            light: scale3(
              [glint + 0.33 * reflection, 0.49 * glint + 0.71 * reflection, 0.23 * glint + 1.22 * reflection],
              power,
            ),
          });
        }
      }
      last = next;
    }
  }
  return (strands = knots);
}

export function drawGlobuleFilaments(
  light: Float32Array,
  v: DiskView,
  center: Vec3,
  radius: number,
  variant: number,
  lamp: Vec3,
  exposure: number,
  through: GlobuleTransmission,
  parent: (p: Vec3) => number,
) {
  const g = globuleObserver(v.eye, center, radius, variant, lamp);
  const angular = v.focal / (Math.max(1, norm3(g.localEye)) * v.pixelRatio);
  const gain = exposure * Math.max(0, Math.min(1, (angular - 42) / 81));
  if (gain < 0.003) return;
  const visibility = gain * parent(g.origin);
  if (visibility < 0.003) return;
  const [a, b, c] = g.frame.axes;
  const world = (p: Vec3): Vec3 => [
    g.origin[0] + g.unit * (a[0] * p[0] + b[0] * p[1] + c[0] * p[2]),
    g.origin[1] + g.unit * (a[1] * p[0] + b[1] * p[1] + c[1] * p[2]),
    g.origin[2] + g.unit * (a[2] * p[0] + b[2] * p[1] + c[2] * p[2]),
  ];
  const view = { ...v, front: g.orientation(v.front), right: g.orientation(v.right), up: g.orientation(v.up) };
  drawGasKnots(
    light,
    view,
    scale3(g.localEye, -1),
    surfaceStrands(),
    visibility,
    (p) => through(world(p)),
    (p) => through.segment(world(p)),
  );
}
