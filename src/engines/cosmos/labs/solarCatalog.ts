import type { CatalogBodyEntry, CatalogSnapshot } from '../types';
import { COSMOS_CATALOG, COSMOS_CATALOG_VERSION } from '../physics/catalog';
import {
  AU_METERS, DE440_MU_SUN_M3_PER_S2, KM_TO_M, SECONDS_PER_DAY, convertKm3PerS2ToM3PerS2,
} from '../physics/constants';
import { PLANET_NAMES } from './planets';
import { HALLEY_DATA, HALLEY_RADIUS_M } from './comet';

export const SOLAR_CATALOG_VERSION = '1.0.0';
export const GM_SOURCE = 'https://naif.jpl.nasa.gov/pub/naif/generic_kernels/pck/gm_de440.tpc';
export const SHAPE_SOURCE = 'https://naif.jpl.nasa.gov/pub/naif/generic_kernels/pck/pck00011.tpc';
export const SATELLITE_ORBIT_SOURCE = 'https://ssd.jpl.nasa.gov/sats/elem/';
export const PLANET_ORBIT_SOURCE = 'https://ssd.jpl.nasa.gov/planets/approx_pos.html';
export const BELT_SOURCE = 'https://science.nasa.gov/mission/dawn/faq/';
export const CERES_ORBIT_SOURCE = 'https://ssd-api.jpl.nasa.gov/sbdb.api?sstr=1&full-prec=true';
export const PLUTO_ORBIT_SOURCE = 'https://ssd-api.jpl.nasa.gov/sbdb.api?sstr=134340&full-prec=true';

type ProvenanceInput = [number, string, string, string, number, [number, number, number], number];
/** Identifiant NAIF, clé, nom, parent orbital, GM km³/s², demi-axes km, rotation IAU °/jour (terme séculaire). */
const physicalInputs: readonly ProvenanceInput[] = [
  [199, 'mercury', PLANET_NAMES.mercury, 'sun', 22031.8685514, [2440.53, 2440.53, 2438.26], 6.1385108],
  [299, 'venus', PLANET_NAMES.venus, 'sun', 324858.592, [6051.8, 6051.8, 6051.8], -1.4813688],
  [499, 'mars', PLANET_NAMES.mars, 'sun', 42828.37362069909, [3396.19, 3396.19, 3376.2], 350.891982443297],
  [599, 'jupiter', PLANET_NAMES.jupiter, 'sun', 126686531.9003704, [71492, 71492, 66854], 870.536],
  [699, 'saturn', PLANET_NAMES.saturn, 'sun', 37931206.23436167, [60268, 60268, 54364], 810.7939024],
  [799, 'uranus', PLANET_NAMES.uranus, 'sun', 5793951.256527211, [25559, 25559, 24973], -501.1600928],
  [899, 'neptune', PLANET_NAMES.neptune, 'sun', 6835103.145462294, [24764, 24764, 24341], 541.1397757],
  [999, 'pluto', 'Pluton', 'sun', 869.6138177608748, [1188.3, 1188.3, 1188.3], 56.3625225],
  [2000001, 'ceres', 'Cérès', 'sun', 62.628888644409933, [487.3, 487.3, 446], 952.1532],
  [401, 'phobos', 'Phobos', 'mars', 0.0007087546066894452, [13, 11.4, 9.1], 1128.84475928],
  [402, 'deimos', 'Déimos', 'mars', 0.00009615569648120313, [7.8, 6, 5.1], 285.16188899],
  [501, 'io', 'Io', 'jupiter', 5959.915466180539, [1829.4, 1819.4, 1815.7], 203.4889538],
  [502, 'europa', 'Europe', 'jupiter', 3202.712099607295, [1562.6, 1560.3, 1559.5], 101.3747235],
  [503, 'ganymede', 'Ganymède', 'jupiter', 9887.832752719638, [2631.2, 2631.2, 2631.2], 50.3176081],
  [504, 'callisto', 'Callisto', 'jupiter', 7179.283402579837, [2410.3, 2410.3, 2410.3], 21.5710715],
  [602, 'enceladus', 'Encelade', 'saturn', 7.210366688598896, [256.6, 251.4, 248.3], 262.7318996],
  [606, 'titan', 'Titan', 'saturn', 8978.137095521046, [2575.15, 2574.78, 2574.47], 22.5769768],
  [801, 'triton', 'Triton', 'neptune', 1428.495462910464, [1352.6, 1352.6, 1352.6], -61.2572637],
];

const additionalBodies = physicalInputs.map(([naifId, id, nameFr, parentId, gm, [a, b, c], spinDegDay]): CatalogBodyEntry => Object.freeze({
  id, naifId, nameFr, parentId, kind: 'individual', isSystemBarycenterMu: false,
  muOriginalValue: gm,
  muOriginalUnit: 'km3/s2',
  muM3PerS2: convertKm3PerS2ToM3PerS2(gm),
  meanRadiusM: Math.cbrt(a * b * c) * KM_TO_M,
  equatorialRadiusM: a * KM_TO_M,
  polarRadiusM: c * KM_TO_M,
  rotationPeriodSec: 360 / Math.abs(spinDegDay) * SECONDS_PER_DAY,
  provenance: Object.freeze({
    source: 'JPL NAIF gm_de440.tpc / pck00011.tpc',
    version: 'DE440 / PCK 00011',
    epoch: 'J2000.0 pour la vitesse angulaire séculaire',
    originalUnit: 'km³/s², km, °/jour',
    url: GM_SOURCE,
    notes: 'Rayon volumique de l’ellipsoïde. Période calculée à partir de la vitesse angulaire séculaire IAU.',
  }),
}));

