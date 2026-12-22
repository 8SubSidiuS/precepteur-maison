'use client';

import { useId } from 'react';
import { sceneArt, SpaceWash } from '../SkyPainting';
import type { CometFrame, Point } from './cometFrame';

// Draw faint streamers around the axis computed from the solar wind. Fractional
// widths are illustrative. No random numbers or animation loop when paused.
function Plasma({ tip: [x,y] }: { tip: Point }) {
  const id = useId();
  const length = Math.hypot(x,y);
  return <g transform={`rotate(${Math.atan2(y,x)*180/Math.PI})`} data-halley-gas="">
    <defs>
      <linearGradient id={id} gradientUnits="userSpaceOnUse" x1="0" x2={length}>
        <stop stopColor="#f4ffff"/><stop offset=".18" stopColor="#70eaff"/>
        <stop offset=".5" stopColor="#379bff"/><stop offset=".88" stopColor="#356dff" stopOpacity=".45"/>
        <stop offset="1" stopColor="#3674ff" stopOpacity="0"/>
      </linearGradient>
    </defs>
    <g fill="none" stroke={`url(#${id})`}>
      {[28,21,15,10,7,5,3,1.3].map((w,i) =>
        <path key={w} d={`M0 0H${length}`} strokeWidth={w} opacity={.04+Math.pow(i/7,3)*.51}/>)}
      {Array.from({ length: 19 }, (_,i) => {
        const shift = i-9;
        return <path key={i} d={`M0 0Q42 ${shift*.81} 87 ${shift*.54} T${length} ${shift*1.6}`}
          strokeWidth={i%3 === 0 ? .9 : .4} opacity={.36-.023*Math.abs(shift)} />;
      })}
      <path d={`M0 0H${length*.8}`} stroke="white" opacity=".32" strokeWidth=".6"/>
    </g>
  </g>;
}

function DustFan({ tracks }: { tracks: Point[][] }) {
  const id = useId();
  const [x,y] = tracks[0][tracks[0].length-1];
  return <g data-halley-dust="">
    <defs>
      <linearGradient id={id} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2={x} y2={y}>
        <stop stopColor="#fffadf"/><stop offset=".27" stopColor="#ffdc96"/>
        <stop offset=".65" stopColor="#ffb452" stopOpacity=".86"/><stop offset="1" stopColor="#f49851" stopOpacity=".18"/>
      </linearGradient>
    </defs>
    {tracks.map((group,i) => {
      const trail = 'M0 0L'+group.map(p=>p.join(',')).join(' ');
      return <g key={i} opacity={1/(1+.38*i)}>
        <g fill="none" stroke={`url(#${id})`} strokeLinejoin="round" strokeLinecap="round">
          {[32,24,18,14,10,6,3,1].map((w,j) => <path key={w} d={trail} strokeWidth={w} opacity={.046+.25*(j/7)**2}/>)}
        </g>
        {group.map(([dx,dy],j) => <circle key={j} cx={dx} cy={dy} fill="#fff0bd" r={j%3 === 1 ? 1.22 : .64} />)}
      </g>;
    })}
  </g>;
}

export function CometLens({ frame, wind }: { frame: CometFrame; wind: boolean }) {
  const id = useId();
  return <svg className="halley-lens" viewBox="0 0 344 181" role="img" aria-label={wind
    ? 'Loupe. Le gaz chargé file vers le bas à droite. Les poussières dorées dessinent une courbe au-dessus.'
    : 'Loupe sans vent solaire. La queue bleue a disparu. Le nuage autour du noyau et les poussières restent.'}>
    <SpaceWash width={344} height={181}/>
    <defs>
      <radialGradient id={id}>
        <stop stopColor="#fff"/><stop offset=".09" stopColor="#f4fff6"/>
        <stop offset=".23" stopColor="#82fff1" stopOpacity=".8"/>
        <stop offset=".45" stopColor="#28dcce" stopOpacity=".35"/>
        <stop offset="1" stopColor="#117e91" stopOpacity="0"/>
      </radialGradient>
    </defs>
    <g transform="translate(48 77)">
      <DustFan tracks={frame.lens.dust}/>
      {wind && <Plasma tip={frame.lens.ions}/>}
      <circle r={28 + 22*frame.glow} fill={`url(#${id})`}/>
      <circle r="4" fill="white"/>
    </g>
    <g stroke="#ffdd86" strokeWidth="2" fill="none" strokeLinecap="round">
      <path d="M30 68L8 57l10-2M8 57l4 9"/>
    </g>
    <text x="9" y="44" fontSize="13.5" fontWeight="600" fill="#ffdd86">Vers le Soleil</text>
  </svg>;
}

export function CometNucleus({ jets }: { jets: boolean }) {
  return <svg className="halley-lens" viewBox="0 0 344 181" role="img"
    aria-label="Vue d’artiste. Deux jets de poussière partent de la surface éclairée d’un noyau de comète.">
    <rect width="344" height="181" fill="#0b101b" />
    <image href={sceneArt('jets')} width="344" height="181" preserveAspectRatio="xMidYMid slice" />
    {jets && <path d="M16 20L87 97M181 55L180 6" stroke="#fff4b1" strokeDasharray="3 4" strokeWidth="1.5" />}
    {(jets ? [[87,97],[181,55]] : [[215,93]]).map(([cx,cy]) =>
      <circle key={cx} cx={cx} cy={cy} r="11" stroke="#ffe29d" strokeWidth="2" fill="none"
        style={{filter:'drop-shadow(0 1px 2px #001324)'}}/>)}
    <text x="329" y="169" fontSize="12" textAnchor="end" fill="#ebf2ff" stroke="#0a1828" strokeWidth="3"
      paintOrder="stroke">Vue d’artiste</text>
  </svg>;
}
