import { AU_METERS } from '../physics/constants';
import { add3, cross3, dot3, normalize3, scale3 } from '../physics/ephemeris';
import { getPlanetariumState, planetariumDays } from '../labs/planetarium';
import type { Vec3 } from '../types';
import { directLight, flightBlocker } from './flightShadow';
import { planetPole, type FlightWorld, type ObserverPose } from './planetFlight';
import { polarSources, iceGround } from './enceladusPlumes';
import { getSolarSlopes } from './solarTerrain';
import { enceladusState, iceRadius, polarRatio } from './saturnMoons';
export { enceladusState, enceladusOffset, iceRadius, polarRatio } from './saturnMoons';
const rad = Math.PI / 180;
export type IceMoon = ReturnType<typeof enceladusState>;
export type IceView = 'globe' | 'terrain' | 'jets' | 'ali-baba' | 'fracture';
export interface IceVisit {
  view: IceView;
  source: number;
  altitude: number;
  bearing?: number;
  grazing?: boolean;
}
export const iceGlobe: IceVisit = { view: 'globe', source: 1, altitude: 12 };
export const iceVisitKeys = ['vue-encelade', 'source-encelade', 'alt-encelade', 'cap-encelade','horizon-encelade'] as const;
export function validIceVisit(value: unknown): value is IceVisit {
  const v = value as IceVisit | null;
  return (
    !!v &&
    ['globe', 'terrain', 'ali-baba', 'jets', 'fracture'].includes(v.view) &&
    Number.isInteger(v.source) &&
    v.source >= 1 &&
    v.source <= polarSources.length &&
    Number.isFinite(v.altitude) &&
    v.altitude >= (v.view === 'fracture' ? 0.3 : 1) &&
    v.altitude <= 40 &&
    (v.grazing===undefined || (v.view==='fracture' && typeof v.grazing==='boolean')) &&
    (v.bearing === undefined ||
      (v.view === 'fracture' && Number.isFinite(v.bearing) && v.bearing >= 0 && v.bearing <= 360))
  );
}
export function readIceVisit(query: URLSearchParams): IceVisit {
  const angle = query.get(iceVisitKeys[3]);
  const v = {
    ...(query.get(iceVisitKeys[4])==='1'?{grazing:true}:{}),
    ...(angle?.trim() ? { bearing: Number(angle) } : {}),
    view: query.get(iceVisitKeys[0]) ?? 'globe',
    source: Number(query.get(iceVisitKeys[1]) ?? iceGlobe.source),
    altitude: Number(query.get(iceVisitKeys[2]) ?? iceGlobe.altitude),
  };
  return validIceVisit(v) ? v : iceGlobe;
}

// Geodetic latitude and west longitude from the IAU Gazetteer, feature 184.
const craterLat = 56.84 * rad,
  craterLon = -17.51 * rad;
const craterNormal: Vec3 = [
  Math.cos(craterLat) * Math.cos(craterLon),
  Math.cos(craterLat) * Math.sin(craterLon),
  Math.sin(craterLat),
];
const craterScale = Math.hypot(Math.cos(craterLat), polarRatio * Math.sin(craterLat));
const craterPoint: Vec3 = [
  craterNormal[0] / craterScale,
  craterNormal[1] / craterScale,
  (craterNormal[2] * polarRatio ** 2) / craterScale,
];

export function iceSunlight(
  moon: Pick<IceMoon, 'radius' | 'offset' | 'north'>,
  saturnPosition: Vec3,
  saturnRadius: number,
  saturnPolar: number,
  solarRadius: number,
) {
  const centre = add3(saturnPosition, moon.offset);
  const sun = normalize3(scale3(centre, -1));
  const blocker = flightBlocker(
    scale3(moon.offset, -1 / moon.radius),
    saturnRadius / moon.radius,
    sun,
    planetPole('saturn'),
    saturnPolar,
  );
  const visibility = blocker
    ? directLight([blocker], sun, Math.asin(solarRadius / Math.hypot(...centre)), 0, 0, 0)
    : 1;
  return { sun, visibility };
}
export function craterDaylight(world: FlightWorld, day: number, source?: number) {
  const normal = source ? polarSources[source - 1].radial : craterNormal;
  const minute = Math.round(day * 1440);
  for (const sign of [1, -1]) {
    for (let step = 0; step <= 72; step++) {
      const t = (minute + sign * step * 30) / 1440;
      if (t < 0 || t > planetariumDays) break;
      const moon = enceladusState(t);
      const planet = getPlanetariumState('saturn', t, 'UTC').positionUa;
      const { sun, visibility } = iceSunlight(
        moon,
        planet,
        world.saturn.radius,
        world.saturn.flattening,
        world.sun.radius,
      );
      if (visibility > 0.99 && dot3(iceToWorld(moon, normal), sun) > (source ? 0.08 : 0.26)) return t;
    }
  }
  return day;
}
// Bearing looks towards the vent, clockwise from local north. Old links
// select the cross-lit view at their own epoch until the pilot sets a cap.
export function iceBearing(world: FlightWorld, day: number, visit: IceVisit) {
  if (visit.bearing !== undefined) return visit.bearing;
  const site = polarSources[visit.source - 1],
    moon = enceladusState(day);
  const sun = normalize3(scale3(add3(world.saturn.position, moon.offset), -1));
  const localSun: Vec3 = [dot3(sun, moon.zero), dot3(sun, moon.east), dot3(sun, moon.north)];
  const side = cross3(site.radial, localSun);
  if (Math.hypot(...side) < 0.01) return 270;
  return (360 + Math.atan2(-dot3(side, site.east), -dot3(side, site.north)) / rad) % 360;
}

