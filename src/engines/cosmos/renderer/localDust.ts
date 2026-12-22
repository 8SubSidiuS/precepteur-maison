import { AU_METERS, PARSEC_METERS } from '../physics/constants';
import { add3, cross3, dot3, normalize3, scale3, sub3 } from '../physics/ephemeris';
import type { Vec3 } from '../types';
import { equatorialToFlight, type ObserverPose } from './planetFlight';
import { flightAsset } from './flightAsset';

// CCM89, R_V=3.1 at 690, 550, 450 nm, normalized at 640 nm as a
// representative wavelength for Gaia G. The displayed G transmission uses
// the measured band directly; RGB is a three-wavelength approximation.
export const extinctionRGB = [0.90835, 1.18494, 1.52786] as const;
export const auPerPc = PARSEC_METERS / AU_METERS;
// Galactic axes in ICRS (J2000), transformed to the flight's ecliptic frame.
const axes = [
  equatorialToFlight([-0.0548755604, -0.8734370902, -0.4838350155]),
  equatorialToFlight([0.4941094279, -0.44482963, 0.7469822445]),
  equatorialToFlight([-0.867666149, -0.1980763734, 0.4559837762]),
];
export const galacticVector = (v: Vec3): Vec3 => [dot3(v, axes[0]), dot3(v, axes[1]), dot3(v, axes[2])];
const flightVector = (v: Vec3) =>
  add3(scale3(axes[0], v[0]), add3(scale3(axes[1], v[1]), scale3(axes[2], v[2])));
export const dustEye = (eye: Vec3) => galacticVector(scale3(eye, 1 / auPerPc));

