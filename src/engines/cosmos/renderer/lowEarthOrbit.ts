import {
  AU_METERS,
  DE440_MU_EARTH_M3_PER_S2,
  WGS84_A_METERS,
  WGS84_ECCENTRICITY_SQ,
} from '../physics/constants';
import { add3, cross3, dot3, norm3, normalize3, scale3, sub3 } from '../physics/ephemeris';
import type { Vec3 } from '../types';
import { earthCoordinates, terrestrialAxes, type FlightWorld, type ObserverPose } from './planetFlight';

const orbitRadius = WGS84_A_METERS + 400_000;
export const orbitSpeed = Math.sqrt(DE440_MU_EARTH_M3_PER_S2 / orbitRadius);
export const orbitPeriod = (2 * Math.PI * orbitRadius) / orbitSpeed;
export const orbitDip = Math.acos(WGS84_A_METERS / orbitRadius);
export type OrbitLook = 'forward' | 'ground' | 'aft';
export type OrbitPhase = 'dawn' | 'day' | 'dusk' | 'night';
// A pedagogical circular orbit chosen to cross both terminators. Its pole has
// inclination 51.6 degrees and the solar direction lies in its plane at insertion.
export function lowOrbitPlane(world: FlightWorld, day: number) {
  const light = normalize3(scale3(world.earth.position, -1));
  const pole = terrestrialAxes(day).north;
  const perpendicular = sub3(pole, scale3(light, dot3(pole, light)));
  const c = Math.cos((51.6 * Math.PI) / 180) / norm3(perpendicular),
    n = normalize3(perpendicular);
  const normal = add3(scale3(n, c), scale3(cross3(light, n), Math.sqrt(1 - c * c)));
  return { dawn: cross3(light, normal), light, normal };
}
export function orbitPhaseTime(phase: OrbitPhase) {
  const angle = {
    dawn: 0,
    day: Math.PI / 2 + orbitDip,
    dusk: Math.PI + 2 * orbitDip,
    night: 1.5 * Math.PI + orbitDip,
  }[phase];
  return (angle * orbitPeriod) / (Math.PI * 2);
}
export function lowOrbitView(
  plane: ReturnType<typeof lowOrbitPlane>,
  world: FlightWorld,
  day: number,
  seconds: number,
  look: OrbitLook,
) {
  const angle = (2 * Math.PI * seconds) / orbitPeriod - orbitDip;
  const radial = add3(scale3(plane.dawn, Math.cos(angle)), scale3(plane.light, Math.sin(angle)));
  const along = cross3(plane.normal, radial);
  const { latitude, longitude } = earthCoordinates(radial, day);
  const geocentric = (latitude * Math.PI) / 180;
  const horizontal = orbitRadius * Math.cos(geocentric),
    z = orbitRadius * Math.sin(geocentric);
  let phi = geocentric;
  for (let i = 0; i < 4; i++) {
    const n = WGS84_A_METERS / Math.sqrt(1 - WGS84_ECCENTRICITY_SQ * Math.sin(phi) ** 2);
    phi = Math.atan2(z + WGS84_ECCENTRICITY_SQ * n * Math.sin(phi), horizontal);
  }
  const n = WGS84_A_METERS / Math.sqrt(1 - WGS84_ECCENTRICITY_SQ * Math.sin(phi) ** 2);
  const altitudeKm = (horizontal / Math.cos(phi) - n) / 1000;
  const back =
    look === 'ground'
      ? radial
      : add3(
          scale3(radial, Math.sin(orbitDip)),
          scale3(along, (look === 'aft' ? 1 : -1) * Math.cos(orbitDip)),
        );
  const right = scale3(plane.normal, look === 'aft' ? 1 : -1);
  const position = add3(world.earth.position, scale3(radial, orbitRadius / AU_METERS));
  const pose: ObserverPose = {
    eye: position,
    front: back,
    right,
    up: cross3(back, right),
    distance: (altitudeKm * 1000) / AU_METERS,
    focalScale: 1,
  };
  return { pose, altitudeKm, latitude: (phi * 180) / Math.PI, longitude };
}
