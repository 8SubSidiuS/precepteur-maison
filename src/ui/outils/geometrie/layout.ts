/**
 * Calculs de dessin de la feuille (purs, en cm) : découpe des droites à la feuille, étiquettes des points,
 * graduations de la règle, de l'équerre et du rapporteur, positions des codages et des mesures.
 * Le repère est celui du moteur (y vers le haut) ; c'est `Sheet.tsx` qui retourne y pour l'écran.
 */

import {
  angleOf,
  dot,
  mid,
  perp,
  pointOnCircle,
  posOf,
  rotate,
  shapeOfObject,
  sub,
  toDeg,
  toRad,
  unit,
  type FigObj,
  type Figure,
  type Pt,
  type Shape,
} from '@/engines/geometry';

/** La feuille : 20 cm × 14 cm, comme une page de cahier posée en paysage. */
export const SHEET = { w: 20, h: 14 } as const;

export type Paper = 'blanc' | 'quadrille' | 'pointe';

/** Demi-ouverture d'un arc de compas : « un petit arc autour de la zone cliquée ». */
export const ARC_HALF_SPAN_DEG = 35;
/** Longueur de chaque côté de l'angle droit de l'équerre. */
export const SQUARE_LEG_CM = 6;
/** La poignée de l'équerre (pour la glisser) se situe entre deux graduations, à cette distance du sommet le long du bord. */
export const SQUARE_HANDLE_CM = 2.5;
/** Rayon du rapporteur (diamètre 10 cm). */
export const PROTRACTOR_RADIUS_CM = 5;

/** Reste dans la feuille (avec un petit bord) : un point cliqué hors de la feuille est ramené sur le bord. */
export function clampToSheet(p: Pt, margin = 0): Pt {
  return {
    x: Math.min(SHEET.w - margin, Math.max(margin, p.x)),
    y: Math.min(SHEET.h - margin, Math.max(margin, p.y)),
  };
}

/**
 * La partie d'une droite qui est dans la feuille : deux extrémités, ou `null` si elle ne la traverse pas.
 * `tMin` et `tMax` restreignent le paramètre (demi-droite : `tMin = 0`).
 */
export function clipToSheet(p: Pt, d: Pt, tMin = -Infinity, tMax = Infinity): [Pt, Pt] | null {
  let lo = tMin;
  let hi = tMax;
  const slabs: Array<[number, number, number]> = [
    [p.x, d.x, SHEET.w],
    [p.y, d.y, SHEET.h],
  ];
  for (const [origin, dir, size] of slabs) {
    if (Math.abs(dir) < 1e-12) {
      if (origin < 0 || origin > size) return null;
      continue;
    }
    const t1 = (0 - origin) / dir;
    const t2 = (size - origin) / dir;
    lo = Math.max(lo, Math.min(t1, t2));
    hi = Math.min(hi, Math.max(t1, t2));
  }
  if (!(lo <= hi)) return null;
  return [
    { x: p.x + d.x * lo, y: p.y + d.y * lo },
    { x: p.x + d.x * hi, y: p.y + d.y * hi },
  ];
}

/** Les extrémités à dessiner pour une droite, un segment ou une demi-droite (la droite est coupée par la feuille). */
export function strokeEnds(shape: Shape): [Pt, Pt] | null {
  switch (shape.kind) {
    case 'segment':
      return [shape.a, shape.b];
    case 'line':
      return clipToSheet(shape.p, shape.d);
    case 'ray':
      return clipToSheet(shape.o, shape.d, 0);
    default:
      return null;
  }
}

/* ------------------------------------------------------------------ */
/* Étiquettes des points                                               */
/* ------------------------------------------------------------------ */

export { labelPlacement } from '@/engines/geometry/label-placement';

/* ------------------------------------------------------------------ */
/* Règle graduée                                                       */
/* ------------------------------------------------------------------ */

export interface RulerGeometry {
  /** Les quatre coins du corps de la règle. */
  corners: [Pt, Pt, Pt, Pt];
  ticks: Array<{ a: Pt; b: Pt; kind: 'cm' | 'half' | 'mm' }>;
  labels: Array<{ at: Pt; text: string }>;
  /** Où se trouve la graduation « longueur mesurée » sur le bord. */
  marker: Pt;
  normal: Pt;
}

