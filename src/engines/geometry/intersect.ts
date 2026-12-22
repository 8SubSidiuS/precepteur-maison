/**
 * Intersections de deux figures : droite/droite, droite/cercle, cercle/cercle,
 * puis le cas général (segments, demi-droites et arcs ne gardent que les points qui leur appartiennent).
 */

import { containsPoint, supportOf, type Shape, type Support } from './shapes';
import { EPS, add, cross, dist, scale, sub, unit, type Pt } from './vec';

/** Marge pour dire qu'une droite est tangente à un cercle (ou deux cercles tangents). */
const TANGENT_EPS = 1e-9;

/**
 * Le point où se coupent deux droites ; `null` si elles sont parallèles
 * (qu'elles soient distinctes ou confondues : dans ce cas, il n'y a pas UN point).
 */
export function intersectLines(a: Support, b: Support): Pt | null {
  const denom = cross(a.d, b.d);
  if (Math.abs(denom) < 1e-12) return null;
  const t = cross(sub(b.p, a.p), b.d) / denom;
  return add(a.p, scale(a.d, t));
}

/** Les points communs à une droite et à un cercle : 0, 1 (tangente) ou 2. */
export function intersectLineCircle(line: Support, circle: { c: Pt; r: number }): Pt[] {
  const { c, r } = circle;
  if (r < 0) return [];
  const rel = sub(c, line.p);
  const t = rel.x * line.d.x + rel.y * line.d.y;
  const foot = add(line.p, scale(line.d, t));
  const d = dist(c, foot);
  if (d > r + TANGENT_EPS) return [];
  if (Math.abs(d - r) <= TANGENT_EPS) return [foot];
  const h = Math.sqrt(Math.max(0, r * r - d * d));
  return [add(foot, scale(line.d, -h)), add(foot, scale(line.d, h))];
}

/** Les points communs à deux cercles : 0 (disjoints, emboîtés ou de même centre), 1 (tangents) ou 2. */
export function intersectCircles(c1: { c: Pt; r: number }, c2: { c: Pt; r: number }): Pt[] {
  const d = dist(c1.c, c2.c);
  if (d < EPS) return [];
  if (d > c1.r + c2.r + TANGENT_EPS) return [];
  if (d < Math.abs(c1.r - c2.r) - TANGENT_EPS) return [];
  const a = (c1.r * c1.r - c2.r * c2.r + d * d) / (2 * d);
  const h2 = c1.r * c1.r - a * a;
  const dir = unit(sub(c2.c, c1.c));
  if (!dir) return [];
  const base = add(c1.c, scale(dir, a));
  if (h2 <= TANGENT_EPS || Math.abs(d - (c1.r + c2.r)) <= TANGENT_EPS || Math.abs(d - Math.abs(c1.r - c2.r)) <= TANGENT_EPS) {
    return [base];
  }
  const h = Math.sqrt(h2);
  const n = { x: -dir.y, y: dir.x };
  return [add(base, scale(n, h)), add(base, scale(n, -h))];
}

function isCurve(s: Shape): s is Extract<Shape, { kind: 'circle' | 'arc' }> {
  return s.kind === 'circle' || s.kind === 'arc';
}

/**
 * Les points communs à deux figures. Un segment, une demi-droite ou un arc ne gardent que
 * les points qui leur appartiennent (à `tol` cm près). Deux droites parallèles ou confondues :
 * aucun point. Deux cercles disjoints : aucun point.
 */
export function intersectShapes(a: Shape, b: Shape, tol = 1e-6): Pt[] {
  let raw: Pt[] = [];
  if (isCurve(a) && isCurve(b)) {
    raw = intersectCircles(a, b);
  } else if (isCurve(a) || isCurve(b)) {
    const curve = (isCurve(a) ? a : b) as Extract<Shape, { kind: 'circle' | 'arc' }>;
    const straight = supportOf(isCurve(a) ? b : a);
    if (straight) raw = intersectLineCircle(straight, curve);
  } else {
    const sa = supportOf(a);
    const sb = supportOf(b);
    if (sa && sb) {
      const p = intersectLines(sa, sb);
      if (p) raw = [p];
    }
  }
  return raw.filter((p) => containsPoint(a, p, tol) && containsPoint(b, p, tol));
}
