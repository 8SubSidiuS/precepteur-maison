import { z } from 'zod';
import { text } from '@/shared/agent/plain-text';
import { escapeSvg } from '../drawing';
import { chartNumber, withUnit } from './chart-reading';

const number = z.number().min(-1e8).max(1e8);
const short = text(45);
export const dataDisplay = z
  .object({
    type: z.literal('data_display'),
    representation: z.enum(['line', 'bars', 'scatter', 'pie']),
    task: z.enum(['read', 'plot']),
    x_label: short,
    x_unit: z.string().max(18),
    y_label: short,
    unit: z.string().max(18),
    x: z
      .array(z.union([number, short]))
      .min(2)
      .max(12),
    series: z
      .array(z.object({ name: short, values: z.array(number).min(2).max(12) }).strict())
      .min(1)
      .max(4),
    tolerance: z.number().min(0).max(1000).optional(),
  })
  .strict()
  .superRefine((d, ctx) => {
    const issue = (message: string) => ctx.addIssue({ code: 'custom', message });
    if (
      new Set(d.series.map((s) => s.name)).size !== d.series.length ||
      d.series.some((s) => s.values.length !== d.x.length)
    )
      issue('Chaque série a un nom distinct et une valeur par abscisse.');
    if (new Set(d.x).size !== d.x.length || d.x.some((x) => typeof x !== typeof d.x[0]))
      issue('Choisir des catégories distinctes ou des abscisses numériques distinctes.');
    if (
      ['line', 'scatter'].includes(d.representation) &&
      d.x.some((v, i) => typeof v !== 'number' || (i > 0 && v <= Number(d.x[i - 1])))
    )
      issue('Les abscisses numériques doivent être strictement croissantes.');
    if (
      d.representation === 'pie' &&
      (d.series.length !== 1 ||
        d.task !== 'read' ||
        d.series[0].values.some((v) => v < 0) ||
        !d.series[0].values.some((v) => v > 0))
    )
      issue('Un disque représente la répartition d’une série positive de total non nul.');
    if (
      d.representation === 'pie' &&
      d.unit.trim() === '%' &&
      Math.abs(d.series[0].values.reduce((a, b) => a + b, 0) - 100) > 0.01
    )
      issue('Les pourcentages du disque doivent totaliser 100 %.');
  });
export type DataDisplay = z.infer<typeof dataDisplay>;
export type Plotted = { series: number; index: number; value: number };
const colors = ['#174f79', '#903b26', '#2b6542', '#70488b', '#876b19', '#35424e'];
const dash = ['', '6 3', '2 3', '9 3 2 3'];
const txt = (x: number, y: number, s: string, anchor = 'middle', size = 12) =>
  '<text x="' +
  x +
  '" y="' +
  y +
  '" text-anchor="' +
  anchor +
  '" font-family="sans-serif" font-size="' +
  size +
  '" fill="#172d37">' +
  escapeSvg(s) +
  '</text>';
