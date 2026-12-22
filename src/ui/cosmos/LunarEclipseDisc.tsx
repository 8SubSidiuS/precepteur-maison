'use client';

import { useId } from 'react';
import { lunarShadowDirectLight } from '@/engines/cosmos/physics/eclipses';
import type { LunarEclipseObservables, LunarPhaseObservables } from '@/engines/cosmos/types';
import { LunarSurface2D } from './LunarSurface2D';

/** Radial illumination multiplies the rendered terrain, so the same maria and craters
 * remain recognisable as the penumbra, then the umbra, pass across them. */
export function LunarEclipseDisc({ moon, lunar, radius, refracted = true, moving = false }: {
  moon: LunarEclipseObservables; lunar: LunarPhaseObservables; radius: number; refracted?: boolean; moving?: boolean;
}) {
  const gradient = useId();
  const offset = moon.shadowCenterLocalOffsetRad;
  const shadow = moon.phase !== 'none' && offset?.isDefined && moon.moonAngularRadiusRad > 0 && moon.penumbraAngularRadiusRad > 0;
  const scale = radius / moon.moonAngularRadiusRad;
  const umbra = moon.umbraAngularRadiusRad;
  const penumbra = moon.penumbraAngularRadiusRad;
  function colour(fraction: number) {
    const distance = fraction * penumbra;
    const direct = lunarShadowDirectLight(distance, umbra, penumbra);
    // Refracted light is illustrative and lifted for display. Direct sunlight and
    // the geometry of the shadow are identical in both experiments.
    const rim = Math.min(1, distance / Math.max(umbra, 1e-9));
    const glow = refracted ? (.12 + .18 * rim ** 1.65) * (1 - direct) ** 3 : 0;
    const rgb = moon.illustrativeCopperTintRgb.map(channel =>
      Math.round(255 * Math.min(1, direct + channel * glow) ** (1 / 2.2)));
    return 'rgb(' + rgb.join(' ') + ')';
  }
  return <g style={{ isolation: 'isolate' }}>
    <circle r={radius} fill="#dedbd1" data-testid="lunar-eclipse-moon-disc"/>
    <LunarSurface2D lunar={lunar} direction={lunar.litDirectionLocal} radius={radius}
      resolution={radius > 25 ? 192 : 80} instantPreviewResolution={48} moving={moving}/>
    {shadow && <>
      <defs><radialGradient data-testid="lunar-eclipse-illumination" id={gradient} gradientUnits="userSpaceOnUse" cx={offset.rightRad * scale}
        cy={-offset.upRad * scale} r={penumbra * scale}>
        {Array.from({length: 33}, (_, i) => <stop key={i} offset={i / 32} stopColor={colour(i / 32)}/>)}
      </radialGradient></defs>
      <circle r={radius} fill={`url(#${gradient})`} style={{ mixBlendMode: 'multiply' }}/>
    </>}
  </g>;
}
