import { diskHeights, diskRadiusPc, radialLengths, solarRadiusPc, thickColumnFraction } from './milkyWayFlight';
import { measuredSegment, galacticVector, traceDust, extinctionRGB, type DustMap } from './localDust';
import { milkyWayArmPass } from '../galaxies/milky-way-arms';
import { dustCrossSection } from './galacticDust';
import { spurLightPass } from './spiralSpurs';
import { galaxyArmAngle } from '../galaxies/atlas-populations';
import type { AtlasGalaxyId } from '../galaxies/atlas';
import { galacticBodies, galaxyStops, flightRay, pickGalaxyOffset, type flightCamera } from './planetFlight';
import { dot3, scale3, sub3, add3, norm3 } from '../physics/ephemeris';
import type { Vec3 } from '../types';
import { terrain, noise } from './terrainNoise';

export const galaxyGridExtent = 1.3,
  galaxyGridCells = 448;
const extent = galaxyGridExtent,
  cells = galaxyGridCells;
const grids = new Map<AtlasGalaxyId, Float32Array>(),
  strata = new Map<AtlasGalaxyId, Float32Array>();
const exp = Math.exp,
  clamp01 = (x: number) => Math.max(0, Math.min(1, x));

export function diskWarp(id: AtlasGalaxyId, x: number, y: number) {
  const r = Math.hypot(x, y);
  if (r < 0.48) return 0;
  const lift = (r - 0.48) ** 2 / r;
  if (id === 'milky-way') return 0.098 * lift * (0.34 * x + 0.94 * y);
  if (id === 'm31') return 0.076 * lift * (0.8 * x - 0.6 * y);
  if (id === 'm33') return 0.088 * lift * (0.61 * x + 0.79 * y);
  return 0;
}
export function galacticStrata(id: AtlasGalaxyId) {
  if (!grids.has(id)) galacticGrid(id);
  return strata.get(id);
}

/** Emission and dust per unit length through the mid-plane. All fields are sampled in
 * galaxy coordinates; navigating around the disk changes the optical path. */
export function galacticGrid(id: AtlasGalaxyId) {
  const prior = grids.get(id);
  if (prior) return prior;
  const pass = galacticGridPass(id, Infinity);
  let frame = pass.next();
  while (!frame.done) frame = pass.next();
  return frame.value;
}

// One camera-independent build can survive an interrupted turn. Only a
// complete pair of fields enters the caches, so a second reader (including
// a synchronous GPU upload) can safely finish the same work.
type PendingGrid = {
  id: AtlasGalaxyId;
  deadline: number;
  pass: Generator<void, Float32Array>;
};
let pendingGrid: PendingGrid | undefined;
export function* galacticGridPass(id: AtlasGalaxyId, slice: number): Generator<void, Float32Array> {
  const saved = grids.get(id);
  if (saved) return saved;
  if (pendingGrid?.id !== id) {
    const job: PendingGrid = {
      id,
      deadline: Infinity,
      pass: buildGrid(id, () => job.deadline !== Infinity && performance.now() >= job.deadline),
    };
    pendingGrid = job;
  }
  const job = pendingGrid;
  for (;;) {
    job.deadline = slice === Infinity ? Infinity : performance.now() + slice;
    const frame = job.pass.next();
    if (frame.done) {
      if (pendingGrid === job) pendingGrid = undefined;
      return frame.value;
    }
    yield;
    const completed = grids.get(id);
    if (completed) return completed;
  }
}

