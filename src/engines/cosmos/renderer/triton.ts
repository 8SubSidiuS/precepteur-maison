import { isPlumeSite, plumeSites } from './tritonPlumes';
import { getPlanetariumState, planetariumDays, planetariumEpochAtUtcDay } from '../labs/planetarium';
import { AU_METERS } from '../physics/constants';
import { add3, cross3, dot3, norm3, normalize3, scale3, sub3 } from '../physics/ephemeris';
import { equatorialToEcliptic } from '../physics/frames';
import type { Vec3 } from '../types';
import { iceToWorld } from './enceladus';
import { orbitReader } from './moonOrbit';
import type { FlightWorld, ObserverPose } from './planetFlight';
import { radiusAlong } from './radialShape';
import { getSolarSlopes } from './solarTerrain';
import orbit from './triton-horizons.json';
import tracks from './triton-transects.json';

const rad = Math.PI / 180;
export const tritonRadius = 1352600;
const offsetAt = orbitReader(orbit);
// NAIF pck00011, body 801, harmonics of the Neptune-system argument N7.
const precessionRA = [-32.35, -6.28, -2.08, -0.74, -0.28, -0.11, -0.07, -0.02, -0.01];
const precessionDec = [22.55, 2.1, 0.55, 0.16, 0.05, 0.02, 0.01, 0, 0];
const precessionW = [22.25, 6.73, 2.05, 0.74, 0.28, 0.11, 0.05, 0.02, 0.01];
export function tritonState(day: number) {
  const tdb = planetariumEpochAtUtcDay(day) / 86400;
  const argument = (177.85 + (52.316 * tdb) / 36525) * rad;
  let ra = 299.36,
    dec = 41.17,
    phase = 296.53 - 61.2572637 * tdb;
  for (let i = 0; i < precessionRA.length; i++) {
    const angle = (i + 1) * argument;
    ra += precessionRA[i] * Math.sin(angle);
    dec += precessionDec[i] * Math.cos(angle);
    phase += precessionW[i] * Math.sin(angle);
  }
  ra *= rad;
  dec *= rad;
  phase = (phase % 360) * rad;
  const north = equatorialToEcliptic([
    Math.cos(ra) * Math.cos(dec),
    Math.sin(ra) * Math.cos(dec),
    Math.sin(dec),
  ]);
  const node = equatorialToEcliptic([-Math.sin(ra), Math.cos(ra), 0]);
  const zero = add3(scale3(node, Math.cos(phase)), scale3(cross3(north, node), Math.sin(phase)));
  return {
    id: 'triton' as const,
    north,
    zero,
    east: cross3(north, zero),
    radius: tritonRadius / AU_METERS,
    flattening: 1,
    offset: offsetAt(tdb),
  };
}

