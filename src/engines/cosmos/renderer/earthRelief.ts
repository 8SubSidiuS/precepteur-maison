// Copernicus GLO-90 and NOAA ETOPO 2022 elevations in a local east/north/up WGS84 frame around Everest.
// Each bilinear grid cell is split into the same two triangles on CPU and GPU.
import { WGS84_A_METERS, WGS84_ECCENTRICITY_SQ } from '../physics/constants';
import { add3, dot3, scale3, sub3 } from '../physics/ephemeris';
import type { Vec3 } from '../types';
import { flightAsset } from './flightAsset';
import { meridianAxes } from './earthFlightLens';

export const reliefSite = { latitude: 27.988, longitude: 86.925 };
export const reliefFrame = meridianAxes(reliefSite.longitude, reliefSite.latitude);
export const reliefAxes = [reliefFrame.east, reliefFrame.north, reliefFrame.radial] as const;
const prime = WGS84_A_METERS / 1000 / Math.sqrt(1 - WGS84_ECCENTRICITY_SQ * reliefFrame.radial[2] ** 2);
export const reliefOrigin: Vec3 = [
  prime * reliefFrame.radial[0],
  prime * reliefFrame.radial[1],
  prime * (1 - WGS84_ECCENTRICITY_SQ) * reliefFrame.radial[2],
];
export const reliefVector = (v: Vec3): Vec3 => [
  dot3(v, reliefAxes[0]),
  dot3(v, reliefAxes[1]),
  dot3(v, reliefAxes[2]),
];
export const reliefPoint = (p: Vec3) => reliefVector(sub3(p, reliefOrigin));
export const fromRelief = (v: Vec3) =>
  add3(scale3(reliefAxes[0], v[0]), add3(scale3(reliefAxes[1], v[1]), scale3(reliefAxes[2], v[2])));
export const reliefCells = 1536,
  reliefPitch = 0.15,
  reliefHalf = (reliefPitch * reliefCells) / 2;
const side = reliefCells + 1,
  blocks = reliefCells / 8;
export interface EarthRelief {
  nodes: Int16Array<ArrayBuffer>;
  bounds: Int16Array<ArrayBuffer>;
}
export function parseEarthRelief(bytes: ArrayBuffer): EarthRelief {
  const h = new DataView(bytes),
    offset = 16 + side * side * 2;
  if (
    bytes.byteLength !== offset + 2 * blocks ** 2 ||
    h.getUint32(0) !== 0x48494d31 ||
    h.getUint16(4, true) !== reliefCells ||
    h.getUint16(6, true) !== reliefPitch * 1000 ||
    Math.abs(h.getFloat32(8, true) - reliefSite.latitude) > 1e-4 ||
    Math.abs(h.getFloat32(12, true) - reliefSite.longitude) > 1e-4
  )
    throw Error('Relief de l’Himalaya incomplet.');
  return { nodes: new Int16Array(bytes, 16, side * side), bounds: new Int16Array(bytes, offset) };
}
let pending: Promise<EarthRelief> | undefined;
export function acquireEarthRelief() {
  return (pending ??= flightAsset('/cosmos/models/himalaya-relief-v1.bin')
    .then(parseEarthRelief)
    .catch((error) => {
      pending = undefined;
      throw error;
    }));
}
export function withinReliefFlight(view: { longitude: number; latitude: number; distanceRadii?: number }) {
  return (
    !!view.distanceRadii &&
    view.distanceRadii < 1.13 &&
    Math.abs(view.latitude - reliefSite.latitude) < 9 &&
    Math.abs(view.longitude - reliefSite.longitude) < 10
  );
}
// Intersect a finite ray with the terrain, skipping groups of 8x8 cells whose
// tallest point is below the ray. Triangle planes give exact subcell intersections.
export function reliefIntersection(map: EarthRelief, eye: Vec3, ray: Vec3, limit = 5000) {
  let near = 0,
    far = limit;
  for (let i = 0; i < 3; i++) {
    const low = i === 2 ? -4 : -reliefHalf,
      high = i === 2 ? 9 : reliefHalf;
    if (Math.abs(ray[i]) < 1e-10) {
      if (eye[i] < low || eye[i] > high) return null;
      continue;
    }
    const t1 = (low - eye[i]) / ray[i],
      t2 = (high - eye[i]) / ray[i];
    near = Math.max(near, Math.min(t1, t2));
    far = Math.min(far, Math.max(t1, t2));
  }
  const boundary = (cell: number, spacing: number, origin: number, dir: number) => {
    if (Math.abs(dir) < 1e-10) return Infinity;
    const index = Math.floor(cell / spacing) * spacing + (dir > 0 ? spacing : 0);
    return (index * reliefPitch - reliefHalf - origin) / dir;
  };
  for (let t = near, step = 0; t < far && step < 2 * reliefCells + 16; step++) {
    const x = (eye[0] + ray[0] * (t + 0.000002) + reliefHalf) / reliefPitch;
    const y = (eye[1] + ray[1] * (t + 0.000002) + reliefHalf) / reliefPitch;
    const i = Math.min(reliefCells - 1, Math.max(0, Math.floor(x))),
      j = Math.min(reliefCells - 1, Math.max(0, Math.floor(y)));
    const exitBlock = Math.min(far, boundary(i, 8, eye[0], ray[0]), boundary(j, 8, eye[1], ray[1]));
    const maxHeight = map.bounds[(j >> 3) * blocks + (i >> 3)] * 0.001;
    if (eye[2] + Math.min(t * ray[2], exitBlock * ray[2]) > maxHeight + 0.00001) {
      t = Math.max(t + 0.000002, exitBlock);
      continue;
    }
    const end = Math.min(far, boundary(i, 1, eye[0], ray[0]), boundary(j, 1, eye[1], ray[1]));
    const idx = j * side + i,
      h00 = map.nodes[idx] * 0.001,
      h10 = map.nodes[idx + 1] * 0.001,
      h01 = map.nodes[idx + side] * 0.001,
      h11 = map.nodes[idx + side + 1] * 0.001;
    let best = Infinity,
      bx = 0,
      by = 0;
    for (let triangle = 0; triangle < 2; triangle++) {
      const sx = (triangle ? h11 - h01 : h10 - h00) / reliefPitch,
        sy = (triangle ? h11 - h10 : h01 - h00) / reliefPitch;
      const rx = eye[0] + reliefHalf - i * reliefPitch,
        ry = eye[1] + reliefHalf - j * reliefPitch;
      const height = triangle ? h10 + h01 - h11 : h00;
      const slope = ray[2] - sx * ray[0] - sy * ray[1];
      if (Math.abs(slope) < 1e-9) continue;
      const hit = (height + sx * rx + sy * ry - eye[2]) / slope;
      const diagonal = (rx + ry + (ray[0] + ray[1]) * hit) / reliefPitch;
      if (
        hit >= Math.max(0, t - 0.000001) &&
        hit <= end + 0.000001 &&
        hit < best &&
        (triangle ? diagonal >= 1 - 0.000001 : diagonal <= 1 + 0.000001)
      ) {
        best = hit;
        bx = sx;
        by = sy;
      }
    }
    if (Number.isFinite(best)) return { distance: best, eastSlope: bx, northSlope: by };
    t = Math.max(t + 0.000002, end);
  }
  return null;
}

