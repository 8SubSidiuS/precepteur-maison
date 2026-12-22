/**
 * Constantes physiques de référence, facteurs de conversion SI et registre de paramètres.
 *
 * Module pur TypeScript (zéro dépendance DOM).
 * Sépare explicitement :
 * - les constantes de conversion exactes (UA, c, km³ -> m³),
 * - les mesures fondamentales avec incertitude (G0 CODATA 2022),
 * - les paramètres astrodynamiques de catalogue (JPL DE440),
 * - les multiplicateurs de scénario (s_G, s_i) via le registre unique.
 */

import observerCities from './data/observer-cities.json';
import type { ObserverSite, ParameterRegistryEntry } from '../types';

// ---------------------------------------------------------------------------
// 1. Constantes de conversion exactes (IAU / SI)
// ---------------------------------------------------------------------------

/** Unité astronomique exacte (IAU 2012 Résolution B2), en mètres. */
export const AU_METERS = 149_597_870_700;

/** Vitesse de la lumière exacte dans le vide (SI), en m/s. */
export const SPEED_OF_LIGHT_M_PER_S = 299_792_458;

/** Réserve commune aux observations et événements Terre–Lune, pour le trajet Soleil–Lune–Terre. */
export const LIGHT_TIME_SAFETY_MARGIN_SEC = 600;

/** Durée exacte d'un jour julien en secondes SI. */
export const SECONDS_PER_DAY = 86_400;
export const EARTH_ROTATION_RATE_RAD_PER_S = 7.292115e-5;

/** Durée exacte d'une année julienne (365,25 j) en secondes SI. */
export const JULIAN_YEAR_SECONDS = 365.25 * SECONDS_PER_DAY;

/** Année-lumière exacte (c × 365,25 j), en mètres. */
export const LIGHT_YEAR_METERS = SPEED_OF_LIGHT_M_PER_S * JULIAN_YEAR_SECONDS;

/** Parsec (648 000 / π UA), en mètres. */
export const PARSEC_METERS = (648_000 / Math.PI) * AU_METERS;

/** Facteur exact km -> m. */
export const KM_TO_M = 1_000;

/** Facteur exact km³/s² -> m³/s² (10^9). */
export const KM3_PER_S2_TO_M3_PER_S2 = 1e9;

export const DEG_TO_RAD = Math.PI / 180;
export const RAD_TO_DEG = 180 / Math.PI;

/** Époque J2000.0 TDB en Jour Julien. */
export const J2000_JD_TDB = 2_451_545.0;

/** Timestamp Unix (ms) correspondant à 2000-01-01T12:00:00Z (utile pour conversions UTC). */
export const J2000_UNIX_MS = Date.UTC(2000, 0, 1, 12, 0, 0, 0);

/** Convertit un paramètre gravitationnel JPL exprimé en km³/s² vers le SI (m³/s²). */
export function convertKm3PerS2ToM3PerS2(muKm3PerS2: number): number {
  return muKm3PerS2 * KM3_PER_S2_TO_M3_PER_S2;
}

// ---------------------------------------------------------------------------
// 2. Constante gravitationnelle mesurée (CODATA 2022) & relations s_G / s_i
// ---------------------------------------------------------------------------

/**
 * Constante gravitationnelle de référence G0 (CODATA 2022), en m³ kg⁻¹ s⁻².
 * Incertitude relative publiée : 2,2 × 10⁻⁵.
 */
export const G0_M3_PER_KG_S2 = 6.67430e-11;

/**
 * Calcule la constante gravitationnelle effective `G_eff = s_G * G0`.
 * Ne modifie jamais les masses inertielles.
 */
export function computeEffectiveG(gravityScale: number): number {
  return gravityScale * G0_M3_PER_KG_S2;
}

/**
 * Calcule la masse inertielle `m_i = s_i * μ_{i,0} / G0` en kg.
 * Indépendante de `gravityScale` (la commande de gravité ne modifie jamais la masse inertielle).
 */
export function computeInertialMassKg(mu0M3PerS2: number, massScale: number): number {
  return (massScale * mu0M3PerS2) / G0_M3_PER_KG_S2;
}

/**
 * Calcule le paramètre gravitationnel effectif `μ_{i,eff} = s_G * s_i * μ_{i,0}` en m³/s².
 */
export function computeEffectiveMuM3PerS2(
  mu0M3PerS2: number,
  gravityScale: number,
  massScale: number,
): number {
  return gravityScale * massScale * mu0M3PerS2;
}

// ---------------------------------------------------------------------------
// 3. Paramètres astrodynamiques de référence JPL DE440 (en m³/s²)
// ---------------------------------------------------------------------------

export const DE440_MU_SUN_M3_PER_S2 = 1.32712440041279419e20;
export const DE440_MU_EARTH_M3_PER_S2 = 3.98600435507e14;
export const DE440_MU_MOON_M3_PER_S2 = 4.902800118e12;
export const DE440_MU_EARTH_MOON_BARYCENTER_M3_PER_S2 =
  DE440_MU_EARTH_M3_PER_S2 + DE440_MU_MOON_M3_PER_S2;

