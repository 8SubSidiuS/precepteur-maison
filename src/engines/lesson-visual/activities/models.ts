import { gearNumber, gearReading, turnsLabel } from './gears';
import { circle, label, line, svg } from '../drawing';
import { french } from './figures';
import type { ActivityOf } from './schema';

const escapeXml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const smallText = (
  x: number,
  y: number,
  value: string,
  color = '#21394a',
  anchor: 'middle' | 'start' | 'end' = 'middle'
) =>
  `<text x="${x}" y="${y}" text-anchor="${anchor}" fill="${color}" font-family="sans-serif" font-size="11.5" font-weight="700">${escapeXml(value)}</text>`;

const frenchShort = (n: number) => n.toLocaleString('fr-FR', { maximumFractionDigits: 1 });

export function formatGearTurns(turns: number) {
  const abs = Math.abs(turns);
  if (abs === 0) return '0 tour (à l’arrêt)';
  if (Math.abs(abs - 0.5) < 1e-6) return 'un demi-tour dans l’autre sens';
  if (Math.abs(abs - 0.25) < 1e-6) return 'un quart de tour dans l’autre sens';
  if (Math.abs(abs - 0.75) < 1e-6) return 'trois quarts de tour dans l’autre sens';
  if (Math.abs(abs - 1) < 1e-6) return '1 tour complet dans l’autre sens';
  return turnsLabel(abs) + ' dans l’autre sens';
}

function gearPath(cx: number, cy: number, pitchR: number, teeth: number, phaseRad: number, fill: string) {
  const pitch = 2 * Math.PI * pitchR / teeth;
  const inner = pitchR - 0.22 * pitch;
  const outer = pitchR + 0.17 * pitch;
  const step = (2 * Math.PI) / teeth;
  const pts: string[] = [];
  for (let i = 0; i < teeth; i++) {
    const base = phaseRad + i * step;
    const a0 = base - step * 0.31;
    const a1 = base - step * 0.145;
    const a2 = base + step * 0.145;
    const a3 = base + step * 0.31;
    const pt = (r: number, a: number) => `${(cx + r * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a)).toFixed(1)}`;
    pts.push(pt(inner, a0), pt(outer, a1), pt(outer, a2), pt(inner, a3));
  }
  return `<polygon points="${pts.join(' ')}" fill="${fill}" stroke="#21394a" stroke-width="1.15" stroke-linejoin="round"/>`;
}

function rotationArrow(cx: number, cy: number, r: number, clockwise: boolean, color: string) {
  const rad = r + 10;
  const arc = r < 25 ? 28 : 40;
  const start = ((-90 - arc) * Math.PI) / 180;
  const end = ((-90 + arc) * Math.PI) / 180;
  const [aFrom, aTo] = clockwise ? [start, end] : [end, start];
  const x1 = cx + rad * Math.cos(aFrom);
  const y1 = cy + rad * Math.sin(aFrom);
  const x2 = cx + rad * Math.cos(aTo);
  const y2 = cy + rad * Math.sin(aTo);
  const sweep = clockwise ? 1 : 0;
  const tangent = aTo + (clockwise ? Math.PI / 2 : -Math.PI / 2);
  const back1 = tangent + Math.PI * 0.82;
  const back2 = tangent - Math.PI * 0.82;
  const head = `${x2.toFixed(1)},${y2.toFixed(1)} ${(x2 + 7 * Math.cos(back1)).toFixed(1)},${(y2 + 7 * Math.sin(back1)).toFixed(1)} ${(x2 + 7 * Math.cos(back2)).toFixed(1)},${(y2 + 7 * Math.sin(back2)).toFixed(1)}`;
  return (
    `<path d="M${x1.toFixed(1)},${y1.toFixed(1)} A${rad.toFixed(1)},${rad.toFixed(1)} 0 0 ${sweep} ${x2.toFixed(1)},${y2.toFixed(1)}" fill="none" stroke="${color}" stroke-width="2.2"/>` +
    `<polygon points="${head}" fill="${color}"/>`
  );
}

