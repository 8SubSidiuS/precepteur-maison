import { angleBetween, applyOp, EMPTY_FIGURE, formatDeg, formatLength, type Op } from '@/engines/geometry';
import { labelPlacement } from '@/engines/geometry/label-placement';
import { circle, label, line, svg } from '../drawing';
import type { Pt } from '@/engines/geometry/vec';
import type { ActivityOf } from './schema';

const smallNote = (x: number, y: number, value: string, color = '#4c6170', anchor: 'middle' | 'start' = 'middle') =>
  `<text x="${x}" y="${y}" text-anchor="${anchor}" fill="${color}" font-family="sans-serif" font-size="11" font-weight="600">${value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</text>`;

const unit = 18;
export const geometryPointPixel = (p: Pt) => ({ x: p.x * unit, y: (14 - p.y) * unit });
export const geometryPointCm = (p: Pt) => ({ x: p.x / unit, y: 14 - p.y / unit });

function angleMark(a: Pt, vertex: Pt, b: Pt) {
  const ax = a.x - vertex.x, ay = a.y - vertex.y;
  const bx = b.x - vertex.x, by = b.y - vertex.y;
  const la = Math.hypot(ax, ay), lb = Math.hypot(bx, by);
  const r = Math.min(20, la / 2, lb / 2);
  const ux = r * ax / la, uy = r * ay / la, vx = r * bx / lb, vy = r * by / lb;
  const corner = Math.abs(ax * bx + ay * by) < 1e-8 * la * lb
    ? `L${vertex.x + ux + vx} ${vertex.y + uy + vy} L`
    : `A${r} ${r} 0 0 ${ax * by - ay * bx >= 0 ? 1 : 0} `;
  const mid = Math.atan2(uy + vy, ux + vx);
  return {
    shape: `<path d="M${vertex.x} ${vertex.y} l${ux} ${uy} ${corner}${vertex.x + vx} ${vertex.y + vy} Z" fill="#ffe2a0" stroke="#98501f" stroke-width="2"/>`,
    caption: { x: vertex.x - 15 * Math.cos(mid), y: vertex.y - 15 * Math.sin(mid) + 4 },
  };
}

