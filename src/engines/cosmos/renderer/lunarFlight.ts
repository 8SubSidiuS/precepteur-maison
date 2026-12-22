import { getPlanetariumState, planetariumDays, planetariumEpochAtUtcDay } from '../labs/planetarium';
import { AU_METERS } from '../physics/constants';
import {
  add3,
  computeLunarBodyAxesIcrf,
  cross3,
  dot3,
  normalize3,
  scale3,
  sub3,
} from '../physics/ephemeris';
import { equatorialToEcliptic } from '../physics/frames';
import type { Vec3 } from '../types';
import { iceToWorld } from './enceladus';
import orbit from './moon-horizons.json';
import { orbitReader } from './moonOrbit';
import type { FlightWorld, ObserverPose } from './planetFlight';
import { radiusAlong } from './radialShape';
import { getSolarSlopes } from './solarTerrain';

import { isNacSite, nacSites, nacNormal, lunarRadius, type NacSite } from './lunarNac';
export { lunarRadius };
const offset = orbitReader(orbit);
const radians = Math.PI / 180;
const summitEast = 2.06813 * radians,
  summitNorth = -85.98768 * radians;
export const malapertSummit: Vec3 = [
  Math.cos(summitNorth) * Math.cos(summitEast),
  Math.cos(summitNorth) * Math.sin(summitEast),
  Math.sin(summitNorth),
];
const summitEastward: Vec3 = [-Math.sin(summitEast), Math.cos(summitEast), 0];
export function lunarState(day: number) {
  const epoch = planetariumEpochAtUtcDay(day);
  const axes = computeLunarBodyAxesIcrf(epoch);
  return {
    id: 'moon' as const,
    offset: offset(epoch / 86400),
    radius: lunarRadius / AU_METERS,
    flattening: 1,
    zero: equatorialToEcliptic(axes.xAxis),
    east: equatorialToEcliptic(axes.yAxis),
    north: equatorialToEcliptic(axes.zAxis),
  };
}
export const lunarCraters = {
  tycho: { name: 'Tycho', longitude: -11.22, latitude: -43.3 },
  copernicus: { name: 'Copernic', longitude: -20.08, latitude: 9.62 },
} as const;
export type LunarCrater = keyof typeof lunarCraters;
export function isLunarCrater(view: unknown): view is LunarCrater {
  return view === 'tycho' || view === 'copernicus';
}
export interface LunarVisit {
  view: 'globe' | 'ridge' | 'earthrise' | LunarCrater | NacSite;
  track?: number;
  bearing?: number;
  tilt?: number;
  measuredOnly?: boolean;
  altitude: number;
}
export function nacVisit(view: NacSite): LunarVisit {
  return {
    view,
    altitude: view === 'hadley' ? 0.42 : 0.32,
    track: view === 'hadley' ? 2360 : -3200,
    bearing: view === 'hadley' ? 168 : 84,
    tilt: view === 'hadley' ? -9 : 12,
  };
}
export function nacSun(site: NacSite, day: number, track = 0) {
  const moon = lunarState(day);
  const centre = add3(getPlanetariumState('earth', day, 'UTC').positionUa, moon.offset);
  const n = nacNormal(site, track);
  const sun = normalize3(scale3(centre, -1));
  const east = normalize3([-n[1], n[0], 0]);
  return {
    altitude: Math.asin(dot3(iceToWorld(moon, n), sun)) / radians,
    east: dot3(iceToWorld(moon, east), sun),
  };
}
export function nacDaylight(site: NacSite, day: number, east = site === 'hadley') {
  for (let i = 0; i <= 124; i++)
    for (const sign of [1, -1]) {
      const instant = Math.round((day + (sign * i) / 4) * 1440) / 1440;
      if (instant < 0 || instant > planetariumDays) continue;
      const sky = nacSun(site, instant);
      if (sky.altitude > 18 && sky.altitude < 21 && sky.east > 0 === east) return instant;
    }
  return day;
}
export const lunarGlobe: LunarVisit = { view: 'globe', altitude: 2 };
export function validLunarVisit(value: unknown): value is LunarVisit {
  const v = value as LunarVisit | undefined;
  return (
    !!v &&
    Number.isFinite(v.altitude) &&
    (isNacSite(v.view)
      ? v.altitude >= 0.16 &&
        v.altitude <= 4 &&
        Number.isFinite(v.track) &&
        v.track! >= nacSites[v.view].from &&
        v.track! <= nacSites[v.view].to &&
        Number.isFinite(v.bearing) &&
        v.bearing! >= 0 &&
        v.bearing! <= 360 &&
        Number.isFinite(v.tilt) &&
        v.tilt! >= -85 &&
        v.tilt! <= 55 &&
        (v.measuredOnly === undefined || typeof v.measuredOnly === 'boolean')
      : isLunarCrater(v.view)
        ? v.altitude >= 80 && v.altitude <= 900
        : ['globe', 'ridge', 'earthrise'].includes(v.view) && v.altitude >= 0.2 && v.altitude <= 12)
  );
}
export function readLunarVisit(params: URLSearchParams): LunarVisit {
  const view = params.get('vue-moon');
  if (isNacSite(view)) {
    const visit = nacVisit(view);
    visit.altitude = Number(params.get('alt-moon') ?? visit.altitude);
    visit.track = Number(params.get('route-moon') ?? visit.track);
    visit.bearing = Number(params.get('cap-moon') ?? visit.bearing);
    visit.tilt = Number(params.get('pente-moon') ?? visit.tilt);
    if (params.get('grain-moon') === 'non') visit.measuredOnly = true;
    return validLunarVisit(visit) ? visit : lunarGlobe;
  }
  const visit = { view, altitude: Number(params.get('alt-moon') ?? (isLunarCrater(view) ? 190 : 2)) };
  return validLunarVisit(visit) ? visit : lunarGlobe;
}
function ground(v: Vec3) {
  const shape = getSolarSlopes('moon')?.shape;
  return shape ? radiusAlong(shape, ...v) : 1;
}
function craterNormal(id: LunarCrater): Vec3 {
  const { longitude, latitude } = lunarCraters[id],
    lon = longitude * radians,
    lat = latitude * radians;
  return [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)];
}
export function lunarCraterDaylight(id: LunarCrater, day: number) {
  const normal = craterNormal(id);
  for (let step = 0; step <= 30 * 4; step++) {
    for (const sign of [1, -1]) {
      const epoch = Math.round((day + (sign * step) / 4) * 1440) / 1440;
      if (epoch < 0 || epoch > planetariumDays) continue;
      const moon = lunarState(epoch);
      const centre = add3(getPlanetariumState('earth', epoch, 'UTC').positionUa, moon.offset);
      const elevationSine = dot3(iceToWorld(moon, normal), normalize3(scale3(centre, -1)));
      if (elevationSine > 0.4 && elevationSine < 0.68) return epoch;
    }
  }
  return day;
}
export function malapertSky(day: number) {
  const moon = lunarState(day);
  const zenith = iceToWorld(moon, malapertSummit);
  const site = scale3(zenith, moon.radius * ground(malapertSummit));
  const eyeFromEarth = add3(moon.offset, site);
  const centre = getPlanetariumState('earth', day, 'UTC').positionUa;
  const altitude = (to: Vec3) =>
    Math.asin(Math.max(-1, Math.min(1, dot3(zenith, normalize3(to))))) / radians;
  const earthPhase = (1 + dot3(normalize3(scale3(centre, -1)), normalize3(eyeFromEarth))) / 2;
  return {
    sun: altitude(scale3(add3(centre, eyeFromEarth), -1)),
    earth: altitude(scale3(eyeFromEarth, -1)),
    earthPhase,
  };
}
// Choose the nearest 2026 instant with a grazing Sun and Earth above the summit's horizontal plane.
export function malapertDaylight(day: number, earthView = false) {
  let alternative: number | undefined;
  for (let i = 0; i <= 8 * 60; i++) {
    for (const sign of [1, -1]) {
      const epoch = Math.round((day + (sign * i) / 8) * 1440) / 1440;
      if (epoch < 0 || epoch > planetariumDays) continue;
      const sky = malapertSky(epoch);
      const suitable = earthView
        ? sky.sun > 0.6 && sky.earth > 2 && sky.earth < 5 && sky.earthPhase > 0.32
        : sky.sun > 1.7 && sky.earth > 2.3;
      if (suitable) return epoch;
      if (alternative === undefined && sky.sun > 0.6 && sky.earth > 1.5 && sky.earthPhase > 0.2)
        alternative = epoch;
    }
  }
  return alternative ?? day;
}
export function lunarView(world: FlightWorld, day: number, visit: LunarVisit): ObserverPose {
  const moon = lunarState(day),
    centre = add3(world.earth.position, moon.offset);
  let up = moon.north,
    front: Vec3,
    eye: Vec3,
    distance: number;
  if (visit.view === 'globe') {
    const sun = normalize3(scale3(centre, -1));
    front = normalize3(add3(sun, scale3(normalize3(cross3(up, sun)), 0.95)));
    distance = moon.radius * 2.85;
    eye = scale3(front, distance);
  } else if (isNacSite(visit.view)) {
    const n = nacNormal(visit.view, visit.track ?? 0);
    const east = normalize3([-n[1], n[0], 0]),
      north = cross3(n, east);
    const bearing = (visit.bearing ?? nacSites[visit.view].bearing) * radians;
    const tilt = (visit.tilt ?? 0) * radians;
    const path = add3(scale3(north, Math.cos(bearing)), scale3(east, Math.sin(bearing)));
    up = iceToWorld(moon, n);
    eye = scale3(up, moon.radius * ground(n) + (visit.altitude * 1000) / AU_METERS);
    front = iceToWorld(moon, add3(scale3(n, -Math.sin(tilt)), scale3(path, -Math.cos(tilt))));
    distance = moon.radius;
  } else if (isLunarCrater(visit.view)) {
    const normal = craterNormal(visit.view);
    const east = normalize3([-normal[1], normal[0], 0]),
      north = cross3(normal, east);
    const arc = (0.42 * visit.altitude * 1000) / lunarRadius;
    const vertical = add3(scale3(normal, Math.cos(arc)), scale3(north, -Math.sin(arc)));
    eye = scale3(
      iceToWorld(moon, vertical),
      moon.radius * ground(vertical) + (visit.altitude * 1000) / AU_METERS,
    );
    const aim = scale3(iceToWorld(moon, normal), moon.radius * ground(normal));
    const offset = sub3(eye, aim);
    distance = Math.hypot(...offset);
    front = normalize3(offset);
  } else {
    // Fly west to east along the ridge, or point directly at Earth from its high point.
    const ridge = visit.view === 'ridge';
    const angle = ridge ? (4200 + visit.altitude * 380) / lunarRadius : 0;
    const local = add3(scale3(malapertSummit, Math.cos(angle)), scale3(summitEastward, -Math.sin(angle)));
    up = iceToWorld(moon, local);
    eye = scale3(up, moon.radius * ground(local) + (visit.altitude * 1000) / AU_METERS);
    const target = ridge
      ? scale3(iceToWorld(moon, malapertSummit), moon.radius * ground(malapertSummit))
      : scale3(moon.offset, -1);
    const ray = sub3(eye, target);
    const direction = normalize3(ray);
    // Include the skyline beneath a high Earth; both retain their true angular separation.
    front = ridge
      ? direction
      : normalize3(add3(direction, scale3(up, -0.28 * Math.min(0, dot3(up, direction)))));
    distance = moon.radius;
  }
  const right = normalize3(cross3(up, front));
  return {
    eye: add3(centre, eye),
    right,
    front,
    up: cross3(front, right),
    distance,
    focalScale: visit.view === 'earthrise' ? 2.4 : 1,
  };
}