const halley: CatalogBodyEntry = Object.freeze({
  id: 'halley', nameFr: '1P/Halley', parentId: 'sun', kind: 'tracer',
  isSystemBarycenterMu: false, muOriginalValue: 0, muOriginalUnit: 'km3/s2', muM3PerS2: 0, meanRadiusM: HALLEY_RADIUS_M,
  provenance: Object.freeze({
    source: 'JPL Horizons', version: HALLEY_DATA.version, originalUnit: 'km', url: HALLEY_DATA.source,
    notes: 'Rayon de référence du noyau. Le GM de Halley est absent de la solution et pris à zéro pour son rôle de traceur.',
  }),
});

// Le catalogue étendu de l’atelier versionne ses ajouts séparément du monde
// Terre–Lune afin de conserver la compatibilité des branches sauvegardées.
export const WORKSHOP_SOLAR_CATALOG: CatalogSnapshot = Object.freeze({
  catalogId: 'solar-workshop-catalog',
  version: SOLAR_CATALOG_VERSION,
  bodies: Object.freeze({
    sun: Object.freeze({ ...COSMOS_CATALOG.bodies.sun, parentId: null }),
    earth: Object.freeze({ ...COSMOS_CATALOG.bodies.earth, parentId: 'sun' }),
    moon: Object.freeze({ ...COSMOS_CATALOG.bodies.moon, parentId: 'earth' }),
    ...Object.fromEntries(additionalBodies.map(body => [body.id, body])),
    halley,
  }),
});
export const SOLAR_CATALOG_BASE = COSMOS_CATALOG_VERSION;

export { PLANET_IDS } from './planets';
export const DWARF_IDS = ['ceres', 'pluto'] as const;
export const MOON_IDS = ['moon', 'phobos', 'deimos', 'io', 'europa', 'ganymede', 'callisto', 'enceladus', 'titan', 'triton'] as const;

const HELIOCENTRIC_AU: Readonly<Record<string, number>> = Object.freeze({
  mercury: 0.38709927, venus: 0.72333566, earth: 1.00000261, mars: 1.52371034,
  jupiter: 5.202887, saturn: 9.53667594, uranus: 19.18916464, neptune: 30.06992276,
  // SBDB 134340 solution 1 (JD 2457588.5 TDB) and 1 solution 48 (JD 2461200.5 TDB).
  pluto: 39.58862938517124, ceres: 2.765552595034094,
});

const SATELLITE_KM: Readonly<Record<string, number>> = Object.freeze({
  moon: 384400, phobos: 9375, deimos: 23457, io: 421800, europa: 671100,
  ganymede: 1070400, callisto: 1882700, enceladus: 238400, titan: 1221900, triton: 354800,
});

export function orbitOf(id: string) {
  if (Object.hasOwn(HELIOCENTRIC_AU, id)) {
    return { radius: HELIOCENTRIC_AU[id], unit: 'UA', primaryId: 'sun' } as const;
  }
  if (Object.hasOwn(SATELLITE_KM, id)) {
    return { radius: SATELLITE_KM[id], unit: 'km', primaryId: WORKSHOP_SOLAR_CATALOG.bodies[id].parentId! } as const;
  }
  return undefined;
}

export function circularOrbitalMotion(radiusM: number, primaryMu = DE440_MU_SUN_M3_PER_S2) {
  const speedMPerS = Math.sqrt(primaryMu / radiusM);
  return { speedMPerS, periodSec: 2 * Math.PI * radiusM / speedMPerS };
}

export const BELT = Object.freeze({ innerAU: 2.2, outerAU: 3.2, seed: 440 });
export const JUPITER_RESONANCE_SOURCE = 'https://science.nasa.gov/learn/basics-of-space-flight/chapter1-3/';
export const JUPITER_RESONANCES = Object.freeze([3, 2].map(n => Object.freeze({
  name: `${n}:1`,
  au: HELIOCENTRIC_AU.jupiter / n ** (2 / 3),
})));

export function beltParticlePosition(radiusAU: number, angleRad: number, elapsedSec: number): [number, number] {
  const { periodSec } = circularOrbitalMotion(radiusAU * AU_METERS);
  const theta = angleRad + elapsedSec / periodSec * (2 * Math.PI);
  return [radiusAU * Math.cos(theta), radiusAU * Math.sin(theta)];
}

export const BELT_TRACERS = Object.freeze(Array.from({ length: 96 }, (_, i) => {
  const radiusSample = ((Math.imul(i + BELT.seed, 16807) ^ Math.imul(i, 1327141537)) >>> 0) / 2 ** 32;
  const radiusAU = BELT.innerAU + (BELT.outerAU - BELT.innerAU) * radiusSample;
  return Object.freeze({ radiusAU, angleRad: 2 * Math.PI * i * (Math.sqrt(5) - 1) / 2 });
}));