/** Une règle posée le long de [from → direction], le 0 sur `from`, pour une longueur lue de `length` cm. */
export function rulerGeometry(from: Pt, direction: Pt, length: number, showMm: boolean): RulerGeometry {
  const d = unit(direction) ?? { x: 1, y: 0 };
  let n = perp(d);
  // Le corps de la règle est de préférence sous le tracé (jamais par-dessus le nom des points).
  if (n.y > 1e-9 || (Math.abs(n.y) <= 1e-9 && n.x < 0)) n = { x: -n.x, y: -n.y };
  const total = Math.min(30, Math.max(8, Math.ceil(length) + 2));
  const width = 2.1;
  const start = -0.6;
  const at = (s: number, w: number): Pt => ({ x: from.x + d.x * s + n.x * w, y: from.y + d.y * s + n.y * w });
  const corners: [Pt, Pt, Pt, Pt] = [at(start, 0), at(total, 0), at(total, width), at(start, width)];
  const ticks: RulerGeometry['ticks'] = [];
  const labels: RulerGeometry['labels'] = [];
  const steps = Math.round(total * 10);
  for (let k = 0; k <= steps; k += 1) {
    const s = k / 10;
    if (k % 10 === 0) {
      ticks.push({ a: at(s, 0), b: at(s, 0.7), kind: 'cm' });
      labels.push({ at: at(s, 1.2), text: String(k / 10) });
    } else if (k % 5 === 0) {
      ticks.push({ a: at(s, 0), b: at(s, 0.5), kind: 'half' });
    } else if (showMm) {
      ticks.push({ a: at(s, 0), b: at(s, 0.3), kind: 'mm' });
    }
  }
  return { corners, ticks, labels, marker: at(length, 0), normal: n };
}

/* ------------------------------------------------------------------ */
/* Équerre                                                             */
/* ------------------------------------------------------------------ */

export interface SquareGeometry {
  outer: [Pt, Pt, Pt];
  inner: [Pt, Pt, Pt];
  /** Le petit carré de l'angle droit, dessiné sur l'équerre. */
  corner: [Pt, Pt, Pt, Pt];
  ticksU: Array<{ a: Pt; b: Pt; kind: 'cm' | 'half' | 'mm' }>;
  labelsU: Array<{ at: Pt; text: string }>;
  ticksN: Array<{ a: Pt; b: Pt; kind: 'cm' | 'half' | 'mm' }>;
  labelsN: Array<{ at: Pt; text: string }>;
}

/** Une équerre dont l'angle droit est en `f`, un côté vers `u` et l'autre vers `n` (vecteurs unitaires perpendiculaires). */
export function squareGeometry(f: Pt, u: Pt, n: Pt, leg: number, showMm: boolean): SquareGeometry {
  const P = (a: number, b: number): Pt => ({ x: f.x + u.x * a + n.x * b, y: f.y + u.y * a + n.y * b });
  const t = 1.1;
  const outer: [Pt, Pt, Pt] = [P(0, 0), P(leg, 0), P(0, leg)];
  const innerEnd = leg - t * (1 + Math.SQRT2);
  const inner: [Pt, Pt, Pt] = [P(t, t), P(t + innerEnd, t), P(t, t + innerEnd)];
  const corner: [Pt, Pt, Pt, Pt] = [P(0, 0), P(0.5, 0), P(0.5, 0.5), P(0, 0.5)];
  const ticksU: SquareGeometry['ticksU'] = [];
  const labelsU: SquareGeometry['labelsU'] = [];
  const ticksN: SquareGeometry['ticksN'] = [];
  const labelsN: SquareGeometry['labelsN'] = [];
  const steps = Math.round(leg * 10);
  for (let k = 0; k <= steps; k += 1) {
    const s = k / 10;
    const kind = k % 10 === 0 ? 'cm' : k % 5 === 0 ? 'half' : 'mm';
    if (kind === 'mm' && !showMm) continue;
    const len = kind === 'cm' ? 0.55 : kind === 'half' ? 0.4 : 0.25;
    ticksU.push({ a: P(s, 0), b: P(s, len), kind });
    ticksN.push({ a: P(0, s), b: P(len, s), kind });
    if (kind === 'cm' && k > 0 && k < steps) {
      labelsU.push({ at: P(s, 0.95), text: String(k / 10) });
      labelsN.push({ at: P(0.95, s), text: String(k / 10) });
    }
  }
  return { outer, inner, corner, ticksU, labelsU, ticksN, labelsN };
}

