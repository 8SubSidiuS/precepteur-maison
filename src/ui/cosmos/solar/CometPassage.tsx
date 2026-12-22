'use client';

import { useId, useMemo } from 'react';
import { DiagramSun, SpaceWash, sceneArt } from '../SkyPainting';
import { cometFrame, orbitPath, sunX, sunY, type CometFrame } from './cometFrame';
import { CometLens } from './CometLens';

export function CometPassage({ day, wind }: { day: number; wind: boolean }) {
  const frame = useMemo(() => cometFrame(day), [day]);
  return <CometOrbit frame={frame} wind={wind}/>;
}

export function CometOrbit({ frame, wind, predict = false }: { frame: CometFrame; wind: boolean; predict?: boolean }) {
  const id = useId();
  const { x, y, travel, glow, dust, ions: [tailX, tailY] } = frame;
  return <figure className="comet-passage">
    <svg viewBox="0 0 344 181" role="img" aria-label={predict
      ? 'Halley ' + (frame.day < 0 ? 'à gauche du Soleil' : frame.day > 0 ? 'à droite du Soleil' : 'au-dessus du Soleil') + '. La flèche blanche montre son mouvement.'
      : wind
      ? 'Halley sur son orbite. La flèche blanche suit son mouvement. La queue bleue pointe à l’opposé du Soleil.'
      : 'Même orbite sans vent solaire. Le gaz entoure encore le noyau et les grains dorés restent visibles.'}>
      <SpaceWash width={344} height={181}/>
      <defs>
        <radialGradient id={id+'-halo'}><stop stopColor="#ffefd6" stopOpacity=".92"/><stop offset=".38" stopColor="#b5e6e5" stopOpacity=".67"/><stop offset="1" stopColor="#8adce7" stopOpacity="0"/></radialGradient>
        <linearGradient id={id+'-gas'} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2={tailX} y2={tailY}>
          <stop stopColor="#ebfdff"/><stop offset=".45" stopColor="#6ec7ff"/><stop offset=".8" stopColor="#509dff"/><stop offset="1" stopColor="#4a8afa" stopOpacity=".12"/></linearGradient>
      </defs>
      <polyline points={orbitPath} fill="none" stroke="#9aafc1" strokeDasharray="3 4"/>
      {!predict && <line x1={sunX} y1={sunY} x2={x} y2={y} stroke="#ffe0a2" strokeWidth="1.3" strokeDasharray="2 3" opacity=".8"/>}
      <DiagramSun x={sunX} y={sunY} r={12}/>
      <text x={sunX} y={sunY+28} textAnchor="middle" fontSize="15" fill="#ffdfa1">Soleil</text>
      <g transform={`translate(${x} ${y})`}>
        {!predict && wind && <g opacity={.86+.14*glow} stroke={`url(#${id}-gas)`} strokeLinecap="butt">
          <path d={`M0 0 L${tailX-tailY*.1} ${tailY+tailX*.1} L${tailX+tailY*.1} ${tailY-tailX*.1}Z`}
            stroke="none" fill={`url(#${id}-gas)`} opacity=".42" />
          <line x2={tailX} y2={tailY} strokeWidth="14" opacity=".13"/>
          <line x2={tailX} y2={tailY} strokeWidth="7" opacity=".34"/>
          <line x2={tailX} y2={tailY} strokeWidth="3"><title>Queue d’ions</title></line>
        </g>}
        {!predict && dust.map((group, i) => {
          const points = '0,0 ' + group.map(g => g.point.join(',')).join(' ');
          return <g key={i} fill="#ffdda1">
            <g fill="none" strokeLinejoin="round" strokeLinecap="round">
              <polyline points={points} stroke="#ff9243" strokeWidth="14" opacity=".05"/>
              <polyline points={points} stroke="#ffbc65" strokeWidth="7" opacity=".17"/>
              <polyline points={points} stroke="#ffe0a6" strokeWidth="1.5" opacity=".48"/>
            </g>
            {group.filter(g => g.age % 2 === 0).map(g => {
              const [dx, dy] = g.point;
              return <circle key={g.age} cx={dx} cy={dy} r={i === 0 ? 1.6 : 1.1}
                opacity={Math.min(1, .45 + g.activity ** .25)}/>;
            })}
          </g>;
        })}
        <circle r={7+11*glow} fill={`url(#${id}-halo)`}/>
        <image href={sceneArt('noyau')} x="-8" y="-8" width="16" height="16" />
        <path d="M10 0H32m-6 -4 6 4-6 4" transform={`rotate(${travel})`}
          stroke="white" strokeWidth="2" fill="none" strokeLinecap="round"><title>Sens du mouvement</title></path>
        <text x="-4" y="25" textAnchor="end" fill="white" stroke="#172234" strokeWidth="3" paintOrder="stroke" fontSize="15">Halley</text>
      </g>
    </svg>
    <figcaption><span><b aria-hidden="true">➜</b> Voyage</span>{!predict && <CometKey wind={wind}/>}</figcaption>
  </figure>;
}

export function CometKey({ wind }: { wind: boolean }) {
  return <>
    <span className="comet-ion-key" data-absent={!wind} aria-label={wind ? undefined : 'Queue d’ions absente'}><i className="comet-gas" aria-hidden="true"/>Ions</span>
    <span><i className="comet-dust" aria-hidden="true"/> Poussières</span>
  </>;
}

export function CometDiscovery({ after }: { after: boolean }) {
  const frame = useMemo(() => cometFrame(0), []);
  return <figure className="comet-passage halley-compare">
    <CometLens frame={frame} wind={!after}/>
    <figcaption><CometKey wind={!after}/></figcaption>
  </figure>;
}
