/**
 * Catalogue astronomique immuable et versionné de l'Observatoire cosmique.
 *
 * Distingue strictement :
 * - les corps individuels (`kind: 'individual'`, `isSystemBarycenterMu: false`)
 * - les barycentres de système (`kind: 'barycenter'`, `isSystemBarycenterMu: true`)
 * afin d'interdire tout double comptage gravitationnel lorsqu'une planète et ses lunes
 * sont résolues simultanément.
 */

import type { BodyId, CatalogBodyEntry, CatalogSnapshot } from '../types';
import {
  convertKm3PerS2ToM3PerS2,
  DE440_MU_EARTH_M3_PER_S2,
  DE440_MU_EARTH_MOON_BARYCENTER_M3_PER_S2,
  DE440_MU_MOON_M3_PER_S2,
  DE440_MU_SUN_M3_PER_S2,
  DEG_TO_RAD,
  EARTH_MEAN_RADIUS_M,
  MOON_MEAN_RADIUS_M,
  SUN_NOMINAL_RADIUS_M,
  WGS84_A_METERS,
  WGS84_FLATTENING,
} from './constants';

export const COSMOS_CATALOG_ID = 'cosmos-catalog';
export const COSMOS_CATALOG_VERSION = '1.1.0';

function freezeEntry(entry: CatalogBodyEntry): CatalogBodyEntry {
  return Object.freeze({
    ...entry,
    rotationModel: entry.rotationModel
      ? Object.freeze({
          ...entry.rotationModel,
          librationBoundsDeg: entry.rotationModel.librationBoundsDeg
            ? Object.freeze({ ...entry.rotationModel.librationBoundsDeg })
            : undefined,
        })
      : undefined,
    provenance: Object.freeze({ ...entry.provenance }),
  });
}

// Exemple d'entrée JPL publiée en km³/s² convertie une fois en SI (× 10^9) :
// Lune DE440 : 4902.800118 km³/s² -> 4.902800118e12 m³/s².
const MOON_MU_KM3_PER_S2 = 4902.800118;
const EARTH_MU_KM3_PER_S2 = 398600.435507;
const SUN_MU_KM3_PER_S2 = 132712440041.279419;

const RAW_ENTRIES: readonly CatalogBodyEntry[] = [
  freezeEntry({
    id: 'sun',
    nameFr: 'Soleil',
    naifId: 10,
    kind: 'individual',
    parentId: 'solar-system-barycenter',
    muM3PerS2: DE440_MU_SUN_M3_PER_S2,
    isSystemBarycenterMu: false,
    muOriginalValue: SUN_MU_KM3_PER_S2,
    muOriginalUnit: 'km3/s2',
    meanRadiusM: SUN_NOMINAL_RADIUS_M,
    equatorialRadiusM: SUN_NOMINAL_RADIUS_M,
    polarRadiusM: SUN_NOMINAL_RADIUS_M,
    rotationPeriodSec: 25.38 * 86_400,
    obliquityRad: 7.25 * DEG_TO_RAD,
    provenance: {
      source: 'JPL DE440 / IAU 2015 Resolution B3',
      version: 'DE440',
      epoch: 'J2000.0 TDB',
      originalUnit: 'km3/s2 (converted by 10^9 to m3/s2)',
      url: 'https://ssd.jpl.nasa.gov/astro_par.html',
    },
  }),
  freezeEntry({
    id: 'earth',
    nameFr: 'Terre',
    naifId: 399,
    kind: 'individual',
    parentId: 'earth-moon-barycenter',
    muM3PerS2: DE440_MU_EARTH_M3_PER_S2,
    isSystemBarycenterMu: false,
    muOriginalValue: EARTH_MU_KM3_PER_S2,
    muOriginalUnit: 'km3/s2',
    meanRadiusM: EARTH_MEAN_RADIUS_M,
    equatorialRadiusM: WGS84_A_METERS,
    polarRadiusM: WGS84_A_METERS * (1 - WGS84_FLATTENING),
    rotationPeriodSec: 86_164.0905,
    obliquityRad: 23.4392911 * DEG_TO_RAD,
    geometricAlbedo: 0.367,
    provenance: {
      source: 'JPL DE440 / WGS84',
      version: 'DE440',
      epoch: 'J2000.0 TDB',
      originalUnit: 'km3/s2 (converted by 10^9 to m3/s2)',
      url: 'https://ssd.jpl.nasa.gov/astro_par.html',
      notes: 'μ individuel de la Terre seule (hors Lune)',
    },
  }),
  freezeEntry({
    id: 'moon',
    nameFr: 'Lune',
    naifId: 301,
    kind: 'individual',
    parentId: 'earth-moon-barycenter',
    muM3PerS2: convertKm3PerS2ToM3PerS2(MOON_MU_KM3_PER_S2),
    isSystemBarycenterMu: false,
    muOriginalValue: MOON_MU_KM3_PER_S2,
    muOriginalUnit: 'km3/s2',
    meanRadiusM: MOON_MEAN_RADIUS_M,
    equatorialRadiusM: 1_738_100,
    polarRadiusM: 1_736_000,
    rotationPeriodSec: 27.32166155 * 86_400,
    obliquityRad: 6.687 * DEG_TO_RAD,
    geometricAlbedo: 0.12,
    rotationModel: {
      id: 'iau-2015-moon-mean-earth-polar-axis',
      nameFr: 'Rotation synchrone lunaire IAU 2015 (Mean Earth / Polar Axis)',
      bodyAxesConvention:
        'Repère corps-fixe direct : +X = méridien origine (0° N, 0° E, face moyenne tournée vers la Terre), +Z = pôle Nord de rotation lunaire, +Y = +Z × +X (90° E sélénographique)',
      poleDescription:
        'Pôle Nord lunaire ICRF IAU 2015 : α₀ ≈ 269,9949° + 0,0031° T + termes E1..E13, δ₀ ≈ +66,5392° + 0,0130° T + termes E1..E13',
      initialPhaseDescription:
        'Méridien origine W(d) = 38,3213° + 13,17635815°·d − 1,4×10⁻¹²·d² + termes E1..E13 depuis J2000.0 TDB',
      librationBoundsDeg: {
        maxLongitudeDeg: 8.2,
        maxLatitudeDeg: 6.9,
        maxTotalAngleDeg: 10.0,
      },
      reference:
        'Archinal et al. (2018), Report of the IAU Working Group on Cartographic Coordinates and Rotational Elements: 2015, Cel. Mech. Dyn. Astron. 130:22',
    },
    provenance: {
      source: 'JPL DE440 / IAU',
      version: 'DE440',
      epoch: 'J2000.0 TDB',
      originalUnit: 'km3/s2 (converted by 10^9 to m3/s2)',
      uncertainty: '±0.0001 km3/s2',
      url: 'https://ssd.jpl.nasa.gov/sats/phys_par/',
    },
  }),
  freezeEntry({
    id: 'earth-moon-barycenter',
    nameFr: 'Barycentre Terre–Lune',
    naifId: 3,
    kind: 'barycenter',
    parentId: 'solar-system-barycenter',
    muM3PerS2: DE440_MU_EARTH_MOON_BARYCENTER_M3_PER_S2,
    isSystemBarycenterMu: true,
    muOriginalValue: DE440_MU_EARTH_MOON_BARYCENTER_M3_PER_S2,
    muOriginalUnit: 'm3/s2',
    meanRadiusM: 0,
    provenance: {
      source: 'JPL DE440 (Earth + Moon system barycenter)',
      version: 'DE440',
      epoch: 'J2000.0 TDB',
      originalUnit: 'm3/s2',
      notes: 'Ne jamais additionner avec earth et moon résolus simultanément',
    },
  }),
  freezeEntry({
    id: 'milky-way',
    nameFr: 'Voie lactée',
    kind: 'galaxy',
    parentId: null,
    muM3PerS2: 0,
    isSystemBarycenterMu: true,
    muOriginalValue: 0,
    muOriginalUnit: 'm3/s2',
    meanRadiusM: 50_000 * 9_460_730_472_580_800,
    provenance: {
      source: 'Modèle de référence Voie lactée (repère multi-échelles Jalon 1)',
      version: '1.0',
      originalUnit: 'm',
      notes: 'Repère provisoire pour la navigation multi-échelles du Jalon 1',
    },
  }),
  freezeEntry({
    id: 'm31',
    nameFr: 'Galaxie d’Andromède (M31)',
    kind: 'galaxy',
    parentId: null,
    muM3PerS2: 0,
    isSystemBarycenterMu: true,
    muOriginalValue: 0,
    muOriginalUnit: 'm3/s2',
    meanRadiusM: 76_000 * 9_460_730_472_580_800,
    provenance: {
      source: 'Distance de référence M31 (~2,54 millions d’al)',
      version: '1.0',
      originalUnit: 'm',
      notes: 'Cible extragalactique pour le test d’aller-retour multi-échelles',
    },
  }),
];

