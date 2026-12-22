import { shapeOfObject, type Figure } from './figure';
import { containsPoint, supportOf } from './shapes';
import { angleOf, dist, toRad, type Pt } from './vec';

/** Les directions (angles) des tracés qui partent d'un point ou le traversent. */
function occupiedDirections(f: Figure, p: Pt): number[] {
  const out: number[] = [];
  for (const o of f.objects) {
    const shape = shapeOfObject(f, o);
    if (!shape || shape.kind === 'circle' || shape.kind === 'arc') continue;
    if (!containsPoint(shape, p, 1e-6)) continue;
    const s = supportOf(shape);
    if (!s) continue;
    if (shape.kind === 'segment') {
      const atA = dist(shape.a, p) < 1e-6;
      const atB = dist(shape.b, p) < 1e-6;
      if (atA) out.push(angleOf(s.d));
      else if (atB) out.push(angleOf(s.d) + Math.PI);
      else out.push(angleOf(s.d), angleOf(s.d) + Math.PI);
    } else if (shape.kind === 'ray') {
      if (dist(shape.o, p) < 1e-6) out.push(angleOf(s.d));
      else out.push(angleOf(s.d), angleOf(s.d) + Math.PI);
    } else {
      out.push(angleOf(s.d), angleOf(s.d) + Math.PI);
    }
  }
  return out;
}

/** L'écart entre deux directions, de 0 à π : le plus court chemin sur le cercle (le reste de `%` garde le signe de ce qu'on divise). */
const angularGap = (a: number, b: number): number => {
  const d = Math.abs(a - b) % (Math.PI * 2);
  return d > Math.PI ? Math.PI * 2 - d : d;
};

/** Où écrire le nom d'un point pour qu'il ne tombe pas sur un trait : le coin le plus dégagé. */
export function labelPlacement(f: Figure, p: Pt): { dx: number; dy: number; anchor: 'start' | 'end' } {
  const taken = occupiedDirections(f, p);
  const corners = [45, 135, 315, 225].map(toRad);
  let best = corners[0];
  let bestGap = -1;
  for (const c of corners) {
    const gap = taken.length === 0 ? Math.PI : Math.min(...taken.map((t) => angularGap(c, t)));
    if (gap > bestGap + 1e-9) {
      best = c;
      bestGap = gap;
    }
  }
  const off = 0.42;
  return { dx: Math.cos(best) * off, dy: Math.sin(best) * off, anchor: Math.cos(best) >= 0 ? 'start' : 'end' };
}