// EarthDisc's software geometry is expressed in Cartesian axes rotated by
// the camera longitude. The local map stays fixed while Earth and camera turn.
export function reliefCamera(longitude: number, latitude: number, distance: number) {
  const l = (longitude * Math.PI) / 180,
    b = (latitude * Math.PI) / 180;
  const toLocal = [
    reliefVector([Math.cos(l), Math.sin(l), 0]),
    reliefVector([-Math.sin(l), Math.cos(l), 0]),
    reliefVector([0, 0, 1]),
  ];
  const rotate = (x: number, y: number, z: number): Vec3 => [
    x * toLocal[0][0] + y * toLocal[1][0] + z * toLocal[2][0],
    x * toLocal[0][1] + y * toLocal[1][1] + z * toLocal[2][1],
    x * toLocal[0][2] + y * toLocal[1][2] + z * toLocal[2][2],
  ];
  const eye = reliefPoint([
    distance * Math.cos(b) * Math.cos(l),
    distance * Math.cos(b) * Math.sin(l),
    distance * Math.sin(b),
  ]);
  return { eye, rotate };
}

export function reliefSlopes(map: EarthRelief, x: number, y: number): [number, number] {
  const gx = Math.max(1, Math.min(reliefCells - 2, (x + reliefHalf) / reliefPitch)),
    gy = Math.max(1, Math.min(reliefCells - 2, (y + reliefHalf) / reliefPitch));
  const i = Math.floor(gx),
    j = Math.floor(gy),
    fx = gx - i,
    fy = gy - j,
    k = j * side + i,
    h = map.nodes;
  function gradient(d: number) {
    const a = h[k + d] - h[k - d],
      b = h[k + 1 + d] - h[k + 1 - d],
      c = h[k + side + d] - h[k + side - d],
      e = h[k + side + 1 + d] - h[k + side + 1 - d];
    return (((1 - fy) * (a + fx * (b - a)) + fy * (c + fx * (e - c))) * 0.0005) / reliefPitch;
  }
  return [gradient(1), gradient(side)];
}
