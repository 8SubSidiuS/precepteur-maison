// MOLA MEGT90N000CB reduced to 0.5° cells. Lengths are kilometres; height
// above the areoid is unexaggerated. Longitude is positive east throughout.
import type { Vec3 } from '../types';
import { add3, cross3, dot3, normalize3, scale3, sub3 } from '../physics/ephemeris';
import { terrainKm, type TerrainPatch } from './surveyTerrain';

const rad = Math.PI / 180;
const equator = 3396.2,
  pole = 3376.2;
export const surveySites = {
  olympus: { label: 'Olympus Mons', lat: 18.2, lon: -138.4, heading: 80, pitch: -9, altitude: 12 },
  valles: { label: 'Valles Marineris', lat: -8.7, lon: -73.6, heading: 28, pitch: -8, altitude: 6 },
  hellas: { label: 'Bassin Hellas', lat: -36.4, lon: 64.2, heading: 132, pitch: -14, altitude: 16 },
} as const;
export type SurveyPose = { lat: number; lon: number; heading: number; pitch: number; altitude: number };
function basis(lat: number, lon: number) {
  const l = lon * rad,
    b = lat * rad;
  const up: Vec3 = [Math.cos(l) * Math.cos(b), Math.sin(l) * Math.cos(b), Math.sin(b)];
  const east: Vec3 = [-Math.sin(l), Math.cos(l), 0];
  return { up, east, north: cross3(up, east) };
}
function radius(up: Vec3) {
  return 1 / Math.sqrt((1 - up[2] * up[2]) / (equator * equator) + (up[2] * up[2]) / (pole * pole));
}
export function advanceSurvey(pose: SurveyPose, km: number): SurveyPose {
  // Follow a great circle, carrying its tangent across the longitude seam and poles.
  const { up, north, east } = basis(pose.lat, pose.lon);
  const direction = add3(scale3(north, Math.cos(pose.heading * rad)), scale3(east, Math.sin(pose.heading * rad)));
  let angle = km / radius(up);
  // A symmetric midpoint radius keeps a forward/backward move reversible over the spheroid.
  for (let i = 0; i < 3; i++) {
    const midpoint = add3(scale3(up, Math.cos(angle / 2)), scale3(direction, Math.sin(angle / 2)));
    angle = km / radius(midpoint);
  }
  const next = add3(scale3(up, Math.cos(angle)), scale3(direction, Math.sin(angle)));
  const tangent = sub3(scale3(direction, Math.cos(angle)), scale3(up, Math.sin(angle)));
  const lon = Math.atan2(next[1], next[0]) / rad,
    lat = Math.asin(Math.min(1, Math.max(-1, next[2]))) / rad;
  const end = basis(lat, lon);
  return {
    ...pose,
    lat,
    lon,
    heading: (Math.atan2(dot3(tangent, end.east), dot3(tangent, end.north)) / rad + 360) % 360,
  };
}
export function surveyCamera(pose: SurveyPose, realSun: Vec3 | null, detail?: TerrainPatch | null) {
  const { up, east, north } = basis(pose.lat, pose.lon);
  const heading = pose.heading * rad,
    pitch = pose.pitch * rad;
  const flat = add3(scale3(north, Math.cos(heading)), scale3(east, Math.sin(heading)));
  const forward = add3(scale3(flat, Math.cos(pitch)), scale3(up, Math.sin(pitch)));
  const right = normalize3(cross3(flat, up));
  const altitudeDatum = terrainKm(pose.lon, pose.lat, detail) + pose.altitude;
  const eye = scale3(up, radius(up) + altitudeDatum);
  const sun = realSun ?? normalize3(add3(scale3(east, -0.86), add3(scale3(north, 0.45), scale3(up, 0.26))));
  return { altitudeDatum, eye, right, forward, vertical: cross3(right, forward), up, sun };
}
export type SurveyCamera = ReturnType<typeof surveyCamera>;

export function surveyTiles(pose: SurveyPose) {
  const observer = basis(pose.lat, pose.lon).up;
  // Extra 26 km admits a summit on the far side of the geometric horizon.
  const horizon =
    Math.acos(equator / (equator + Math.max(1, pose.altitude + terrainKm(pose.lon, pose.lat)))) +
    Math.acos(equator / (equator + 26));
  const tiles: number[] = [];
  for (let tile = 0; tile < 72; tile++) {
    const middle = basis(-75 + 30 * Math.floor(tile / 12), -165 + 30 * (tile % 12)).up;
    if (dot3(observer, middle) >= Math.cos(horizon + 22 * rad)) tiles.push(tile);
  }
  return tiles;
}
export function surveyMesh(tile: number, step: number) {
  const lon0 = -180 + (tile % 12) * 30,
    lat0 = -90 + Math.floor(tile / 12) * 30;
  return surveyGrid(lon0, lat0, 30, step);
}
export function surveyGrid(lon0: number, lat0: number, span: number, step: number, detail?: TerrainPatch) {
  const side = Math.round(span / step) + 1;
  const vertices = new Float32Array(side * side * 7);
  const indices = new Uint16Array((side - 1) * (side - 1) * 6);
  function point(lon: number, lat: number) {
    const up = basis(lat, lon).up;
    return scale3(up, radius(up) + terrainKm(lon, lat, detail));
  }
  let count = 0;
  for (let y = 0; y < side; y++)
    for (let x = 0; x < side; x++) {
      const lon = lon0 + x * step,
        lat = lat0 + y * step;
      const p = point(lon, lat),
        i = y * side + x;
      const along = sub3(point(lon + step / 2, lat), point(lon - step / 2, lat));
      const across = sub3(point(lon, Math.min(90, lat + step / 2)), point(lon, Math.max(-90, lat - step / 2)));
      const normal = Math.abs(lat) > 89.99 ? normalize3(p) : normalize3(cross3(along, across));
      vertices.set([...p, ...normal, terrainKm(lon, lat, detail)], i * 7);
      if (x + 1 < side && y + 1 < side) {
        indices.set([i, i + 1, i + side, i + 1, i + side + 1, i + side], count);
        count += 6;
      }
    }
  return { vertices, indices };
}
