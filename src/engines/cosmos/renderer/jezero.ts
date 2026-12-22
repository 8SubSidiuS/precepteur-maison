import { add3, cross3, dot3, normalize3, scale3, sub3 } from '../physics/ephemeris';
import type { Vec3 } from '../types';
import { flightAsset } from './flightAsset';
import { loadProbeMesh, probeVertexStride, rasterShadow, type ProbeMesh } from './voyagerMesh';

const DEG = Math.PI / 180;
export const jezeroRadius = 3396190;
const latParallel = 18.4663 * DEG;
export type RoverStop = {
  sol: number;
  rmc: string;
  east: number;
  north: number;
  altitude: number;
  yaw: number;
  pitch: number;
  roll: number;
};
export type Drive = {
  sol: number;
  from: string;
  to: string;
  length: number;
  startMetres: number;
  xy: number[];
  distances: number[];
};
export type RoverRoute = {
  stops: RoverStop[];
  drives: Drive[];
  lengthM: number;
  rollingDistance: Map<string, number>;
};
type Grid = { x: number; y: number; sx: number; sy: number; w: number; h: number; z: Int16Array };
export function decodeJezero(bytes: ArrayBuffer): Grid[] {
  const view = new DataView(bytes);
  if (bytes.byteLength < 8 || view.getUint32(0) !== 0x4a5a4431) throw Error('Relief de Jezero invalide');
  const num = view.getUint32(4, true),
    grids: Grid[] = [];
  if (!num || num > 32) throw Error('Grilles de Jezero invalides');
  let i = 8;
  for (let k = 0; k < num; k++) {
    if (i + 40 > bytes.byteLength) throw Error('Relief de Jezero incomplet');
    const [x, y, sx, sy] = [0, 8, 16, 24].map((off) => view.getFloat64(i + off, true));
    const w = view.getUint32(i + 32, true),
      h = view.getUint32(i + 36, true);
    i += 40;
    if (
      ![x, y, sx, sy].every(Number.isFinite) ||
      sx <= 0 ||
      sy <= 0 ||
      w < 2 ||
      h < 2 ||
      2 * w * h > bytes.byteLength - i
    )
      throw Error('Grille altimétrique invalide');
    grids.push({ x, y, sx, sy, w, h, z: new Int16Array(bytes, i, w * h) });
    i += w * h * 2;
  }
  if (i !== bytes.byteLength) throw Error('Longueur du relief invalide');
  return grids;
}
export function decodeRoute(raw: ArrayBuffer): RoverRoute {
  const data = JSON.parse(new TextDecoder().decode(raw));
  const ids = new Set<string>();
  const stops: RoverStop[] = data.stops.map((r: (number | string)[]) => {
    if (
      r.length !== 8 ||
      typeof r[1] !== 'string' ||
      ids.has(r[1]) ||
      r.some((v, i) => i !== 1 && !Number.isFinite(v))
    )
      throw Error('Position du rover invalide');
    ids.add(r[1]);
    return {
      sol: Number(r[0]),
      rmc: r[1],
      east: +r[2] / 100,
      north: +r[3] / 100,
      altitude: +r[4] / 100,
      yaw: +r[5] / 100,
      pitch: +r[6] / 100,
      roll: +r[7] / 100,
    };
  });
  const rollingDistance = new Map<string, number>();
  let accumulated = 0;
  const drives: Drive[] = data.segments.map(
    ([sol, from, to, length, coords]: [number, string, string, number, number[]]) => {
      if (
        !ids.has(from) ||
        !ids.has(to) ||
        !Number.isFinite(length) ||
        length < 0 ||
        coords.length < 4 ||
        coords.length % 2 ||
        !coords.every(Number.isFinite)
      )
        throw Error('Trajet du rover invalide');
      const xy = coords.map((n) => n / 10),
        distances = [0];
      for (let i = 2; i < xy.length; i += 2)
        distances.push(
          distances[distances.length - 1] + Math.hypot(xy[i] - xy[i - 2], xy[i + 1] - xy[i - 1]),
        );
      const startMetres = rollingDistance.get(from) ?? accumulated;
      rollingDistance.set(from, startMetres);
      accumulated = startMetres + length / 100;
      rollingDistance.set(to, accumulated);
      return { sol, from, to, startMetres, length: length / 100, xy, distances };
    },
  );
  if (!stops.length || !drives.length || !Number.isFinite(data.lengthM))
    throw Error('Parcours de Jezero incomplet');
  let last = 0;
  for (const stop of stops) {
    last = rollingDistance.get(stop.rmc) ?? last;
    rollingDistance.set(stop.rmc, last);
  }
  return { stops, drives, lengthM: data.lengthM, rollingDistance };
}
let loading: Promise<{ grids: Grid[]; route: RoverRoute; mesh: ProbeMesh }> | undefined;
export function loadJezero() {
  return (loading ??= Promise.all([
    flightAsset('/cosmos/models/jezero-dem-v1.bin').then(decodeJezero),
    flightAsset('/cosmos/models/jezero-route-v1.json').then(decodeRoute),
    loadProbeMesh('perseverance'),
  ])
    .then(([grids, route, mesh]) => ({ grids, route, mesh }))
    .catch((e) => {
      loading = undefined;
      throw e;
    }));
}
export type JezeroData = Awaited<ReturnType<typeof loadJezero>>;
export function marsCoordinates(east: number, north: number) {
  return {
    lat: (north + 1093000) / (jezeroRadius * DEG),
    lon: (east + 4354000) / (jezeroRadius * DEG * Math.cos(latParallel)),
  };
}
function gridPoint(g: Grid, e: number, n: number) {
  const u = (e - g.x) / g.sx,
    v = (g.y - n) / g.sy;
  const x = Math.floor(u),
    y = Math.floor(v);
  if (x < 0 || y < 0 || x + 1 >= g.w || y + 1 >= g.h) return null;
  const i = y * g.w + x,
    a = g.z[i],
    b = g.z[i + 1],
    c = g.z[i + g.w],
    d = g.z[i + g.w + 1];
  if (Math.min(a, b, c, d) === -32768) return null;
  const fx = u - x,
    fy = v - y;
  return ((a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy) * 0.1 - 2500;
}
export function surveyElevation(grids: Grid[], e: number, n: number) {
  let mixed = 0,
    weight = 1,
    spacing = 0;
  for (let i = grids.length - 1; i >= 0; i--) {
    const g = grids[i],
      z = gridPoint(g, e, n);
    if (z === null) continue;
    if (!spacing) spacing = g.sy;
    const x = (e - g.x) / g.sx,
      y = (g.y - n) / g.sy,
      edge = Math.min(x, y, g.w - 1 - x, g.h - 1 - y);
    const t = i === 0 ? 1 : Math.max(0, Math.min(1, edge / 12)),
      blend = t * t * (3 - 2 * t);
    mixed += z * weight * blend;
    weight *= 1 - blend;
    if (weight < 1e-8) return { z: mixed, spacing };
  }
  return spacing && weight < 1 ? { z: mixed / (1 - weight), spacing } : null;
}
export function roverAxes(p: RoverStop) {
  const yaw = p.yaw * DEG,
    pitch = p.pitch * DEG,
    roll = p.roll * DEG;
  const horizontal: Vec3 = [Math.sin(yaw), Math.cos(yaw), 0],
    right0: Vec3 = [Math.cos(yaw), -Math.sin(yaw), 0];
  const fwd: Vec3 = [horizontal[0] * Math.cos(pitch), horizontal[1] * Math.cos(pitch), Math.sin(pitch)];
  const u0 = cross3(right0, fwd),
    right = sub3(scale3(right0, Math.cos(roll)), scale3(u0, Math.sin(roll)));
  return [right, fwd, cross3(right, fwd)] as const;
}
export type RoverAxes = ReturnType<typeof roverAxes>;
export const transformRover = (v: Vec3, axes: RoverAxes): Vec3 =>
  add3(scale3(axes[0], v[0]), add3(scale3(axes[1], v[1]), scale3(axes[2], v[2])));
export const localRover = (v: Vec3, axes: RoverAxes): Vec3 => [
  dot3(v, axes[0]),
  dot3(v, axes[1]),
  dot3(v, axes[2]),
];
export function drivePose(route: RoverRoute, drive: Drive, progress: number) {
  const a = route.stops.find((s) => s.rmc === drive.from)!,
    b = route.stops.find((s) => s.rmc === drive.to)!;
  if (progress <= 0) return a;
  if (progress >= 1) return b;
  const len = drive.distances.at(-1)!,
    dist = progress * len;
  let i = drive.distances.findIndex((d, j) => j > 0 && d > dist);
  if (i < 0) i = drive.distances.length - 1;
  const f = (dist - drive.distances[i - 1]) / Math.max(1e-9, drive.distances[i] - drive.distances[i - 1]),
    xy = drive.xy,
    j = 2 * i;
  return {
    ...b,
    east: xy[j - 2] + f * (xy[j] - xy[j - 2]),
    north: xy[j - 1] + f * (xy[j + 1] - xy[j - 1]),
    yaw: Math.atan2(xy[j] - xy[j - 2], xy[j + 1] - xy[j - 1]) / DEG,
    roll: a.roll + (b.roll - a.roll) * progress,
    pitch: a.pitch + (b.pitch - a.pitch) * progress,
  };
}
// Mars24 short solar series. The chosen time is local true solar time; one sol
// of seasonal precision is sufficient for the controllable inspection lighting.
export function jezeroSun(sol: number, hour: number, latDeg: number): Vec3 {
  const days = (Date.UTC(2021, 1, 18, 20, 55) - Date.UTC(2000, 0, 1, 12)) / 86400000 + sol * 1.02749125;
  const m = (19.387 + 0.52402075 * days) * DEG;
  const ls =
    (270.3863 +
      0.5240384 * days +
      (10.691 + 0.0000003 * days) * Math.sin(m) +
      0.623 * Math.sin(2 * m) +
      0.05 * Math.sin(3 * m) +
      0.005 * Math.sin(4 * m)) *
    DEG;
  const dec = Math.asin(Math.sin(25.19 * DEG) * Math.sin(ls)),
    h = (hour - 12) * 15 * DEG,
    lat = latDeg * DEG;
  return [
    -Math.cos(dec) * Math.sin(h),
    Math.sin(dec) * Math.cos(lat) - Math.cos(dec) * Math.cos(h) * Math.sin(lat),
    Math.sin(dec) * Math.sin(lat) + Math.cos(dec) * Math.cos(h) * Math.cos(lat),
  ];
}
export function roverGround(grids: Grid[], stop: RoverStop) {
  const base = surveyElevation(grids, stop.east, stop.north);
  if (!base) throw Error('Position hors de la couverture de Jezero');
  const up = roverAxes(stop)[2];
  return (x: number, y: number) => {
    const rr = x * x + y * y,
      r = Math.sqrt(rr);
    const tangent = -(up[0] * x + up[1] * y) / up[2];
    if (r <= 2) return tangent;
    const z = surveyElevation(grids, stop.east + x, stop.north + y);
    if (!z) return NaN;
    const t = Math.min(1, (r - 2) / 8),
      smooth = t * t * (3 - 2 * t);
    return (1 - smooth) * tangent + smooth * (z.z - base.z - rr / (2 * jezeroRadius));
  };
}
export type Ground = ReturnType<typeof roverGround>;
export type RoverView = 'rover' | 'roues' | 'mat' | 'delta' | 'trajet';
export type SurfaceLook = { yaw: number; pitch: number; range: number; x: number; y: number };
export function surfaceLook(view: RoverView, stop: RoverStop): SurfaceLook {
  if (view === 'mat' || view === 'delta') return { yaw: stop.yaw, pitch: -6, range: 1, x: 0, y: 0 };
  if (view === 'trajet') return { yaw: 218, pitch: 58, range: 2200, x: 0, y: 0 };
  return {
    yaw: stop.yaw + (view === 'roues' ? 92 : 39),
    pitch: view === 'roues' ? 10 : 12,
    range: view === 'roues' ? 3.6 : 4.95,
    x: 0,
    y: 0,
  };
}
export function surfaceCamera(view: RoverView, look: SurfaceLook, axes: RoverAxes, ground: Ground) {
  const az = look.yaw * DEG,
    el = look.pitch * DEG;
  const ray: Vec3 = [Math.sin(az) * Math.cos(el), Math.cos(az) * Math.cos(el), Math.sin(el)];
  const focus: Vec3 = [look.x, look.y, ground(look.x, look.y) + (view === 'roues' ? 0.32 : 1)];
  let eye: Vec3, forward: Vec3;
  if (view === 'mat' || view === 'delta') {
    eye = add3(transformRover([0.48, 1.0, 2.1], axes), [look.x, look.y, ground(look.x, look.y)]);
    forward = ray;
  } else {
    eye = add3(focus, scale3(ray, look.range));
    const floor = ground(eye[0], eye[1]);
    if (Number.isFinite(floor)) eye = [eye[0], eye[1], Math.max(eye[2], floor + 0.18)];
    forward = normalize3(sub3(focus, eye));
  }
  const right = normalize3(cross3(forward, [0, 0, 1]));
  return { eye, forward, right, up: cross3(right, forward) };
}
export type SurfaceCamera = ReturnType<typeof surfaceCamera>;
export const shadowSize = 384,
  shadowSpan = 5.4;
export function roverShadow(mesh: ProbeMesh, sun: Vec3, axes: RoverAxes) {
  const local = localRover(sun, axes),
    right = normalize3(cross3(local, Math.abs(local[2]) > 0.96 ? [0, 1, 0] : [0, 0, 1])),
    up = cross3(local, right);
  const n = mesh.vertices.length / probeVertexStride,
    p = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const j = i * probeVertexStride,
      x = mesh.vertices[j],
      y = mesh.vertices[j + 1],
      z = mesh.vertices[j + 2] - 1;
    p[3 * i] = (0.5 + (x * right[0] + y * right[1] + z * right[2]) / shadowSpan) * shadowSize;
    p[3 * i + 1] = (0.5 + (x * up[0] + y * up[1] + z * up[2]) / shadowSpan) * shadowSize;
    p[3 * i + 2] = x * local[0] + y * local[1] + z * local[2];
  }
  return {
    depths: rasterShadow(mesh.indices, p, shadowSize),
    right: transformRover(right, axes),
    up: transformRover(up, axes),
    center: axes[2],
    sun,
  };
}
export type RoverShadow = ReturnType<typeof roverShadow>;

