/**
 * Les mesures et les petites formes communes aux cinq scènes de matière d'une vignette de leçon (cadre 540 × 200 unités).
 * Des tracés purs, sans React : une scène les compose, le kit (`atelier/geometrie`) fait le reste.
 */

import type { Pt } from '../../atelier';

/** Le cadre d'une vignette de leçon (bible D4, R12) et la ligne d'horizon commune aux cinq matières. */
export const W = 540;
export const H = 200;
export const HZ = 112;

/** Les jalons de la route marine, du départ (anneau, à gauche) au port (au pied de la scène). Les cinq matières les partagent. */
export const JALONS: readonly Pt[] = [[20, 178], [62, 170], [104, 158], [148, 160], [196, 152], [244, 164], [290, 158]];

/** Les props d'une scène de matière. */
export interface SceneProps {
  /** La leçon a déjà été faite : la scène est nette. Sinon elle est dans la brume. */
  fait: boolean;
}