// ---------------------------------------------------------------------------
// 4. Ellipsoïde terrestre WGS84 & constantes lunaires/galactiques de référence
// ---------------------------------------------------------------------------

/** Demi-grand axe équatorial WGS84, en mètres. */
export const WGS84_A_METERS = 6_378_137.0;

/** Aplatissement inverse WGS84 (f = 1 / 298.257223563). */
export const WGS84_INV_FLATTENING = 298.257223563;
export const WGS84_FLATTENING = 1 / WGS84_INV_FLATTENING;
export const WGS84_ECCENTRICITY_SQ = WGS84_FLATTENING * (2 - WGS84_FLATTENING);

/** Rayon physique moyen IAU de la Lune (utilisé pour phases, vol rapproché 10 km, éclipses), en mètres. */
export const MOON_MEAN_RADIUS_M = 1_737_400;

/** Rayon physique moyen de la Terre, en mètres. */
export const EARTH_MEAN_RADIUS_M = 6_371_000;

/** Rayon solaire nominal IAU 2015, en mètres. */
export const SUN_NOMINAL_RADIUS_M = 695_700_000;

/** Luminosité solaire nominale IAU 2015 (Résolution B3), en watts. */
export const SOLAR_NOMINAL_LUMINOSITY_W = 3.828e26;

/** Irradiance solaire totale nominale à 1 UA hors atmosphère (~1361 W/m²). */
export const SOLAR_CONSTANT_1AU_WM2 =
  SOLAR_NOMINAL_LUMINOSITY_W / (4 * Math.PI * AU_METERS * AU_METERS);

/**
 * Modèle versionné d'agrandissement atmosphérique de l'ombre terrestre pour les éclipses de Lune
 * (règle de Danjon / catalogue NASA GSFC : facteur appliqué à la parallaxe horizontale lunaire).
 */
export const LUNAR_ECLIPSE_SHADOW_MODEL_VERSION = 'danjon-enlargement/2.0';
export const LUNAR_ECLIPSE_UMBRA_SCALE_FACTOR = 1.01;

/** Teinte cuivrée illustrative linéaire RGB [r, g, b] pour la Lune en totalité (réfraction terrestre). */
export const LUNAR_ECLIPSE_ILLUSTRATIVE_COPPER_RGB = Object.freeze([0.78, 0.24, 0.08] as const);

/** Mois synodique moyen (nouvelle Lune -> nouvelle Lune), en jours. */
export const MEAN_SYNODIC_MONTH_DAYS = 29.530588861;

/** Mois sidéral moyen (révolution par rapport aux étoiles), en jours. */
export const MEAN_SIDEREAL_MONTH_DAYS = 27.32166155;

/** Distance de référence du Soleil au centre galactique (Voie lactée), ~26 600 al en mètres. */
export const SUN_GALACTOCENTRIC_DISTANCE_M = 26_600 * LIGHT_YEAR_METERS;

/** Distance de référence du Système solaire à Andromède (M31), 2,54 millions d'al en mètres. */
export const M31_DISTANCE_LIGHT_YEARS = 2_540_000;
export const M31_DISTANCE_METERS = M31_DISTANCE_LIGHT_YEARS * LIGHT_YEAR_METERS;

// ---------------------------------------------------------------------------
// 5. Sites d'observation WGS84 de référence
// ---------------------------------------------------------------------------

export const OBSERVER_SITE_PARIS: ObserverSite = Object.freeze({
  id: 'paris',
  nameFr: 'Paris',
  latitudeDeg: 48.86,
  longitudeDeg: 2.35,
  altitudeMeters: 35,
  timeZone: 'Europe/Paris',
});

export const OBSERVER_SITE_LEON: ObserverSite = Object.freeze({
  id: 'leon',
  nameFr: 'León',
  latitudeDeg: 42.6,
  longitudeDeg: -5.57,
  altitudeMeters: 840,
  timeZone: 'Europe/Madrid',
});

export const OBSERVER_SITE_SYDNEY: ObserverSite = Object.freeze({
  id: 'sydney',
  nameFr: 'Sydney',
  latitudeDeg: -33.87,
  longitudeDeg: 151.21,
  altitudeMeters: 20,
  timeZone: 'Australia/Sydney',
});

export const OBSERVER_SITE_MONTREAL: ObserverSite = Object.freeze({
  id: 'montreal',
  nameFr: 'Montréal',
  latitudeDeg: 45.5,
  longitudeDeg: -73.57,
  altitudeMeters: 30,
  timeZone: 'America/Toronto',
});

