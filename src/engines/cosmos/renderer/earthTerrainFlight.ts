import { WGS84_A_METERS, WGS84_ECCENTRICITY_SQ } from '../physics/constants';
import { add3, cross3, dot3, norm3, scale3 } from '../physics/ephemeris';
import { subsolarPoint } from '../physics/daylight';
import { meridianAxes } from './earthFlightLens';
import type { Vec3 } from '../types';
import type { EarthWindow } from './earthDisc';

export const terrainStops = {
  alpes: { name: 'Alpes occidentales', latitude: 45.92, longitude: 7.03 },
  andes: { name: 'Andes et lac Titicaca', latitude: -15.93, longitude: -69.35 },
  japon: { name: 'Baie de Tokyo et mont Fuji', latitude: 35.36, longitude: 139.11 },
  norvege: { name: 'Fjords de Norvège', latitude: 61.15, longitude: 6.7 },
  sinai: { name: 'Sinaï et mer Rouge', latitude: 28.35, longitude: 33.94 },
  nouvellezelande: { name: 'Alpes du Sud de Nouvelle-Zélande', latitude: -43.58, longitude: 170.16 },
} as const;
export type TerrainStop = keyof typeof terrainStops;
export interface TerrainVisit {
  latitude: number;
  longitude: number;
  altitude: number;
  bearing: number;
  tilt: number;
  minutes: number;
  date: string;
  clouds: boolean;
}
const rad = Math.PI / 180,
  R = WGS84_A_METERS / 1000;
