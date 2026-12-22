import { useId } from 'react';
import { fish, type Guest } from '@/engines/piko/fish';
import s from './piko.module.css';

export function description(guest: Guest) {
  const { color, mark, tail } = fish[guest];
  return color + ' · ' + mark + ' · queue ' + tail;
}

/** All three cues also have text labels. Use the same drawing for training, tests and play. */
export function Visitor({ guest }: { guest: Guest }) {
  const { color, mark, tail } = fish[guest];
  const id = useId().replace(/:/g, '');
  const gold = color === 'jaune';
  const rim = gold ? '#87421b' : '#173967';
  const fin = gold ? '#ff9943' : '#629aff';
  return <svg viewBox="0 0 180 114" aria-hidden="true" focusable="false" className={s.visitor}>
    <defs>
      <linearGradient id={id + 'body'} x2=".28" y2="1">
        <stop stopColor={gold ? '#fff993' : '#b4f7ff'}/>
        <stop offset=".52" stopColor={gold ? '#ffcd34' : '#54bfff'}/>
        <stop offset="1" stopColor={gold ? '#ff9940' : '#4187ed'}/>
      </linearGradient>
    </defs>
    <g stroke={rim} strokeWidth="3.3" strokeLinejoin="round" strokeLinecap="round" fill={fin}>
      <path d="M58 31Q56 14 42 13C59 -1 88 7 96 24M72 85Q70 99 53 102Q85 115 99 87"/>
      {tail === 'ronde' ? <path d="M56 59C27 3 4 25 4 58S22 114 56 59Z"/>
        : <path d="M57 58Q31 20 4 17L22 58L4 100Q33 96 57 58Z"/>}
      <path d="M44 56L21 42M44 62L21 76" fill="none" stroke="#fff9bc" opacity=".8"/>
      <path d="M43 58C49 25 94 9 126 21C149 29 165 44 164 62C162 94 120 107 85 98Q50 89 43 58Z"
        fill={'url(#' + id + 'body)'}/>
      <path d="M57 76Q91 100 155 74C139 103 83 105 57 76" stroke="none" fill="#fff5da" opacity=".78"/>
      <path d="M71 32Q84 22 107 24" fill="none" stroke="#fff" opacity=".7" strokeWidth="5"/>
      <g fill="#fffde7" stroke="#243658" strokeWidth="3.6">
        {mark === 'étoile' ?
          <path d="M85 31L93 47L112 50L99 63L102 81L85 72L68 81L71 63L58 50L77 47Z"/>
          : <path d="M70 39Q65 57 73 78L84 82Q76 58 81 34ZM93 33Q88 57 96 82L108 80Q100 56 104 35Z"/>}
      </g>
      <circle cx="133" cy="48" r="13" fill="#fff" strokeWidth="2.6"/>
      <circle cx="136" cy="49" r="8" fill="#163048" stroke="none"/>
      <circle cx="138" cy="45" r="3" fill="white" stroke="none"/>
      <ellipse cx="124" cy="67" rx="8" ry="4.3" fill="#ff8083" stroke="none"/>
      <path d="M139 67Q145 75 153 65" fill="none"/>
      <path d="M166 49l5 -3M169 57l6 1" stroke="#fff" opacity=".82"/>
    </g>
  </svg>;
}

export function Shoal({ guests, caption }: { guests: readonly Guest[]; caption?: (guest: Guest) => string }) {
  return <div className={s.shoal} data-count={guests.length}>
    <svg viewBox="0 0 600 360" preserveAspectRatio="none" aria-hidden="true" className={s.seabed}>
      <path fill="#d9fff3" opacity=".36" d="M0 0H120L0 190ZM205 0H346L80 360H0ZM442 0H498L348 320H282Z"/>
      <path d="M0 11Q46 27 101 14T209 12T325 12T445 12T560 11L600 5V0H0Z" fill="#d2fff3" opacity=".6"/>
      <path d="M0 278Q90 250 240 325Q311 343 442 287Q525 250 600 252V360H0" fill="#176979" opacity=".68"/>
      <g fill="none" stroke="#dfffff" opacity=".6" strokeWidth="3">
        {[[89,85,5],[74,69,11],[93,45,7],[32,132,9],[325,73,11],[310,106,5],[469,49,7],[539,88,11],[512,119,6]].map(
          ([x,y,r]) => <circle key={x} cx={x} cy={y} r={r}/>)}
      </g>
      {[0,1].map(side => <g key={side} transform={side ? 'translate(600 16) scale(-1 1)' : undefined}>
        <path d="M27 362C64 238 -15 255 12 203C66 244 85 330 48 351Q39 320 118 251Q110 322 62 368" fill="#16887e"/>
        <path d="M0 349Q52 313 168 334Q249 352 315 352V360H0" fill="#105160"/>
        <path d="M56 350Q68 326 58 282M61 322Q97 313 97 288M62 310Q28 311 31 288" fill="none"
          stroke={side ? '#ffc168' : '#ff8482'} strokeWidth="11" strokeLinecap="round"/>
      </g>)}
    </svg>
    {guests.map(name => <figure key={name}>
      <Visitor guest={name}/>
      <figcaption><strong>{name}{caption && <span> → {caption(name)}</span>}</strong>
        <span>{description(name)}</span>
      </figcaption>
    </figure>)}
  </div>;
}
