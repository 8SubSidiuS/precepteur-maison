import { typeset } from './text';
import { chartNumber, withUnit, type ChartReading } from './chart-reading';
import { circle, label, line, svg } from '../drawing';
import type { ActivityOf, MapSymbol, StudyChart, StudyMap } from './schema';
import { mapFrame, mapMarkers, mapReadings } from './map-reading';
import paths from './map-paths.json';

export const french = (n: number) => n.toLocaleString('fr-FR', { maximumFractionDigits: 3 });

const escapeXml = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const smallLabel = (x: number, y: number, value: string, fill = '#0f2a43') =>
  `<text x="${x}" y="${y}" text-anchor="middle" fill="${fill}" font-family="sans-serif" font-size="11.5" font-weight="700">${escapeXml(value)}</text>`;

function wrapRows(entry: string) {
  const wrapped: string[] = [];
  let row = '';
  for (const word of typeset(entry).trim().split(/ +/)) {
    if (row && row.length + word.length + 1 > 38) {
      wrapped.push(row);
      row = '';
    }
    row += (row ? ' ' : '') + word;
  }
  return [...wrapped, row];
}

export function textPanel(lines: string[]) {
  const rows = lines.flatMap(wrapRows);
  return svg(
    Math.max(60, rows.length * 23 + 24),
    rows.map((s, i) => label(180, 25 + 23 * i, s))
  );
}

type PlaceActivity = ActivityOf<'map' | 'diagram'>;
export function markers(a: PlaceActivity) {
  if (a.type === 'diagram') return a.zones.map((z) => ({ ...z, x: 12 + 3.36 * z.x, y: 12 + 1.96 * z.y }));
  return mapMarkers(a);
}

type Bounds = { left: number; top: number; right: number; bottom: number };
type Box = Bounds & { cx: number; cy: number };
const overlapArea = (a: Bounds, b: Bounds) =>
  Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) *
  Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));

function placeSolvedBadge(
  px: number,
  py: number,
  text: string,
  allPins: readonly { x: number; y: number }[],
  placedBoxes: readonly Box[],
  symbols: readonly Bounds[]
): Box {
  const w = Math.min(230, Math.max(40, typeset(text).length * 6.5 + 14));
  const h = 20;
  const clampX = (cx: number) => Math.max(w / 2 + 4, Math.min(356 - w / 2, cx));
  const clampY = (cy: number) => Math.max(h / 2 + 4, Math.min(216 - h / 2, cy));
  const candidates: [number, number][] = [
    [clampX(px), clampY(py - 21)],
    [clampX(px), clampY(py + 21)],
    [clampX(px + w / 2 + 13), clampY(py)],
    [clampX(px - w / 2 - 13), clampY(py)],
  ];
  let best: Box | null = null;
  let bestScore = Infinity;
  for (const [cx, cy] of candidates) {
    const box: Box = { left: cx - w / 2, top: cy - h / 2, right: cx + w / 2, bottom: cy + h / 2, cx, cy };
    let score = Math.hypot(cx - px, cy - py) * 0.25;
    for (const other of placedBoxes) score += overlapArea(box, other) * 10;
    for (const symbol of symbols) score += overlapArea(box, symbol) * 4;
    for (const pin of allPins) {
      const pinBox: Box = {
        left: pin.x - 11,
        top: pin.y - 11,
        right: pin.x + 11,
        bottom: pin.y + 11,
        cx: pin.x,
        cy: pin.y,
      };
      score += overlapArea(box, pinBox) * 8;
    }
    if (score < bestScore) {
      bestScore = score;
      best = box;
    }
  }
  return best!;
}