// A constant angular bearing and eased, logarithmic change of clearance.
// Each pose is reconstructed over the local DSK radius, including on reload.
export function iceDescent(visit: IceVisit, fraction: number): IceVisit {
  const high = Math.max(visit.altitude, 12),
    t = Math.min(1, Math.max(0, fraction));
  const altitude = high * Math.pow(0.3 / high, t * t * (3 - 2 * t));
  return { ...visit, view: 'fracture', altitude: Math.round(1000 * altitude) / 1000 };
}
export function enceladusView(
  world: FlightWorld,
  day: number,
  view: IceView,
  visit: IceVisit = iceGlobe,
): ObserverPose {
  const moon = enceladusState(day),
    centre = add3(world.saturn.position, moon.offset);
  const shape = getSolarSlopes('enceladus')?.shape;
  if (view === 'fracture') {
    const site = polarSources[visit.source - 1],
      radial = site.radial;
    const bearing = iceBearing(world, day, visit) * rad;
    const side = add3(scale3(site.east, -Math.sin(bearing)), scale3(site.north, -Math.cos(bearing)));
    const altitude = (visit.altitude * 1000) / (AU_METERS * iceRadius);
    // Step back to include the skyline at low altitude. Limit the arc
    // well inside the geometric horizon on the high part of a descent.
    const offset=visit.grazing
      ? Math.min(5.5*altitude,Math.tan(.65*Math.acos(1/(1+altitude))))
      : 1.45*altitude;
    const overhead = normalize3(add3(radial, scale3(side, offset)));
    const eye = scale3(overhead, iceGround(overhead, shape) + altitude);
    const target = scale3(radial, iceGround(radial, shape));
    const delta = add3(eye, scale3(target, -1)),
      front = normalize3(iceToWorld(moon, delta));
    const right = normalize3(cross3(iceToWorld(moon, radial), front));
    return {
      eye: add3(centre, scale3(iceToWorld(moon, eye), iceRadius)),
      front,
      right,
      up: cross3(front, right),
      distance: Math.hypot(...delta) * iceRadius,
      focalScale: 1,
    };
  }
  if (view === 'ali-baba') {
    const radial = normalize3(craterPoint);
    const p = iceToWorld(moon, shape ? scale3(radial, iceGround(radial, shape)) : craterPoint),
      front = iceToWorld(moon, craterNormal);
    const right = normalize3(cross3(moon.north, front)),
      distance = 73_000 / AU_METERS;
    return {
      eye: add3(centre, add3(scale3(p, iceRadius), scale3(front, distance))),
      front,
      right,
      up: cross3(front, right),
      distance,
      focalScale: 1,
    };
  }
  const sun = normalize3(scale3(centre, -1)),
    side = normalize3(cross3(moon.north, sun));
  const front = normalize3(
    view === 'jets'
      ? add3(scale3(sun, -0.91), scale3(side, 0.4))
      : add3(
          add3(sun, scale3(side, view === 'terrain' ? 1.1 : 0.83)),
          scale3(moon.north, view === 'terrain' ? 0.61 : -0.28),
        ),
  );
  const upPole = view === 'jets' ? scale3(moon.north, -1) : moon.north;
  const right = normalize3(cross3(upPole, front));
  const aim = view === 'jets' ? add3(centre, scale3(moon.north, -1.02 * iceRadius)) : centre;
  const distance = (view === 'jets' ? 1.95 : view === 'terrain' ? 1.63 : 3.65) * iceRadius;
  return {
    eye: add3(aim, scale3(front, distance)),
    front,
    right,
    up: cross3(front, right),
    distance,
    focalScale: 1,
  };
}

export function iceToWorld(moon: Pick<IceMoon, 'north' | 'east' | 'zero'>, p: Vec3) {
  return add3(scale3(moon.zero, p[0]), add3(scale3(moon.east, p[1]), scale3(moon.north, p[2])));
}
