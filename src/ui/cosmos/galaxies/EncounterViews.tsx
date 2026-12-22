import { useId } from 'react';
import { M31_FUSION, M31_PASSAGE, type M31Case } from '@/engines/cosmos/galaxies/m31';
import { SpaceWash, sceneArt } from '../SkyPainting';
import { displayTime, distanceInLightYears } from './GalaxyCentre';
import { encounter } from './encounterTime';

function Pair({ orbit, time, number }: { orbit: M31Case; time: number; number: number }) {
  const id = useId();
  const { distance, movement, left, right } = encounter(orbit, time);
  const reading = distance === null ? 'Un centre commun' : distanceInLightYears(distance);
  const description = distance === null ? reading : reading + ' années-lumière';
  return <div className="encounter-pair">
    <div><strong>Essai {number}</strong><span>{movement}</span></div>
    <svg viewBox="0 0 328 118" role="img" aria-label={`Essai ${number}. ${description}. ${movement}.`}>
      <SpaceWash width={328} height={118}/>
      <defs>
        <radialGradient id={id+'-core'}>
          <stop stopColor="#fffce7"/><stop offset=".1" stopColor="#ffe4cf" stopOpacity=".93"/>
          <stop offset=".24" stopColor="#febfb1" stopOpacity=".62"/><stop offset=".6" stopColor="#cc95fb" stopOpacity=".18"/>
          <stop offset="1" stopColor="#7d81d6" stopOpacity="0"/>
        </radialGradient>
        <radialGradient id={id+'-fade'}>
          <stop offset=".5" stopColor="white"/>
          <stop offset="1" stopColor="white" stopOpacity="0"/>
        </radialGradient>
        <mask id={id+'-disk'} maskContentUnits="objectBoundingBox">
          <rect width="1" height="1" fill={`url(#${id}-fade)`}/>
        </mask>
        <linearGradient id={id+'-link'} gradientUnits="userSpaceOnUse" x1={left} x2={right ?? 164}><stop stopColor="#ffe09b"/><stop offset="1" stopColor="#9ccfff"/></linearGradient>
      </defs>
      {right === null ? <g transform="translate(164 59)">
        <g transform="rotate(-20)" style={{mixBlendMode:'screen'}}>
          <ellipse rx="87" ry="47" fill={`url(#${id}-core)`}/>
          <image mask={`url(#${id}-disk)`} style={{mixBlendMode:'screen'}} href={sceneArt('spirale')} x="-53" y="-36" width="106" height="72" opacity=".54" preserveAspectRatio="none"/>
          <ellipse rx="61" ry="36" fill={`url(#${id}-core)`}/>
        </g>
        <circle r="8" fill="none" stroke="#181329" strokeWidth="3.5"/>
        <circle r="8" fill="none" stroke="#fff1ff" strokeWidth="1.8"/>
      </g> : <>
        <g style={{mixBlendMode:'screen'}}>
          <image mask={`url(#${id}-disk)`} style={{mixBlendMode:'screen'}} href={sceneArt('spirale')} x={left-52} y="14" width="104" height="90"
            transform={`rotate(-18 ${left} 59)`} preserveAspectRatio="none"/>
          <ellipse cx={right} cy="59" rx="60" ry="22" transform={`rotate(28 ${right} 59)`} fill={`url(#${id}-core)`} opacity=".35"/>
          <image mask={`url(#${id}-disk)`} style={{mixBlendMode:'screen'}} href={sceneArt('andromede')} x={right-62} y="33" width="124" height="52"
            transform={`rotate(28 ${right} 59)`} preserveAspectRatio="none"/>
        </g>
        <path d={`M${left} 59H${right}`} stroke="#091325" strokeWidth="3.5"/>
        <path d={`M${left} 59H${right}`} stroke={`url(#${id}-link)`} strokeWidth="1.7"/>
        <g stroke="#071126" strokeWidth="3.3" paintOrder="stroke">
          <path d={`M${left} 19V59 M${right} 99V59`} strokeWidth="3.4"/>
          <path d={`M${left} 19V59`} stroke="#ffda87" strokeWidth="1.6"/>
          <path d={`M${right} 99V59`} stroke="#90d5ff" strokeWidth="1.6"/>
          <circle cx={left} cy="17" r="6.5" fill="#ffda87"/>
          <path transform={`translate(${right} 101)`} d="M0 -8L8 0 0 8 -8 0Z" fill="#90d5ff"/>
        </g>
      </>}
    </svg>
    <div className="encounter-distance">{reading}</div>
  </div>;
}

export function EncounterViews({ time, compact = false }: { time: number; compact?: boolean }) {
  return <figure className="encounter-views">
    <figcaption>{!compact && <strong>{time === 0 ? displayTime(time) : 'Dans ' + displayTime(time)}</strong>}
      <span className="encounter-key"><span>● Voie lactée</span><span>◆ Andromède</span></span>
    </figcaption>
    <div className="encounter-duo">
      <Pair orbit={M31_FUSION} number={1} time={time}/>
      <Pair orbit={M31_PASSAGE} number={2} time={time}/>
    </div>
    <p>Distance entre les centres en années-lumière. Les astronomes ne connaissent pas la distance exacte d’Andromède : chaque essai part donc d’une valeur possible, un peu différente.</p>
  </figure>;
}