export const DEFAULT_OBSERVER_SITES: readonly ObserverSite[] = Object.freeze([
  OBSERVER_SITE_PARIS,
  OBSERVER_SITE_LEON,
  OBSERVER_SITE_SYDNEY,
  OBSERVER_SITE_MONTREAL,
]);

// Offline extract of GeoNames cities15000 (CC BY 4.0). Positions are rounded to
// 0.001°, with a sea-level observing site when the ellipsoidal height is unknown.
export const WORLD_OBSERVER_SITES = observerCities.map(([id, name, country, lat, lon, zone]) => ({
  id: 'ville-' + id, nameFr: String(name), country: String(country), latitudeDeg: Number(lat),
  longitudeDeg: Number(lon), altitudeMeters: 0, timeZone: String(zone),
}));
const cityById = new Map(WORLD_OBSERVER_SITES.map(site => [site.id, site]));

/** Le site calculé reste à la même position quand on enregistre ou rouvre une variante. */
export function createAnnularAxisSite(latitudeDeg: number, longitudeDeg: number): ObserverSite {
  return {
    id: `axe-annulaire:${latitudeDeg}:${longitudeDeg}`,
    nameFr: 'l’endroit de l’anneau', latitudeDeg, longitudeDeg, altitudeMeters: 0, timeZone: 'UTC',
  };
}

export function getObserverSiteById(siteId: string): ObserverSite | undefined {
  const fixed = DEFAULT_OBSERVER_SITES.find((s) => s.id === siteId) ?? cityById.get(siteId);
  if (fixed || !siteId.startsWith('axe-annulaire:')) return fixed;
  const parts = siteId.split(':');
  if (parts.length !== 3 || !parts[1] || !parts[2]) return undefined;
  const lat = Number(parts[1]);
  const lon = Number(parts[2]);
  if (!Number.isFinite(lat) || Math.abs(lat) > 90 || !Number.isFinite(lon) || Math.abs(lon) > 180) {
    return undefined;
  }
  return createAnnularAxisSite(lat, lon);
}

// ---------------------------------------------------------------------------
// 6. Registre unique des paramètres manipulables (source unique UI + validation)
// ---------------------------------------------------------------------------

export const COSMOS_PARAMETER_REGISTRY: Readonly<Record<string, ParameterRegistryEntry>> =
  Object.freeze({
    gravityScale: Object.freeze({
      key: 'gravityScale',
      type: 'number',
      canonicalUnit: '1',
      defaultValue: 1,
      physicalMin: 0,
      physicalMax: 10,
      labMin: 0,
      labMax: 3,
      requiresBodyId: false,
      updateSemantics: 'instant-recompute',
      recomputeOutputs: ['accelerations', 'potentials', 'orbitDiagnostics'],
      labelFr: 'Intensité de la gravité (× G₀)',
    }),
    massScale: Object.freeze({
      key: 'massScale',
      type: 'number',
      canonicalUnit: '1',
      defaultValue: 1,
      physicalMin: 1e-6,
      physicalMax: 100,
      labMin: 0.1,
      labMax: 3,
      requiresBodyId: true,
      updateSemantics: 'instant-recompute',
      recomputeOutputs: ['accelerations', 'potentials', 'orbitDiagnostics'],
      labelFr: 'Multiplicateur de masse',
    }),
    earthMoonDistanceM: Object.freeze({
      key: 'earthMoonDistanceM',
      type: 'number',
      canonicalUnit: 'm',
      defaultValue: 384_400_000,
      // Strictement supérieur au contact Terre + Lune (~8,11 × 10^6 m)
      physicalMin: EARTH_MEAN_RADIUS_M + MOON_MEAN_RADIUS_M + 10_000,
      physicalMax: 2_000_000_000,
      labMin: 100_000_000,
      labMax: 800_000_000,
      requiresBodyId: false,
      updateSemantics: 'initial-condition',
      recomputeOutputs: ['positions', 'tides', 'eclipses', 'lunarObservables'],
      labelFr: 'Distance Terre–Lune',
    }),
    lunarOrbitalInclinationDeg: Object.freeze({
      key: 'lunarOrbitalInclinationDeg',
      type: 'number',
      canonicalUnit: 'deg',
      defaultValue: 0,
      physicalMin: -45,
      physicalMax: 45,
      labMin: -15,
      labMax: 15,
      requiresBodyId: false,
      updateSemantics: 'initial-condition',
      recomputeOutputs: ['positions', 'velocities', 'eclipses', 'lunarObservables'],
      labelFr: 'Inclinaison orbitale lunaire (Δ°)',
    }),
    bodyMagnification: Object.freeze({
      key: 'bodyMagnification',
      type: 'number',
      canonicalUnit: '1',
      defaultValue: 1,
      physicalMin: 1,
      physicalMax: 100,
      labMin: 1,
      labMax: 20,
      requiresBodyId: false,
      updateSemantics: 'presentation-only',
      recomputeOutputs: ['presentation'],
      labelFr: 'Grossissement visuel des astres',
    }),
  });
