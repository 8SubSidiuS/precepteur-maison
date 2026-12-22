import { activeCrabSurvey, paintCrabCells, type CrabLens } from './crabSurvey';
import { drawGasKnots, type GasKnot } from './gasKnots';
import { seededAtlasRandom } from '../galaxies/atlas-populations';
import { DEG_TO_RAD } from '../physics/constants';
import { add3, cross3, dot3, norm3, normalize3, scale3, sub3 } from '../physics/ephemeris';
import type { Vec3 } from '../types';
import { auPerLightYear, equatorialToFlight, galacticBodies } from './planetFlight';
import { noise, terrain } from './terrainNoise';
import type { DiskView } from './galaxyLights';

// Anchor the illustrative wind and jets on the pulsar, at the Jodrell Bank
// timing position (J2000, https://heasarc.gsfc.nasa.gov/W3Browse/all/crabtime.html).
const ra = (5 + 34 / 60 + 31.973 / 3600) * 15 * DEG_TO_RAD;
const dec = (22 + 52.061 / 3600) * DEG_TO_RAD;
const outward = equatorialToFlight([
  Math.cos(ra) * Math.cos(dec),
  Math.sin(ra) * Math.cos(dec),
  Math.sin(dec),
]);
const body = galacticBodies['milky-way'];
const offset = sub3(scale3(outward, 6500 * auPerLightYear), body.position);
function diskVector(p: Vec3): Vec3 {
  return [dot3(body.basis[0], p), dot3(body.basis[1], p), dot3(body.basis[2], p)];
}
export const crabNebula = {
  offset,
  position:scale3(outward,6500*auPerLightYear),
  center: scale3(diskVector(offset), 1 / body.radius),
  yaw: Math.atan2(-outward[1], -outward[0]),
  pitch: Math.asin(-outward[2]),
  arrivalLy: 16,
  nearLy: 1.8,
};

let knots: GasKnot[] | undefined, windKnots: GasKnot[] | undefined;
const east = equatorialToFlight([-Math.sin(ra), Math.cos(ra), 0]);
const north = cross3(outward, east);
// Extend the envelope to the northwest in the sky. Its unmeasured depth and
// inclination are illustrative. All populations use this same object frame.
const major = diskVector(
  normalize3(add3(scale3(east, -0.76), add3(scale3(north, 0.64), scale3(outward, 0.22)))),
);
const lateral = diskVector(normalize3(add3(scale3(east, 0.64), scale3(north, 0.76))));
const vertical = cross3(major, lateral);
function orient(p: Vec3): Vec3 {
  return add3(scale3(major, p[0]), add3(scale3(lateral, p[1]), scale3(vertical, p[2])));
}

// Vertices of the spherical Voronoi cells are the normals of the empty
// Delaunay facets. Adjacent cells thus share exactly the same curved strand.
function shellEdges(count: number, random: () => number) {
  const sites: Vec3[] = Array.from({ length: count }, (_, i) => {
    const z = 1 - (2 * (i + 0.12 + 0.76 * random())) / count;
    const phi = i * 2.39996323 + ((random() - 0.5) * 3) / Math.sqrt(count * (1 - z * z));
    const r = Math.sqrt(1 - z * z);
    return [r * Math.cos(phi), r * Math.sin(phi), z];
  });
  const edges = new Map<number, Vec3[]>();
  for (let a = 0; a < count; a++)
    for (let b = a + 1; b < count; b++)
      for (let c = b + 1; c < count; c++) {
        let n = normalize3(cross3(sub3(sites[b], sites[a]), sub3(sites[c], sites[a])));
        if (dot3(n, sites[a]) < 0) n = scale3(n, -1);
        const h = dot3(n, sites[a]);
        if (sites.some((p) => dot3(n, p) > h + 1e-8)) continue;
        for (const key of [a * count + b, b * count + c, a * count + c]) {
          const ends = edges.get(key);
          if (ends) ends.push(n);
          else edges.set(key, [n]);
        }
      }
  return [...edges.values()].filter((ends) => ends.length === 2);
}

