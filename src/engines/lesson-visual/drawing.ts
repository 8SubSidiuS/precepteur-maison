import { formatLength } from '../geometry/measure';
import type { CircuitVisual, GeometryVisual } from './recipe';
import { isLamp } from './circuit-components';
import type { circuitState, geometryState } from './simulation';

// SVG labels may contain text supplied by a lesson author.
const paper = '#fffbf2', ink = '#21394a', teal = '#136f70', softInk = '#425b6d';

export const escapeSvg = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export const line = (x: number, y: number, x2: number, y2: number, color = ink) =>
  `<line x1="${x}" y1="${y}" x2="${x2}" y2="${y2}" stroke="${color}" stroke-width="2.5"/>`;
export const circle = (x: number, y: number, r: number, fill: string) =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" stroke="${ink}" stroke-width="2"/>`;
export const label = (x: number, y: number, value: string) =>
  `<text x="${x}" y="${y}" text-anchor="middle" fill="${ink}" font-family="sans-serif" font-size="14" font-weight="600">${escapeSvg(value)}</text>`;
export const noteLabel = (x: number, y: number, value: string, color = softInk, size = 11.5) =>
  `<text x="${x}" y="${y}" text-anchor="middle" fill="${color}" font-family="sans-serif" font-size="${size}" font-weight="600">${escapeSvg(value)}</text>`;

export function pillBadge(x: number, y: number, value: string, bg = '#eef5f4', border = '#9dc0bf', color = ink) {
  const width = Math.min(352, Math.max(44, Math.round(value.length * 7.6 + 18)));
  const cx = Math.min(356 - width / 2, Math.max(width / 2 + 4, x));
  return `<rect x="${cx - width / 2}" y="${y - 13}" width="${width}" height="19" rx="6" fill="${bg}" stroke="${border}" stroke-width="1.2"/>` +
    `<text x="${cx}" y="${y + 1}" text-anchor="middle" fill="${color}" font-family="sans-serif" font-size="11.5" font-weight="600">${escapeSvg(value)}</text>`;
}

export function wireArrow(x: number, y: number, dir: 1 | -1 = 1, color = teal) {
  const tip = x + 5 * dir, base = x - 4 * dir;
  return `<path d="M ${base} ${y - 4.5} L ${tip} ${y} L ${base} ${y + 4.5} Z" fill="${color}"/>`;
}

