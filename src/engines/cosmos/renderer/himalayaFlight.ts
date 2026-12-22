import { AU_METERS, WGS84_A_METERS } from '../physics/constants';
import { add3, cross3, geodeticToItrsM, normalize3, scale3, sub3 } from '../physics/ephemeris';
import { getPlanetariumState, planetariumDays } from '../labs/planetarium';
import type { Vec3 } from '../types';
import { earthCoordinates, terrestrialAxes, type FlightWorld, type ObserverPose } from './planetFlight';
import { fromRelief, reliefOrigin, reliefSite } from './earthRelief';

export type HimalayaSide = 'sud' | 'nord' | 'ouest';
export function himalayaPose(
  world: FlightWorld,
  day: number,
  height: number,
  side: HimalayaSide,
): ObserverPose {
  const axes = terrestrialAxes(day);
  const worldVector = (v: Vec3) =>
    add3(scale3(axes.zero, v[0]), add3(scale3(axes.east, v[1]), scale3(axes.north, v[2])));
  const offset = Math.min(95, 1.85 * height);
  const degrees = (((offset * 1000) / WGS84_A_METERS) * 180) / Math.PI;
  const camera = scale3(
    geodeticToItrsM({
      id: 'himalaya',
      nameFr: 'Massif de l’Everest',
      timeZone: 'Asia/Kathmandu',
      latitudeDeg: reliefSite.latitude + (side === 'sud' ? -degrees : side === 'nord' ? degrees : 0),
      longitudeDeg:
        reliefSite.longitude -
        (side === 'ouest' ? degrees / Math.cos((reliefSite.latitude * Math.PI) / 180) : 0),
      altitudeMeters: height * 1000,
    }),
    0.001,
  );
  const eye = add3(world.earth.position, scale3(worldVector(camera), 1000 / AU_METERS));
  const summit = add3(reliefOrigin, fromRelief([0, 0, 8.679]));
  const front = normalize3(worldVector(sub3(camera, summit)));
  const right = normalize3(cross3(worldVector(fromRelief([0, 0, 1])), front));
  return {
    eye,
    front,
    right,
    up: cross3(front, right),
    distance: (height * 1000) / AU_METERS,
    focalScale: 1,
  };
}
export function himalayaHour(day: number, world: FlightWorld) {
  return localSolarHour(day, world.earth.position);
}
function localSolarHour(day: number, earth: Vec3) {
  const subsolar = earthCoordinates(scale3(earth, -1), day);
  return (((12 + (reliefSite.longitude - subsolar.longitude) / 15) % 24) + 24) % 24;
}
export function himalayaDay(day: number, hour: number) {
  let instant = day;
  for (let i = 0; i < 3; i++) {
    const offset =
      (((hour - localSolarHour(instant, getPlanetariumState('earth', instant, 'UTC').positionUa) + 36) % 24) -
        12) /
      24;
    instant += offset;
    if (instant < 0) instant += 1;
    if (instant > planetariumDays) instant -= 1;
  }
  return instant;
}
