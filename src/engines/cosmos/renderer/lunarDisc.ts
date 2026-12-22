import { PTOLEMAEUS } from '../physics/lunarLandmark';
import type { LitDirectionProjection, LunarPhaseObservables, Vec3 } from '../types';
import { AU_METERS, EARTH_MEAN_RADIUS_M, SUN_NOMINAL_RADIUS_M } from '../physics/constants';
import { add3, cross3, dot3, normalize3, rotateVecByQuatConj, scale3, sub3 } from '../physics/ephemeris';
import {
  computeMoonIrradiances,
  evaluateLunarRegolithBrdf,
  LUNAR_RADIUS_KM,
  LUNAR_TERRAIN_RAYS,
  visibleSolarDisc,
} from '../physics/lunarLight';

type MapData = { width: number; height: number; data: Uint8Array | Uint8ClampedArray; local?: MapData };
type Maps = { color: MapData; terrain: MapData };
function sample(map: MapData, u: number, v: number, channel: number) {
  if (map.local) {
    const lx = (u * 360 - 154) / 48,
      ly = (v * 180 - 75) / 48;
    if (lx > 0 && lx < 1 && ly > 0 && ly < 1) {
      map = map.local;
      u = Math.max(0.5 / map.width, Math.min(1 - 0.5 / map.width, lx));
      v = ly;
    }
  }
  const x = (u - Math.floor(u)) * map.width - 0.5;
  const y = Math.max(0, Math.min(map.height - 1, v * map.height - 0.5));
  const ix = Math.floor(x),
    iy = Math.floor(y);
  const left = (ix + map.width) % map.width,
    right = (left + 1) % map.width;
  const top = iy * map.width,
    bottom = Math.min(iy + 1, map.height - 1) * map.width;
  const fx = x - ix,
    fy = y - iy,
    d = map.data;
  const a = d[4 * (top + left) + channel] * (1 - fx) + d[4 * (top + right) + channel] * fx;
  const b = d[4 * (bottom + left) + channel] * (1 - fx) + d[4 * (bottom + right) + channel] * fx;
  return a + (b - a) * fy;
}

// Intersect an orthographic ray with the measured height field. Near the limb
// a ray can cross several ridges, so take the first contact from the observer.
export function lunarSurfaceDepth(
  map: MapData,
  px: number,
  py: number,
  pz: number,
  eye: Vec3,
  impact2: number,
) {
  const upper = 1 + 12 / LUNAR_RADIUS_KM,
    lower = 1 - 12 / LUNAR_RADIUS_KM;
  if (impact2 >= upper * upper) return NaN;
  function terrainRadius(z: number) {
    const x = px + eye[0] * z,
      y = py + eye[1] * z,
      north = pz + eye[2] * z;
    const u = 0.5 + Math.atan2(y, x) / (2 * Math.PI);
    const v = 0.5 - Math.atan2(north, Math.hypot(x, y)) / Math.PI;
    return 1 + (sample(map, u, v, 2) * (24 / 255) - 12) / LUNAR_RADIUS_KM;
  }
  if (impact2 < 0.82) {
    let z = Math.sqrt(1 - impact2);
    for (let i = 0; i < 3; i++) {
      const r = terrainRadius(z);
      z = Math.sqrt(r * r - impact2);
    }
    return z;
  }
  let front = Math.sqrt(upper * upper - impact2);
  const end = impact2 < lower * lower ? Math.sqrt(lower * lower - impact2) : -front;
  const steps = Math.max(1, Math.ceil(((front - end) * LUNAR_RADIUS_KM) / 4));
  const dz = (front - end) / steps;
  for (let i = 0; i < steps; i++) {
    const back = i + 1 === steps ? end : front - dz;
    const r = terrainRadius(back);
    if (impact2 + back * back <= r * r) {
      let lo = back,
        hi = front;
      for (let j = 0; j < 5; j++) {
        const mid = (lo + hi) / 2,
          midR = terrainRadius(mid);
        if (impact2 + mid * mid <= midR * midR) lo = mid;
        else hi = mid;
      }
      return (lo + hi) / 2;
    }
    front = back;
  }
  return NaN;
}

