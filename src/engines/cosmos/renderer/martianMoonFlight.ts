import { getPlanetariumState, planetariumDays } from '../labs/planetarium';
import { AU_METERS } from '../physics/constants';
import { add3, cross3, dot3, norm3, normalize3, scale3, sub3 } from '../physics/ephemeris';
import type { Vec3 } from '../types';
import { iceToWorld } from './enceladus';
import { martianMoon } from './martianMoons';
import { martianSites, type MartianMoonId } from './martianSites';
import type { FlightWorld, ObserverPose } from './planetFlight';
import { radiusAlong, type RadialShape } from './radialShape';
import { getSolarSlopes } from './solarTerrain';
import catalogue from './phobos-impacts.json';

export const phobosImpacts: ReadonlyArray<(typeof catalogue)[number]> = catalogue;
const indexed = new Map(phobosImpacts.map((p) => [p.seq, p]));
export const impactOf = (visit: MartianVisit) =>
  visit.view === 'impact' && visit.impact !== undefined ? indexed.get(visit.impact) : undefined;
export const nearMoonGround = (view: MartianVisit['view']) =>
  view === 'sol' || view === 'mars' || view === 'impact' || view === 'sud';

export type MartianVisit = {
  view: 'globe' | 'cratere' | 'sol' | 'mars' | 'impact' | 'sud';
  impact?: number;
  measuredOnly?: boolean;
  arc: number;
  heightM?: number;
};
export const martianGlobe: MartianVisit = { view: 'globe', arc: 0 };
export function validMartianVisit(value: unknown, id?: MartianMoonId): value is MartianVisit {
  const v = value as MartianVisit | null;
  return (
    !!v &&
    ['globe', 'cratere', 'sol', 'mars', 'impact', 'sud'].includes(v.view) &&
    (v.view === 'impact' ? id !== 'deimos' && !!impactOf(v) : v.impact === undefined) &&
    (v.view !== 'sud' || id !== 'phobos') &&
    (v.measuredOnly === undefined || typeof v.measuredOnly === 'boolean') &&
    Number.isFinite(v.arc) &&
    Math.abs(v.arc) <= (v.view === 'impact' || v.view === 'sud' ? 180 : 35) &&
    (v.heightM === undefined ||
      (nearMoonGround(v.view) && Number.isFinite(v.heightM) && v.heightM >= 40 && v.heightM <= 2400))
  );
}
export function readMartianVisit(url: URLSearchParams, id?: MartianMoonId): MartianVisit {
  const value = {
    view: url.get('vue-lune') ?? 'globe',
    ...(url.get('grain-lune') === 'non' && { measuredOnly: true }),
    arc: Number(url.get('arc-lune') ?? 0),
    ...(url.get('vue-lune') === 'impact' && { impact: Number(url.get('impact-phobos')) }),
    ...(url.has('hauteur-lune') && { heightM: Number(url.get('hauteur-lune')) }),
  };
  return validMartianVisit(value, id) ? value : martianGlobe;
}
export function martianHeight(id: MartianMoonId, visit: MartianVisit) {
  if (visit.heightM !== undefined) return visit.heightM;
  const site = impactOf(visit);
  if (site) return Math.round(site.diameter * 0.075) * 10;
  if (visit.view === 'sud') return 330;
  return id === 'phobos' ? 520 : 270;
}
const rad = Math.PI / 180;
const localDirection = (lon: number, lat: number): Vec3 => [
  Math.cos(lat * rad) * Math.cos(lon * rad),
  Math.cos(lat * rad) * Math.sin(lon * rad),
  Math.sin(lat * rad),
];
// Directions are planetocentric and east-positive in the SPC frame.
// The 1973 Gazetteer coordinates are planetographic. On Deimos, point the
// camera at the hollow resolved near Swift instead of the adjacent ridge.
export function martianSite(id: MartianMoonId, visit: MartianVisit) {
  const match = impactOf(visit);
  if (id === 'phobos' && match) return { ...match, bearing: 90, orbit: 1.75 * match.radiusDeg };
  if (id === 'phobos')
    return {
      lon: -49,
      lat: 1,
      orbit: 16,
      bearing: visit.view === 'cratere' ? 104 : 34,
      east: 0.24,
      north: 0.055,
    };
  if (visit.view === 'sud')
    return { lon: -22.2, lat: -20.6, orbit: 3.3, bearing: 85, east: 0.25, north: 0.25 };
  return { lon: 3.6, lat: 9.1, orbit: 5, bearing: 115, east: -0.072, north: -0.036 };
}
function siteFrame(id: MartianMoonId, visit: MartianVisit) {
  const site = martianSite(id, visit);
  const centre = localDirection(site.lon, site.lat);
  const east = localDirection(site.lon + 90, 0),
    north = cross3(centre, east);
  const bearing = (site.bearing + visit.arc) * rad;
  const along = add3(scale3(east, Math.cos(bearing)), scale3(north, Math.sin(bearing)));
  const normal = normalize3(sub3(centre, add3(scale3(east, site.east), scale3(north, site.north))));
  const angle = site.orbit * rad;
  return {
    centre,
    normal,
    east,
    along,
    observer: add3(scale3(centre, Math.cos(angle)), scale3(along, Math.sin(angle))),
  };
}

