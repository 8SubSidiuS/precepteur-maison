import type { CSSProperties, ReactNode } from 'react';
import { isGesture, isTrail } from '@/engines/piko/scene';
import type { Step } from '@/shared/piko-scene';
import { Friend } from './Friends';
import s from './piko.module.css';

/** What the lagoon shows now: the current beat, and the visitors and clothes that stay until the end. */
export type Beat = { id: string; steps: Step[]; stays: Step['act'][] };
const colors = { lagon: '#2ee9e5', corail: '#ff7584', soleil: '#ffcf36', lilas: '#d1a2ff' };
const natural = { etoiles: '#ffcf36', coeurs: '#ff7584', bulles: '#c5fbff', fleurs: '#ffb5d8', notes: '#d1a2ff', neige: '#ffffff' };
const beat = { lent: '1.7s', normal: '1.1s', vite: '.65s' };
const shows = (now: Beat, act: Step['act']) => now.stays.includes(act) || now.steps.some(step => step.act === act);

function Shape({ act }: { act: keyof typeof natural }) {
  if (act === 'bulles') return <g><circle r="9" fillOpacity=".53"/><path d="M-5 -2L-2 -5" strokeWidth="3"/></g>;
  if (act === 'coeurs') return <path d="M0 10C-23 -4 -6 -16 0 -7C6 -16 23 -4 0 10Z"/>;
  if (act === 'fleurs') return <g>{[0, 72, 144, 216, 288].map(d => <circle key={d} transform={'rotate(' + d + ')'} cy="-6" r="5"/>)}<circle r="4" fill="#ffdc57"/></g>;
  if (act === 'notes') return <path d="M-5 9a5 4 0 1 1 3 -4V-13L9 -16V5a5 4 0 1 1 -3 -4V-9L1 -7V5A5 4 0 0 1 -5 9Z"/>;
  if (act === 'neige') return <path d="M0 -11V11M-9.5 -5.5L9.5 5.5M-9.5 5.5L9.5 -5.5" strokeWidth="3.4"/>;
  return <path d="M0 -13L4 -4L13 0L4 4L0 13L-4 4L-13 0L-4 -4Z"/>;
}

/** Each gesture has its own group, so two gestures asked together really happen together. */
export function Posed({ now, children }: { now: Beat; children: ReactNode }) {
  return now.steps.filter(step => isGesture(step.act)).reduceRight<ReactNode>((inside, step) =>
    <g className={s[step.act]} style={{ '--beat': beat[step.pace], '--repeat': 1 } as CSSProperties}>{inside}</g>, children);
}

/** Behind Piko. Coordinates are those of the whole lagoon. */
export function Sky({ now }: { now: Beat }) {
  const burst = now.steps.find(step => step.act === 'artifice');
  const colorsOf = burst && burst.hue !== 'aucune' ? [colors[burst.hue]] : Object.values(colors);
  return <>
    {shows(now, 'arcenciel') && <g fill="none" strokeWidth="13" className={s.arrive}>
      {['#ff7584', '#ffab4a', '#ffe15c', '#7fdc83', '#58b7ef', '#b48cf0'].map((color, n) =>
        <path key={color} stroke={color} d={'M' + (72 + n * 13) + ' 250A' + (228 - n * 13) + ' ' + (205 - n * 13) + ' 0 0 1 ' + (528 - n * 13) + ' 250'}/>)}
    </g>}
    {burst && <g key={now.id + 'sky'}>{[[120, 82], [300, 48], [482, 86]].map(([x, y], n) => <g key={x} transform={'translate(' + x + ' ' + y + ')'}>
      <g className={s.burst} style={{ animationDelay: n * .22 + 's' }} stroke={colorsOf[n % colorsOf.length]} strokeWidth="5" strokeLinecap="round">
        {Array.from({ length: 10 }, (_, i) => <path key={i} transform={'rotate(' + i * 36 + ')'} d="M0 -16V-42"/>)}
      </g></g>)}</g>}
  </>;
}