export function gearDrawing(a: ActivityOf<'simulation'>, input: number, hideResult = false, position = input) {
  const { output, teeth, factor } = gearReading(a, input);
  const gold = '#8a5107', blue = '#195d94', cy = 115;
  const shapes: string[] = [];
  if (teeth) {
    const { driver, driven } = teeth;
    const pitch = Math.min(118 / (driver + driven), 69 / Math.max(driver, driven));
    const r1 = pitch * driver, r2 = pitch * driven;
    const cx1 = 180 - r2, cx2 = 180 + r1;
    const first = 2 * Math.PI * position, second = -first * driver / driven;
    const spoke = (cx: number, r: number, angle: number, dotFill: string) => {
      const length = r * 0.66;
      const x = cx + length * Math.sin(angle), y = cy - length * Math.cos(angle);
      const dot = Math.min(3.5, r * 0.22);
      return line(cx, cy, x, y) + circle(x, y, dot, dotFill) + circle(cx, cy, dot, '#294854');
    };
    // A tooth at 0 on the driver faces a gap at π on the driven wheel,
    // including when the latter has an odd number of teeth.
    shapes.push(
      gearPath(cx1, cy, r1, driver, first, '#fdf0cf'),
      gearPath(cx2, cy, r2, driven, second + Math.PI + Math.PI / driven, '#abe0d7'),
      spoke(cx1, r1, first, gold), spoke(cx2, r2, second, blue),
      rotationArrow(cx1, cy, r1, true, gold), rotationArrow(cx2, cy, r2, false, blue),
      smallText(86, 19, 'Roue 1 · ' + driver + ' dents', gold),
      smallText(274, 19, 'Roue 2 · ' + driven + ' dents', blue)
    );
  } else {
    // A non-drawable ratio must never look like a different pair of gears.
    shapes.push(smallText(180, 23, 'Sens de rotation · schéma sans les dents'),
      smallText(180, 191, 'Tours de la roue 1 ÷ ' + gearNumber(factor)));
    for (const [cx, turns, color, name] of [[86, position, gold, 'Roue 1'], [274, -position / factor, blue, 'Roue 2']] as const) {
      const angle = 2 * Math.PI * turns;
      shapes.push(circle(cx, cy, 39, '#f3f4ea'), rotationArrow(cx, cy, 39, cx === 86, color),
        line(cx, cy, cx + 29 * Math.sin(angle), cy - 29 * Math.cos(angle), color),
        circle(cx, cy, 4, color), smallText(cx, 50, name, color));
    }
  }
  const short = Number(output.toFixed(3));
  const result = Math.abs(output - short) < 1e-10 ? turnsLabel(short) : '≈ ' + turnsLabel(short);
  shapes.push(
    label(86, 217, turnsLabel(input)),
    label(274, 217, hideResult ? '?' : result)
  );
  return svg(234, shapes);
}

export function simulate(a: ActivityOf<'simulation'>, input: number) {
  const factor = a.factor ?? 2;
  switch (a.model) {
    case 'gears': {
      const reading = gearReading(a, input);
      return {
        ...reading,
        unit: 'tours',
        formattedOutput: formatGearTurns(reading.output),
        inputLabel: 'Tours de la roue 1',
        outputLabel: 'Rotation de la roue 2',
        rule: reading.teeth
          ? 'Les roues tournent en sens inverse. ' + (factor === 1
            ? 'Elles ont autant de dents et tournent à la même vitesse.'
            : 'Celle qui a le moins de dents tourne plus vite.')
          : 'Les roues tournent en sens inverse. Pour trouver les tours de la roue 2, divise ceux de la roue 1 par ' + gearNumber(factor) + '.',
      };
    }
    case 'shadow':
      return {
        input,
        output: input * factor,
        unit: 'cm',
        formattedOutput: french(input * factor) + ' cm',
        inputLabel: 'Taille de l’objet (en cm)',
        outputLabel: 'Taille de l’ombre sur l’écran',
        rule:
          factor === 1 ? 'L’objet touche l’écran. Quand tu le grandis, son ombre garde la même hauteur que lui.'
            : 'La lampe, l’objet et l’écran gardent leur place. Change la hauteur de l’objet : son ombre mesure toujours ' + french(factor) + ' fois cette hauteur.',
      };
    case 'proportion':
      return {
        input,
        output: input * factor,
        unit: '',
        formattedOutput: french(input * factor),
        inputLabel: 'Quantité de départ',
        outputLabel: 'Résultat obtenu (× ' + french(factor) + ')',
        rule:
          'On multiplie toujours la quantité de départ par ' +
          french(factor) +
          ' pour trouver le résultat. Si tu doubles le départ, le résultat double aussi.',
      };
    case 'dice':
      return {
        input,
        output: input / 6,
        unit: 'fois',
        formattedOutput: 'environ ' + frenchShort(input / 6) + ' fois',
        inputLabel: 'Nombre de lancers du dé',
        outputLabel: 'En moyenne, chaque face sort',
        rule: 'Sur un dé non truqué, les 6 faces ont exactement la même chance de sortir.',
      };
  }
}

