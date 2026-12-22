/**
 * Moteur d'état du monde de l'Observatoire cosmique (`physics/world.ts`).
 *
 * Responsabilités Jalon 1 & Jalon 2 :
 * - Un seul moteur publie une révision atomique (`WorldSnapshot`) consommée à l'identique
 *   par la vue 2D, la vue WebGPU principale et la vue PiP « Depuis la Terre ».
 * - Mode **Observer** sur éphémérides JPL DE441 versionnées, sans extrapolation silencieuse,
 *   avec observables complets de phases lunaires, d'éclipses solaires locales, d'éclipses de Lune
 *   et de géométrie 3D des cônes d'ombre.
 * - Mode **Expérimenter** sur noyau dynamique **Velocity Verlet** (`Float64Array`, ICRF) :
 *   - Initialise simultanément une **variante** et un **essai témoin** (`witness`) avec le même état
 *     initial géométrique DE441, les $\mu_0$ individuels (jamais de double comptage de barycentre),
 *     le même solveur et le même pas fixe `h`.
 *   - Lois dynamiques actives : `lunarOrbitalInclinationDeg` (rotation autour de la ligne des nœuds
 *     conservant le barycentre Terre–Lune), `earthMoonDistanceM` (conservation vitesse relative et
 *     barycentre, refus sous contact), `gravityScale`, `massScale`, `bodyMagnification`.
 *   - Instantanés déterministes & retour arrière (`rewindToTick`), gestion de fin de rôle sur impact
 *     et retour à **Observer** au même instant dans la fenêtre couverte ou à l'origine de la branche.
 * - Pipeline de commandes idempotent : déduplication par `commandId` STRICTEMENT AVANT la
 *   vérification d'existence du corps, refus explicite de tout conflit `(tick, sequence)`, charge
 *   différente, version/unité/borne invalide, branche inactive ou corps disparu.
 */

import type {
  BodyId,
  BodyStateSnapshot,
  CameraBasis,
  CommandReceipt,
  CommandRejectionCode,
  CosmosCommand,
  CosmosEngineListener,
  CosmosMode,
  CosmosWorldApi,
  EphemerisDataset,
  ExperimentBranchSideSnapshot,
  ExperimentBranchState,
  ExperimentReplayState,
  LunarEclipseContactTable,
  LunarEclipseObservables,
  LunarOrbitTrajectory,
  LunarPhaseObservables,
  LunationPrincipalPhases,
  ObserverSite,
  OpenExperimentBranchOptions,
  Quat,
  ScaleStratum,
  SetInstantResult,
  ShadowConeGeometry3D,
  SolarEclipseContactTable,
  SolarEclipseObservables,
  TopocentricCoordinates,
  Vec3,
  WorldSnapshot,
} from '../types';
import { COSMOS_CATALOG, validateDynamicBodyList } from './catalog';
import {
  computeEffectiveMuM3PerS2,
  computeInertialMassKg,
  COSMOS_PARAMETER_REGISTRY,
  DEG_TO_RAD,
  EARTH_MEAN_RADIUS_M,
  LIGHT_TIME_SAFETY_MARGIN_SEC,
  MOON_MEAN_RADIUS_M,
  OBSERVER_SITE_PARIS,
  RAD_TO_DEG,
  WGS84_A_METERS,
} from './constants';
import {
  computeInstantaneousSolarStateAndEclipse,
  computeLunarEclipseLocalView,
  computeObserverLunarEclipseObservables,
  computeObserverShadowConeGeometry3D,
  computeObserverSolarStateAndEclipse,
  computeShadowConeGeometry3D,
  evaluateLunarEclipseGeometry,
  findLunarEclipseContacts,
  findSolarEclipseContacts,
} from './eclipses';
import {
  add3,
  classifyCalendarLunarPhase,
  computeEnuBasisItrs,
  computeExperimentalEarthOrientation,
  computeLunarOrientationBodyToIcrf,
  computeObserverLunarObservables,
  computeOrthographicIlluminatedFraction,
  cross3,
  dot3,
  gcrsToTrueEclipticOfDate,
  geodeticToItrsM,
  getLunationPrincipalPhases,
  interpolateBodyState,
  interpolateEarthOrientation,
  norm3,
  normalize3,
  normalizeOrbitSampleCount,
  projectLitDirectionOnCamera,
  rotateVecByQuat,
  rotateVecByQuatConj,
  sampleLunarOrbitGeocentric,
  scale3,
  sub3,
  tdbSecToUtcIso,
  trueOfDateToGcrs,
  utcIsoToTdbSec,
  validateEphemerisDataset,
} from './ephemeris';
import { createDefaultFrameHierarchy } from './frames';
import {
  applyEarthMoonDistanceTransform,
  applyLunarOrbitalInclinationTransform,
  computeLunarLineOfNodesIcrf,
  NBodyIntegrator,
  type IntegratorBodyInit,
  type IntegratorStateSnapshot,
} from './integrator';

export const COSMOS_STATE_SCHEMA_VERSION = 'cosmos-state/1.0' as const;
export const COSMOS_COMMAND_SCHEMA_VERSION = 'cosmos-command/1.0' as const;
export const COSMOS_MODEL_ID = 'lunar-ephemeris-de441';
export const COSMOS_MODEL_VERSION = '1.2.0';

/** Paramètres du Jalon 1 (présentation uniquement, conservé pour compatibilité des tests dédiés). */
export const MILESTONE_1_ENABLED_PARAMETERS: readonly string[] = Object.freeze([
  'bodyMagnification',
]);

/** Paramètres dynamiques et de présentation intégrés au Jalon 2 (Velocity Verlet + témoin). */
export const MILESTONE_2_ENABLED_PARAMETERS: readonly string[] = Object.freeze([
  'bodyMagnification',
  'gravityScale',
  'massScale',
  'earthMoonDistanceM',
  'lunarOrbitalInclinationDeg',
]);

const IDENTITY_QUAT: Quat = Object.freeze([0, 0, 0, 1]);
const AVAILABLE_SCALES: readonly ScaleStratum[] = Object.freeze([
  'body',
  'earth-moon',
  'solar-system',
  'galaxy',
  'local-group',
]);
/** Date et heure lisibles, sans fuseau : l’appelant précise « UTC ». */
const readableUtcFr = (utcIso: string): string =>
  new Date(utcIso).toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short', timeZone: 'UTC' });

const DEFAULT_EXPERIMENT_STEP_SEC = 60;
const DEFAULT_MAX_HISTORY_SNAPSHOTS = 2000;
const EXPERIMENT_LIGHT_TIME_NOTE =
  'Dans ton réglage, les astres sont dessinés là où ils sont à cet instant, sans attendre que leur lumière nous parvienne.';
const EXPERIMENT_EARTH_ROTATION_NOTE =
  'Ton réglage a dépassé les dates où les positions réelles sont connues ici. La Terre y tourne à vitesse constante. « Revenir au vrai ciel » te ramène au moment où tu as créé ton réglage.';

interface RecordedCommand {
  readonly command: CosmosCommand;
  readonly payloadSignature: string;
  readonly receipt: CommandReceipt;
}

interface BranchHistoryEntry {
  readonly tick: number;
  readonly instantTdbSec: number;
  readonly variantSnap: IntegratorStateSnapshot;
  readonly witnessSnap: IntegratorStateSnapshot;
  readonly activeParameters: Readonly<Record<string, number>>;
  readonly appliedInclinationDeg: number;
  readonly appliedEarthMoonDistanceM: number | null;
}

interface ActiveExperimentBranch {
  readonly branchId: string;
  readonly originTdbSec: number;
  readonly originUtcIso: string;
  readonly originSite: ObserverSite;
  readonly stepSec: number;
  readonly maxHistorySnapshots: number;
  readonly lineOfNodesIcrfUnit: Vec3;
  readonly baseEarthPosM: Vec3;
  readonly baseEarthVelMPerS: Vec3;
  readonly baseMoonPosM: Vec3;
  readonly baseMoonVelMPerS: Vec3;
  readonly baseEarthMoonDistanceM: number;
  readonly variant: NBodyIntegrator;
  readonly witness: NBodyIntegrator;
  appliedInclinationDeg: number;
  appliedEarthMoonDistanceM: number | null;
  readonly historyByTick: Map<number, BranchHistoryEntry>;
  earliestAvailableTick: number;
}

export interface CreateCosmosWorldOptions {
  readonly dataset: EphemerisDataset;
  readonly initialUtcIso?: string;
  readonly initialTdbSec?: number;
  readonly initialSite?: ObserverSite;
  /**
   * Permet de restreindre la liste des paramètres actifs (par ex. tests du pipeline Jalon 1).
   * Par défaut, toutes les lois intégrées du Jalon 2 sont actives.
   */
  readonly enabledParametersForTest?: readonly string[];
}

function validatedSite(site: ObserverSite): ObserverSite {
  if (
    !Number.isFinite(site.latitudeDeg) ||
    site.latitudeDeg < -90 ||
    site.latitudeDeg > 90 ||
    !Number.isFinite(site.longitudeDeg) ||
    site.longitudeDeg < -180 ||
    site.longitudeDeg > 180 ||
    !Number.isFinite(site.altitudeMeters)
  ) {
    throw new RangeError('Coordonnées WGS84 du site invalides.');
  }
  return Object.freeze({ ...site });
}

