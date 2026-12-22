/**
 * Géométrie physique, recherche de contacts, obscuration, transmission et cônes d'ombre
 * pour les éclipses solaires locales et les éclipses de Lune.
 *
 * Module pur TypeScript (zéro dépendance DOM), calculs Float64 en unités SI.
 * Respecte strictement :
 * - les rayons physiques uniquement (indépendants de `bodyMagnification`),
 * - les gardes explicites avant `asin(R/D)` et la vérification d'occulteur au premier plan,
 * - la séparation entre obscuration surfacique, magnitude, transmission uniforme / assombrie au limbe
 *   et irradiance directe (E = 0 si L = 0 tout en conservant f géométrique),
 * - la recherche de contacts indépendante de la cadence d'affichage (incluant totalité inter-images
 *   et tangence rasante sans changement de signe).
 */

import type {
  EclipseContactEvent,
  EclipseKind,
  EphemerisDataset,
  LunarEclipseContactTable,
  LunarEclipseObservables,
  LunarEclipsePhase,
  ObserverSite,
  Quat,
  ShadowConeGeometry3D,
  SolarEclipseContactTable,
  SolarEclipseObservables,
  TopocentricCoordinates,
  Vec3,
} from '../types';
import {
  EARTH_MEAN_RADIUS_M,
  LUNAR_ECLIPSE_ILLUSTRATIVE_COPPER_RGB,
  LUNAR_ECLIPSE_SHADOW_MODEL_VERSION,
  LUNAR_ECLIPSE_UMBRA_SCALE_FACTOR,
  MOON_MEAN_RADIUS_M,
  RAD_TO_DEG,
  SOLAR_NOMINAL_LUMINOSITY_W,
  SUN_NOMINAL_RADIUS_M,
  WGS84_A_METERS,
  WGS84_ECCENTRICITY_SQ,
  WGS84_FLATTENING,
} from './constants';
import {
  add3,
  applyStellarAberration,
  computeEnuBasisItrs,
  cross3,
  dot3,
  geodeticToItrsM,
  interpolateBodyState,
  interpolateEarthOrientation,
  norm3,
  normalize3,
  rotateVecByQuat,
  rotateVecByQuatConj,
  scale3,
  solveLightTimeEmission,
  sub3,
  tdbSecToUtcIso,
} from './ephemeris';

const EARTH_ROTATION_RATE_RAD_PER_S = 7.292115e-5;
const TANGENCY_EPS_RAD = 1e-10;
const SOLAR_LIMB_DARKENING_U = 0.6;

/** Nœuds et poids de Gauss-Legendre d'ordre 16 sur [-1, 1] pour intégration précise. */
const GL16_NODES: readonly number[] = [
  -0.9894009349916499, -0.9445750230732326, -0.8656312023878318, -0.7554044083550030,
  -0.6178762444026438, -0.4580167776572274, -0.2816035507792589, -0.0950125098376374,
  0.0950125098376374, 0.2816035507792589, 0.4580167776572274, 0.6178762444026438,
  0.7554044083550030, 0.8656312023878318, 0.9445750230732326, 0.9894009349916499,
];
const GL16_WEIGHTS: readonly number[] = [
  0.0271524594117541, 0.0622535239386479, 0.0951585116824928, 0.1246289712555339,
  0.1495959888165767, 0.1691565193950025, 0.1826034150449236, 0.1894506104550685,
  0.1894506104550685, 0.1826034150449236, 0.1691565193950025, 0.1495959888165767,
  0.1246289712555339, 0.0951585116824928, 0.0622535239386479, 0.0271524594117541,
];

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function angularSeparationRad(u: Vec3, v: Vec3): number {
  const c = cross3(u, v);
  return Math.atan2(norm3(c), dot3(u, v));
}

// ---------------------------------------------------------------------------
// 1. Formule exacte à 3 branches d'obscuration surfacique & assombrissement au limbe
// ---------------------------------------------------------------------------

/**
 * Obscuration surfacique exacte `f = A_∩ / (π a²)` ∈ [0, 1] d'un disque source de rayon angulaire `a`
 * par un disque occulteur de rayon angulaire `b` séparés d'un angle `d`.
 *
 * Branches évaluées strictement avant toute division par `d` :
 * - `d >= a + b` : `f = 0` (disjoints ou tangence externe)
 * - `d <= |a - b|` : `f = min(a, b)² / a²` (total si `b >= a`, annulaire si `b < a`, gère `d = 0`)
 * - sinon : recouvrement partiel avec `acos` borné à `[-1, 1]` et fraction finale bornée à `[0, 1]`.
 */
export function computeDiscOverlapObscuration(
  sourceAngularRadiusRad: number,
  occultorAngularRadiusRad: number,
  separationRad: number,
): number {
  const a = sourceAngularRadiusRad;
  const b = occultorAngularRadiusRad;
  const d = separationRad;
  if (!(a > 0) || !(b > 0) || !Number.isFinite(d) || d < 0) {
    return 0;
  }
  if (d >= a + b) {
    return 0;
  }
  if (d <= Math.abs(a - b)) {
    const rMin = Math.min(a, b);
    return clamp((rMin * rMin) / (a * a), 0, 1);
  }
  const x = (d * d + a * a - b * b) / (2 * d);
  const y = d - x;
  const cosAlpha = clamp(x / a, -1, 1);
  const cosBeta = clamp(y / b, -1, 1);
  const area =
    a * a * Math.acos(cosAlpha) +
    b * b * Math.acos(cosBeta) -
    d * Math.sqrt(Math.max(0, a * a - x * x));
  return clamp(area / (Math.PI * a * a), 0, 1);
}

/**
 * Classifie la géométrie d'une éclipse solaire à partir des rayons angulaires `(a, b)` et de la séparation `d`.
 */
export function classifySolarEclipseKind(
  sourceAngularRadiusRad: number,
  occultorAngularRadiusRad: number,
  separationRad: number,
): EclipseKind {
  const a = sourceAngularRadiusRad;
  const b = occultorAngularRadiusRad;
  const d = separationRad;
  if (!(a > 0) || !(b > 0) || d >= a + b) {
    return 'none';
  }
  if (d <= Math.abs(a - b)) {
    return b >= a ? 'total' : 'annular';
  }
  return 'partial';
}

/**
 * Magnitude d'éclipse solaire selon la convention de catalogue :
 * fraction du diamètre solaire couvert `M = (a + b - d) / (2a)` (vaut 0 hors éclipse, >= 1 en totalité).
 */
export function computeSolarEclipseMagnitude(
  sourceAngularRadiusRad: number,
  occultorAngularRadiusRad: number,
  separationRad: number,
): number {
  const a = sourceAngularRadiusRad;
  const b = occultorAngularRadiusRad;
  const d = separationRad;
  if (!(a > 0) || !(b > 0) || d >= a + b) {
    return 0;
  }
  return Math.max(0, (a + b - d) / (2 * a));
}

/**
 * Transmission relative pondérée par l'assombrissement centre-bord linéaire solaire :
 * `I(μ) = I₀ (1 - u + u μ)` avec `μ = sqrt(1 - (r/a)²)` et `u = 0,6` par défaut.
 * Intègre exactement sur les anneaux radiaux `r ∈ [0, a]` en utilisant l'arc couvert par l'occulteur.
 */
export function computeLimbDarkenedTransmission(
  sourceAngularRadiusRad: number,
  occultorAngularRadiusRad: number,
  separationRad: number,
  limbDarkeningU = SOLAR_LIMB_DARKENING_U,
): number {
  const a = sourceAngularRadiusRad;
  const b = occultorAngularRadiusRad;
  const d = separationRad;
  if (!(a > 0) || !(b > 0) || d >= a + b) {
    return 1;
  }
  if (d <= b - a) {
    return 0;
  }
  const u = clamp(limbDarkeningU, 0, 1);
  // Flux total normalisé : ∫₀¹ 2 ρ (1 - u + u sqrt(1 - ρ²)) dρ = 1 - u/3
  const totalNormFlux = 1 - u / 3;
  const bNorm = b / a;
  const dNorm = d / a;

  // Points de rupture radiaux où l'arc couvert change de régime analytique
  const breaks = [0, 1];
  const r1 = Math.abs(dNorm - bNorm);
  const r2 = dNorm + bNorm;
  if (r1 > 1e-12 && r1 < 1 - 1e-12) breaks.push(r1);
  if (r2 > 1e-12 && r2 < 1 - 1e-12) breaks.push(r2);
  breaks.sort((p, q) => p - q);

  let occludedFlux = 0;
  for (let seg = 0; seg < breaks.length - 1; seg++) {
    const lo = breaks[seg];
    const hi = breaks[seg + 1];
    if (hi - lo <= 1e-14) continue;
    const half = 0.5 * (hi - lo);
    const mid = 0.5 * (hi + lo);
    for (let i = 0; i < GL16_NODES.length; i++) {
      const rho = mid + half * GL16_NODES[i];
      const w = half * GL16_WEIGHTS[i];
      let coveredArcFrac: number;
      if (rho + dNorm <= bNorm) {
        coveredArcFrac = 1;
      } else if (dNorm >= rho + bNorm || rho >= dNorm + bNorm) {
        coveredArcFrac = 0;
      } else if (rho <= 1e-14) {
        coveredArcFrac = dNorm < bNorm ? 1 : 0;
      } else {
        const cosHalf = clamp((rho * rho + dNorm * dNorm - bNorm * bNorm) / (2 * rho * dNorm), -1, 1);
        coveredArcFrac = Math.acos(cosHalf) / Math.PI;
      }
      const mu = Math.sqrt(Math.max(0, 1 - rho * rho));
      const intensity = 1 - u + u * mu;
      occludedFlux += w * 2 * rho * intensity * coveredArcFrac;
    }
  }
  return clamp(1 - occludedFlux / totalNormFlux, 0, 1);
}