const colors = { blue: '#5389aa', green: '#81a768', gold: '#e9b35c', pink: '#cd8297', grey: '#a8b0b8' };
function mapMark(x: number, y: number, symbol: MapSymbol = 'circle') {
  const stroke = 'stroke="#173d4c" stroke-width="1.8"';
  switch (symbol) {
    case 'circle': return circle(x, y, 5.5, '#75c482');
    case 'square': return `<rect x="${x - 5.5}" y="${y - 5.5}" width="11" height="11" fill="#77bde3" ${stroke}/>`;
    case 'triangle': return `<polygon points="${x},${y - 7} ${x + 7},${y + 5.5} ${x - 7},${y + 5.5}" fill="#f3bd65" ${stroke}/>`;
    case 'diamond': return `<polygon points="${x},${y - 7} ${x + 7},${y} ${x},${y + 7} ${x - 7},${y}" fill="#d798b8" ${stroke}/>`;
  }
}

export function studyMapDrawing(map: StudyMap, reading = mapReadings(map), { separateFlowKey = false } = {}) {
  // The interactive reader already has the accessible list just below the map.
  const key = separateFlowKey ? { ...reading, flows: undefined } : reading;
  return placeDrawing(map, map.places.map((_, i) => i), undefined, key, map);
}

function flowBadge(x: number, y: number, index: number) {
  return `<circle cx="${x}" cy="${y}" r="8" fill="#943824" stroke="#fffdf7" stroke-width="1.5"/>` +
    smallLabel(x, y + 4, String(index + 1), '#ffffff');
}

