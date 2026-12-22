import { useId, type CSSProperties, type ReactNode } from 'react';
import type { Show } from './game';
import { type Rule } from '@/shared/piko';
import { Friend } from './Friends';
import type { Guest } from '@/engines/piko/fish';
import { Visitor } from './Visitors';
import { Company, Costume, Posed, Sky, Trails, type Beat } from './SceneLayers';
import { PikoFace } from './PikoFace';
import s from './piko.module.css';

export type Reaction = { id: number; rule: Rule; preview?: boolean };
const colors = { lagon: '#2ee9e5', corail: '#ff7584', soleil: '#ffcf36', lilas: '#d1a2ff' };
function Flower({ x, y, scale = 1 }: { x: number; y: number; scale?: number }) {
  return <g transform={'translate(' + x + ' ' + y + ') scale(' + scale + ')'}>
    <ellipse rx="27" ry="6" fill="#006f74" opacity=".28" cy="3"/>
    <path d="M0 0L32 -3C22 -14 -40 -9 -34 0S13 11 31 2Z" fill="#bbdf65"/>
    <path d="M0 0Q-16 -9 0 -29Q16 -9 0 0" fill="#ec6995"/>
    <path d="M0 1Q-20 1 -21 -19Q-7 -16 0 -6Q9 -19 21 -19Q19 3 0 1" fill="#ffb5bd"/>
    <path d="M-19 -9Q0 10 18 -9Q1 -10 0 -16Q-6 -9 -19 -9" fill="#ffebce"/>
    <circle r="4.3" cy="-6" fill="#ff9f3f"/>
  </g>;
}
function Spark({ effect }: Pick<Rule, 'effect'>) {
  if (effect === 'bulles') return <g><circle r="9" fillOpacity=".53"/><path d="M-5 -2L-2 -5" strokeWidth="3" /></g>;
  if (effect === 'coeurs') return <path d="M0 10C-23 -4 -6 -16 0 -7C6 -16 23 -4 0 10Z"/>;
  if (effect === 'fleurs') return <g>{[0,72,144,216,288].map(d => <circle key={d} transform={'rotate(' + d + ')'} cy="-6" r="5"/>)}
    <circle r="4" fill="#ffdc57"/></g>;
  return <path d="M0 -13L4 -4L13 0L4 4L0 13L-4 4L-13 0L-4 -4Z"/>;
}