export type TritonLandmark = keyof typeof tracks;
export const isTritonLandmark = (v: string): v is TritonLandmark => Object.hasOwn(tracks, v);
export function tritonSection(site: TritonLandmark, line: 'a' | 'b', progress: number) {
  const [[lon0, lat0], [lon1, lat1]] = tracks[site][line];
  const east = lon0 + ((lon1 - lon0) * progress) / 100,
    north = lat0 + ((lat1 - lat0) * progress) / 100;
  const mid = ((lat0 + lat1) * rad) / 2;
  const lengthKm = (tritonRadius / 1000) * rad * Math.hypot((lon1 - lon0) * Math.cos(mid), lat1 - lat0);
  return { east, north, lengthKm };
}
export const tritonSites = {
  cavi: { name: 'Les alvéoles de Triton', east: -2, north: 22 },
  leviathan: { name: 'Leviathan Patera', east: 28.5, north: 17 },
  set: { name: 'Set Catena', ...tritonSection('set', 'a', 52) },
  kraken: { name: 'Kraken Catena', ...tritonSection('kraken', 'a', 45) },
  ...plumeSites,
} as const;
export const tritonStationKeys = [
  'station-triton',
  'objectif-triton',
  'pose-triton',
  'coupe-triton',
  'parcours-triton',
  'visee-triton',
] as const;
export type TritonVisit = {
  section?: { line: 'a' | 'b'; progress: number };
  vertical?: boolean;
  station?: number;
  telescope?: boolean;
  nightExposure?: boolean;
  view: 'globe' | 'horizon' | keyof typeof tritonSites;
  altitude: number;
  minutes?: number;
  wide?: boolean;
  hidden?: boolean;
};
export const tritonGlobe: TritonVisit = { view: 'globe', altitude: 18 };
export function validTritonVisit(v: unknown): v is TritonVisit {
  const visit = v as TritonVisit | undefined;
  return (
    !!visit &&
    ['globe', 'horizon', ...Object.keys(tritonSites)].includes(visit.view) &&
    (visit.minutes === undefined ||
      (isPlumeSite(visit.view) &&
        Number.isFinite(visit.minutes) &&
        visit.minutes >= 0 &&
        visit.minutes <= 45)) &&
    (visit.wide === undefined || (isPlumeSite(visit.view) && typeof visit.wide === 'boolean')) &&
    (visit.hidden === undefined || (isPlumeSite(visit.view) && typeof visit.hidden === 'boolean')) &&
    (visit.vertical === undefined || (isTritonLandmark(visit.view) && typeof visit.vertical === 'boolean')) &&
    (visit.section === undefined ||
      (isTritonLandmark(visit.view) &&
        !!visit.section &&
        (visit.section.line === 'a' || visit.section.line === 'b') &&
        Number.isInteger(visit.section.progress) &&
        visit.section.progress >= 0 &&
        visit.section.progress <= 100)) &&
    (visit.station === undefined ||
      (visit.view === 'horizon' &&
        Number.isInteger(visit.station) &&
        visit.station >= 0 &&
        visit.station <= planetariumDays * 1440)) &&
    (visit.telescope === undefined || (visit.view === 'horizon' && typeof visit.telescope === 'boolean')) &&
    (visit.nightExposure === undefined ||
      (isTritonLandmark(visit.view) && typeof visit.nightExposure === 'boolean')) &&
    Number.isFinite(visit.altitude) &&
    visit.altitude >= 2 &&
    visit.altitude <= 60
  );
}
export function readTritonVisit(params: URLSearchParams) {
  const visit = {
    view: params.get('vue-triton'),
    altitude: Number(params.get('alt-triton') ?? (isPlumeSite(params.get('vue-triton') ?? '') ? 5 : 18)),
    ...(params.has('coupe-triton') && {
      section: { line: params.get('coupe-triton'), progress: Number(params.get('parcours-triton') ?? 50) },
    }),
    ...(params.has('station-triton') && { station: Number(params.get('station-triton')) }),
    ...(params.get('objectif-triton') === '4' && { telescope: true }),
    ...(params.get('pose-triton') === 'nuit' && { nightExposure: true }),
    ...(params.get('visee-triton') === 'verticale' && { vertical: true }),
    ...(params.has('minute-panache') && { minutes: Number(params.get('minute-panache')) }),
    ...(params.get('cadre-panache') === 'ensemble' && { wide: true }),
    ...(params.get('panache') === 'masque' && { hidden: true }),
  };
  return validTritonVisit(visit) ? visit : tritonGlobe;
}
function direction(east: number, north: number): Vec3 {
  return [
    Math.cos(north * rad) * Math.cos(east * rad),
    Math.cos(north * rad) * Math.sin(east * rad),
    Math.sin(north * rad),
  ];
}
// First uneclipsed grazing illumination at this site in the 2026 flight window.
export function tritonDaylight(day: number, site: keyof typeof tritonSites | 'horizon') {
  const normal = site === 'horizon' ? null : direction(tritonSites[site].east, tritonSites[site].north);
  for (let step = 0; step <= 6 * 48; step++) {
    for (const sign of [1, -1]) {
      const epoch = Math.round((day + (sign * step) / 48) * 1440) / 1440;
      if (epoch < 0 || epoch > planetariumDays) continue;
      const moon = tritonState(epoch);
      const centre = add3(getPlanetariumState('neptune', epoch, 'UTC').positionUa, moon.offset);
      const sun = normalize3(scale3(centre, -1)),
        parent = scale3(moon.offset, -1);
      if (dot3(parent, sun) > 0 && norm3(cross3(parent, sun)) * AU_METERS < 25000000) continue;
      if (!normal) {
        const phase = dot3(normalize3(moon.offset), sun);
        if (phase > 0.35 && phase < 0.82) return epoch;
        continue;
      }
      const elevation = dot3(iceToWorld(moon, normal), sun);
      if (elevation > 0.18 && elevation < 0.36) return epoch;
    }
  }
  return day;
}
function horizonSite(epoch: number): Vec3 {
  const moon = tritonState(epoch);
  const centre = add3(getPlanetariumState('neptune', epoch, 'UTC').positionUa, moon.offset);
  const sun = normalize3(scale3(centre, -1));
  // Choose the southern of the two sites with a grazing Sun and Neptune just
  // above the local horizontal. Parallax and horizon dip then follow from the eye.
  const parent = normalize3(scale3(moon.offset, -1)),
    solarProjection = sub3(sun, scale3(parent, dot3(sun, parent)));
  const strength = norm3(solarProjection);
  const along =
    strength > 1e-6 ? scale3(solarProjection, 1 / strength) : normalize3(cross3(moon.north, parent));
  const across = cross3(parent, along),
    lift = 1.5 * rad;
  const a = Math.max(
    -1,
    Math.min(1, (0.24 - Math.sin(lift) * dot3(sun, parent)) / (Math.cos(lift) * Math.max(1e-6, strength))),
  );
  const b = Math.sqrt(Math.max(0, 1 - a * a)) * (dot3(across, moon.north) > 0 ? -1 : 1);
  const up = add3(
    scale3(parent, Math.sin(lift)),
    scale3(add3(scale3(along, a), scale3(across, b)), Math.cos(lift)),
  );
  return [dot3(up, moon.zero), dot3(up, moon.east), dot3(up, moon.north)];
}

