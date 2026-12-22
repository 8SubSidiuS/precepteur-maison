/**
 * Aimantation : quand l'enfant vise quelque part, on cherche ce qu'il voulait vraiment.
 * Par ordre : un point existant ou une intersection (le plus proche), puis un objet (la droite,
 * le segment, le cercle…), puis un nœud de la grille, sinon l'endroit visé arrondi au millimètre.
 */

import { intersectShapes } from './intersect';
import { closestPoint, distanceToShape, type Shape } from './shapes';
import { dist, samePoint, type Pt } from './vec';

export interface SnapPoint {
  id: string;
  x: number;
  y: number;
}

export interface SnapShape {
  id: string;
  shape: Shape;
}

export type Snap =
  | { kind: 'point'; id: string; pos: Pt }
  | { kind: 'intersection'; ids: [string, string]; pos: Pt }
  | { kind: 'object'; id: string; pos: Pt }
  | { kind: 'grid'; pos: Pt }
  | { kind: 'free'; pos: Pt };

export interface SnapInput {
  points: SnapPoint[];
  /** Les objets sur lesquels on peut s'aimanter. */
  shapes: SnapShape[];
  /** Les objets dont on cherche les intersections (par défaut : les mêmes que `shapes`). */
  intersectionShapes?: SnapShape[];
  /** Rayon d'aimantation, en cm. */
  radius: number;
  /** Nœuds de la grille (papier quadrillé ou pointé). */
  grid?: { step: number; radius?: number } | null;
  /** Arrondir à l'endroit visé au millimètre quand rien n'attire (défaut : oui). */
  roundFree?: boolean;
  /** Chercher les intersections (défaut : oui). */
  intersections?: boolean;
  /** Pouvoir s'aimanter sur les points existants (défaut : oui). */
  usePoints?: boolean;
}

/** Arrondit une position au millimètre. */
export function roundPointToMm(p: Pt): Pt {
  return { x: Math.round(p.x * 10 + 1e-9) / 10, y: Math.round(p.y * 10 + 1e-9) / 10 };
}

/** Le point de la liste le plus proche de `p`, s'il est à moins de `radius` cm. */
export function nearestPoint<T extends Pt>(points: T[], p: Pt, radius: number): T | null {
  let best: T | null = null;
  let bestD = Infinity;
  for (const q of points) {
    const d = dist(p, q);
    if (d <= radius && d < bestD) {
      best = q;
      bestD = d;
    }
  }
  return best;
}

/** La figure la plus proche de `p`, si elle passe à moins de `radius` cm. */
export function nearestShape(shapes: SnapShape[], p: Pt, radius: number): { id: string; pos: Pt; distance: number } | null {
  let best: { id: string; pos: Pt; distance: number } | null = null;
  for (const s of shapes) {
    const distance = distanceToShape(s.shape, p);
    if (distance <= radius && (!best || distance < best.distance)) {
      best = { id: s.id, pos: closestPoint(s.shape, p), distance };
    }
  }
  return best;
}

/** Les points où se croisent deux des figures, à moins de `radius` cm de `near` si on le précise. */
export function findIntersections(
  shapes: SnapShape[],
  near?: { p: Pt; radius: number }
): Array<{ ids: [string, string]; pos: Pt }> {
  const pool = near ? shapes.filter((s) => distanceToShape(s.shape, near.p) <= near.radius + 1e-9) : shapes;
  const found: Array<{ ids: [string, string]; pos: Pt }> = [];
  for (let i = 0; i < pool.length; i += 1) {
    for (let j = i + 1; j < pool.length; j += 1) {
      for (const pos of intersectShapes(pool[i].shape, pool[j].shape)) {
        if (!near || dist(pos, near.p) <= near.radius) found.push({ ids: [pool[i].id, pool[j].id], pos });
      }
    }
  }
  return found;
}

/** Le nœud de la grille le plus proche de `p`, s'il est assez près. */
export function nearestGridNode(p: Pt, step: number, radius: number): Pt | null {
  const node = { x: Math.round(p.x / step) * step, y: Math.round(p.y / step) * step };
  return dist(node, p) <= radius ? node : null;
}

export function snapPointer(p: Pt, input: SnapInput): Snap {
  const { radius } = input;
  const usePoints = input.usePoints !== false;
  const wantIntersections = input.intersections !== false;

  const point = usePoints ? nearestPoint(input.points, p, radius) : null;
  const inter = wantIntersections
    ? findIntersections(input.intersectionShapes ?? input.shapes, { p, radius }).reduce<{ ids: [string, string]; pos: Pt; d: number } | null>((best, i) => {
        const d = dist(i.pos, p);
        return !best || d < best.d ? { ...i, d } : best;
      }, null)
    : null;

  if (point && (!inter || dist(point, p) <= inter.d)) return { kind: 'point', id: point.id, pos: { x: point.x, y: point.y } };
  if (inter) {
    // Une intersection qui tombe sur un point déjà posé est ce point.
    const existing = usePoints ? input.points.find((q) => samePoint(q, inter.pos)) : undefined;
    if (existing) return { kind: 'point', id: existing.id, pos: { x: existing.x, y: existing.y } };
    return { kind: 'intersection', ids: inter.ids, pos: inter.pos };
  }

  const object = nearestShape(input.shapes, p, radius);
  const node = input.grid ? nearestGridNode(p, input.grid.step, input.grid.radius ?? radius) : null;
  if (object) {
    // Le nœud de la grille qui est sur l'objet vaut mieux qu'un point presque au bon endroit.
    const shape = input.shapes.find((s) => s.id === object.id)?.shape;
    if (node && shape && distanceToShape(shape, node) <= 1e-6) return { kind: 'object', id: object.id, pos: node };
    return { kind: 'object', id: object.id, pos: object.pos };
  }
  if (node) return { kind: 'grid', pos: node };
  return { kind: 'free', pos: input.roundFree === false ? p : roundPointToMm(p) };
}
