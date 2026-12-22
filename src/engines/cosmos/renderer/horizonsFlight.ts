import type { PlutoBody } from '../physics/plutoSystem';
import { plutoAlbedos, plutoRadii } from '../physics/plutoSystem';
import { add3, cross3, dot3, norm3, normalize3, scale3, sub3 } from '../physics/ephemeris';
import type { Vec3 } from '../types';
import { flightBlocker } from './flightShadow';
import { planetAxes, type FlightWorld } from './planetFlight';
import { computeDiscOverlapObscuration } from '../physics/eclipses';
import { reflectedLight } from './marsShine';
import type { SolarSlopes } from './solarTerrain';
import { horizonsCoverage, horizonsSites } from './newHorizons';
import { surfaceCamera, surfaceNormal, localLight, type SurfacePose } from './surfaceRadar';
import type { DiscRequest } from './flightDisc';

export interface HorizonsVisit extends SurfacePose {
  light: 'rasant' | 'soleil' | 'compagnon';
}
// Expose the sub-companion point to roughly half the reference daytime signal.
export function nightExposure(reflectedFlux: number) {
  return 2 ** Math.min(17, Math.max(0, Math.round(Math.log2(0.5 / Math.max(1e-12, reflectedFlux)))));
}
export const readHorizonsLight = (value: string | null): HorizonsVisit['light'] =>
  value === 'soleil' || value === 'compagnon' ? value : 'rasant';

// Sunlight reflected once by the companion, in units of local direct sunlight.
// Approximate the eclipsed fraction by the companion's area inside the umbra.
export function companionLight(id: PlutoBody, offset: Vec3, sun: Vec3, sunRadius: number) {
  const peer = id === 'pluto' ? 'charon' : 'pluto';
  const range = norm3(offset),
    radius = plutoRadii[peer],
    along = -dot3(offset, sun);
  const shadow =
    along > 0
      ? computeDiscOverlapObscuration(
          radius,
          Math.max(0, plutoRadii[id] - along * sunRadius),
          norm3(cross3(offset, sun)),
        )
      : 0;
  const light = reflectedLight(offset, radius, sun, plutoAlbedos[peer]);
  return {
    ...light,
    flux: light.flux * (1 - shadow),
    angularRadius: Math.asin(radius / range),
    rangeRadii: range / plutoRadii[id],
    colour: [1, 1, 1] as Vec3,
  };
}

// Prefer a surveyed HD landmark with the companion above its night horizon.
// Else choose the best illuminated point in the photographic coverage.
export function nightTerrain(terrain: SolarSlopes, id: PlutoBody, sun: Vec3, companion: Vec3) {
  // From 24 km above Pluto the geometric horizon dips by 11.4 degrees.
  // A further five degrees leaves the camera and the surveyed terrain in shadow.
  const nightCosine = id === 'pluto' ? -0.29 : -0.09;
  let best: { lat: number; lon: number } | undefined,
    bestScore = 0;
  const consider = (lat: number, lon: number) => {
    const n = surfaceNormal(lat, lon),
      incidence = dot3(companion, n);
    if (dot3(sun, n) >= nightCosine || incidence < 0.08) return;
    const coverage = horizonsCoverage(terrain, lat, lon);
    const score = coverage.visible ? incidence + (coverage.stereo ? 1 : 0) : 0;
    if (score > bestScore) {
      best = { lat, lon };
      bestScore = score;
    }
  };
  for (const s of Object.values(horizonsSites[id])) consider(s.lat, s.lon);
  if (bestScore > 1) return best;
  for (let lat = -85; lat <= 85; lat += 2.5) for (let lon = -180; lon < 180; lon += 2.5) consider(lat, lon);
  return best;
}
export const horizonsKeys = ['site-nh', 'lat-nh', 'lon-nh', 'alt-nh', 'cap-nh', 'angle-nh', 'lumiere-nh'];
export function readHorizonsVisit(q: URLSearchParams, id: PlutoBody): HorizonsVisit {
  const sites = Object.entries(horizonsSites[id]);
  const site = (sites.find(([k]) => k === q.get('site-nh')) ?? sites[0])[1];
  const value = (key: string, lo: number, hi: number, fallback: number) => {
    const raw = q.get(key),
      n = Number(raw);
    return raw?.trim() && Number.isFinite(n) && n >= lo && n <= hi ? n : fallback;
  };
  return {
    lat: value('lat-nh', -89.99, 89.99, site.lat),
    lon: value('lon-nh', -180, 180, site.lon),
    height: value('alt-nh', 6, 2000, id === 'pluto' ? 62 : 42),
    bearing: value('cap-nh', 0, 359, id === 'pluto' ? 315 : 45),
    tilt: value('angle-nh', 0, 82, 58),
    light: readHorizonsLight(q.get('lumiere-nh')),
  };
}
export function visitAddress(q: URLSearchParams, id: PlutoBody, v: HorizonsVisit) {
  const site = Object.entries(horizonsSites[id]).find(([, s]) => s.lat === v.lat && s.lon === v.lon);
  if (site) q.set('site-nh', site[0]);
  else q.delete('site-nh');
  const values = [v.lat, v.lon, v.height, v.bearing, v.tilt, v.light];
  values.forEach((n, i) => q.set(horizonsKeys[i + 1], String(n)));
}
export function horizonsFrame(
  id: PlutoBody,
  v: HorizonsVisit,
  world: FlightWorld,
  day: number,
  size: number,
  aspect: number,
  groundM: number,
) {
  const body = world[id],
    companion = world[id === 'pluto' ? 'charon' : 'pluto'];
  const axes = planetAxes(id, day);
  const local = (p: Vec3): Vec3 => [dot3(p, axes.zero), dot3(p, axes.east), dot3(p, axes.north)];
  const sun = local(normalize3(scale3(body.position, -1))),
    normal = surfaceNormal(v.lat, v.lon);
  const offset = sub3(companion.position, body.position);
  const solarRadius = Math.asin(world.sun.radius / norm3(body.position));
  const shine = companionLight(id, scale3(local(offset), plutoRadii[id] / body.radius), sun, solarRadius);
  const natural = v.light !== 'rasant';
  const occulter = flightBlocker(local(scale3(offset, 1 / body.radius)), companion.radius / body.radius, sun);
  const camera = surfaceCamera(v, size, aspect, groundM, plutoRadii[id], true);
  const request: DiscRequest = {
    ...camera,
    surfaceLamp: v.light === 'rasant',
    id,
    shine: natural ? shine : undefined,
    incidentGain: v.light === 'compagnon' ? nightExposure(shine.flux) : 1,
    sunlight: natural ? sun : localLight(v.lat, v.lon, 305, 26),
    sunAngularRadius: solarRadius,
    blockers: natural && occulter ? [occulter] : undefined,
  };
  const surfaceToPeer = normalize3(
    sub3(scale3(shine.direction, shine.rangeRadii), scale3(normal, 1 + groundM / (1000 * plutoRadii[id]))),
  );
  const distance = norm3(add3(camera.lens.eye, scale3(normal, -1 - groundM / (1000 * plutoRadii[id]))));
  return {
    request,
    sun,
    shine,
    companionElevation: (Math.asin(Math.max(-1, Math.min(1, dot3(normal, surfaceToPeer)))) * 180) / Math.PI,
    spanKm: 2 * camera.lens.halfWidth * plutoRadii[id] * distance,
    elevation: (Math.asin(Math.min(1, Math.max(-1, dot3(sun, normal)))) * 180) / Math.PI,
  };
}
