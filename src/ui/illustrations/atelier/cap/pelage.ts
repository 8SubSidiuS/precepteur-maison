/**
 * Le pelage naturel de Cap : des nuances OPAQUES (jamais d'`opacity`) tirées des rôles `--il-pelage*`, et un contour d'ombre fin (R7). La même
 * loutre pour tous les enfants, dans les trois thèmes (D3, Tome 11 § 1 révisé le 2026-10-21). Promu dans le kit depuis `mascotte/parts.tsx`
 * (rangement d'intégration, 2026-10-21).
 */

import { mix, R } from '../palette';

const base = R.pelage;
const ombre = mix(R.pelageOmbre, 88, base);

export const PELAGE = {
  base,
  /** Contour fin d'ombre (R7) : jamais noir, jamais brun épais. */
  contour: mix(R.pelageCreux, 55, base),
  /** Contour plus doux des épaules et des ombres internes. */
  contourDoux: mix(R.pelageCreux, 42, base),
  miOmbre: mix(R.pelageOmbre, 40, base),
  ombre,
  lumiere: mix(R.pelageClair, 50, base),
  ventre: mix(R.pelageVisage, 92, base),
  tracePoil: mix(R.pelageCreux, 34, ombre),
  traceClair: mix(R.pelageClair, 60, base),
  visage: R.pelageVisage,
  museau: R.pelageMuseau,
  /** Le sourcil se lit sur le front clair sans être de l'encre pleine. */
  sourcil: mix(R.pelageOmbre, 90, R.pelageVisage),
  encre: R.capEncre,
} as const;

/** Trait de contour du pelage, à l'épaisseur voulue (0,9 à 1 unité : R7). */
export const bords = (w = 0.95, couleur: string = PELAGE.contour) => ({ stroke: couleur, strokeWidth: w, strokeLinejoin: 'round' }) as const;

/** Les attributs d'une ellipse décrite par `[cx, cy, rx, ry]` (et une rotation en degrés). */
export const ellipse = (e: readonly number[], rot = 0) => ({ cx: e[0], cy: e[1], rx: e[2], ry: e[3], transform: rot ? `rotate(${rot} ${e[0]} ${e[1]})` : undefined });

/** Trait d'encre des yeux fermés, des sourcils et de la bouche. */
export const traitEncre = (w: number) => ({ fill: 'none', stroke: PELAGE.encre, strokeWidth: w, strokeLinecap: 'round', strokeLinejoin: 'round' }) as const;