function* buildGrid(id: AtlasGalaxyId, expired: () => boolean): Generator<void, Float32Array> {
  const grid = new Float32Array(cells * cells * 4);
  const { galaxy } = galacticBodies[id],
    seed = galaxyStops.indexOf(id) * 18.7 + 4;
  const spiral = galaxy.kind === 'spiral' || galaxy.kind === 'barred';
  const armField = id === 'milky-way' ? yield* milkyWayArmPass(cells, extent, expired) : null;
  const layers = spiral ? new Float32Array(grid.length) : null;
  const arms = galaxy.kind === 'barred' ? 4 : 2;
  for (let j = 0; j < cells; j++) {
    if (expired()) yield;
    for (let i = 0; i < cells; i++) {
      const x = (((i + 0.5) / cells) * 2 - 1) * extent,
        y = (((j + 0.5) / cells) * 2 - 1) * extent;
      const r = Math.hypot(x, y);
      if (r > 1.27) continue;
      const cloud = terrain(x * 6 + seed, y * 6, seed),
        grain = noise(x * 96 + seed, y * 96, seed);
      const mottling = terrain(x * 25 + cloud * 2, y * 25 + seed, seed);
      let old: number,
        young = 0,
        gas = 0,
        dust = 0;
      if (galaxy.kind === 'dwarf') {
        old = (id === 'segue-1' ? 0.032 : 0.53) * exp(-2.8 * Math.hypot(x * 1.3, y * 2.9)) * (0.7 + 0.6 * cloud);
      } else if (galaxy.kind === 'irregular') {
        const oval = Math.hypot(x * 1.35, y * 1.85 + 0.15 * Math.sin(6 * x));
        const clusters = clamp01((cloud - 0.36) * 3.3) ** 2;
        old = 0.72 * exp(-3 * oval);
        young = 3.9 * clusters * exp(-2.9 * oval) * (0.28 + 1.5 * mottling);
        gas = young * clamp01((mottling - 0.63) * 9);
        dust = 0.5 * clusters * mottling;
      } else {
        const envelope = exp(-2.15 * r) * clamp01((r - 0.08) * 7) * clamp01((1.23 - r) * 5);
        const knots = clamp01((mottling - 0.36) * 3.5);
        const bar = galaxy.kind === 'barred' ? exp(-Math.hypot(x * 6, y * 17)) : 0;
        if (armField) {
          const k = 4 * (j * cells + i);
          const broken = terrain(x * 61 + 2 * cloud, y * 58 + mottling, 17);
          const strands = 0.5 + 0.5 * Math.cos(112 * x + 69 * y + 18 * cloud + 11 * mottling);
          const radialPc = r*diskRadiusPc;
          // SDSS radial scale lengths with a smooth inner turnover beneath the bar.
          const offset = solarRadiusPc-Math.hypot(radialPc,1400);
          const disk = .19*(Math.exp(offset/radialLengths[0])+.36*Math.exp(offset/radialLengths[1]))/1.36;
          old = disk*(.95+.12*cloud) + 2.3*bar + .18*armField[k+3];
          young =
            armField[k] * (0.16 + 1.23 * knots ** 2) * (0.56 + 0.8 * grain) +
            envelope * (0.18 + 0.33 * knots ** 3) * (0.55 + 0.68 * broken);
          gas = armField[k + 2] * Math.max(0, 5 * (broken - 0.51)) * (0.35 + 1.4 * grain);
          dust = (0.38 * envelope + armField[k + 1]) * (0.22 + 1.45 * mottling ** 2 + 0.45 * strands);
          // Paired dust lanes on the leading sides of the stellar bar, curved
          // inward at its ends. The particular filaments are illustrative.
          const u = Math.abs(x),
            reach = clamp01((0.43 - u) / 0.12) * clamp01((u - 0.012) / 0.05);
          const bend = 0.023 + 0.058 * Math.sin(Math.PI * clamp01(u / 0.43)) + 0.013 * (cloud - 0.5);
          const across = y - (x < 0 ? -bend : bend);
          const width = 0.012 + 0.013 * u;
          dust += reach * exp(-(across * across) / (2 * width * width)) * (1.35 + 2.6 * knots);
        } else {
          const t = Math.atan2(y, x);
          const phase =
            arms * (t - galaxyArmAngle(galaxy, r)) + 0.68 * Math.sin(3 * t + 0.8) + 3.7 * (cloud - 0.5);
          const ribbon = 0.5 + 0.5 * Math.cos(phase);
          const lane = (0.5 + 0.5 * Math.cos(phase + 0.7)) ** 9;
          const feathers = 0.5 + 0.5 * Math.cos(phase * 2 + 9 * cloud + 6 * mottling + 2 * Math.sin(6 * t));
          const ring = id === 'm31' ? exp(-((r - 0.39 - 0.035 * Math.sin(2 * t)) ** 2) / 0.002) : 0;
          old = 1.08 * exp(-3.9 * r) * (1 + 0.35 * cloud) + 2.3 * bar + 0.18 * ribbon * envelope;
          young =
            (1.95 * ribbon ** 2.4 + 0.78 * feathers ** 4 + 0.47 * ring) *
            envelope *
            (0.43 + 1.3 * knots ** 2) *
            (0.66 + 0.71 * grain);
          gas = young * clamp01((mottling - 0.67) * 13) * (0.4 + 0.7 * grain);
          dust = envelope * (0.15 + 6.2 * lane + 1.9 * ring) * (0.24 + 2.1 * cloud * knots);
        }
      }
      const edge = clamp01((1.27 - r) / 0.48);
      const tail = edge * edge * (3 - 2 * edge);
      const k = (j * cells + i) * 4;
      grid[k] = (old * 0.94 + young * 0.49 + gas * 1.6) * tail;
      grid[k + 1] = (old * 0.78 + young * 0.77 + gas * 0.21) * tail;
      grid[k + 2] = (old * 0.67 + young * 1.3 + gas * 0.49) * tail;
      grid[k + 3] = dust * tail;
      if (layers) {
        // All lengths are fractions of the outer stellar radius. Keep the same
        // displaced disk for the emitting stars, obscuring lanes and nurseries.
        const zDisk = diskWarp(id, x, y);
        layers[k] = old * tail;
        layers[k + 1] = zDisk;
        const plume = clamp01((cloud - 0.46) * 3.5) * Math.max(0, 1 - Math.abs(mottling - 0.52) * 9) ** 2;
        layers[k + 2] =
          zDisk +
          (cloud - 0.5) * 0.025 +
          (mottling - 0.5) * 0.017 +
          (grain - 0.5) * 0.003 +
          0.024 * plume * Math.sin(14 * x - 9 * y + seed) * Math.min(1, dust);
        if (id === 'milky-way') {
          const bar = (x / 0.235) ** 2 + (y / 0.098) ** 2;
          layers[k + 3] = 2.4 / (1 + bar) ** 2.1 + 1.95 / (1 + (r / 0.047) ** 2) ** 1.8;
        } else if (id === 'm31') {
          layers[k + 3] = 4.7 / (1 + (x / 0.128) ** 2 + (y / 0.107) ** 2) ** 1.7;
        } else {
          // M33 has a compact nucleus and very little central bulge.
          layers[k + 3] = 1.25 / (1 + (r / 0.019) ** 2) ** 1.85;
        }
        layers[k + 3] *= tail;
      }
    }
  }
  yield* spurLightPass(grid, cells, extent, galaxy, expired);
  if (layers) strata.set(id, layers);
  grids.set(id, grid);
  return grid;
}