function marker(x: number, y: number, i: number) {
  const color = colors[i];
  if (i === 0) return '<circle cx="' + x + '" cy="' + y + '" r="4" fill="' + color + '"/>';
  if (i === 1)
    return '<rect x="' + (x - 4) + '" y="' + (y - 4) + '" width="8" height="8" fill="' + color + '"/>';
  const points =
    i === 2
      ? [
          [x, y - 5],
          [x + 5, y + 4],
          [x - 5, y + 4],
        ]
      : [
          [x, y - 5],
          [x + 5, y],
          [x, y + 5],
          [x - 5, y],
        ];
  return '<polygon points="' + points.map((p) => p.join(',')).join(' ') + '" fill="' + color + '"/>';
}
export function dataTable(d: DataDisplay) {
  return {
    columns: [withUnit(d.x_label, d.x_unit), ...d.series.map((s) => withUnit(s.name, d.unit))],
    rows: d.x.map((x, i) => [typeof x === 'number' ? chartNumber(x) : x, ...d.series.map((s) => chartNumber(s.values[i]))]),
  };
}
export function dataDrawing(d: DataDisplay, placed?: Plotted[]) {
  const parts: string[] = [];
  const values = d.series.flatMap((s) => s.values);
  const xName = withUnit(d.x_label, d.x_unit),
    yName = withUnit(d.y_label, d.unit);
  let bottom = 290;
  if (d.representation === 'pie') {
    const total = values.reduce((a, b) => a + b, 0);
    let angle = -Math.PI / 2;
    values.forEach((v, i) => {
      if (v <= 0) return;
      const end = angle + (2 * Math.PI * v) / total,
        color = colors[i % colors.length];
      const pos = (a: number, r: number) => [215 + r * Math.cos(a), 125 + r * Math.sin(a)];
      if (v === total) parts.push('<circle cx="215" cy="125" r="94" fill="' + color + '"/>');
      else
        parts.push(
          '<path d="M215,125 L' +
            pos(angle, 94) +
            ' A94,94 0 ' +
            (v / total > 0.5 ? 1 : 0) +
            ' 1 ' +
            pos(end, 94) +
            ' Z" fill="' +
            color +
            '" stroke="white"/>'
        );
      const [x, y] = pos((end + angle) / 2, 67);
      if (v / total >= 0.045)
        parts.push(
          '<circle cx="' + x + '" cy="' + y + '" r="10" fill="white"/>',
          txt(x, y + 4, String(i + 1))
        );
      angle = end;
    });
    d.x.forEach((x, i) =>
      parts.push(
        txt(
          22,
          252 + i * 22,
          i + 1 + '. ' + (typeof x === 'number' ? chartNumber(x) : x) + ' · ' + chartNumber(Math.round((1000 * values[i]) / total) / 10) + ' %',
          'start'
        )
      )
    );
    bottom = 265 + d.x.length * 22;
  } else {
    const lo = Math.min(0, ...values, ...(placed ?? []).map((p) => p.value)),
      hi = Math.max(0, ...values, ...(placed ?? []).map((p) => p.value));
    const top = hi === lo ? lo + 1 : hi,
      left = 72,
      width = 340,
      center = d.representation === 'bars';
    const X = (i: number) =>
      center
        ? left + ((i + 0.5) * width) / d.x.length
        : left + ((Number(d.x[i]) - Number(d.x[0])) * width) / (Number(d.x.at(-1)) - Number(d.x[0]));
    const Y = (v: number) => 200 - ((v - lo) * 153) / (top - lo);
    parts.push(txt(12, 18, yName, 'start'));
    for (let j = 0; j <= 4; j++) {
      const value = lo + ((top - lo) * j) / 4,
        y = Y(value);
      parts.push(
        '<path d="M' + left + ' ' + y + ' h' + width + '" stroke="#b3b8bc"/>',
        txt(left - 5, y + 4, chartNumber(Number(value.toPrecision(6))), 'end', 10)
      );
    }
    parts.push(
      '<path d="M' +
        left +
        ' 45 V201 M' +
        left +
        ' ' +
        Y(0) +
        ' h' +
        width +
        '" stroke="#263840" fill="none"/>'
    );
    d.x.forEach((x, i) =>
      parts.push(txt(X(i), 220, typeof x === 'number' ? chartNumber(x) : String(i + 1), 'middle', 10))
    );
    parts.push(txt(242, 241, xName));
    d.series.forEach((s, k) => {
      const pts = s.values.flatMap((v, i) => {
        const point = placed?.find((p) => p.series === k && p.index === i);
        return placed && !point ? [] : [{ x: X(i), y: Y(point?.value ?? v), i }];
      });
      if (d.representation === 'line')
        pts.forEach((p, j) => {
          const prev = pts[j - 1];
          if (prev && prev.i === p.i - 1)
            parts.push(
              '<line x1="' +
                prev.x +
                '" y1="' +
                prev.y +
                '" x2="' +
                p.x +
                '" y2="' +
                p.y +
                '" stroke="' +
                colors[k] +
                '" stroke-width="2" stroke-dasharray="' +
                dash[k] +
                '"/>'
            );
        });
      for (const p of pts) {
        if (center) {
          const bar = ((width / d.x.length) * 0.82) / d.series.length,
            x = p.x + (k - d.series.length / 2) * bar;
          parts.push(
            '<rect x="' +
              x +
              '" y="' +
              Math.min(p.y, Y(0)) +
              '" width="' +
              bar * 0.89 +
              '" height="' +
              Math.abs(p.y - Y(0)) +
              '" fill="' +
              colors[k] +
              '"/>',
            marker(x + bar * 0.45, p.y, k)
          );
        } else parts.push(marker(p.x, p.y, k));
      }
      parts.push(marker(20, 265 + k * 19, k), txt(32, 269 + k * 19, s.name, 'start'));
    });
    bottom = 282 + d.series.length * 19;
    if (typeof d.x[0] === 'string') {
      d.x.forEach((x, i) => parts.push(txt(16, bottom + i * 19, i + 1 + '. ' + x, 'start')));
      bottom += d.x.length * 19;
    }
  }
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 450 ' +
    bottom +
    '" width="450" height="' +
    bottom +
    '"><rect width="450" height="' +
    bottom +
    '" fill="white"/>' +
    parts.join('') +
    '</svg>'
  );
}
