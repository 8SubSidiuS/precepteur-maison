import { useId } from 'react';
import { solarRadiusDeg, sunsetAltitudeDeg } from '@/engines/cosmos/physics/sunset';

import { sceneArt, SkyWash } from './SkyPainting';
export { sceneArt };

// An enlarged Sun makes the part of its disc above a level horizon legible.
export function HorizonWindow({ altitude, distanceAu = 1, refracted = false, landscape, label }: {
  altitude: number; distanceAu?: number; refracted?: boolean; landscape: 'toits' | 'village' | 'prairie'; label: string;
}) {
  const id = useId();
  const daylight = Math.max(0, Math.min(1, (altitude + 9) / 17));
  const dusk = Math.max(0, 1 - Math.abs(altitude + 2) / 17);
  const radius = solarRadiusDeg(distanceAu);
  const contact = refracted ? sunsetAltitudeDeg(distanceAu) : -radius;
  const above = altitude - contact;
  const horizon = 87, drawnRadius = 5.6;
  // Move one drawn diameter through the horizon during one physical solar diameter.
  const y = horizon + drawnRadius - drawnRadius * Math.min(2, above / radius) - 0.85 * Math.max(0, above - 2 * radius);
  return <svg className="horizon-window" viewBox="0 0 280 114" role="img"
    aria-label={label + ' · Soleil à ' + Math.round(altitude) + '° de l’horizon'}>
    <defs><linearGradient id={id} x2="0" y2="1">
      <stop stopColor="#4382ac" /><stop offset="1" stopColor="#d6ebdd" />
    </linearGradient><linearGradient id={id+'-twilight'} x2="0" y2="1">
      <stop offset=".2" stopColor="#efb177" stopOpacity="0"/><stop offset=".83" stopColor="#e6a575"/><stop offset="1" stopColor="#c98d80"/>
    </linearGradient>
      <clipPath id={id+'-horizon'}><rect width="280" height={horizon} /></clipPath>
    </defs>
    <rect width="280" height="114" fill="#101c38" />
    <rect width="280" height="114" fill={`url(#${id})`} opacity={daylight} />
    <g opacity=".7"><SkyWash width={280} height={98} daylight={daylight} /></g>
    <rect width="280" height="114" fill={`url(#${id}-twilight)`} opacity={0.8 * dusk} />
    <g opacity={1 - daylight} fill="#e6e9e9">{[28,68,99,154,187,218,249,266].map((x,i) =>
      <circle key={x} cx={x} cy={8 + (i * 31) % 56} r={i % 3 ? 0.8 : 1.2} />)}</g>
    {above > 0 && <g clipPath={`url(#${id}-horizon)`}><circle cx="134" cy={y} r="10" fill="#ffe4a6" opacity=".27" />
      <circle cx="134" cy={y} r={drawnRadius} fill="#fff0b5" /></g>}
    <image href={sceneArt(landscape === 'prairie' ? 'horizon-prairie' : landscape)} x="0" y="-13" width="280" height="127" preserveAspectRatio="none"
      style={{filter:`brightness(${0.31 + 0.69 * daylight})`}} />
  </svg>;
}