/** March over spherical LOLA topography towards the Sun. The terrain beyond a peak
 * can stop contributing as soon as even the maximum atlas altitude falls below it. */
export function sunlightAtTerrain(
  map: MapData,
  nx: number,
  ny: number,
  nz: number,
  sun: Vec3,
  mu: number,
  height: number,
  solarRadius: number,
) {
  if (mu < -0.18) return 0;
  if (mu > 0.99999) return 1;
  const horizontal = Math.sqrt(Math.max(1e-7, 1 - mu * mu));
  const tx = (sun[0] - nx * mu) / horizontal,
    ty = (sun[1] - ny * mu) / horizontal,
    tz = (sun[2] - nz * mu) / horizontal;
  let slope = -0.18;
  for (const ray of LUNAR_TERRAIN_RAYS) {
    const maxSlope = (12 - height - (LUNAR_RADIUS_KM + 12) * ray.drop) / ((LUNAR_RADIUS_KM + 12) * ray.sin);
    if (
      maxSlope <= slope ||
      mu - horizontal * maxSlope > 1.1 * solarRadius * Math.sqrt(1 + maxSlope * maxSlope)
    )
      break;
    const u = 0.5 + Math.atan2(ny * ray.cos + ty * ray.sin, nx * ray.cos + tx * ray.sin) / (2 * Math.PI);
    const v = 0.5 - Math.asin(Math.max(-1, Math.min(1, nz * ray.cos + tz * ray.sin))) / Math.PI;
    const other = sample(map, u, v, 2) * (24 / 255) - 12;
    const radius = LUNAR_RADIUS_KM + other;
    slope = Math.max(slope, (other - height - radius * ray.drop) / (radius * ray.sin));
    if (mu - horizontal * slope < -solarRadius * Math.sqrt(1 + slope * slope)) return 0;
  }
  return visibleSolarDisc((mu - horizontal * slope) / (Math.sqrt(1 + slope * slope) * solarRadius));
}