function shellMaterial(dir: Vec3, level: number) {
  const [x, y, z] = dir;
  const radius = level ? 0.88 : 1;
  const wrinkle = terrain(4.2 * x + level, 4.2 * y + 8, 4.2 * z);
  const fray = noise(19 * x + 2 * wrinkle, 18 * y + 4.8, 18 * z + level);
  const shell = radius * (0.67 + 0.4 * terrain(2.9 * x, 3.4 * y, 2.6 * z) + 0.22 * wrinkle + 0.035 * fray);
  const p: Vec3 = [
    4.95 * shell * x + 0.67 * (terrain(6 * x + 9, 6 * y, 6 * z) - 0.5),
    3.31 * shell * y + 0.72 * (terrain(5 * x, 5 * y + 16, 5 * z) - 0.5),
    2.86 * shell * z + 0.62 * (terrain(6 * x, 6 * y, 6 * z + 3) - 0.5),
  ];
  const cavity = Math.max(0, Math.min(1, (1 - Math.abs(z + 0.08 * x)) * 2.9));
  const density = (0.27 + 0.73 * cavity * cavity) * (0.07 + 4.5 * wrinkle ** 2 * (0.24 + 1.9 * fray ** 2));
  return { p, density, fray };
}

function crabGas(windOnly: boolean): readonly GasKnot[] {
  const cached = windOnly ? windKnots : knots;
  if (cached) return cached;
  const gas: GasKnot[] = [];
  const random = seededAtlasRandom(1054);
  function add(p: Vec3, axis: Vec3, width: number, color: Vec3, power: number) {
    gas.push({
      center: orient(p),
      axis: orient(axis),
      width,
      length: norm3(axis),
      light: scale3(color, power),
    });
  }
  // Adjacent ellipsoids overlap along their long axis. Integrated emission
  // is independent of the number of samples taken along each strand.
  function strand(a: Vec3, b: Vec3, width: number, color: Vec3, power: number) {
    const step = sub3(b, a);
    const length = norm3(step);
    const sigma = Math.hypot(width, length * 0.67);
    add(scale3(add3(a, b), 0.5), scale3(step, 0.67), width, color, (power * length) / (2.50663 * sigma));
  }
  const copper: Vec3 = [1, 0.25, 0.075],
    ochre: Vec3 = [1, 0.54, 0.19],
    rose: Vec3 = [1, 0.19, 0.23];
  const mist: Vec3 = [0.2, 0.47, 0.66],
    frost: Vec3 = [0.4, 0.71, 1];
  // The synchrotron continuum fills the interior. Its broader knots blend
  // into a volume while the finer ripples stay around the equatorial plane.
  for (let i = 0; i < 245; i++) {
    const z = 2 * random() - 1,
      phi = 2 * Math.PI * random(),
      r = Math.cbrt(random());
    const xy = r * Math.sqrt(1 - z * z);
    const p: Vec3 = [3.5 * xy * Math.cos(phi), 2.35 * xy * Math.sin(phi), 1.9 * r * z];
    add(
      p,
      [0.42 * Math.cos(phi), 0.34 * Math.sin(phi), 0.17 * z],
      0.24 + 0.44 * random(),
      mist,
      0.009 + 0.028 * (1 - r),
    );
  }
  // The boundary of the wind bubble is shredded into folded sheets. Several
  // narrow strands share each fold, then fray and trail back into the nebula.
  if (!windOnly)
    for (const [count, level] of [
      [54, 0],
      [98, 1],
    ]) {
      for (const [a, b] of shellEdges(count, random)) {
        const power = (level ? 0.23 : 0.65) * (0.18 + 1.5 * random() ** 1.7);
        const width = (level ? 0.009 : 0.013) + (level ? 0.016 : 0.023) * random() ** 2;
        const color = random() < 0.22 ? rose : random() < 0.53 ? ochre : copper;
        const seed = 22 * random();
        const side = normalize3(cross3(a, b));
        const span = 0.1 + 0.32 * random();
        const samples = Math.max(3, Math.ceil(norm3(sub3(b, a)) * 70));
        const previous: Vec3[] = [];
        const fingers = level ? 2 : 5;
        let nextFinger = 0.1 + 0.2 * random();
        for (let i = 0; i <= samples; i++) {
          const t = i / samples,
            taper = Math.sin(Math.PI * t);
          const dir = normalize3(add3(scale3(a, 1 - t), scale3(b, t)));
          const { p, density, fray } = shellMaterial(dir, level);
          const fringe = taper * (0.11 + span * (0.3 + 2.7 * fray ** 2));
          for (let strandId = 0; strandId < fingers; strandId++) {
            const f = strandId / (fingers - 1);
            const ripple = noise(t * 13 + seed, 6 * f, seed);
            const lateral = f * fringe * (0.65 * Math.sin(t * 6 + seed) + 1.04 * ripple);
            const inward = f * fringe * (0.78 + 1.4 * noise(t * 8, seed, 4));
            const q = add3(p, sub3(scale3(side, lateral), scale3(dir, inward)));
            if (previous[strandId]) {
              const strength = power * density * (1 - 0.55 * f) * (0.08 + 2.1 * ripple ** 2);
              strand(previous[strandId], q, width * (0.54 + 0.7 * fray), color, strength);
              if (!level && (strandId === 1 || strandId === 3)) {
                strand(previous[strandId], q, 0.06 + 0.15 * fringe, color, strength * (0.08 + 0.18 * fray));
              }
            }
            previous[strandId] = q;
          }
          // Inward fingers of ejecta break the outline into knots, tails and gaps.
          if (!level && t >= nextFinger && fray > 0.26) {
            nextFinger = t + (1.6 + 4.1 * random()) / samples;
            const length = (0.1 + 0.78 * fray ** 2) * density;
            let last = p;
            for (let j = 1; j <= 7; j++) {
              const u = j / 7;
              const q = add3(
                p,
                add3(
                  scale3(dir, -length * u),
                  scale3(side, length * u * (0.12 + 0.31 * Math.sin(4 * u + seed))),
                ),
              );
              strand(last, q, width * (0.28 + (1 - u) * 1.05), color, power * (1 - u * 0.8) * density * 0.62);
              last = q;
            }
          }
        }
      }
    }
  // Broken optical wisps occupy a tilted equatorial outflow. Distinct folds
  // fade along each arc. The innermost structure spans about one light-year.
  for (let band = 0; band < 13; band++) {
    const phase = random() * 6.28,
      radius = 0.4 + 0.095 * band;
    const span = 1.65 + 3.2 * random();
    const previous: Vec3[] = [];
    for (let i = 0; i <= 105; i++) {
      const u = i / 105,
        t = phase + span * u,
        c = Math.cos(t),
        s = Math.sin(t);
      const strength =
        0.93 * Math.sin(Math.PI * u) ** 1.2 * (0.22 + 0.88 * noise(c * 3 + 2, s * 3 + band * 0.3, 8));
      const fold = terrain(c * 3 + band * 0.19, s * 4 + 5, 1);
      for (let j = 0; j < 3; j++) {
        const r = radius * (0.92 + 0.17 * fold) + j * (0.009 + 0.032 * fold);
        const p: Vec3 = [0.52 * r * c, r * s, 0.85 * r * c + 0.029 * band + 0.055 * fold];
        if (previous[j]) {
          strand(
            previous[j],
            p,
            0.006 + band * 0.001 + j * 0.003,
            frost,
            (strength * (0.75 - 0.17 * j)) / (1 + 0.16 * band),
          );
          if (j === 1) strand(previous[j], p, 0.049 + band * 0.006, frost, strength * 0.18);
        }
        previous[j] = p;
      }
    }
  }
  // Small disturbances in the diffuse wind trace partially overlapping arcs
  // in depth. They stay attached to the flow during a close orbit.
  for (let i = 0; i < 350; i++) {
    const angle = random() * Math.PI * 2,
      span = 0.08 + 0.32 * random();
    const r = 0.33 + 2.2 * random() ** 1.3,
      lift = (random() - 0.5) * (0.18 + 0.44 * r);
    const w = 0.004 + 0.019 * random(),
      glow = 0.018 + 0.12 * random() ** 2;
    let last: Vec3 | undefined;
    for (let j = 0; j <= 8; j++) {
      const t = angle + (j * span) / 8,
        c = Math.cos(t),
        s = Math.sin(t);
      const ripple = terrain(c * 4 + r, s * 3, r);
      const radius = r * (0.88 + 0.24 * ripple);
      const point: Vec3 = [
        0.52 * radius * c - 0.85 * lift,
        radius * s,
        0.85 * radius * c + 0.52 * lift + 0.07 * ripple,
      ];
      if (last) strand(last, point, w, frost, glow * Math.sin((Math.PI * (j - 0.5)) / 8));
      last = point;
    }
  }
  // The pulsar wind also escapes along the spin axis, perpendicular to the
  // equatorial wisps. A curved, knotty spine sits inside a fainter sheath.
  // Positive/negative directions describe the two jets seen by Chandra.
  for (const sign of [-1, 1]) {
    const last: Vec3[] = [];
    for (let i = 0; i <= 128; i++) {
      const t = 0.01 + (0.99 * i) / 128,
        z = sign * t * (sign > 0 ? 0.91 : 0.58);
      const curl = Math.sin(9 * t + sign) * t * t;
      const axis: Vec3 = [
        0.853 * z + 0.52 * 0.11 * curl,
        0.13 * curl + 0.038 * Math.sin(6 * t) * t,
        -0.522 * z + 0.85 * 0.11 * curl,
      ];
      const knot = 0.19 + 1.19 * noise(t * 14, sign + 5, 6) ** 2;
      for (let j = 0; j < 4; j++) {
        const twist = 14 * t + j * 2.08,
          w = (0.004 + 0.017 * t) * (j === 3 ? 3.4 : 1);
        const r = j === 3 ? 0 : 0.0018 + 0.016 * t;
        const p = add3(axis, [0.52 * r * Math.cos(twist), r * Math.sin(twist), 0.85 * r * Math.cos(twist)]);
        if (last[j])
          strand(
            last[j],
            p,
            w,
            frost,
            (j === 3 ? 0.17 : 0.77) * knot * (1 - t ** 1.5) * (sign > 0 ? 1 : 0.46),
          );
        last[j] = p;
      }
    }
  }
  // Between the dense ridges the same corrugated shell emits more weakly.
  // Clumps follow its surface rather than filling the cavity with uniform fog.
  const amber: Vec3 = [0.83, 0.45, 0.24],
    teal: Vec3 = [0.3, 0.67, 0.65];
  if (!windOnly)
    for (let i = 0; i < 5200; i++) {
      const z = random() * 2 - 1,
        angle = random() * 2 * Math.PI,
        xy = Math.sqrt(1 - z * z);
      const dir: Vec3 = [xy * Math.cos(angle), xy * Math.sin(angle), z];
      const { p, density, fray } = shellMaterial(dir, i % 2);
      const cool = terrain(3 * dir[0] + 1, 2.8 * dir[1], 3 * dir[2] + 8);
      const tangent = normalize3(cross3(dir, [0.56, -0.31, 0.77]));
      const width = 0.023 + 0.075 * random() ** 2;
      const q = add3(p, scale3(dir, -0.26 * random() * fray));
      add(
        q,
        scale3(tangent, width * (0.6 + 1.8 * fray)),
        width,
        cool > 0.53 ? teal : amber,
        density * (0.006 + 0.14 * fray ** 2) * (0.26 + 1.6 * random() ** 2),
      );
    }
  return windOnly ? (windKnots = gas) : (knots = gas);
}

