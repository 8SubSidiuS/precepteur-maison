/**
 * Les repères où se posent les accessoires de Cap : le cou pour l'écharpe, le crâne pour les couvre-chefs. Les accessoires sont dessinés une
 * fois, dans un repère canonique (tête : ellipse de 30 × 28 centrée en 0, sommet du crâne en y = -28 ; cou : 47 de large, centré en 0), puis
 * posés sur chaque allure par ces emplacements : ils suivent donc la tête et le cou quand la loutre bouge. Promus dans le kit depuis
 * `mascotte/geometry.ts` (rangement d'intégration, 2026-10-21).
 */

/** Un emplacement d'accessoire : où poser le repère canonique, à quelle échelle, avec quelle rotation (degrés). */
export interface Spot {
  x: number;
  y: number;
  scale: number;
  rot?: number;
}

/** Transformation SVG d'un emplacement. */
export function spotTransform({ x, y, scale, rot = 0 }: Spot): string {
  return `translate(${x} ${y})${rot ? ` rotate(${rot})` : ''} scale(${scale.toFixed(3)})`;
}

/** Les emplacements de la tête et du cou : loutre assise, et loutre qui flotte sur le dos. */
export const SPOTS: Record<'moussaillon' | 'navigateur', { sit: { head: Spot; neck: Spot }; sleep: { head: Spot; neck: Spot } }> = {
  moussaillon: {
    sit: { head: { x: 60, y: 47, scale: 1 }, neck: { x: 60, y: 73.5, scale: 0.78 } },
    sleep: { head: { x: 32, y: 66, scale: 0.98 }, neck: { x: 54, y: 74, scale: 0.68, rot: -78 } },
  },
  navigateur: {
    sit: { head: { x: 60, y: 35, scale: 0.84 }, neck: { x: 60, y: 55, scale: 0.72 } },
    sleep: { head: { x: 29.5, y: 66, scale: 0.75 }, neck: { x: 49, y: 73, scale: 0.62, rot: -80 } },
  },
};
