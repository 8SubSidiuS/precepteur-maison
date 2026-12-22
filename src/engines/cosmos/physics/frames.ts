/**
 * Référentiels hiérarchiques et calcul Relative-To-Eye (RTE) en Float64.
 *
 * Hiérarchie : `local-group -> galaxy -> solar-system -> body`.
 *
 * Règle d'architecture (Plan d'architecture § Précision des coordonnées) :
 * À la distance d'Andromède (M31, 2,54 millions d'al ≈ 2,40 × 10^22 m),
 * l'espacement entre deux flottants Float64 consécutifs atteint ~4 194 km.
 * Toute addition globale effacerait une altitude de 10 km au-dessus de la Lune.
 * Par conséquent :
 * 1. Chaque position est conservée dans son repère local naturel (`HierarchicalPosition`).
 * 2. Toute différence `target - eye` (RTE) est calculée dans le **plus proche ancêtre commun**
 *    (LCA) en Float64 avant conversion finale en Float32 pour le GPU.
 * 3. Les voyages multi-échelles (`Lune 10 km -> M31 -> Lune 10 km`) changent d'ancre
 *    à chaque frontière de strate sans jamais additionner 10^22 m à 10^4 m.
 */

import type {
  BodyId,
  CosmosFrameId,
  FrameHierarchyState,
  HierarchicalPosition,
  RteOffset,
  ScaleStratum,
  Vec3,
} from '../types';
import {
  DEG_TO_RAD,
  M31_DISTANCE_METERS,
  MOON_MEAN_RADIUS_M,
  SUN_GALACTOCENTRIC_DISTANCE_M,
} from './constants';

/** Rotate ICRS equatorial axes to the mean J2000 ecliptic used by the flight engine. */
export function equatorialToEcliptic([x,y,z]: Vec3): Vec3 {
  const tilt = 23.4392911 * DEG_TO_RAD;
  return [x,y*Math.cos(tilt)+z*Math.sin(tilt),z*Math.cos(tilt)-y*Math.sin(tilt)];
}

const FRAME_DEPTH: Readonly<Record<CosmosFrameId, number>> = {
  'local-group': 0,
  galaxy: 1,
  'solar-system': 2,
  body: 3,
};

function equatorialOffset(distanceM: number, raDeg: number, decDeg: number): Vec3 {
  const ra = raDeg * DEG_TO_RAD;
  const dec = decDeg * DEG_TO_RAD;
  return [
    distanceM * Math.cos(dec) * Math.cos(ra),
    distanceM * Math.cos(dec) * Math.sin(ra),
    distanceM * Math.sin(dec),
  ];
}

/** Construit un état hiérarchique par défaut combinant les positions barycentriques solaires et le Groupe local. */
export function createDefaultFrameHierarchy(
  bodiesInSolarSystemM: Readonly<Record<string, Vec3>>,
): FrameHierarchyState {
  // ICRF3, Sgr A* vu du système solaire (Gordon et al. 2022, https://arxiv.org/abs/2212.00632).
  // Inverser le rayon observé place le système solaire dans le repère centré sur Sgr A*.
  const solarSystemInGalaxyM = equatorialOffset(-SUN_GALACTOCENTRIC_DISTANCE_M, 266.41681, -29.00784);
  // M31 est cataloguée depuis le système solaire (https://science.nasa.gov/asset/hubble/center-of-m31/).
  const m31PosM = add3(solarSystemInGalaxyM, equatorialOffset(M31_DISTANCE_METERS, 10.6847, 41.2687));
  return {
    galaxyInLocalGroupM: [0, 0, 0],
    solarSystemInGalaxyM,
    bodiesInSolarSystemM,
    galaxiesInLocalGroupM: {
      'milky-way': [0, 0, 0],
      m31: m31PosM,
    },
  };
}