// ---------------------------------------------------------------------------
// 2. Union exacte de silhouettes multi-occulteurs sur le disque solaire
// ---------------------------------------------------------------------------

/** Silhouette d'un occulteur projetée dans le plan tangent au disque solaire (en radians). */
export interface ProjectedOccultorDisc {
  readonly offsetXRad: number;
  readonly offsetYRad: number;
  readonly angularRadiusRad: number;
  /** `true` uniquement si l'occulteur est strictement au premier plan (devant le Soleil). */
  readonly isInForeground: boolean;
}

/**
 * Calcule l'obscuration surfacique exacte par union de silhouettes de plusieurs occulteurs
 * passant simultanément devant une source uniforme de rayon angulaire `sourceAngularRadiusRad`.
 *
 * Garantit qu'une même région recouverte deux fois n'est comptée qu'une seule fois :
 * - deux silhouettes couvrant chacune 1/4 exactement superposées -> obscuration `0.25`, transmission `0.75` ;
 * - deux silhouettes couvrant chacune 1/4 disjointes dans le disque -> obscuration `0.50`, transmission `0.50`.
 */
export function computeMultiOccultorObscuration(
  sourceAngularRadiusRad: number,
  occultors: readonly ProjectedOccultorDisc[],
): { readonly obscuration: number; readonly transmission: number } {
  const a = sourceAngularRadiusRad;
  if (!(a > 0)) {
    return { obscuration: 0, transmission: 1 };
  }
  const active = occultors.filter((o) => {
    if (!o.isInForeground || !(o.angularRadiusRad > 0)) return false;
    const d = Math.hypot(o.offsetXRad, o.offsetYRad);
    return d < a + o.angularRadiusRad;
  });

  if (active.length === 0) {
    return { obscuration: 0, transmission: 1 };
  }
  if (active.length === 1) {
    const o = active[0];
    const f = computeDiscOverlapObscuration(a, o.angularRadiusRad, Math.hypot(o.offsetXRad, o.offsetYRad));
    return { obscuration: f, transmission: clamp(1 - f, 0, 1) };
  }

  // Si un seul occulteur couvre intégralement le disque solaire, f = 1 immédiatement
  for (const o of active) {
    const d = Math.hypot(o.offsetXRad, o.offsetYRad);
    if (d <= o.angularRadiusRad - a) {
      return { obscuration: 1, transmission: 0 };
    }
  }

  // Points critiques en y : bords des cercles + intersections cercle-cercle (rendent l'intégrande C∞ par morceau)
  const yBreaksSet: number[] = [-a, a];
  const circles = [
    { x: 0, y: 0, r: a },
    ...active.map((o) => ({ x: o.offsetXRad, y: o.offsetYRad, r: o.angularRadiusRad })),
  ];
  for (let i = 1; i < circles.length; i++) {
    const c = circles[i];
    if (c.y - c.r > -a && c.y - c.r < a) yBreaksSet.push(c.y - c.r);
    if (c.y + c.r > -a && c.y + c.r < a) yBreaksSet.push(c.y + c.r);
  }
  for (let i = 0; i < circles.length; i++) {
    for (let j = i + 1; j < circles.length; j++) {
      const c1 = circles[i];
      const c2 = circles[j];
      const dx = c2.x - c1.x;
      const dy = c2.y - c1.y;
      const d = Math.hypot(dx, dy);
      if (d <= 1e-15 || d >= c1.r + c2.r || d <= Math.abs(c1.r - c2.r)) continue;
      const l = (c1.r * c1.r - c2.r * c2.r + d * d) / (2 * d);
      const h = Math.sqrt(Math.max(0, c1.r * c1.r - l * l));
      const ym = c1.y + (l * dy) / d;
      const y1 = ym + (h * dx) / d;
      const y2 = ym - (h * dx) / d;
      if (y1 > -a && y1 < a) yBreaksSet.push(y1);
      if (y2 > -a && y2 < a) yBreaksSet.push(y2);
    }
  }
  yBreaksSet.sort((p, q) => p - q);

  // Déduplication des points de rupture très proches
  const yBreaks: number[] = [yBreaksSet[0]];
  for (let i = 1; i < yBreaksSet.length; i++) {
    if (yBreaksSet[i] - yBreaks[yBreaks.length - 1] > a * 1e-12) {
      yBreaks.push(yBreaksSet[i]);
    }
  }

  let coveredArea = 0;
  for (let seg = 0; seg < yBreaks.length - 1; seg++) {
    const y0 = yBreaks[seg];
    const y1 = yBreaks[seg + 1];
    const half = 0.5 * (y1 - y0);
    const mid = 0.5 * (y1 + y0);
    // Substitution trigonométrique y = mid + half * sin(θ), θ ∈ [-π/2, π/2] :
    // supprime les singularités √(r² - y²) aux bords des cercles (précision machine ~1e-14).
    const halfPi = 0.5 * Math.PI;
    for (let g = 0; g < GL16_NODES.length; g++) {
      const theta = halfPi * GL16_NODES[g];
      const y = mid + half * Math.sin(theta);
      const w = half * halfPi * Math.cos(theta) * GL16_WEIGHTS[g];
      const sunHalfWidth = Math.sqrt(Math.max(0, a * a - y * y));
      const intervals: Array<[number, number]> = [];
      for (const o of active) {
        const dy = y - o.offsetYRad;
        const r2 = o.angularRadiusRad * o.angularRadiusRad;
        if (dy * dy >= r2) continue;
        const hw = Math.sqrt(Math.max(0, r2 - dy * dy));
        const lo = Math.max(-sunHalfWidth, o.offsetXRad - hw);
        const hi = Math.min(sunHalfWidth, o.offsetXRad + hw);
        if (hi > lo) {
          intervals.push([lo, hi]);
        }
      }
      if (intervals.length === 0) continue;
      intervals.sort((p, q) => p[0] - q[0]);
      let mergedLen = 0;
      let curLo = intervals[0][0];
      let curHi = intervals[0][1];
      for (let k = 1; k < intervals.length; k++) {
        if (intervals[k][0] <= curHi) {
          if (intervals[k][1] > curHi) curHi = intervals[k][1];
        } else {
          mergedLen += curHi - curLo;
          curLo = intervals[k][0];
          curHi = intervals[k][1];
        }
      }
      mergedLen += curHi - curLo;
      coveredArea += w * mergedLen;
    }
  }

  const obscuration = clamp(coveredArea / (Math.PI * a * a), 0, 1);
  return {
    obscuration,
    transmission: clamp(1 - obscuration, 0, 1),
  };
}

// ---------------------------------------------------------------------------
// 3. Évaluation géométrique directe d'une éclipse solaire (Observer & Branche)
// ---------------------------------------------------------------------------

export interface EvaluateSolarEclipseGeometryInput {
  readonly receiverPosM: Vec3;
  readonly sunPosM: Vec3;
  readonly moonPosM: Vec3;
  readonly sunRadiusM?: number;
  readonly moonRadiusM?: number;
  readonly solarLuminosityW?: number;
  /** Direction apparente du Soleil vers le ciel (optionnel si déjà corrigé par aberration). */
  readonly apparentSunDirUnit?: Vec3;
  /** Direction apparente de la Lune vers le ciel (optionnel si déjà corrigé par aberration). */
  readonly apparentMoonDirUnit?: Vec3;
  /** Direction unitaire du zénith local en ICRF (pour horizon et incidence au sol). */
  readonly localZenithIcrfUnit?: Vec3;
  /** Direction unitaire Est local en ICRF (pour projeter la position relative dans le ciel local). */
  readonly localEastIcrfUnit?: Vec3;
  /** Direction unitaire Nord local en ICRF. */
  readonly localNorthIcrfUnit?: Vec3;
}

/**
 * Évalue les observables d'éclipse solaire depuis un récepteur donné en utilisant
 * exclusivement les rayons physiques (jamais `bodyMagnification`).
 */
