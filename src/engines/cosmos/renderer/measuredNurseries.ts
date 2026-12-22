import { DEG_TO_RAD, LIGHT_YEAR_METERS, PARSEC_METERS } from '../physics/constants';
import { dot3, scale3, sub3, add3, cross3, normalize3 } from '../physics/ephemeris';
import { dr21SiteRadiusLy, dr21ParallaxMas, dr21RadiusArcmin } from './dr21Ridge';
import type { Vec3 } from '../types';
import { equatorialToFlight, galacticBodies, auPerLightYear } from './planetFlight';

// Named star-forming sites from Reid et al. 2019, Table 1, J2000 RA/Dec in
// degrees, trigonometric parallax in mas. Only positions are observational.
const catalogue: readonly (readonly [string, number, number, number])[] = [
  ['W49N', 287.55588, 9.10356, 0.09],
  ['W51IRS2', 290.91593, 14.51804, 0.195],
  ['ON1', 302.53779, 31.52665, 0.406],
  ['ON2N', 305.43338, 37.44374, 0.261],
  ['IRAS20126+4104', 303.60863, 41.22575, 0.645],
  ['DR20', 309.254, 41.58214, 0.687],
  ['DR21A', 309.7583, 42.41647, dr21ParallaxMas],
  ['W75N', 309.65177, 42.62633, 0.772],
  ['NGC7538', 348.439, 61.4696, 0.378],
  ['L1287', 9.1973, 63.48393, 1.077],
  ['NGC281', 13.10292, 56.56404, 0.355],
  ['W3OH', 36.76591, 61.87367, 0.512],
  ['AFGL5142', 82.70007, 33.79849, 0.467],
  ['S252', 92.22227, 21.64142, 0.476],
  ['S255', 93.22504, 17.98978, 0.601],
  ['Orion', 83.81583, -5.38725, 2.421],
];
const galaxy = galacticBodies['milky-way'];
export const measuredNurseries = catalogue.map(([name, ra, dec, parallax]) => {
  const lon = ra * DEG_TO_RAD,
    lat = dec * DEG_TO_RAD;
  const direction = equatorialToFlight([
    Math.cos(lat) * Math.cos(lon),
    Math.cos(lat) * Math.sin(lon),
    Math.sin(lat),
  ]);
  const distanceLy = (1000 * PARSEC_METERS) / (parallax * LIGHT_YEAR_METERS);
  const position = scale3(direction, distanceLy * auPerLightYear);
  const offset = sub3(position, galaxy.position);
  const center: Vec3 = [
    dot3(offset, galaxy.basis[0]) / galaxy.radius,
    dot3(offset, galaxy.basis[1]) / galaxy.radius,
    dot3(offset, galaxy.basis[2]) / galaxy.radius,
  ];
  const seed = Math.round(ra * 97013);
  return {
    name,
    position,
    center,
    offset,
    distanceLy,
    seed,
    radius: (name === 'DR21A' ? dr21SiteRadiusLy : 11 + (seed % 27)) / galaxy.galaxy.radiusLy,
  };
});
export const cygnusNursery = measuredNurseries.find((site) => site.name === 'DR21A')!;
export const localArmView = {
  // Centre between the Sun and Cygnus so that both are visible in portrait.
  offset: add3(scale3(galaxy.position, -1), scale3(cygnusNursery.position, 0.5)),
  distance: 20_000 * auPerLightYear,
};

// Tangent frame of the Cygnus sky in galaxy coordinates. The measured ridge
// runs roughly north-south. Its folds along the line of sight are synthetic.
const away = normalize3(cygnusNursery.position);
const east = normalize3(cross3(equatorialToFlight([0, 0, 1]), away));
const toDisk = (v: Vec3): Vec3 => [dot3(v, galaxy.basis[0]), dot3(v, galaxy.basis[1]), dot3(v, galaxy.basis[2])];
export const ridgeAxes = [toDisk(east), toDisk(cross3(away, east)), toDisk(away)] as const;
// Illuminating association in the southern DR21 core (Fig. 1a), roughly
// 5.4 arcminutes south of DR21A. Its line-of-sight depth is illustrative.
export const ridgeLamp = add3(scale3(ridgeAxes[1], -5.4 / dr21RadiusArcmin), scale3(ridgeAxes[2], -0.08));
export const dr21OverviewDistance = 3 * dr21SiteRadiusLy * auPerLightYear;