function add3(a: Vec3, b: Vec3): Vec3 {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

function sub3(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function norm3(v: Vec3): number {
  return Math.hypot(v[0], v[1], v[2]);
}

function getBodyInSolarSystem(
  bodyId: BodyId | undefined,
  hierarchy: FrameHierarchyState,
): Vec3 {
  if (!bodyId) {
    throw new Error('anchorId requis pour un repère de niveau "body"');
  }
  const pos = hierarchy.bodiesInSolarSystemM[bodyId];
  if (!pos) {
    throw new Error(`Corps inconnu dans la hiérarchie du Système solaire : "${bodyId}"`);
  }
  return pos;
}

function getGalaxyInLocalGroup(
  galaxyId: BodyId | undefined,
  hierarchy: FrameHierarchyState,
): Vec3 {
  if (!galaxyId || galaxyId === 'milky-way') {
    return hierarchy.galaxyInLocalGroupM;
  }
  const custom = hierarchy.galaxiesInLocalGroupM?.[galaxyId];
  if (!custom) {
    throw new Error(`Galaxie inconnue dans la hiérarchie du Groupe local : "${galaxyId}"`);
  }
  return custom;
}

/**
 * Remonte une position d'un niveau vers son parent immédiat dans la hiérarchie.
 * Utilisé uniquement jusqu'au plus proche ancêtre commun (jamais plus haut que nécessaire).
 */
export function liftOneFrame(
  pos: HierarchicalPosition,
  hierarchy: FrameHierarchyState,
): HierarchicalPosition {
  switch (pos.frame) {
    case 'body': {
      const bodyOrigin = getBodyInSolarSystem(pos.anchorId, hierarchy);
      return {
        frame: 'solar-system',
        localPosM: add3(bodyOrigin, pos.localPosM),
      };
    }
    case 'solar-system':
      return {
        frame: 'galaxy',
        anchorId: 'milky-way',
        localPosM: add3(hierarchy.solarSystemInGalaxyM, pos.localPosM),
      };
    case 'galaxy': {
      const galOrigin = getGalaxyInLocalGroup(pos.anchorId, hierarchy);
      return {
        frame: 'local-group',
        localPosM: add3(galOrigin, pos.localPosM),
      };
    }
    case 'local-group':
      return pos;
  }
}

/**
 * Descend une position d'un niveau dans la hiérarchie (ex. `solar-system -> body`).
 */
export function descendOneFrame(
  pos: HierarchicalPosition,
  targetAnchorId: BodyId | undefined,
  hierarchy: FrameHierarchyState,
): HierarchicalPosition {
  switch (pos.frame) {
    case 'local-group': {
      const galId = targetAnchorId ?? 'milky-way';
      const galOrigin = getGalaxyInLocalGroup(galId, hierarchy);
      return {
        frame: 'galaxy',
        anchorId: galId,
        localPosM: sub3(pos.localPosM, galOrigin),
      };
    }
    case 'galaxy': {
      if (pos.anchorId && pos.anchorId !== 'milky-way') {
        throw new Error(
          `Impossible de descendre vers le Système solaire depuis la galaxie "${pos.anchorId}"`,
        );
      }
      return {
        frame: 'solar-system',
        localPosM: sub3(pos.localPosM, hierarchy.solarSystemInGalaxyM),
      };
    }
    case 'solar-system': {
      const bodyOrigin = getBodyInSolarSystem(targetAnchorId, hierarchy);
      return {
        frame: 'body',
        anchorId: targetAnchorId,
        localPosM: sub3(pos.localPosM, bodyOrigin),
      };
    }
    case 'body':
      return pos;
  }
}

function sameFrameAnchor(a: HierarchicalPosition, b: HierarchicalPosition): boolean {
  if (a.frame !== b.frame) return false;
  if (a.frame === 'local-group' || a.frame === 'solar-system') return true;
  if (a.frame === 'galaxy') {
    return (a.anchorId ?? 'milky-way') === (b.anchorId ?? 'milky-way');
  }
  return a.anchorId === b.anchorId;
}

/**
 * Calcule le déplacement Relative-To-Eye `target - eye` dans le plus proche repère commun (LCA)
 * en double précision Float64, puis produit le vecteur Float32 prêt pour les shaders WGSL.
 */
export function computeRteOffset(
  eye: HierarchicalPosition,
  target: HierarchicalPosition,
  hierarchy: FrameHierarchyState,
): RteOffset {
  let e = eye;
  let t = target;

  // Amener les deux positions à la même profondeur
  while (FRAME_DEPTH[e.frame] > FRAME_DEPTH[t.frame]) {
    e = liftOneFrame(e, hierarchy);
  }
  while (FRAME_DEPTH[t.frame] > FRAME_DEPTH[e.frame]) {
    t = liftOneFrame(t, hierarchy);
  }

  // Remonter ensemble tant que les ancres diffèrent (ex. body:earth vs body:moon -> solar-system,
  // ou galaxy:milky-way vs galaxy:m31 -> local-group)
  while (!sameFrameAnchor(e, t)) {
    e = liftOneFrame(e, hierarchy);
    t = liftOneFrame(t, hierarchy);
  }

  const deltaM = sub3(t.localPosM, e.localPosM);
  const distanceM = norm3(deltaM);
  const deltaF32: readonly [number, number, number] = [
    Math.fround(deltaM[0]),
    Math.fround(deltaM[1]),
    Math.fround(deltaM[2]),
  ];

  return {
    commonFrame: e.frame,
    commonAnchorId: e.anchorId,
    deltaM,
    deltaF32,
    distanceM,
  };
}

/**
 * Rebase une position vers une cible d'ancre sans jamais passer inutilement par `local-group`.
 * Utilisé lors des transitions de caméra entre corps ou strates.
 */
export function rebaseHierarchicalPosition(
  pos: HierarchicalPosition,
  targetFrame: CosmosFrameId,
  targetAnchorId: BodyId | undefined,
  hierarchy: FrameHierarchyState,
): HierarchicalPosition {
  const targetOrigin: HierarchicalPosition = {
    frame: targetFrame,
    anchorId: targetAnchorId,
    localPosM: [0, 0, 0],
  };
  const offset = computeRteOffset(targetOrigin, pos, hierarchy);
  return {
    frame: targetFrame,
    anchorId: targetAnchorId,
    localPosM: offset.deltaM,
  };
}

/**
 * État de navigation multi-échelles préservant le point d'attache local (ex. 10 km au-dessus de la Lune)
 * lors d'un aller-retour vers des échelles extragalactiques (M31 à 2,54 millions d'al).
 */
export interface MultiScaleAnchor {
  readonly stratum: ScaleStratum;
  readonly position: HierarchicalPosition;
  /** Repère local d'origine conservé lors d'une sortie d'échelle pour retour sans perte Float64. */
  readonly savedLocalBookmarks: Readonly<Record<string, HierarchicalPosition>>;
}

export function createMoonFlybyAnchor(altitudeMeters = 10_000, directionUnit: Vec3 = [1, 0, 0]): MultiScaleAnchor {
  const n = norm3(directionUnit);
  const r = MOON_MEAN_RADIUS_M + altitudeMeters;
  const pos: HierarchicalPosition = {
    frame: 'body',
    anchorId: 'moon',
    localPosM: [(directionUnit[0] / n) * r, (directionUnit[1] / n) * r, (directionUnit[2] / n) * r],
  };
  return {
    stratum: 'body',
    position: pos,
    savedLocalBookmarks: { 'body:moon': pos },
  };
}

/**
 * Effectue une transition vers une strate cible (ex. `local-group` / M31) puis retour vers `body:moon`,
 * en restaurant l'ancre locale exacte lorsqu'on revient à un corps déjà visité.
 */
export function transitionMultiScaleAnchor(
  current: MultiScaleAnchor,
  targetStratum: ScaleStratum,
  targetPosition: HierarchicalPosition,
): MultiScaleAnchor {
  const key = `${current.position.frame}:${current.position.anchorId ?? ''}`;
  const updatedBookmarks: Record<string, HierarchicalPosition> = {
    ...current.savedLocalBookmarks,
    [key]: current.position,
  };
  return {
    stratum: targetStratum,
    position: targetPosition,
    savedLocalBookmarks: updatedBookmarks,
  };
}

/** Calcule l'altitude au-dessus de la surface d'un corps sphérique pour une position locale `body`. */
export function computeLocalAltitudeMeters(
  pos: HierarchicalPosition,
  bodyRadiusMeters: number,
): number {
  if (pos.frame !== 'body') {
    throw new Error(`computeLocalAltitudeMeters exige frame='body', reçu '${pos.frame}'`);
  }
  return norm3(pos.localPosM) - bodyRadiusMeters;
}

/**
 * Composition de vitesse en repère tournant :
 * `v_inertial = v_translation + v_local + omega × r_local`.
 */
export function composeRotatingFrameVelocity(
  frameTranslationVelMPerS: Vec3,
  angularVelRadPerS: Vec3,
  localPosM: Vec3,
  localVelMPerS: Vec3 = [0, 0, 0],
): Vec3 {
  const wx = angularVelRadPerS[1] * localPosM[2] - angularVelRadPerS[2] * localPosM[1];
  const wy = angularVelRadPerS[2] * localPosM[0] - angularVelRadPerS[0] * localPosM[2];
  const wz = angularVelRadPerS[0] * localPosM[1] - angularVelRadPerS[1] * localPosM[0];
  return [
    frameTranslationVelMPerS[0] + localVelMPerS[0] + wx,
    frameTranslationVelMPerS[1] + localVelMPerS[1] + wy,
    frameTranslationVelMPerS[2] + localVelMPerS[2] + wz,
  ];
}