export function evaluateSolarEclipseGeometry(
  input: EvaluateSolarEclipseGeometryInput,
): SolarEclipseObservables {
  const sunRadiusM = input.sunRadiusM ?? SUN_NOMINAL_RADIUS_M;
  const moonRadiusM = input.moonRadiusM ?? MOON_MEAN_RADIUS_M;
  const solarLuminosityW = input.solarLuminosityW ?? SOLAR_NOMINAL_LUMINOSITY_W;

  const toSun = sub3(input.sunPosM, input.receiverPosM);
  const toMoon = sub3(input.moonPosM, input.receiverPosM);
  const distSunM = norm3(toSun);
  const distMoonM = norm3(toMoon);

  // Garde explicite avant asin(R/D) : récepteur strictement extérieur aux deux sphères
  if (
    !Number.isFinite(distSunM) ||
    !Number.isFinite(distMoonM) ||
    distSunM <= sunRadiusM ||
    distMoonM <= moonRadiusM
  ) {
    return {
      kind: 'none',
      sunAngularRadiusRad: 0,
      moonAngularRadiusRad: 0,
      angularSeparationRad: Math.PI,
      obscuration: 0,
      magnitude: 0,
      transmission: 1,
      limbDarkenedTransmission: 1,
      directIrradianceWM2: 0,
      horizontalIrradianceWM2: 0,
      horizonVisibility: 'below',
      groundIncidenceCos: 0,
      geometryStatus: 'receiver-inside-sphere',
    };
  }

  const sunDir = input.apparentSunDirUnit ? normalize3(input.apparentSunDirUnit) : normalize3(toSun);
  const moonDir = input.apparentMoonDirUnit ? normalize3(input.apparentMoonDirUnit) : normalize3(toMoon);

  const a = Math.asin(sunRadiusM / distSunM);
  const b = Math.asin(moonRadiusM / distMoonM);
  const d = angularSeparationRad(sunDir, moonDir);

  // Horizon local & incidence sur le sol évalués séparément
  let groundIncidenceCos = 1;
  let horizonVisibility: SolarEclipseObservables['horizonVisibility'] = 'above';
  let moonOffsetInSkyLocalRad: readonly [number, number] | undefined;

  if (input.localZenithIcrfUnit) {
    const zUnit = normalize3(input.localZenithIcrfUnit);
    groundIncidenceCos = clamp(dot3(sunDir, zUnit), -1, 1);
    const sunAltRad = Math.asin(groundIncidenceCos);
    horizonVisibility =
      sunAltRad - a > 0 ? 'above' : sunAltRad + a < 0 ? 'below' : 'crossing';

    // Base caméra locale centrée sur le Soleil (up = zénith projeté, right = forward × up)
    const zPerp = sub3(zUnit, scale3(sunDir, dot3(zUnit, sunDir)));
    const upSky =
      norm3(zPerp) > 1e-6
        ? normalize3(zPerp)
        : input.localNorthIcrfUnit
          ? normalize3(sub3(input.localNorthIcrfUnit, scale3(sunDir, dot3(input.localNorthIcrfUnit, sunDir))))
          : ([0, 0, 1] as Vec3);
    const rightSky = normalize3(cross3(sunDir, upSky));
    const diff = sub3(moonDir, scale3(sunDir, dot3(moonDir, sunDir)));
    const diffLen = norm3(diff);
    if (diffLen > 1e-14) {
      const dirPerp = scale3(diff, 1 / diffLen);
      moonOffsetInSkyLocalRad = [d * dot3(dirPerp, rightSky), d * dot3(dirPerp, upSky)];
    } else {
      moonOffsetInSkyLocalRad = [0, 0];
    }
  }

  // Vérification d'occulteur au premier plan (Lune strictement plus proche que le Soleil)
  const e0 =
    solarLuminosityW > 0
      ? solarLuminosityW / (4 * Math.PI * distSunM * distSunM)
      : 0;

  if (distMoonM >= distSunM) {
    const directIrradianceWM2 = e0;
    return {
      kind: 'none',
      sunAngularRadiusRad: a,
      moonAngularRadiusRad: b,
      angularSeparationRad: d,
      obscuration: 0,
      magnitude: 0,
      transmission: 1,
      limbDarkenedTransmission: 1,
      directIrradianceWM2,
      horizontalIrradianceWM2: directIrradianceWM2 * Math.max(0, groundIncidenceCos),
      horizonVisibility,
      groundIncidenceCos,
      moonOffsetInSkyLocalRad,
      geometryStatus: 'occultor-behind',
    };
  }

  const obscuration = computeDiscOverlapObscuration(a, b, d);
  const kind = classifySolarEclipseKind(a, b, d);
  const magnitude = computeSolarEclipseMagnitude(a, b, d);
  const transmission = clamp(1 - obscuration, 0, 1);
  const limbDarkenedTransmission = computeLimbDarkenedTransmission(a, b, d);
  const directIrradianceWM2 = e0 * transmission;
  const horizontalIrradianceWM2 = directIrradianceWM2 * Math.max(0, groundIncidenceCos);

  return {
    kind,
    sunAngularRadiusRad: a,
    moonAngularRadiusRad: b,
    angularSeparationRad: d,
    obscuration,
    magnitude,
    transmission,
    limbDarkenedTransmission,
    directIrradianceWM2,
    horizontalIrradianceWM2,
    horizonVisibility,
    groundIncidenceCos,
    moonOffsetInSkyLocalRad,
    geometryStatus: 'valid',
  };
}

/**
 * Calcule les coordonnées topocentriques du Soleil et les observables d'éclipse solaire
 * en mode Observer (DE441 + retard de lumière + aberration + WGS84 + SOFA/ERFA).
 */
export function computeObserverSolarStateAndEclipse(
  dataset: EphemerisDataset,
  tdbSec: number,
  site: ObserverSite,
  solarLuminosityW = SOLAR_NOMINAL_LUMINOSITY_W,
): {
  readonly sunTopocentric: TopocentricCoordinates;
  readonly solarEclipse: SolarEclipseObservables;
} {
  const earth = interpolateBodyState(dataset, 'earth', tdbSec);
  const qItrsToGcrs = interpolateEarthOrientation(dataset, tdbSec);

  const siteItrsM = geodeticToItrsM(site);
  const siteGcrsM = rotateVecByQuat(qItrsToGcrs, siteItrsM);
  const obsPosSsbM = add3(earth.posM, siteGcrsM);

  const siteVelItrs = cross3([0, 0, EARTH_ROTATION_RATE_RAD_PER_S], siteItrsM);
  const siteVelGcrs = rotateVecByQuat(qItrsToGcrs, siteVelItrs);
  const obsVelSsb = add3(earth.velMPerS, siteVelGcrs);

  const sunLt = solveLightTimeEmission(dataset, 'sun', obsPosSsbM, tdbSec);
  const moonLt = solveLightTimeEmission(dataset, 'moon', obsPosSsbM, tdbSec);

  const appToSunGcrs = applyStellarAberration(normalize3(sunLt.vectorToTargetM), obsVelSsb);
  const appToMoonGcrs = applyStellarAberration(normalize3(moonLt.vectorToTargetM), obsVelSsb);

  const appToSunItrs = rotateVecByQuatConj(qItrsToGcrs, appToSunGcrs);
  const enu = computeEnuBasisItrs(site);
  const east = dot3(appToSunItrs, enu.east);
  const north = dot3(appToSunItrs, enu.north);
  const up = dot3(appToSunItrs, enu.up);

  const altitudeDeg = Math.asin(clamp(up, -1, 1)) * RAD_TO_DEG;
  const azimuthDeg = ((Math.atan2(east, north) * RAD_TO_DEG) % 360 + 360) % 360;
  const angularRadiusDeg =
    Math.asin(Math.min(1, SUN_NOMINAL_RADIUS_M / sunLt.distanceM)) * RAD_TO_DEG;
  const discHorizonStatus: TopocentricCoordinates['discHorizonStatus'] =
    altitudeDeg - angularRadiusDeg > 0
      ? 'above'
      : altitudeDeg + angularRadiusDeg < 0
        ? 'below'
        : 'crossing';

  const sunTopocentric: TopocentricCoordinates = {
    azimuthDeg,
    altitudeDeg,
    distanceM: sunLt.distanceM,
    enuUnit: [east, north, up],
    angularRadiusDeg,
    isAboveHorizon: discHorizonStatus !== 'below',
    discHorizonStatus,
  };

  const zenithGcrs = normalize3(rotateVecByQuat(qItrsToGcrs, enu.up));
  const eastGcrs = normalize3(rotateVecByQuat(qItrsToGcrs, enu.east));
  const northGcrs = normalize3(rotateVecByQuat(qItrsToGcrs, enu.north));

  const solarEclipse = evaluateSolarEclipseGeometry({
    receiverPosM: obsPosSsbM,
    sunPosM: sunLt.targetPosM,
    moonPosM: moonLt.targetPosM,
    solarLuminosityW,
    apparentSunDirUnit: appToSunGcrs,
    apparentMoonDirUnit: appToMoonGcrs,
    localZenithIcrfUnit: zenithGcrs,
    localEastIcrfUnit: eastGcrs,
    localNorthIcrfUnit: northGcrs,
  });

  return { sunTopocentric, solarEclipse };
}

/**
 * Calcule les observables d'éclipse solaire depuis la géométrie instantanée d'une branche expérimentale
 * (sans table apparente précalculée, explicitement documenté dans les métadonnées de branche).
 */
export function computeInstantaneousSolarStateAndEclipse(
  sunPosM: Vec3,
  earthPosM: Vec3,
  moonPosM: Vec3,
  earthOrientationItrsToGcrs: Quat,
  site: ObserverSite,
  options?: {
    readonly sunRadiusM?: number;
    readonly moonRadiusM?: number;
    readonly solarLuminosityW?: number;
  },
): {
  readonly sunTopocentric: TopocentricCoordinates;
  readonly solarEclipse: SolarEclipseObservables;
} {
  const siteItrsM = geodeticToItrsM(site);
  const siteGcrsM = rotateVecByQuat(earthOrientationItrsToGcrs, siteItrsM);
  const obsPosM = add3(earthPosM, siteGcrsM);

  const toSun = sub3(sunPosM, obsPosM);
  const distSunM = norm3(toSun);
  const sunDirGcrs = normalize3(toSun);
  const sunDirItrs = rotateVecByQuatConj(earthOrientationItrsToGcrs, sunDirGcrs);
  const enu = computeEnuBasisItrs(site);
  const east = dot3(sunDirItrs, enu.east);
  const north = dot3(sunDirItrs, enu.north);
  const up = dot3(sunDirItrs, enu.up);

  const sunRadiusM = options?.sunRadiusM ?? SUN_NOMINAL_RADIUS_M;
  const altitudeDeg = Math.asin(clamp(up, -1, 1)) * RAD_TO_DEG;
  const azimuthDeg = ((Math.atan2(east, north) * RAD_TO_DEG) % 360 + 360) % 360;
  const angularRadiusDeg =
    distSunM > sunRadiusM ? Math.asin(sunRadiusM / distSunM) * RAD_TO_DEG : 90;
  const discHorizonStatus: TopocentricCoordinates['discHorizonStatus'] =
    altitudeDeg - angularRadiusDeg > 0
      ? 'above'
      : altitudeDeg + angularRadiusDeg < 0
        ? 'below'
        : 'crossing';

  const sunTopocentric: TopocentricCoordinates = {
    azimuthDeg,
    altitudeDeg,
    distanceM: distSunM,
    enuUnit: [east, north, up],
    angularRadiusDeg,
    isAboveHorizon: discHorizonStatus !== 'below',
    discHorizonStatus,
  };

  const zenithGcrs = normalize3(rotateVecByQuat(earthOrientationItrsToGcrs, enu.up));
  const eastGcrs = normalize3(rotateVecByQuat(earthOrientationItrsToGcrs, enu.east));
  const northGcrs = normalize3(rotateVecByQuat(earthOrientationItrsToGcrs, enu.north));

  const solarEclipse = evaluateSolarEclipseGeometry({
    receiverPosM: obsPosM,
    sunPosM,
    moonPosM,
    sunRadiusM: options?.sunRadiusM,
    moonRadiusM: options?.moonRadiusM,
    solarLuminosityW: options?.solarLuminosityW,
    localZenithIcrfUnit: zenithGcrs,
    localEastIcrfUnit: eastGcrs,
    localNorthIcrfUnit: northGcrs,
  });

  return { sunTopocentric, solarEclipse };
}