// The vertical profile has unit column integral, so thinning a layer does not
// make the face-on disk brighter. Heights here are model scale lengths.
function profile(z: number, h: number) {
  const q = z / h,
    f = 1 + q * q;
  return 0.63661977 / (h * f * f);
}
function dustDensity(x: number, y: number, z: number, r2: number, plane: number, lane: number) {
  const displaced = z - lane;
  const clumps = Math.abs(displaced) < 0.085 ? 0.38 + 2.0 * dustCrossSection(x, y, z) : 1;
  return (
    clumps * (0.78 * profile(displaced, 0.012 + 0.004 * r2) + 0.22 * profile(z - (3.4 * lane - 2.4 * plane), 0.02))
  );
}
function bulgeScale(id: AtlasGalaxyId, x: number) {
  if (id === 'milky-way') return 0.039 + 0.034 / (1 + ((Math.abs(x) - 0.12) * 14) ** 2);
  return id === 'm31' ? 0.103 : 0.019;
}
/** Front-to-back transfer through a spiral. Output is RGB radiance followed by
 * RGB transmittance. Integration stops at the observer even inside the bulge. */
const dustBasis=galacticBodies['milky-way'].basis.map(galacticVector);
export function diskRayInDust(x:number,y:number,z:number):Vec3 {
  const component=(i:number)=>x*dustBasis[0][i]+y*dustBasis[1][i]+z*dustBasis[2][i];
  return [component(0),component(1),component(2)];
}
export function integrateSpiral(
  id: AtlasGalaxyId,
  grid: Float32Array,
  layers: Float32Array,
  ox: number,
  oy: number,
  oz: number,
  ax: number,
  ay: number,
  az: number,
  near: number,
  far: number,
  out: Float64Array,
  medium?:{map:DustMap;eye:Vec3;gain:number},
) {
  out[0] = out[1] = out[2] = 0;
  out[3] = out[4] = out[5] = 1;
  const measure = out.length > 6;
  let moment = 0,
    total = 0;
  if (measure) out[6] = 0;
  const limit = 0.34;
  if (Math.abs(az) > 0.00001) {
    const lo = (-limit - oz) / az,
      hi = (limit - oz) / az;
    near = Math.max(near, Math.min(lo, hi));
    far = Math.min(far, Math.max(lo, hi));
  } else if (Math.abs(oz) > limit) return;
  const horizontal = Math.hypot(ax, ay),
    speed = Math.hypot(horizontal, az);
  const across = 0.015 / Math.max(0.09, horizontal),
    vertical = 1 / Math.max(0.055 * horizontal, Math.abs(az));
  const mw = id === 'milky-way';
  const pcPerT=speed*diskRadiusPc;
  const direction=medium ? diskRayInDust(ax/speed,ay/speed,az/speed) : undefined;
  const interval=medium && direction ? measuredSegment(medium.map,medium.eye,direction,far*pcPerT) : [0,0];
  const entry=interval[0]/pcPerT,exit=interval[1]/pcPerT;
  let t = near,
    zLane = 0;
  for (let i = 0; i < 232 && t < far; i++) {
    const measured=!!medium && t>=entry-1e-10 && t<exit-1e-10;
    const boundary=measured?exit:(t<entry-1e-10?entry:far);
    const dr = Math.min(far - t, boundary-t, across, (0.0026 + 0.24 * Math.abs(oz + t * az - zLane)) * vertical);
    const mid = t + dr * 0.5;
    const x = ox + mid * ax,
      y = oy + mid * ay,
      z = oz + mid * az;
    t += dr;
    const gx = (x / extent + 1) * cells * 0.5 - 0.5,
      gy = (y / extent + 1) * cells * 0.5 - 0.5;
    const ix = Math.floor(gx),
      iy = Math.floor(gy);
    if (ix < 0 || iy < 0 || ix + 1 >= cells || iy + 1 >= cells) continue;
    const fx = gx - ix,
      fy = gy - iy,
      p = 4 * (iy * cells + ix),
      down = p + 4 * cells;
    const tl = (1 - fx) * (1 - fy),
      tr = fx * (1 - fy),
      bl = (1 - fx) * fy,
      br = fx * fy;
    const at = (field: Float32Array, ch: number) =>
      tl * field[p + ch] + tr * field[p + 4 + ch] + bl * field[down + ch] + br * field[down + 4 + ch];
    const old = at(layers, 0),
      plane = at(layers, 1),
      bulge = at(layers, 3);
    zLane = at(layers, 2);
    const dz = z - plane,
      r2 = x * x + y * y;
    const thin = profile(dz, 0.014 + 0.006 * r2),
      fraction = mw ? thickColumnFraction(Math.sqrt(r2)*diskRadiusPc) : 0;
    const thick = mw
      ? (1-fraction)*Math.exp(-Math.abs(dz)*diskRadiusPc/diskHeights[0])*diskRadiusPc/(2*diskHeights[0]) +
        fraction*Math.exp(-Math.abs(dz)*diskRadiusPc/diskHeights[1])*diskRadiusPc/(2*diskHeights[1])
      : .76*profile(dz,.039)+.24*profile(dz,.094);
    const oldLight = old * (thick - thin);
    let core = 0;
    if (bulge > 0.0004) {
      const h = bulgeScale(id, x);
      const split = mw ? 0.46 * Math.min(0.18, Math.abs(x)) : 0;
      const density = mw
        ? 0.5 * profile(z, h) + 0.25 * (profile(z - split, 0.62 * h) + profile(z + split, 0.62 * h))
        : profile(z, h);
      core = bulge * density;
    }
    const dustProfile = dustDensity(x, y, z, r2, plane, zLane);
    const length = dr * speed;
    const blueColumn = at(grid, 2);
    const survey=measured && medium && direction ? traceDust(medium.map,
      add3(medium.eye, scale3(direction,(t-dr)*pcPerT)), direction, dr*pcPerT,true) : null;
    const tau = survey?.tau ??
      (1.75 * at(grid, 3) + 0.38 * old + 0.25 * Math.max(0, blueColumn - 0.67 * old)) * dustProfile * length;
    const taper = Math.min(1, (limit - Math.abs(z)) / 0.075);
    const previousGreen = out[1],
      previousThrough = out[4];
    for (let ch = 0; ch < 3; ch++) {
      const q = tau * (survey ? extinctionRGB[ch] : ch === 0 ? 0.64 : ch === 1 ? 1 : 1.52);
      const att = Math.exp(-q);
      const meanTransmission = q < 0.001 ? 1 - 0.5 * q : (1 - att) / q;
      const source =
        (ch === 2 ? blueColumn : at(grid, ch)) * thin +
        oldLight * (ch === 0 ? 0.94 : ch === 1 ? 0.78 : 0.67) +
        core * (ch === 0 ? 1 : ch === 1 ? 0.68 : 0.4);
      out[ch] += out[3 + ch] * Math.max(0, source) * length * taper * meanTransmission;
      if(survey && medium)out[ch]+=out[3+ch]*(ch===0?survey.r:ch===1?survey.g:survey.b)/(.65*medium.gain);
      out[3 + ch] *= att;
    }
    if (measure) {
      const weight = out[1] - previousGreen + 0.35 * (previousThrough - out[4]);
      moment += weight * mid;
      total += weight;
    }
    if (out[3] < 0.0015) break;
  }
  if (measure && total > 0.012) out[6] = moment / total;
}

