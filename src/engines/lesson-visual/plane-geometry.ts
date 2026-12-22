import { angleBetween, formatDeg, formatLength } from '../geometry/measure';
import { dist, type Pt } from '../geometry/vec';
import { circle, label, line, noteLabel, pillBadge, svg } from './drawing';
import { expectedOpening } from './compass-construction';
import type { CompassTask, PlaneStage } from './recipe';

export const prompts: Record<PlaneStage, string> = {
  circle_point: 'Bouge le curseur pour faire tourner le point M tout autour du centre O.',
  circle_radius: 'Règle le rayon à 3 cm avec le curseur pour voir combien mesure le diamètre.',
  triangle_sides: 'Déplace le sommet C pour comparer les longueurs des 3 côtés.',
  triangle_angles: 'Monte ou descends le sommet C avec le curseur pour observer les 3 angles.',
};

export const circleCentre = { x: 180, y: 132 };
type CircleStage = Extract<PlaneStage, 'circle_point' | 'circle_radius'>;

export function circleExploration(stage: CircleStage, construction?: CompassTask) {
  const task = stage === 'circle_radius' && construction?.match_exploration ? construction : undefined;
  const center = task?.center ?? 'O';
  const [point, opposite] = task ? ['P', 'Q', 'A'].filter((name) => name !== center) : ['M', 'N'];
  const target = task ? expectedOpening(task) : 3;
  const initial = stage === 'circle_point' ? 3 : target === 2 ? 1 : 2;
  const max = Math.max(5, target);
  const question = task
    ? task.given === 'diameter'
      ? `Règle le cercle pour obtenir un diamètre [${point}${opposite}] de ${formatLength(task.length_cm)}.`
      : `Règle le cercle pour obtenir un rayon [${center}${point}] de ${formatLength(task.length_cm)}.`
    : prompts[stage];
  return {
    center,
    point,
    opposite,
    question,
    target,
    initial,
    max,
    min: Math.min(1, target),
    step: task ? 0.1 : 0.5,
    scale: 98 / max,
  };
}
type CircleExploration = ReturnType<typeof circleExploration>;
const ink = '#21394a', teal = '#136f70', amber = '#ffd553';
const radians = (deg: number) => (deg * Math.PI) / 180;
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

export function circleState(radius: number, angle: number, exploration: CircleExploration) {
  const { scale: circleScale } = exploration;
  const dx = radius * circleScale * Math.cos(radians(angle));
  const dy = -radius * circleScale * Math.sin(radians(angle));
  return {
    radius_cm: radius,
    diameter_cm: 2 * radius,
    angle_deg: angle,
    m: { x: circleCentre.x + dx, y: circleCentre.y + dy },
    opposite: { x: circleCentre.x - dx, y: circleCentre.y - dy },
  };
}

export function circleDrag(p: Pt, stage: CircleStage, exploration: CircleExploration) {
  const { min, max, step, scale } = exploration;
  const dx = p.x - circleCentre.x, dy = circleCentre.y - p.y;
  return stage === 'circle_point'
    ? (Math.round((Math.atan2(dy, dx) * 180) / Math.PI) + 360) % 360
    : clamp(Number((Math.round(Math.hypot(dx, dy) / scale / step) * step).toFixed(1)), min, max);
}

export function circleMeasures(state: ReturnType<typeof circleState>, figure: CircleExploration, diameter: boolean) {
  const radiusText = `Rayon ${figure.center}${figure.point} = ${formatLength(state.radius_cm)}`;
  return diameter
    ? `${radiusText} · Diamètre ${figure.point}${figure.opposite} = ${formatLength(state.diameter_cm)}`
    : radiusText;
}