// ---------------------------------------------------------------------------
// 4. Éclipses de Lune (ombre & pénombre terrestres + atténuation de surface)
// ---------------------------------------------------------------------------

export interface EvaluateLunarEclipseInput {
  readonly sunPosM: Vec3;
  readonly earthPosM: Vec3;
  readonly moonPosM: Vec3;
  readonly sunRadiusM?: number;
  readonly earthRadiusM?: number;
  readonly moonRadiusM?: number;
  readonly effectiveUmbraScaleFactor?: number;
  readonly localView?: LunarEclipseLocalView;
}

interface LunarEclipseLocalView {
  readonly observerPosM: Vec3;
  readonly zenithIcrfUnit: Vec3;
  readonly northIcrfUnit: Vec3;
}

export function computeLunarEclipseLocalView(
  site: ObserverSite,
  earthPosM: Vec3,
  earthOrientationItrsToGcrs: Quat,
): LunarEclipseLocalView {
  const enu = computeEnuBasisItrs(site);
  return {
    observerPosM: add3(earthPosM, rotateVecByQuat(earthOrientationItrsToGcrs, geodeticToItrsM(site))),
    zenithIcrfUnit: rotateVecByQuat(earthOrientationItrsToGcrs, enu.up),
    northIcrfUnit: rotateVecByQuat(earthOrientationItrsToGcrs, enu.north),
  };
}

function projectLunarShadow(
  localView: LunarEclipseLocalView,
  moonPosM: Vec3,
  moonToShadowM: Vec3,
  separationRad: number,
): LunarEclipseObservables['shadowCenterLocalOffsetRad'] {
  const undefinedOffset = { rightRad: 0, upRad: 0, isDefined: false };
  const sightLine = sub3(moonPosM, localView.observerPosM);
  if (norm3(sightLine) <= 1) return undefinedOffset;
  if (separationRad < TANGENCY_EPS_RAD) return { ...undefinedOffset, isDefined: true };

  const forward = normalize3(sightLine);
  const projectedZenith = sub3(
    localView.zenithIcrfUnit,
    scale3(forward, dot3(localView.zenithIcrfUnit, forward)),
  );
  // Au zénith ou au nadir, le nord local fixe une convention stable pour l'orientation.
  const up = norm3(projectedZenith) > 1e-6 ? normalize3(projectedZenith) : localView.northIcrfUnit;
  const right = normalize3(cross3(forward, up));
  const eastWestM = dot3(moonToShadowM, right);
  const verticalM = dot3(moonToShadowM, cross3(right, forward));
  const offsetM = Math.hypot(eastWestM, verticalM);
  if (!(offsetM > 1e-3)) return undefinedOffset;

  // La base locale oriente le disque. Le modèle géocentrique fixe les rayons et la séparation
  // du schéma pédagogique afin que l'aire dessinée reste celle de l'obscuration annoncée.
  const radPerM = separationRad / offsetM;
  return { rightRad: eastWestM * radPerM, upRad: verticalM * radPerM, isDefined: true };
}

/** Rayon sphérique équivalent à la parallaxe horizontale lunaire corrigée selon Danjon. */
function danjonEarthShadowRadiusM(earthRadiusM: number, distanceM: number, factor: number): number {
  return distanceM * Math.sin(factor * Math.asin(earthRadiusM / distanceM));
}

/** Direct fraction of the solar disc visible from a point in the lunar shadow plane.
 * At the inner and outer contacts the separation equals respectively Earth minus Sun
 * and Earth plus Sun in apparent radii. */
export function lunarShadowDirectLight(distance: number, umbra: number, penumbra: number) {
  return 1 - computeDiscOverlapObscuration((penumbra - umbra) / 2, (penumbra + umbra) / 2, distance);
}

/**
 * Évalue les observables d'éclipse de Lune (ombre & pénombre terrestres sur le disque lunaire entier).
 * Convention Danjon / NASA GSFC : facteur 1,01 appliqué à la parallaxe lunaire.
 */
export function evaluateLunarEclipseGeometry(
  input: EvaluateLunarEclipseInput,
): LunarEclipseObservables {
  const sunRadiusM = input.sunRadiusM ?? SUN_NOMINAL_RADIUS_M;
  // Rayon équatorial WGS84 utilisé pour les parallaxes lunaires standards (cohérent avec NASA/Danjon)
  const earthRadiusM = input.earthRadiusM ?? WGS84_A_METERS;
  const moonRadiusM = input.moonRadiusM ?? MOON_MEAN_RADIUS_M;
  const scaleFactor = input.effectiveUmbraScaleFactor ?? LUNAR_ECLIPSE_UMBRA_SCALE_FACTOR;

  const earthToSun = sub3(input.sunPosM, input.earthPosM);
  const earthToMoon = sub3(input.moonPosM, input.earthPosM);
  const distSunM = norm3(earthToSun);
  const distMoonM = norm3(earthToMoon);

  if (
    !(distSunM > sunRadiusM + earthRadiusM) ||
    !(distMoonM > earthRadiusM + moonRadiusM)
  ) {
    return {
      phase: 'none',
      umbralMagnitude: -1,
      penumbralMagnitude: -1,
      umbralDepthAtCenter: -1,
      umbralObscuration: 0,
      penumbralObscuration: 0,
      effectiveUmbraScaleFactor: scaleFactor,
      shadowModelVersion: LUNAR_ECLIPSE_SHADOW_MODEL_VERSION,
      umbraAngularRadiusRad: 0,
      penumbraAngularRadiusRad: 0,
      moonAngularRadiusRad: 0,
      angularSeparationFromAntiSunRad: Math.PI,
      illustrativeCopperTintRgb: LUNAR_ECLIPSE_ILLUSTRATIVE_COPPER_RGB,
      luminousAttenuation: 1,
    };
  }

  const antiSunUnit = scale3(normalize3(earthToSun), -1);
  const moonDirUnit = normalize3(earthToMoon);
  const d = angularSeparationRad(moonDirUnit, antiSunUnit);

  // Parallaxes horizontales et rayons angulaires à la distance lunaire (convention Danjon / Espenak)
  const piMoon = Math.asin(earthRadiusM / distMoonM);
  const piSun = Math.asin(earthRadiusM / distSunM);
  const sunAngRad = Math.asin(sunRadiusM / distSunM);
  const moonAngRad = Math.asin(moonRadiusM / distMoonM);

  const umbraAngRad = Math.max(0, scaleFactor * piMoon + piSun - sunAngRad);
  const penumbraAngRad = Math.max(0, scaleFactor * piMoon + piSun + sunAngRad);

  const umbralMagnitude = (umbraAngRad + moonAngRad - d) / (2 * moonAngRad);
  const penumbralMagnitude = (penumbraAngRad + moonAngRad - d) / (2 * moonAngRad);
  const umbralDepthAtCenter = umbraAngRad > 0 ? 1 - d / umbraAngRad : -1;

  const umbralObscuration = computeDiscOverlapObscuration(moonAngRad, umbraAngRad, d);
  const penumbralObscuration = computeDiscOverlapObscuration(moonAngRad, penumbraAngRad, d);

  let phase: LunarEclipsePhase = 'none';
  if (d <= umbraAngRad - moonAngRad) {
    phase = 'total';
  } else if (umbraAngRad > 0 && d < umbraAngRad + moonAngRad) {
    phase = 'partial';
  } else if (d < penumbraAngRad + moonAngRad) {
    phase = 'penumbral';
  }

  // Atténuation lumineuse distincte de l'obscuration géométrique (la pénombre assombrit progressivement,
  // l'ombre laisse passer une faible lumière rouge-cuivrée réfractée par l'atmosphère terrestre)
  // Integrate the illuminated fraction in concentric annuli. Their intersections with
  // the lunar disc are exact areas, so a small patch at the penumbral rim fades continuously.
  let directLight = 1 - penumbralObscuration;
  if (penumbralObscuration > umbralObscuration) {
    const rings = 16;
    const width = (penumbraAngRad - umbraAngRad) / rings;
    let innerArea = umbralObscuration;
    for (let i = 1; i <= rings; i++) {
      const outer = umbraAngRad + i * width;
      const area = i === rings ? penumbralObscuration : computeDiscOverlapObscuration(moonAngRad, outer, d);
      directLight += (area - innerArea) * lunarShadowDirectLight(outer - width / 2, umbraAngRad, penumbraAngRad);
      innerArea = area;
    }
  }
  const umbralResidualLight = 0.015 * (0.4 + 0.6 * clamp(1 - Math.max(0, umbralDepthAtCenter), 0, 1));
  const luminousAttenuation = clamp(directLight + umbralResidualLight * umbralObscuration, 0, 1);

  const distanceAlongAxisM = dot3(earthToMoon, antiSunUnit);
  const shadowCenterLocalOffsetRad = input.localView && distanceAlongAxisM > 0
    ? projectLunarShadow(
        input.localView,
        input.moonPosM,
        sub3(scale3(antiSunUnit, distanceAlongAxisM), earthToMoon),
        d,
      )
    : undefined;

  return {
    phase,
    umbralMagnitude,
    penumbralMagnitude,
    umbralDepthAtCenter,
    umbralObscuration,
    penumbralObscuration,
    effectiveUmbraScaleFactor: scaleFactor,
    shadowModelVersion: LUNAR_ECLIPSE_SHADOW_MODEL_VERSION,
    umbraAngularRadiusRad: umbraAngRad,
    penumbraAngularRadiusRad: penumbraAngRad,
    umbraLinearRadiusM: distMoonM * Math.tan(umbraAngRad),
    penumbraLinearRadiusM: distMoonM * Math.tan(penumbraAngRad),
    effectiveEarthShadowRadiusM: danjonEarthShadowRadiusM(earthRadiusM, distMoonM, scaleFactor),
    shadowLightPathFromMoonM: {
      sun: sub3(input.sunPosM, input.moonPosM),
      earth: scale3(earthToMoon, -1),
    },
    moonAngularRadiusRad: moonAngRad,
    angularSeparationFromAntiSunRad: d,
    shadowCenterLocalOffsetRad,
    illustrativeCopperTintRgb: LUNAR_ECLIPSE_ILLUSTRATIVE_COPPER_RGB,
    luminousAttenuation,
  };
}

