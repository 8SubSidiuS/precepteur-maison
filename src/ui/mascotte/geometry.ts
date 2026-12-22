/**
 * Repères du dessin de chaque allure (boîte de 120 × 120). Les accessoires du carnet (écharpe, tenue,
 * accessoire d'univers) sont dessinés une fois, dans un repère « tête canonique » (ellipse de 30 × 28 centrée
 * en 0, sommet du crâne en y = -28, cou en y = +26), puis posés sur la tête de chaque allure par ces repères :
 * ils suivent donc la tête et le cou quand la loutre bouge.
 */

import type { MascotStage } from './contract';

export interface StageGeometry {
  /** Centre et rayons de la tête (le dessin du visage s'y cale). */
  head: { cx: number; cy: number; rx: number; ry: number };
  /** Attache du cou (rotation de la tête) et largeur de l'écharpe. */
  neck: { x: number; y: number; w: number };
  /** Point d'ancrage de la respiration, du saut et de l'entrée en scène (bas du corps). */
  base: { x: number; y: number };
}

export const GEOMETRY: Record<MascotStage, StageGeometry> = {
  moussaillon: {
    head: { cx: 60, cy: 47, rx: 31, ry: 28 },
    neck: { x: 60, y: 75, w: 50 },
    base: { x: 60, y: 112 },
  },
  navigateur: {
    head: { cx: 60, cy: 33, rx: 25, ry: 22 },
    neck: { x: 60, y: 55, w: 36 },
    base: { x: 60, y: 112 },
  },
  hublot: {
    head: { cx: 60, cy: 64, rx: 38, ry: 38 },
    neck: { x: 60, y: 100, w: 0 },
    base: { x: 60, y: 104 },
  },
};