export function drawCircle(
  state: ReturnType<typeof circleState>,
  diameter: boolean,
  figure: CircleExploration,
  readout = false,
) {
  const o = circleCentre, { m, opposite } = state;
  const topSummary = diameter
    ? `Rayon = ${formatLength(state.radius_cm)} · Diamètre = ${formatLength(state.diameter_cm)}`
    : `Rayon ${figure.center}${figure.point} = ${formatLength(state.radius_cm)}`;
  const shapes = [
    pillBadge(180, 17, topSummary),
    circle(o.x, o.y, state.radius_cm * figure.scale, 'none'),
  ];
  if (diameter) {
    shapes.push(
      line(opposite.x, opposite.y, o.x, o.y, '#5a7384'),
      circle(opposite.x, opposite.y, 4, ink),
      label(opposite.x - 10, opposite.y + 19, figure.opposite),
      `<path d="M${opposite.x} ${o.y + 6} V${o.y + 38} M${m.x} ${o.y + 6} V${o.y + 38}" stroke="#637b87" stroke-dasharray="2 3" fill="none"/>`,
      `<path d="M${opposite.x} ${o.y + 32} v6 H${m.x} v-6" fill="none" stroke="#375767" stroke-width="2"/>`,
      pillBadge(o.x, o.y + 53, 'diamètre', '#fffdf4', '#a8b8b8'),
    );
  }
  shapes.push(
    line(o.x, o.y, m.x, m.y, teal),
    noteLabel((o.x + m.x) / 2, (o.y + m.y) / 2 + (diameter ? -14 : -9), 'rayon', teal, 11.5),
    circle(o.x, o.y, 3.5, ink),
    label(o.x, o.y + 19, figure.center),
    circle(m.x, m.y, 6, amber),
    label(m.x + 12, m.y - 6, figure.point),
  );
  if (readout) shapes.push(label(180, 266, circleMeasures(state, figure, diameter)));
  return svg(readout ? 280 : 250, shapes);
}

const A = { x: -2, y: 0 }, B = { x: 2, y: 0 };
const scale = 44, baseY = 216;
export const trianglePixel = (p: Pt) => ({ x: 180 + scale * p.x, y: baseY - scale * p.y });
export const triangleExamples = {
  Quelconque: { x: 1, y: 2.5 },
  Isocèle: { x: 0, y: 3 },
  Rectangle: { x: -2, y: 3 },
  Équilatéral: { x: 0, y: Math.sqrt(12) },
};
export function trianglePrompt(stage: 'triangle_sides' | 'triangle_angles', at?: 'A' | 'C') {
  return stage === 'triangle_sides' && at === 'C'
    ? 'Touche le bouton « Rectangle » pour voir quel côté fait face à l’angle droit.'
    : prompts[stage];
}

export function rightTriangleVertex(at: 'A' | 'C' = 'A') {
  // This point lies on the circle with diameter AB. Its sides measure 2.4, 3.2 and 4 cm.
  return at === 'C' ? { x: 0.56, y: 1.92 } : triangleExamples.Rectangle;
}

export function triangleDrag(p: Pt, symmetric: boolean): Pt {
  const quarter = (n: number) => Math.round(n * 4) / 4;
  return { x: symmetric ? 0 : clamp(quarter((p.x - 180) / scale), -3, 3), y: clamp(quarter((baseY - p.y) / scale), 0.5, 4.5) };
}

export function triangleState(c: Pt) {
  const sides = { AB: dist(A, B), BC: dist(B, c), CA: dist(c, A) };
  const angles = { A: angleBetween(B, A, c)!, B: angleBetween(c, B, A)!, C: angleBetween(A, c, B)! };
  const equal = (a: number, b: number) => Math.abs(a - b) < 1e-7;
  const equilateral = equal(sides.AB, sides.BC) && equal(sides.BC, sides.CA);
  const isosceles = equal(sides.AB, sides.BC) || equal(sides.BC, sides.CA) || equal(sides.CA, sides.AB);
  const right = Object.values(angles).some((v) => equal(v, 90));
  const name = equilateral
    ? 'équilatéral'
    : [right && 'rectangle', isosceles && 'isocèle'].filter(Boolean).join(' et ') || 'quelconque';
  return { c, sides, angles, name };
}

export function describeTriangleKind(name: string): string {
  switch (name) {
    case 'équilatéral':
      return 'Triangle équilatéral : les 3 côtés ont la même longueur et les 3 angles valent 60°.';
    case 'rectangle et isocèle':
      return 'Triangle rectangle et isocèle : 1 angle droit (90°) et 2 côtés de même longueur.';
    case 'rectangle':
      return 'Triangle rectangle : 1 angle droit (90°).';
    case 'isocèle':
      return 'Triangle isocèle : 2 côtés de même longueur.';
    default:
      return 'Triangle quelconque : les 3 côtés ont des longueurs différentes.';
  }
}

