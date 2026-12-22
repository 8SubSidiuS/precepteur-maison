import { computeDiscOverlapObscuration } from '../physics/eclipses';
import { cross3, dot3, norm3, normalize3 } from '../physics/ephemeris';
import type { Vec3 } from '../types';

// An orthographic projection of the occulting spheroid onto the plane normal
// to the sunlight. Units are radii of the receiving body. For an oblate caster
// the penumbra uses the local circular approximation to its projected limb.
export interface FlightBlocker {
  center: Vec3;
  radius: number;
  minor: number;
  east: Vec3;
  north: Vec3;
}
export function flightBlocker(
  center: Vec3,
  radius: number,
  sun: Vec3,
  pole: Vec3 = [0, 0, 1],
  polar = 1,
): FlightBlocker | null {
  const along = dot3(center, sun);
  if (along < -1 || norm3(cross3(center, sun)) > radius + 1.1 + Math.max(0, along) * 0.002) return null;
  let axis = cross3(pole, sun);
  if (norm3(axis) < 1e-7) axis = cross3(Math.abs(sun[0]) < 0.8 ? [1, 0, 0] : [0, 1, 0], sun);
  const east = normalize3(axis);
  const tilt = dot3(pole, sun);
  return {
    center,
    radius,
    minor: Math.sqrt(polar * polar + (1 - polar * polar) * tilt * tilt),
    east,
    north: cross3(sun, east),
  };
}
export function directLight(
  blockers: FlightBlocker[],
  sun: Vec3,
  angularRadius: number,
  x: number,
  y: number,
  z: number,
) {
  let light = 1;
  for (const b of blockers) {
    const dx = b.center[0] - x,
      dy = b.center[1] - y,
      dz = b.center[2] - z;
    const along = dx * sun[0] + dy * sun[1] + dz * sun[2];
    if (along <= 0) continue;
    const u = dx * b.east[0] + dy * b.east[1] + dz * b.east[2],
      v = dx * b.north[0] + dy * b.north[1] + dz * b.north[2];
    const impact = Math.hypot(u, v / b.minor);
    light *= 1 - computeDiscOverlapObscuration(along * angularRadius, b.radius, impact);
  }
  return light;
}