export function placeDrawing(a: PlaceActivity, solved: readonly number[], imageHref?: string, reading?: ReturnType<typeof mapReadings>, layers?: StudyMap) {
  const shapes: string[] = [];
  const symbols: Bounds[] = [];
  if (a.type === 'map') {
    // Natural Earth (public domain), 1:50m countries clipped to the four study areas.
    // The ancient Mediterranean uses coastlines only. Projection matches markers().
    const frame = mapFrame(a.base);
    shapes.push(
      `<rect x="${frame.left}" y="${frame.top}" width="${frame.width}" height="${frame.height}" fill="#d4eafa" stroke="#607986" stroke-width="1"/>`,
      '<path fill-rule="evenodd" d="' + paths[a.base] + '" fill="#e9dfbe" stroke="#756f5c" stroke-width=".65"/>'
    );
    layers?.regions?.forEach((r,i)=>{
      const points=r.boundary.map(([lon,lat])=>[frame.left+(lon-frame.west)*frame.xScale,frame.top+(frame.north-lat)*frame.yScale]);
      const pattern='region-'+i;
      shapes.push('<defs><pattern id="'+pattern+'" width="'+(5+i*2)+'" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate('+(35+i*25)+')"><path d="M0 0 V8" stroke="#4d3383" stroke-width="2"/></pattern></defs>',
        '<polygon points="'+points.map(p=>p.join(',')).join(' ')+'" fill="url(#'+pattern+')" stroke="#513376"/>',
        label(points[0][0],points[0][1],String.fromCharCode(65+i)));
    });
    if (layers?.flows?.length) {
      const pins = mapMarkers(layers);
      const badges: string[] = [];
      shapes.push('<defs><marker id="flow-tip" markerWidth="5" markerHeight="5" refX="5" refY="2.5" orient="auto"><path d="M0,0 L5,2.5 L0,5Z" fill="#943824"/></marker></defs>');
      layers.flows.forEach((flow, i) => {
        const from = pins.find(p => p.label === flow.from)!, to = pins.find(p => p.label === flow.to)!;
        const distance = Math.hypot(to.x - from.x, to.y - from.y);
        if (!distance) return;
        const ux = (to.x - from.x) / distance, uy = (to.y - from.y) / distance;
        const gap = Math.min(9, distance / 4);
        const x2 = to.x - gap * ux, y2 = to.y - gap * uy;
        const shaft = `x1="${from.x + gap * ux}" y1="${from.y + gap * uy}" x2="${x2}" y2="${y2}"`;
        shapes.push(`<line ${shaft} stroke="#fffdf7" stroke-width="4.5"/>`,
          `<line ${shaft} stroke="#943824" stroke-width="2.5" marker-end="url(#flow-tip)"/>`);
        const x = Math.max(10, Math.min(350, (from.x + to.x) / 2 + 13 * uy));
        const y = Math.max(10, Math.min(210, (from.y + to.y) / 2 - 13 * ux));
        badges.push(flowBadge(x, y, i));
        // Reserve the arrowhead, badge and shaft when placing the names.
        const protect = (cx: number, cy: number, r: number) =>
          symbols.push({ left: cx - r, top: cy - r, right: cx + r, bottom: cy + r });
        protect(x2 - 6 * ux, y2 - 6 * uy, 10);
        protect(x, y, 10);
        for (let d = gap; d < distance - gap; d += 8) protect(from.x + ux * d, from.y + uy * d, 4);
      });
      shapes.push(...badges);
    }
  } else {
    const arrowColors = new Set(a.shapes.filter(shape => shape.form === 'arrow').map(shape => shape.color));
    for (const color of arrowColors) {
      shapes.push(`<defs><marker id="tip-${color}" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto"><path d="M0 0L6 3L0 6Z" fill="${colors[color]}"/></marker></defs>`);
    }
    for (const s of a.shapes) {
      const x = 12 + 3.36 * s.x,
        y = 12 + 1.96 * s.y,
        ex = 12 + 3.36 * s.end_x,
        ey = 12 + 1.96 * s.end_y;
      const w = Math.abs(ex - x),
        h = Math.abs(ey - y),
        fill = colors[s.color];
      // Une étiquette peut longer une grande forme, mais doit laisser son centre visible.
      // Pour une flèche, garder aussi sa pointe et une partie de son trait.
      const centerX = (x + ex) / 2, centerY = (y + ey) / 2;
      const halfWidth = Math.min(16, Math.max(2, w / 2));
      const halfHeight = Math.min(12, Math.max(2, h / 2));
      symbols.push({ left: centerX - halfWidth, right: centerX + halfWidth, top: centerY - halfHeight, bottom: centerY + halfHeight });
      if (s.form === 'arrow') symbols.push({ left: ex - 8, right: ex + 8, top: ey - 8, bottom: ey + 8 });
      if (s.form === 'lamp' || s.form === 'motor' || s.form === 'resistor') {
        const cx = (x + ex) / 2,
          cy = (y + ey) / 2,
          r = Math.min(w / 3, h / 2),
          half = s.form === 'resistor' ? r * 1.2 : r;
        shapes.push(line(Math.min(x, ex), cy, cx - half, cy), line(cx + half, cy, Math.max(x, ex), cy));
        if (s.form === 'resistor')
          shapes.push(
            '<rect x="' +
              (cx - half) +
              '" y="' +
              (cy - r * 0.62) +
              '" width="' +
              2 * half +
              '" height="' +
              1.24 * r +
              '" fill="#fffaf0" stroke="#21394a" stroke-width="2"/>',
            label(cx, cy + 5, 'R')
          );
        else {
          shapes.push(circle(cx, cy, r, '#fffaf0'));
          if (s.form === 'motor') shapes.push(label(cx, cy + 5, 'M'));
          else {
            const d = r / Math.sqrt(2);
            shapes.push(line(cx - d, cy - d, cx + d, cy + d), line(cx - d, cy + d, cx + d, cy - d));
          }
        }
      } else if (s.form === 'ellipse')
        shapes.push(
          '<ellipse cx="' +
            (x + ex) / 2 +
            '" cy="' +
            (y + ey) / 2 +
            '" rx="' +
            w / 2 +
            '" ry="' +
            h / 2 +
            '" fill="' +
            fill +
            '" stroke="#394a52"/>'
        );
      else if (s.form === 'box')
        shapes.push(
          '<rect x="' +
            Math.min(x, ex) +
            '" y="' +
            Math.min(y, ey) +
            '" width="' +
            w +
            '" height="' +
            h +
            '" fill="' +
            fill +
            '" stroke="#394a52"/>'
        );
      else
        shapes.push(
          '<line x1="' +
            x +
            '" y1="' +
            y +
            '" x2="' +
            ex +
            '" y2="' +
            ey +
            '" stroke="' +
            fill +
            '" stroke-width="3" ' +
            (s.form === 'arrow' ? `marker-end="url(#tip-${s.color})"` : '') +
            '/>'
        );
    }
  }

  const pins = markers(a);
  const placedBoxes: Box[] = [];
  pins.forEach((p, i) => {
    if (!solved.includes(i)) {
      shapes.push(circle(p.x, p.y, 11, '#fffaf0'), label(p.x, p.y + 5, String(i + 1)));
    } else if (!reading) {
      shapes.push(circle(p.x, p.y, 6, '#75c482'));
    }
  });
  pins.forEach((p, i) => {
    if (!solved.includes(i)) return;
    const text = typeset(p.label);
    const box = placeSolvedBadge(p.x, p.y, text, pins, placedBoxes, symbols);
    placedBoxes.push(box);
    shapes.push(
      `<line x1="${p.x}" y1="${p.y}" x2="${box.cx}" y2="${box.cy}" stroke="#1c7360" stroke-width="1.6"/>`,
      ...(!reading ? [circle(p.x, p.y, 5.5, '#75c482')] : []),
      `<rect x="${box.left}" y="${box.top}" width="${box.right - box.left}" height="${box.bottom - box.top}" rx="6" fill="#fffdf7" fill-opacity="0.95" stroke="#1c7360" stroke-width="1.6"/>`,
      smallLabel(box.cx, box.cy + 4, text)
    );
  });

  if (a.type === 'diagram' && a.image) {
    const image = imageHref ? '<image width="360" height="220" href="' + imageHref + '"/>' : '';
    return (
      '<svg xmlns="http://www.w3.org/2000/svg" width="360" height="220" viewBox="0 0 360 220">' +
      image +
      shapes.join('') +
      '</svg>'
    );
  }
  if (!reading) return svg(220, shapes);
  pins.forEach((pin, i) => shapes.push(mapMark(pin.x, pin.y, reading.legend[i].symbol)));
  shapes.push(
    '<path d="M18 245v-17m-5 6 5-6 5 6" fill="none" stroke="#173d4c" stroke-width="2"/>',
    '<text x="30" y="242" fill="#173d4c" font-family="sans-serif" font-size="13" font-weight="700">Nord</text>',
    smallLabel(238, 242, reading.area),
  );
  if (reading.symbols.length) {
    shapes.push('<text x="12" y="265" fill="#173d4c" font-family="sans-serif" font-size="13" font-weight="700">Légende</text>');
    reading.symbols.forEach(({ symbol, meaning }, i) => {
      const y = 282 + i * 22;
      const fit = meaning.length * 8 > 314 ? ' textLength="314" lengthAdjust="spacingAndGlyphs"' : '';
      shapes.push(mapMark(20, y, symbol),
        `<text x="36" y="${y + 5}" fill="#173d4c" font-family="sans-serif" font-size="13"${fit}>${escapeXml(meaning)}</text>`);
    });
  }
  let bottom = reading.symbols.length ? 274 + 22 * reading.symbols.length : 254;
  if (reading.flows?.length) {
    shapes.push(`<text x="12" y="${bottom + 11}" fill="#173d4c" font-family="sans-serif" font-size="13" font-weight="700">Trajets</text>`);
    bottom += 28;
    reading.flows.forEach((entry, i) => {
      shapes.push(flowBadge(20, bottom, i));
      for (const row of wrapRows(entry.replace(/^\d+\. /u, ''))) {
        const fit = row.length * 8 > 314 ? ' textLength="314" lengthAdjust="spacingAndGlyphs"' : '';
        shapes.push(`<text x="36" y="${bottom + 5}" fill="#173d4c" font-family="sans-serif" font-size="13"${fit}>${escapeXml(row)}</text>`);
        bottom += 20;
      }
      bottom += 3;
    });
  }
  return svg(bottom, shapes);
}