function getObserverLunarShadowLightPath(
  dataset: EphemerisDataset,
  moon: ReturnType<typeof solveLightTimeEmission>,
): Pick<EvaluateLunarEclipseInput, 'sunPosM' | 'earthPosM' | 'moonPosM'> {
  const earth = solveLightTimeEmission(dataset, 'earth', moon.targetPosM, moon.emissionTdbSec);
  const sun = solveLightTimeEmission(dataset, 'sun', earth.targetPosM, earth.emissionTdbSec);
  return { sunPosM: sun.targetPosM, earthPosM: earth.targetPosM, moonPosM: moon.targetPosM };
}

/**
 * Calcule l'éclipse de Lune en mode Observer (DE441, incluant le retard de lumière Soleil -> Terre -> Lune).
 */
export function computeObserverLunarEclipseObservables(
  dataset: EphemerisDataset,
  tdbSec: number,
  effectiveUmbraScaleFactor = LUNAR_ECLIPSE_UMBRA_SCALE_FACTOR,
  site?: ObserverSite,
): LunarEclipseObservables {
  const earth = interpolateBodyState(dataset, 'earth', tdbSec);
  const moonLt = solveLightTimeEmission(dataset, 'moon', earth.posM, tdbSec);

  return evaluateLunarEclipseGeometry({
    ...getObserverLunarShadowLightPath(dataset, moonLt),
    effectiveUmbraScaleFactor,
    localView: site
      ? computeLunarEclipseLocalView(site, earth.posM, interpolateEarthOrientation(dataset, tdbSec))
      : undefined,
  });
}

/**
 * Évalue l'atténuation d'ombre terrestre pour un point précis de la surface lunaire (pour shaders et tests).
 * Utilise la Terre comme occulteur et le point de surface lunaire comme récepteur.
 */
export function evaluateLunarSurfacePointShadow(
  surfacePointIcrfM: Vec3,
  sunPosIcrfM: Vec3,
  earthPosIcrfM: Vec3,
  effectiveUmbraScaleFactor = LUNAR_ECLIPSE_UMBRA_SCALE_FACTOR,
): {
  readonly obscuration: number;
  readonly transmission: number;
  readonly inUmbra: boolean;
  readonly inPenumbra: boolean;
  readonly copperWeight: number;
} {
  const toSun = sub3(sunPosIcrfM, surfacePointIcrfM);
  const toEarth = sub3(earthPosIcrfM, surfacePointIcrfM);
  const dSun = norm3(toSun);
  const dEarth = norm3(toEarth);
  if (dEarth >= dSun || dSun <= SUN_NOMINAL_RADIUS_M || dEarth <= WGS84_A_METERS) {
    return { obscuration: 0, transmission: 1, inUmbra: false, inPenumbra: false, copperWeight: 0 };
  }

  const a = Math.asin(SUN_NOMINAL_RADIUS_M / dSun);
  const b = effectiveUmbraScaleFactor * Math.asin(WGS84_A_METERS / dEarth);
  const sep = angularSeparationRad(normalize3(toSun), normalize3(toEarth));
  const obscuration = computeDiscOverlapObscuration(a, b, sep);
  const inUmbra = sep <= Math.max(0, b - a);
  const inPenumbra = sep < a + b && !inUmbra;
  // Poids de la teinte cuivrée : maximal dans l'ombre, nul hors de l'ombre
  const copperWeight = inUmbra ? 1 : clamp((obscuration - 0.85) / 0.15, 0, 1);

  return {
    obscuration,
    transmission: clamp(1 - obscuration, 0, 1),
    inUmbra,
    inPenumbra,
    copperWeight,
  };
}

// ---------------------------------------------------------------------------
// 5. Géométrie 3D des cônes d'ombre (Soleil-Lune-Terre & Soleil-Terre-Lune)
// ---------------------------------------------------------------------------

export interface ShadowConeGeometryOptions {
  readonly sunRadiusM?: number;
  readonly earthRadiusM?: number;
  readonly moonRadiusM?: number;
  readonly effectiveEarthShadowRadiusM?: number;
}

function itrsPointToGeodeticDeg(
  relItrsM: Vec3,
  eqRadiusM: number,
): { readonly latitudeDeg: number; readonly longitudeDeg: number } {
  const [x, y, z] = relItrsM;
  const p = Math.hypot(x, y);
  const longitudeDeg = Math.atan2(y, x) * RAD_TO_DEG;
  if (p < 1e-6) {
    return { latitudeDeg: z >= 0 ? 90 : -90, longitudeDeg: 0 };
  }
  const e2 = WGS84_ECCENTRICITY_SQ;
  let lat = Math.atan2(z, p * (1 - e2));
  for (let i = 0; i < 4; i++) {
    const sinLat = Math.sin(lat);
    const nCurve = eqRadiusM / Math.sqrt(Math.max(1e-12, 1 - e2 * sinLat * sinLat));
    lat = Math.atan2(z + e2 * nCurve * sinLat, p);
  }
  return { latitudeDeg: lat * RAD_TO_DEG, longitudeDeg };
}

/**
 * Calcule la géométrie 3D des cônes d'ombre et de pénombre en ICRF.
 * Choisit automatiquement le cône pertinent (Lune->Terre ou Terre->Lune) selon la géométrie
 * ou le mode explicitement demandé.
 * Utilise l'ellipsoïde WGS84 (demi-axes équatorial `a` et polaire `b`) pour l'intersection terrestre.
 */
export function computeShadowConeGeometry3D(
  sunPosM: Vec3,
  earthPosM: Vec3,
  moonPosM: Vec3,
  earthOrientationItrsToGcrs: Quat,
  preferredKind?: 'solar-moon-on-earth' | 'lunar-earth-on-moon',
  options?: ShadowConeGeometryOptions,
): ShadowConeGeometry3D {
  const sunToEarth = sub3(earthPosM, sunPosM);
  const sunToMoon = sub3(moonPosM, sunPosM);
  const dSunEarth = norm3(sunToEarth);
  const dSunMoon = norm3(sunToMoon);

  const kind: 'solar-moon-on-earth' | 'lunar-earth-on-moon' =
    preferredKind ?? (dSunMoon < dSunEarth ? 'solar-moon-on-earth' : 'lunar-earth-on-moon');

  const isSolar = kind === 'solar-moon-on-earth';
  const sunRadiusM = options?.sunRadiusM ?? SUN_NOMINAL_RADIUS_M;
  const moonRadiusM = options?.moonRadiusM ?? MOON_MEAN_RADIUS_M;
  const earthMeanScale = (options?.earthRadiusM ?? EARTH_MEAN_RADIUS_M) / EARTH_MEAN_RADIUS_M;
  const earthEqRadiusM = WGS84_A_METERS * earthMeanScale;
  const earthPolarRadiusM = earthEqRadiusM * (1 - WGS84_FLATTENING);

  const occultorPosM = isSolar ? moonPosM : earthPosM;
  const targetPosM = isSolar ? earthPosM : moonPosM;
  const lunarDistanceM = norm3(sub3(moonPosM, earthPosM));
  const occultorRadiusM = isSolar ? moonRadiusM : (
    options?.effectiveEarthShadowRadiusM ?? (
      lunarDistanceM > earthEqRadiusM
        ? danjonEarthShadowRadiusM(earthEqRadiusM, lunarDistanceM, LUNAR_ECLIPSE_UMBRA_SCALE_FACTOR)
        : earthEqRadiusM
    )
  );

  const sunToOcc = sub3(occultorPosM, sunPosM);
  const distSunOcc = Math.max(1, norm3(sunToOcc));
  const axisUnitIcrf = scale3(sunToOcc, 1 / distSunOcc);

  const sinUmbra = clamp((sunRadiusM - occultorRadiusM) / distSunOcc, 1e-12, 0.999);
  const sinPenumbra = clamp((sunRadiusM + occultorRadiusM) / distSunOcc, 1e-12, 0.999);
  const umbraHalfAngleRad = Math.asin(sinUmbra);
  const penumbraHalfAngleRad = Math.asin(sinPenumbra);

  const umbraLengthM = occultorRadiusM / sinUmbra;
  const penumbraApexDistM = occultorRadiusM / sinPenumbra;

  const umbraApexM = add3(occultorPosM, scale3(axisUnitIcrf, umbraLengthM));
  const penumbraApexM = sub3(occultorPosM, scale3(axisUnitIcrf, penumbraApexDistM));

  const occToTarget = sub3(targetPosM, occultorPosM);
  const targetDistanceM = Math.max(0, dot3(occToTarget, axisUnitIcrf));

  const tanUmbra = Math.tan(umbraHalfAngleRad);
  const tanPenumbra = Math.tan(penumbraHalfAngleRad);
  const umbraRadiusAtTargetM = occultorRadiusM - targetDistanceM * tanUmbra;
  const penumbraRadiusAtTargetM = occultorRadiusM + targetDistanceM * tanPenumbra;

  let earthIntersectionSpot: ShadowConeGeometry3D['earthIntersectionSpot'] = null;
  if (isSolar && earthEqRadiusM > 0 && earthPolarRadiusM > 0) {
    // Intersection exacte du rayon d'ombre en ITRS avec l'ellipsoïde terrestre WGS84 (x²/a² + y²/a² + z²/b² = 1)
    const ocIcrf = sub3(occultorPosM, earthPosM);
    const ocItrs = rotateVecByQuatConj(earthOrientationItrsToGcrs, ocIcrf);
    const dirItrs = rotateVecByQuatConj(earthOrientationItrsToGcrs, axisUnitIcrf);

    const ox = ocItrs[0] / earthEqRadiusM;
    const oy = ocItrs[1] / earthEqRadiusM;
    const oz = ocItrs[2] / earthPolarRadiusM;
    const dx = dirItrs[0] / earthEqRadiusM;
    const dy = dirItrs[1] / earthEqRadiusM;
    const dz = dirItrs[2] / earthPolarRadiusM;

    const aQuad = dx * dx + dy * dy + dz * dz;
    const halfBQuad = ox * dx + oy * dy + oz * dz;
    const cQuad = ox * ox + oy * oy + oz * oz - 1;
    const disc = halfBQuad * halfBQuad - aQuad * cQuad;
    if (aQuad > 0 && disc >= 0) {
      const sHit = (-halfBQuad - Math.sqrt(disc)) / aQuad;
      if (sHit > 0) {
        const spotPosIcrfM = add3(occultorPosM, scale3(axisUnitIcrf, sHit));
        const relItrs = add3(ocItrs, scale3(dirItrs, sHit));
        const { latitudeDeg, longitudeDeg } = itrsPointToGeodeticDeg(relItrs, earthEqRadiusM);
        const rUmbraHit = occultorRadiusM - sHit * tanUmbra;
        const rPenumbraHit = occultorRadiusM + sHit * tanPenumbra;
        earthIntersectionSpot = {
          hitsEarth: true,
          latitudeDeg,
          longitudeDeg,
          spotPosIcrfM,
          umbraRadiusM: Math.abs(rUmbraHit),
          penumbraRadiusM: rPenumbraHit,
          isAnnularAtAxis: rUmbraHit < 0,
        };
      }
    }
    if (!earthIntersectionSpot) {
      earthIntersectionSpot = {
        hitsEarth: false,
        latitudeDeg: 0,
        longitudeDeg: 0,
        spotPosIcrfM: earthPosM,
        umbraRadiusM: Math.abs(umbraRadiusAtTargetM),
        penumbraRadiusM: penumbraRadiusAtTargetM,
        isAnnularAtAxis: umbraRadiusAtTargetM < 0,
      };
    }
  }

  return {
    kind,
    occultorPosM,
    occultorRadiusM,
    axisUnitIcrf,
    umbraLengthM,
    umbraApexM,
    umbraHalfAngleRad,
    penumbraApexM,
    penumbraHalfAngleRad,
    targetDistanceM,
    umbraRadiusAtTargetM,
    penumbraRadiusAtTargetM,
    earthIntersectionSpot,
  };
}

