/**
 * Les valeurs animées de Cap. Chaque canal pilote un `<g>` du dessin (transform ou opacité, rien d'autre).
 * Elles sont créées une fois par mascotte (`createCapValues`) et poussées par le moteur (`useMascotMotion`).
 * En image fixe (mouvement réduit), il n'y a pas de valeurs : les `<g>` sont de simples groupes.
 */

import { motionValue, type MotionValue } from 'framer-motion';

export interface CapValues {
  /** Horloge commune au décor et au geste d’un jeu choisi par l’enfant. */
  gameProgress: MotionValue<number>;
  /** Tout le personnage : sauts, pirouette, entrée en scène. */
  rootX: MotionValue<number>;
  rootY: MotionValue<number>;
  rootRot: MotionValue<number>;
  rootSx: MotionValue<number>;
  rootSy: MotionValue<number>;
  /** Respiration (échelle, ancrée en bas du corps). */
  lean: MotionValue<number>;
  breathSx: MotionValue<number>;
  breathSy: MotionValue<number>;
  /** Tête (autour du cou). */
  headRot: MotionValue<number>;
  headX: MotionValue<number>;
  headY: MotionValue<number>;
  /** Oreilles (autour de leur base). */
  earL: MotionValue<number>;
  earR: MotionValue<number>;
  /** Queue (autour de son attache). */
  tail: MotionValue<number>;
  /** Bras (autour de l'épaule). */
  elbowL: MotionValue<number>;
  elbowR: MotionValue<number>;
  armL: MotionValue<number>;
  armR: MotionValue<number>;
  /** Yeux : clignement (échelle verticale) et regard (décalage). */
  browY: MotionValue<number>;
  blink: MotionValue<number>;
  gazeX: MotionValue<number>;
  gazeY: MotionValue<number>;
  /** Bouche ouverte pendant la lecture à voix haute (échelle verticale). */
  mouth: MotionValue<number>;
  /** Galet lancé pendant « coucou ». */
  pebbleX: MotionValue<number>;
  pebbleY: MotionValue<number>;
  pebbleRot: MotionValue<number>;
  pebbleOp: MotionValue<number>;
  /** Pouce levé de « réussite » (opacité). */
  thumbOp: MotionValue<number>;
  /** Pulsation de l'anneau du Hublot. */
  pulse: MotionValue<number>;
  /** Sortie de l'eau : opacité du personnage, ligne d'eau, voile de l'eau qui se retire. */
  enterOp: MotionValue<number>;
  clipY: MotionValue<number>;
  rippleOp: MotionValue<number>;
  rippleSx: MotionValue<number>;
}

export type CapChannel = keyof CapValues;

/** Valeur de repos de chaque canal (0 pour les décalages et rotations, 1 pour les échelles et opacités). */
export const REST: Record<CapChannel, number> = {
  gameProgress: 0,
  rootX: 0,
  rootY: 0,
  rootRot: 0,
  rootSx: 1,
  rootSy: 1,
  lean: 0,
  breathSx: 1,
  breathSy: 1,
  headRot: 0,
  headX: 0,
  headY: 0,
  earL: 0,
  earR: 0,
  tail: 0,
  elbowL: 0, elbowR: 0,
  armL: 0,
  armR: 0,
  browY: 0,
  blink: 1,
  gazeX: 0,
  gazeY: 0,
  mouth: 0.2,
  pebbleX: 0,
  pebbleY: 0,
  pebbleRot: 0,
  pebbleOp: 0,
  thumbOp: 0,
  pulse: 1,
  enterOp: 1,
  clipY: 0,
  rippleOp: 0,
  rippleSx: 1,
};

export function createCapValues(): CapValues {
  const out = {} as Record<CapChannel, MotionValue<number>>;
  for (const key of Object.keys(REST) as CapChannel[]) out[key] = motionValue(REST[key]);
  return out as unknown as CapValues;
}

/** Remet tous les canaux à leur valeur de repos (changement de réglage, démontage). */
export function resetCapValues(values: CapValues): void {
  for (const key of Object.keys(REST) as CapChannel[]) values[key].set(REST[key]);
}