export function chartScale(a: Pick<StudyChart, 'data'>) {
  const low = Math.min(0, ...a.data.map((p) => p.y)),
    high = Math.max(0, ...a.data.map((p) => p.y));
  const rough = (high - low || 1) / 6 || Number.MIN_VALUE,
    power = 10 ** Math.floor(Math.log10(rough)) || Number.MIN_VALUE;
  const step = ([1, 2, 5, 10].find((v) => v * power >= rough) ?? 10) * power;
  const bottom = Math.floor(low / step),
    top = Math.max(bottom + 1, Math.ceil(high / step));
  const min = bottom * step,
    max = top * step;
  const first = a.data[0].x,
    last = a.data[a.data.length - 1].x;
  return {
    min,
    max,
    step,
    ticks: Array.from({ length: top - bottom + 1 }, (_, i) => (bottom + i) * step),
    x: (v: number) => 56 + (262 * (v - first)) / (last - first),
    y: (v: number) => 169 - (129 * (v - min)) / (max - min),
    valueAt: (y: number) => min + ((169 - y) * (max - min)) / 129,
  };
}

export const chartHeight = 248;
// Keep long axis names and signed ticks inside the fixed viewBox used for both SVG and PNG.
function chartLabel(x: number, y: number, value: string, width: number) {
  const text = label(x, y, value);
  return value.length * 9 <= width ? text : text.replace('<text ', `<text textLength="${width}" lengthAdjust="spacingAndGlyphs" `);
}