function horizonNormal(moon: ReturnType<typeof martianMoon>, arc: number) {
  const mars = normalize3(scale3(moon.offset, -1)),
    east = normalize3(cross3(moon.north, mars));
  const angle = ((moon.id === 'phobos' ? 96 : 92) + arc * 0.2) * rad;
  return add3(scale3(mars, Math.cos(angle)), scale3(east, Math.sin(angle)));
}

export function martianDaylight(
  id: MartianMoonId,
  day: number,
  visit: MartianVisit,
  side?: 'est' | 'ouest',
) {
  const steps = id === 'phobos' ? 34 : 126;
  const site = siteFrame(id, visit);
  let incidence = -1;
  let best = Infinity,
    when = day;
  // Sample a full rotation, searching backwards near the date limit.
  // Use the fitted rim plane on an irregular moon. Cross-light reveals
  // the depression while a Sun directly behind the camera erases contrast.
  const goal =
    visit.view === 'impact' || visit.view === 'sud'
      ? 32
      : visit.view === 'cratere'
        ? 23
        : id === 'phobos'
          ? 37
          : 14;
  function scan(rotation: number): number | undefined {
    const start = Math.round(rotation * 1440);
    for (let i = 0; i <= steps; i++) {
      const m = start + (start + steps * 15 > planetariumDays * 1440 ? -i : i) * 15;
      if (m < 0 || m > planetariumDays * 1440) continue;
      const epoch = m / 1440,
        moon = martianMoon(id, epoch);
      const mars = getPlanetariumState('mars', epoch, 'UTC').positionUa;
      const sun = normalize3(scale3(add3(mars, moon.offset), -1)),
        parent = scale3(moon.offset, -1);
      if (dot3(parent, sun) > 0 && norm3(cross3(parent, sun)) * AU_METERS < 3500000) continue;
      if (visit.view === 'globe') return epoch;
      if (visit.view === 'mars') {
        const elevation = dot3(horizonNormal(moon, visit.arc), sun);
        if (elevation > 0.28 && elevation < 0.76 && dot3(normalize3(moon.offset), sun) > -0.3) return epoch;
        continue;
      }
      const local: Vec3 = [dot3(sun, moon.zero), dot3(sun, moon.east), dot3(sun, moon.north)];
      const east = dot3(site.east, local) > 0;
      if (side && east !== (side === 'est')) continue;
      const normal = dot3(site.normal, local);
      const high = dot3(site.centre, local);
      const preferred = side ?? (visit.view === 'sol' && id === 'phobos' ? 'est' : 'ouest');
      const score =
        Math.abs(Math.asin(Math.max(-1, Math.min(1, normal))) / rad - goal) +
        Math.max(0, 0.15 - high) * 100 +
        Math.max(0, -normal) * 120 +
        (east === (preferred === 'est') ? 0 : 12) +
        Math.abs(dot3(site.along, local)) * 2;
      if (score < best) {
        best = score;
        when = epoch;
        incidence = Math.min(high, normal);
      }
    }
  }
  const instant = scan(day);
  if (instant !== undefined) return instant;
  // A tilted rim at high latitude can remain unlit for an entire
  // rotation. Only an explicit site or lighting choice can change season.
  if (visit.view === 'impact') {
    for (let offset = 30; offset <= planetariumDays && incidence < 0.2; offset += 30) {
      if (day + offset <= planetariumDays) scan(day + offset);
      if (day - offset >= 0) scan(day - offset);
    }
  }
  return when;
}