export function drawTriangle(
  { c, sides, angles }: ReturnType<typeof triangleState>,
  showAngles: boolean | 'with-readout',
  focus?: number,
) {
  const vertices = [A, B, c].map(trianglePixel);
  const centroid = {
    x: (vertices[0].x + vertices[1].x + vertices[2].x) / 3,
    y: (vertices[0].y + vertices[1].y + vertices[2].y) / 3,
  };
  const shapes = [`<polygon points="${vertices.map(p => p.x + ',' + p.y).join(' ')}" fill="#eff3e8"/>`];
  const angleValues = [angles.A, angles.B, angles.C];
  const sideValues = [sides.AB, sides.BC, sides.CA];

  vertices.forEach((p, index) => {
    const next = vertices[(index + 1) % 3], prev = vertices[(index + 2) % 3];
    const selected = index === focus;
    const edgeColor = selected && !showAngles ? '#95501e' : ink;
    shapes.push(`<path d="M${p.x} ${p.y} L${next.x} ${next.y}" stroke="${edgeColor}" stroke-width="${selected && !showAngles ? 4 : 2.5}" stroke-linecap="round"/>`);
    const right = Math.abs(angleValues[index] - 90) < 1e-7;
    if (right || showAngles) {
      const edge = (q: Pt) => ({ x: (14 * (q.x - p.x)) / dist(p, q), y: (14 * (q.y - p.y)) / dist(p, q) });
      const u = edge(next), v = edge(prev);
      const middle = right ? `L ${p.x + u.x + v.x} ${p.y + u.y + v.y} L` : 'A 14 14 0 0 0';
      shapes.push(
        `<path d="M ${p.x} ${p.y} L ${p.x + u.x} ${p.y + u.y} ${middle} ${p.x + v.x} ${p.y + v.y} Z" fill="${selected && showAngles ? '#ffd777' : right ? '#d7efec' : 'none'}" stroke="${selected && showAngles ? '#95501e' : teal}" stroke-width="2"/>`,
      );
    }
    if (!showAngles) {
      const mx = (p.x + next.x) / 2, my = (p.y + next.y) / 2;
      if (sideValues.some((len, j) => j !== index && Math.abs(len - sideValues[index]) < 1e-7)) {
        const length = dist(p, next);
        const dx = (next.y - p.y) * 5 / length, dy = (p.x - next.x) * 5 / length;
        shapes.push(line(mx - dx, my - dy, mx + dx, my + dy, edgeColor));
      }
      if (focus !== undefined && !selected) return;
      const outLen = Math.hypot(mx - centroid.x, my - centroid.y) || 1;
      const ox = mx + ((mx - centroid.x) / outLen) * 18;
      const oy = my + ((my - centroid.y) / outLen) * 15;
      shapes.push(selected
        ? pillBadge(clamp(ox, 48, 312), clamp(oy + 4, 18, 242), ['AB', 'BC', 'CA'][index] + ' · ' + formatLength(sideValues[index]), '#fff2d6', '#bc894d')
        : noteLabel(clamp(ox, 36, 324), clamp(oy + 4, 18, 242), formatLength(sideValues[index]), teal, 11.5));
    }
  });

  vertices.forEach((p, i) => {
    shapes.push(
      circle(p.x, p.y, i === 2 ? 6 : 3.5, i === 2 ? amber : ink),
      label(p.x + (i === 2 ? 13 : i === 0 ? -12 : 12), p.y + (i === 2 ? -7 : 18), ['A', 'B', 'C'][i]),
    );
    if (showAngles && focus === i) {
      const dx = i === 0 || (i === 2 && p.x >= 90) ? -50 : 50;
      shapes.push(pillBadge(p.x + dx, p.y - 2, ['A', 'B', 'C'][i] + ' · ' + formatDeg(angleValues[i]), '#fff2d6', '#bc894d'));
    } else if (showAngles && focus === undefined) {
      const inLen = Math.hypot(centroid.x - p.x, centroid.y - p.y) || 1;
      const ax = p.x + ((centroid.x - p.x) / inLen) * 29;
      const ay = p.y + ((centroid.y - p.y) / inLen) * 26;
      shapes.push(noteLabel(ax, ay + 4, formatDeg(angleValues[i]), teal, 11.5));
    }
  });

  if (showAngles === 'with-readout') {
    shapes.push(label(180, 266, angleText(angles)));
    return svg(280, shapes);
  }
  return svg(250, shapes);
}

export const sideText = (s: ReturnType<typeof triangleState>['sides']) =>
  Object.entries(s)
    .map(([k, v]) => `${k} = ${formatLength(v)}`)
    .join(' · ');
export const angleText = (s: ReturnType<typeof triangleState>['angles']) =>
  Object.entries(s)
    .map(([k, v]) => `${k} = ${formatDeg(v)}`)
    .join(' · ');