export function rollDice(n: number, random: () => number = Math.random) {
  const totals = Array<number>(6).fill(0);
  for (let i = 0; i < n; i++) totals[Math.floor(random() * 6)]++;
  return totals;
}

export function simulationDrawing(a: ActivityOf<'simulation'>, n: number, counts?: number[], reference: number | null = null) {
  if (a.model === 'gears') return gearDrawing(a, n);
  const s = simulate(a, n),
    shapes: string[] = [];
  if (a.model === 'dice') {
    const expected = n / 6;
    const max = Math.max(1, expected * 1.45, ...(counts ?? []));
    const barMaxH = 88;
    const baseY = 156;
    const expY = baseY - (barMaxH * expected) / max;
    shapes.push(
      smallText(180, 21, 'Trait pointillé : environ ' + frenchShort(expected) + ' fois par face', '#a75413')
    );
    for (let i = 0; i < 6; i++) {
      const x = 35 + i * 54,
        count = counts?.[i] ?? 0,
        h = (barMaxH * count) / max;
      shapes.push(
        `<rect x="${x}" y="${(baseY - h).toFixed(1)}" width="24" height="${h.toFixed(1)}" rx="3" fill="#357c80"/>`,
        smallText(x + 12, 173, 'Face ' + (i + 1))
      );
    }
    shapes.push(
      `<line x1="24" y1="${expY.toFixed(1)}" x2="336" y2="${expY.toFixed(1)}" stroke="#b83c15" stroke-width="2" stroke-dasharray="5 3"/>`
    );
    if (counts) {
      counts.forEach((count, i) => {
        const x = 35 + i * 54,
          h = (barMaxH * count) / max,
          ty = Math.max(40, baseY - h - 6);
        shapes.push(
          `<rect x="${x + 2}" y="${(ty - 10).toFixed(1)}" width="20" height="13" rx="3" fill="#fffbf2" fill-opacity="0.88"/>`,
          smallText(x + 12, ty, String(count), '#0f2a43')
        );
      });
    } else {
      shapes.push(smallText(180, 108, 'Touche « Lancer le dé » pour voir les 6 colonnes', '#3e5266'));
    }
    shapes.push(smallText(180, 202, 'On attend environ ' + frenchShort(expected) + ' fois chaque face'));
    return svg(216, shapes);
  }

  if (a.model === 'shadow') {
    const factor = a.factor ?? 2;
    // Une échelle commune à tout le geste, pour que doubler la hauteur la double aussi dans le dessin.
    const perStep = 5.7;
    const shadowPx = n * perStep;
    const objPx = shadowPx / factor;
    const lampX = 38,
      groundY = 160,
      screenX = 304;
    const objX = lampX + (screenX - lampX) / factor;
    const labelX = Math.max(objX, 107);
    shapes.push(
      `<rect x="${screenX}" y="34" width="12" height="${groundY - 34}" rx="3" fill="#e1e9e9"/>`,
      `<polygon points="${lampX},${groundY} ${screenX},${(groundY - shadowPx).toFixed(1)} ${screenX},${groundY}" fill="#fdf0cf" fill-opacity="0.6"/>`,
      `<polygon points="${objX.toFixed(1)},${(groundY - objPx).toFixed(1)} ${screenX},${(groundY - shadowPx).toFixed(1)} ${screenX},${groundY} ${objX.toFixed(1)},${groundY}" fill="#cbbba0" fill-opacity="0.55"/>`,
      line(24, groundY, 326, groundY),
      line(screenX, 34, screenX, groundY + 2, '#7c8b95'),
      `<line x1="${lampX}" y1="${groundY}" x2="${screenX}" y2="${(groundY - shadowPx).toFixed(1)}" stroke="#bb8125" stroke-width="1.6"/>`,
      `<circle cx="${lampX}" cy="${groundY}" r="11" fill="#f4b541" fill-opacity=".25"/>`,
      circle(lampX, groundY, 7.5, '#ffd166'),
      `<line x1="${screenX}" y1="${groundY}" x2="${screenX}" y2="${(groundY - shadowPx).toFixed(1)}" stroke="#0f2a43" stroke-width="6"/>`,
      `<line x1="${objX.toFixed(1)}" y1="${groundY}" x2="${objX.toFixed(1)}" y2="${(groundY - objPx).toFixed(1)}" stroke="#176e67" stroke-width="4"/>`,
      ...(labelX > objX ? [`<path d="M${objX} ${groundY+3} L${labelX} ${groundY+11}" fill="none" stroke="#176e67" stroke-width="1"/>`] : []),
      smallText(lampX + 4, groundY + 18, 'Lampe', '#8a5107'),
      smallText(labelX, groundY + 23, 'Objet (' + french(n) + ' cm)', '#176e67'),
      smallText(screenX - 8, 24, 'Écran (ombre)', '#0f2a43', 'end'),
      smallText(180, 203, 'Ombre sur l’écran : ' + french(s.output) + ' cm')
    );
    if (reference !== null) {
      const y = groundY - reference * perStep;
      shapes.push(`<path d="M${screenX - 18} ${y} h42" stroke="#984c21" stroke-width="2.5" stroke-dasharray="4 3"/>`);
    }
    return svg(216, shapes);
  }

  const px = 54 + (n / 20) * 256;
  const py = 152 - (n / 20) * 106;
  shapes.push(
    line(54, 152, 320, 152),
    line(54, 152, 54, 34),
    line(54, 152, 310, 46, '#247573'),
    `<line x1="${px.toFixed(1)}" y1="${py.toFixed(1)}" x2="${px.toFixed(1)}" y2="152" stroke="#a75413" stroke-width="1.4" stroke-dasharray="4 3"/>`,
    `<line x1="54" y1="${py.toFixed(1)}" x2="${px.toFixed(1)}" y2="${py.toFixed(1)}" stroke="#a75413" stroke-width="1.4" stroke-dasharray="4 3"/>`,
    circle(px, py, 6, '#e7b44c'),
    smallText(318, 168, 'Départ (' + french(n) + ')', '#3e5266', 'end'),
    smallText(60, 26, 'Résultat', '#3e5266', 'start'),
    smallText(180, 202, 'Départ ' + french(n) + ' → Résultat ' + french(s.output))
  );
  return svg(216, shapes);
}

