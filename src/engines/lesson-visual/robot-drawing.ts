import { light, sensorPosition, sensorSpacing, type Point, type Pose } from './line-robot';

const num = (n: number) => n.toFixed(2);
const points = (list: Point[]) => list.map((p) => `${num(p.x)},${num(p.y)}`).join(' ');

function thrustArrow(sideX: number, speed: number): string {
  const clamped = Math.max(0, Math.min(60, speed));
  if (clamped < 2) {
    return (
      `<circle cx="${sideX}" cy="0" r="6" fill="#fffdf7" stroke="#9b4122" stroke-width="1.8"/>` +
      `<path d="M${sideX - 2.6} -2.6 L${sideX + 2.6} 2.6 M${sideX - 2.6} 2.6 L${sideX + 2.6} -2.6" stroke="#9b4122" stroke-width="1.8" stroke-linecap="round"/>`
    );
  }
  const length = 11 + (clamped / 60) * 27;
  const startY = 14;
  const tipY = startY - length;
  const strong = clamped >= 45;
  const color = strong ? '#0b6e69' : '#2a7f7b';
  const width = strong ? 3.4 : 2.5;
  return (
    `<path d="M${sideX} ${startY} V${num(tipY + 3)}" stroke="#fffdf7" stroke-width="${width + 2.4}" stroke-linecap="round"/>` +
    `<path d="M${sideX} ${startY} V${num(tipY + 3)}" stroke="${color}" stroke-width="${width}" stroke-linecap="round"/>` +
    `<path d="M${sideX - 5} ${num(tipY + 7)} L${sideX} ${num(tipY)} L${sideX + 5} ${num(tipY + 7)} Z" fill="${color}" stroke="#fffdf7" stroke-width="1"/>`
  );
}

function turnHintArrow(left: number, right: number): string {
  const diff = right - left;
  if (Math.abs(diff) < 4) return '';
  // Une roue droite plus rapide pousse plus fort à droite et fait pivoter l’avant vers la gauche (et inversement).
  if (diff > 0) {
    return (
      `<path d="M 9 -42 Q 0 -51 -13 -45" fill="none" stroke="#fffdf7" stroke-width="4.4" stroke-linecap="round"/>` +
      `<path d="M 9 -42 Q 0 -51 -13 -45" fill="none" stroke="#b35319" stroke-width="2.4" stroke-linecap="round"/>` +
      `<path d="M -9 -49 L -15 -44 L -8 -42 Z" fill="#b35319"/>`
    );
  }
  return (
    `<path d="M -9 -42 Q 0 -51 13 -45" fill="none" stroke="#fffdf7" stroke-width="4.4" stroke-linecap="round"/>` +
    `<path d="M -9 -42 Q 0 -51 13 -45" fill="none" stroke="#b35319" stroke-width="2.4" stroke-linecap="round"/>` +
    `<path d="M 9 -49 L 15 -44 L 8 -42 Z" fill="#b35319"/>`
  );
}

