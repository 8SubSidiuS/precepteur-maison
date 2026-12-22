/**
 * Les figures de base : droites, segments, demi-droites, cercles et arcs (en cm),
 * avec la projection orthogonale, la perpendiculaire et la parallèle passant par un point.
 */

import { EPS, add, angleOf, dist, dot, normAngle, perp, scale, sub, unit, type Pt } from './vec';

/** Droite (AB) : un point et un vecteur directeur de longueur 1. */
export interface LineShape {
  kind: 'line';
  p: Pt;
  d: Pt;
}
/** Segment [AB]. */
export interface SegmentShape {
  kind: 'segment';
  a: Pt;
  b: Pt;
}
/** Demi-droite [AB) : part de `o` et va vers `d` (vecteur de longueur 1). */
export interface RayShape {
  kind: 'ray';
  o: Pt;
  d: Pt;
}
export interface CircleShape {
  kind: 'circle';
  c: Pt;
  r: number;
}
/** Arc de cercle : part de l'angle `from` et tourne de `span` radians dans le sens contraire des aiguilles d'une montre. */
export interface ArcShape {
  kind: 'arc';
  c: Pt;
  r: number;
  from: number;
  span: number;
}
export type Shape = LineShape | SegmentShape | RayShape | CircleShape | ArcShape;

/** Un point et une direction suffisent pour parler de « la droite qui porte » une figure. */
export interface Support {
  p: Pt;
  d: Pt;
}

/** La droite (AB) ; `null` si A et B sont confondus (aucune droite ne passe « par un seul point »). */
export function lineThrough(a: Pt, b: Pt): LineShape | null {
  const d = unit(sub(b, a));
  return d ? { kind: 'line', p: a, d } : null;
}

export function lineFrom(p: Pt, d: Pt): LineShape | null {
  const u = unit(d);
  return u ? { kind: 'line', p, d: u } : null;
}

export const segmentOf = (a: Pt, b: Pt): SegmentShape => ({ kind: 'segment', a, b });

/** La demi-droite [OA) ; `null` si O et A sont confondus. */
export function rayThrough(o: Pt, through: Pt): RayShape | null {
  const d = unit(sub(through, o));
  return d ? { kind: 'ray', o, d } : null;
}

export const circleOf = (c: Pt, r: number): CircleShape => ({ kind: 'circle', c, r });

export function arcOf(c: Pt, r: number, from: number, span: number): ArcShape {
  return { kind: 'arc', c, r, from: normAngle(from), span: Math.min(Math.max(span, 0), Math.PI * 2) };
}

/** La droite qui porte un segment ou une demi-droite, ou la droite elle-même ; `null` pour un cercle ou un arc. */
export function supportOf(shape: Shape): Support | null {
  switch (shape.kind) {
    case 'line':
      return { p: shape.p, d: shape.d };
    case 'segment': {
      const d = unit(sub(shape.b, shape.a));
      return d ? { p: shape.a, d } : null;
    }
    case 'ray':
      return { p: shape.o, d: shape.d };
    default:
      return null;
  }
}

/**
 * Projection orthogonale d'un point sur une droite : le pied de la perpendiculaire.
 * `t` est l'abscisse du pied sur la droite (en cm, à partir de `line.p`, dans le sens de `line.d`).
 */
export function projectOnLine(p: Pt, line: Support): { point: Pt; t: number; distance: number } {
  const t = dot(sub(p, line.p), line.d);
  const point = add(line.p, scale(line.d, t));
  return { point, t, distance: dist(p, point) };
}

/** La perpendiculaire à `line` passant par `through`. */
export function perpendicularThrough(line: Support, through: Pt): LineShape {
  return { kind: 'line', p: through, d: perp(line.d) };
}

/** La parallèle à `line` passant par `through`. */
export function parallelThrough(line: Support, through: Pt): LineShape {
  return { kind: 'line', p: through, d: line.d };
}

/** Le point du cercle de centre `c` et de rayon `r` dans la direction `angle`. */
export function pointOnCircle(c: Pt, r: number, angle: number): Pt {
  return { x: c.x + r * Math.cos(angle), y: c.y + r * Math.sin(angle) };
}

/** Vrai si la direction `angle` est dans l'arc (avec une petite tolérance en radians). */
export function arcContainsAngle(arc: { from: number; span: number }, angle: number, tolRad = 1e-9): boolean {
  if (arc.span >= Math.PI * 2 - 1e-12) return true;
  const rel = normAngle(angle - arc.from);
  return rel <= arc.span + tolRad || rel >= Math.PI * 2 - tolRad;
}

export function arcEnds(arc: ArcShape): [Pt, Pt] {
  return [pointOnCircle(arc.c, arc.r, arc.from), pointOnCircle(arc.c, arc.r, arc.from + arc.span)];
}

/** Le point de la figure le plus proche de `p`. */
export function closestPoint(shape: Shape, p: Pt): Pt {
  switch (shape.kind) {
    case 'line':
      return projectOnLine(p, shape).point;
    case 'segment': {
      const ab = sub(shape.b, shape.a);
      const l2 = dot(ab, ab);
      if (l2 < EPS) return shape.a;
      const t = Math.min(1, Math.max(0, dot(sub(p, shape.a), ab) / l2));
      return add(shape.a, scale(ab, t));
    }
    case 'ray': {
      const t = Math.max(0, dot(sub(p, shape.o), shape.d));
      return add(shape.o, scale(shape.d, t));
    }
    case 'circle': {
      const v = sub(p, shape.c);
      const u = unit(v);
      return u ? add(shape.c, scale(u, shape.r)) : { x: shape.c.x + shape.r, y: shape.c.y };
    }
    case 'arc': {
      const v = sub(p, shape.c);
      if (v.x * v.x + v.y * v.y > EPS && arcContainsAngle(shape, angleOf(v))) {
        return pointOnCircle(shape.c, shape.r, angleOf(v));
      }
      const [s, e] = arcEnds(shape);
      return dist(p, s) <= dist(p, e) ? s : e;
    }
  }
}

export function distanceToShape(shape: Shape, p: Pt): number {
  return dist(p, closestPoint(shape, p));
}

/** Le point `p` est-il sur la figure (à `tol` cm près) ? */
export function containsPoint(shape: Shape, p: Pt, tol = 1e-6): boolean {
  return distanceToShape(shape, p) <= tol;
}
