import { AU_METERS, PARSEC_METERS } from '../physics/constants';
import { add3, cross3, dot3, norm3, normalize3, scale3, sub3 } from '../physics/ephemeris';
import type { Vec3 } from '../types';
import { galacticBodies, type ObserverPose } from './planetFlight';

const galaxy = galacticBodies['milky-way'];
const auPerPc = PARSEC_METERS / AU_METERS;
export const diskRadiusPc = galaxy.radius / auPerPc;
const normal = galaxy.basis[2];
export const solarRadiusPc = norm3(galaxy.position) / auPerPc;
export const diskHeights = [300, 900] as const;
export const radialLengths = [2600, 3600] as const;
// Jurić et al. (2008), SDSS stellar counts. The 12% normalization compares
// mid-plane space densities at the Sun. Profiles here have unit column mass.
export function thickColumnFraction(radiusPc: number) {
  const ratio =
    ((0.12 * diskHeights[1]) / diskHeights[0]) *
    Math.exp((radiusPc - solarRadiusPc) * (1 / radialLengths[0] - 1 / radialLengths[1]));
  return ratio / (1 + ratio);
}
export const diskHeightPc = (eye: Vec3) => dot3(sub3(eye, galaxy.position), normal) / auPerPc;
const centerward = normalize3(sub3(galaxy.position, scale3(normal, dot3(galaxy.position, normal))));
export type DiskBearing = 'centre' | 'anticentre' | 'plan';
export function diskCrossing(height: number, bearing: DiskBearing): ObserverPose {
  const pc = Math.min(3000, Math.max(-3000, height));
  // Follow a vertical line one parsec toward the centre from the Sun, clear of its photosphere.
  const eye = add3(scale3(centerward, auPerPc), scale3(normal, (pc - diskHeightPc([0, 0, 0])) * auPerPc));
  const down = pc < 0 ? 1 : -1;
  const sight = bearing === 'plan' ? scale3(normal, down) : scale3(centerward, bearing === 'centre' ? 1 : -1);
  const up = bearing === 'plan' ? centerward : normal;
  const front = scale3(sight, -1),
    right = normalize3(cross3(up, front));
  return { eye, front, right, up: cross3(front, right), distance: auPerPc, focalScale: 1 };
}