// Wires join the outer rim; the switch blade ends at the right contact when closed.
export const contactRadius = 3;
export function switchSymbol(x: number, y: number, halfWidth: number, open: boolean) {
  return [
    line(x - halfWidth, y, x + halfWidth, open ? y - halfWidth : y),
    circle(x - halfWidth, y, contactRadius, paper),
    circle(x + halfWidth, y, contactRadius, paper),
  ];
}
export function svg(height: number, content: string[]) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="360" height="${height}" viewBox="0 0 360 ${height}"><rect width="360" height="${height}" rx="12" fill="${paper}"/>${content.join('')}</svg>`;
}

export function circuitDrawing(recipe: CircuitVisual, state: ReturnType<typeof circuitState>) {
  const left = 24, right = 336, batteryY = 40;
  const lastY = 112 + 74 * (recipe.branches.length - 1);
  const anyClosed = recipe.branches.some(branch => branch.every(id => !state.open.includes(id)));
  const shapes = [
    noteLabel(180, 16, 'Pile (générateur)', ink, 12),
    line(left, batteryY, 174, batteryY),
    line(174, 22, 174, 58),
    line(185, 30, 185, 50),
    line(185, batteryY, right, batteryY),
    label(157, 33, '+'),
    label(202, 33, '−'),
    line(left, batteryY, left, lastY),
    line(right, batteryY, right, lastY),
  ];
  if (anyClosed) {
    shapes.push(
      wireArrow(96, batteryY, -1),
      noteLabel(96, batteryY - 8, 'courant', teal, 11),
      wireArrow(264, batteryY, -1),
    );
  }
  recipe.branches.forEach((branch, i) => {
    const y = 112 + i * 74;
    const closed = branch.every(id => !state.open.includes(id));
    const compact = branch.length >= 3;
    let from = left;
    for (const [j, id] of branch.entries()) {
      const x = left + (right - left) * (j + 1) / (branch.length + 1);
      const wireOffset = isLamp(id) ? 17 : 17 + contactRadius;
      shapes.push(line(from, y, x - wireOffset, y));
      if (closed && j === 0 && x - wireOffset - from >= 22) {
        shapes.push(wireArrow((from + x - wireOffset) / 2, y, 1));
      }
      shapes.push(label(x, y + 30, id));
      if (isLamp(id)) {
        const loose = state.open.includes(id);
        const cy = loose ? y - 15 : y;
        const lit = state.lamps[id];
        shapes.push(circle(x, cy, 13, lit ? '#ffd553' : paper), line(x - 9, cy - 9, x + 9, cy + 9), line(x - 9, cy + 9, x + 9, cy - 9));
        if (!loose) shapes.push(line(x - 17, y, x - 13, y), line(x + 13, y, x + 17, y));
        if (lit) shapes.push(line(x, y - 18, x, y - 23), line(x - 13, y - 13, x - 17, y - 18), line(x + 13, y - 13, x + 17, y - 18));
        const role = loose ? 'dévissée' : compact ? 'lampe' : lit ? 'lampe allumée' : 'lampe éteinte';
        shapes.push(noteLabel(x, y + 44, role, loose ? '#9b4122' : softInk, 11));
      } else {
        const isOpen = state.open.includes(id);
        shapes.push(...switchSymbol(x, y, 17, isOpen));
        shapes.push(
          noteLabel(
            x,
            y + 44,
            isOpen ? (compact ? 'ouvert' : 'ouvert (coupé)') : compact ? 'fermé' : 'fermé (passe)',
            isOpen ? '#9b4122' : teal,
            11,
          ),
        );
      }
      from = x + wireOffset;
    }
    shapes.push(line(from, y, right, y));
    if (closed && right - from >= 22) {
      shapes.push(wireArrow((from + right) / 2, y, 1));
    }
    if (i < recipe.branches.length - 1) shapes.push(circle(left, y, 3, ink), circle(right, y, 3, ink));
  });
  const pathSummary = recipe.branches.length === 1
    ? '1 seul chemin : montage en série'
    : `${recipe.branches.length} chemins séparés : montage en dérivation`;
  shapes.push(pillBadge(180, lastY + 62, pathSummary));
  return svg(lastY + 80, shapes);
}

export const GEOMETRY_HEIGHT = 278;
export const geometryAxis = { x: 180, y: 138, pixelsPerCm: 20 };
export function geometryDrawing(recipe: GeometryVisual, state: ReturnType<typeof geometryState>) {
  const { x, y, pixelsPerCm } = geometryAxis;
  const dx = recipe.length_cm * pixelsPerCm / 2, my = y - state.offset_cm * pixelsPerCm;
  const leftMidX = (x - dx + x) / 2, rightMidX = (x + dx + x) / 2, midY = (y + my) / 2;
  const showSideBadges = Math.abs(state.offset_cm) >= 1;
  const shapes = [
    pillBadge(180, 17, 'Médiatrice : au milieu et à angle droit'),
    line(x, 30, x, 248, teal),
    `<rect x="${x}" y="${y - 11}" width="11" height="11" fill="#d7efec" stroke="${teal}" stroke-width="1.8"/>`,
    line(x - dx, y, x, my, teal),
    line(x + dx, y, x, my, teal),
    line(x - dx, y, x + dx, y),
    line(x - dx / 2 - 2, y + 5, x - dx / 2 + 2, y - 5),
    line(x - dx / 2 + 2, y + 5, x - dx / 2 + 6, y - 5),
    line(x + dx / 2 - 6, y + 5, x + dx / 2 - 2, y - 5),
    line(x + dx / 2 - 2, y + 5, x + dx / 2 + 2, y - 5),
    circle(x - dx, y, 3.5, ink),
    circle(x + dx, y, 3.5, ink),
    circle(x, y, 3.5, ink),
    label(x - dx - 10, y + 19, 'A'),
    label(x + dx + 10, y + 19, 'B'),
    state.offset_cm === 0 ? noteLabel(x, y + 39, 'M et I (milieu)', ink, 11.5)
      : noteLabel(x - 16, y + 19, 'I (milieu)', ink, 11.5),
    circle(x, my, 5.5, '#ffd553'),
    state.offset_cm === 0 ? '' : label(x + 15, my - 7, 'M'),
  ];
  if (showSideBadges) {
    shapes.push(
      pillBadge(Math.max(54, leftMidX - 28), midY - 4, `MA = ${formatLength(state.ma_cm)}`, '#fffdf7', '#9dc0bf', teal),
      pillBadge(Math.min(306, rightMidX + 28), midY - 4, `MB = ${formatLength(state.mb_cm)}`, '#fffdf7', '#9dc0bf', teal),
    );
  }
  shapes.push(label(x, 268, `Segment [AB] = ${formatLength(recipe.length_cm)}`));
  return svg(GEOMETRY_HEIGHT, shapes);
}