/**
 * Calcule la géométrie 3D des cônes d'ombre en mode Observer (DE441) en incluant le retard de lumière,
 * l'aberration stellaire (~20,5″ sur le Soleil, soit ~37 km sur Terre) et l'ellipsoïde WGS84,
 * afin que la tache d'ombre terrestre 3D coïncide exactement avec les contacts topocentriques locaux.
 */
export function computeObserverShadowConeGeometry3D(
  dataset: EphemerisDataset,
  tdbSec: number,
  preferredKind?: 'solar-moon-on-earth' | 'lunar-earth-on-moon',
): ShadowConeGeometry3D {
  const earth = interpolateBodyState(dataset, 'earth', tdbSec);
  const earthOrient = interpolateEarthOrientation(dataset, tdbSec);
  const sunLtGeo = solveLightTimeEmission(dataset, 'sun', earth.posM, tdbSec);
  const moonLtGeo = solveLightTimeEmission(dataset, 'moon', earth.posM, tdbSec);

  const appSunUnit = applyStellarAberration(normalize3(sunLtGeo.vectorToTargetM), earth.velMPerS);
  const appMoonUnit = applyStellarAberration(normalize3(moonLtGeo.vectorToTargetM), earth.velMPerS);
  const appSunPosM = add3(earth.posM, scale3(appSunUnit, sunLtGeo.distanceM));
  const appMoonPosM = add3(earth.posM, scale3(appMoonUnit, moonLtGeo.distanceM));

  const dSunEarth = sunLtGeo.distanceM;
  const dSunMoon = norm3(sub3(appMoonPosM, appSunPosM));
  const kind: 'solar-moon-on-earth' | 'lunar-earth-on-moon' =
    preferredKind ?? (dSunMoon < dSunEarth ? 'solar-moon-on-earth' : 'lunar-earth-on-moon');

  if (kind === 'lunar-earth-on-moon') {
    const { sunPosM, earthPosM, moonPosM } = getObserverLunarShadowLightPath(dataset, moonLtGeo);
    return computeShadowConeGeometry3D(
      sunPosM,
      earthPosM,
      moonPosM,
      earthOrient,
      'lunar-earth-on-moon',
    );
  }

  return computeShadowConeGeometry3D(
    appSunPosM,
    earth.posM,
    appMoonPosM,
    earthOrient,
    'solar-moon-on-earth',
  );
}

// ---------------------------------------------------------------------------
// 6. Solveurs 1D indépendants de la cadence (Brent minimisation & raffinement de racine)
// ---------------------------------------------------------------------------

/** Minimisation 1D de Brent sur `[ax, bx]` (précision temporelle `tolSec`). */
function brentMinimize(
  fn: (t: number) => number,
  ax: number,
  bx: number,
  tolSec = 1e-3,
  maxIter = 80,
): { readonly t: number; readonly value: number } {
  const CGOLD = 0.3819660112501051;
  let a = Math.min(ax, bx);
  let b = Math.max(ax, bx);
  let x = a + CGOLD * (b - a);
  let w = x;
  let v = x;
  let fx = fn(x);
  let fw = fx;
  let fv = fx;
  let d = 0;
  let e = 0;

  for (let iter = 0; iter < maxIter; iter++) {
    const xm = 0.5 * (a + b);
    const tol1 = tolSec * 0.5;
    const tol2 = 2 * tol1;
    if (Math.abs(x - xm) <= tol2 - 0.5 * (b - a)) {
      return { t: x, value: fx };
    }
    let useGolden = true;
    if (Math.abs(e) > tol1) {
      const r = (x - w) * (fx - fv);
      let q = (x - v) * (fx - fw);
      let p = (x - v) * q - (x - w) * r;
      q = 2 * (q - r);
      if (q > 0) p = -p;
      q = Math.abs(q);
      const etemp = e;
      e = d;
      if (Math.abs(p) < Math.abs(0.5 * q * etemp) && p > q * (a - x) && p < q * (b - x)) {
        d = p / q;
        const u = x + d;
        if (u - a < tol2 || b - u < tol2) {
          d = x < xm ? tol1 : -tol1;
        }
        useGolden = false;
      }
    }
    if (useGolden) {
      e = x >= xm ? a - x : b - x;
      d = CGOLD * e;
    }
    const u = Math.abs(d) >= tol1 ? x + d : x + (d >= 0 ? tol1 : -tol1);
    const fu = fn(u);
    if (fu <= fx) {
      if (u >= x) a = x;
      else b = x;
      v = w;
      fv = fw;
      w = x;
      fw = fx;
      x = u;
      fx = fu;
    } else {
      if (u < x) a = u;
      else b = u;
      if (fu <= fw || w === x) {
        v = w;
        fv = fw;
        w = u;
        fw = fu;
      } else if (fu <= fv || v === x || v === w) {
        v = u;
        fv = fu;
      }
    }
  }
  return { t: x, value: fx };
}

/** Raffinement de racine par bissection/sécante sur un intervalle encadrant `[tLo, tHi]` où `fn(tLo) * fn(tHi) <= 0`. */
function refineRootBracket(
  fn: (t: number) => number,
  tLo: number,
  tHi: number,
  fLoInput?: number,
  fHiInput?: number,
  tolSec = 5e-3,
): number {
  let a = tLo;
  let b = tHi;
  let fa = fLoInput ?? fn(a);
  let fb = fHiInput ?? fn(b);
  if (Math.abs(fa) === 0) return a;
  if (Math.abs(fb) === 0) return b;

  for (let i = 0; i < 80; i++) {
    if (Math.abs(b - a) <= tolSec) break;
    // Tentative sécante bornée, repli bissection pour robustesse absolue
    let mid = 0.5 * (a + b);
    if (fb !== fa) {
      const sec = a - (fa * (b - a)) / (fb - fa);
      if (sec > a + 0.1 * (b - a) && sec < b - 0.1 * (b - a)) {
        mid = sec;
      }
    }
    const fm = fn(mid);
    if (fm === 0) return mid;
    if ((fa < 0 && fm < 0) || (fa > 0 && fm > 0)) {
      a = mid;
      fa = fm;
    } else {
      b = mid;
      fb = fm;
    }
  }
  return 0.5 * (a + b);
}

/** Cherche un intervalle encadrant un changement de signe à gauche ou à droite de `tMin` (où `fn(tMin) < 0`). */
function findSignedRootFromMin(
  fn: (t: number) => number,
  tMin: number,
  tBound: number,
  stepSec: number,
  direction: -1 | 1,
): number | null {
  let prevT = tMin;
  let prevF = fn(tMin);
  if (prevF > 0) return null;

  let curT = tMin;
  let curStep = Math.max(1, stepSec);
  for (let guard = 0; guard < 10_000; guard++) {
    const nextT = direction > 0 ? Math.min(tBound, curT + curStep) : Math.max(tBound, curT - curStep);
    const nextF = fn(nextT);
    if (nextF >= 0) {
      return direction > 0
        ? refineRootBracket(fn, prevT, nextT, prevF, nextF)
        : refineRootBracket(fn, nextT, prevT, nextF, prevF);
    }
    if (nextT === tBound) {
      return null;
    }
    prevT = nextT;
    prevF = nextF;
    curT = nextT;
  }
  return null;
}