/** Integrate only between this star and the eye (never the entire disk).
 * Uses the same dust sheet, lifted material and optical-depth units as the volume. */
export function spiralStarlight(id: AtlasGalaxyId, eye: Vec3, star: Vec3) {
  const dz = star[2] - eye[2],
    slab = 0.105;
  let low = 0,
    high = 1;
  if (Math.abs(dz) > 1e-12) {
    const a = (-slab - eye[2]) / dz,
      b = (slab - eye[2]) / dz;
    low = Math.max(0, Math.min(a, b));
    high = Math.min(1, Math.max(a, b));
  } else if (Math.abs(eye[2]) > slab) return 1;
  if (high <= low) return 1;
  const dx = star[0] - eye[0],
    dy = star[1] - eye[1],
    planar = dx * dx + dy * dy;
  if (planar > 1e-14) {
    const b = dx * eye[0] + dy * eye[1],
      disc = b * b - planar * (eye[0] * eye[0] + eye[1] * eye[1] - extent * extent);
    if (disc <= 0) return 1;
    const root = Math.sqrt(disc);
    low = Math.max(low, (-b - root) / planar);
    high = Math.min(high, (-b + root) / planar);
  }
  if (high <= low) return 1;
  const span = high - low;
  const n = Math.min(112, Math.max(2, Math.ceil(span * Math.max(Math.sqrt(planar) * 25, Math.abs(dz) * 203))));
  const step = span / n,
    ds = step * Math.sqrt(planar + dz * dz);
  const grid = galacticGrid(id),
    layers = galacticStrata(id)!;
  let tau = 0;
  for (let i = 0; i < n; i++) {
    const t = low + (i + 0.5) * step,
      x = eye[0] + t * dx,
      y = eye[1] + t * dy,
      z = eye[2] + t * dz;
    const gx = (x / extent + 1) * cells * 0.5 - 0.5,
      gy = (y / extent + 1) * cells * 0.5 - 0.5,
      ix = Math.floor(gx),
      iy = Math.floor(gy);
    if (ix < 0 || iy < 0 || ix >= cells - 1 || iy >= cells - 1) continue;
    const fx = gx - ix,
      fy = gy - iy,
      k = 4 * (iy * cells + ix),
      q = k + cells * 4;
    const tl = (1 - fx) * (1 - fy),
      tr = fx * (1 - fy),
      bl = (1 - fx) * fy,
      br = fx * fy;
    const at = (a: Float32Array, ch: number) =>
      tl * a[k + ch] + tr * a[k + 4 + ch] + bl * a[q + ch] + br * a[q + 4 + ch];
    const lane = at(layers, 2),
      plane = at(layers, 1),
      old = at(layers, 0);
    tau +=
      ds *
      (1.75 * at(grid, 3) + 0.38 * old + 0.25 * Math.max(0, at(grid, 2) - 0.67 * old)) *
      dustDensity(x, y, z, x * x + y * y, plane, lane);
    if (tau > 10) return 0;
  }
  return Math.exp(-tau);
}

