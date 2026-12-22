import { add3, cross3, dot3, norm3, normalize3, scale3, sub3 } from '../physics/ephemeris';
import { flareAzimuth, horizonAu } from '../physics/schwarzschild';
import type { Vec3 } from '../types';
import { galacticBodies, type ObserverPose } from './planetFlight';

const galaxy = galacticBodies['milky-way'];
export const sgrTarget = 'sgr-a' as const;
export const sgrWaypoint = {
  id: sgrTarget,
  name: 'Sagittarius A*',
  position: galaxy.position,
  radius: horizonAu,
  standOff: 18 * horizonAu,
  solid: true,
};
export const toNucleus = (v: Vec3): Vec3 => [
  dot3(v, galaxy.basis[0]),
  dot3(v, galaxy.basis[1]),
  dot3(v, galaxy.basis[2]),
];
export const fromNucleus = (v: Vec3): Vec3 =>
  add3(scale3(galaxy.basis[0], v[0]), add3(scale3(galaxy.basis[1], v[1]), scale3(galaxy.basis[2], v[2])));
export function nuclearEye(eye: Vec3) {
  return scale3(toNucleus(sub3(eye, galaxy.position)), 1 / horizonAu);
}
export function nuclearPose(radius = 27, elevation = 13, bearing = 0): ObserverPose {
  const e = (elevation * Math.PI) / 180,
    az = (bearing * Math.PI) / 180;
  const front = normalize3(
    fromNucleus([Math.cos(e) * Math.cos(az), Math.cos(e) * Math.sin(az), Math.sin(e)]),
  );
  const right = normalize3(fromNucleus([-Math.sin(az), Math.cos(az), 0]));
  return {
    eye: add3(galaxy.position, scale3(front, radius * horizonAu)),
    front,
    right,
    up: cross3(front, right),
    distance: radius * horizonAu,
    focalScale: 1,
  };
}
export function nuclearLocation(eye: Vec3) {
  const v = nuclearEye(eye),
    radius = norm3(v);
  return {
    radius,
    elevation: (Math.asin(v[2] / radius) * 180) / Math.PI,
    bearing: (Math.atan2(v[1], v[0]) * 180) / Math.PI,
  };
}

// Aim the telescope along the arriving geodesic. A secondary image reaches the
// observer from the opposite side of the plane defined by observer, source and centre.
export function aimFlareImage(pose: ObserverPose, angle: number, secondary: boolean): ObserverPose {
  const eye = nuclearEye(pose.eye),
    radius = norm3(eye),
    radial = scale3(eye, 1 / radius);
  const source: Vec3 = [Math.cos(flareAzimuth), Math.sin(flareAzimuth), 0];
  let tangent = sub3(source, scale3(radial, dot3(radial, source)));
  if (norm3(tangent) < 1e-7) tangent = cross3([0, 0, 1], radial);
  const front = normalize3(
    fromNucleus(
      add3(
        scale3(radial, Math.cos(angle)),
        scale3(normalize3(tangent), (secondary ? 1 : -1) * Math.sin(angle)),
      ),
    ),
  );
  const horizontal = cross3(pose.up, front);
  const right = norm3(horizontal) > 1e-7 ? normalize3(horizontal) : normalize3(cross3(pose.right, front));
  return {
    ...pose,
    front,
    right,
    up: cross3(front, right),
    focalScale: Math.max(3, Math.min(10, radius / 4)),
  };
}