// ---------------------------------------------------------------------------
// 7. Recherche générique de contacts d'éclipse solaire (indépendante de la cadence)
// ---------------------------------------------------------------------------

export interface SolarContactSample {
  readonly d: number;
  readonly a: number;
  readonly b: number;
  readonly obscuration: number;
  readonly magnitude: number;
  readonly altitudeDeg?: number;
  readonly isAboveHorizon?: boolean;
  readonly inForeground?: boolean;
}

export interface FindSolarContactsOptions {
  readonly tStartSec: number;
  readonly tEndSec: number;
  readonly scanStepSec?: number;
  readonly site: ObserverSite;
  readonly formatUtcIso: (tSec: number) => string;
  readonly formatUt1Iso?: (tSec: number) => string;
}

/**
 * Recherche indépendante de la cadence d'affichage des contacts `C1, C2, MAX, C3, C4`
 * pour tout échantillonneur continu `(t) => { d, a, b, ... }`.
 *
 * - Trouve les minima par balayage + minimisation de Brent sur chaque voisinage (y compris
 *   une totalité entière comprise entre deux pas de balayage !).
 * - Détecte une tangence rasante sans changement de signe (`|g(t_min)| <= eps`) comme contact unique.
 */
export function findSolarEclipseContactsFromSampler(
  sampler: (tSec: number) => SolarContactSample,
  options: FindSolarContactsOptions,
): SolarEclipseContactTable {
  const { tStartSec, tEndSec, site, formatUtcIso, formatUt1Iso } = options;
  const span = tEndSec - tStartSec;
  const scanStepSec = Math.max(1, Math.min(options.scanStepSec ?? 180, span / 4));

  // Grille grossière pour repérer tous les voisinages candidats de minimum de séparation d
  const gridT: number[] = [];
  const gridGExt: number[] = [];
  for (let t = tStartSec; t < tEndSec; t += scanStepSec) {
    gridT.push(t);
    const s = sampler(t);
    gridGExt.push(s.inForeground === false ? Math.PI : s.d - (s.a + s.b));
  }
  gridT.push(tEndSec);
  const lastS = sampler(tEndSec);
  gridGExt.push(lastS.inForeground === false ? Math.PI : lastS.d - (lastS.a + lastS.b));

  // Trouver le meilleur minimum de g_ext sur tous les brackets locaux + les 2 meilleurs intervalles
  const gExtFn = (t: number): number => {
    const s = sampler(t);
    return s.inForeground === false ? Math.PI : s.d - (s.a + s.b);
  };
  const gIntFn = (t: number): number => {
    const s = sampler(t);
    return s.inForeground === false ? Math.PI : s.d - Math.abs(s.a - s.b);
  };

  let bestMinT = gridT[0];
  let bestMinVal = gridGExt[0];
  let bestIdx = 0;
  for (let i = 0; i < gridGExt.length; i++) {
    if (gridGExt[i] < bestMinVal) {
      bestMinVal = gridGExt[i];
      bestMinT = gridT[i];
      bestIdx = i;
    }
  }

  // Raffiner autour de tous les minima locaux + autour de l'indice minimal global
  const candidateBrackets: Array<[number, number]> = [];
  for (let i = 1; i < gridT.length - 1; i++) {
    if (gridGExt[i] <= gridGExt[i - 1] && gridGExt[i] <= gridGExt[i + 1]) {
      candidateBrackets.push([gridT[i - 1], gridT[i + 1]]);
    }
  }
  // Ajoute aussi l'encadrement large autour du meilleur point de grille (couvre un minimum entre 2 frames)
  const bLo = gridT[Math.max(0, bestIdx - 1)];
  const bHi = gridT[Math.min(gridT.length - 1, bestIdx + 1)];
  candidateBrackets.push([bLo, bHi]);
  // Si la grille est très grossière (ex. <= 16 intervalles dans un test inter-images), inspecte chaque intervalle
  if (gridT.length <= 24) {
    for (let i = 0; i < gridT.length - 1; i++) {
      candidateBrackets.push([gridT[i], gridT[i + 1]]);
    }
  }

  for (const [lo, hi] of candidateBrackets) {
    if (hi <= lo) continue;
    const m = brentMinimize(gExtFn, lo, hi, 1e-3);
    if (m.value < bestMinVal) {
      bestMinVal = m.value;
      bestMinT = m.t;
    }
  }

  const maxSample = sampler(bestMinT);
  const makeEvent = (
    code: 'C1' | 'C2' | 'MAX' | 'C3' | 'C4',
    labelFr: string,
    tSec: number,
    isGrazing = false,
  ): EclipseContactEvent => {
    const s = sampler(tSec);
    return {
      code,
      labelFr,
      tdbSec: tSec,
      utcIso: formatUtcIso(tSec),
      ut1Iso: formatUt1Iso ? formatUt1Iso(tSec) : undefined,
      isGrazing: isGrazing || undefined,
      obscuration: s.obscuration,
      magnitude: s.magnitude,
      altitudeDeg: s.altitudeDeg,
      isAboveHorizon: s.isAboveHorizon,
    };
  };

  // Aucune éclipse : minimum externe strictement positif au-delà de la tolérance de tangence
  if (maxSample.inForeground === false || bestMinVal > TANGENCY_EPS_RAD) {
    return {
      site,
      kind: 'none',
      contacts: [],
      c1: null,
      c2: null,
      max: null,
      c3: null,
      c4: null,
      totalityDurationSec: 0,
      annularityDurationSec: 0,
      maxObscuration: 0,
      maxMagnitude: 0,
      isVisibleAboveHorizonAtMax: false,
    };
  }

  // Tangence externe rasante sans changement de signe -> contact unique
  if (Math.abs(bestMinVal) <= TANGENCY_EPS_RAD) {
    const grazing = makeEvent('C1', 'La Lune frôle le bord du Soleil', bestMinT, true);
    return {
      site,
      kind: 'partial',
      contacts: [grazing],
      c1: grazing,
      c2: null,
      max: grazing,
      c3: null,
      c4: null,
      totalityDurationSec: 0,
      annularityDurationSec: 0,
      maxObscuration: maxSample.obscuration,
      maxMagnitude: maxSample.magnitude,
      isVisibleAboveHorizonAtMax: maxSample.isAboveHorizon ?? true,
    };
  }

  // Contacts externes C1 et C4 (changements de signe de d - (a + b) de part et d'autre de bestMinT)
  const searchStep = Math.min(scanStepSec, Math.max(10, span / 64));
  const tC1 = findSignedRootFromMin(gExtFn, bestMinT, tStartSec, searchStep, -1);
  const tC4 = findSignedRootFromMin(gExtFn, bestMinT, tEndSec, searchStep, 1);

  const c1 = tC1 !== null ? makeEvent('C1', 'Début de l’éclipse', tC1) : null;
  const c4 = tC4 !== null ? makeEvent('C4', 'Fin de l’éclipse', tC4) : null;

  // Raffine aussi le minimum de d (ou de g_int) pour la phase maximale et les contacts internes C2/C3
  const intWindowLo = tC1 ?? Math.max(tStartSec, bestMinT - scanStepSec);
  const intWindowHi = tC4 ?? Math.min(tEndSec, bestMinT + scanStepSec);
  const minInt = brentMinimize(gIntFn, intWindowLo, intWindowHi, 1e-3);
  const maxRefined = brentMinimize((t) => sampler(t).d, intWindowLo, intWindowHi, 1e-3);
  const maxEvent = makeEvent('MAX', 'Maximum de l’éclipse', maxRefined.t);
  const maxRefSample = sampler(maxRefined.t);

  let c2: EclipseContactEvent | null = null;
  let c3: EclipseContactEvent | null = null;
  let kind: EclipseKind = 'partial';
  let totalityDurationSec = 0;
  let annularityDurationSec = 0;

  if (minInt.value < -TANGENCY_EPS_RAD) {
    const sInt = sampler(minInt.t);
    kind = sInt.b >= sInt.a ? 'total' : 'annular';
    const intStep = Math.max(1, Math.min(searchStep, (intWindowHi - intWindowLo) / 32));
    const tC2 = findSignedRootFromMin(gIntFn, minInt.t, intWindowLo, intStep, -1);
    const tC3 = findSignedRootFromMin(gIntFn, minInt.t, intWindowHi, intStep, 1);
    if (tC2 !== null) {
      c2 = makeEvent(
        'C2',
        kind === 'total' ? 'Début de la totalité' : 'Début de l’anneau',
        tC2,
      );
    }
    if (tC3 !== null) {
      c3 = makeEvent(
        'C3',
        kind === 'total' ? 'Fin de la totalité' : 'Fin de l’anneau',
        tC3,
      );
    }
    if (tC2 !== null && tC3 !== null) {
      const dur = Math.max(0, tC3 - tC2);
      if (kind === 'total') totalityDurationSec = dur;
      else annularityDurationSec = dur;
    }
  } else if (Math.abs(minInt.value) <= TANGENCY_EPS_RAD) {
    const sInt = sampler(minInt.t);
    kind = sInt.b >= sInt.a ? 'total' : 'annular';
    c2 = makeEvent('C2', kind === 'total' ? 'Totalité d’un seul instant' : 'Anneau d’un seul instant', minInt.t, true);
  }

  const contacts: EclipseContactEvent[] = [];
  if (c1) contacts.push(c1);
  if (c2) contacts.push(c2);
  contacts.push(maxEvent);
  if (c3) contacts.push(c3);
  if (c4) contacts.push(c4);

  return {
    site,
    kind,
    contacts,
    c1,
    c2,
    max: maxEvent,
    c3,
    c4,
    totalityDurationSec,
    annularityDurationSec,
    maxObscuration: maxRefSample.obscuration,
    maxMagnitude: maxRefSample.magnitude,
    isVisibleAboveHorizonAtMax: maxRefSample.isAboveHorizon ?? true,
  };
}