/** A disk seen edge-on has many points on one sightline. Aim at the depth
 * of the material that actually contributes light or extinction to this pixel. */
export function pickFlightRegion(
  id: AtlasGalaxyId,
  camera: ReturnType<typeof flightCamera>,
  x: number,
  y: number,
): Vec3 | null {
  const body = galacticBodies[id],
    eye = scale3(sub3(camera.eye, body.position), 1 / body.radius);
  if (
    (body.galaxy.kind !== 'spiral' && body.galaxy.kind !== 'barred') ||
    Math.abs(dot3(eye, body.basis[2])) > 0.125 * norm3(eye)
  )
    return pickGalaxyOffset(id, camera, x, y);
  const ray = flightRay(camera, x, y),
    a = dot3(ray, ray),
    b = dot3(eye, ray);
  const disc = b * b - a * (dot3(eye, eye) - extent * extent);
  if (disc <= 0) return null;
  const root = Math.sqrt(disc),
    near = Math.max(0, (-b - root) / a),
    far = (-b + root) / a;
  if (far <= near) return null;
  const local = (v: Vec3): Vec3 => [dot3(v, body.basis[0]), dot3(v, body.basis[1]), dot3(v, body.basis[2])];
  const o = local(eye),
    d = local(ray),
    transfer = new Float64Array(7);
  integrateSpiral(
    id,
    galacticGrid(id),
    galacticStrata(id)!,
    o[0],
    o[1],
    o[2],
    d[0],
    d[1],
    d[2],
    near,
    far,
    transfer,
  );
  return transfer[6] > 0 ? scale3(add3(eye, scale3(ray, transfer[6])), body.radius) : null;
}