/** On Piko's head and face. */
export function Costume({ now }: { now: Beat }) {
  return <g strokeLinejoin="round" strokeLinecap="round">
    {now.steps.some(step => step.act === 'rougit') && <g fill="#f2465b" opacity=".72" className={s.blush}>
      <ellipse cx="-50" cy="19" rx="18" ry="11"/><ellipse cx="50" cy="19" rx="18" ry="11"/></g>}
    {now.steps.some(step => step.act === 'rit') && <path d="M-17 15Q0 19 17 15Q4 50 -17 15" fill="#d84a55" stroke="#502a31" strokeWidth="3"/>}
    {now.steps.some(step => step.act === 'chante') && <ellipse cy="26" rx="10" ry="12" fill="#d84a55" stroke="#502a31" strokeWidth="3"/>}
    {now.steps.some(step => step.act === 'salue') && <g className={s.wave}>
      <path d="M58 70Q94 58 100 28Q103 14 90 17Q78 40 52 52Z" fill="#ffbc54" stroke="#823f35" strokeWidth="4"/></g>}
    {shows(now, 'lunettes') && <g fill="#173f52" fillOpacity=".82" stroke="#0c2731" strokeWidth="4">
      <path d="M-13 -1Q0 -8 13 -1" fill="none"/><circle cx="-36" cy="1" r="22"/><circle cx="36" cy="1" r="22"/>
      <path d="M-46 -7L-36 -14M26 -7L36 -14" stroke="#c9f4f4" strokeWidth="4"/></g>}
    {shows(now, 'chapeau') && <g fill="#6c4aa5" stroke="#33214f" strokeWidth="3.5">
      <path d="M-38 -50L-31 -108Q0 -119 31 -108L38 -50Z"/><path d="M-37 -62L38 -62L38 -50L-38 -50Z" fill="#ffcf36"/>
      <path d="M-66 -50Q0 -36 66 -50Q58 -34 0 -33Q-58 -34 -66 -50Z"/></g>}
  </g>;
}

/** Around Piko. Coordinates are relative to Piko. */
export function Trails({ now }: { now: Beat }) {
  return <>{now.steps.filter(step => isTrail(step.act)).map((step, row) => {
    const act = step.act as keyof typeof natural;
    return <g key={step.act + row} fill={step.hue === 'aucune' ? natural[act] : colors[step.hue]} stroke={act === 'neige' ? '#3f91b5' : 'white'}
      strokeWidth="2.4" strokeLinejoin="round" strokeLinecap="round">
      {[-1, 1].flatMap(side => [0, 1, 2, 3].map(n => <g key={side * (n + 1)}
        transform={'translate(' + side * (74 + 33 * n + row * 14) + ' ' + (-88 + n * n * 16 + row * 38) + ')'}>
        <g className={act === 'neige' ? s.fall : s.spark} style={{ animationDelay: n * .1 + row * .08 + 's' }}><Shape act={act}/></g></g>))}
    </g>;
  })}</>;
}

/** In front of the water. */
export function Company({ now }: { now: Beat }) {
  return <>
    {now.steps.some(step => step.act === 'cache') && <g className={s.arrive} strokeLinejoin="round">
      <path d="M190 306Q196 214 300 208Q404 214 410 306Q300 334 190 306Z" fill="#7fce5f" stroke="#2c6b41" strokeWidth="4"/>
      <path d="M300 210V312M300 246L238 290M300 246L362 290" fill="none" stroke="#4b9a4d" strokeWidth="5" strokeLinecap="round"/></g>}
    {(['crabe', 'poisson'] as const).map(act => shows(now, act) && <g key={act} transform={act === 'crabe' ? 'translate(478 338) scale(1.4)' : 'translate(150 338) scale(1.4)'}>
      <g className={s.arrive}><g className={s.breathe}><Friend index={act === 'crabe' ? 0 : 3}/></g></g></g>)}
  </>;
}