export function robotDrawing(
  path: Point[],
  trail: Pose[],
  probe: number | null,
  wheels?: { left: number; right: number },
) {
  const p = trail[trail.length - 1];
  const wheel = (x: number) =>
    `<g transform="translate(${x},0)"><rect x="-5" y="-15" width="10" height="30" rx="4" fill="#293838"/><path d="M-4-11h8m-8 5h8m-8 5h8m-8 5h8m-8 5h8" stroke="#71807a" stroke-width="2"/><rect x="-1.7" y="-5" width="3.4" height="10" rx="1.5" fill="#d5a54f"/></g>`;
  const sensors = [-sensorSpacing, sensorSpacing]
    .map(
      (x) =>
        `<circle cx="${x}" cy="-32" r="4.5" fill="${light(p, x, path) < 40 ? '#195951' : '#f9e3a0'}" stroke="#21394a" stroke-width="1.8"/>`,
    )
    .join('');
  const probeAt = probe === null ? null : sensorPosition(p, probe);
  const wheelOverlay = wheels
    ? thrustArrow(-26, wheels.left) + thrustArrow(26, wheels.right) + turnHintArrow(wheels.left, wheels.right)
    : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="360" height="242" viewBox="0 0 360 242">
    <defs>
      <linearGradient id="desk" x2=".8" y2="1" gradientUnits="objectBoundingBox"><stop stop-color="#f5dc9e"/><stop offset=".55" stop-color="#d3a869"/><stop offset="1" stop-color="#ae7950"/></linearGradient>
      <linearGradient id="paper" x2="1" y2="1"><stop stop-color="#fff7db"/><stop offset="1" stop-color="#e5d7af"/></linearGradient>
      <linearGradient id="shell" x2="1" y2="1"><stop stop-color="#f5c56d"/><stop offset=".6" stop-color="#d78745"/><stop offset="1" stop-color="#ab5b38"/></linearGradient>
      <pattern id="grid" width="14" height="14" patternUnits="userSpaceOnUse"><path d="M14 0H0V14" fill="none" stroke="#af9d71" opacity=".15" stroke-width=".8"/></pattern>
      <clipPath id="mat"><rect x="9" y="10" width="342" height="222" rx="7"/></clipPath>
    </defs>
    <rect width="360" height="242" rx="12" fill="url(#desk)"/><rect x="10" y="13" width="342" height="222" rx="7" fill="#73593e" opacity=".34"/>
    <g clip-path="url(#mat)"><rect width="360" height="242" fill="url(#paper)"/><rect width="360" height="242" fill="url(#grid)"/>
    <polyline points="${points(path)}" fill="none" stroke="#393e39" stroke-width="10" stroke-linejoin="round"/>
    <polyline points="${points(trail)}" fill="none" stroke="#117d83" stroke-width="3" stroke-linecap="round" stroke-dasharray="3 3"/>
    <g transform="translate(${num(p.x)} ${num(p.y)}) rotate(${num((p.heading * 180) / Math.PI)})">
      <ellipse cx="2.5" cy="4" rx="22" ry="23" fill="#554c35" opacity=".23"/>
      <path d="M-8-18v-12m16 12v-12" fill="none" stroke="#68645a" stroke-width="3"/>
      <rect x="-12.5" y="-34" width="25" height="6" rx="2" fill="#437875"/>${sensors}
      ${wheel(-16)}${wheel(16)}
      ${wheelOverlay}
      <rect x="-13" y="-23" width="26" height="44" rx="6" fill="url(#shell)" stroke="#654b34" stroke-width="1.6"/>
      <rect x="-10.5" y="-10" width="21" height="17" rx="2" fill="#36675d"/>
      <text x="-5.4" y="2.4" text-anchor="middle" fill="#fffdf7" font-family="sans-serif" font-size="11" font-weight="700">G</text>
      <text x="5.4" y="2.4" text-anchor="middle" fill="#fffdf7" font-family="sans-serif" font-size="11" font-weight="700">D</text>
      <path d="M-8-17h16m-12 0 4-4 4 4" stroke="#fff0bd" fill="none" stroke-width="1.5"/>
      <circle cx="-8" cy="15" r="1.4" fill="#fce5a1"/><circle cx="8" cy="15" r="1.4" fill="#fce5a1"/>
    </g>
    ${
      probeAt
        ? `<path d="M148 ${probeAt.y}h64" stroke="#977951" stroke-width="1" stroke-dasharray="2 3"/><circle cx="${probeAt.x}" cy="${probeAt.y}" r="8" fill="none" stroke="#fff" stroke-width="4.7"/><circle cx="${probeAt.x}" cy="${probeAt.y}" r="8" fill="none" stroke="#a64e2e" stroke-width="2.4"/>`
        : ''
    }
    </g>
  </svg>`;
}