// Integrate a 3D Gaussian analytically over the forward camera ray. A
// subpixel transverse filter conserves total flux when a strand is unresolved.
export function drawCrabGas(light: Float32Array, v: DiskView, exposure: number) {
  const ly = body.galaxy.radiusLy;
  const fromEye = scale3(sub3(crabNebula.center, v.eye), ly);
  const depth = -dot3(fromEye, v.front);
  if (depth < -6 || exposure <= 0 || norm3(fromEye) > 5 * v.focal) return;
  if (depth > 10) {
    const slopeX = dot3(fromEye, v.right) / depth,
      slopeY = dot3(fromEye, v.up) / depth;
    const margin = (6 * v.focal) / (depth - 6);
    if (
      Math.abs(v.cx + slopeX * v.focal - v.width / 2) > v.width / 2 + margin * (1 + Math.abs(slopeX)) ||
      Math.abs(v.cy - slopeY * v.focal - v.height / 2) > v.height / 2 + margin * (1 + Math.abs(slopeY))
    )
      return;
  }
  const survey = v.crabBand && activeCrabSurvey();
  if (!survey || v.crabBand === 'optical') drawGasKnots(light, v, fromEye, crabGas(!!survey), exposure);
  if (survey && v.crabBand) {
    const lens = crabLens(v, fromEye);
    if (v.painter) v.painter.crab?.(lens, survey, exposure, v.crabBand);
    else paintCrabCells(light, lens, survey, exposure, v.crabBand);
  }
}

// FITS detector columns from the deep-frame WCS. +X is almost west, +Y
// almost north, and positive depth points towards Earth (blueshift).
const tilt = Math.atan2(0.00000132771841, 0.0000889758824);
const detectorX = diskVector(add3(scale3(east, -Math.cos(tilt)), scale3(north, -Math.sin(tilt))));
const detectorY = diskVector(add3(scale3(east, -Math.sin(tilt)), scale3(north, Math.cos(tilt))));
const detectorZ = diskVector(scale3(outward, -1));
function crabLens(v: DiskView, fromEye: Vec3): CrabLens {
  const detector = (vec: Vec3): Vec3 => [dot3(vec, detectorX), dot3(vec, detectorY), dot3(vec, detectorZ)];
  return {
    ...v,
    eye: detector(scale3(fromEye, -1 / 3.261563777)),
    right: detector(v.right),
    up: detector(v.up),
    front: detector(v.front),
  };
}