function buildPayloadSignature(cmd: CosmosCommand): string {
  return JSON.stringify({
    schemaVersion: cmd.schemaVersion ?? COSMOS_COMMAND_SCHEMA_VERSION,
    modelVersion: cmd.modelVersion ?? COSMOS_MODEL_VERSION,
    branchId: cmd.branchId,
    tick: cmd.tick,
    sequence: cmd.sequence,
    parameter: cmd.parameter,
    bodyId: cmd.bodyId ?? null,
    value: cmd.value,
    unit: cmd.unit,
  });
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/**
 * Calcule une polyligne 3D (96 points) représentant l'orbite géocentrique osculatrice instantanée
 * de la Lune autour de la Terre (en ICRF, mètres) pour visualiser côte à côte témoin vs variante.
 */
function sampleOsculatingLunarOrbitM(
  earthPosM: Vec3,
  earthVelMPerS: Vec3,
  moonPosM: Vec3,
  moonVelMPerS: Vec3,
  muTotalM3PerS2: number,
  sampleCount = 96,
): readonly Vec3[] {
  const rVec = sub3(moonPosM, earthPosM);
  const vVec = sub3(moonVelMPerS, earthVelMPerS);
  const r = norm3(rVec);
  const v = norm3(vVec);
  if (!(r > 0)) return [];

  // Gravité coupée ou trajectoire quasi rectiligne : segment inertiel autour de la position courante
  if (!(muTotalM3PerS2 > 0)) {
    const pts: Vec3[] = [];
    const spanSec = 4 * 86_400;
    for (let i = 0; i < sampleCount; i++) {
      const dt = ((i / (sampleCount - 1)) - 0.5) * spanSec;
      pts.push(add3(rVec, scale3(vVec, dt)));
    }
    return Object.freeze(pts);
  }

  const hVec = cross3(rVec, vVec);
  const hNorm = norm3(hVec);
  if (hNorm < 1e-6) {
    return Object.freeze([rVec]);
  }

  const eps = 0.5 * v * v - muTotalM3PerS2 / r;
  // Vecteur excentricité e = (v × h) / μ - r̂
  const eVec = sub3(scale3(cross3(vVec, hVec), 1 / muTotalM3PerS2), scale3(rVec, 1 / r));
  const ecc = norm3(eVec);
  const pParam = (hNorm * hNorm) / muTotalM3PerS2;

  const hUnit = scale3(hVec, 1 / hNorm);
  const pAxis = ecc > 1e-8 ? scale3(eVec, 1 / ecc) : normalize3(rVec);
  const qAxis = normalize3(cross3(hUnit, pAxis));

  const pts: Vec3[] = [];
  if (eps < 0 && ecc < 0.98) {
    // Orbite elliptique fermée
    for (let i = 0; i < sampleCount; i++) {
      const nu = (2 * Math.PI * i) / (sampleCount - 1);
      const rad = pParam / (1 + ecc * Math.cos(nu));
      const x = rad * Math.cos(nu);
      const y = rad * Math.sin(nu);
      pts.push(add3(scale3(pAxis, x), scale3(qAxis, y)));
    }
  } else {
    // Trajectoire parabolique ou hyperbolique : arc autour de l'anomalie vraie courante
    const cosNu0 = clamp(dot3(normalize3(rVec), pAxis), -1, 1);
    const sinNu0 = dot3(normalize3(rVec), qAxis);
    const nu0 = Math.atan2(sinNu0, cosNu0);
    const maxNu = ecc > 1 ? Math.acos(-1 / ecc) * 0.85 : Math.PI * 0.85;
    const lo = Math.max(-maxNu, nu0 - 1.2);
    const hi = Math.min(maxNu, nu0 + 1.2);
    for (let i = 0; i < sampleCount; i++) {
      const nu = lo + ((hi - lo) * i) / (sampleCount - 1);
      const denom = 1 + ecc * Math.cos(nu);
      if (denom <= 1e-4) continue;
      const rad = pParam / denom;
      pts.push(add3(scale3(pAxis, rad * Math.cos(nu)), scale3(qAxis, rad * Math.sin(nu))));
    }
  }
  return Object.freeze(pts);
}

/**
 * Calcule les observables de phase lunaire depuis la géométrie instantanée d'une branche expérimentale
 * (sans table apparente ni correction du temps de propagation).
 */
function computeInstantaneousLunarObservables(
  sunPosM: Vec3,
  earthPosM: Vec3,
  moonPosM: Vec3,
  earthOrientationItrsToGcrs: Quat,
  tdbSec: number,
  site: ObserverSite,
  dataset: EphemerisDataset,
  moonRadiusM = MOON_MEAN_RADIUS_M,
): LunarPhaseObservables {
  const siteItrsM = geodeticToItrsM(site);
  const siteGcrsM = rotateVecByQuat(earthOrientationItrsToGcrs, siteItrsM);
  const obsPosM = add3(earthPosM, siteGcrsM);

  const vecObsToMoon = sub3(moonPosM, obsPosM);
  const distMoonM = Math.max(1, norm3(vecObsToMoon));
  const dirToMoonGcrs = scale3(vecObsToMoon, 1 / distMoonM);

  const dirToMoonItrs = rotateVecByQuatConj(earthOrientationItrsToGcrs, dirToMoonGcrs);
  const enu = computeEnuBasisItrs(site);
  const east = dot3(dirToMoonItrs, enu.east);
  const north = dot3(dirToMoonItrs, enu.north);
  const up = dot3(dirToMoonItrs, enu.up);

  const altitudeDeg = Math.asin(clamp(up, -1, 1)) * RAD_TO_DEG;
  const azimuthDeg = ((Math.atan2(east, north) * RAD_TO_DEG) % 360 + 360) % 360;
  const angularRadiusDeg =
    distMoonM > moonRadiusM ? Math.asin(moonRadiusM / distMoonM) * RAD_TO_DEG : 90;
  const discHorizonStatus: TopocentricCoordinates['discHorizonStatus'] =
    altitudeDeg - angularRadiusDeg > 0
      ? 'above'
      : altitudeDeg + angularRadiusDeg < 0
        ? 'below'
        : 'crossing';
  const isAboveHorizon = discHorizonStatus !== 'below';

  const topocentric: TopocentricCoordinates = {
    azimuthDeg,
    altitudeDeg,
    distanceM: distMoonM,
    enuUnit: [east, north, up],
    angularRadiusDeg,
    isAboveHorizon,
    discHorizonStatus,
  };

  const sunDirFromMoon = normalize3(sub3(sunPosM, moonPosM));
  const observerDirFromMoon = normalize3(sub3(obsPosM, moonPosM));
  const geocentricDirFromMoon = normalize3(sub3(earthPosM, moonPosM));

  const illuminatedFraction = computeOrthographicIlluminatedFraction(
    sunDirFromMoon,
    observerDirFromMoon,
  );
  const geocentricIlluminatedFraction = computeOrthographicIlluminatedFraction(
    sunDirFromMoon,
    geocentricDirFromMoon,
  );
  const phaseAngleDeg =
    Math.acos(clamp(dot3(sunDirFromMoon, observerDirFromMoon), -1, 1)) * RAD_TO_DEG;

  const dsForEquator =
    tdbSec >= dataset.validStartTdbSec && tdbSec <= dataset.validEndTdbSec ? dataset : undefined;
  const moonEcl = gcrsToTrueEclipticOfDate(normalize3(sub3(moonPosM, earthPosM)), tdbSec, dsForEquator);
  const sunEcl = gcrsToTrueEclipticOfDate(normalize3(sub3(sunPosM, earthPosM)), tdbSec, dsForEquator);
  const lonMoon = Math.atan2(moonEcl[1], moonEcl[0]);
  const lonSun = Math.atan2(sunEcl[1], sunEcl[0]);
  const elongationDeg = ((((lonMoon - lonSun) * RAD_TO_DEG) % 360) + 360) % 360;
  const cal = classifyCalendarLunarPhase(elongationDeg);

  const northPoleTrueGcrs = normalize3(trueOfDateToGcrs([0, 0, 1], tdbSec, dsForEquator));
  const upCelestial = normalize3(
    sub3(northPoleTrueGcrs, scale3(dirToMoonGcrs, dot3(northPoleTrueGcrs, dirToMoonGcrs))),
  );
  const rightCelestial = normalize3(cross3(dirToMoonGcrs, upCelestial));
  const celestialBasis: CameraBasis = {
    right: rightCelestial,
    up: upCelestial,
    forward: dirToMoonGcrs,
  };

  const zenithGcrs = normalize3(rotateVecByQuat(earthOrientationItrsToGcrs, enu.up));
  const zenithPerp = sub3(zenithGcrs, scale3(dirToMoonGcrs, dot3(zenithGcrs, dirToMoonGcrs)));
  const upLocal = norm3(zenithPerp) > 1e-6 ? normalize3(zenithPerp) : upCelestial;
  const rightLocal = normalize3(cross3(dirToMoonGcrs, upLocal));
  const localBasis: CameraBasis = {
    right: rightLocal,
    up: upLocal,
    forward: dirToMoonGcrs,
  };

  const litDirectionCelestial = projectLitDirectionOnCamera(
    sunDirFromMoon,
    observerDirFromMoon,
    celestialBasis,
    'celestial-north-to-east',
  );
  const litDirectionLocal = projectLitDirectionOnCamera(
    sunDirFromMoon,
    observerDirFromMoon,
    localBasis,
    'local-vertical',
  );

  const sun2dNorm = Math.hypot(sunEcl[0], sunEcl[1]) || 1;
  const moon2dNorm = Math.hypot(moonEcl[0], moonEcl[1]) || 1;

  return {
    illuminatedFraction,
    geocentricIlluminatedFraction,
    phaseAngleDeg,
    apparentEclipticElongationDeg: elongationDeg,
    lunarEclipticLatitudeDeg: Math.atan2(moonEcl[2], Math.hypot(moonEcl[0], moonEcl[1])) * RAD_TO_DEG,
    isWaxing: cal.isWaxing,
    calendarPhaseKey: cal.key,
    calendarPhaseNameFr: cal.nameFr,
    isExactPrincipalPhaseEvent: cal.isExactPrincipalEvent,
    sunDirFromMoon,
    observerDirFromMoon,
    earthOffsetFromMoonM: sub3(earthPosM, moonPosM),
    sunDistanceFromMoonM: norm3(sub3(sunPosM, moonPosM)),
    orientationBodyToIcrfAtEmission: computeLunarOrientationBodyToIcrf(tdbSec),
    topocentric,
    celestialNorthPoleGcrs: northPoleTrueGcrs,
    litDirectionCelestial,
    litDirectionLocal,
    moonOrbitalAngleRad: elongationDeg * DEG_TO_RAD,
    sunDirectionEcliptic2D: [sunEcl[0] / sun2dNorm, sunEcl[1] / sun2dNorm],
    moonDirectionEcliptic2D: [moonEcl[0] / moon2dNorm, moonEcl[1] / moon2dNorm],
    horizonLabelFr: isAboveHorizon ? null : 'Lune sous l’horizon',
  };
}

/**
 * Construit un état `LunarPhaseObservables` honnêtement suspendu lorsqu'une fusion inélastique
 * a mis fin au rôle du Soleil (`!hasSun` -> éclairage nul, direction lumineuse indéfinie)
 * et/ou de la Terre (`!hasEarth` -> site WGS84 indisponible, `isAboveHorizon: false`),
 * ou lorsque la Lune elle-même a fusionné (`!hasMoon`).
 */
function buildSuspendedLunarObservables(params: {
  readonly hasSun: boolean;
  readonly hasEarth: boolean;
  readonly hasMoon: boolean;
  readonly sunPosM?: Vec3;
  readonly earthPosM?: Vec3;
  readonly moonPosM?: Vec3;
  readonly moonRadiusM?: number;
  readonly earthOrientationItrsToGcrs: Quat;
  readonly tdbSec: number;
  readonly site: ObserverSite;
  readonly dataset: EphemerisDataset;
}): LunarPhaseObservables {
  const {
    hasSun,
    hasEarth,
    hasMoon,
    sunPosM,
    earthPosM,
    moonPosM,
    moonRadiusM = MOON_MEAN_RADIUS_M,
    earthOrientationItrsToGcrs,
    tdbSec,
    site,
    dataset,
  } = params;

  const undefinedCelestial = Object.freeze({
    orientationConvention: 'celestial-north-to-east' as const,
    positionAngleDeg: null,
    screenRight: 0,
    screenUp: 0,
    screenAngleRad: null,
    isDirectionDefined: false,
  });
  const undefinedLocal = Object.freeze({
    orientationConvention: 'local-vertical' as const,
    positionAngleDeg: null,
    screenRight: 0,
    screenUp: 0,
    screenAngleRad: null,
    isDirectionDefined: false,
  });

  let topocentric: TopocentricCoordinates;
  let observerDirFromMoon: Vec3 = [1, 0, 0];
  let horizonLabelFr: string | null;

  if (hasEarth && hasMoon && earthPosM && moonPosM) {
    const siteItrsM = geodeticToItrsM(site);
    const siteGcrsM = rotateVecByQuat(earthOrientationItrsToGcrs, siteItrsM);
    const obsPosM = add3(earthPosM, siteGcrsM);
    const vecObsToMoon = sub3(moonPosM, obsPosM);
    const distMoonM = Math.max(1, norm3(vecObsToMoon));
    const dirToMoonGcrs = scale3(vecObsToMoon, 1 / distMoonM);
    const dirToMoonItrs = rotateVecByQuatConj(earthOrientationItrsToGcrs, dirToMoonGcrs);
    const enu = computeEnuBasisItrs(site);
    const east = dot3(dirToMoonItrs, enu.east);
    const north = dot3(dirToMoonItrs, enu.north);
    const up = dot3(dirToMoonItrs, enu.up);
    const altitudeDeg = Math.asin(clamp(up, -1, 1)) * RAD_TO_DEG;
    const azimuthDeg = ((Math.atan2(east, north) * RAD_TO_DEG) % 360 + 360) % 360;
    const angularRadiusDeg =
      distMoonM > moonRadiusM ? Math.asin(moonRadiusM / distMoonM) * RAD_TO_DEG : 90;
    const discHorizonStatus: TopocentricCoordinates['discHorizonStatus'] =
      altitudeDeg - angularRadiusDeg > 0
        ? 'above'
        : altitudeDeg + angularRadiusDeg < 0
          ? 'below'
          : 'crossing';
    const isAboveHorizon = discHorizonStatus !== 'below';
    topocentric = {
      azimuthDeg,
      altitudeDeg,
      distanceM: distMoonM,
      enuUnit: [east, north, up],
      angularRadiusDeg,
      isAboveHorizon,
      discHorizonStatus,
    };
    observerDirFromMoon = normalize3(sub3(obsPosM, moonPosM));
    horizonLabelFr = isAboveHorizon ? null : 'Lune sous l’horizon';
  } else {
    topocentric = {
      azimuthDeg: 0,
      altitudeDeg: -90,
      distanceM: 0,
      enuUnit: [0, 0, -1],
      angularRadiusDeg: 0,
      isAboveHorizon: false,
      discHorizonStatus: 'below',
    };
    horizonLabelFr = !hasEarth ? 'Site terrestre indisponible' : 'Lune indisponible';
  }

  const sunDirFromMoon: Vec3 =
    hasSun && hasMoon && sunPosM && moonPosM
      ? normalize3(sub3(sunPosM, moonPosM))
      : [0, 0, 0];

  const dsForEquator =
    tdbSec >= dataset.validStartTdbSec && tdbSec <= dataset.validEndTdbSec ? dataset : undefined;
  const northPoleTrueGcrs = normalize3(trueOfDateToGcrs([0, 0, 1], tdbSec, dsForEquator));

  const suspendedPhaseNameFr = !hasSun
    ? 'Éclairage solaire indisponible'
    : !hasEarth
      ? 'Site terrestre indisponible'
      : 'Lune indisponible';

  return {
    illuminatedFraction: 0,
    geocentricIlluminatedFraction: 0,
    phaseAngleDeg: 180,
    apparentEclipticElongationDeg: 0,
    isWaxing: false,
    calendarPhaseKey: 'new-moon',
    calendarPhaseNameFr: suspendedPhaseNameFr,
    isExactPrincipalPhaseEvent: false,
    sunDirFromMoon,
    observerDirFromMoon,
    orientationBodyToIcrfAtEmission: computeLunarOrientationBodyToIcrf(tdbSec),
    topocentric,
    celestialNorthPoleGcrs: northPoleTrueGcrs,
    litDirectionCelestial: undefinedCelestial,
    litDirectionLocal: undefinedLocal,
    moonOrbitalAngleRad: 0,
    sunDirectionEcliptic2D: [1, 0],
    moonDirectionEcliptic2D: [1, 0],
    horizonLabelFr,
  };
}

export class CosmosWorld implements CosmosWorldApi {
  private dataset: EphemerisDataset;
  private readonly listeners = new Set<CosmosEngineListener>();
  private effectiveMinTdbSec: number;
  private effectiveMaxTdbSec: number;
  private readonly enabledParameters: ReadonlySet<string>;
  private cachedPrincipalPhases: LunationPrincipalPhases | null = null;
  private readonly cachedOrbits = new Map<number, LunarOrbitTrajectory>();
  private readonly cachedSolarContacts = new Map<string, SolarEclipseContactTable>();
  private cachedLunarContacts: LunarEclipseContactTable | null = null;

  private mode: CosmosMode = 'observer';
  private branchId = 'observer-ref';
  private revision = 1;
  private tick = 0;
  private site: ObserverSite;
  private instantTdbSec: number;

  private gravityScale = 1;
  private readonly massScaleByBody = new Map<string, number>([
    ['sun', 1],
    ['earth', 1],
    ['moon', 1],
  ]);
  private readonly aliveBodies = new Set<string>(['sun', 'earth', 'moon']);
  private readonly extraParameters = new Map<string, number>([
    ['gravityScale', 1],
    ['bodyMagnification', 1],
    ['lunarOrbitalInclinationDeg', 0],
  ]);

  private activeBranch: ActiveExperimentBranch | null = null;

  // Historique de déduplication & conflits de séquence (indexé par branche)
  private readonly commandHistoryById = new Map<string, RecordedCommand>();
  private readonly usedTickSequence = new Set<string>();
  private highestCommandSequence = 0;

  private snapshot: WorldSnapshot;
  private disposed = false;

  constructor(options: CreateCosmosWorldOptions) {
    this.dataset = validateEphemerisDataset(options.dataset);
    this.effectiveMinTdbSec = this.dataset.validStartTdbSec + LIGHT_TIME_SAFETY_MARGIN_SEC;
    this.effectiveMaxTdbSec = this.dataset.validEndTdbSec;
    this.enabledParameters = new Set(
      options.enabledParametersForTest ?? MILESTONE_2_ENABLED_PARAMETERS,
    );
    this.site = validatedSite(options.initialSite ?? OBSERVER_SITE_PARIS);

    const t0 =
      options.initialTdbSec ??
      (options.initialUtcIso
        ? utcIsoToTdbSec(options.initialUtcIso, this.dataset.taiMinusUtcSec)
        : this.dataset.displayStartTdbSec);

    if (!Number.isFinite(t0) || t0 < this.effectiveMinTdbSec || t0 > this.effectiveMaxTdbSec) {
      throw new RangeError(
        `Instant initial hors fenêtre valide [${this.effectiveMinTdbSec}, ${this.effectiveMaxTdbSec}] s TDB.`,
      );
    }
    this.instantTdbSec = t0;
    this.snapshot = this.buildSnapshot();
  }

  getSnapshot(): WorldSnapshot {
    return this.snapshot;
  }

  getPrincipalPhases(): LunationPrincipalPhases {
    if (!this.cachedPrincipalPhases) {
      this.cachedPrincipalPhases = getLunationPrincipalPhases(this.dataset);
    }
    return this.cachedPrincipalPhases;
  }

  getLunarOrbitGeocentric(sampleCount = 192): LunarOrbitTrajectory {
    const count = normalizeOrbitSampleCount(sampleCount);
    let cached = this.cachedOrbits.get(count);
    if (!cached) {
      cached = sampleLunarOrbitGeocentric(this.dataset, count);
      this.cachedOrbits.set(count, cached);
    }
    return cached;
  }

  getSolarEclipseContacts(site?: ObserverSite): SolarEclipseContactTable {
    const targetSite = site ? validatedSite(site) : this.site;
    const key = `${targetSite.id}:${targetSite.latitudeDeg.toFixed(4)}:${targetSite.longitudeDeg.toFixed(4)}:${targetSite.altitudeMeters.toFixed(1)}`;
    let cached = this.cachedSolarContacts.get(key);
    if (!cached) {
      cached = findSolarEclipseContacts(this.dataset, targetSite);
      this.cachedSolarContacts.set(key, cached);
    }
    return cached;
  }

  getLunarEclipseContacts(): LunarEclipseContactTable {
    if (!this.cachedLunarContacts) {
      this.cachedLunarContacts = findLunarEclipseContacts(this.dataset);
    }
    return this.cachedLunarContacts;
  }

  getExperimentBranchState(): ExperimentBranchState | null {
    return this.snapshot.experimentBranch ?? null;
  }

  getExperimentReplay(): ExperimentReplayState | null {
    const branch = this.activeBranch;
    if (!branch) return null;
    return Object.freeze({
      branchId: branch.branchId,
      originTdbSec: branch.originTdbSec,
      originUtcIso: branch.originUtcIso,
      originSite: branch.originSite,
      stepSec: branch.stepSec,
      currentTick: branch.variant.tick,
      commands: Object.freeze(Array.from(this.commandHistoryById.values(), (entry) => entry.command)),
      highestSequence: this.highestCommandSequence,
    });
  }

  setDataset(
    dataset: EphemerisDataset,
    options?: {
      readonly initialUtcIso?: string;
      readonly initialTdbSec?: number;
      readonly initialSite?: ObserverSite;
    },
  ): WorldSnapshot {
    const validated = validateEphemerisDataset(dataset);
    this.dataset = validated;
    this.effectiveMinTdbSec = this.dataset.validStartTdbSec + LIGHT_TIME_SAFETY_MARGIN_SEC;
    this.effectiveMaxTdbSec = this.dataset.validEndTdbSec;
    this.cachedPrincipalPhases = null;
    this.cachedOrbits.clear();
    this.cachedSolarContacts.clear();
    this.cachedLunarContacts = null;

    if (options?.initialSite) {
      this.site = validatedSite(options.initialSite);
    }

    const t0 =
      options?.initialTdbSec ??
      (options?.initialUtcIso
        ? utcIsoToTdbSec(options.initialUtcIso, this.dataset.taiMinusUtcSec)
        : this.dataset.displayStartTdbSec);

    if (!Number.isFinite(t0) || t0 < this.effectiveMinTdbSec || t0 > this.effectiveMaxTdbSec) {
      throw new RangeError(
        `Instant initial hors fenêtre valide [${this.effectiveMinTdbSec}, ${this.effectiveMaxTdbSec}] s TDB.`,
      );
    }
    this.instantTdbSec = t0;
    this.clearExperimentState();
    this.revision += 1;
    this.publish();
    return this.snapshot;
  }

  subscribe(listener: CosmosEngineListener): () => void {
    if (this.disposed) {
      return () => {};
    }
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  setInstantTdbSec(tdbSec: number): SetInstantResult {
    const validStartUtcIso = tdbSecToUtcIso(this.effectiveMinTdbSec, this.dataset.taiMinusUtcSec);
    const validEndUtcIso = tdbSecToUtcIso(this.effectiveMaxTdbSec, this.dataset.taiMinusUtcSec);

    if (
      !Number.isFinite(tdbSec) ||
      tdbSec < this.effectiveMinTdbSec ||
      tdbSec > this.effectiveMaxTdbSec
    ) {
      return {
        ok: false,
        code: 'OUT_OF_EPHEMERIS_WINDOW',
        messageFr: `Cette date n’est pas disponible ici. Choisis une date entre le ${readableUtcFr(validStartUtcIso)} et le ${readableUtcFr(validEndUtcIso)} UTC.`,
        validStartUtcIso,
        validEndUtcIso,
      };
    }

    if (this.mode === 'experiment' && this.activeBranch) {
      // Permet de naviguer le long de la fenêtre d'éclipse en mode Expérimenter :
      // si la date reste dans l'avenir de l'origine de branche et proche, avance/recule sur la branche ;
      // sinon ré-ancre proprement la branche au nouvel instant avec les réglages actifs.
      const branch = this.activeBranch;
      if (tdbSec === this.instantTdbSec) return { ok: true, snapshot: this.snapshot };
      const deltaSec = tdbSec - branch.originTdbSec;
      const exactTick = deltaSec / branch.stepSec;
      const targetTick = Math.round(exactTick);
      if (
        deltaSec >= 0 &&
        Number.isSafeInteger(targetTick) &&
        Math.abs(exactTick - targetTick) < 1e-6
      ) {
        if (targetTick === this.tick) return { ok: true, snapshot: this.snapshot };
        if (targetTick < this.tick && branch.historyByTick.has(targetTick)) {
          this.rewindToTick(targetTick);
          return { ok: true, snapshot: this.snapshot };
        }
        if (targetTick > this.tick && targetTick - this.tick <= branch.maxHistorySnapshots) {
          this.stepExperiment(targetTick - this.tick);
          return { ok: true, snapshot: this.snapshot };
        }
      }
      // Ré-ancrage dynamique à la nouvelle date avec préservation des paramètres expérimentaux
      const initialCommands = this.buildBranchInitialCommands(branch);
      const reanchored = this.createBranchAtInstant(
        branch.branchId,
        tdbSec,
        branch.stepSec,
        branch.maxHistorySnapshots,
      );
      this.instantTdbSec = tdbSec;
      this.tick = 0;
      this.commandHistoryById.clear();
      this.usedTickSequence.clear();
      this.activeBranch = reanchored;
      this.extraParameters.set('earthMoonDistanceM', reanchored.baseEarthMoonDistanceM);
      for (const command of initialCommands) this.applyAcceptedCommand(command);
      this.syncAliveBodiesFromVariant(reanchored);
      this.recordBranchHistory(reanchored);
      this.revision += 1;
      this.publish();
      return { ok: true, snapshot: this.snapshot };
    }

    this.instantTdbSec = tdbSec;
    this.revision += 1;
    this.publish();
    return { ok: true, snapshot: this.snapshot };
  }

  setInstantUtcIso(utcIso: string): SetInstantResult {
    let tdbSec: number;
    try {
      tdbSec = utcIsoToTdbSec(utcIso, this.dataset.taiMinusUtcSec);
    } catch {
      const validStartUtcIso = tdbSecToUtcIso(this.effectiveMinTdbSec, this.dataset.taiMinusUtcSec);
      const validEndUtcIso = tdbSecToUtcIso(this.effectiveMaxTdbSec, this.dataset.taiMinusUtcSec);
      return {
        ok: false,
        code: 'NON_FINITE_VALUE',
        messageFr: 'Cette date n’a pas été comprise.',
        validStartUtcIso,
        validEndUtcIso,
      };
    }
    return this.setInstantTdbSec(tdbSec);
  }

  setObserverSite(site: ObserverSite): WorldSnapshot {
    this.site = validatedSite(site);
    this.revision += 1;
    this.publish();
    return this.snapshot;
  }

  openExperimentBranch(branchId: string, options?: OpenExperimentBranchOptions): WorldSnapshot {
    if (!branchId || branchId.trim().length === 0) {
      throw new Error('Identifiant de branche requis.');
    }
    const stepSec = options?.stepSec ?? DEFAULT_EXPERIMENT_STEP_SEC;
    if (!Number.isFinite(stepSec) || stepSec <= 0) {
      throw new RangeError(`Pas de simulation invalide : ${stepSec}`);
    }
    const maxHistorySnapshots = Math.max(
      16,
      Math.floor(options?.maxHistorySnapshots ?? DEFAULT_MAX_HISTORY_SNAPSHOTS),
    );

    // Vérification explicite anti double comptage (corps individuels DE440 uniquement)
    const bodyCheck = validateDynamicBodyList(['sun', 'earth', 'moon']);
    if (!bodyCheck.ok) {
      throw new Error(bodyCheck.reason);
    }

    this.mode = 'experiment';
    this.branchId = branchId;
    this.tick = 0;
    this.gravityScale = 1;
    this.massScaleByBody.set('sun', 1);
    this.massScaleByBody.set('earth', 1);
    this.massScaleByBody.set('moon', 1);
    this.aliveBodies.clear();
    this.aliveBodies.add('sun');
    this.aliveBodies.add('earth');
    this.aliveBodies.add('moon');
    this.extraParameters.set('gravityScale', 1);
    this.extraParameters.set('lunarOrbitalInclinationDeg', 0);
    this.commandHistoryById.clear();
    this.usedTickSequence.clear();
    this.highestCommandSequence = 0;

    const hasDynamicalLaws =
      this.enabledParameters.has('gravityScale') ||
      this.enabledParameters.has('massScale') ||
      this.enabledParameters.has('earthMoonDistanceM') ||
      this.enabledParameters.has('lunarOrbitalInclinationDeg');

    if (hasDynamicalLaws) {
      this.activeBranch = this.createBranchAtInstant(
        branchId,
        this.instantTdbSec,
        stepSec,
        maxHistorySnapshots,
      );
      this.extraParameters.set('earthMoonDistanceM', this.activeBranch.baseEarthMoonDistanceM);
      for (const command of this.buildBranchInitialCommands(this.activeBranch)) {
        this.applyAcceptedCommand(command);
      }
      this.recordBranchHistory(this.activeBranch);
    } else {
      this.activeBranch = null;
    }

    this.revision += 1;
    this.publish();
    return this.snapshot;
  }

  stepExperiment(steps = 1): WorldSnapshot {
    if (this.mode !== 'experiment' || !this.activeBranch) {
      throw new Error('Aucune branche dynamique Expérimenter active.');
    }
    if (!Number.isInteger(steps) || steps <= 0) {
      throw new RangeError(`Nombre de pas invalide : ${steps}`);
    }
    const branch = this.activeBranch;
    for (let i = 0; i < steps; i++) {
      branch.variant.step(branch.stepSec);
      branch.witness.step(branch.stepSec);
      this.tick = branch.variant.tick;
      this.instantTdbSec = branch.originTdbSec + branch.variant.elapsedSec;
      this.syncAliveBodiesFromVariant(branch);
      this.recordBranchHistory(branch);
    }
    this.revision += 1;
    this.publish();
    return this.snapshot;
  }

  rewindToTick(targetTick: number): WorldSnapshot {
    if (this.mode !== 'experiment' || !this.activeBranch) {
      throw new Error('Aucune branche dynamique Expérimenter active pour le retour arrière.');
    }
    if (!Number.isInteger(targetTick) || targetTick < 0) {
      throw new RangeError(`Pas cible invalide : ${targetTick}`);
    }
    const branch = this.activeBranch;
    const entry = branch.historyByTick.get(targetTick);
    if (!entry) {
      throw new RangeError(
        `Pas ${targetTick} indisponible dans l'historique (premier pas disponible : ${branch.earliestAvailableTick}).`,
      );
    }
    branch.variant.restoreSnapshot(entry.variantSnap);
    branch.witness.restoreSnapshot(entry.witnessSnap);
    branch.appliedInclinationDeg = entry.appliedInclinationDeg;
    branch.appliedEarthMoonDistanceM = entry.appliedEarthMoonDistanceM;
    this.tick = entry.tick;
    this.instantTdbSec = entry.instantTdbSec;
    this.gravityScale = branch.variant.gravityScale;
    this.extraParameters.set('gravityScale', this.gravityScale);
    this.extraParameters.set('bodyMagnification', entry.activeParameters.bodyMagnification);
    this.extraParameters.set('lunarOrbitalInclinationDeg', entry.appliedInclinationDeg);
    if (entry.appliedEarthMoonDistanceM !== null) {
      this.extraParameters.set('earthMoonDistanceM', entry.appliedEarthMoonDistanceM);
    } else {
      this.extraParameters.set('earthMoonDistanceM', branch.baseEarthMoonDistanceM);
    }
    for (const b of branch.variant.bodies) {
      if (b.id === 'sun' || b.id === 'earth' || b.id === 'moon') {
        this.massScaleByBody.set(b.id, b.massScale);
      }
    }
    this.syncAliveBodiesFromVariant(branch);

    // Purger les instantanés futurs et clés de séquence/commandes au-delà du pas restauré
    for (const k of Array.from(branch.historyByTick.keys())) {
      if (k > targetTick) {
        branch.historyByTick.delete(k);
      }
    }
    for (const [commandId, { command }] of this.commandHistoryById) {
      if (command.tick > targetTick) {
        this.usedTickSequence.delete(`${command.branchId}:${command.tick}:${command.sequence}`);
        this.commandHistoryById.delete(commandId);
      }
    }

    this.revision += 1;
    this.publish();
    return this.snapshot;
  }

  /**
   * Ajoute un astre ou impacteur sur la variante de la branche expérimentale active
   * (enregistré dans l'instantané du pas courant pour permettre le retour arrière avant l'ajout/impact).
   */
  addBodyToExperimentBranch(bodyInit: IntegratorBodyInit): WorldSnapshot {
    if (this.mode !== 'experiment' || !this.activeBranch) {
      throw new Error('Aucune branche dynamique Expérimenter active pour ajouter un corps.');
    }
    const branch = this.activeBranch;
    branch.variant.addBody(bodyInit);
    this.syncAliveBodiesFromVariant(branch);
    this.recordBranchHistory(branch);
    this.revision += 1;
    this.publish();
    return this.snapshot;
  }

  resetToObserver(): WorldSnapshot {
    // Revenir à la référence Observer à l'instant courant exact (si dans la fenêtre éphémérides ;
    // sinon revenir à l'instant d'origine de la branche qui est garanti dans la fenêtre).
    if (
      this.activeBranch &&
      (this.instantTdbSec < this.effectiveMinTdbSec || this.instantTdbSec > this.effectiveMaxTdbSec)
    ) {
      this.instantTdbSec = this.activeBranch.originTdbSec;
    }
    this.clearExperimentState();
    this.revision += 1;
    this.publish();
    return this.snapshot;
  }

  /**
   * Simule la fusion/suppression d'un corps sur une branche expérimentale (pour valider
   * l'ordre déduplication -> vérification d'existence du corps et le refus sur corps disparu).
   */
  removeBodyForTest(bodyId: BodyId): boolean {
    if (!this.aliveBodies.has(bodyId)) return false;
    this.aliveBodies.delete(bodyId);
    if (this.activeBranch) {
      const idx = this.activeBranch.variant.getBodyIndex(bodyId);
      if (idx !== -1) {
        this.activeBranch.variant.bodies[idx].alive = false;
        this.activeBranch.variant.recomputeAccelerations();
      }
    }
    this.revision += 1;
    this.publish();
    return true;
  }

  dispatchCommand(command: CosmosCommand): CommandReceipt {
    const signature = buildPayloadSignature(command);

    // 1. DÉDUPLICATION STRICTEMENT AVANT LA VÉRIFICATION D'EXISTENCE DU CORPS
    const existing = this.commandHistoryById.get(command.commandId);
    if (existing) {
      if (existing.payloadSignature === signature) {
        return {
          ...existing.receipt,
          deduplicated: true,
        };
      }
      return this.reject(
        command,
        'DUPLICATE_ID_DIFFERENT_PAYLOAD',
        `L'identifiant de commande "${command.commandId}" a déjà été utilisé avec une charge différente.`,
      );
    }

    // 2. Validation des versions de schéma et de modèle
    if (
      command.schemaVersion !== undefined &&
      command.schemaVersion !== COSMOS_COMMAND_SCHEMA_VERSION
    ) {
      return this.reject(
        command,
        'UNKNOWN_SCHEMA_VERSION',
        `Version de schéma de commande inconnue : "${command.schemaVersion}".`,
      );
    }
    if (
      command.modelVersion !== undefined &&
      command.modelVersion !== COSMOS_MODEL_VERSION
    ) {
      return this.reject(
        command,
        'UNKNOWN_MODEL_VERSION',
        `Version de modèle inconnue : "${command.modelVersion}".`,
      );
    }

    // 3. Validation du paramètre dans le registre unique
    const entry = COSMOS_PARAMETER_REGISTRY[command.parameter];
    if (!entry) {
      return this.reject(
        command,
        'UNKNOWN_PARAMETER',
        `Paramètre inconnu dans le registre : "${command.parameter}".`,
      );
    }

    // 4. Honnêteté du modèle actif : refuser explicitement toute loi non activée
    if (!this.enabledParameters.has(command.parameter)) {
      return this.reject(
        command,
        'LAW_NOT_AVAILABLE_IN_MODEL',
        `La loi expérimentale "${command.parameter}" n'est pas disponible dans le modèle "${COSMOS_MODEL_ID}@${COSMOS_MODEL_VERSION}".`,
      );
    }

    // 5. Mode Observer : interdit toute modification physique (seule la présentation est libre)
    if (this.mode === 'observer' && entry.updateSemantics !== 'presentation-only') {
      return this.reject(
        command,
        'READ_ONLY_OBSERVER_MODE',
        `Le mode Observer est en lecture seule pour "${command.parameter}". Ouvrez une branche Expérimenter.`,
      );
    }

    // 6. Validation de branche active
    if (command.branchId !== this.branchId) {
      return this.reject(
        command,
        'INACTIVE_BRANCH',
        `Branche inactive "${command.branchId}" (branche active : "${this.branchId}").`,
      );
    }

    // 7. Validation du pas courant et du conflit (tick, sequence) avant tout effet
    if (
      !Number.isInteger(command.tick) ||
      command.tick < 0 ||
      !Number.isInteger(command.sequence) ||
      command.sequence < 0
    ) {
      return this.reject(
        command,
        'NON_FINITE_VALUE',
        'tick et sequence doivent être des entiers naturels.',
      );
    }
    if (command.tick !== this.tick) {
      return this.reject(
        command,
        'COMMAND_TICK_MISMATCH',
        `La commande cible le pas ${command.tick}, alors que la branche est au pas ${this.tick}.`,
      );
    }
    const tickSeqKey = `${command.branchId}:${command.tick}:${command.sequence}`;
    if (this.usedTickSequence.has(tickSeqKey)) {
      return this.reject(
        command,
        'SEQUENCE_CONFLICT',
        `Conflit de séquence au pas ${command.tick}, séquence ${command.sequence}.`,
      );
    }

    // 8. Validation unité, finitude, bornes physiques
    if (command.unit !== entry.canonicalUnit) {
      return this.reject(
        command,
        'INVALID_UNIT',
        `Unité "${command.unit}" invalide pour "${command.parameter}" (attendu : "${entry.canonicalUnit}").`,
      );
    }
    if (!Number.isFinite(command.value)) {
      return this.reject(
        command,
        'NON_FINITE_VALUE',
        `Valeur non finie pour "${command.parameter}".`,
      );
    }
    if (command.value < entry.physicalMin || command.value > entry.physicalMax) {
      return this.reject(
        command,
        'OUT_OF_BOUNDS',
        `Valeur ${command.value} hors domaine physique [${entry.physicalMin}, ${entry.physicalMax}] pour "${command.parameter}".`,
      );
    }

    // 9. Vérification de l'existence actuelle du corps et des bornes dynamiques de contact (APRÈS déduplication)
    if (entry.requiresBodyId) {
      if (!command.bodyId || !this.aliveBodies.has(command.bodyId)) {
        return this.reject(
          command,
          'BODY_NOT_FOUND',
          `Corps "${command.bodyId ?? ''}" absent ou supprimé sur la branche "${command.branchId}".`,
        );
      }
    }
    if (
      this.activeBranch &&
      (command.parameter === 'earthMoonDistanceM' || command.parameter === 'lunarOrbitalInclinationDeg')
    ) {
      const eIdx = this.activeBranch.variant.getBodyIndex('earth');
      const mIdx = this.activeBranch.variant.getBodyIndex('moon');
      if (
        eIdx === -1 ||
        mIdx === -1 ||
        !this.activeBranch.variant.bodies[eIdx].alive ||
        !this.activeBranch.variant.bodies[mIdx].alive
      ) {
        return this.reject(
          command,
          'BODY_NOT_FOUND',
          `Le couple Terre–Lune n'est plus résolu sur la branche "${command.branchId}".`,
        );
      }
      if (command.parameter === 'earthMoonDistanceM') {
        const minContactM =
          this.activeBranch.variant.bodies[eIdx].radiusM +
          this.activeBranch.variant.bodies[mIdx].radiusM;
        if (command.value <= minContactM) {
          return this.reject(
            command,
            'OUT_OF_BOUNDS',
            `Séparation Terre–Lune (${command.value} m) inférieure ou égale au contact physique actuel (${minContactM} m).`,
          );
        }
      }
    }

    // 10. Application atomique de la commande (valeurs absolues par rapport au catalogue)
    const receipt = this.applyAcceptedCommand(command, signature);
    if (this.activeBranch) this.recordBranchHistory(this.activeBranch);
    this.revision += 1;
    this.publish();
    return receipt;
  }

  /** Applique une commande validée avant la publication de la révision suivante. */
  private applyAcceptedCommand(command: CosmosCommand, signature = buildPayloadSignature(command)): CommandReceipt {
    if (command.parameter === 'gravityScale') {
      this.gravityScale = command.value;
      this.extraParameters.set('gravityScale', command.value);
      this.activeBranch?.variant.setGravityScale(command.value);
    } else if (command.parameter === 'massScale' && command.bodyId) {
      this.massScaleByBody.set(command.bodyId, command.value);
      this.activeBranch?.variant.setBodyMassScale(command.bodyId, command.value);
    } else if (command.parameter === 'lunarOrbitalInclinationDeg') {
      this.extraParameters.set('lunarOrbitalInclinationDeg', command.value);
      if (this.activeBranch) {
        this.applyInclinationToBranch(this.activeBranch, command.value);
      }
    } else if (command.parameter === 'earthMoonDistanceM') {
      this.extraParameters.set('earthMoonDistanceM', command.value);
      if (this.activeBranch) {
        this.applyEarthMoonDistanceToBranch(this.activeBranch, command.value);
      }
    } else {
      this.extraParameters.set(command.parameter, command.value);
    }

    this.usedTickSequence.add(`${command.branchId}:${command.tick}:${command.sequence}`);
    this.highestCommandSequence = Math.max(this.highestCommandSequence, command.sequence);

    const receipt: CommandReceipt = Object.freeze({
      commandId: command.commandId,
      accepted: true,
      deduplicated: false,
      revision: this.revision + 1,
      branchId: command.branchId,
      tick: command.tick,
      sequence: command.sequence,
    });
    this.commandHistoryById.set(command.commandId, {
      command: Object.freeze({ ...command }),
      payloadSignature: signature,
      receipt,
    });

    return receipt;
  }

  dispose(): void {
    this.disposed = true;
    this.listeners.clear();
  }

  private clearExperimentState(): void {
    this.mode = 'observer';
    this.branchId = 'observer-ref';
    this.tick = 0;
    this.gravityScale = 1;
    this.massScaleByBody.set('sun', 1);
    this.massScaleByBody.set('earth', 1);
    this.massScaleByBody.set('moon', 1);
    this.aliveBodies.clear();
    this.aliveBodies.add('sun');
    this.aliveBodies.add('earth');
    this.aliveBodies.add('moon');
    this.extraParameters.set('gravityScale', 1);
    this.extraParameters.set('bodyMagnification', 1);
    this.extraParameters.set('lunarOrbitalInclinationDeg', 0);
    this.extraParameters.delete('earthMoonDistanceM');
    this.activeBranch = null;
    this.commandHistoryById.clear();
    this.usedTickSequence.clear();
    this.highestCommandSequence = 0;
  }

  private createBranchAtInstant(
    branchId: string,
    tdbSec: number,
    stepSec: number,
    maxHistorySnapshots: number,
  ): ActiveExperimentBranch {
    const sunInit = interpolateBodyState(this.dataset, 'sun', tdbSec);
    const earthInit = interpolateBodyState(this.dataset, 'earth', tdbSec);
    const moonInit = interpolateBodyState(this.dataset, 'moon', tdbSec);

    const bodyInits: IntegratorBodyInit[] = [
      {
        id: 'sun',
        nameFr: COSMOS_CATALOG.bodies.sun.nameFr,
        kind: 'individual',
        positionM: sunInit.posM,
        velocityMPerS: sunInit.velMPerS,
        mu0M3PerS2: COSMOS_CATALOG.bodies.sun.muM3PerS2,
        radiusM: COSMOS_CATALOG.bodies.sun.meanRadiusM,
        isLightSource: true,
        isObserverGround: false,
      },
      {
        id: 'earth',
        nameFr: COSMOS_CATALOG.bodies.earth.nameFr,
        kind: 'individual',
        positionM: earthInit.posM,
        velocityMPerS: earthInit.velMPerS,
        mu0M3PerS2: COSMOS_CATALOG.bodies.earth.muM3PerS2,
        radiusM: COSMOS_CATALOG.bodies.earth.meanRadiusM,
        isLightSource: false,
        isObserverGround: true,
      },
      {
        id: 'moon',
        nameFr: COSMOS_CATALOG.bodies.moon.nameFr,
        kind: 'individual',
        positionM: moonInit.posM,
        velocityMPerS: moonInit.velMPerS,
        mu0M3PerS2: COSMOS_CATALOG.bodies.moon.muM3PerS2,
        radiusM: COSMOS_CATALOG.bodies.moon.meanRadiusM,
        isLightSource: false,
        isObserverGround: false,
      },
    ];

    const lineOfNodesIcrfUnit = computeLunarLineOfNodesIcrf(
      sunInit.posM,
      sunInit.velMPerS,
      earthInit.posM,
      earthInit.velMPerS,
      moonInit.posM,
      moonInit.velMPerS,
    );
    const baseEarthMoonDistanceM = norm3(sub3(moonInit.posM, earthInit.posM));

    return {
      branchId,
      originTdbSec: tdbSec,
      originUtcIso: tdbSecToUtcIso(tdbSec, this.dataset.taiMinusUtcSec),
      originSite: this.site,
      stepSec,
      maxHistorySnapshots,
      lineOfNodesIcrfUnit,
      baseEarthPosM: earthInit.posM,
      baseEarthVelMPerS: earthInit.velMPerS,
      baseMoonPosM: moonInit.posM,
      baseMoonVelMPerS: moonInit.velMPerS,
      baseEarthMoonDistanceM,
      variant: new NBodyIntegrator(bodyInits, 1),
      witness: new NBodyIntegrator(bodyInits, 1),
      appliedInclinationDeg: 0,
      appliedEarthMoonDistanceM: null,
      historyByTick: new Map(),
      earliestAvailableTick: 0,
    };

  }

  private buildBranchInitialCommands(branch: ActiveExperimentBranch): readonly CosmosCommand[] {
    const settings: Pick<CosmosCommand, 'parameter' | 'bodyId' | 'value' | 'unit'>[] = [];
    if (this.gravityScale !== 1) {
      settings.push({ parameter: 'gravityScale', value: this.gravityScale, unit: '1' });
    }
    // Les masses doivent être fixées avant les transformations qui conservent le barycentre.
    for (const bodyId of ['sun', 'earth', 'moon'] as const) {
      const value = this.massScaleByBody.get(bodyId) ?? 1;
      if (value !== 1) settings.push({ parameter: 'massScale', bodyId, value, unit: '1' });
    }
    if (branch.appliedInclinationDeg !== 0) {
      settings.push({ parameter: 'lunarOrbitalInclinationDeg', value: branch.appliedInclinationDeg, unit: 'deg' });
    }
    if (branch.appliedEarthMoonDistanceM !== null) {
      settings.push({ parameter: 'earthMoonDistanceM', value: branch.appliedEarthMoonDistanceM, unit: 'm' });
    }
    const magnification = this.extraParameters.get('bodyMagnification') ?? 1;
    if (magnification !== 1) {
      settings.push({ parameter: 'bodyMagnification', value: magnification, unit: '1' });
    }

    return settings.map((setting, sequence) => ({
      ...setting,
      branchId: branch.branchId,
      tick: 0,
      sequence,
      commandId: `${branch.branchId}:initial:${setting.parameter}${setting.bodyId ? `:${setting.bodyId}` : ''}`,
    }));
  }

  private applyInclinationToBranch(branch: ActiveExperimentBranch, targetInclinationDeg: number): void {
    const deltaDeg = targetInclinationDeg - branch.appliedInclinationDeg;
    if (deltaDeg === 0) return;

    const eIdx = branch.variant.getBodyIndex('earth');
    const mIdx = branch.variant.getBodyIndex('moon');
    if (eIdx === -1 || mIdx === -1 || !branch.variant.bodies[eIdx].alive || !branch.variant.bodies[mIdx].alive) {
      return;
    }

    const earthMeta = branch.variant.bodies[eIdx];
    const moonMeta = branch.variant.bodies[mIdx];
    const earthMassKg = computeInertialMassKg(earthMeta.mu0M3PerS2, earthMeta.massScale);
    const moonMassKg = computeInertialMassKg(moonMeta.mu0M3PerS2, moonMeta.massScale);

    // Applique la rotation incrémentale à l'état courant autour de la ligne des nœuds.
    const earthPos = branch.variant.getBodyPosition('earth')!;
    const earthVel = branch.variant.getBodyVelocity('earth')!;
    const moonPos = branch.variant.getBodyPosition('moon')!;
    const moonVel = branch.variant.getBodyVelocity('moon')!;

    const transformed = applyLunarOrbitalInclinationTransform(
      earthPos,
      earthVel,
      moonPos,
      moonVel,
      earthMassKg,
      moonMassKg,
      branch.lineOfNodesIcrfUnit,
      deltaDeg * DEG_TO_RAD,
    );

    const eo = eIdx * 3;
    const mo = mIdx * 3;
    branch.variant.pos[eo] = transformed.earthPosM[0];
    branch.variant.pos[eo + 1] = transformed.earthPosM[1];
    branch.variant.pos[eo + 2] = transformed.earthPosM[2];
    branch.variant.vel[eo] = transformed.earthVelMPerS[0];
    branch.variant.vel[eo + 1] = transformed.earthVelMPerS[1];
    branch.variant.vel[eo + 2] = transformed.earthVelMPerS[2];

    branch.variant.pos[mo] = transformed.moonPosM[0];
    branch.variant.pos[mo + 1] = transformed.moonPosM[1];
    branch.variant.pos[mo + 2] = transformed.moonPosM[2];
    branch.variant.vel[mo] = transformed.moonVelMPerS[0];
    branch.variant.vel[mo + 1] = transformed.moonVelMPerS[1];
    branch.variant.vel[mo + 2] = transformed.moonVelMPerS[2];

    branch.appliedInclinationDeg = targetInclinationDeg;
    branch.variant.recomputeAccelerations();
  }

  private applyEarthMoonDistanceToBranch(branch: ActiveExperimentBranch, targetDistanceM: number): void {
    const eIdx = branch.variant.getBodyIndex('earth');
    const mIdx = branch.variant.getBodyIndex('moon');
    if (eIdx === -1 || mIdx === -1 || !branch.variant.bodies[eIdx].alive || !branch.variant.bodies[mIdx].alive) {
      return;
    }

    const earthPos = branch.variant.getBodyPosition('earth')!;
    const earthVel = branch.variant.getBodyVelocity('earth')!;
    const moonPos = branch.variant.getBodyPosition('moon')!;
    const moonVel = branch.variant.getBodyVelocity('moon')!;
    const currentDist = norm3(sub3(moonPos, earthPos));
    if (Math.abs(targetDistanceM - currentDist) <= 1e-6) {
      branch.appliedEarthMoonDistanceM = targetDistanceM;
      return;
    }

    const earthMeta = branch.variant.bodies[eIdx];
    const moonMeta = branch.variant.bodies[mIdx];
    const earthMassKg = computeInertialMassKg(earthMeta.mu0M3PerS2, earthMeta.massScale);
    const moonMassKg = computeInertialMassKg(moonMeta.mu0M3PerS2, moonMeta.massScale);

    const transformed = applyEarthMoonDistanceTransform(
      earthPos,
      earthVel,
      moonPos,
      moonVel,
      earthMassKg,
      moonMassKg,
      targetDistanceM,
      earthMeta.radiusM,
      moonMeta.radiusM,
    );

    const eo = eIdx * 3;
    const mo = mIdx * 3;
    branch.variant.pos[eo] = transformed.earthPosM[0];
    branch.variant.pos[eo + 1] = transformed.earthPosM[1];
    branch.variant.pos[eo + 2] = transformed.earthPosM[2];
    branch.variant.pos[mo] = transformed.moonPosM[0];
    branch.variant.pos[mo + 1] = transformed.moonPosM[1];
    branch.variant.pos[mo + 2] = transformed.moonPosM[2];

    branch.appliedEarthMoonDistanceM = targetDistanceM;
    branch.variant.recomputeAccelerations();
  }

  private syncAliveBodiesFromVariant(branch: ActiveExperimentBranch): void {
    this.aliveBodies.clear();
    for (const b of branch.variant.bodies) {
      if (b.alive) {
        this.aliveBodies.add(b.id);
      }
    }
  }

  private recordBranchHistory(branch: ActiveExperimentBranch): void {
    const activeParams = this.collectActiveParameters();
    branch.historyByTick.set(branch.variant.tick, {
      tick: branch.variant.tick,
      instantTdbSec: this.instantTdbSec,
      variantSnap: branch.variant.takeSnapshot(),
      witnessSnap: branch.witness.takeSnapshot(),
      activeParameters: activeParams,
      appliedInclinationDeg: branch.appliedInclinationDeg,
      appliedEarthMoonDistanceM: branch.appliedEarthMoonDistanceM,
    });

    while (branch.historyByTick.size > branch.maxHistorySnapshots) {
      const oldestKey = branch.historyByTick.keys().next().value;
      if (oldestKey === undefined) break;
      branch.historyByTick.delete(oldestKey);
    }
    const firstKey = branch.historyByTick.keys().next().value;
    branch.earliestAvailableTick = firstKey ?? branch.variant.tick;
  }

  private collectActiveParameters(): Readonly<Record<string, number>> {
    const activeParameters: Record<string, number> = {};
    for (const [k, v] of this.extraParameters.entries()) {
      activeParameters[k] = v;
    }
    for (const [bodyId, ms] of this.massScaleByBody.entries()) {
      activeParameters[`massScale:${bodyId}`] = ms;
    }
    return Object.freeze(activeParameters);
  }

  private reject(
    command: CosmosCommand,
    code: CommandRejectionCode,
    messageFr: string,
  ): CommandReceipt {
    return Object.freeze({
      commandId: command.commandId,
      accepted: false,
      deduplicated: false,
      revision: this.revision,
      branchId: command.branchId,
      tick: command.tick,
      sequence: command.sequence,
      rejectionCode: code,
      rejectionMessageFr: messageFr,
    });
  }

  private publish(): void {
    this.snapshot = this.buildSnapshot();
    if (this.disposed) return;
    for (const listener of this.listeners) {
      listener(this.snapshot);
    }
  }

  private buildSideSnapshotFromIntegrator(
    integrator: NBodyIntegrator,
    tdbSec: number,
    earthOrient: Quat,
    moonOrient: Quat,
  ): ExperimentBranchSideSnapshot {
    const bodies: Record<string, BodyStateSnapshot> = {};
    for (let i = 0; i < integrator.bodies.length; i++) {
      const b = integrator.bodies[i];
      const o = i * 3;
      const posM: Vec3 = [integrator.pos[o], integrator.pos[o + 1], integrator.pos[o + 2]];
      const velMPerS: Vec3 = [integrator.vel[o], integrator.vel[o + 1], integrator.vel[o + 2]];
      const orientationBodyToIcrf =
        b.id === 'earth' ? earthOrient : b.id === 'moon' ? moonOrient : IDENTITY_QUAT;
      bodies[b.id] = Object.freeze({
        id: b.id,
        nameFr: b.nameFr,
        kind: b.kind,
        positionM: posM,
        velocityMPerS: velMPerS,
        radiusM: b.radiusM,
        muEffM3PerS2: computeEffectiveMuM3PerS2(b.mu0M3PerS2, integrator.gravityScale, b.massScale),
        massScale: b.massScale,
        orientationBodyToIcrf,
        orientation: orientationBodyToIcrf,
        alive: b.alive,
      });
    }

    const suspended: ('solar-lighting' | 'earth-surface-site')[] = [];
    if (integrator.terminatedRoles.has('light-source') || !bodies.sun?.alive) {
      suspended.push('solar-lighting');
    }
    if (integrator.terminatedRoles.has('observer-ground') || !bodies.earth?.alive) {
      suspended.push('earth-surface-site');
    }

    const hasSun = !suspended.includes('solar-lighting') && Boolean(bodies.sun?.alive);
    const hasEarth = !suspended.includes('earth-surface-site') && Boolean(bodies.earth?.alive);
    const hasMoon = Boolean(bodies.moon?.alive);

    let sunTopocentric: TopocentricCoordinates | null = null;
    let solarEclipse: SolarEclipseObservables | null = null;
    let lunarEclipse: LunarEclipseObservables | null = null;
    let shadowGeometry: ShadowConeGeometry3D | null = null;
    let lunar: LunarPhaseObservables;

    if (hasSun && hasEarth && hasMoon) {
      const sunPos = bodies.sun.positionM;
      const earthPos = bodies.earth.positionM;
      const moonPos = bodies.moon.positionM;
      const sunRadiusM = bodies.sun.radiusM;
      const earthRadiusM = bodies.earth.radiusM;
      const moonRadiusM = bodies.moon.radiusM;
      const earthEqRadiusM = WGS84_A_METERS * (earthRadiusM / EARTH_MEAN_RADIUS_M);

      lunar = computeInstantaneousLunarObservables(
        sunPos,
        earthPos,
        moonPos,
        earthOrient,
        tdbSec,
        this.site,
        this.dataset,
        moonRadiusM,
      );
      const solarRes = computeInstantaneousSolarStateAndEclipse(
        sunPos,
        earthPos,
        moonPos,
        earthOrient,
        this.site,
        { sunRadiusM, moonRadiusM },
      );
      sunTopocentric = solarRes.sunTopocentric;
      solarEclipse = solarRes.solarEclipse;
      lunarEclipse = evaluateLunarEclipseGeometry({
        sunPosM: sunPos,
        earthPosM: earthPos,
        moonPosM: moonPos,
        sunRadiusM,
        earthRadiusM: earthEqRadiusM,
        moonRadiusM,
        localView: computeLunarEclipseLocalView(this.site, earthPos, earthOrient),
      });
      const preferredCone =
        lunarEclipse.phase !== 'none'
          ? 'lunar-earth-on-moon'
          : solarEclipse.kind !== 'none'
            ? 'solar-moon-on-earth'
            : undefined;
      shadowGeometry = computeShadowConeGeometry3D(
        sunPos,
        earthPos,
        moonPos,
        earthOrient,
        preferredCone,
        { sunRadiusM, earthRadiusM, moonRadiusM, effectiveEarthShadowRadiusM: lunarEclipse.effectiveEarthShadowRadiusM },
      );
    } else {
      lunar = buildSuspendedLunarObservables({
        hasSun,
        hasEarth,
        hasMoon,
        sunPosM: bodies.sun?.positionM,
        earthPosM: bodies.earth?.positionM,
        moonPosM: bodies.moon?.positionM,
        moonRadiusM: bodies.moon?.radiusM,
        earthOrientationItrsToGcrs: earthOrient,
        tdbSec,
        site: this.site,
        dataset: this.dataset,
      });
    }

    return Object.freeze({
      bodies: Object.freeze(bodies),
      lunar,
      sunTopocentric,
      solarEclipse,
      lunarEclipse,
      shadowGeometry,
      activeCollisions: Object.freeze(integrator.collisions.slice()),
      suspendedObservables: Object.freeze(suspended),
    });
  }

  private buildSnapshot(): WorldSnapshot {
    const earthOrient = this.activeBranch
      ? computeExperimentalEarthOrientation(this.dataset, this.instantTdbSec)
      : interpolateEarthOrientation(this.dataset, this.instantTdbSec);
    const moonOrient = computeLunarOrientationBodyToIcrf(this.instantTdbSec);
    const activeParameters = this.collectActiveParameters();

    // Cas 1 : Branche Expérimenter dynamique active (Verlet variant + witness témoin)
    if (this.mode === 'experiment' && this.activeBranch) {
      const branch = this.activeBranch;
      const variantSide = this.buildSideSnapshotFromIntegrator(
        branch.variant,
        this.instantTdbSec,
        earthOrient,
        moonOrient,
      );
      const witnessSide = this.buildSideSnapshotFromIntegrator(
        branch.witness,
        this.instantTdbSec,
        earthOrient,
        moonOrient,
      );

      const bodiesPosMap: Record<string, Vec3> = {};
      for (const [id, b] of Object.entries(variantSide.bodies)) {
        bodiesPosMap[id] = b.positionM;
      }
      const frames = createDefaultFrameHierarchy(bodiesPosMap);

      let variantLunarOrbitM: readonly Vec3[] | undefined;
      let witnessLunarOrbitM: readonly Vec3[] | undefined;
      if (variantSide.bodies.earth?.alive && variantSide.bodies.moon?.alive) {
        variantLunarOrbitM = sampleOsculatingLunarOrbitM(
          variantSide.bodies.earth.positionM,
          variantSide.bodies.earth.velocityMPerS,
          variantSide.bodies.moon.positionM,
          variantSide.bodies.moon.velocityMPerS,
          variantSide.bodies.earth.muEffM3PerS2 + variantSide.bodies.moon.muEffM3PerS2,
        );
      }
      if (witnessSide.bodies.earth?.alive && witnessSide.bodies.moon?.alive) {
        witnessLunarOrbitM = sampleOsculatingLunarOrbitM(
          witnessSide.bodies.earth.positionM,
          witnessSide.bodies.earth.velocityMPerS,
          witnessSide.bodies.moon.positionM,
          witnessSide.bodies.moon.velocityMPerS,
          witnessSide.bodies.earth.muEffM3PerS2 + witnessSide.bodies.moon.muEffM3PerS2,
        );
      }

      const experimentBranch: ExperimentBranchState = Object.freeze({
        branchId: branch.branchId,
        originTdbSec: branch.originTdbSec,
        originUtcIso: branch.originUtcIso,
        stepSec: branch.stepSec,
        currentTick: branch.variant.tick,
        elapsedSec: branch.variant.elapsedSec,
        availableHistoryTicks: Object.freeze(Array.from(branch.historyByTick.keys())),
        earliestAvailableTick: branch.earliestAvailableTick,
        lineOfNodesIcrfUnit: branch.lineOfNodesIcrfUnit,
        activeParameters,
        variant: variantSide,
        witness: witnessSide,
        variantLunarOrbitM,
        witnessLunarOrbitM,
      });

      return Object.freeze({
        meta: Object.freeze({
          schemaVersion: COSMOS_STATE_SCHEMA_VERSION,
          modelId: COSMOS_MODEL_ID,
          modelVersion: COSMOS_MODEL_VERSION,
          catalogVersion: COSMOS_CATALOG.version,
          datasetId: this.dataset.datasetId,
          datasetVersion: this.dataset.version,
          mode: this.mode,
          branchId: this.branchId,
          revision: this.revision,
          tick: this.tick,
          site: this.site,
          instantTdbSec: this.instantTdbSec,
          instantUtcIso: tdbSecToUtcIso(this.instantTdbSec, this.dataset.taiMinusUtcSec),
          stateComputationSource: 'experimental-branch-instantaneous-geometry',
          lightTimeApproximationNote: EXPERIMENT_LIGHT_TIME_NOTE,
          earthRotationApproximationNote:
            this.instantTdbSec < this.dataset.validStartTdbSec || this.instantTdbSec > this.dataset.validEndTdbSec
              ? EXPERIMENT_EARTH_ROTATION_NOTE
              : undefined,
        }),
        bodies: variantSide.bodies,
        frames,
        earthOrientationItrsToGcrs: earthOrient,
        lunar: variantSide.lunar,
        sunTopocentric: variantSide.sunTopocentric,
        solarEclipse: variantSide.solarEclipse,
        lunarEclipse: variantSide.lunarEclipse,
        shadowGeometry: variantSide.shadowGeometry,
        experimentBranch,
        validWindow: Object.freeze({
          startTdbSec: this.effectiveMinTdbSec,
          endTdbSec: this.effectiveMaxTdbSec,
          startUtcIso: tdbSecToUtcIso(this.effectiveMinTdbSec, this.dataset.taiMinusUtcSec),
          endUtcIso: tdbSecToUtcIso(this.effectiveMaxTdbSec, this.dataset.taiMinusUtcSec),
        }),
        availableScales: AVAILABLE_SCALES,
        activeParameters,
      });
    }

    // Cas 2 : Mode Observer (ou variante présentation seule Jalon 1 sur éphémérides DE441)
    const bodies: Record<string, BodyStateSnapshot> = {};
    const bodiesPosMap: Record<string, Vec3> = {};

    for (const id of ['sun', 'earth', 'moon'] as const) {
      const cat = COSMOS_CATALOG.bodies[id];
      const state = interpolateBodyState(this.dataset, id, this.instantTdbSec);
      const massScale = this.massScaleByBody.get(id) ?? 1;
      const alive = this.aliveBodies.has(id);
      const orientationBodyToIcrf =
        id === 'earth' ? earthOrient : id === 'moon' ? moonOrient : IDENTITY_QUAT;
      bodies[id] = Object.freeze({
        id,
        nameFr: cat.nameFr,
        kind: cat.kind,
        positionM: state.posM,
        velocityMPerS: state.velMPerS,
        radiusM: cat.meanRadiusM,
        muEffM3PerS2: computeEffectiveMuM3PerS2(cat.muM3PerS2, this.gravityScale, massScale),
        massScale,
        orientationBodyToIcrf,
        orientation: orientationBodyToIcrf,
        alive,
      });
      bodiesPosMap[id] = state.posM;
    }

    const lunar = computeObserverLunarObservables(this.dataset, this.instantTdbSec, this.site);
    const { sunTopocentric, solarEclipse } = computeObserverSolarStateAndEclipse(
      this.dataset,
      this.instantTdbSec,
      this.site,
    );
    const lunarEclipse = computeObserverLunarEclipseObservables(this.dataset, this.instantTdbSec, undefined, this.site);
    const preferredCone =
      lunarEclipse.phase !== 'none'
        ? 'lunar-earth-on-moon'
        : solarEclipse.kind !== 'none'
          ? 'solar-moon-on-earth'
          : undefined;
    const shadowGeometry = computeObserverShadowConeGeometry3D(
      this.dataset,
      this.instantTdbSec,
      preferredCone,
    );
    const frames = createDefaultFrameHierarchy(bodiesPosMap);

    return Object.freeze({
      meta: Object.freeze({
        schemaVersion: COSMOS_STATE_SCHEMA_VERSION,
        modelId: COSMOS_MODEL_ID,
        modelVersion: COSMOS_MODEL_VERSION,
        catalogVersion: COSMOS_CATALOG.version,
        datasetId: this.dataset.datasetId,
        datasetVersion: this.dataset.version,
        mode: this.mode,
        branchId: this.branchId,
        revision: this.revision,
        tick: this.tick,
        site: this.site,
        instantTdbSec: this.instantTdbSec,
        instantUtcIso: tdbSecToUtcIso(this.instantTdbSec, this.dataset.taiMinusUtcSec),
        stateComputationSource:
          this.mode === 'observer'
            ? 'observer-ephemeris-de441'
            : 'observer-ephemeris-presentation-variant',
        lightTimeApproximationNote:
          this.mode === 'observer'
            ? null
            : 'Les positions des astres sont celles du vrai ciel.',
      }),
      bodies: Object.freeze(bodies),
      frames,
      earthOrientationItrsToGcrs: earthOrient,
      lunar,
      sunTopocentric,
      solarEclipse,
      lunarEclipse,
      shadowGeometry,
      experimentBranch: null,
      validWindow: Object.freeze({
        startTdbSec: this.effectiveMinTdbSec,
        endTdbSec: this.effectiveMaxTdbSec,
        startUtcIso: tdbSecToUtcIso(this.effectiveMinTdbSec, this.dataset.taiMinusUtcSec),
        endUtcIso: tdbSecToUtcIso(this.effectiveMaxTdbSec, this.dataset.taiMinusUtcSec),
      }),
      availableScales: AVAILABLE_SCALES,
      activeParameters,
    });
  }
}

export function createCosmosWorld(options: CreateCosmosWorldOptions): CosmosWorld {
  return new CosmosWorld(options);
}
