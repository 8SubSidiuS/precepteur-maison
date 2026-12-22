/**
 * Éphémérides versionnées, interpolation d’Hermite, quaternions ITRS->GCRS,
 * coordonnées topocentriques WGS84 et observables pures des phases lunaires.
 *
 * Module pur TypeScript (zéro dépendance DOM), calculs Float64 en unités SI.
 * Interdit strictement toute extrapolation silencieuse hors fenêtre de validité.
 */

import { interpolateHermiteWindow } from './hermite';
import type {
  BodyId,
  CameraBasis,
  CloseFlybyLightingCheck,
  EarthOrientationSample,
  EphemerisBodyTable,
  EphemerisDataset,
  LitDirectionProjection,
  LunarCalendarPhaseKey,
  LunarOrbitTrajectory,
  LunarPhaseObservables,
  LunationPrincipalPhases,
  ObserverSite,
  PrincipalLunarPhaseEvent,
  Quat,
  TopocentricCoordinates,
  Vec3,
} from '../types';
import {
  DEG_TO_RAD,
  EARTH_ROTATION_RATE_RAD_PER_S,
  LIGHT_TIME_SAFETY_MARGIN_SEC,
  J2000_JD_TDB,
  MOON_MEAN_RADIUS_M,
  RAD_TO_DEG,
  SECONDS_PER_DAY,
  SPEED_OF_LIGHT_M_PER_S,
  WGS84_A_METERS,
  WGS84_ECCENTRICITY_SQ,
} from './constants';
import { tdbSecToUtcIso } from './timeScales';

const ARCSEC_TO_RAD = Math.PI / (180 * 3600);


export class EphemerisValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EphemerisValidationError';
  }
}

export class EphemerisOutOfRangeError extends Error {
  readonly requestedTdbSec: number;
  readonly validStartTdbSec: number;
  readonly validEndTdbSec: number;

  constructor(requestedTdbSec: number, validStartTdbSec: number, validEndTdbSec: number) {
    super(
      `Instant TDB ${requestedTdbSec} s hors fenêtre valide [${validStartTdbSec}, ${validEndTdbSec}] s (extrapolation interdite).`,
    );
    this.name = 'EphemerisOutOfRangeError';
    this.requestedTdbSec = requestedTdbSec;
    this.validStartTdbSec = validStartTdbSec;
    this.validEndTdbSec = validEndTdbSec;
  }
}

// ---------------------------------------------------------------------------
// 1. Utilitaires vectoriels et quaternions (Float64)
// ---------------------------------------------------------------------------