export function chartDrawing(a: ActivityOf<'chart'> | StudyChart, showTarget = true, cursor: number | null | ChartReading = null, readAxis: 'x' | 'y' = 'y') {
  const target = 'target' in a ? a.target : undefined;
  // The workshop checks the exact measurement, including decimals beyond the third.
  const format = chartNumber;
  const { x: X, y: Y, ticks, step } = chartScale(a);
  const xs = a.data.map((p) => p.x),
    ys = a.data.map((p) => p.y);
  const selection = typeof cursor === 'object' ? cursor : null;
  const focused = typeof cursor === 'number' && (showTarget || cursor !== target) ? a.data[cursor] : undefined;
  const points = selection?.matches ?? (focused ? [focused] : []);
  const point = points[0];
  const toPlace = !showTarget && target !== undefined && !point ? a.data[target] : undefined;
  const readingY = point && readAxis === 'y' ? Y(point.y) : null;
  const title = withUnit(a.y_label, a.unit);
  const shapes = [chartLabel(180, 237, withUnit(a.x_label, 'x_unit' in a ? a.x_unit : ''), 340)];
  // Keep the requested height beside the axis title so it never replaces a nearby tick.
  if (toPlace) {
    const value = format(toPlace.y);
    const width = Math.min(120, Math.max(40, value.length * 9 + 12));
    const textWidth = Math.min(330 - width, title.length * 9);
    const left = (350 - width - textWidth) / 2;
    const x = left + textWidth + 10;
    shapes.push(chartLabel(left + textWidth / 2, 20, title, textWidth),
      `<rect x="${x}" y="4" width="${width}" height="22" rx="5" fill="#ffedc5" stroke="#984c21"/>`,
      chartLabel(x + width / 2, 20, value, width - 8));
  } else shapes.push(chartLabel(180, 19, title, 340));
  ticks.forEach((v, i) => {
    if (i)
      for (let k = 1; k < 5; k++)
        shapes.push(line(50, Y(v - (step * k) / 5), 54, Y(v - (step * k) / 5), '#536e73'));
    shapes.push(line(52, Y(v), 328, Y(v), '#c2c9c4'));
    if (readingY === null || Math.abs(Y(v) - readingY) > 16) shapes.push(chartLabel(26, Y(v) + 4, format(Number(v.toPrecision(14))), 46));
  });
  shapes.push(line(54, 36, 54, 170), line(54, Y(0), 328, Y(0)));
  const hour = !('x_unit' in a) && /^heures?$/i.test(a.x_label);
  const xText = (v: number) => format(v) + (hour ? ' h' : '');
  // Two rows keep the focus point readable even for tightly spaced abscissae.
  const rows: number[][] = [[], []];
  const priority = new Set([...points.map(p => xs.indexOf(p.x)), ...(target === undefined ? [] : [target]), ...a.data.keys()]);
  for (const i of priority) {
    const x = X(xs[i]),
      half = xText(xs[i]).length * 4 + 3;
    const row = rows.findIndex(
      (used) => !used.some((j) => Math.abs(x - X(xs[j])) < half + xText(xs[j]).length * 4 + 3)
    );
    shapes.push(line(x, 40, x, 170, '#dde1d9'), line(x, 169, x, 176));
    if (row >= 0) {
      rows[row].push(i);
      const width = Math.min(2 * Math.min(x - 3, 357 - x), 9 * xText(xs[i]).length);
      const baseline = 193 + 18 * row;
      if (i === target && !point) {
        shapes.push(`<rect x="${x - width / 2 - 2}" y="${baseline - 13}" width="${width + 4}" height="17" rx="4" fill="#ffedc5" stroke="#984c21"/>`);
      }
      shapes.push(chartLabel(x, baseline, xText(xs[i]), width));
    }
  }
  a.data.forEach((p, i) => {
    if (!showTarget && target === i) return;
    if (a.style === 'bars')
      shapes.push(
        '<rect x="' +
          (X(p.x) - 8) +
          '" y="' +
          Math.min(Y(p.y), Y(0)) +
          '" width="16" height="' +
          Math.max(1, Math.abs(Y(p.y) - Y(0))) +
          '" rx="2" fill="#247573"/>'
      );
    else if (i && (showTarget || i - 1 !== target))
      shapes.push(line(X(xs[i - 1]), Y(ys[i - 1]), X(p.x), Y(p.y), '#247573'));
    shapes.push(circle(X(p.x), Y(p.y), 4.5, '#e8bf62'));
  });
  if (point) {
    const y = Y(point.y);
    const inverse = selection?.axis === 'y';
    const guide = (path: string, draw: boolean) =>
      `<path data-reading-guide="true" d="${path}" fill="none" stroke="#984c21" stroke-width="2.8" stroke-linecap="round"${selection ? ' stroke-dasharray="4 3"' : draw ? ' pathLength="1" class="lecture-graphique-trait"' : ''}/>`;
    if (readAxis === 'y') {
      const farX = X(points[points.length - 1].x);
      const value = format(point.y);
      shapes.push(
        guide(inverse ? `M54 ${y} H${farX}` : `M${farX} ${y} H54`, true), circle(54, y, 3.5, '#fff0cc'),
        `<rect x="3" y="${y - 10}" width="45" height="20" rx="6" fill="#ffedc5"/>`,
        `<text x="26" y="${y + 4}" fill="#643617" font-size="13" font-weight="700" text-anchor="middle" ${value.length > 5 ? 'textLength="40" lengthAdjust="spacingAndGlyphs"' : ''}>${value}</text>`
      );
    }
    for (const p of points) {
      const x = X(p.x);
      shapes.push(guide(inverse ? `M${x} ${y} V174` : `M${x} 174 V${y}`, readAxis === 'x'),
        circle(x, 174, 3.5, '#fff0cc'), circle(x, y, 6, '#ffc565'));
    }
  }
  return svg(chartHeight, shapes);
}
