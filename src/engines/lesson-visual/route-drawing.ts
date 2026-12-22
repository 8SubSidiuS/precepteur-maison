import type { RouteFigure } from '@/shared/agent/route-figure';
import { escapeSvg } from './drawing';

/** Same unscaled sketch for the MCP preview, the parent and both child views. */
export function routeDrawing({ points, direct, axis, givenLeg, length, otherLength }: RouteFigure, focus = -1) {
  const [a, k, b] = points.map(escapeSvg);
  const legs = [0, 1].map(i => {
    const label = i === givenLeg ? length : otherLength ?? '?';
    return `<g opacity="${focus === -1 || focus === i ? 1 : 0.26}">
      <g transform="${i ? 'translate(180 52) rotate(43)' : 'translate(46 177) rotate(-43)'}" fill="none" stroke="#205aac" stroke-linecap="round" stroke-linejoin="round">
        <path d="M0 0H183.25" stroke-width="${focus === i ? 6 : 4}"/>
        <path d="M84 -9L96 0L84 9" stroke-width="5"/>
      </g>
      <text transform="${i ? 'translate(264 98) rotate(43)' : 'translate(96 98) rotate(-43)'}"
        text-anchor="middle" fill="#184e91" font-size="${label.length > 9 ? 16 : 20}">${escapeSvg(label)}</text>
    </g>`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="360" height="224" viewBox="0 0 360 224"
    font-family="sans-serif" font-weight="700" font-size="21" fill="#173c53">
    <rect width="360" height="224" fill="#fffdf7"/>
    ${direct ? '' : `<path d="M46 177H314" stroke="#66798a" stroke-width="2.5"/>
    <path d="M113 171v12M247 171v12M180 164h13v13" stroke="#415a70" stroke-width="2.5" fill="none"/>
    <path d="M180 10V208" stroke="#197765" stroke-width="2.5" stroke-dasharray="7 5"/>
    <text x="192" y="24" font-size="16" fill="#146756">Médiatrice ${escapeSvg(axis ?? '')}</text>`}
    ${legs.join('')}
    <g fill="#173c53" stroke="#fffdf7" stroke-width="2">
      <circle cx="46" cy="177" r="6.5"/><circle cx="180" cy="52" r="6.5"/><circle cx="314" cy="177" r="6.5"/>
    </g>
    <text x="46" y="206" text-anchor="middle">${a}</text>
    <text x="155" y="50" text-anchor="middle">${k}</text>
    <text x="314" y="206" text-anchor="middle">${b}</text>
  </svg>`;
}