const BODIES_MAP: Record<string, CatalogBodyEntry> = {};
for (const entry of RAW_ENTRIES) {
  BODIES_MAP[entry.id] = entry;
}

/** Catalogue immuable versionné du Jalon 1. */
export const COSMOS_CATALOG: CatalogSnapshot = Object.freeze({
  catalogId: COSMOS_CATALOG_ID,
  version: COSMOS_CATALOG_VERSION,
  bodies: Object.freeze(BODIES_MAP),
});

export function getCatalogBody(bodyId: BodyId): CatalogBodyEntry | undefined {
  return COSMOS_CATALOG.bodies[bodyId];
}

/**
 * Vérifie qu'une décomposition dynamique ne mélange pas un barycentre de système
 * avec l'un de ses enfants résolus (ce qui compterait deux fois leur gravité).
 */
export function validateDynamicBodyList(
  bodyIds: readonly BodyId[],
): { readonly ok: true } | { readonly ok: false; readonly reason: string } {
  const active = new Set<string>(bodyIds);
  for (const id of bodyIds) {
    const entry = COSMOS_CATALOG.bodies[id];
    if (!entry) {
      return { ok: false, reason: `Corps inconnu dans le catalogue : "${id}"` };
    }
    if (entry.parentId && active.has(entry.parentId)) {
      const parent = COSMOS_CATALOG.bodies[entry.parentId];
      if (parent && parent.isSystemBarycenterMu) {
        return {
          ok: false,
          reason: `Double comptage gravitationnel interdit : "${id}" et son barycentre de système "${parent.id}" ne peuvent pas être actifs simultanément.`,
        };
      }
    }
  }
  return { ok: true };
}

/** Contrôle d'intégrité d'import : vérifie la cohérence exacte avec les constantes DE440. */
export function verifyCatalogImportIntegrity(): boolean {
  const sun = COSMOS_CATALOG.bodies.sun;
  const earth = COSMOS_CATALOG.bodies.earth;
  const moon = COSMOS_CATALOG.bodies.moon;
  return (
    sun.muM3PerS2 === DE440_MU_SUN_M3_PER_S2 &&
    earth.muM3PerS2 === DE440_MU_EARTH_M3_PER_S2 &&
    moon.muM3PerS2 === DE440_MU_MOON_M3_PER_S2 &&
    Math.abs(convertKm3PerS2ToM3PerS2(moon.muOriginalValue) - moon.muM3PerS2) === 0
  );
}
