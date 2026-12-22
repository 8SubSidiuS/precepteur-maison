/**
 * Règles de réussite des mini-jeux du Permis PC, pures (sans React) et testables.
 *
 * Règle du produit : aucune pression de temps et aucune perte de progression. Une compétence se
 * valide donc à la PRÉCISION du geste (un clic franc, sur la cible) et jamais à la vitesse :
 * le temps est seulement mesuré, rendu à l'appelant pour information (`GameResult`), et ne
 * remet jamais un compteur à zéro.
 */

/** Un appui qui bouge de plus que ça avant le relâchement n'est plus un « clic franc ». */
export const DRAG_TOLERANCE_PX = 12;
/** Après autant de clics à côté d'affilée, le jeu aide (halo sur la cible) au lieu de se taire. */
export const HELP_AFTER_MISSES = 2;
/** Une pause plus longue que ça entre deux gestes ne compte pas dans le temps mesuré. */
export const PAUSE_CAP_MS = 4000;

/** Ce que le jeu sait dire de la façon dont la compétence a été réussie (information seulement). */
export interface GameResult {
  /** Temps actif du geste, pauses écrêtées (ms). Ne bloque, ne valide et ne refuse jamais rien. */
  durationMs?: number;
  /** Part des clics qui ont touché la cible franchement (0 à 1). */
  precision?: number;
}

/* ------------------------------ Précision du clic ------------------------------ */

export interface Point {
  x: number;
  y: number;
}

/** Un clic franc : le pointeur n'a (presque) pas bougé entre l'appui et le relâchement. */
export function isFrankClick(down: Point | null, up: Point, tolerance = DRAG_TOLERANCE_PX): boolean {
  // Pas d'appui connu (touche Entrée ou Espace sur le bouton) : c'est un geste net par nature.
  if (!down) return true;
  return Math.hypot(up.x - down.x, up.y - down.y) <= tolerance;
}

export type BuoyClick = 'hit' | 'drag' | 'miss';

export interface BuoyTally {
  /** Bouées touchées franchement : c'est la seule chose qui fait avancer le tour. */
  hits: number;
  /** Clics glissés sur la bouée (ne comptent pas, ne retirent rien). */
  drags: number;
  /** Clics à côté, sur l'eau (ne comptent pas, ne retirent rien). */
  misses: number;
  /** Clics à côté d'affilée sur la bouée en cours. */
  missStreak: number;
}

export const EMPTY_TALLY: BuoyTally = { hits: 0, drags: 0, misses: 0, missStreak: 0 };

export type BuoyOutcome = 'next' | 'done' | 'drag' | 'miss' | 'help';

/**
 * Applique un clic au tour. Un clic franc sur la bouée fait avancer ; un clic glissé ou à côté
 * n'avance pas mais ne coûte rien ; plusieurs clics à côté d'affilée déclenchent une aide.
 */
export function applyBuoyClick(
  tally: BuoyTally,
  click: BuoyClick,
  count: number
): { tally: BuoyTally; outcome: BuoyOutcome } {
  if (click === 'hit') {
    const hits = tally.hits + 1;
    return { tally: { ...tally, hits, missStreak: 0 }, outcome: hits >= count ? 'done' : 'next' };
  }
  if (click === 'drag') {
    return { tally: { ...tally, drags: tally.drags + 1 }, outcome: 'drag' };
  }
  const missStreak = tally.missStreak + 1;
  return {
    tally: { ...tally, misses: tally.misses + 1, missStreak },
    outcome: missStreak >= HELP_AFTER_MISSES ? 'help' : 'miss',
  };
}

/** Le critère de validation du tour de bouées : toutes les bouées touchées franchement. Aucun temps. */
export function isBuoyRoundValidated(tally: BuoyTally, count: number): boolean {
  return tally.hits >= count;
}

/** Part des clics qui ont touché la cible franchement (1 quand rien n'a manqué). */
export function precisionOf(tally: BuoyTally): number {
  const attempts = tally.hits + tally.drags + tally.misses;
  return attempts === 0 ? 1 : tally.hits / attempts;
}

/* ------------------------------ Temps, pour information ------------------------------ */

/**
 * Temps actif d'une suite de gestes (horodatages en ms) : chaque écart est écrêté à `pauseCap`,
 * pour qu'une pause (l'enfant lève les yeux, boit un verre d'eau) ne gonfle pas la mesure.
 */
export function activeDurationMs(stamps: readonly number[], pauseCap = PAUSE_CAP_MS): number {
  let total = 0;
  for (let i = 1; i < stamps.length; i += 1) {
    const gap = stamps[i] - stamps[i - 1];
    if (Number.isFinite(gap) && gap > 0) total += Math.min(gap, pauseCap);
  }
  return Math.round(total);
}