const linear = Float32Array.from({ length: 256 }, (_, i) =>
  i <= 10 ? i / 3294.6 : ((i / 255 + 0.055) / 1.055) ** 2.4,
);
// An exposure curve for the eyepiece only. Lighting and terrain operate in linear units.
const display = Uint8ClampedArray.from({ length: 8193 }, (_, i) => {
  const l = 1 - Math.exp(-i / 1024);
  return 255 * (l < 0.0031308 ? 12.92 * l : 1.055 * l ** (1 / 2.4) - 0.055);
});
export function lunarDiscView(lunar: LunarPhaseObservables, direction: LitDirectionProjection) {
  const q = lunar.orientationBodyToIcrfAtEmission;
  if (!q) return null;
  const observer = rotateVecByQuatConj(q, lunar.observerDirFromMoon);
  const sun = rotateVecByQuatConj(q, lunar.sunDirFromMoon);
  const toEarth =
    lunar.earthOffsetFromMoonM ?? scale3(lunar.observerDirFromMoon, lunar.topocentric.distanceM);
  const solarDistance = lunar.sunDistanceFromMoonM ?? AU_METERS;
  const irradiation = computeMoonIrradiances(
    scale3(lunar.sunDirFromMoon, solarDistance),
    toEarth,
    [0, 0, 0],
    EARTH_MEAN_RADIUS_M,
  );
  let right: Vec3, up: Vec3;
  if (direction.isDirectionDefined) {
    const along = normalize3(sub3(sun, scale3(observer, dot3(sun, observer))));
    const across = cross3(observer, along);
    right = add3(scale3(along, direction.screenRight), scale3(across, -direction.screenUp));
    up = add3(scale3(along, direction.screenUp), scale3(across, direction.screenRight));
  } else {
    const north = rotateVecByQuatConj(q, lunar.celestialNorthPoleGcrs ?? [0, 0, 1]);
    right = normalize3(cross3(north, observer));
    up = cross3(observer, right);
  }
  return {
    observer,
    sun,
    right,
    up,
    earth: rotateVecByQuatConj(q, irradiation.earthDir),
    irradiation,
    solarRadius: SUN_NOMINAL_RADIUS_M / solarDistance,
  };
}
export function paintLunarDisc(
  frame: ImageData,
  view: NonNullable<ReturnType<typeof lunarDiscView>>,
  maps: Maps,
  close: boolean,
  longExposure: boolean,
) {
  const { observer, sun, right, up, earth, irradiation, solarRadius } = view;
  const solarPhase = dot3(sun, observer),
    earthPhase = dot3(earth, observer);
  const cx = close ? dot3(PTOLEMAEUS, right) : 0,
    cy = close ? dot3(PTOLEMAEUS, up) : 0;
  const zoom = close ? 5 : 1,
    exposure = longExposure ? 160 : 1;
  const size = frame.width,
    bytes = frame.data;
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const offset = 4 * (y * size + x);
      const field = close ? 1 / zoom : 1.008;
      const sx = cx + (((x + 0.5) * 2) / size - 1) * field,
        sy = cy + (1 - ((y + 0.5) * 2) / size) * field;
      const impact2 = sx * sx + sy * sy;
      const px = sx * right[0] + sy * up[0],
        py = sx * right[1] + sy * up[1],
        pz = sx * right[2] + sy * up[2];
      const depth = lunarSurfaceDepth(maps.terrain, px, py, pz, observer, impact2);
      if (!Number.isFinite(depth)) {
        bytes[offset + 3] = 0;
        continue;
      }
      const inverseRadius = 1 / Math.sqrt(impact2 + depth * depth);
      const nx = (px + depth * observer[0]) * inverseRadius,
        ny = (py + depth * observer[1]) * inverseRadius,
        nz = (pz + depth * observer[2]) * inverseRadius;
      const z = Math.max(0, depth * inverseRadius);
      const u = 0.5 + Math.atan2(ny, nx) / (2 * Math.PI),
        v = 0.5 - Math.asin(Math.max(-1, Math.min(1, nz))) / Math.PI;
      const east = sample(maps.terrain, u, v, 0) / 127.5 - 1,
        south = sample(maps.terrain, u, v, 1) / 127.5 - 1;
      const normal = Math.sqrt(Math.max(0, 1 - east * east - south * south));
      const equator = Math.max(1e-9, Math.hypot(nx, ny));
      const mx = east * (-ny / equator) + (south * nz * nx) / equator + normal * nx;
      const my = east * (nx / equator) + (south * nz * ny) / equator + normal * ny;
      const mz = -south * equator + normal * nz;
      const eye = Math.max(z, mx * observer[0] + my * observer[1] + mz * observer[2]);
      const incidence = mx * sun[0] + my * sun[1] + mz * sun[2];
      let direct = 0;
      if (incidence > 0) {
        const mu = nx * sun[0] + ny * sun[1] + nz * sun[2];
        const height = sample(maps.terrain, u, v, 2) * (24 / 255) - 12;
        direct =
          sunlightAtTerrain(maps.terrain, nx, ny, nz, sun, mu, height, solarRadius) *
          evaluateLunarRegolithBrdf(incidence, eye, solarPhase) *
          irradiation.solar;
      }
      const reflected =
        nx * earth[0] + ny * earth[1] + nz * earth[2] > 0
          ? evaluateLunarRegolithBrdf(mx * earth[0] + my * earth[1] + mz * earth[2], eye, earthPhase) *
            irradiation.reflected
          : 0;
      for (let c = 0; c < 3; c++) {
        const albedo = linear[Math.round(sample(maps.color, u, v, c))];
        const radiance = (direct + reflected) * albedo * (c === 0 ? 5.4 : c === 1 ? 5.32 : 5.16) * exposure;
        bytes[offset + c] = display[Math.min(8192, Math.round(radiance * 1024))];
      }
      bytes[offset + 3] = 255;
    }
}

export interface LunarDraw {
  view: NonNullable<ReturnType<typeof lunarDiscView>>;
  close: boolean;
  longExposure: boolean;
  resolution: number;
  moving: boolean;
}
export type LunarMaps = Maps;
export type LunarWorkerRequest = { maps: Partial<LunarMaps> } | { draw: LunarDraw };
