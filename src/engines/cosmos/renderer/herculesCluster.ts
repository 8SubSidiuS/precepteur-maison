import { seededAtlasRandom } from '../galaxies/atlas-populations';
import { DEG_TO_RAD } from '../physics/constants';
import { dot3, scale3, sub3 } from '../physics/ephemeris';
import type { Vec3 } from '../types';
import { auPerLightYear, equatorialToFlight, galacticBodies } from './planetFlight';

// Hubble's M13 compass and scale (J2000). Distances below are in light-years.
// The location and approximate diameter are observed. Individual stars are tracers.
const ra = (16 + 41 / 60 + 41.63 / 3600) * 15 * DEG_TO_RAD;
const dec = (36 + 27 / 60 + 40.8 / 3600) * DEG_TO_RAD;
const body = galacticBodies['milky-way'];
const direction = equatorialToFlight([Math.cos(ra) * Math.cos(dec), Math.sin(ra) * Math.cos(dec), Math.sin(dec)]);
const offset = sub3(scale3(direction, 25_000 * auPerLightYear), body.position);
const center = scale3(
  [dot3(offset, body.basis[0]), dot3(offset, body.basis[1]), dot3(offset, body.basis[2])],
  1 / body.radius,
);
export const herculesCluster = { offset, center, radiusLy: 75, scaleLy: 10 };

export interface ClusterStar {
  position: Vec3;
  luminosity: number;
  color: Vec3;
}
let catalogue: ClusterStar[] | undefined;
/** Isotropic, truncated Plummer sphere. Invert its cumulative 3-D mass profile
 * before projecting; the same member always appears on the same orbit-camera ray. */
export function herculesMembers(): readonly ClusterStar[] {
  if (catalogue) return catalogue;
  const { radiusLy, scaleLy } = herculesCluster;
  const maxMass = (1 + (scaleLy / radiusLy) ** 2) ** -1.5;
  const rng = seededAtlasRandom(6205);
  const turnoff: Vec3 = [0.92, 0.9, 0.84],
    giant: Vec3 = [1, 0.53, 0.26],
    cool: Vec3 = [1, 0.77, 0.52],
    hot: Vec3 = [0.53, 0.74, 1];
  catalogue = Array.from({ length: 18_000 }, () => {
    const r = scaleLy / Math.sqrt((rng() * maxMass) ** (-2 / 3) - 1) / body.galaxy.radiusLy;
    const z = rng() * 2 - 1,
      phi = rng() * 2 * Math.PI,
      xy = r * Math.sqrt(1 - z * z);
    const position: Vec3 = [center[0] + xy * Math.cos(phi), center[1] + xy * Math.sin(phi), center[2] + r * z];
    const type = rng(),
      magnitude = rng();
    const color = type < 0.025 ? giant : type < 0.045 ? hot : type < 0.38 ? cool : turnoff;
    const luminosity = type < 0.045 ? 1.8 + 5.5 * magnitude ** 3 : 0.025 + 0.72 * magnitude ** 4;
    return { position, color, luminosity };
  });
  return catalogue;
}