export function geometrySheet(a: ActivityOf<'geometry'>, observed?: number, highlight?: readonly string[]) {
  let figure = EMPTY_FIGURE;
  const ops: Op[] = [];
  const apply = (op: Op) => {
    const result = applyOp(figure, op);
    if (!result.ok) throw new Error(result.reason);
    figure = result.figure;
    ops.push(op);
    return result.created[0];
  };
  const refs = new Map<string, { id: string }>();
  const positions = new Map(a.points.map((p) => [p.name, p]));
  for (const p of a.points) {
    const id = apply({ t: 'point', x: p.x, y: p.y });
    if (figure.points.find((v) => v.id === id)?.name !== p.name) apply({ t: 'rename', id, name: p.name });
    refs.set(p.name, { id });
  }
  const distance = (u: string, v: string) =>
    Math.hypot(positions.get(u)!.x - positions.get(v)!.x, positions.get(u)!.y - positions.get(v)!.y);
  const shapes: string[] = [],
    readings: { name: string; value: string }[] = [];
  const pixels = new Map(a.points.map(p => [p.name, geometryPointPixel(p)]));
  // Centre a fixed figure in the preview without changing the ruler scale or the worksheet coordinates.
  if (!a.move && !a.circles?.length && observed === undefined) {
    for (const axis of ['x', 'y'] as const) {
      const values = Array.from(pixels.values(), p => p[axis]);
      const offset = ((axis === 'x' ? 360 : 252) - Math.min(...values) - Math.max(...values)) / 2;
      for (const point of pixels.values()) point[axis] += offset;
    }
  }
  const X = (k: string) => pixels.get(k)!.x, Y = (k: string) => pixels.get(k)!.y;

  if (a.move) {
    const { x: mx, y: my } = pixels.get(a.move.name)!;
    shapes.push(
      '<line x1="9" y1="243" x2="351" y2="243" stroke="#9ab0bc" stroke-width="1.5"/>',
      '<polygon points="353,243 346,239 346,247" fill="#9ab0bc"/>',
      '<line x1="9" y1="243" x2="9" y2="9" stroke="#9ab0bc" stroke-width="1.5"/>',
      '<polygon points="9,7 5,14 13,14" fill="#9ab0bc"/>',
      `<line x1="${mx}" y1="${my}" x2="${mx}" y2="243" stroke="#d4a034" stroke-width="1.4" stroke-dasharray="4 3"/>`,
      `<line x1="9" y1="${my}" x2="${mx}" y2="${my}" stroke="#d4a034" stroke-width="1.4" stroke-dasharray="4 3"/>`,
      smallNote(180, 255, 'Gauche ← → Droite (abscisse)', '#4c6170'),
      smallNote(16, 20, '↑ Haut (ordonnée)', '#4c6170', 'start')
    );
  }

  for (const [u, v] of a.segments) {
    apply({ t: 'segment', a: refs.get(u)!, b: refs.get(v)! });
    shapes.push(line(X(u), Y(u), X(v), Y(v)));
  }
  for (const { center, through } of a.circles ?? []) {
    const radius = distance(center, through);
    apply({ t: 'circle', c: refs.get(center)!, r: radius });
    shapes.push(circle(X(center), Y(center), radius * 18, 'none'));
  }
  for (const [u, v] of a.lengths) {
    apply({ t: 'measure', a: refs.get(u)!, b: refs.get(v)! });
    readings.push({ name: u + v, value: formatLength(distance(u, v)) });
  }
  for (const [u, v, w] of a.angles) {
    apply({ t: 'angle', a: refs.get(u)!, v: refs.get(v)!, b: refs.get(w)! });
    readings.push({ name: '∠' + u + v + w, value: formatDeg(angleBetween(positions.get(u)!, positions.get(v)!, positions.get(w)!)!) });
  }
  const names = observed === undefined ? highlight : [...a.lengths, ...a.angles][observed];
  let vertexCaption: Pt | undefined;
  if (names) {
    const corners = names.map(name => pixels.get(name)!);
    const points = corners.map(p => p.x + ',' + p.y).join(' ');
    const mark = corners.length === 3 ? angleMark(corners[0], corners[1], corners[2]) : undefined;
    vertexCaption = mark?.caption;
    shapes.push(`<g data-observation="${names.join('')}" stroke-linejoin="round" stroke-linecap="round">
      <polyline points="${points}" fill="none" stroke="#ffe2a0" stroke-width="8"/>
      <polyline points="${points}" fill="none" stroke="#98501f" stroke-width="2.8"/>
      ${mark?.shape ?? ''}
    </g>`);
  }
  for (const p of a.points) {
    const movable = a.move?.name === p.name;
    const place = labelPlacement(figure, p);
    const caption = p.name === names?.[1] && vertexCaption ? vertexCaption : {
      x: X(p.name) + Math.sign(place.dx) * (p.name.length === 1 ? 11 : 15),
      y: Y(p.name) - Math.sign(place.dy) * 11 + 5,
    };
    shapes.push(
      circle(X(p.name), Y(p.name), movable ? 5.5 : 3.2, movable ? '#ffd553' : '#23465d'),
      label(Math.max(12, Math.min(347, caption.x)), Math.max(14, Math.min(242, caption.y)), p.name)
    );
  }
  shapes.push(line(15, 268, 33, 268), line(15, 264, 15, 272), line(33, 264, 33, 272), label(56, 273, '1 cm'));
  // Published previews carry their measurements in the image. The interactive sheet has a live readout below it.
  const measures = readings.map(({ name, value }) => name + ' = ' + value);
  if (observed === undefined) measures.forEach((s, i) => shapes.push(label(180, 271 + i * 19, s)));
  const height = 282 + (observed === undefined ? measures.length * 19 : 0);
  return { ops, measures, readings, height, drawing: svg(height, shapes) };
}

export function movePoint(a: ActivityOf<'geometry'>, move: NonNullable<ActivityOf<'geometry'>['move']>) {
  return { ...a, points: a.points.map((p) => (p.name === move.name ? move : p)) };
}
