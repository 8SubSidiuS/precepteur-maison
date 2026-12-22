'use client';

import { useId } from 'react';
import { DEG_TO_RAD } from '@/engines/cosmos/physics/constants';
import type { seasonGarden } from '@/engines/cosmos/physics/seasons';
import { sceneArt } from '../SkyPainting';

type Garden = ReturnType<typeof seasonGarden>;
export function shadowLength(metres: number) {
  const cm = Math.round(metres * 100);
  if (cm < 100) return cm + ' cm';
  return (cm / 100).toLocaleString('fr-FR') + ' m';
}

// Same scale on both axes. The centre of the Sun, tip and shadow end are collinear.
const width = 320, ground = 136, foot = 107, metre = 63, tip = ground - metre;
const end = (length: number) => foot + metre * length;
export const shadowPercent = (length: number) => 100 * end(length) / width;

interface Props {
  garden: Garden;
  view?: 'shadow' | 'beam' | 'guess' | 'answer';
  marks?: readonly number[];
  choice?: number | null;
}

export function NoonGarden({ garden, view = 'shadow', marks, choice }: Props) {
  const id = useId();
  const { shadowM, noonAltitudeDeg } = garden;
  const angle = noonAltitudeDeg * DEG_TO_RAD;
  const sin = Math.sin(angle), cos = Math.cos(angle);
  const altitude = Math.round(noonAltitudeDeg);
  const shadowX = end(shadowM);
  const beam = view === 'beam';
  // A parallel bundle 24 units across, orthogonal to its direction. Its
  // footprint is longer when light arrives obliquely, even for the same beam.
  const half = 12 / sin, middle = 202;
  const sunX = beam ? middle - 128 * cos : foot - 61 * cos;
  const sunY = beam ? ground - 128 * sin : tip - 61 * sin;
  const description = beam ? 'rayons à ' + altitude + '° au-dessus du sol. Le trait blanc montre la largeur éclairée.'
    : 'Soleil à ' + altitude + '° ' + (altitude > 55 ? '(haut)' : altitude < 35 ? '(bas)' : '(à mi-hauteur)')
      + '. Bâton de 1 m.' + (view === 'guess' ? ' Où finit son ombre ?' : ' Ombre de ' + shadowLength(shadowM) + '.');
  return <svg className="noon-garden" viewBox="0 0 320 160" role="img" aria-label={'À midi solaire, ' + description}>
    <defs>
      <radialGradient id={id+'-sun'}>
        <stop stopColor="#ffffff"/><stop offset=".2" stopColor="#fffcd7" stopOpacity=".93"/>
        <stop offset=".45" stopColor="#ffde8a" stopOpacity=".4"/><stop offset="1" stopColor="#ffe7ad" stopOpacity="0"/>
      </radialGradient>
      <linearGradient id={id+'-lacquer'}>
        <stop stopColor="#802115"/><stop offset=".13" stopColor="#ff804a"/><stop offset=".25" stopColor="#fff6c1"/>
        <stop offset=".37" stopColor="#ff5220"/><stop offset=".72" stopColor="#d92614"/><stop offset="1" stopColor="#570f14"/>
      </linearGradient>
      <linearGradient id={id+'-rim'}>
        <stop stopColor="#ac7045"/><stop offset=".28" stopColor="#fffbe7"/><stop offset=".58" stopColor="#ffe4a3"/><stop offset="1" stopColor="#8d5225"/>
      </linearGradient>
      <linearGradient id={id+'-light'} x2="0" y2="1">
        <stop stopColor="#fff6ae" stopOpacity=".96"/><stop offset="1" stopColor="#ffcb4b" stopOpacity=".54"/>
      </linearGradient>
    </defs>
    <rect width="320" height="160" fill="#699dc2"/>
    <rect y="120" width="320" height="40" fill="#edc994"/>
    <image href={sceneArt('terrasse')} width="320" height="160" preserveAspectRatio="xMidYMid slice"/>
    <rect width="320" height="160" fill="#111934" opacity={0.05 + .37 * (1 - sin)}/>
    <g transform={`translate(${sunX} ${sunY})`}>
      <circle r="46" fill={`url(#${id}-sun)`}/>
      <circle r="9" fill="#fffdf3"/>
    </g>
    {!marks && <g className="garden-measure">
      <rect x="176" y="9" width="135" height="27" rx="6" fill="#08203c" opacity=".88"/>
      <text x="243.5" y="27.5" textAnchor="middle" fill="#fff8d5" fontSize="16" fontWeight="700">
        {beam ? 'Midi · '+altitude+'°' : 'Ombre '+shadowLength(shadowM)}
      </text>
    </g>}
    {beam ? <>
      <polygon points={[-1,1].map(side => [sunX + side*12*sin, sunY - side*12*cos].join(',')).join(' ')
        + ` ${middle+half},${ground} ${middle-half},${ground}`} fill={`url(#${id}-light)`}/>
      {[-1,0,1].map(side => <line key={side} x1={sunX + side*12*sin} y1={sunY - side*12*cos}
        x2={middle + side*half} y2={ground} stroke="#fff9bc" strokeWidth="2"/>)}
      <rect x={middle-half-3} y={ground-5} width={2*half+6} height="10" rx="3" fill="#412e2b"/>
      <line x1={middle-half} x2={middle+half} y1={ground} y2={ground} stroke="white" strokeWidth="5"/>
    </> : <>
      {view !== 'guess' && <g className="noon-result">
        <g fill="#142039">
          <path d={`M${foot} ${ground-3}L${shadowX} ${ground-6}v12L${foot} ${ground+3}Z`} opacity=".35"/>
          <path d={`M${foot} ${ground-3}L${shadowX} ${ground-4}v8L${foot} ${ground+3}Z`} opacity=".81"/>
        </g>
        <path d={`M${sunX} ${sunY} L${shadowX} ${ground}`} stroke="#653614" strokeOpacity=".62" strokeWidth="3.6"/>
        <path d={`M${sunX} ${sunY} L${shadowX} ${ground}`} stroke="#fff7a4" strokeWidth="2.1"/>
        <circle cx={shadowX} cy={ground} r="4.3" stroke="#432d18" strokeWidth="1.6" fill="#fff6a6"/>
      </g>}
      <ellipse cx={foot} cy={ground} rx="8" ry="3" fill="#431d16" opacity=".45"/>
      <rect className="garden-stick" x={foot-5} y={tip} width="10" height={metre} rx="2" fill={`url(#${id}-lacquer)`} stroke="#782618" strokeWidth=".6"/>
      {[0, 7, 46, 53].map(h => <rect key={h} x={foot-5.2} y={tip+h} width="10.4" height="3" rx=".7" fill={`url(#${id}-rim)`}/>)}
      {marks?.map((length, i) => <g key={length}>
        <path d={`M${end(length)} 145v15`} stroke="#21344c" strokeWidth="3" strokeDasharray={choice === i ? undefined : '3 2'}/>
        {choice === i && <circle cx={end(length)} cy="145" r="4" fill="#8de0d6" stroke="#102a47" strokeWidth="2"/>}
      </g>)}
    </>}
  </svg>;
}