const clamp = (n: number, a: number, b: number) => Math.max(a, Math.min(b, n));
export const wrapLongitude = (n: number) => ((((n + 180) % 360) + 360) % 360) - 180;
export function solarMinute(date: string, longitude: number, hour: number) {
  let minute = 720;
  for (let i = 0; i < 3; i++) {
    const sun = subsolarPoint(Date.parse(date + 'T00:00:00Z') + minute * 60000);
    const local = 12 + wrapLongitude(longitude - sun.longitude) / 15;
    minute = (((minute + (((hour - local + 36) % 24) - 12) * 60) % 1440) + 1440) % 1440;
  }
  return Math.round(minute) % 1440;
}
export function readTerrainVisit(q: URLSearchParams): TerrainVisit {
  function number(key: string, a: number, b: number, defaultValue: number) {
    const raw = q.get(key),
      n = Number(raw);
    return raw?.trim() && Number.isFinite(n) && n >= a && n <= b ? n : defaultValue;
  }
  const selected = q.get('site-terre') ?? 'alpes';
  const site = Object.hasOwn(terrainStops, selected)
    ? terrainStops[selected as TerrainStop]
    : terrainStops.alpes;
  const input = (q.get('jour-terre') ?? q.get('date') ?? '').slice(0, 10);
  const stamp = Date.parse(input + 'T00:00:00Z');
  const date =
    /^20\d\d-\d\d-\d\d$/.test(input) &&
    Number.isFinite(stamp) &&
    new Date(stamp).toISOString().startsWith(input)
      ? input
      : '2026-07-14';
  const longitude = number('lon-terre', -180, 180, site.longitude);
  return {
    latitude: number('lat-terre', -89.8, 89.8, site.latitude),
    longitude,
    date,
    altitude: Math.round(number('alt-terre', 120, 1800, 340)),
    bearing: Math.round(number('cap-terre', 0, 359, 24)),
    tilt: Math.round(number('inclinaison-terre', 0, 81, 54)),
    minutes: Math.round(number('minute-terre', 0, 1439, solarMinute(date, longitude, 8))),
    clouds: q.get('nuages-terre') === '1',
  };
}
export const terrainKeys = [
  'site-terre',
  'lat-terre',
  'lon-terre',
  'alt-terre',
  'cap-terre',
  'inclinaison-terre',
  'minute-terre',
  'jour-terre',
  'nuages-terre',
] as const;
export function saveTerrainVisit(v: TerrainVisit) {
  const q = new URL(location.href),
    match = Object.entries(terrainStops).find(
      ([, s]) => s.latitude === v.latitude && s.longitude === v.longitude,
    );
  q.searchParams.delete('site-terre');
  if (match) q.searchParams.set('site-terre', match[0]);
  for (const [key, value] of [
    ['lat-terre', v.latitude],
    ['lon-terre', v.longitude],
    ['alt-terre', v.altitude],
    ['cap-terre', v.bearing],
    ['inclinaison-terre', v.tilt],
    ['minute-terre', v.minutes],
    ['jour-terre', v.date],
    ['nuages-terre', +v.clouds],
  ] as const)
    q.searchParams.set(key, String(value));
  history.replaceState(null, '', q);
}
export function earthTerrainCamera(v: TerrainVisit, aspect: number, groundMetres: number) {
  const axes = meridianAxes(v.longitude, v.latitude);
  const prime = R / Math.sqrt(1 - WGS84_ECCENTRICITY_SQ * axes.radial[2] ** 2);
  const ground = add3(
    [prime * axes.radial[0], prime * axes.radial[1], prime * (1 - WGS84_ECCENTRICITY_SQ) * axes.radial[2]],
    scale3(axes.radial, groundMetres / 1000),
  );
  const az = v.bearing * rad,
    tilt = v.tilt * rad;
  const heading = add3(scale3(axes.north, Math.cos(az)), scale3(axes.east, Math.sin(az)));
  const right = add3(scale3(axes.east, Math.cos(az)), scale3(axes.north, -Math.sin(az)));
  const back = add3(scale3(axes.radial, Math.cos(tilt)), scale3(heading, -Math.sin(tilt)));
  // Intersect the camera line with the ellipsoid at the requested altitude.
  const a = R + v.altitude,
    b = R * Math.sqrt(1 - WGS84_ECCENTRICITY_SQ) + v.altitude;
  const scaled = (p: Vec3): Vec3 => [p[0] / a, p[1] / a, p[2] / b];
  const g = scaled(ground),
    dir = scaled(back),
    half = dot3(g, dir),
    aa = dot3(dir, dir);
  const distance = (-half + Math.sqrt(half * half - aa * (dot3(g, g) - 1))) / aa;
  const eye = add3(ground, scale3(back, distance));
  const longitude = Math.atan2(eye[1], eye[0]) / rad,
    latitude = Math.atan2(eye[2], Math.hypot(eye[0], eye[1])) / rad;
  const local = meridianAxes(longitude, latitude);
  const frame = (p: Vec3): Vec3 => [dot3(p, local.east), dot3(p, local.north), dot3(p, local.radial)];
  const focal = 0.91 * Math.max(1, 1 / aspect);
  const framing: EarthWindow = {
    span: distance / (R * focal),
    centerY: 0,
    aspect,
    exposure: 1.55,
    clearSky: !v.clouds,
    flight: {
      right: frame(right),
      up: frame(cross3(back, right)),
      back: frame(back),
      focal,
      cx: 0.5,
      cy: 0.5,
    },
  };
  return {
    view: { latitude, longitude, distanceRadii: norm3(eye) / R },
    framing,
    distance,
    eye,
    ground,
    back,
  };
}
export function panTerrain(v: TerrainVisit, dx: number, dy: number, spanKm: number) {
  const az = v.bearing * rad,
    north = dx * Math.sin(az) + dy * Math.cos(az),
    east = -dx * Math.cos(az) + dy * Math.sin(az);
  return {
    ...v,
    latitude: Math.round(clamp(v.latitude + (north * spanKm) / 111.2, -89.8, 89.8) * 100) / 100,
    longitude:
      Math.round(
        wrapLongitude(v.longitude + (east * spanKm) / (111.2 * Math.max(0.025, Math.cos(v.latitude * rad)))) *
          100,
      ) / 100,
  };
}