/* ------------------------------------------------------------------ */
/* Rapporteur                                                          */
/* ------------------------------------------------------------------ */

export interface ProtractorGeometry {
  /** Le contour du demi-disque, du côté aligné (0°) au côté opposé (180°). */
  outline: Pt[];
  /** Le socle (bande sous la ligne de foi). */
  base: [Pt, Pt, Pt, Pt];
  ticks: Array<{ a: Pt; b: Pt; deg: number; kind: 'ten' | 'five' | 'one' }>;
  /** La BONNE graduation : 0° du côté aligné, 180° du côté opposé. */
  goodLabels: Array<{ at: Pt; text: string; deg: number }>;
  /** L'autre graduation (de 180° à 0°) : visible mais atténuée. */
  otherLabels: Array<{ at: Pt; text: string }>;
}

/**
 * Un rapporteur centré en `v`, dont la ligne de foi suit `base` (vecteur unitaire, côté de 0°),
 * et dont le demi-disque est du côté `side` (+1 : à gauche de `base`, −1 : à droite).
 */
export function protractorGeometry(v: Pt, base: Pt, side: 1 | -1, radius: number, showOne: boolean): ProtractorGeometry {
  const R = radius;
  const dirAt = (deg: number): Pt => rotate(base, side * toRad(deg));
  const at = (deg: number, r: number): Pt => {
    const d = dirAt(deg);
    return { x: v.x + d.x * r, y: v.y + d.y * r };
  };
  const outline: Pt[] = [];
  for (let deg = 0; deg <= 180; deg += 3) outline.push(at(deg, R));
  // Le socle déborde de 0,4 cm de chaque côté, et de 0,7 cm sous la ligne de foi.
  const under = perp(base);
  const below = side === 1 ? { x: -under.x, y: -under.y } : under;
  const P = (s: number, w: number): Pt => ({ x: v.x + base.x * s + below.x * w, y: v.y + base.y * s + below.y * w });
  const baseRect: [Pt, Pt, Pt, Pt] = [P(R + 0.4, 0), P(-R - 0.4, 0), P(-R - 0.4, 0.8), P(R + 0.4, 0.8)];
  const ticks: ProtractorGeometry['ticks'] = [];
  const goodLabels: ProtractorGeometry['goodLabels'] = [];
  const otherLabels: ProtractorGeometry['otherLabels'] = [];
  for (let deg = 0; deg <= 180; deg += 1) {
    const kind = deg % 10 === 0 ? 'ten' : deg % 5 === 0 ? 'five' : 'one';
    if (kind === 'one' && !showOne) continue;
    const len = kind === 'ten' ? 0.55 : kind === 'five' ? 0.4 : 0.25;
    ticks.push({ a: at(deg, R), b: at(deg, R - len), deg, kind });
    if (kind === 'ten') {
      goodLabels.push({ at: at(deg, R - 0.95), text: String(deg), deg });
      otherLabels.push({ at: at(deg, R - 1.65), text: String(180 - deg) });
    }
  }
  return { outline, base: baseRect, ticks, goodLabels, otherLabels };
}

/* ------------------------------------------------------------------ */
/* Codages et mesures                                                  */
/* ------------------------------------------------------------------ */

/** Le petit carré de l'angle droit. */
export function rightAngleCorners(at: Pt, u: Pt, v: Pt, size = 0.5): [Pt, Pt, Pt, Pt] {
  const P = (a: number, b: number): Pt => ({ x: at.x + u.x * a + v.x * b, y: at.y + u.y * a + v.y * b });
  return [P(0, 0), P(size, 0), P(size, size), P(0, size)];
}