function cloud(name: string, lon: number, lat: number, pc: number) {
  const l = (lon * Math.PI) / 180,
    b = (lat * Math.PI) / 180;
  const direction = flightVector([Math.cos(b) * Math.cos(l), Math.cos(b) * Math.sin(l), Math.sin(b)]);
  return { name, position: scale3(direction, pc * auPerPc), radius: 13 * auPerPc, solid: false };
}
export const dustClouds = {
  taureau: cloud('Nuage du Taureau', 170, -15, 141),
  persee: cloud('Persée · NGC 1333', 158.35, -20.56, 300),
  ophiuchus: cloud('Ophiuchus · L1688', 353.22, 16.53, 138.4),
};
export type DustId = keyof typeof dustClouds;
export function isDustId(id: unknown): id is DustId {
  return typeof id === 'string' && Object.hasOwn(dustClouds, id);
}
export const dustIds = Object.keys(dustClouds) as DustId[];
export type DustView = 'face' | 'side' | 'inside' | 'sun';
export function cloudView(id: DustId, view: DustView): ObserverPose {
  const { position } = dustClouds[id],
    outward = normalize3(position);
  const side = normalize3(cross3(axes[2], outward));
  const eye =
    view === 'sun'
      ? scale3(outward, 5)
      : add3(
          position,
          view === 'side'
            ? scale3(side, 28 * auPerPc)
            : scale3(outward, (view === 'inside' ? -1 : -38) * auPerPc),
        );
  const front = normalize3(sub3(eye, position)),
    right = normalize3(cross3(axes[2], front));
  return { eye, front, right, up: cross3(front, right), distance: Math.hypot(...sub3(position, eye)) };
}
export type DustMode = 'optical' | 'column';
export interface DustGrid {
  origin: Vec3;
  size: Vec3;
  pitch: number;
  data: Uint8Array;
}
export interface DustMap {
  outer?: { grid: DustGrid; radius: number; bytes: ArrayBuffer };
  grids: DustGrid[];
  solarTau: Uint16Array;
  bytes: ArrayBuffer;
}
export function parseDustMap(bytes: ArrayBuffer): DustMap {
  const d = new DataView(bytes),
    grids: DustGrid[] = [];
  if (bytes.byteLength < 68 || d.getUint32(0) !== 0x44535431 || d.getUint32(4, true) !== 4)
    throw Error('Carte de poussière inconnue');
  let offset = 68;
  for (let j = 0; j < 4; j++) {
    const k = 12 + j * 14,
      origin: Vec3 = [d.getInt16(k, true), d.getInt16(k + 2, true), d.getInt16(k + 4, true)];
    const size: Vec3 = [d.getUint16(k + 6, true), d.getUint16(k + 8, true), d.getUint16(k + 10, true)],
      pitch = d.getUint16(k + 12, true);
    const length = 4 * size[0] * size[1] * size[2];
    if (
      size.some((n, i) => n !== (j ? 80 : i === 2 ? 54 : 74)) ||
      pitch !== (j ? 1 : 10) ||
      offset + length > bytes.byteLength
    )
      throw Error('Volume de poussière incomplet');
    grids.push({ origin, size, pitch, data: new Uint8Array(bytes, offset, length) });
    offset += length;
  }
  const count = d.getUint32(8, true);
  if (offset + 2 * count !== bytes.byteLength) throw Error('Photométrie de poussière incomplète');
  return { grids, solarTau: new Uint16Array(bytes, offset, count), bytes };
}
export const surveyRadiusPc = 1240;
export function withOuterDust(map: DustMap, bytes: ArrayBuffer, densityOnly = false): DustMap {
  const header = new DataView(bytes);
  const side = 200,
    pitch = 12.5,
    start = -0.5 * side * pitch,
    end = 16 + side ** 3;
  const columns = densityOnly ? 0 : map.solarTau.length;
  if (
    bytes.byteLength !== end + 2 * columns ||
    header.getUint32(0) !== 0x45334431 ||
    header.getUint32(4, true) !== side ||
    header.getFloat32(8, true) !== pitch ||
    header.getFloat32(12, true) !== surveyRadiusPc
  )
    throw Error('Carte de rougissement galactique incomplète');
  const grid: DustGrid = {
    origin: [start, start, start],
    size: [side, side, side],
    pitch,
    data: new Uint8Array(bytes, 16, side ** 3),
  };
  return {
    ...map,
    outer: { grid, radius: surveyRadiusPc, bytes },
    solarTau: densityOnly ? map.solarTau : new Uint16Array(bytes, end, columns),
  };
}
let pending: Promise<DustMap> | undefined;
let local: Promise<DustMap> | undefined;
export function acquireDust() {
  local ??= flightAsset('/cosmos/models/local-dust-v1.bin')
    .then(parseDustMap)
    .catch((error) => {
      local = undefined;
      throw error;
    });
  return (pending ??= Promise.all([
    local,
    flightAsset('/cosmos/models/galactic-reddening-v1.bin').catch(() => undefined),
  ])
    .then(([map, bytes]) => {
      if (bytes) {
        try {
          return withOuterDust(map, bytes);
        } catch {
          /* The local survey is independently usable. */
        }
      }
      pending = undefined;
      return map;
    })
    .catch((error) => {
      pending = undefined;
      throw error;
    }));
}
export function dustSegment(g: DustGrid, eye: Vec3, dir: Vec3, limit: number): [number, number] {
  let lo = 0,
    hi = limit;
  for (let i = 0; i < 3; i++) {
    const a = g.origin[i] - eye[i],
      b = a + g.size[i] * g.pitch;
    if (Math.abs(dir[i]) < 1e-10) {
      if (a > 0 || b < 0) return [0, 0];
      continue;
    }
    const x = a / dir[i],
      y = b / dir[i];
    lo = Math.max(lo, Math.min(x, y));
    hi = Math.min(hi, Math.max(x, y));
  }
  return [lo, hi];
}
const clamp = (v: number, max: number) => Math.min(max, Math.max(0, v));
function sample(
  g: DustGrid,
  x: number,
  y: number,
  z: number,
  out: Float64Array,
  channels: number,
  stride = 4,
) {
  const [nx, ny, nz] = g.size,
    a = clamp((x - g.origin[0]) / g.pitch - 0.5, nx - 1),
    b = clamp((y - g.origin[1]) / g.pitch - 0.5, ny - 1),
    c = clamp((z - g.origin[2]) / g.pitch - 0.5, nz - 1);
  const ix = Math.floor(a),
    iy = Math.floor(b),
    iz = Math.floor(c),
    fx = a - ix,
    fy = b - iy,
    fz = c - iz;
  const base = stride * (ix + nx * (iy + ny * iz)),
    dx = ix + 1 < nx ? stride : 0,
    dy = iy + 1 < ny ? stride * nx : 0,
    dz = iz + 1 < nz ? stride * nx * ny : 0;
  const d = g.data;
  for (let ch = 0; ch < channels; ch++) {
    const i = base + ch,
      j = i + dz;
    out[ch] =
      (1 - fz) *
        ((1 - fy) * (d[i] + fx * (d[i + dx] - d[i])) + fy * (d[i + dy] + fx * (d[i + dy + dx] - d[i + dy]))) +
      fz *
        ((1 - fy) * (d[j] + fx * (d[j + dx] - d[j])) + fy * (d[j + dy] + fx * (d[j + dy + dx] - d[j + dy])));
  }
}
// Midpoint integration splits at brick boundaries. Optical depth is additive;
// in-scattered light is attenuated only by material in front of that sample.
function traceCore(map: DustMap, eye: Vec3, dir: Vec3, limit: number, scatter: boolean) {
  const [start, end] = dustSegment(map.grids[0], eye, dir, limit);
  let tau = 0,
    r = 0,
    g = 0,
    b = 0,
    t = start;
  if (t >= end) return { tau, r, g, b };
  const intervals = map.grids.slice(1).map((grid) => dustSegment(grid, eye, dir, limit));
  const v = new Float64Array(4),
    coarse = new Float64Array(4),
    channels = scatter ? 4 : 1;
  while (t < end - 1e-6) {
    let stop = end,
      brick = 0;
    for (let i = 0; i < intervals.length; i++) {
      const [enter, exit] = intervals[i];
      if (exit <= enter || exit <= t + 1e-6) continue;
      if (enter > t + 1e-6) stop = Math.min(stop, enter);
      else {
        brick = i + 1;
        stop = Math.min(stop, exit);
      }
    }
    const grid = map.grids[brick],
      ds = Math.min(stop - t, grid.pitch * 0.66),
      mid = t + 0.5 * ds;
    const x = eye[0] + dir[0] * mid,
      y = eye[1] + dir[1] * mid,
      z = eye[2] + dir[2] * mid;
    sample(grid, x, y, z, v, channels);
    if (brick) {
      const ox = x - grid.origin[0],
        oy = y - grid.origin[1],
        oz = z - grid.origin[2];
      const edge = Math.max(0, Math.min(ox, oy, oz, 80 - ox, 80 - oy, 80 - oz) / 3);
      if (edge < 1) {
        sample(map.grids[0], x, y, z, coarse, channels);
        for (let i = 0; i < channels; i++) v[i] = coarse[i] + edge * (v[i] - coarse[i]);
      }
    }
    const dt = Math.expm1(v[0] * (Math.log(100001) / 255)) * 0.00001 * ds;
    if (scatter) {
      const weight = (k: number) => (Math.exp(-tau * k) * -Math.expm1(-dt * k) * 0.9) / (255 * 255);
      r += weight(extinctionRGB[0]) * v[1] * v[1];
      g += weight(extinctionRGB[1]) * v[2] * v[2];
      b += weight(extinctionRGB[2]) * v[3] * v[3];
    }
    tau += dt;
    t += ds;
  }
  return { tau, r, g, b };
}