// Ephemeris quantities measured from the observer, relative to the local horizontal.
export function tritonSky(world: FlightWorld, day: number, eye: Vec3) {
  const moon = tritonState(day),
    neptune = world.neptune;
  const vertical = normalize3(sub3(eye, add3(neptune.position, moon.offset)));
  const fromParent = sub3(eye, neptune.position);
  const direction = normalize3(fromParent);
  const sun = normalize3(sub3(world.sun.position, neptune.position));
  const degrees = (sine: number) => Math.asin(Math.max(-1, Math.min(1, sine))) / rad;
  return {
    litFraction: (1 + dot3(sun, direction)) / 2,
    diameter: 2 * degrees(neptune.radius / norm3(fromParent)),
    elevation: degrees(-dot3(vertical, direction)),
    sunlight: degrees(dot3(vertical, normalize3(sub3(world.sun.position, eye)))),
  };
}

// Find a nearby night with Neptune bright over the surveyed landmark, within the flight ephemeris.
export function tritonNight(day: number, site: TritonLandmark) {
  const normal = direction(tritonSites[site].east, tritonSites[site].north);
  let best = day,
    score = -Infinity;
  for (let h = -144; h <= 144; h += 2) {
    const epoch = Math.round((day + h / 24) * 1440) / 1440;
    if (epoch < 0 || epoch > planetariumDays) continue;
    const moon = tritonState(epoch),
      parent = getPlanetariumState('neptune', epoch, 'UTC').positionUa;
    const up = iceToWorld(moon, normal),
      sun = normalize3(scale3(parent, -1));
    const light = normalize3(moon.offset);
    if (dot3(up, sun) > -0.25) continue;
    const value = dot3(light, sun) - Math.abs(h) * 0.0002;
    if (value > score) {
      score = value;
      best = epoch;
    }
  }
  return best;
}
export function tritonView(world: FlightWorld, day: number, visit: TritonVisit): ObserverPose {
  const moon = tritonState(day),
    centre = add3(world.neptune.position, moon.offset);
  const sun = normalize3(scale3(centre, -1)),
    side = normalize3(cross3(moon.north, sun));
  let front = normalize3(add3(sun, scale3(side, 0.68))),
    up = moon.north,
    distance = 2.85 * moon.radius;
  let localEye = scale3(front, distance);
  if (visit.view === 'horizon') {
    const local = horizonSite(visit.station === undefined ? day : visit.station / 1440);
    up = iceToWorld(moon, local);
    const shape = getSolarSlopes('triton')?.shape;
    const ground = shape
      ? radiusAlong(shape, dot3(up, moon.zero), dot3(up, moon.east), dot3(up, moon.north))
      : 1;
    localEye = scale3(up, moon.radius * ground + (visit.altitude * 1000) / AU_METERS);
    const toward = normalize3(sub3(scale3(moon.offset, -1), localEye));
    // Look just below the planet's centre to include foreground ice.
    front = normalize3(add3(scale3(toward, -1), scale3(up, visit.telescope ? 0 : 0.07)));
    distance = moon.radius;
  } else if (isPlumeSite(visit.view)) {
    const site = plumeSites[visit.view],
      vent = direction(site.east, site.north);
    const east = direction(site.east + 90, 0),
      north = cross3(vent, east);
    // View the updraft across the wind. The wide view includes the end of the
    // trail while each altitude still refers to terrain directly below the eye.
    const along = visit.wide ? 62 : 4,
      across = visit.wide ? 85 : 19;
    const local = normalize3(
      add3(vent, scale3(add3(scale3(east, -along), scale3(north, across)), 1 / 1352.6)),
    );
    const aim = normalize3(add3(vent, scale3(east, -along / 1352.6)));
    const shape = getSolarSlopes('triton')?.shape;
    const ground = (v: Vec3) => (shape ? radiusAlong(shape, ...v) : 1);
    up = iceToWorld(moon, local);
    localEye = scale3(up, moon.radius * ground(local) + (visit.altitude * 1000) / AU_METERS);
    const look = scale3(
      iceToWorld(moon, aim),
      moon.radius * ground(aim) + ((visit.wide ? 7.8 : 4.5) * 1000) / AU_METERS,
    );
    const offset = sub3(localEye, look);
    front = normalize3(offset);
    distance = norm3(offset);
  } else if (visit.view !== 'globe') {
    const { east, north } =
      visit.section && isTritonLandmark(visit.view)
        ? tritonSection(visit.view, visit.section.line, visit.section.progress)
        : tritonSites[visit.view];
    const target = direction(east, north);
    // Keep the mapped landmark in sight as the observer descends.
    let along = direction(east - 90, 0);
    if (visit.section && isTritonLandmark(visit.view)) {
      const [[x0, y0], [x1, y1]] = tracks[visit.view][visit.section.line];
      const tangentEast = direction(east + 90, 0),
        tangentNorth = cross3(target, tangentEast);
      along = normalize3(
        add3(scale3(tangentEast, (x0 - x1) * Math.cos(north * rad)), scale3(tangentNorth, y0 - y1)),
      );
    }
    const angle = visit.vertical ? 0 : ((28 + visit.altitude) * 1000) / tritonRadius;
    const local = add3(scale3(target, Math.cos(angle)), scale3(along, Math.sin(angle)));
    const shape = getSolarSlopes('triton')?.shape;
    const ground = (v: Vec3) => (shape ? radiusAlong(shape, ...v) : 1);
    up = iceToWorld(moon, local);
    localEye = scale3(up, moon.radius * ground(local) + (visit.altitude * 1000) / AU_METERS);
    const aim = scale3(iceToWorld(moon, target), moon.radius * ground(target));
    const difference = sub3(localEye, aim);
    distance = norm3(difference);
    front = normalize3(difference);
    // At nadir, the local vertical is parallel to the optical axis. Orient the
    // image with geographic north at the top throughout the transect.
    if (visit.vertical) up = moon.north;
  }
  const right = normalize3(cross3(up, front));
  return {
    eye: add3(centre, localEye),
    front,
    right,
    up: cross3(front, right),
    distance,
    focalScale: visit.telescope ? 4 : 1,
  };
}