export function dot3(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

export function cross3(a: Vec3, b: Vec3): Vec3 {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

export function sub3(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

export function add3(a: Vec3, b: Vec3): Vec3 {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

export function scale3(v: Vec3, s: number): Vec3 {
  return [v[0] * s, v[1] * s, v[2] * s];
}

export function norm3(v: Vec3): number {
  return Math.hypot(v[0], v[1], v[2]);
}

export function normalize3(v: Vec3): Vec3 {
  const n = norm3(v);
  if (n === 0) return [0, 0, 0];
  return [v[0] / n, v[1] / n, v[2] / n];
}

/** Applique une rotation par quaternion unitaire Hamilton `[x, y, z, w]` à un vecteur 3D. */
export function rotateVecByQuat(q: Quat, v: Vec3): Vec3 {
  const [qx, qy, qz, qw] = q;
  const tx = 2 * (qy * v[2] - qz * v[1]);
  const ty = 2 * (qz * v[0] - qx * v[2]);
  const tz = 2 * (qx * v[1] - qy * v[0]);
  return [
    v[0] + qw * tx + (qy * tz - qz * ty),
    v[1] + qw * ty + (qz * tx - qx * tz),
    v[2] + qw * tz + (qx * ty - qy * tx),
  ];
}

/** Applique la rotation inverse (conjuguée) d'un quaternion unitaire Hamilton. */
export function rotateVecByQuatConj(q: Quat, v: Vec3): Vec3 {
  return rotateVecByQuat([-q[0], -q[1], -q[2], q[3]], v);
}

/** Interpolation sphérique SLERP de deux quaternions unitaires avec harmonisation de signe. */
export function slerpQuat(q0: Quat, q1: Quat, u: number): Quat {
  let [x1, y1, z1, w1] = q1;
  let dot = q0[0] * x1 + q0[1] * y1 + q0[2] * z1 + q0[3] * w1;
  if (dot < 0) {
    dot = -dot;
    x1 = -x1;
    y1 = -y1;
    z1 = -z1;
    w1 = -w1;
  }
  if (dot > 0.999999999) {
    const rx = q0[0] + u * (x1 - q0[0]);
    const ry = q0[1] + u * (y1 - q0[1]);
    const rz = q0[2] + u * (z1 - q0[2]);
    const rw = q0[3] + u * (w1 - q0[3]);
    const n = Math.hypot(rx, ry, rz, rw);
    return [rx / n, ry / n, rz / n, rw / n];
  }
  const theta = Math.acos(Math.min(1, Math.max(-1, dot)));
  const sinTheta = Math.sin(theta);
  const s0 = Math.sin((1 - u) * theta) / sinTheta;
  const s1 = Math.sin(u * theta) / sinTheta;
  const rx = s0 * q0[0] + s1 * x1;
  const ry = s0 * q0[1] + s1 * y1;
  const rz = s0 * q0[2] + s1 * z1;
  const rw = s0 * q0[3] + s1 * w1;
  const n = Math.hypot(rx, ry, rz, rw);
  return [rx / n, ry / n, rz / n, rw / n];
}

// ---------------------------------------------------------------------------
// 2. Horloges (UTC ISO <-> TDB secondes depuis J2000.0) & temps profond
// ---------------------------------------------------------------------------

export { computeTdbMinusTtSec, tdbSecToUtcIso, utcIsoToTdbSec } from './timeScales';

/**
 * Formate une durée cosmologique en millions / milliards d'années sans jamais
 * passer par `Date` (valide au-delà de +10 milliards d'années, hors domaine ECMAScript `Date`).
 */
export function formatDeepTimeElapsedYears(elapsedYears: number): string {
  if (!Number.isFinite(elapsedYears)) {
    throw new Error(`Durée cosmologique non finie : ${elapsedYears}`);
  }
  const abs = Math.abs(elapsedYears);
  const sign = elapsedYears < 0 ? '−' : '+';
  if (abs >= 1e9) {
    return `${sign}${(abs / 1e9).toFixed(2)} Ga`;
  }
  if (abs >= 1e6) {
    return `${sign}${(abs / 1e6).toFixed(1)} Ma`;
  }
  return `${sign}${Math.round(abs)} ans`;
}

// ---------------------------------------------------------------------------
// 3. Validation du jeu de données & interpolation Hermite cubique
// ---------------------------------------------------------------------------

function hasFiniteComponents(value: unknown, length: number): boolean {
  return Array.isArray(value) && value.length === length && Array.from(value).every(Number.isFinite);
}

export function validateEphemerisDataset(raw: unknown): EphemerisDataset {
  if (!raw || typeof raw !== 'object') {
    throw new EphemerisValidationError('Jeu de données éphémérides invalide (objet attendu).');
  }
  const ds = raw as Partial<EphemerisDataset>;
  if (ds.schemaVersion !== 'cosmos-ephemeris/1.0') {
    throw new EphemerisValidationError(
      `Version de schéma éphémérides non prise en charge : "${String(ds.schemaVersion)}".`,
    );
  }
  if (
    !Number.isFinite(ds.validStartTdbSec) ||
    !Number.isFinite(ds.validEndTdbSec) ||
    (ds.validStartTdbSec as number) >= (ds.validEndTdbSec as number)
  ) {
    throw new EphemerisValidationError('Fenêtre de validité TDB invalide.');
  }
  // Les états sont soustraits et interpolés ensemble. Un jeu héliocentrique, en TT,
  // ou daté depuis une autre époque peut être fini et produire pourtant un faux ciel.
  if (ds.frame !== 'ICRF-SSB' || ds.timeScale !== 'TDB' || ds.epochJdTdb !== J2000_JD_TDB) {
    throw new EphemerisValidationError('États barycentriques ICRF en secondes TDB depuis J2000 requis.');
  }
  if (!Number.isFinite(ds.taiMinusUtcSec) || !Number.isFinite(ds.nominalDeltaTSec)) {
    throw new EphemerisValidationError('Décalages des échelles de temps invalides.');
  }
  const validStart = ds.validStartTdbSec as number;
  const validEnd = ds.validEndTdbSec as number;
  const { displayStartTdbSec, displayEndTdbSec } = ds;
  if (typeof displayStartTdbSec !== 'number' || typeof displayEndTdbSec !== 'number'
    || !(validStart <= displayStartTdbSec && displayStartTdbSec < displayEndTdbSec && displayEndTdbSec <= validEnd)) {
    throw new EphemerisValidationError('Fenêtre d’affichage hors des éphémérides.');
  }
  if (!ds.bodies || !ds.bodies.sun || !ds.bodies.earth || !ds.bodies.moon) {
    throw new EphemerisValidationError('Corps requis manquants (sun, earth, moon).');
  }
  const requiredNaifIds: Readonly<Record<string, number>> = { sun: 10, earth: 399, moon: 301 };
  for (const [id, table] of Object.entries(ds.bodies)) {
    if (!table || !Array.isArray(table.samples) || table.samples.length < 2) {
      throw new EphemerisValidationError(`Table d'éphémérides insuffisante pour "${id}".`);
    }
    if (table.bodyId !== id || (Object.hasOwn(requiredNaifIds, id) && table.naifId !== requiredNaifIds[id])) {
      throw new EphemerisValidationError(`Identité de la table incompatible avec le corps "${id}".`);
    }
    for (let i = 0; i < table.samples.length; i++) {
      const sample = table.samples[i];
      if (!sample || !hasFiniteComponents(sample.posM, 3) || !hasFiniteComponents(sample.velMPerS, 3)) {
        throw new EphemerisValidationError(`État cartésien invalide pour "${id}" à l'index ${i}.`);
      }
      if (!Number.isFinite(sample.tdbSec)) {
        throw new EphemerisValidationError(`Instant TDB non fini pour "${id}" à l'index ${i}.`);
      }
      if (i > 0 && table.samples[i].tdbSec <= table.samples[i - 1].tdbSec) {
        throw new EphemerisValidationError(`Échantillons non croissants pour "${id}" à l'index ${i}.`);
      }
    }
    const firstT = table.samples[0].tdbSec;
    const lastT = table.samples[table.samples.length - 1].tdbSec;
    if (firstT > validStart || lastT < validEnd) {
      throw new EphemerisValidationError(
        `La table "${id}" [${firstT}, ${lastT}] ne couvre pas toute la fenêtre [${validStart}, ${validEnd}].`,
      );
    }
  }
  if (
    !ds.earthOrientation ||
    !Array.isArray(ds.earthOrientation.samples) ||
    ds.earthOrientation.samples.length < 2
  ) {
    throw new EphemerisValidationError("Échantillons d'orientation terrestre manquants.");
  }
  const orientSamples: readonly EarthOrientationSample[] = ds.earthOrientation.samples;
  const hasTrueOfDate = orientSamples[0]?.qGcrsToTrueOfDate !== undefined;
  for (let i = 0; i < orientSamples.length; i++) {
    if (!Number.isFinite(orientSamples[i]?.tdbSec)) {
      throw new EphemerisValidationError(
        `Instant TDB non fini dans earthOrientation à l'index ${i}.`,
      );
    }
    if (i > 0 && orientSamples[i].tdbSec <= orientSamples[i - 1].tdbSec) {
      throw new EphemerisValidationError(
        `Échantillons earthOrientation non strictement croissants à l'index ${i}.`,
      );
    }
    const { qGcrsToTrueOfDate, trueObliquityRad, ut1MinusUtcSec, deltaTSec } = orientSamples[i];
    if (!Number.isFinite(ut1MinusUtcSec) || !Number.isFinite(deltaTSec)) {
      throw new EphemerisValidationError(`Horloge d’orientation terrestre invalide à l'index ${i}.`);
    }
    if ((qGcrsToTrueOfDate !== undefined) !== hasTrueOfDate || (trueObliquityRad !== undefined) !== hasTrueOfDate) {
      throw new EphemerisValidationError('Orientation vraie de date et obliquité requises ensemble sur toute la table.');
    }
    if (qGcrsToTrueOfDate !== undefined) {
      if (!hasFiniteComponents(qGcrsToTrueOfDate, 4) || Math.abs(Math.hypot(...qGcrsToTrueOfDate) - 1) > 1e-6
        || typeof trueObliquityRad !== 'number' || !(trueObliquityRad > 0 && trueObliquityRad < Math.PI)) {
        throw new EphemerisValidationError(`Rotation ou obliquité vraie de date invalide à l'index ${i}.`);
      }
      const previous = orientSamples[i - 1]?.qGcrsToTrueOfDate;
      if (previous && previous.reduce((dot, v, axis) => dot + v * qGcrsToTrueOfDate[axis], 0) < 0) {
        throw new EphemerisValidationError(`Signe du quaternion vrai de date non harmonisé à l'index ${i}.`);
      }
    }
    const q = orientSamples[i].itrsToGcrs;
    if (!hasFiniteComponents(q, 4)) {
      throw new EphemerisValidationError(`Quaternion d’orientation invalide à l'index ${i}.`);
    }
    const norm = Math.hypot(q[0], q[1], q[2], q[3]);
    if (!Number.isFinite(norm) || Math.abs(norm - 1) > 1e-6) {
      throw new EphemerisValidationError(`Quaternion non unitaire à l'index ${i} (norme=${norm}).`);
    }
    if (i > 0) {
      const prev = orientSamples[i - 1].itrsToGcrs;
      const dot = prev[0] * q[0] + prev[1] * q[1] + prev[2] * q[2] + prev[3] * q[3];
      if (dot < 0) {
        throw new EphemerisValidationError(`Signe de quaternion non harmonisé à l'index ${i}.`);
      }
      // Vérifie un pas angulaire strictement inférieur à un demi-tour (angle = 2*acos(dot) < pi => dot > 0)
      const angle = 2 * Math.acos(Math.min(1, dot));
      if (angle >= Math.PI * 0.75) {
        throw new EphemerisValidationError(
          `Cadence de quaternions trop grande à l'index ${i} (${(angle * RAD_TO_DEG).toFixed(1)}°).`,
        );
      }
    }
  }
  const orientFirstT = orientSamples[0].tdbSec;
  const orientLastT = orientSamples[orientSamples.length - 1].tdbSec;
  if (orientFirstT > validStart || orientLastT < validEnd) {
    throw new EphemerisValidationError(
      `earthOrientation [${orientFirstT}, ${orientLastT}] ne couvre pas toute la fenêtre [${validStart}, ${validEnd}].`,
    );
  }
  return ds as EphemerisDataset;
}

/**
 * Interpolation Hermite cubique exacte sur un intervalle `[t0, t1]` :
 * renvoie la position et la dérivée temporelle analytique (vitesse en m/s).
 * Pour `x(t) = t^3` sur `[0, 1]`, renvoie exactement `x(0.5) = 0.125` et `v(0.5) = 0.75`.
 */
export function evaluateCubicHermite1D(
  x0: number,
  v0: number,
  x1: number,
  v1: number,
  dt: number,
  u: number,
): { readonly pos: number; readonly vel: number } {
  const u2 = u * u;
  const u3 = u2 * u;

  const h00 = 2 * u3 - 3 * u2 + 1;
  const h10 = u3 - 2 * u2 + u;
  const h01 = -2 * u3 + 3 * u2;
  const h11 = u3 - u2;
  const pos = h00 * x0 + h10 * dt * v0 + h01 * x1 + h11 * dt * v1;

  const dh00 = 6 * u2 - 6 * u;
  const dh10 = 3 * u2 - 4 * u + 1;
  const dh01 = -6 * u2 + 6 * u;
  const dh11 = 3 * u2 - 2 * u;
  const vel = (dh00 * x0 + dh01 * x1) / dt + dh10 * v0 + dh11 * v1;

  return { pos, vel };
}

function findBracketIndex(samples: readonly { readonly tdbSec: number }[], tdbSec: number): number {
  const n = samples.length;
  const tStart = samples[0].tdbSec;
  const tEnd = samples[n - 1].tdbSec;
  if (!Number.isFinite(tdbSec) || tdbSec < tStart || tdbSec > tEnd) {
    throw new EphemerisOutOfRangeError(tdbSec, tStart, tEnd);
  }
  if (tdbSec === tEnd) {
    return n - 2;
  }
  let lo = 0;
  let hi = n - 2;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (samples[mid].tdbSec <= tdbSec) {
      if (tdbSec < samples[mid + 1].tdbSec) {
        return mid;
      }
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return Math.max(0, Math.min(n - 2, lo));
}

/**
 * Interpole la position et la vitesse géométriques barycentriques ICRF d'un corps (SI).
 * Interdit strictement toute extrapolation hors de la fenêtre couverte par les échantillons.
 */
export function interpolateBodyTable(
  table: EphemerisBodyTable,
  tdbSec: number,
): { readonly posM: Vec3; readonly velMPerS: Vec3 } {
  const idx = findBracketIndex(table.samples, tdbSec);
  // Restituer les valeurs tabulées au bit près, y compris au dernier nœud.
  const node = table.samples[idx].tdbSec === tdbSec ? table.samples[idx] : table.samples[idx + 1];
  if (node.tdbSec === tdbSec) return { posM: [...node.posM], velMPerS: [...node.velMPerS] };
  return interpolateHermiteWindow(table, idx, tdbSec);
}

export function interpolateBodyState(
  dataset: EphemerisDataset,
  bodyId: BodyId,
  tdbSec: number,
): { readonly posM: Vec3; readonly velMPerS: Vec3 } {
  const table = dataset.bodies[bodyId];
  if (!table) {
    throw new Error(`Table d'éphémérides introuvable pour le corps "${bodyId}"`);
  }
  return interpolateBodyTable(table, tdbSec);
}

/** Interpole le quaternion unitaire ITRS -> GCRS par SLERP (sans extrapolation). */
export function interpolateEarthOrientation(dataset: EphemerisDataset, tdbSec: number): Quat {
  const samples = dataset.earthOrientation.samples;
  const idx = findBracketIndex(samples, tdbSec);
  const s0 = samples[idx];
  const s1 = samples[idx + 1];
  const dt = s1.tdbSec - s0.tdbSec;
  const u = (tdbSec - s0.tdbSec) / dt;
  return slerpQuat(s0.itrsToGcrs, s1.itrsToGcrs, u);
}

/** En variante seulement, prolonge la rotation sidérale autour du pôle ITRS à la borne. */
export function computeExperimentalEarthOrientation(dataset: EphemerisDataset, tdbSec: number): Quat {
  const anchorTdbSec = Math.max(dataset.validStartTdbSec, Math.min(dataset.validEndTdbSec, tdbSec));
  const anchor = interpolateEarthOrientation(dataset, anchorTdbSec);
  if (anchorTdbSec === tdbSec) return anchor;

  // q_ITRS→GCRS(borne) × q_z(ω Δt) : la rotation est exprimée dans le repère terrestre,
  // dont le pôle conserve sa direction inertielle à la borne des données.
  const [x, y, z, w] = anchor;
  const halfAngle = 0.5 * EARTH_ROTATION_RATE_RAD_PER_S * (tdbSec - anchorTdbSec);
  const sin = Math.sin(halfAngle);
  const cos = Math.cos(halfAngle);
  return [x * cos + y * sin, y * cos - x * sin, z * cos + w * sin, w * cos - z * sin];
}

// ---------------------------------------------------------------------------
// 4. Géodésie WGS84, repère topocentrique ENU, retard de lumière & aberration
// ---------------------------------------------------------------------------

/** Convertit des coordonnées géodésiques WGS84 (latitude N+, longitude E+, altitude m) en ECEF/ITRS (m). */
export function geodeticToItrsM(site: ObserverSite): Vec3 {
  const lat = site.latitudeDeg * DEG_TO_RAD;
  const lon = site.longitudeDeg * DEG_TO_RAD;
  const sinLat = Math.sin(lat);
  const cosLat = Math.cos(lat);
  const N = WGS84_A_METERS / Math.sqrt(1 - WGS84_ECCENTRICITY_SQ * sinLat * sinLat);
  const h = site.altitudeMeters;
  return [
    (N + h) * cosLat * Math.cos(lon),
    (N + h) * cosLat * Math.sin(lon),
    (N * (1 - WGS84_ECCENTRICITY_SQ) + h) * sinLat,
  ];
}

/** Base locale topocentrique ENU (Est, Nord, Zénith) exprimée en ITRS. */
export function computeEnuBasisItrs(site: ObserverSite): {
  readonly east: Vec3;
  readonly north: Vec3;
  readonly up: Vec3;
} {
  const lat = site.latitudeDeg * DEG_TO_RAD;
  const lon = site.longitudeDeg * DEG_TO_RAD;
  const sinLat = Math.sin(lat);
  const cosLat = Math.cos(lat);
  const sinLon = Math.sin(lon);
  const cosLon = Math.cos(lon);
  return {
    east: [-sinLon, cosLon, 0],
    north: [-sinLat * cosLon, -sinLat * sinLon, cosLat],
    up: [cosLat * cosLon, cosLat * sinLon, sinLat],
  };
}

/** Applique une seule fois l'aberration stellaire relativiste à une direction astrométrique unitaire. */
export function applyStellarAberration(astrometricUnit: Vec3, observerVelSsbMPerS: Vec3): Vec3 {
  const bx = observerVelSsbMPerS[0] / SPEED_OF_LIGHT_M_PER_S;
  const by = observerVelSsbMPerS[1] / SPEED_OF_LIGHT_M_PER_S;
  const bz = observerVelSsbMPerS[2] / SPEED_OF_LIGHT_M_PER_S;
  const beta2 = bx * bx + by * by + bz * bz;
  const invGamma = Math.sqrt(Math.max(0, 1 - beta2));
  const uDotB = astrometricUnit[0] * bx + astrometricUnit[1] * by + astrometricUnit[2] * bz;
  const k = 1 + uDotB / (1 + invGamma);
  return normalize3([
    invGamma * astrometricUnit[0] + k * bx,
    invGamma * astrometricUnit[1] + k * by,
    invGamma * astrometricUnit[2] + k * bz,
  ]);
}

/**
 * Résout le temps d'émission par itération de retard de lumière depuis un récepteur barycentrique.
 * Ne réalise aucune extrapolation silencieuse (si `t_rx - tau` sort de la fenêtre, l'erreur remonte).
 */
export function solveLightTimeEmission(
  dataset: EphemerisDataset,
  targetId: BodyId,
  receiverPosSsbM: Vec3,
  receptionTdbSec: number,
): {
  readonly emissionTdbSec: number;
  readonly lightTimeSec: number;
  readonly targetPosM: Vec3;
  readonly targetVelMPerS: Vec3;
  readonly vectorToTargetM: Vec3;
  readonly distanceM: number;
} {
  let emissionTdbSec = receptionTdbSec;
  // Le rapport de contraction est au plus |v_cible|/c (~10⁻⁴ ici). La position et la
  // vitesse retournées décrivent la même époque de réflexion à la précision Float64.
  for (let i = 0; i < 12; i++) {
    const target = interpolateBodyState(dataset, targetId, emissionTdbSec);
    const vectorToTargetM = sub3(target.posM, receiverPosSsbM);
    const distanceM = norm3(vectorToTargetM);
    const lightTimeSec = distanceM / SPEED_OF_LIGHT_M_PER_S;
    const next = receptionTdbSec - lightTimeSec;
    if (Math.abs(next - emissionTdbSec) <= 2 * Number.EPSILON * Math.max(1, Math.abs(receptionTdbSec))) {
      return { emissionTdbSec, lightTimeSec, targetPosM: target.posM, targetVelMPerS: target.velMPerS, vectorToTargetM, distanceM };
    }
    emissionTdbSec = next;
  }
  throw new Error(`Le temps de lumière vers "${targetId}" n’a pas convergé.`);
}

// ---------------------------------------------------------------------------
// 5. Équateur et écliptique de date (SOFA tabulé, approximation pour les anciens jeux)
// ---------------------------------------------------------------------------

function rotXVec(v: Vec3, a: number): Vec3 {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [v[0], c * v[1] - s * v[2], s * v[1] + c * v[2]];
}

function rotYVec(v: Vec3, a: number): Vec3 {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [c * v[0] + s * v[2], v[1], -s * v[0] + c * v[2]];
}

function rotZVec(v: Vec3, a: number): Vec3 {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [c * v[0] - s * v[1], s * v[0] + c * v[1], v[2]];
}

function computePrecessionNutationAngles(tdbSec: number) {
  const T = tdbSec / (36525 * SECONDS_PER_DAY);
  const T2 = T * T;
  const T3 = T2 * T;

  const zetaA = (2.650545 + 2306.083227 * T + 0.2988499 * T2 + 0.01801828 * T3) * ARCSEC_TO_RAD;
  const zA = (-2.650545 + 2306.077181 * T + 1.0927348 * T2 + 0.01826837 * T3) * ARCSEC_TO_RAD;
  const thetaA = (2004.191903 * T - 0.4294934 * T2 - 0.04182264 * T3) * ARCSEC_TO_RAD;

  const omega = (125.04452 - 1934.136261 * T + 0.0020708 * T2 + T3 / 450000) * DEG_TO_RAD;
  const L = (280.4665 + 36000.7698 * T) * DEG_TO_RAD;
  const Lp = (218.3165 + 481267.8813 * T) * DEG_TO_RAD;
  const l = (134.96298 + 477198.867398 * T) * DEG_TO_RAD;
  const lp = (357.52772 + 35999.05034 * T) * DEG_TO_RAD;
  const D = (297.85036 + 445267.11148 * T) * DEG_TO_RAD;

  const dPsiArcsec =
    (-17.1996 - 0.01742 * T) * Math.sin(omega) +
    (-1.3187 - 0.00016 * T) * Math.sin(2 * L) -
    0.2274 * Math.sin(2 * Lp) +
    0.2062 * Math.sin(2 * omega) +
    0.1426 * Math.sin(lp) +
    0.0712 * Math.sin(l) -
    0.0517 * Math.sin(2 * L + lp) -
    0.0386 * Math.sin(2 * Lp - omega) -
    0.0301 * Math.sin(2 * Lp + l) +
    0.0217 * Math.sin(2 * L - lp) -
    0.0158 * Math.sin(l - 2 * D) +
    0.0129 * Math.sin(2 * L - omega) +
    0.0123 * Math.sin(2 * Lp - l);

  const dEpsArcsec =
    (9.2025 + 0.00089 * T) * Math.cos(omega) +
    (0.5736 - 0.00031 * T) * Math.cos(2 * L) +
    0.0977 * Math.cos(2 * Lp) -
    0.0895 * Math.cos(2 * omega) +
    0.0224 * Math.cos(2 * L + lp) +
    0.0200 * Math.cos(2 * Lp - omega) +
    0.0129 * Math.cos(2 * Lp + l) -
    0.0095 * Math.cos(2 * L - lp) -
    0.0070 * Math.cos(2 * L - omega);

  const eps0Arcsec = 84381.406 - 46.836769 * T - 0.0001831 * T2 + 0.0020034 * T3;
  return {
    zetaA,
    zA,
    thetaA,
    dPsiRad: dPsiArcsec * ARCSEC_TO_RAD,
    meanObliquityRad: eps0Arcsec * ARCSEC_TO_RAD,
    trueObliquityRad: (eps0Arcsec + dEpsArcsec) * ARCSEC_TO_RAD,
  };
}

/** Equation of the equinoxes for the analytic true-of-date frame (degrees). */
export function equationOfEquinoxesDeg(tdbSec: number) {
  const { dPsiRad, meanObliquityRad } = computePrecessionNutationAngles(tdbSec);
  return dPsiRad * Math.cos(meanObliquityRad) / DEG_TO_RAD;
}

/** Orientation astronomique de date partagée par le diagramme, la caméra et le solveur de phases. */
function equatorOfDate(tdbSec: number, dataset?: EphemerisDataset) {
  if (dataset) {
    const samples = dataset.earthOrientation.samples;
    const i = findBracketIndex(samples, tdbSec);
    const a = samples[i];
    const b = samples[i + 1];
    if (a.qGcrsToTrueOfDate && b.qGcrsToTrueOfDate && a.trueObliquityRad !== undefined && b.trueObliquityRad !== undefined) {
      const u = (tdbSec - a.tdbSec) / (b.tdbSec - a.tdbSec);
      return {
        rotation: slerpQuat(a.qGcrsToTrueOfDate, b.qGcrsToTrueOfDate, u),
        trueObliquityRad: a.trueObliquityRad + u * (b.trueObliquityRad - a.trueObliquityRad),
      };
    }
  }
  // Compatibilité des tables v1 sans SOFA : précession polynomiale et nutation tronquée.
  const { zetaA, zA, thetaA, dPsiRad, meanObliquityRad, trueObliquityRad } = computePrecessionNutationAngles(tdbSec);
  const transformAxis = (v: Vec3) => {
    const meanOfDate = rotZVec(rotYVec(rotZVec(v, zetaA), -thetaA), zA);
    return rotXVec(rotZVec(rotXVec(meanOfDate, -meanObliquityRad), dPsiRad), trueObliquityRad);
  };
  return {
    rotation: mat3ColumnsToUnitQuat(transformAxis([1, 0, 0]), transformAxis([0, 1, 0]), transformAxis([0, 0, 1])),
    trueObliquityRad,
  };
}

/** Transforme un vecteur GCRS/ICRF vers l'équateur vrai et l'équinoxe de date (TOD). */
export function gcrsToTrueOfDate(vGcrs: Vec3, tdbSec: number, dataset?: EphemerisDataset): Vec3 {
  return rotateVecByQuat(equatorOfDate(tdbSec, dataset).rotation, vGcrs);
}

/** Transforme un vecteur TOD en GCRS/ICRF. */
export function trueOfDateToGcrs(vTod: Vec3, tdbSec: number, dataset?: EphemerisDataset): Vec3 {
  return rotateVecByQuatConj(equatorOfDate(tdbSec, dataset).rotation, vTod);
}

/** Transforme un vecteur GCRS/ICRF vers l'écliptique et l'équinoxe vrais de date. */
export function gcrsToTrueEclipticOfDate(vGcrs: Vec3, tdbSec: number, dataset?: EphemerisDataset): Vec3 {
  const { rotation, trueObliquityRad } = equatorOfDate(tdbSec, dataset);
  return rotXVec(rotateVecByQuat(rotation, vGcrs), -trueObliquityRad);
}

// ---------------------------------------------------------------------------
// 6. Fonctions pures des observables de phase lunaire
// ---------------------------------------------------------------------------

/**
 * Fraction orthographique éclairée du disque visible hors éclipse :
 * `k = (1 + ŝ · ô) / 2` ∈ [0, 1].
 * - `ŝ` = direction unitaire de la Lune vers le Soleil
 * - `ô` = direction unitaire de la Lune vers l'observateur
 */
export function computeOrthographicIlluminatedFraction(
  sunDirFromMoon: Vec3,
  observerDirFromMoon: Vec3,
): number {
  const s = normalize3(sunDirFromMoon);
  const o = normalize3(observerDirFromMoon);
  const cosPhase = Math.max(-1, Math.min(1, dot3(s, o)));
  return 0.5 * (1 + cosPhase);
}

/**
 * Projette la direction éclairée `ŝ - (ŝ · ô) ô` sur une base caméra `(right, up, forward)`.
 * Lorsque la projection s'annule (alignement quasi exact), `isDirectionDefined` vaut `false`
 * et les angles retournent `null` afin que l'interface masque l'indicateur directionnel.
 */
export function projectLitDirectionOnCamera(
  sunDirFromMoon: Vec3,
  observerDirFromMoon: Vec3,
  cameraBasis: CameraBasis,
  orientationConvention: 'celestial-north-to-east' | 'local-vertical',
): LitDirectionProjection {
  const s = normalize3(sunDirFromMoon);
  const o = normalize3(observerDirFromMoon);
  const sDotO = dot3(s, o);
  const proj = sub3(s, scale3(o, sDotO));
  const projLen = norm3(proj);

  if (projLen < 1e-6) {
    return {
      orientationConvention,
      positionAngleDeg: null,
      screenRight: 0,
      screenUp: 0,
      screenAngleRad: null,
      isDirectionDefined: false,
    };
  }

  const pUnit = scale3(proj, 1 / projLen);
  const screenRight = dot3(pUnit, cameraBasis.right);
  const screenUp = dot3(pUnit, cameraBasis.up);
  const screenAngleRad = Math.atan2(screenUp, screenRight);

  // Sur la voûte céleste vue de la Terre, `up` = Nord céleste (ou Zénith), `right` = Ouest (droite),
  // et Est céleste (sens trigonométrique anti-horaire depuis le Nord) = -right.
  const eastLike = -screenRight;
  const rawPaDeg = Math.atan2(eastLike, screenUp) * RAD_TO_DEG;
  const positionAngleDeg = ((rawPaDeg % 360) + 360) % 360;

  return {
    orientationConvention,
    positionAngleDeg,
    screenRight,
    screenUp,
    screenAngleRad,
    isDirectionDefined: true,
  };
}

/**
 * Fait tourner les axes `(right, up)` d'une caméra de `angleRad` dans le sens trigonométrique
 * autour de la ligne de visée (vers l'observateur, i.e. rotation du cadre de dessin de `+angleRad`).
 */
export function rotateCameraBasisAroundLineOfSight(
  basis: CameraBasis,
  angleRad: number,
): CameraBasis {
  const c = Math.cos(angleRad);
  const s = Math.sin(angleRad);
  const newRight = add3(scale3(basis.right, c), scale3(basis.up, s));
  const newUp = add3(scale3(basis.right, -s), scale3(basis.up, c));
  return {
    right: normalize3(newRight),
    up: normalize3(newUp),
    forward: basis.forward,
  };
}

/** Tolérance numérique du franchissement, couvrant la bissection à 0,05 s et l'arrondi UTC à la milliseconde. */
export const EXACT_PRINCIPAL_PHASE_HALF_WIDTH_DEG = 1e-5;
/** Demi-largeur angulaire (en degrés) de la plage d'aspect « Près de … » autour des 4 phases principales. */
export const NEAR_PRINCIPAL_PHASE_HALF_WIDTH_DEG = 15.0;

/**
 * Détermine la phase calendaire géocentrique et son libellé français depuis l'élongation écliptique [0, 360).
 * Distingue strictement :
 * - le franchissement calculé (à la tolérance numérique du solveur près) :
 *   `« Nouvelle lune »`, `« Premier quartier »`, `« Pleine lune »`, `« Dernier quartier »` ;
 * - le voisinage (jusqu'à 15° du franchissement, ex. 23 mai 19 h TU à 93,99°) :
 *   `« Près de la nouvelle lune »`, `« Près du premier quartier »`, `« Près de la pleine lune »`,
 *   `« Près du dernier quartier »` ;
 * - les plages intermédiaires (`Premier croissant`, `Lune gibbeuse croissante`, `Lune gibbeuse décroissante`, `Dernier croissant`).
 */
export function classifyCalendarLunarPhase(elongationDeg: number): {
  readonly key: LunarCalendarPhaseKey;
  readonly nameFr: string;
  readonly isWaxing: boolean;
  readonly isExactPrincipalEvent: boolean;
} {
  const e = ((elongationDeg % 360) + 360) % 360;
  const isWaxing = e > 0 && e < 180;
  const distTo = (target: number) => {
    const raw = Math.abs(e - target);
    return Math.min(raw, 360 - raw);
  };

  const dNew = distTo(0);
  if (dNew <= NEAR_PRINCIPAL_PHASE_HALF_WIDTH_DEG) {
    const isExact = dNew <= EXACT_PRINCIPAL_PHASE_HALF_WIDTH_DEG;
    return {
      key: 'new-moon',
      nameFr: isExact ? 'Nouvelle lune' : 'Près de la nouvelle lune',
      isWaxing,
      isExactPrincipalEvent: isExact,
    };
  }

  const dFq = distTo(90);
  if (dFq <= NEAR_PRINCIPAL_PHASE_HALF_WIDTH_DEG) {
    const isExact = dFq <= EXACT_PRINCIPAL_PHASE_HALF_WIDTH_DEG;
    return {
      key: 'first-quarter',
      nameFr: isExact ? 'Premier quartier' : 'Près du premier quartier',
      isWaxing,
      isExactPrincipalEvent: isExact,
    };
  }

  const dFull = distTo(180);
  if (dFull <= NEAR_PRINCIPAL_PHASE_HALF_WIDTH_DEG) {
    const isExact = dFull <= EXACT_PRINCIPAL_PHASE_HALF_WIDTH_DEG;
    return {
      key: 'full-moon',
      nameFr: isExact ? 'Pleine lune' : 'Près de la pleine lune',
      isWaxing,
      isExactPrincipalEvent: isExact,
    };
  }

  const dLq = distTo(270);
  if (dLq <= NEAR_PRINCIPAL_PHASE_HALF_WIDTH_DEG) {
    const isExact = dLq <= EXACT_PRINCIPAL_PHASE_HALF_WIDTH_DEG;
    return {
      key: 'last-quarter',
      nameFr: isExact ? 'Dernier quartier' : 'Près du dernier quartier',
      isWaxing,
      isExactPrincipalEvent: isExact,
    };
  }

  if (e < 90) {
    return { key: 'waxing-crescent', nameFr: 'Premier croissant', isWaxing, isExactPrincipalEvent: false };
  }
  if (e < 180) {
    return { key: 'waxing-gibbous', nameFr: 'Lune gibbeuse croissante', isWaxing, isExactPrincipalEvent: false };
  }
  if (e < 270) {
    return { key: 'waning-gibbous', nameFr: 'Lune gibbeuse décroissante', isWaxing, isExactPrincipalEvent: false };
  }
  return { key: 'waning-crescent', nameFr: 'Dernier croissant', isWaxing, isExactPrincipalEvent: false };
}

/**
 * Calcule l'élongation en longitude écliptique apparente géocentrique (Lune - Soleil) mod 360°,
 * dans l'écliptique et l'équinoxe de date. Indépendante du site terrestre.
 */
export function computeApparentGeocentricEclipticElongationDeg(
  dataset: EphemerisDataset,
  tdbSec: number,
): {
  readonly elongationDeg: number;
  readonly moonEclipticUnit: Vec3;
  readonly sunEclipticUnit: Vec3;
} {
  const earth = interpolateBodyState(dataset, 'earth', tdbSec);
  const moonLt = solveLightTimeEmission(dataset, 'moon', earth.posM, tdbSec);
  return geocentricEclipticDirections(dataset, tdbSec, earth, moonLt, equatorOfDate(tdbSec, dataset));
}

function geocentricEclipticDirections(
  dataset: EphemerisDataset,
  tdbSec: number,
  earth: ReturnType<typeof interpolateBodyState>,
  moonLt: ReturnType<typeof solveLightTimeEmission>,
  equator: ReturnType<typeof equatorOfDate>,
) {
  const sunLt = solveLightTimeEmission(dataset, 'sun', earth.posM, tdbSec);
  const apparentEclipticDirection = (vectorToTargetM: Vec3) => {
    const aberrated = applyStellarAberration(normalize3(vectorToTargetM), earth.velMPerS);
    return rotXVec(rotateVecByQuat(equator.rotation, aberrated), -equator.trueObliquityRad);
  };
  const moonEcl = apparentEclipticDirection(moonLt.vectorToTargetM);
  const sunEcl = apparentEclipticDirection(sunLt.vectorToTargetM);

  const lonMoon = Math.atan2(moonEcl[1], moonEcl[0]);
  const lonSun = Math.atan2(sunEcl[1], sunEcl[0]);
  const deg = (((lonMoon - lonSun) * RAD_TO_DEG) % 360 + 360) % 360;

  return {
    elongationDeg: deg,
    moonEclipticUnit: moonEcl,
    sunEclipticUnit: sunEcl,
  };
}

/**
 * Déroule une série d'angles en degrés `[0, 360)` en une suite continue (supprime les sauts 360° -> 0°).
 */
export function unwrapAnglesDeg(anglesDeg: readonly number[]): number[] {
  if (anglesDeg.length === 0) return [];
  const out = [anglesDeg[0]];
  for (let i = 1; i < anglesDeg.length; i++) {
    let delta = anglesDeg[i] - anglesDeg[i - 1];
    while (delta < -180) delta += 360;
    while (delta > 180) delta -= 360;
    out.push(out[i - 1] + delta);
  }
  return out;
}

export type { PrincipalLunarPhaseEvent };

/**
 * Identifie les franchissements de multiples de 90° dans une suite d'angles déroulés,
 * en utilisant des intervalles semi-ouverts `(a0, a1]` après le premier intervalle `[a0, a1]`
 * afin de ne jamais émettre deux fois un franchissement tombant exactement sur un nœud.
 */
export function findBracketedQuarterCrossings(
  unwrappedAnglesDeg: readonly number[],
): Array<{ readonly bracketIndex: number; readonly quarterIndex: number }> {
  const crossings: Array<{ readonly bracketIndex: number; readonly quarterIndex: number }> = [];
  for (let i = 0; i < unwrappedAnglesDeg.length - 1; i++) {
    const a0 = unwrappedAnglesDeg[i];
    const a1 = unwrappedAnglesDeg[i + 1];
    const kMin = i === 0 ? Math.ceil(a0 / 90) : Math.floor(a0 / 90) + 1;
    const kMax = Math.floor(a1 / 90);
    if (kMax < kMin) continue;
    for (let k = kMin; k <= kMax; k++) {
      crossings.push({ bracketIndex: i, quarterIndex: k });
    }
  }
  return crossings;
}

/**
 * Recherche tous les franchissements de 0°, 90°, 180° et 270° d'élongation écliptique apparente
 * géocentrique dans la fenêtre affichable d'un jeu de données (avec déroulement 360°/0° et bissection).
 */
export function findPrincipalLunarPhases(
  dataset: EphemerisDataset,
  stepSec = 6 * 3600,
): PrincipalLunarPhaseEvent[] {
  const tStart = dataset.validStartTdbSec + LIGHT_TIME_SAFETY_MARGIN_SEC;
  const tEnd = dataset.validEndTdbSec;
  if (!Number.isFinite(stepSec) || stepSec <= 0 || tStart + stepSec === tStart) {
    throw new RangeError('Le pas de recherche des phases doit être fini, positif et représentable.');
  }
  if (tEnd <= tStart) return [];
  // En une journée la Lune terrestre progresse de moins d'un quart de cycle.
  // Un pas demandé plus grand pourrait faire perdre un tour entier au déroulement.
  const scanStepSec = Math.min(stepSec, SECONDS_PER_DAY);
  const times: number[] = [];
  const rawAngles: number[] = [];

  for (let t = tStart; t <= tEnd; t += scanStepSec) {
    times.push(t);
    rawAngles.push(computeApparentGeocentricEclipticElongationDeg(dataset, t).elongationDeg);
  }
  if (times[times.length - 1] < tEnd) {
    times.push(tEnd);
    rawAngles.push(computeApparentGeocentricEclipticElongationDeg(dataset, tEnd).elongationDeg);
  }

  const unwrapped = unwrapAnglesDeg(rawAngles);
  const events: PrincipalLunarPhaseEvent[] = [];

  const PHASE_TABLE: readonly {
    phase: PrincipalLunarPhaseEvent['phase'];
    phaseKey: PrincipalLunarPhaseEvent['phaseKey'];
    labelFr: string;
    target: 0 | 90 | 180 | 270;
  }[] = [
    { phase: 'New Moon', phaseKey: 'new-moon', labelFr: 'Nouvelle lune', target: 0 },
    { phase: 'First Quarter', phaseKey: 'first-quarter', labelFr: 'Premier quartier', target: 90 },
    { phase: 'Full Moon', phaseKey: 'full-moon', labelFr: 'Pleine lune', target: 180 },
    { phase: 'Last Quarter', phaseKey: 'last-quarter', labelFr: 'Dernier quartier', target: 270 },
  ];

  const crossings = findBracketedQuarterCrossings(unwrapped);
  for (const { bracketIndex: i, quarterIndex: k } of crossings) {
    const a0 = unwrapped[i];
    const targetUnwrapped = k * 90;
    const modIdx = ((k % 4) + 4) % 4;
    const info = PHASE_TABLE[modIdx];

    // Bissection sur [times[i], times[i+1]] en gardant le décalage déroulé
    let lo = times[i];
    let hi = times[i + 1];
    if (a0 === targetUnwrapped) {
      hi = lo;
    } else if (unwrapped[i + 1] === targetUnwrapped) {
      lo = hi;
    } else {
      while (hi - lo > 0.05) {
        const mid = (lo + hi) / 2;
        if (mid === lo || mid === hi) break;
        const rawMid = computeApparentGeocentricEclipticElongationDeg(dataset, mid).elongationDeg;
        const diff = ((((rawMid - targetUnwrapped) % 360) + 540) % 360) - 180;
        if (diff < 0) lo = mid;
        else hi = mid;
      }
    }
    const tCross = 0.5 * (lo + hi);
    events.push({
      phase: info.phase,
      phaseKey: info.phaseKey,
      labelFr: info.labelFr,
      targetElongationDeg: info.target,
      tdbSec: tCross,
      utcIso: tdbSecToUtcIso(tCross, dataset.taiMinusUtcSec),
    });
  }

  return events;
}

/**
 * Calcule les quatre phases principales exactes de la lunaison à partir des éphémérides DE441
 * (`Nouvelle lune`, `Premier quartier`, `Pleine lune`, `Dernier quartier`), pour brancher
 * les raccourcis d'interface sur les vrais instants astronomiques (ex. Premier quartier 23 mai 11 h 11 TU).
 */
export function getLunationPrincipalPhases(dataset: EphemerisDataset): LunationPrincipalPhases {
  const events = findPrincipalLunarPhases(dataset);
  const first = events.findIndex((event) => event.phaseKey === 'new-moon');
  const [newMoon, firstQuarter, fullMoon, lastQuarter] = events.slice(first, first + 4);
  if (
    newMoon?.phaseKey !== 'new-moon' || firstQuarter?.phaseKey !== 'first-quarter' ||
    fullMoon?.phaseKey !== 'full-moon' || lastQuarter?.phaseKey !== 'last-quarter'
  ) {
    throw new Error(
      `La fenêtre d'éphémérides "${dataset.datasetId}" ne contient pas les 4 phases principales d’une même lunaison.`,
    );
  }

  return Object.freeze({
    newMoon,
    firstQuarter,
    fullMoon,
    lastQuarter,
    nextNewMoon: events.slice(first + 4).find(ev => ev.phaseKey === 'new-moon'),
    list: Object.freeze([newMoon, firstQuarter, fullMoon, lastQuarter]),
  });
}

/**
 * Calcule l'ensemble complet des observables lunaires en mode Observer pour un instant TDB
 * et un site WGS84 donné (retards de lumière & aberration appliqués une seule fois).
 */
export function computeObserverLunarObservables(
  dataset: EphemerisDataset,
  tdbSec: number,
  site: ObserverSite,
): LunarPhaseObservables {
  const earth = interpolateBodyState(dataset, 'earth', tdbSec);
  const qItrsToGcrs = interpolateEarthOrientation(dataset, tdbSec);

  // Position & vitesse barycentriques du site WGS84 à l'instant de réception
  const siteItrsM = geodeticToItrsM(site);
  const siteGcrsM = rotateVecByQuat(qItrsToGcrs, siteItrsM);
  const obsPosSsbM = add3(earth.posM, siteGcrsM);

  const siteVelItrs = cross3([0, 0, EARTH_ROTATION_RATE_RAD_PER_S], siteItrsM);
  const siteVelGcrs = rotateVecByQuat(qItrsToGcrs, siteVelItrs);
  const obsVelSsb = add3(earth.velMPerS, siteVelGcrs);

  // Retard de lumière observateur -> Lune (émission lunaire) et Lune -> Soleil
  const moonLt = solveLightTimeEmission(dataset, 'moon', obsPosSsbM, tdbSec);
  const geoMoonLt = solveLightTimeEmission(dataset, 'moon', earth.posM, tdbSec);
  // Convention Horizons (quantités 10/43) : Soleil apparent depuis la Lune à la réflexion,
  // direction astrométrique de retour vers le récepteur à la réception.
  const solarDirectionAtReflection = (reflection: typeof moonLt) => {
    const sun = solveLightTimeEmission(dataset, 'sun', reflection.targetPosM, reflection.emissionTdbSec);
    return {dir: applyStellarAberration(normalize3(sun.vectorToTargetM), reflection.targetVelMPerS), distance: sun.distanceM};
  };

  // Direction apparente topocentrique (airless : lumière + aberration appliquées une seule fois)
  const astroToMoonUnit = normalize3(moonLt.vectorToTargetM);
  const appToMoonGcrs = applyStellarAberration(astroToMoonUnit, obsVelSsb);

  // Conversion vers le repère topocentrique local ENU
  const appToMoonItrs = rotateVecByQuatConj(qItrsToGcrs, appToMoonGcrs);
  const enu = computeEnuBasisItrs(site);
  const east = dot3(appToMoonItrs, enu.east);
  const north = dot3(appToMoonItrs, enu.north);
  const up = dot3(appToMoonItrs, enu.up);

  const altitudeDeg = Math.asin(Math.max(-1, Math.min(1, up))) * RAD_TO_DEG;
  const azimuthDeg = ((Math.atan2(east, north) * RAD_TO_DEG) % 360 + 360) % 360;
  const angularRadiusDeg =
    Math.asin(Math.min(1, MOON_MEAN_RADIUS_M / moonLt.distanceM)) * RAD_TO_DEG;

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
    distanceM: moonLt.distanceM,
    enuUnit: [east, north, up],
    angularRadiusDeg,
    isAboveHorizon,
    discHorizonStatus,
  };

  // Directions unitaires à la Lune : ŝ vers le Soleil, ô vers l'observateur (et géocentrique)
  const {dir: sunDirFromMoon, distance: sunDistanceFromMoonM} = solarDirectionAtReflection(moonLt);
  const observerDirFromMoon = normalize3(sub3(obsPosSsbM, moonLt.targetPosM));
  const geocentricDirFromMoon = scale3(normalize3(geoMoonLt.vectorToTargetM), -1);

  const illuminatedFraction = computeOrthographicIlluminatedFraction(
    sunDirFromMoon,
    observerDirFromMoon,
  );
  const geocentricIlluminatedFraction = computeOrthographicIlluminatedFraction(
    solarDirectionAtReflection(geoMoonLt).dir,
    geocentricDirFromMoon,
  );
  const phaseAngleDeg =
    Math.acos(Math.max(-1, Math.min(1, dot3(sunDirFromMoon, observerDirFromMoon)))) * RAD_TO_DEG;

  // Phase calendaire géocentrique (identique à Paris et León au même instant)
  const equator = equatorOfDate(tdbSec, dataset);
  const { elongationDeg, moonEclipticUnit, sunEclipticUnit } =
    geocentricEclipticDirections(dataset, tdbSec, earth, geoMoonLt, equator);
  const cal = classifyCalendarLunarPhase(elongationDeg);

  // Base caméra céleste : forward = appToMoonGcrs, up = pôle Nord céleste vrai de date projeté
  const northPoleTrueGcrs = rotateVecByQuatConj(equator.rotation, [0, 0, 1]);
  const upCelestial = normalize3(
    sub3(northPoleTrueGcrs, scale3(appToMoonGcrs, dot3(northPoleTrueGcrs, appToMoonGcrs))),
  );
  const rightCelestial = normalize3(cross3(appToMoonGcrs, upCelestial));
  const celestialBasis: CameraBasis = {
    right: rightCelestial,
    up: upCelestial,
    forward: appToMoonGcrs,
  };

  // Base caméra horizon local : forward = appToMoonGcrs, up = Zénith local projeté
  const zenithGcrs = normalize3(rotateVecByQuat(qItrsToGcrs, enu.up));
  const zenithPerp = sub3(zenithGcrs, scale3(appToMoonGcrs, dot3(zenithGcrs, appToMoonGcrs)));
  const upLocal = norm3(zenithPerp) > 1e-6 ? normalize3(zenithPerp) : upCelestial;
  const rightLocal = normalize3(cross3(appToMoonGcrs, upLocal));
  const localBasis: CameraBasis = {
    right: rightLocal,
    up: upLocal,
    forward: appToMoonGcrs,
  };

  // Utilise -appToMoonGcrs comme direction apparente de l'observateur pour cohérence totale avec forward
  const apparentObsDirFromMoon: Vec3 = [-appToMoonGcrs[0], -appToMoonGcrs[1], -appToMoonGcrs[2]];
  const litDirectionCelestial = projectLitDirectionOnCamera(
    sunDirFromMoon,
    apparentObsDirFromMoon,
    celestialBasis,
    'celestial-north-to-east',
  );
  const litDirectionLocal = projectLitDirectionOnCamera(
    sunDirFromMoon,
    apparentObsDirFromMoon,
    localBasis,
    'local-vertical',
  );

  // Géométrie 2D dans le plan écliptique (pour le schéma orbital 2D)
  const sun2dNorm = Math.hypot(sunEclipticUnit[0], sunEclipticUnit[1]) || 1;
  const moon2dNorm = Math.hypot(moonEclipticUnit[0], moonEclipticUnit[1]) || 1;
  const sunDirectionEcliptic2D: readonly [number, number] = [
    sunEclipticUnit[0] / sun2dNorm,
    sunEclipticUnit[1] / sun2dNorm,
  ];
  const moonDirectionEcliptic2D: readonly [number, number] = [
    moonEclipticUnit[0] / moon2dNorm,
    moonEclipticUnit[1] / moon2dNorm,
  ];
  const moonOrbitalAngleRad = elongationDeg * DEG_TO_RAD;

  return {
    illuminatedFraction,
    geocentricIlluminatedFraction,
    phaseAngleDeg,
    apparentEclipticElongationDeg: elongationDeg,
    lunarEclipticLatitudeDeg: Math.atan2(moonEclipticUnit[2], Math.hypot(moonEclipticUnit[0], moonEclipticUnit[1])) * RAD_TO_DEG,
    isWaxing: cal.isWaxing,
    calendarPhaseKey: cal.key,
    calendarPhaseNameFr: cal.nameFr,
    isExactPrincipalPhaseEvent: cal.isExactPrincipalEvent,
    sunDirFromMoon,
    observerDirFromMoon,
    sunDistanceFromMoonM,
    earthOffsetFromMoonM: sub3(interpolateBodyState(dataset, 'earth', moonLt.emissionTdbSec).posM, moonLt.targetPosM),
    orientationBodyToIcrfAtEmission: computeLunarOrientationBodyToIcrf(moonLt.emissionTdbSec),
    topocentric,
    litDirectionCelestial,
    celestialNorthPoleGcrs: northPoleTrueGcrs,
    litDirectionLocal,
    moonOrbitalAngleRad,
    sunDirectionEcliptic2D,
    moonDirectionEcliptic2D,
    horizonLabelFr: isAboveHorizon ? null : 'Lune sous l’horizon',
  };
}

// ---------------------------------------------------------------------------
// 7. Contrôle d'éclairage en vol rapproché en perspective (10 km d'altitude)
// ---------------------------------------------------------------------------

/**
 * Évalue l'incidence solaire sur les points visibles de la calotte sphérique vue en perspective
 * à `altitudeM` au-dessus d'une Lune sphérique de rayon `moonRadiusM` (1 737,4 km par défaut).
 *
 * Plan d'architecture § Contrôle en vol rapproché :
 * À 10 km d'altitude, les normales visibles s'écartent d'au plus ~6,14° de la verticale sous caméra.
 * - Soleil ponctuel à +10° au-dessus de l'horizon tangent => tous les points visibles éclairés (`minDot > 0`).
 * - Soleil ponctuel à -10° en dessous => tous les points visibles dans la nuit (`maxDot < 0`).
 */
export function evaluateCloseFlybyLighting(
  sunElevationAboveSubCameraHorizonDeg: number,
  altitudeM = 10_000,
  moonRadiusM = MOON_MEAN_RADIUS_M,
  radialSteps = 16,
  azimuthSteps = 72,
): CloseFlybyLightingCheck {
  if (altitudeM <= 0 || moonRadiusM <= 0) {
    throw new Error('altitudeM et moonRadiusM doivent être strictement positifs');
  }
  const cosThetaMax = moonRadiusM / (moonRadiusM + altitudeM);
  const thetaMaxRad = Math.acos(Math.max(-1, Math.min(1, cosThetaMax)));
  const maxVisibleNormalAngleDeg = thetaMaxRad * RAD_TO_DEG;

  const elRad = sunElevationAboveSubCameraHorizonDeg * DEG_TO_RAD;
  const sunDir: Vec3 = [Math.cos(elRad), 0, Math.sin(elRad)];

  let minDot = Number.POSITIVE_INFINITY;
  let maxDot = Number.NEGATIVE_INFINITY;
  let sampleCount = 0;

  // Point sub-caméra (theta = 0)
  const subCamDot = sunDir[2];
  minDot = Math.min(minDot, subCamDot);
  maxDot = Math.max(maxDot, subCamDot);
  sampleCount++;

  // Calotte visible jusqu'au limbe exact (theta = thetaMaxRad inclus)
  for (let i = 1; i <= radialSteps; i++) {
    const theta = (thetaMaxRad * i) / radialSteps;
    const sinT = Math.sin(theta);
    const cosT = Math.cos(theta);
    for (let j = 0; j < azimuthSteps; j++) {
      const phi = (2 * Math.PI * j) / azimuthSteps;
      const normal: Vec3 = [sinT * Math.cos(phi), sinT * Math.sin(phi), cosT];
      const d = dot3(normal, sunDir);
      if (d < minDot) minDot = d;
      if (d > maxDot) maxDot = d;
      sampleCount++;
    }
  }

  return {
    altitudeM,
    moonRadiusM,
    maxVisibleNormalAngleDeg,
    sunElevationAboveSubCameraHorizonDeg,
    sampleCount,
    allVisiblePointsLit: minDot > 0,
    allVisiblePointsDark: maxDot < 0,
    minDotNormalSun: minDot,
    maxDotNormalSun: maxDot,
  };
}

// ---------------------------------------------------------------------------
// 8. Rotation synchrone lunaire (IAU 2015) & trajectoire orbitale géocentrique
// ---------------------------------------------------------------------------

/**
 * Convertit une base orthonormée directe `(xAxis, yAxis, zAxis)` (colonnes de la matrice
 * `M_bodyToIcrf`) en quaternion unitaire Hamilton `[x, y, z, w]` tel que
 * `rotateVecByQuat(q, [1,0,0]) === xAxis`, `[0,1,0] -> yAxis`, `[0,0,1] -> zAxis`.
 */
export function mat3ColumnsToUnitQuat(xAxis: Vec3, yAxis: Vec3, zAxis: Vec3): Quat {
  const m00 = xAxis[0],
    m01 = yAxis[0],
    m02 = zAxis[0];
  const m10 = xAxis[1],
    m11 = yAxis[1],
    m12 = zAxis[1];
  const m20 = xAxis[2],
    m21 = yAxis[2],
    m22 = zAxis[2];
  const trace = m00 + m11 + m22;
  let x: number;
  let y: number;
  let z: number;
  let w: number;
  if (trace > 0) {
    const s = 0.5 / Math.sqrt(trace + 1);
    w = 0.25 / s;
    x = (m21 - m12) * s;
    y = (m02 - m20) * s;
    z = (m10 - m01) * s;
  } else if (m00 > m11 && m00 > m22) {
    const s = 2 * Math.sqrt(1 + m00 - m11 - m22);
    w = (m21 - m12) / s;
    x = 0.25 * s;
    y = (m01 + m10) / s;
    z = (m02 + m20) / s;
  } else if (m11 > m22) {
    const s = 2 * Math.sqrt(1 + m11 - m00 - m22);
    w = (m02 - m20) / s;
    x = (m01 + m10) / s;
    y = 0.25 * s;
    z = (m12 + m21) / s;
  } else {
    const s = 2 * Math.sqrt(1 + m22 - m00 - m11);
    w = (m10 - m01) / s;
    x = (m02 + m20) / s;
    y = (m12 + m21) / s;
    z = 0.25 * s;
  }
  const n = Math.hypot(x, y, z, w);
  return [x / n, y / n, z / n, w / n];
}

/**
 * Calcule les axes du repère corps-fixe lunaire dans ICRF selon les éléments rotationnels
 * IAU 2015 (Archinal et al. 2018, *Celestial Mechanics and Dynamical Astronomy* 130:22).
 *
 * Convention directe :
 * - `+X` = méridien origine (0° N, 0° E, face moyenne tournée vers la Terre),
 * - `+Z` = pôle Nord de rotation lunaire,
 * - `+Y` = `+Z × +X` (90° E sélénographique).
 */
export function computeLunarBodyAxesIcrf(tdbSec: number): {
  readonly xAxis: Vec3;
  readonly yAxis: Vec3;
  readonly zAxis: Vec3;
} {
  const d = tdbSec / SECONDS_PER_DAY;
  const T = d / 36525;

  const E1 = (125.045 - 0.0529921 * d) * DEG_TO_RAD;
  const E2 = (250.089 - 0.1059842 * d) * DEG_TO_RAD;
  const E3 = (260.008 + 13.0120009 * d) * DEG_TO_RAD;
  const E4 = (176.625 + 13.3407154 * d) * DEG_TO_RAD;
  const E5 = (357.529 + 0.9856003 * d) * DEG_TO_RAD;
  const E6 = (311.589 + 26.4057084 * d) * DEG_TO_RAD;
  const E7 = (134.963 + 13.064993 * d) * DEG_TO_RAD;
  const E8 = (276.617 + 0.3287146 * d) * DEG_TO_RAD;
  const E9 = (34.226 + 1.7484877 * d) * DEG_TO_RAD;
  const E10 = (15.134 - 0.1589763 * d) * DEG_TO_RAD;
  const E11 = (119.743 + 0.0036096 * d) * DEG_TO_RAD;
  const E12 = (239.961 + 0.1643573 * d) * DEG_TO_RAD;
  const E13 = (25.053 + 12.9590088 * d) * DEG_TO_RAD;

  const alpha0 =
    (269.9949 +
      0.0031 * T -
      3.8787 * Math.sin(E1) -
      0.1204 * Math.sin(E2) +
      0.07 * Math.sin(E3) -
      0.0172 * Math.sin(E4) +
      0.0072 * Math.sin(E6) -
      0.0052 * Math.sin(E10) +
      0.0043 * Math.sin(E13)) *
    DEG_TO_RAD;

  const delta0 =
    (66.5392 +
      0.013 * T +
      1.5419 * Math.cos(E1) +
      0.0239 * Math.cos(E2) -
      0.0278 * Math.cos(E3) +
      0.0068 * Math.cos(E4) -
      0.0029 * Math.cos(E6) +
      0.0009 * Math.cos(E7) +
      0.0008 * Math.cos(E10) -
      0.0009 * Math.cos(E13)) *
    DEG_TO_RAD;

  const W =
    (38.3213 +
      13.17635815 * d -
      1.4e-12 * d * d +
      3.561 * Math.sin(E1) +
      0.1208 * Math.sin(E2) -
      0.0642 * Math.sin(E3) +
      0.0158 * Math.sin(E4) +
      0.0252 * Math.sin(E5) -
      0.0066 * Math.sin(E6) -
      0.0047 * Math.sin(E7) -
      0.0046 * Math.sin(E8) +
      0.0028 * Math.sin(E9) +
      0.0052 * Math.sin(E10) +
      0.004 * Math.sin(E11) +
      0.0019 * Math.sin(E12) -
      0.0044 * Math.sin(E13)) *
    DEG_TO_RAD;

  return bodyAxesFromIauPole(alpha0, delta0, W);
}

/** Body-fixed axes in ICRF from the IAU pole angles and prime meridian (radians). */
function bodyAxesFromIauPole(alpha0: number, delta0: number, W: number) {
  const zAxis = normalize3([Math.cos(delta0)*Math.cos(alpha0), Math.cos(delta0)*Math.sin(alpha0), Math.sin(delta0)]);
  const node: Vec3 = [-Math.sin(alpha0), Math.cos(alpha0), 0];
  const xAxis = normalize3(add3(scale3(node, Math.cos(W)), scale3(cross3(zAxis, node), Math.sin(W))));
  return { xAxis, yAxis: normalize3(cross3(zAxis,xAxis)), zAxis };
}

/** IAU Sun, NAIF pck00011.tpc BODY10, TDB seconds since J2000. */
export function solarBodyAxes(tdbSec: number) {
  const meridian = (84.176 + 14.1844 * tdbSec / SECONDS_PER_DAY) % 360;
  return bodyAxesFromIauPole(286.13*DEG_TO_RAD, 63.87*DEG_TO_RAD, meridian*DEG_TO_RAD);
}

/**
 * Calcule le quaternion unitaire Hamilton `orientationBodyToIcrf` (`[x, y, z, w]`)
 * transformant un vecteur du repère corps-fixe lunaire IAU 2015 vers ICRF.
 */
export function computeLunarOrientationBodyToIcrf(tdbSec: number): Quat {
  const { xAxis, yAxis, zAxis } = computeLunarBodyAxesIcrf(tdbSec);
  return mat3ColumnsToUnitQuat(xAxis, yAxis, zAxis);
}

/** Plafond de la polyligne interactive, y compris sur les appareils mobiles. */
const MAX_ORBIT_SAMPLES = 65_536;

export function normalizeOrbitSampleCount(sampleCount: number): number {
  const count = Math.max(16, Math.floor(sampleCount));
  if (!Number.isFinite(sampleCount) || count > MAX_ORBIT_SAMPLES) {
    throw new RangeError(`Nombre de points de la trajectoire lunaire invalide (maximum ${MAX_ORBIT_SAMPLES}).`);
  }
  return count;
}

/**
 * Échantillonne la trajectoire réelle de la Lune relative à la Terre (`moon.posM - earth.posM`)
 * en ICRF sur toute la fenêtre couverte par les éphémérides embarquées, afin de tracer
 * la véritable orbite lunaire inclinée en 3D (et non un cercle XZ arbitraire).
 */
export function sampleLunarOrbitGeocentric(
  dataset: EphemerisDataset,
  sampleCount = 192,
): LunarOrbitTrajectory {
  const count = normalizeOrbitSampleCount(sampleCount);
  const startTdbSec = dataset.validStartTdbSec;
  const endTdbSec = dataset.validEndTdbSec;
  const span = endTdbSec - startTdbSec;
  const timestampsTdbSec: number[] = [];
  const pointsM: Vec3[] = [];

  for (let i = 0; i < count; i++) {
    const t = i === count - 1 ? endTdbSec : startTdbSec + (span * i) / (count - 1);
    const earth = interpolateBodyState(dataset, 'earth', t);
    const moon = interpolateBodyState(dataset, 'moon', t);
    timestampsTdbSec.push(t);
    pointsM.push(sub3(moon.posM, earth.posM));
  }

  return Object.freeze({
    frame: 'geocentric-icrf' as const,
    startTdbSec,
    endTdbSec,
    sampleCount: count,
    timestampsTdbSec: Object.freeze(timestampsTdbSec),
    pointsM: Object.freeze(pointsM),
  });
}

/**
 * Calcule la distance minimale en mètres entre un point 3D et une polyligne 3D (segments consécutifs).
 * Utile pour contrôler que le marqueur lunaire 3D reste sur la courbe orbitale tracée.
 */
export function computeDistanceToPolylineM(point: Vec3, polyline: readonly Vec3[]): number {
  if (polyline.length === 0) return Number.POSITIVE_INFINITY;
  if (polyline.length === 1) return norm3(sub3(point, polyline[0]));

  let bestSq = Number.POSITIVE_INFINITY;
  for (let i = 0; i < polyline.length - 1; i++) {
    const a = polyline[i];
    const b = polyline[i + 1];
    const ab = sub3(b, a);
    const ap = sub3(point, a);
    const abLenSq = dot3(ab, ab);
    const t = abLenSq > 0 ? Math.max(0, Math.min(1, dot3(ap, ab) / abLenSq)) : 0;
    const closest = add3(a, scale3(ab, t));
    const diff = sub3(point, closest);
    const dSq = dot3(diff, diff);
    if (dSq < bestSq) bestSq = dSq;
  }
  return Math.sqrt(bestSq);
}
