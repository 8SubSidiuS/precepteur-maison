'use client';

import { useId } from 'react';
import type { LunarEclipseObservables, WorldSnapshot } from '@/engines/cosmos/types';
import { formatDiscPercentFr } from './formatTime';
import { LunarEclipseDisc } from './LunarEclipseDisc';

export function LunarEclipseSky({ snapshot, moon, refracted, moving }: {
  snapshot: WorldSnapshot; moon: LunarEclipseObservables; refracted: boolean; moving: boolean;
}) {
  const clip = useId(), gradient = useId();
  const local = snapshot.lunar.topocentric;
  const radius = 47;
  const height = radius * local.altitudeDeg / local.angularRadiusDeg;
  const centre = Math.max(70, 104 - height);
  const horizon = Math.min(148, centre + height);
  const below = local.discHorizonStatus === 'below';
  const daylight = Math.min(1, Math.max(0, ((snapshot.sunTopocentric?.altitudeDeg ?? -18) + 18) / 20));
  const label = below ? 'Lune sous l’horizon à ' + snapshot.meta.site.nameFr :
    'Lune dans l’ombre centrale à ' + formatDiscPercentFr(moon.umbralObscuration) +
    (local.discHorizonStatus === 'crossing' ? ', en partie sous l’horizon' : '');
  return <svg className="sky-experiment-frame" viewBox="0 0 320 148" role="img" aria-label={label}>
    <defs><linearGradient id={gradient} x2="0" y2="1"><stop stopColor="#0b1324"/><stop offset="1" stopColor="#26384a"/></linearGradient>
      <clipPath id={clip}><rect width="320" height={horizon}/></clipPath></defs>
    <rect width="320" height="148" fill={`url(#${gradient})`}/>
    <rect width="320" height="148" fill="#8fb2ca" opacity={daylight * .85}/>
    {!below && <g clipPath={`url(#${clip})`}><g transform={`translate(160 ${centre})`}>
      <LunarEclipseDisc lunar={snapshot.lunar} moon={moon} radius={radius} refracted={refracted} moving={moving}/>
    </g></g>}
    {horizon < 148 && <g><rect y={horizon} width="320" height={148-horizon} fill="#263637"/>
      <line x2="320" y1={horizon} y2={horizon} stroke="#c2c7b8"/>
      {horizon < 130 && <text x="10" y={horizon+16} fill="#e7ebe4" fontSize="12">Horizon</text>}</g>}
  </svg>;
}