type Vertex = [number, number, number];
export function prepareSolidDrawing(a: ActivityOf<'solid_net'>, rotation: number) {
  const { width: w, height: h, depth: d } = a;
  const panel = (width: number, height: number, project: (u: number, v: number) => Vertex) =>
    [project(0, 0), project(width, 0), project(width, height), project(0, height)];
  function panelsAt(percent: number) {
    const wall = Math.min(percent / 65, 1) * Math.PI / 2;
    const lid = wall + Math.max((percent - 65) / 35, 0) * Math.PI / 2;
    const c = Math.cos(wall), s = Math.sin(wall);
    return [
      panel(w, h, (u, v) => [u, v, 0]),
      panel(d, h, (u, v) => [-u * c, v, u * s]),
      panel(d, h, (u, v) => [w + u * c, v, u * s]),
      panel(w, d, (u, v) => [u, h + v * c, v * s]),
      panel(w, d, (u, v) => [u, -v * c, v * s]),
      panel(w, h, (u, v) => [u, h + d * c + v * Math.cos(lid), d * s + v * Math.sin(lid)]),
    ];
  }
  const colors = ['#efbc5a', '#79bcaa', '#79bcaa', '#aa94bd', '#aa94bd', '#efbc5a'];
  return (fold: number) => {
    // At rest on the table the camera must be exactly overhead. A fixed tilt
    // shortens one axis even on an unfolded cube. Ease into the oblique view.
    const t = Math.min(fold / 65, 1);
    const lift = t * t * (3 - 2 * t);
    const yaw = (rotation + 32 * lift) * Math.PI / 180;
    const tilt = .72 * lift;
    const cos = Math.cos(yaw), sin = Math.sin(yaw);
    const view = ([x, y, z]: Vertex) => {
      const across = x * cos - y * sin;
      const away = x * sin + y * cos;
      return { x: across, y: -away * Math.cos(tilt) - z * Math.sin(tilt), z: z * Math.cos(tilt) - away * Math.sin(tilt) };
    };
    const faces = panelsAt(fold).map((face, index) => {
      const points = face.map(view);
      return { index, points, depth: points.reduce((sum, p) => sum + p.z, 0) };
    }).sort((a, b) => a.depth - b.depth);
    const points = faces.flatMap(face => face.points);
    const xs = points.map(p => p.x), ys = points.map(p => p.y);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const scale = Math.min(244 / (x1 - x0), 180 / (y1 - y0));
    const screen = (p: ReturnType<typeof view>) => [
      180 + (p.x - (x0 + x1) / 2) * scale, 120 + (p.y - (y0 + y1) / 2) * scale,
    ];
    const shapes = faces.map(({ index, points }) => {
      const corners = points.map(screen);
      const coords = corners.map(p => p.map(n => n.toFixed(2)).join(',')).join(' ');
      const face = `<polygon points="${coords}" fill="${colors[index]}" stroke="#33495d" stroke-width="1.5" stroke-linejoin="round"/>`;
      if (index !== 5) return face;
      // Le losange est imprimé sur le couvercle : il se penche et disparaît derrière les autres faces avec lui.
      const center = corners.reduce(([x, y], p) => [x + p[0] / 4, y + p[1] / 4], [0, 0]);
      const diamond = corners.map((p, i) => {
        const q = corners[(i + 1) % 4];
        return center.map((v, j) => (v + .36 * ((p[j] + q[j]) / 2 - v)).toFixed(2)).join(',');
      }).join(' ');
      return face + `<polygon points="${diamond}" fill="#76421e"/>`;
    });
    // Each dimension is attached to the middle of an actual edge. Keep
    // labels out of the faces and out of the way while the hinges move.
    function dimension(at: Vertex, value: number, side: 'left' | 'right' | 'top' | 'bottom') {
      const [x, y] = screen(view(at));
      const dx = side === 'left' ? -1 : side === 'right' ? 1 : 0;
      const dy = side === 'top' ? -1 : side === 'bottom' ? 1 : 0;
      const tx = x + dx * 31, ty = dy ? 120 + dy * ((y1 - y0) * scale / 2 + 17) : y;
      shapes.push(
        `<g data-measure="${value}">`,
        `<path d="M${x} ${y} L${tx - dx * 19} ${ty - dy * 10}" stroke="#6d471d" stroke-width="1.3"/>`,
        `<circle cx="${x}" cy="${y}" r="2.2" fill="#6d471d"/>`,
        label(tx, ty + 4.5, value + ' cm'), '</g>'
      );
    }
    const flat = fold === 0 && rotation % 360 === 0;
    if (flat) {
      dimension([w / 2, -d, 0], w, 'bottom');
      dimension([w + d, h / 2, 0], h, 'right');
      dimension([0, h + d / 2, 0], d, 'left');
    } else if (fold === 100) {
      dimension([w / 2, cos >= 0 ? 0 : h, 0], w, 'bottom');
      dimension([sin >= 0 ? w : 0, h / 2, d], h, 'top');
      dimension([cos >= 0 ? w : 0, sin >= 0 ? 0 : h, d / 2], d, 'right');
    }
    if (!flat && fold !== 100) {
      shapes.push(smallText(180, 229, [w, h, d].join(' cm × ') + ' cm'));
    }
    shapes.push(smallText(180, 253, '◆ Couvercle  ·  Même couleur = faces opposées'));
    return svg(266, shapes);
  };
}

export function solidDrawing(a: ActivityOf<'solid_net'>, fold: number, rotation: number) {
  return prepareSolidDrawing(a, rotation)(fold);
}
