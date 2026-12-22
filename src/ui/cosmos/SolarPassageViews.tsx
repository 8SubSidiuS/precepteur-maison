'use client';

import { useId } from 'react';
import { PaintedBody, SpaceWash } from './SkyPainting';
import type { SolarEclipseObservables } from '@/engines/cosmos/types';
import { solarContinuum } from '@/engines/cosmos/physics/solarPhotosphere';
import { evaluateSolarCoronaRadialRadiance } from '@/engines/cosmos/renderer/shaders/sun.wgsl';
import { computeSolarEclipseDiscLayout } from './EclipseDiagram2D';
import { formatDiscPercentFr } from './formatTime';

// Sample the same limb darkening and corona profiles as the space renderer in this enlarged sky.
const photosphere = [0, .45, .7, .85, .94, .98, 1].map(offset => {
  const mu = Math.sqrt(1 - offset * offset);
  const rgb = ([0, 1, 2] as const).map(channel =>
    Math.round([255, 246, 212][channel] * Math.pow(solarContinuum(mu, channel), 1 / 2.2)));
  return { offset, color: `rgb(${rgb.join(' ')})` };
});
const coronaExtent = 2.5;
const corona = [1, 1.07, 1.16, 1.3, 1.5, 1.8, 2.15, coronaExtent].map(radius => ({
  offset: radius / coronaExtent, opacity: Math.min(1, evaluateSolarCoronaRadialRadiance(radius, 1, coronaExtent)),
}));

export function SolarPassageSky({ sun, altitude, outline, city }: {
  sun: SolarEclipseObservables; altitude: number; outline: boolean; city: string;
}) {
  const id = useId();
  const radius = 40;
  const layout = computeSolarEclipseDiscLayout(sun, radius);
  const { moonDxPx: dx, moonDyPx: dy, moonRadiusPx: r } = layout;
  const below = sun.horizonVisibility === 'below';
  const sunlight = Math.sqrt(sun.limbDarkenedTransmission);
  // A telescope tracks the Sun. In this enlarged field the horizon enters the view near sunset.
  const heightAboveHorizon = radius * altitude / (sun.sunAngularRadiusRad * 180 / Math.PI);
  const centerY = Math.max(76, 108 - heightAboveHorizon);
  const horizonY = Math.min(152, centerY + heightAboveHorizon);
  return <svg viewBox="0 0 320 152" className="sky-experiment-frame" role="img"
    aria-label={below ? 'Soleil sous l’horizon à ' + city : 'Soleil caché à ' + formatDiscPercentFr(sun.obscuration) + ' par la Lune à ' + city
      + (sun.horizonVisibility === 'crossing' ? ', avec le bas du disque sous l’horizon' : '')}>
    <defs>
      <linearGradient id={id+'-sky'} x2="0" y2="1"><stop stopColor="#527798"/><stop offset="1" stopColor="#b6b0a4"/></linearGradient>
      <radialGradient id={id+'-sun'}>{photosphere.map(({ offset, color }) =>
        <stop key={offset} offset={offset} stopColor={color}/>)}</radialGradient>
      <radialGradient id={id+'-corona'}>{corona.map(({ offset, opacity }) =>
        <stop key={offset} offset={offset} stopColor="#f2f5ed" stopOpacity={opacity}/>)}</radialGradient>
      <clipPath id={id+'-horizon'}><rect width="320" height={horizonY}/></clipPath>
      <mask id={id+'-moon'} maskUnits="userSpaceOnUse" x="-160" y="-76" width="320" height="152">
        <rect x="-160" y="-76" width="320" height="152" fill="white"/>
        <circle cx={dx} cy={dy} r={r} fill="black"/>
      </mask>
    </defs>
    <rect width="320" height="152" fill="#162536"/>
    <rect width="320" height="152" fill={`url(#${id}-sky)`} opacity={below ? .28 : .12+.88*sunlight}/>
    {!below && <g clipPath={`url(#${id}-horizon)`}><g transform={`translate(160 ${centerY})`}>
      <g mask={`url(#${id}-moon)`}>
        {sun.kind === 'total' && <g fill={`url(#${id}-corona)`}>
          <circle r={radius * coronaExtent}/><ellipse rx="115" ry="56" transform="rotate(-17)" opacity=".38"/>
        </g>}
        <circle r={radius} fill={`url(#${id}-sun)`}/>
        <g opacity=".36" style={{mixBlendMode:'multiply'}}><PaintedBody body="sun" r={radius}/></g>
      </g>
      {outline && <circle cx={dx} cy={dy} r={r} fill="none" stroke="#c3f9fc" strokeWidth="1.4" strokeDasharray="4 3"/>}
    </g></g>}
    {horizonY < 152 && <g>
      <rect y={horizonY} width="320" height={152-horizonY} fill="#1e3239"/>
      <line x2="320" y1={horizonY} y2={horizonY} stroke="#ccd4cd"/>
      {horizonY < 134 && <text x="10" y={horizonY+15} fill="#e1e9e6" fontSize="12">Horizon</text>}
    </g>}
  </svg>;
}