/** Les petits traits de « même longueur » au milieu d'un segment. */
export function equalTicks(a: Pt, b: Pt, count: number): Array<[Pt, Pt]> {
  const d = unit(sub(b, a));
  if (!d) return [];
  const n = perp(d);
  const m = mid(a, b);
  const out: Array<[Pt, Pt]> = [];
  const gap = 0.16;
  const half = 0.2;
  for (let i = 0; i < count; i += 1) {
    const s = (i - (count - 1) / 2) * gap;
    const c = { x: m.x + d.x * s, y: m.y + d.y * s };
    out.push([
      { x: c.x - n.x * half, y: c.y - n.y * half },
      { x: c.x + n.x * half, y: c.y + n.y * half },
    ]);
  }
  return out;
}

/** La cote d'une longueur : un trait parallèle au segment, décalé, avec le texte au milieu. */
export function measureGeometry(a: Pt, b: Pt): { from: Pt; to: Pt; label: Pt; tickA: [Pt, Pt]; tickB: [Pt, Pt] } {
  const d = unit(sub(b, a)) ?? { x: 1, y: 0 };
  let n = perp(d);
  if (n.y < -1e-9 || (Math.abs(n.y) <= 1e-9 && n.x < 0)) n = { x: -n.x, y: -n.y };
  const off = 0.7;
  const from = { x: a.x + n.x * off, y: a.y + n.y * off };
  const to = { x: b.x + n.x * off, y: b.y + n.y * off };
  const m = mid(from, to);
  const t = 0.18;
  return {
    from,
    to,
    label: { x: m.x + n.x * 0.35, y: m.y + n.y * 0.35 },
    tickA: [
      { x: from.x - n.x * t, y: from.y - n.y * t },
      { x: from.x + n.x * t, y: from.y + n.y * t },
    ],
    tickB: [
      { x: to.x - n.x * t, y: to.y - n.y * t },
      { x: to.x + n.x * t, y: to.y + n.y * t },
    ],
  };
}

/** Le petit arc qui marque un angle, du côté [va) au côté [vb) (par le plus court chemin), et où écrire sa valeur. */
export function angleMarkGeometry(a: Pt, v: Pt, b: Pt, radius = 0.95): { start: Pt; end: Pt; sweepCcw: boolean; large: boolean; label: Pt; deg: number } | null {
  const va = unit(sub(a, v));
  const vb = unit(sub(b, v));
  if (!va || !vb) return null;
  const turn = toDeg(Math.atan2(va.x * vb.y - va.y * vb.x, dot(va, vb)));
  const ccw = turn >= 0;
  const start = pointOnCircle(v, radius, angleOf(va));
  const end = pointOnCircle(v, radius, angleOf(vb));
  const bis = rotate(va, toRad(turn / 2));
  return {
    start,
    end,
    sweepCcw: ccw,
    large: Math.abs(turn) > 180,
    label: { x: v.x + bis.x * (radius + 0.75), y: v.y + bis.y * (radius + 0.75) },
    deg: Math.abs(turn),
  };
}

/** Où cliquer pour viser un codage ou une mesure avec la gomme (leur « étiquette »). */
export function annotationAnchor(f: Figure, o: FigObj): Pt | null {
  switch (o.kind) {
    case 'rightAngle': {
      const at = posOf(f, o.at);
      return at ? { x: at.x + (o.u.x + o.v.x) * 0.25, y: at.y + (o.u.y + o.v.y) * 0.25 } : null;
    }
    case 'measure': {
      const a = posOf(f, o.a);
      const b = posOf(f, o.b);
      return a && b ? measureGeometry(a, b).label : null;
    }
    case 'angle': {
      const a = posOf(f, o.a);
      const v = posOf(f, o.v);
      const b = posOf(f, o.b);
      return a && v && b ? (angleMarkGeometry(a, v, b)?.label ?? null) : null;
    }
    case 'equal': {
      const sa = f.objects.find((x) => x.id === o.a);
      const shape = sa ? shapeOfObject(f, sa) : null;
      return shape && shape.kind === 'segment' ? mid(shape.a, shape.b) : null;
    }
    default:
      return null;
  }
}