const wheelGeometry = new WeakMap<ProbeMesh, { centres: number[][]; vertices: number[] }>();
export function rollingRover(mesh: ProbeMesh, metres: number): ProbeMesh {
  if (!metres) return mesh;
  let geometry = wheelGeometry.get(mesh);
  if (!geometry) {
    const bounds = Array.from({ length: 6 }, () => [Infinity, -Infinity, Infinity, -Infinity]),
      vertices: number[] = [];
    for (let i = 0; i < mesh.vertices.length; i += probeVertexStride) {
      const id = mesh.vertices[i + 11] - 1;
      if (id < 0 || id >= 6) continue;
      const box = bounds[id],
        y = mesh.vertices[i + 1],
        z = mesh.vertices[i + 2];
      vertices.push(i);
      box[0] = Math.min(box[0], y);
      box[1] = Math.max(box[1], y);
      box[2] = Math.min(box[2], z);
      box[3] = Math.max(box[3], z);
    }
    geometry = { centres: bounds.map(([a, b, c, d]) => [(a + b) / 2, (c + d) / 2, (d - c) / 2]), vertices };
    wheelGeometry.set(mesh, geometry);
  }
  const angles = geometry.centres.map((c) => {
    const a = -metres / c[2];
    return [Math.cos(a), Math.sin(a)];
  });
  const v = mesh.vertices.slice();
  for (const i of geometry.vertices) {
    const id = v[i + 11] - 1,
      [cy, cz] = geometry.centres[id],
      [c, s] = angles[id],
      y = v[i + 1] - cy,
      z = v[i + 2] - cz;
    v[i + 1] = cy + c * y - s * z;
    v[i + 2] = cz + s * y + c * z;
    const ny = v[i + 4],
      nz = v[i + 5];
    v[i + 4] = c * ny - s * nz;
    v[i + 5] = s * ny + c * nz;
  }
  return { ...mesh, vertices: v };
}
