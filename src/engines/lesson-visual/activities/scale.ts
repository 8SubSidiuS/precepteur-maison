import { circle, label, line, svg } from '../drawing';
import { readScale, scaleNumber } from './scale-reading';
import type { ActivityOf } from './schema';

export { readScale } from './scale-reading';
type Scale = ActivityOf<'graduated_reading'>;

const smallText = (
  x: number,
  y: number,
  value: string,
  color = '#21394a',
  anchor: 'middle' | 'start' | 'end' = 'middle'
) =>
  `<text x="${x}" y="${y}" text-anchor="${anchor}" fill="${color}" font-family="sans-serif" font-size="11.5" font-weight="700">${value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</text>`;

/** Le même déplacement sert au dessin imprimé et à l’instrument que l’enfant manipule. */
export function scalePosition(a: Scale, tick: number) {
  const ratio = tick / a.divisions;
  if (a.instrument === 'balance') return { svg: `rotate(${180 * ratio} 180 156)`, css: `rotate(${180 * ratio}deg)` };
  const x = a.instrument === 'number_line' ? 300 * ratio : 0;
  const y = a.instrument === 'cylinder' ? -145 * ratio : 0;
  return { svg: `translate(${x} ${y})`, css: `translate(${x}px, ${y}px)` };
}

// Keep both ends and a useful middle reference even on very short scales.
// Leave space between the last numbered tick and the final one.
function scaleCaptions(a: Scale, wide: boolean) {
  const n = a.divisions;
  const labels = new Set([0, n]);
  const gap = Math.max(2, Math.ceil(n / 5));
  if (!wide) for (let i = 5; i <= n - gap; i += 5) labels.add(i);
  if (labels.size === 2) labels.add(Math.round(n / 2));
  return labels;
}

export function scaleDrawing(a: Scale, tick: number, interactive = false) {
  const shapes: string[] = [];
  const values = Array.from({ length: a.divisions + 1 }, (_, i) => scaleNumber(readScale(a, i)));
  const wide = a.instrument !== 'cylinder' && values.some(value => value.length > 6);
  const captions = scaleCaptions(a, wide);
  const caption = (i: number) => captions.has(i);
  // Keep the SVG mounted during movement. The interactive view masks the
  // current label via CSS, while the static MCP image omits it altogether.
  function numberAt(i: number, x: number, y: number) {
    if (!interactive && i === tick) return;
    const value = values[i];
    const width = value.length * 9;
    const cx = Math.max(5 + width / 2, Math.min(355 - width / 2, x));
    const text = label(cx, y, value);
    shapes.push(interactive ? `<g style="visibility:var(--graduation-${i},visible)">${text}</g>` : text);
  }
  const moving = `<g class="instrument-mobile" transform="${scalePosition(a, tick).svg}">`;
  if (a.instrument === 'number_line') {
    shapes.push(line(30, 108, 330, 108));
    for (let i = 0; i <= a.divisions; i++) {
      const x = 30 + (300 * i) / a.divisions;
      const baseline = wide && i !== 0 && i !== a.divisions ? 176 : 148;
      shapes.push(line(x, 108, x, caption(i) ? baseline - 20 : 118));
      if (caption(i)) numberAt(i, x, baseline);
    }
    shapes.push(moving,
      '<path d="M30 68 V94 M25 91 L30 100 L35 91" fill="#b83c15" stroke="#b83c15" stroke-width="2"/>',
      circle(30, 108, 5.5, '#ffd166'), label(30, 58, 'Point M'), '</g>'
    );
  } else if (a.instrument === 'cylinder') {
    const glass = 'M138 16 V178 Q138 187 148 187 H212 Q222 187 222 178 V16';
    shapes.push(
      `<defs><clipPath id="eprouvette"><path d="${glass} Z"/></clipPath></defs>`,
      `<path d="${glass}" fill="#f3f8fa" stroke="#254552" stroke-width="2"/>`,
      '<g clip-path="url(#eprouvette)">', moving,
      '<path d="M140 168 Q180 180 220 168 V335 H140Z" fill="#8dcbd9"/>',
      '<path d="M140 168 Q180 180 220 168" fill="none" stroke="#1a64a3" stroke-width="2"/>',
      '</g></g>', line(120, 190, 240, 190), moving,
      '<path d="M104 174 H222" stroke="#a34522" stroke-width="1.6" stroke-dasharray="4 3"/>',
      circle(180, 174, 2.8, '#b83c15'),
      smallText(61, 171, 'Bas du creux', '#963b1b'),
      smallText(61, 186, '(lire ici)', '#963b1b'), '</g>'
    );
    for (let i = 0; i <= a.divisions; i++) {
      const at = 174 - (145 * i) / a.divisions;
      shapes.push(line(caption(i) ? 202 : 211, at, 222, at));
      if (caption(i)) numberAt(i, 283, at + 4);
    }
  } else {
    const tip = (f: number, r: number) =>
      [180 - r * Math.cos(Math.PI * f), 156 - r * Math.sin(Math.PI * f)] as const;
    shapes.push('<path d="M65,156 A115,115 0 0 1 295,156" fill="none" stroke="#344a52" stroke-width="2"/>');
    for (let i = 0; i <= a.divisions; i++) {
      const f = i / a.divisions,
        [x, y] = tip(f, 115),
        [ex, ey] = tip(f, caption(i) ? 100 : 108);
      shapes.push(line(x, y, ex, ey));
      if (caption(i)) {
        // Put both end values below the dial. Offset the other captions
        // outwards so the inner edge of a decimal does not touch the arc.
        if (i === 0 || i === a.divisions) numberAt(i, x, 180);
        else {
          const [tx, ty] = tip(f, 140);
          numberAt(i, tx - Math.cos(Math.PI * f) * values[i].length * 4.5, ty + 4);
        }
      }
    }
    shapes.push(moving, '<path d="M184 152 L73 156 L184 160Z" fill="#a64825"/>',
      circle(76, 156, 3.5, '#a64825'), '</g>', circle(180, 156, 5.5, '#334958'));
  }
  if (!interactive) shapes.push(smallText(180, 214, 'Un pas vaut ' + scaleNumber(a.step) + (a.unit ? ' ' + a.unit : '')));
  return svg(226, shapes);
}