/** Interpole UT1 - UTC (en secondes) à un instant TDB donné dans le jeu de données. */
function interpolateUt1MinusUtcSec(dataset: EphemerisDataset, tdbSec: number): number {
  const samples = dataset.earthOrientation.samples;
  if (samples.length === 0) return 0;
  if (tdbSec <= samples[0].tdbSec) return samples[0].ut1MinusUtcSec;
  if (tdbSec >= samples[samples.length - 1].tdbSec) return samples[samples.length - 1].ut1MinusUtcSec;
  let lo = 0;
  let hi = samples.length - 2;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (samples[mid].tdbSec <= tdbSec) {
      if (tdbSec < samples[mid + 1].tdbSec) {
        const u = (tdbSec - samples[mid].tdbSec) / (samples[mid + 1].tdbSec - samples[mid].tdbSec);
        return samples[mid].ut1MinusUtcSec + u * (samples[mid + 1].ut1MinusUtcSec - samples[mid].ut1MinusUtcSec);
      }
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return samples[0].ut1MinusUtcSec;
}

function formatTdbAsUt1Iso(dataset: EphemerisDataset, tdbSec: number): string {
  const utcIso = tdbSecToUtcIso(tdbSec, dataset.taiMinusUtcSec);
  const dut1 = interpolateUt1MinusUtcSec(dataset, tdbSec);
  const ms = Date.parse(utcIso) + Math.round(dut1 * 1000);
  return new Date(ms).toISOString();
}

/**
 * Calcule la table complète des contacts d'éclipse solaire pour un site WGS84 sur la fenêtre d'un jeu DE441.
 */
export function findSolarEclipseContacts(
  dataset: EphemerisDataset,
  site: ObserverSite,
  windowStartTdbSec?: number,
  windowEndTdbSec?: number,
): SolarEclipseContactTable {
  const tStartSec = windowStartTdbSec ?? Math.max(dataset.displayStartTdbSec, dataset.validStartTdbSec + 600);
  const tEndSec = windowEndTdbSec ?? dataset.displayEndTdbSec;

  return findSolarEclipseContactsFromSampler(
    (t) => {
      const { sunTopocentric, solarEclipse } = computeObserverSolarStateAndEclipse(dataset, t, site);
      return {
        d: solarEclipse.angularSeparationRad,
        a: solarEclipse.sunAngularRadiusRad,
        b: solarEclipse.moonAngularRadiusRad,
        obscuration: solarEclipse.obscuration,
        magnitude: solarEclipse.magnitude,
        altitudeDeg: sunTopocentric.altitudeDeg,
        isAboveHorizon: sunTopocentric.isAboveHorizon,
        inForeground: solarEclipse.geometryStatus === 'valid',
      };
    },
    {
      tStartSec,
      tEndSec,
      scanStepSec: 180,
      site,
      formatUtcIso: (t) => tdbSecToUtcIso(t, dataset.taiMinusUtcSec),
      formatUt1Iso: (t) => formatTdbAsUt1Iso(dataset, t),
    },
  );
}

// ---------------------------------------------------------------------------
// 8. Recherche de contacts d'éclipse de Lune (P1, U1, U2, MAX, U3, U4, P4)
// ---------------------------------------------------------------------------

/**
 * Calcule la table complète des contacts du disque lunaire entier avec la pénombre et l'ombre
 * terrestre sur la fenêtre d'un jeu de données DE441.
 */
export function findLunarEclipseContacts(
  dataset: EphemerisDataset,
  effectiveUmbraScaleFactor = LUNAR_ECLIPSE_UMBRA_SCALE_FACTOR,
  windowStartTdbSec?: number,
  windowEndTdbSec?: number,
): LunarEclipseContactTable {
  const tStartSec = windowStartTdbSec ?? Math.max(dataset.displayStartTdbSec, dataset.validStartTdbSec + 600);
  const tEndSec = windowEndTdbSec ?? dataset.displayEndTdbSec;
  const span = tEndSec - tStartSec;
  const scanStepSec = Math.max(60, Math.min(300, span / 16));

  const evalAt = (t: number) => computeObserverLunarEclipseObservables(dataset, t, effectiveUmbraScaleFactor);
  const gP = (t: number) => {
    const o = evalAt(t);
    return o.angularSeparationFromAntiSunRad - (o.penumbraAngularRadiusRad + o.moonAngularRadiusRad);
  };
  const gUExt = (t: number) => {
    const o = evalAt(t);
    return o.angularSeparationFromAntiSunRad - (o.umbraAngularRadiusRad + o.moonAngularRadiusRad);
  };
  const gUInt = (t: number) => {
    const o = evalAt(t);
    return o.angularSeparationFromAntiSunRad - (o.umbraAngularRadiusRad - o.moonAngularRadiusRad);
  };

  // Repérer le minimum de séparation à l'axe antisolaire sur la fenêtre
  let bestT = tStartSec;
  let bestD = Number.POSITIVE_INFINITY;
  const gridT: number[] = [];
  const gridD: number[] = [];
  for (let t = tStartSec; t < tEndSec; t += scanStepSec) {
    const d = evalAt(t).angularSeparationFromAntiSunRad;
    gridT.push(t);
    gridD.push(d);
    if (d < bestD) {
      bestD = d;
      bestT = t;
    }
  }
  gridT.push(tEndSec);
  const endD = evalAt(tEndSec).angularSeparationFromAntiSunRad;
  gridD.push(endD);
  if (endD < bestD) {
    bestD = endD;
    bestT = tEndSec;
  }

  const bestIdx = gridT.indexOf(bestT);
  const bLo = gridT[Math.max(0, bestIdx - 1)];
  const bHi = gridT[Math.min(gridT.length - 1, bestIdx + 1)];
  const minSep = brentMinimize((t) => evalAt(t).angularSeparationFromAntiSunRad, bLo, bHi, 1e-2);
  const tMax = minSep.t;
  const maxObs = evalAt(tMax);

  const makeLunarEvent = (
    code: 'P1' | 'U1' | 'U2' | 'MAX' | 'U3' | 'U4' | 'P4',
    labelFr: string,
    tSec: number,
  ): EclipseContactEvent => {
    const o = evalAt(tSec);
    return {
      code,
      labelFr,
      tdbSec: tSec,
      utcIso: tdbSecToUtcIso(tSec, dataset.taiMinusUtcSec),
      ut1Iso: formatTdbAsUt1Iso(dataset, tSec),
      obscuration: o.umbralObscuration,
      magnitude: o.umbralMagnitude,
    };
  };

  if (gP(tMax) > TANGENCY_EPS_RAD) {
    return {
      phase: 'none',
      effectiveUmbraScaleFactor,
      shadowModelVersion: LUNAR_ECLIPSE_SHADOW_MODEL_VERSION,
      contacts: [],
      p1: null,
      u1: null,
      u2: null,
      max: null,
      u3: null,
      u4: null,
      p4: null,
      totalityDurationSec: 0,
      maxUmbralMagnitude: maxObs.umbralMagnitude,
      maxPenumbralMagnitude: maxObs.penumbralMagnitude,
    };
  }

  const step = Math.min(scanStepSec, 180);
  const tP1 = findSignedRootFromMin(gP, tMax, tStartSec, step, -1);
  const tP4 = findSignedRootFromMin(gP, tMax, tEndSec, step, 1);
  const tU1 = gUExt(tMax) < 0 ? findSignedRootFromMin(gUExt, tMax, tStartSec, step, -1) : null;
  const tU4 = gUExt(tMax) < 0 ? findSignedRootFromMin(gUExt, tMax, tEndSec, step, 1) : null;
  const tU2 = gUInt(tMax) < 0 ? findSignedRootFromMin(gUInt, tMax, tStartSec, step, -1) : null;
  const tU3 = gUInt(tMax) < 0 ? findSignedRootFromMin(gUInt, tMax, tEndSec, step, 1) : null;

  const p1 = tP1 !== null ? makeLunarEvent('P1', 'Entrée dans la demi-ombre (pénombre)', tP1) : null;
  const u1 = tU1 !== null ? makeLunarEvent('U1', 'Entrée dans l’ombre centrale', tU1) : null;
  const u2 = tU2 !== null ? makeLunarEvent('U2', 'Début de la totalité', tU2) : null;
  const max = makeLunarEvent('MAX', 'Maximum de l’éclipse', tMax);
  const u3 = tU3 !== null ? makeLunarEvent('U3', 'Fin de la totalité', tU3) : null;
  const u4 = tU4 !== null ? makeLunarEvent('U4', 'Sortie de l’ombre centrale', tU4) : null;
  const p4 = tP4 !== null ? makeLunarEvent('P4', 'Sortie de la demi-ombre (pénombre)', tP4) : null;

  const contacts = [p1, u1, u2, max, u3, u4, p4].filter((e): e is EclipseContactEvent => e !== null);
  const phase: LunarEclipsePhase =
    u2 && u3 ? 'total' : u1 && u4 ? 'partial' : 'penumbral';
  const totalityDurationSec = tU2 !== null && tU3 !== null ? Math.max(0, tU3 - tU2) : 0;

  return {
    phase,
    effectiveUmbraScaleFactor,
    shadowModelVersion: LUNAR_ECLIPSE_SHADOW_MODEL_VERSION,
    contacts,
    p1,
    u1,
    u2,
    max,
    u3,
    u4,
    p4,
    totalityDurationSec,
    maxUmbralMagnitude: maxObs.umbralMagnitude,
    maxPenumbralMagnitude: maxObs.penumbralMagnitude,
  };
}
