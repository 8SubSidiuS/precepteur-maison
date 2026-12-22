/**
 * Vecteurs et points du plan, en centimètres.
 * Repère mathématique : x vers la droite, y vers le HAUT de la feuille, angles positifs dans le sens
 * contraire des aiguilles d'une montre (tel que l'enfant le voit à l'écran). Le rendu retourne y.
 */

export interface Pt {
  x: number;
  y: number;
}

/** Tolérance de calcul (flottants). */
export const EPS = 1e-9;
/** Deux points plus proches que ça (en cm) sont le même point. */
export const SAME_POINT_CM = 1e-6;

export const pt = (x: number, y: number): Pt => ({ x, y });
export const add = (a: Pt, b: Pt): Pt => ({ x: a.x + b.x, y: a.y + b.y });
export const sub = (a: Pt, b: Pt): Pt => ({ x: a.x - b.x, y: a.y - b.y });
export const scale = (a: Pt, k: number): Pt => ({ x: a.x * k, y: a.y * k });
export const dot = (a: Pt, b: Pt): number => a.x * b.x + a.y * b.y;
export const cross = (a: Pt, b: Pt): number => a.x * b.y - a.y * b.x;
export const len = (a: Pt): number => Math.hypot(a.x, a.y);
export const dist = (a: Pt, b: Pt): number => Math.hypot(a.x - b.x, a.y - b.y);
export const mid = (a: Pt, b: Pt): Pt => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
export const lerp = (a: Pt, b: Pt, t: number): Pt => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });

/** Le vecteur de même sens et de longueur 1 ; `null` si le vecteur est nul (points confondus). */
export function unit(v: Pt): Pt | null {
  const l = len(v);
  if (l < EPS) return null;
  return { x: v.x / l, y: v.y / l };
}

/** Tourne un vecteur de `rad` radians dans le sens contraire des aiguilles d'une montre. */
export function rotate(v: Pt, rad: number): Pt {
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  return { x: v.x * c - v.y * s, y: v.x * s + v.y * c };
}

/** Le vecteur tourné d'un quart de tour (+90°). */
export const perp = (v: Pt): Pt => ({ x: -v.y, y: v.x });

export const samePoint = (a: Pt, b: Pt, eps: number = SAME_POINT_CM): boolean => dist(a, b) <= eps;

export const toRad = (deg: number): number => (deg * Math.PI) / 180;
export const toDeg = (rad: number): number => (rad * 180) / Math.PI;

/** Angle d'un vecteur, dans ]-π ; π]. */
export const angleOf = (v: Pt): number => Math.atan2(v.y, v.x);

/** Ramène un angle (radians) dans [0 ; 2π[. */
export function normAngle(rad: number): number {
  const full = Math.PI * 2;
  let r = rad % full;
  if (r < 0) r += full;
  if (r >= full - 1e-12) r = 0;
  return r;
}
