import { sceneArt } from '../SkyPainting';
import { LIGHT_YEAR_METERS, PARSEC_METERS } from '@/engines/cosmos/physics/constants';

const timeNumber = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 3 });
const distanceNumber = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 });
export const lightYearsPerKpc = 1000 * PARSEC_METERS / LIGHT_YEAR_METERS;

export function displayTime(time: number) {
  if (time === 0) return 'Aujourd’hui';
  if (time < 1) {
    const millions = Math.round(time * 1000);
    return millions + (millions <= 1 ? ' million d’années' : ' millions d’années');
  }
  return timeNumber.format(time) + (time < 2 ? ' milliard d’années' : ' milliards d’années');
}

export function distanceInLightYears(kpc: number) {
  return distanceNumber.format(1000 * Math.round(kpc * lightYearsPerKpc / 1000));
}

// Symbols identify model centres. Their size and shape do not predict a galaxy's morphology.
export function GalaxyCentre({ x, y, kind, scale = 1 }: {
  x: number; y: number; kind: 'MW' | 'M31' | 'common'; scale?: number;
}) {
  const common = kind === 'common';
  const color = common ? '#f5e1f8' : kind === 'MW' ? '#f7ce78' : '#acccff';
  return <g transform={`translate(${x} ${y}) scale(${scale})`} aria-hidden="true">
    <g transform={`rotate(${kind === 'M31' ? -34 : -15})`} fill={color}>
      <image href={sceneArt('spirale')} x="-18" y="-9" width="36" height="18"
        preserveAspectRatio="none" style={{mixBlendMode:'screen'}} />
      <ellipse rx="14" ry="7" opacity=".22" />
      {common ? <ellipse rx="7" ry="4" fill="none" stroke={color} strokeWidth="1.3" />
        : <g fill="none" stroke={color} opacity=".7" strokeWidth=".9" strokeLinecap="round">
          <path d="M0 0C4 -4 12 -3 10 0S-2 6 -13 3" />
          <path d="M0 0C-4 4 -12 3 -10 0S2 -6 13 -3" />
        </g>}
    </g>
    {kind === 'M31' ? <path d="M0 -3.8L3.8 0 0 3.8 -3.8 0Z" fill={color} />
      : <circle r={common ? 3.3 : 2.9} fill={color} />}
  </g>;
}