/** A section through the observer and the two centres. In this plane both angular radii
 * and their separation use the same scale, although the drawing shortens the distances. */
export function SolarLightPaths({ sun }: { sun: SolarEclipseObservables }) {
  const sunX = 32, moonX = 166, eyeX = 270, eyeY = 50, radius = 25;
  const perspective = (eyeX - moonX) / (eyeX - sunX);
  const scale = radius * perspective / sun.sunAngularRadiusRad;
  const moonY = eyeY - scale * sun.angularSeparationRad;
  const moonRadius = scale * sun.moonAngularRadiusRad;
  const moonOffscreen = moonY + moonRadius < 0;
  return <svg viewBox="0 0 320 106" className="sky-experiment-frame" role="img"
    aria-label="Trajet de quelques rayons du Soleil vers ta ville, vu de côté">
    <SpaceWash width={320} height={106}/>
    {[-1, -.75, -.5, -.25, 0, .25, .5, .75, 1].map(fraction => {
      const y = eyeY + radius * fraction;
      const atMoon = eyeY + radius * fraction * perspective;
      const blocked = Math.abs(atMoon - moonY) <= moonRadius;
      return <line key={fraction} x1={sunX} y1={y} x2={blocked ? moonX : eyeX} y2={blocked ? atMoon : eyeY}
        stroke="#ffcf77" strokeWidth={fraction === 0 ? 1.8 : 1.25}/>;
    })}
    <PaintedBody body="sun" x={sunX} y={eyeY} r={radius}/>
    <PaintedBody body="moon" x={moonX} y={moonY} r={moonRadius}/>
    <circle cx={moonX} cy={moonY} r={moonRadius} fill="#071423" fillOpacity=".42" stroke="#c4cbd0"/>
    {moonOffscreen && <path d={`M${moonX-4} 10l4 -5 4 5m-4 -5v11`} fill="none" stroke="#c4cbd0"/>}
    <PaintedBody body="earth" x={eyeX+16} y={eyeY} r={16}/>
    <path d={`M${eyeX+16} ${eyeY-16}a16 16 0 0 1 0 32Z`} fill="#041225" opacity=".8"/>
    <circle cx={eyeX} cy={eyeY} r="3.5" fill="#fff"/>
    <text x="8" y="16" fill="#cbd5e1" fontSize="11.5" fontWeight="600" paintOrder="stroke" stroke="#152638" strokeWidth="3">Vu de l’espace (de côté)</text>
    <g fontSize="13" fontWeight="600" fill="#edf2f2" textAnchor="middle" paintOrder="stroke" stroke="#152638" strokeWidth="3">
      <text x={sunX} y="95">1. Soleil</text><text x={moonX} y="95">{moonOffscreen ? '2. Lune hors cadre' : '2. Lune'}</text><text x={eyeX+7} y="95">3. Ta ville</text>
    </g>
  </svg>;
}