export function Lagoon({ days, flower, reaction, asleep, onTouch, friend, decor = 'lagon', duet, guest, beat }: {
  beat?: Beat;
  decor?: Show['set']; duet?: boolean; guest?: Guest;
  days: number; flower: boolean; reaction?: Reaction; asleep: boolean; onTouch?: () => void; friend?: number;
}) {
  const id = useId().replace(/:/g, '');
  const ref = (name: string) => 'url(#' + id + name + ')';
  const rule = reaction?.rule;
  const grown = days >= 3;
  const night = asleep || decor === 'etoiles';
  const sunset = !night && days >= 7 && days % 2 === 1;
  const body = (inside: ReactNode) => beat ? <Posed now={beat}>{inside}</Posed> :
    <g className={rule ? s[rule.move] : ''}><g className={rule && !guest ? s[rule.encore] + ' ' + s.encore : ''}>{inside}</g></g>;
  const scene = <svg viewBox="0 0 600 400" aria-hidden="true" focusable="false" className={s.scene}>
      <defs>
        <linearGradient id={id + 'sky'} x2="0" y2="1">
          <stop stopColor={night ? '#393473' : sunset ? '#8883e2' : '#61d8e6'} />
          <stop offset=".58" stopColor={night ? '#be88b9' : sunset ? '#ffbd99' : '#fff3bb'} />
        </linearGradient>
        <linearGradient id={id + 'water'} x2="0" y2="1">
          <stop stopColor={night ? '#a492ed' : '#94f3da'}/><stop offset="1" stopColor={night ? '#20385e' : '#119d9e'}/>
        </linearGradient>
        <linearGradient id={id + 'leaf'} x2="0" y2="1">
          <stop stopColor="#d2eb78"/><stop offset="1" stopColor="#6fc663"/>
        </linearGradient>
        <g id={id + 'branch'}>
          <path d="M0 0Q64 -65 126 -33Q58 -35 0 0" fill="#249985"/>
          <path d="M0 0Q47 -20 111 19Q41 23 0 0" fill="#105d66"/>
          <path d="M0 0Q35 8 51 59Q2 41 0 0" fill="#188979"/>
          <path d="M0 0Q83 -16 146 37Q64 32 0 0" fill="#38b580"/>
          <path d="M2 0L102 22" stroke="#9ada6d" strokeWidth="3"/>
        </g>
      </defs>
      <path fill={ref('sky')} d="M0 0H600V240H0Z"/>
      <g transform="translate(439 87)">
        <circle r="63" opacity=".16" fill="#fff6c1"/><circle r="49" opacity=".34" fill="#fff6c1"/>
        <circle r="37" fill={night ? '#ffefd4' : '#fff093'}/>
      </g>
      <g fill="#fffdf0" opacity={night ? .18 : .85}>
        <path d="M47 98Q50 81 80 82C88 40 148 45 150 78Q183 69 189 93Q224 95 226 102H48Z"/>
        <path d="M398 110Q406 99 438 100Q451 81 471 91C496 55 528 68 538 93Q572 90 575 110Z"/>
      </g>
      <path fill="#66c9b0" d="M0 117Q59 88 122 149T209 151Q256 93 316 144T413 173Q502 86 600 126V237H0Z"/>
      {[0,1].map(i => <g key={i} transform={i ? 'translate(600 7) scale(-1 1)' : undefined}>
        <path d="M0 124Q93 117 141 189Q186 170 219 221H0" fill="#2ea691"/>
        <path d="M0 152Q56 130 74 188Q102 165 130 204Q156 192 172 222H0" fill="#167b72"/>
        <g transform="translate(65 211) rotate(13)">
          <path d="M-6 0Q14 -71 0 -114Q24 -74 5 0" fill="#965a48"/>
          <path d="M0 -110Q-52 -166 -90 -98Q-28 -123 0 -110Q-82 -112 -64 -39Q-44 -82 0 -110Q49 -164 90 -97Q34 -109 0 -110Q74 -99 61 -39Q24 -87 0 -110" fill="#127569"/>
          <path d="M0 -110Q16 -172 70 -142Q26 -139 0 -110Q-25 -174 -61 -148Q-23 -136 0 -110" fill="#439e60"/>
          <circle cy="-106" r="7" fill="#c8793f"/><circle cx="10" cy="-103" r="6" fill="#f2a250"/>
        </g>
        <use href={'#' + id + 'branch'} transform="translate(-10 0) rotate(18) scale(1.13)"/>
      </g>)}
      {decor === 'etoiles' && <g fill="#fff5bb">
        {[[84,49],[140,67],[275,18],[250,89],[333,45],[214,38],[481,18],[509,55],[375,78],[548,29]].map(([x,y],i) =>
          <path key={i} transform={'translate(' + x + ' ' + y + ') scale(' + (i % 3 + 2)/4 + ')'} d="M0 -13Q1 -2 9 0Q1 2 0 13Q-1 2 -9 0Q-1 -2 0 -13"/>)}
      </g>}
      {decor === 'fete' && <g>
        <path d="M0 0Q300 88 600 0" stroke="#674551" strokeWidth="3" fill="none"/>
        {Array.from({ length: 13 }, (_, i) => <g key={i} transform={'translate(' + (24+i*46) + ' ' + (44-1.04*(i-6)**2) + ') rotate(' + (6-i)*2.5 + ')'}>
          <path d="M-17 0L0 29L17 0Z" fill={['#ff637f','#ffca45','#6654b5','#16ad9b'][i%4]} stroke="white" strokeWidth="2"/>
          <circle r="3" cy="10" fill="#fffede"/>
        </g>)}
      </g>}
      {beat && <Sky now={beat}/>}
      <path fill={ref('water')} d="M0 209Q140 225 304 210T600 211V400H0Z"/>
      <g stroke="#ecffda" strokeWidth="4" opacity=".65" strokeLinecap="round">
        {[[39,233,54],[141,248,14],[21,279,40],[436,227,51],[513,245,30],[450,268,74],[510,327,20],[70,350,68],[397,366,56],[186,378,46],[272,361,12]].map(([x,y,l]) =>
          <path key={x} d={'M' + x + ' ' + y + 'h' + l + 'm10 0h6'}/>)}
      </g>
      <ellipse cx="300" cy="321" rx="188" ry="32" fill="#117d76" opacity=".34"/>
      <path d="M110 304C121 246 496 250 490 302S109 368 110 304" fill="#177961"/>
      <path d="M110 300C123 245 487 246 490 297Q492 321 427 330L369 308L388 338C262 351 104 339 110 300" fill={ref('leaf')} stroke="#e1f59c" strokeWidth="4"/>
      <ellipse cx="300" cy="301" rx="102" ry="18" fill="#3c864a" opacity=".45"/>
      <Flower x={88} y={312} scale={.85}/><Flower x={549} y={290} scale={.67}/>
      {flower && <Flower x={445} y={309} scale={1.16}/>}
      {days >= 7 && <Flower x={167} y={325} />}
      <g transform="translate(300 188)">
        <g key={beat?.id ?? reaction?.id} style={{ '--beat': rule?.rhythm === 'vif' ? '.39s' : rule?.rhythm === 'double' ? '.48s' : '.86s',
          '--repeat': rule?.rhythm === 'double' ? 2 : 1 } as CSSProperties}>
          {body(
              <g transform={grown ? undefined : 'translate(0 10) scale(.91)'}>
                <path d="M37 62Q122 73 115 13C171 59 105 121 32 96Z" fill="#f78560" stroke="#823f35" strokeWidth="4"/>
                <path d="M62 88Q120 97 120 48" stroke="#ffc660" strokeWidth="7" fill="none" strokeLinecap="round"/>
                <path d="M-58 88Q-69 1 0 7Q63 7 62 88Q60 115 0 113Q-54 114 -58 88Z" fill="#fba245" stroke="#823f35" strokeWidth="4"/>
                <ellipse cy="76" rx="39" ry="34" fill="#ffe5a7"/>
                {[-1,1].map(n => <g key={n} transform={'scale(' + n + ' 1)'}>
                  <path d="M39 45Q83 48 73 70Q67 82 43 65" fill="#ffbc54" stroke="#823f35" strokeWidth="4"/>
                  <ellipse cx="42" cy="101" rx="21" ry="13" fill="#ffc360" stroke="#823f35" strokeWidth="4"/>
                </g>)}
                {grown && <path d="M-61 36Q-5 60 59 35L50 53L8 64L-49 57L-74 78L-83 58Z" fill={days >= 14 ? '#7250a1' : '#0c9189'} stroke="#263952" strokeWidth="3"/>}
                <g className={s.breathe}>
                  <PikoFace asleep={asleep} happy={(!!reaction || !!beat) && !asleep} blink={s.blink}/>
                  {beat && <Costume now={beat}/>}
                  {days >= 14 && !beat?.stays.includes('chapeau') && !beat?.steps.some(step => step.act === 'chapeau') && <path d="M-21 -54L-30 -80L-10 -69L0 -92L12 -69L30 -80L22 -54Z" fill="#ffe349" stroke="#934c26" strokeWidth="3"/>}
                </g>
              </g>)}
          {beat && <Trails now={beat}/>}
          {rule && <g fill={colors[rule.hue]} stroke="white" strokeWidth="2.4" strokeLinejoin="round">
            {[-1,1].flatMap(side => [0,1,2,3].map(n =>
              <g key={side * (n + 1)} transform={'translate(' + (side * (74 + 33 * n)) + ' ' + (-88 + n * n * 16) + ')'}>
                <g className={s.spark} style={{ animationDelay: n * .1 + 's' }}><Spark effect={rule.effect}/></g>
              </g>))}
          </g>}
          {rule?.trigger === 'gouter' && !reaction?.preview && <g className={s.fruit}>
            <circle cy="39" r="16" fill="#e24f42" stroke="#883543" strokeWidth="2"/>
            <path d="M0 26q0 -18 17 -16Q15 26 0 26" fill="#187c4a"/>
          </g>}
        </g>
      </g>
      {beat && <Company now={beat}/>}
      {asleep && <text x="355" y="114" fill="white" fontSize="27" fontWeight="bold">z Z</text>}
      <use href={'#' + id + 'branch'} transform="translate(-9 417) rotate(-44) scale(1.4)"/>
      <use href={'#' + id + 'branch'} transform="translate(605 415) scale(-1.45 1.45) rotate(-43)"/>
      {friend !== undefined && <g transform="translate(88 258) scale(1.34)">
        <ellipse rx="32" ry="5" cy="21" fill="#087479" opacity=".35"/>
        <g key={reaction?.id} style={{'--beat': '.75s', '--repeat': 2} as CSSProperties}
          className={duet && rule ? s[rule.move] : s.breathe}><Friend index={friend}/></g>
      </g>}
      {guest && <g transform="translate(22 218)">
        <ellipse cx="93" cy="96" rx="72" ry="11" fill="#087479" opacity=".32"/>
        <g className={s.breathe}><svg width="177" height="112"><Visitor guest={guest}/></svg></g>
      </g>}
      <Flower x={491} y={369} scale={1.18}/>
      {days >= 14 && <Flower x={115} y={380} scale={1.1}/>}
    </svg>;
  return onTouch
    ? <button type="button" className={s.lagoon} aria-label={asleep ? 'Réveiller Piko' : 'Caresser Piko'} onClick={onTouch}>{scene}</button>
    : <div className={s.lagoon} role="img" aria-label="Aperçu de Piko">{scene}</div>;
}
