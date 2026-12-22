import { add3, scale3, dot3, cross3 } from '../physics/ephemeris';
import type { Vec3 } from '../types';
import type { DiscRequest } from './flightDisc';
import { radiusAlong, regionAt, patchValue, patchWeight } from './radialShape';
import type { SolarSlopes } from './solarTerrain';
export type RadarBody = 'titan' | 'venus';
export type RadarLayer = 'echo' | 'compose' | 'altitude' | 'mesures' | 'emission';
export const radarRadius = { titan: 2575, venus: 6051.8 };
export const rad = Math.PI / 180;
export const titanSites = {
  ligeia: { label: 'Ligeia Mare', lat: 79.7, lon: 112.1 },
  mayda: { label: 'Mayda Insula', lat: 79.1, lon: 47.8 },
  kraken: { label: 'Kraken Mare', lat: 68, lon: 50 },
  punga: { label: 'Punga Mare', lat: 85.1, lon: 20.3 },
  sotra: { label: 'Sotra Patera', lat: -14.54, lon: -40 },
  mithrim: { label: 'Mithrim Montes', lat: -2.16, lon: -127.42 },
} as const;
export const venusSites = {
  maxwell: { label: 'Maxwell Montes', lat: 65.2, lon: 3.3 },
  cleopatra: { label: 'Cratère Cleopatra', lat: 65.8, lon: 7.1 },
  maat: { label: 'Maat Mons', lat: 0.5, lon: -165.4 },
  gula: { label: 'Gula Mons', lat: 21.9, lon: -0.9 },
} as const;
export const radarSites = { titan: titanSites, venus: venusSites };
export function visitSite(body: RadarBody, key: string) {
  const sites: Record<string, { label: string; lat: number; lon: number }> = radarSites[body];
  return Object.hasOwn(sites, key) ? sites[key] : undefined;
}
export function radarSiteHeight(body: RadarBody, site: string) {
  if (body === 'venus') return site === 'cleopatra' ? 82 : site === 'maxwell' ? 72 : 112;
  return site === 'sotra' ? 48 : 210;
}
export const radarKeys = [
  'site-radar',
  'lat-radar',
  'lon-radar',
  'alt-radar',
  'cap-radar',
  'angle-radar',
  'couche-radar',
  'lampe-radar',
];
export function surfaceNormal(lat: number, lon: number): Vec3 {
  const c = Math.cos(lat * rad);
  return [c * Math.cos(lon * rad), c * Math.sin(lon * rad), Math.sin(lat * rad)];
}
export function surveyAltitude(field: SolarSlopes, lat: number, lon: number) {
  const n = surfaceNormal(lat, lon);
  return (radiusAlong(field.shape!, ...n, 1) - 1) * radarRadius[field.id as RadarBody] * 1000;
}
export interface SurfacePose {
  lat: number;
  lon: number;
  height: number;
  bearing: number;
  tilt: number;
}
export interface RadarVisit extends SurfacePose {
  lamp: number;
  layer: RadarLayer;
}
export function readRadar(q: URLSearchParams, body: RadarBody = 'titan'): RadarVisit {
  const defaultId = body === 'venus' ? 'maxwell' : 'ligeia';
  const id = q.get('site-radar') ?? defaultId,
    site = visitSite(body, id) ?? visitSite(body, defaultId)!;
  const read = (key: string, lo: number, hi: number, fallback: number) => {
    const s = q.get(key),
      v = Number(s);
    return s?.trim() && Number.isFinite(v) && v >= lo && v <= hi ? v : fallback;
  };
  const layer = q.get('couche-radar');
  return {
    lat: read('lat-radar', -89.99, 89.99, site.lat),
    lon: read('lon-radar', -180, 180, site.lon),
    height: Math.round(read('alt-radar', 6, body === 'venus' ? 12000 : 2800, radarSiteHeight(body, id))),
    bearing: Math.round(read('cap-radar', 0, 359, body === 'venus' ? 275 : 33)),
    tilt: Math.round(read('angle-radar', 0, 82, body === 'venus' ? 58 : 48)),
    lamp: Math.round(read('lampe-radar', 0, 359, 315)),
    layer:
      layer === 'altitude' ||
      layer === 'mesures' ||
      layer === 'compose' ||
      layer === 'echo' ||
      (body === 'venus' && layer === 'emission')
        ? layer
        : body === 'venus'
          ? 'compose'
          : 'echo',
  };
}
export function surfaceCamera(
  v: SurfacePose,
  size: number,
  aspect: number,
  groundM: number,
  radius: number,
  relativeHeight: boolean,
) {
  const n = surfaceNormal(v.lat, v.lon),
    east: Vec3 = [-Math.sin(v.lon * rad), Math.cos(v.lon * rad), 0],
    north = cross3(n, east);
  const heading = add3(scale3(north, Math.cos(v.bearing * rad)), scale3(east, Math.sin(v.bearing * rad)));
  const right = add3(scale3(east, Math.cos(v.bearing * rad)), scale3(north, -Math.sin(v.bearing * rad)));
  const front = add3(scale3(n, Math.cos(v.tilt * rad)), scale3(heading, -Math.sin(v.tilt * rad)));
  const aim = scale3(n, 1 + groundM / (radius * 1000)),
    height = 1 + (v.height + (relativeHeight ? groundM / 1000 : 0)) / radius,
    b = dot3(aim, front);
  const distance = -b + Math.sqrt(b * b + height * height - dot3(aim, aim));
  const eye = add3(aim, scale3(front, distance));
  const halfHeight = 0.38 * Math.max(1, 1 / aspect);
  return {
    size,
    front,
    right,
    up: cross3(front, right),
    flattening: 1,
    lens: { eye, halfHeight, halfWidth: halfHeight * aspect },
  };
}
export function localLight(lat: number, lon: number, azimuth: number, elevation: number) {
  const n = surfaceNormal(lat, lon);
  const east: Vec3 = [-Math.sin(lon * rad), Math.cos(lon * rad), 0];
  const north = cross3(n, east);
  const horizontal = add3(scale3(east, Math.sin(azimuth * rad)), scale3(north, Math.cos(azimuth * rad)));
  return add3(scale3(n, Math.sin(elevation * rad)), scale3(horizontal, Math.cos(elevation * rad)));
}
export function radarFrame(
  v: RadarVisit,
  size: number,
  aspect: number,
  groundM: number,
  body: RadarBody = 'titan',
): DiscRequest {
  return {
    ...surfaceCamera(v, size, aspect, groundM, radarRadius[body], body === 'venus'),
    id: body,
    radarLayer: v.layer,
    sunlight: localLight(v.lat, v.lon, v.lamp, 18),
  };
}
// Move along a great circle. This remains continuous across the pole and the date line.
export function moveRadar(
  v: RadarVisit,
  dx: number,
  dy: number,
  spanKm: number,
  body: RadarBody = 'titan',
): RadarVisit {
  return moveOnSurface(v, dx, dy, spanKm, radarRadius[body]);
}
export function moveOnSurface<T extends SurfacePose>(
  v: T,
  dx: number,
  dy: number,
  spanKm: number,
  radiusKm: number,
): T {
  const angle = (Math.hypot(dx, dy) * spanKm) / radiusKm;
  if (!angle) return v;
  const direction = Math.atan2(-dx, dy) + v.bearing * rad,
    lat = v.lat * rad;
  const next = Math.asin(
    Math.max(
      -1,
      Math.min(1, Math.sin(lat) * Math.cos(angle) + Math.cos(lat) * Math.sin(angle) * Math.cos(direction)),
    ),
  );
  const dl = Math.atan2(
    Math.sin(direction) * Math.sin(angle) * Math.cos(lat),
    Math.cos(angle) - Math.sin(lat) * Math.sin(next),
  );
  // Transport the heading with the geodesic so the camera also turns smoothly
  // when a drag crosses a pole and the geographic north axis reverses.
  const finalDirection = Math.atan2(
    Math.sin(direction) * Math.cos(lat),
    Math.cos(lat) * Math.cos(direction) * Math.cos(angle) - Math.sin(lat) * Math.sin(angle),
  );
  return {
    ...v,
    bearing: ((Math.round(v.bearing + (finalDirection - direction) / rad) % 360) + 360) % 360,
    lat: Math.max(-89.99, Math.min(89.99, Math.round((next / rad) * 1000) / 1000)),
    lon: Math.round((((((v.lon + dl / rad + 180) % 360) + 360) % 360) - 180) * 1000) / 1000,
  };
}
// Geodesic along the measured surface, sampled at evenly spaced ground distances.
export function reliefSection(
  terrain: SolarSlopes,
  start: { lat: number; lon: number },
  end: { lat: number; lon: number },
  segments: number,
) {
  const from = surfaceNormal(start.lat, start.lon);
  const to = surfaceNormal(end.lat, end.lon);
  const angle = Math.acos(Math.min(1, dot3(from, to)));
  const lengthKm = angle * radarRadius[terrain.venus ? 'venus' : 'titan'];
  const points = Array.from({ length: segments + 1 }, (_, i) => {
    const t = i / segments,
      a = Math.sin((1 - t) * angle),
      b = Math.sin(t * angle);
    const n = scale3(add3(scale3(from, a), scale3(to, b)), 1 / Math.sin(angle));
    const lat = Math.atan2(n[2], Math.hypot(n[0], n[1])) / rad,
      lon = Math.atan2(n[1], n[0]) / rad;
    return { lat, lon, metres: surveyAltitude(terrain, lat, lon), km: t * lengthKm };
  });
  return { points, lengthKm };
}
// The profile samples already lie on a great circle. Interpolate within a
// sampling interval and turn the camera along its local geographic bearing.
export function profilePose(points: { lat: number; lon: number }[], index: number) {
  const segment = Math.min(points.length - 2, Math.floor(index));
  const a = points[segment],
    b = points[segment + 1],
    t = index - segment;
  const delta = ((b.lon - a.lon + 540) % 360) - 180;
  const bearing = Math.atan2(
    Math.sin(delta * rad) * Math.cos(b.lat * rad),
    Math.cos(a.lat * rad) * Math.sin(b.lat * rad) -
      Math.sin(a.lat * rad) * Math.cos(b.lat * rad) * Math.cos(delta * rad),
  );
  return {
    lat: t === 1 ? b.lat : a.lat + (b.lat - a.lat) * t,
    lon: t === 1 ? b.lon : t === 0 ? a.lon : ((a.lon + delta * t + 540) % 360) - 180,
    bearing: (Math.round(bearing / rad) + 360) % 360,
  };
}
export function measurement(field: SolarSlopes, u: number, v: number) {
  const w = field.width,
    h = field.height;
  const x = u * w - 0.5,
    y = Math.max(0, Math.min(h - 1, v * h - 0.5));
  const ix = Math.floor(x),
    iy = Math.floor(y),
    left = ((ix % w) + w) % w,
    right = (left + 1) % w;
  const mask = (field.titan ?? field.venus)!.coverage,
    bottom = Math.min(iy + 1, h - 1);
  const topRow = mask[iy * w + left] + (x - ix) * (mask[iy * w + right] - mask[iy * w + left]);
  const bottomRow = mask[bottom * w + left] + (x - ix) * (mask[bottom * w + right] - mask[bottom * w + left]);
  const base = (topRow + (y - iy) * (bottomRow - topRow)) / 255;
  const patch = regionAt(field.shape!, u, v);
  if (!patch) return base;
  return base + patchWeight(patch, u, v) * (patchValue(patch, u, v, 5) / 255 - base);
}
