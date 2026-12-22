'use client';

import { useId } from 'react';
import { PaintedBody, SpaceWash } from './SkyPainting';
import type { LunarEclipseObservables } from '@/engines/cosmos/types';
import { lunarShadowDirectLight } from '@/engines/cosmos/physics/eclipses';

/** A section rotating through the shadow axis and lunar centre. The apparent radii
 * determine both cones at the Moon. Rays end at a point on the relevant part of the disc. */
export function LunarShadowSection({ moon, atmosphere }: { moon: LunarEclipseObservables; atmosphere: boolean }) {
  const gradient = useId();
  if (!(moon.umbraAngularRadiusRad > 0 && moon.moonAngularRadiusRad > 0)) return null;
  const sunX = 40, earthX = 197, moonX = 284, axis = 78;
  const scale = Math.min(25 / moon.umbraAngularRadiusRad, (axis - 4) / (moon.angularSeparationFromAntiSunRad + moon.moonAngularRadiusRad));
  const umbra = scale * moon.umbraAngularRadiusRad;
  const penumbra = scale * moon.penumbraAngularRadiusRad;
  const radius = scale * moon.moonAngularRadiusRad;
  const moonY = axis - scale * moon.angularSeparationFromAntiSunRad;
  const ratio = (moonX - earthX) / (earthX - sunX);
  const earthR = (penumbra + umbra) / (2 * (1 + ratio));
  const sunR = (penumbra - umbra) / (2 * ratio);
  const moonTop = moonY - radius, moonBottom = moonY + radius;
  const shadowTop = Math.max(moonTop, axis - umbra), shadowBottom = Math.min(moonBottom, axis + umbra);
  const redTarget = (shadowTop + shadowBottom) / 2;
  const red = atmosphere && shadowTop < shadowBottom;
  const penTop = Math.max(moonTop, axis - penumbra), penBottom = Math.min(moonBottom, axis - umbra);
  const directTarget = penTop < penBottom ? (penTop + penBottom) / 2 : moonY;
  const phase = { total: 'Lune en totalité', partial: 'Éclipse partielle', penumbral: 'Lune dans la pénombre', none: 'Lune hors de l’ombre' }[moon.phase];
  const description = red ? 'De la lumière rouge passe par l’air au bord de la Terre et arrive sur la partie sombre de la Lune.'
    : moon.phase === 'total' ? 'La Terre intercepte toute la lumière directe du Soleil. Tu as coupé la lumière déviée dans ce dessin.'
    : moon.phase === 'none' ? 'Suis les rayons clairs. Ils passent à côté de la Terre et atteignent la Lune.'
    : 'La Terre arrête une partie des rayons clairs. D’autres atteignent encore la partie éclairée de la Lune.';
  return <figure className="grid gap-1">
    <svg className="sky-experiment-frame" viewBox="0 0 320 146" role="img" aria-label={phase + '. ' + description}>
      <defs><linearGradient id={gradient} gradientUnits="userSpaceOnUse" x1="0" x2="0" y1={moonTop} y2={moonBottom}>
        {Array.from({length:17}, (_,i) => {
          const distance = Math.abs(moonTop + 2*radius*i/16 - axis);
          const direct = lunarShadowDirectLight(distance, umbra, penumbra);
          const tint = atmosphere ? .2 * (1-direct)**3 : 0;
          const rgb = moon.illustrativeCopperTintRgb.map(c => Math.round(238*Math.min(1, direct + tint*c)**(1/2.2)));
          return <stop key={i} offset={i/16} stopColor={'rgb('+rgb.join(' ')+')'}/>;
        })}
      </linearGradient></defs>
      <SpaceWash width={320} height={146}/>
      <path d={`M${earthX} ${axis-earthR} L${moonX} ${axis-penumbra}v${2*penumbra}L${earthX} ${axis+earthR}Z`} fill="#425165"/>
      <path d={`M${earthX} ${axis-earthR} L${moonX} ${axis-umbra}v${2*umbra}L${earthX} ${axis+earthR}Z`} fill="#101825"/>
      {[-1,-.5,0,.5,1].map(fraction => {
        const sourceY = axis + fraction * sunR;
        const atEarth = sourceY + (directTarget-sourceY)*(earthX-sunX)/(moonX-sunX);
        const blocked = Math.abs(atEarth-axis) <= earthR;
        return <line key={fraction} x1={sunX} y1={sourceY} x2={blocked ? earthX : moonX}
          y2={blocked ? atEarth : directTarget} stroke="#ffe6aa" strokeWidth="1.3"/>;
      })}
      <circle cx={earthX} cy={axis} r={earthR} fill="#477d92" stroke="#8ac1d4" strokeWidth="2"/>
      <PaintedBody body="earth" x={earthX} y={axis} r={earthR}/>
      <path d={`M${earthX} ${axis-earthR}a${earthR} ${earthR} 0 0 1 0 ${2*earthR}Z`} fill="#071423" opacity=".8"/>
      {red && <g fill="none" strokeWidth="2">
        <path d={`M${sunX} ${axis-Math.min(earthR+1,sunR*.85)}L${earthX} ${axis-earthR-1}`} stroke="#ffedc1"/>
        <path d={`M${earthX} ${axis-earthR-1} Q${earthX+4} ${axis-earthR-1} ${moonX} ${redTarget}`} stroke="#ff926c"/>
        <path d={`M${earthX} ${axis-earthR-1}l7 -11m-7 11 -3 -10`} stroke="#83c8ef" strokeWidth="1.5"/>
      </g>}
      <PaintedBody body="sun" x={sunX} y={axis} r={sunR}/>
      <circle cx={moonX} cy={moonY} r={radius} fill={`url(#${gradient})`} stroke="#8a99a5" strokeWidth=".7"/>
      <g opacity=".65" style={{mixBlendMode:'multiply'}}><PaintedBody body="moon" x={moonX} y={moonY} r={radius}/></g>
      <g fontSize="11.5" fontWeight="600" paintOrder="stroke" stroke="#142436" strokeWidth="3">
        <text x="8" y="16" fill="#cbd5e1">Vu de l’espace (de côté)</text>
        <text x={(earthX + moonX) / 2} y={Math.max(30, axis - penumbra - 4)} textAnchor="middle" fill="#cbd5e1">Demi-ombre</text>
        <text x={(earthX + moonX) / 2} y={Math.min(120, axis + umbra + 13)} textAnchor="middle" fill="#e2e8f0">Ombre centrale</text>
        {red && <text x="312" y="16" textAnchor="end" fill="#ffb49a">Lumière rouge (air)</text>}
      </g>
      <g fontSize="13.5" fontWeight="600" fill="#e8f1f4" textAnchor="middle" paintOrder="stroke" stroke="#142436" strokeWidth="3"><text x={sunX} y="138">1. Soleil</text><text x={earthX} y="138">2. Terre</text><text x={moonX} y="138">3. Lune</text></g>
    </svg>
    <figcaption><span>{phase}</span> · {description}</figcaption>
  </figure>;
}
