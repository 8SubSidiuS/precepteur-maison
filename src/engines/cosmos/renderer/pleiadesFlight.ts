import { add3, cross3, dot3, normalize3, scale3, sub3 } from '../physics/ephemeris';
import { equatorialToEcliptic } from '../physics/frames';
import { PARSEC_METERS, AU_METERS } from '../physics/constants';
import type { Vec3 } from '../types';
import type { ObserverPose } from './planetFlight';
import { pleiadesLamps } from './pleiadesStars';

const pc = PARSEC_METERS / AU_METERS;
const alcyone = pleiadesLamps.find((s) => s.hip === 17702)!.position;
const merope = pleiadesLamps.find((s) => s.hip === 17608)!.position;
// Local orthonormal axes, increasing RA, north, and distance from the Sun.
const away = normalize3(alcyone);
const east = normalize3(cross3(equatorialToEcliptic([0, 0, 1]), away));
const north = cross3(away, east);
export const toClusterAxes = (v: Vec3): Vec3 => [dot3(v, east), dot3(v, north), dot3(v, away)];
export const clusterEye = (eye: Vec3) => toClusterAxes(sub3(scale3(eye, 1 / pc), alcyone));
export const lamps = pleiadesLamps.map((s) => ({
  name: s.name,
  position: toClusterAxes(sub3(s.position, alcyone)),
  // Visual flux in units of a zero-magnitude star observed at one parsec.
  power: 10 ** (-0.4 * s.v) * dot3(s.position, s.position),
}));
export const pleiadesWaypoint = {
  id: 'pleiades' as const,
  name: 'Les Pléiades (M45)',
  position: scale3(alcyone, pc),
  radius: 5 * pc,
  standOff: 8 * pc,
  solid: false,
};
export type ClusterView = 'front' | 'side' | 'merope';
export function clusterPose(view: ClusterView): ObserverPose {
  const centre = view === 'merope' ? merope : alcyone;
  const front = view === 'side' ? normalize3(add3(east, scale3(away, -0.25))) : scale3(away, -1);
  const right = normalize3(cross3(north, front));
  const distance = pc * (view === 'merope' ? 1.7 : view === 'side' ? 7.5 : 8);
  return {
    eye: add3(scale3(centre, pc), scale3(front, distance)),
    front,
    right,
    up: cross3(front, right),
    distance,
    focalScale: 1,
  };
}
