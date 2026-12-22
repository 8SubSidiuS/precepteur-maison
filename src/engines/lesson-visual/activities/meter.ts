import { circle, label, svg } from '../drawing';
import { french } from './figures';
import type { ActivityOf } from './schema';

const escapeXml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const note = (
  x: number,
  y: number,
  value: string,
  color = '#21394a',
  anchor: 'middle' | 'start' | 'end' = 'middle'
) =>
  `<text x="${x}" y="${y}" text-anchor="${anchor}" fill="${color}" font-family="sans-serif" font-size="11.5" font-weight="700">${escapeXml(value)}</text>`;

const readingBadge = (x: number, y: number, w: number, value: string, color: string, border: string) =>
  `<rect x="${(x - w / 2).toFixed(1)}" y="${(y - 12).toFixed(1)}" width="${w}" height="24" rx="6" fill="#fffbf2" stroke="${border}" stroke-width="1.2"/>` +
  `<text x="${x}" y="${y + 5}" text-anchor="middle" fill="${color}" font-family="sans-serif" font-size="15" font-weight="700">${escapeXml(value)}</text>`;

const arrowHead = (x: number, y: number, dir: 'right' | 'down' | 'left', color = '#a75413') => {
  if (dir === 'right') return `<polygon points="${x},${y} ${x - 7},${y - 4} ${x - 7},${y + 4}" fill="${color}"/>`;
  if (dir === 'left') return `<polygon points="${x},${y} ${x + 7},${y - 4} ${x + 7},${y + 4}" fill="${color}"/>`;
  return `<polygon points="${x},${y} ${x - 4},${y - 7} ${x + 4},${y - 7}" fill="${color}"/>`;
};

export function meterState(a: ActivityOf<'electric_meter'>, bypass: boolean) {
  const load = bypass ? 0 : a.load_ohm;
  const current = a.voltage / (a.internal_ohm + load);
  return { current_amp: current, load_volts: current * load, shorted: bypass };
}

export type CurrentStep = 0 | 1 | 2 | 3;

export function meterDrawing(
  a: ActivityOf<'electric_meter'>,
  bypass: boolean,
  meter: 'ammeter' | 'voltmeter' | 'both',
  step: CurrentStep = 0
) {
  const s = meterState(a, bypass);
  const ink = '#21394a', copper = '#984916', blue = '#1a64a3', teal = '#136f70';
  const throughLoad = 'M256 76 V152';
  const direct = 'M256 76 H192 V152 H256';
  const route = ['', 'M62 98 V52 H256 V76', bypass ? direct : throughLoad, 'M256 152 V182 H62 V134'];
  const wire = (d: string, color: string) =>
    `<path d="${d}" fill="none" stroke="${color}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>`;
  const shapes = [
    wire(route[1], ink), wire(throughLoad, bypass ? '#a0a9aa' : ink), wire(route[3], ink),
  ];
  if (bypass) shapes.push(wire(direct, copper));
  if (meter !== 'ammeter') shapes.push(wire('M256 76 H318 V152 H256', blue));
  if (step) {
    // The full stroke stays visible when motion is reduced or unavailable.
    shapes.push(`<g data-current-step="${step}" fill="none" stroke-linecap="round" stroke-linejoin="round">
      <path d="${route[step]}" stroke="#f5d399" stroke-width="10"/>
      <path class="meter-current-trace" d="${route[step]}" pathLength="1" stroke="${copper}" stroke-width="3.5"/>
    </g>`);
  }
  shapes.push(
    arrowHead(110, 52, 'right', ink),
    arrowHead(158, 182, 'left', ink),
    circle(62, 116, 18, '#fdf0cf'), label(62, 121, 'G'),
    note(36, 120, 'Pile', '#82500d', 'end'), label(44, 88, '+'), label(44, 150, '−'),
    `<rect x="242" y="92" width="28" height="44" rx="4" fill="${bypass ? '#eef1f2' : '#fbe5c1'}" stroke="${bypass ? '#78868a' : ink}" stroke-width="2"/>`,
    label(256, 119, 'R'),
    arrowHead(bypass ? 192 : 256, bypass ? 120 : 148, 'down', bypass ? copper : ink)
  );
  shapes.push(bypass ? note(180, 118, 'Fil direct', copper, 'end') : note(234, 118, 'Frein', ink, 'end'));
  if (bypass || meter !== 'ammeter') shapes.push(circle(256, 76, 2.4, ink), circle(256, 152, 2.4, ink));
  if (meter !== 'voltmeter') {
    shapes.push(
      circle(152, 52, 16, '#d7ede8'), label(152, 57, 'A'),
      readingBadge(152, 20, 84, french(s.current_amp) + ' A', teal, '#91b5a9')
    );
  }
  if (meter !== 'ammeter') {
    shapes.push(
      circle(318, 114, 16, '#e2eef8'), label(318, 119, 'V'),
      readingBadge(310, 54, 88, french(s.load_volts) + ' V', blue, '#95b5ce')
    );
  }
  return svg(202, shapes);
}