// A ray intersects each observed volume at most once. The inner survey takes
// precedence over the outer survey wherever their footprints overlap.
export function measuredSegment(map: DustMap, eye: Vec3, dir: Vec3, limit: number): [number, number] {
  if (!map.outer) return dustSegment(map.grids[0], eye, dir, limit);
  const closest = -dot3(eye, dir);
  const normal = cross3(eye, dir);
  const disc = map.outer.radius ** 2 - dot3(normal, normal);
  if (disc <= 0) return [0, 0];
  const half = Math.sqrt(disc);
  return [Math.max(0, closest - half), Math.min(limit, closest + half)];
}

function integrateOuter(grid: DustGrid, eye: Vec3, dir: Vec3, start: number, end: number) {
  if (end <= start) return 0;
  const count = Math.ceil((end - start) / (grid.pitch * 0.66)),
    ds = (end - start) / count;
  let tau = 0;
  const value = new Float64Array(1);
  for (let i = 0; i < count; i++) {
    const t = start + (i + 0.5) * ds;
    sample(grid, eye[0] + dir[0] * t, eye[1] + dir[1] * t, eye[2] + dir[2] * t, value, 1, 1);
    tau += Math.expm1(value[0] * (Math.log(100001) / 255)) * 0.00001 * ds;
  }
  return tau;
}
export function traceDust(map: DustMap, eye: Vec3, dir: Vec3, limit = 1500, scatter = false) {
  const core = traceCore(map, eye, dir, limit, scatter);
  if (!map.outer) return core;
  const [a, b] = measuredSegment(map, eye, dir, limit);
  if (b <= a) return core;
  const [enter, leave] = dustSegment(map.grids[0], eye, dir, limit);
  const throughCore = leave > enter;
  const front = integrateOuter(map.outer.grid, eye, dir, a, throughCore ? Math.min(b, enter) : b);
  const back = throughCore ? integrateOuter(map.outer.grid, eye, dir, Math.max(a, leave), b) : 0;
  return {
    tau: front + core.tau + back,
    r: core.r * Math.exp(-front * extinctionRGB[0]),
    g: core.g * Math.exp(-front * extinctionRGB[1]),
    b: core.b * Math.exp(-front * extinctionRGB[2]),
  };
}

const solarCaches = new WeakMap<DustMap, WeakMap<Vec3, number>>();
export function starDustGain(map: DustMap, eye: Vec3, direction: Vec3, invLy: number, tauSun?: number) {
  if (!invLy || Math.hypot(...eye) < 0.025) return 1;
  const pc = 1 / (3.261563777 * invLy),
    v = galacticVector(direction);
  let solarColumns = solarCaches.get(map);
  if (!solarColumns) {
    solarColumns = new WeakMap();
    solarCaches.set(map, solarColumns);
  }
  let solar = tauSun ?? solarColumns.get(direction);
  if (solar === undefined) {
    solar = traceDust(map, [0, 0, 0], v, pc).tau;
    solarColumns.set(direction, solar);
  }
  const delta = sub3(scale3(v, pc), eye),
    dist = Math.hypot(...delta);
  return Math.exp(solar - (dist ? traceDust(map, eye, scale3(delta, 1 / dist), dist).tau : 0));
}