export function martianMoonView(
  id: MartianMoonId,
  world: FlightWorld,
  day: number,
  visit: MartianVisit,
): ObserverPose {
  const moon = martianMoon(id, day),
    centre = add3(world.mars.position, moon.offset);
  const shape = getSolarSlopes(id)?.shape;
  const ground = (dir: Vec3) => (shape ? radiusAlong(shape, ...dir) : martianSites[id].outer);
  const sun = normalize3(scale3(centre, -1));
  let upAxis = moon.north,
    distance = 3.75 * moon.radius;
  let front = normalize3(add3(sun, scale3(normalize3(cross3(moon.north, sun)), 0.82)));
  let eye = add3(centre, scale3(front, distance));
  if (visit.view === 'cratere') {
    const site = siteFrame(id, visit);
    // Frame the named basin from an oblique orbit, aimed at its measured
    // surface. IAU Gazetteer diameters: Stickney 9 km, Swift 1 km.
    const surface = iceToWorld(moon, site.centre);
    front = normalize3(add3(surface, scale3(iceToWorld(moon, site.along), 0.58)));
    distance = (1.2 * (id === 'phobos' ? 9000 : 1000)) / AU_METERS;
    const aim = scale3(surface, moon.radius * ground(site.centre));
    eye = add3(centre, add3(aim, scale3(front, distance)));
  } else if (visit.view !== 'globe') {
    const site = siteFrame(id, visit);
    upAxis = visit.view === 'mars' ? horizonNormal(moon, visit.arc) : iceToWorld(moon, site.observer);
    const dir: Vec3 = [dot3(upAxis, moon.zero), dot3(upAxis, moon.east), dot3(upAxis, moon.north)];
    const relativeEye = scale3(upAxis, moon.radius * ground(dir) + martianHeight(id, visit) / AU_METERS);
    eye = add3(centre, relativeEye);
    if (visit.view === 'mars') {
      const toMars = normalize3(sub3(world.mars.position, eye));
      const tangent = normalize3(sub3(toMars, scale3(upAxis, dot3(upAxis, toMars))));
      // Look slightly down from the local horizontal to include the foreground.
      front = normalize3(add3(scale3(tangent, -1), scale3(upAxis, 0.14)));
    } else {
      const aim = scale3(iceToWorld(moon, site.centre), moon.radius * ground(site.centre));
      const back = sub3(relativeEye, aim);
      distance = norm3(back);
      front = normalize3(back);
    }
  }
  const right = normalize3(cross3(upAxis, front));
  return {
    eye,
    front,
    right,
    up: cross3(front, right),
    distance,
    focalScale: visit.view === 'cratere' ? 0.8 : visit.view === 'impact' || visit.view === 'sud' ? 0.72 : 1,
  };
}

// Section from the far wall to the camera's side. Subtract the chord
// through the two rim samples to remove regional tilt, using distances
// in the actual body-fixed frame. No procedural material enters the plot.
export function impactProfile(shape: RadialShape, visit: MartianVisit) {
  const match = impactOf(visit);
  if (!match) return;
  const { centre, along } = siteFrame('phobos', visit);
  const samples = 96,
    rim = 32;
  const points = Array.from({ length: samples + 1 }, (_, i) => {
    const a = (match.radiusDeg * rad * (i - samples / 2)) / rim;
    const u = add3(scale3(centre, Math.cos(a)), scale3(along, Math.sin(a)));
    const r = radiusAlong(shape, ...u) * martianSites.phobos.radiusMetres;
    return { x: r * Math.sin(a), z: r * Math.cos(a) };
  });
  const a = points[samples / 2 - rim],
    b = points[samples / 2 + rim];
  const slope = (b.z - a.z) / (b.x - a.x);
  const profile = points.map(({ x, z }) => ({ x, h: z - a.z - (x - a.x) * slope }));
  return { profile, depth: -profile[samples / 2].h };
}
