/**
 * Les tronçons de la route d'une carte d'escales : une courbe douce qui passe par toutes les étapes, découpée en un tracé par
 * intervalle (on trace en plein ce qui est parcouru, en pointillés ce qui reste). `MapCanvas` (z-route) l'importe : signature gelée.
 *
 * Le lisseur est celui du kit (`lisse` : Catmull-Rom vers Bézier) : l'ancien lisseur maison (`routePath`, `segmentPath`) en était le
 * doublon, il est retiré. Pour la route entière d'un seul tenant, appeler `lisse(points)` du kit.
 */

import { f, lisse, type Pt } from '../atelier';

export type Point = Pt;

/** Tous les tronçons, un par intervalle : chacun part de `points[i]` et suit la courbe lissée par ses voisins. */
export function segmentPaths(points: readonly Point[]): string[] {
  if (points.length < 2) return [];
  // `lisse` rend « M x y C … C … » : chaque « C » est le tronçon suivant, qui part du point précédent.
  const [, ...courbes] = lisse(points).split('C');
  return courbes.map((courbe, i) => `M${f(points[i][0])} ${f(points[i][1])}C${courbe}`);
}
