import { PaintedBody, SkyWash, SpaceWash } from './SkyPainting';
import { EARTH_OBLIQUITY_DEG } from '@/engines/cosmos/physics/seasons';
import { CometPassage } from './solar/CometPassage';
import { SeasonGlobe } from './solar/SeasonViews';
import { sceneArt } from './HorizonWindow';
import type { ReactNode } from 'react';
import type { ObservatoryLab } from './ObservatoryNavigation';

const gold = '#ffda87';
const ice = '#a2deeb';
const pale = '#f3efe2';

function Sun({ x, y = 44 }: { x: number; y?: number }) {
  return <PaintedBody body="sun" x={x} y={y} r={16} />;
}

function Earth({ x, y = 44, radius = 20 }: { x: number; y?: number; radius?: number }) {
  return <g transform={`translate(${x} ${y})`}>
    <PaintedBody body="earth" r={radius} />
    <path d={`M0 ${-radius}a${radius} ${radius} 0 0 1 0 ${2*radius}Z`} fill="#101c32" opacity=".66" />
  </g>;
}

function Arrow({ x, y, length, angle = 0 }: { x: number; y: number; length: number; angle?: number }) {
  return <path transform={`translate(${x} ${y}) rotate(${angle})`} d={`M0 0h${length}m-5 -4 5 4-5 4`}
    fill="none" stroke={gold} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />;
}

function Galaxy({ x, inclined = false }: { x: number; inclined?: boolean }) {
  return <image href={sceneArt('spirale')} x={x-34} y={inclined ? 27 : 13} width="68" height={inclined ? 30 : 58}
    preserveAspectRatio="none" transform={inclined ? `rotate(-27 ${x} 42)` : undefined} style={{mixBlendMode:'screen'}} />;
}

const sketches: Record<Exclude<ObservatoryLab, 'cometes'>, { viewpoint: string; caption: string; drawing: ReactNode }> = {
  marees: {
    viewpoint: 'Vu de l’espace',
    caption: 'La Terre reste fixe : tu éloignes la Lune le long du trait pointillé pour voir l’effet sur l’océan.',
    drawing: <><path d="M54 43H283" stroke="#768ca3" strokeDasharray="3 5"/><Earth x={48}/>
      <PaintedBody body="moon" x={163} y={44} r={9} /><circle cx="273" cy="44" r="9" fill="none" stroke={pale} strokeDasharray="3 2"/>
      <Arrow x={181} y={43} length={70}/><text x="48" y="85">Terre</text><text x="163" y="85">1. Lune</text><text x="270" y="85">2. Plus loin</text></>,
  },
  crepuscule: {
    viewpoint: 'Vu de côté',
    caption: 'Compare ce qu’on voit au sol et tout en haut du nuage au même instant.',
    drawing: <><Sun x={58} y={55}/><path d="M4 62Q51 50 99 56T196 57Q241 53 316 65V96H4Z" fill="#31515a"/>
      <image href={sceneArt('nuage')} x="175" y="-10" width="78" height="59" preserveAspectRatio="none" />
      <path d="M213 36v21" stroke={ice} strokeDasharray="2 3"/><text x="96" y="84">1. Au sol</text><text x="262" y="50">2. Haut du nuage</text></>,
  },
  'fuseaux-horaires': {
    viewpoint: 'Vu de l’espace',
    caption: 'Au même instant, une ville est éclairée par le Soleil pendant que l’autre est dans la nuit.',
    drawing: <><Sun x={45}/><Arrow x={78} y={44} length={28}/><Earth x={164} radius={32}/>
      <circle cx="144" cy="36" r="5" fill="#172332" stroke={gold} strokeWidth="2"/><path d="m181 41 6 6-6 6-6-6Z" fill={ice}/>
      <path d="M141 40l-31 22H74M187 48l27 14h32" stroke={pale} fill="none"/>
      <text x="75" y="84">Ma ville (jour)</text><text x="248" y="84">Autre ville (nuit)</text></>,
  },
  saisons: {
    viewpoint: 'Vu de l’espace (juin)',
    caption: 'En juin, l’axe penché tourne le jardin du nord davantage vers le Soleil que celui du sud.',
    drawing: <><Sun x={48}/><Arrow x={82} y={43} length={47}/>
      <SeasonGlobe x={177} y={44} radius={31} resolution={96} roll={EARTH_OBLIQUITY_DEG}
        view={{latitude: 0, longitude: 90}} sun={{latitude: EARTH_OBLIQUITY_DEG, longitude: 0}}/>
      <g transform={`rotate(${-EARTH_OBLIQUITY_DEG} 177 44)`}>
        <path d="M177 4v80" stroke={pale}/><path d="M146 44h62" stroke={pale} strokeDasharray="2 3"/>
        <circle cx="177" cy="22" r="4" fill={gold}/><circle cx="177" cy="66" r="4" fill={ice}/>
      </g>
      <path d="M173 24l41-7h15" fill="none" stroke={gold}/>
      <path d="M190 64h39" fill="none" stroke={ice}/>
      <text x="266" y="21">Jardin nord</text><text x="266" y="70">Jardin sud</text></>,
  },
  orbites: {
    viewpoint: 'Vu de dessus',
    caption: 'Une seule planète sur son orbite ovale : compare sa vitesse près du Soleil (orange) et loin de lui (violet).',
    drawing: <><ellipse cx="150" cy="49" rx="52" ry={52 * Math.sqrt(0.75)} fill="none" stroke={ice} strokeWidth="2"/>
      <Sun x={176} y={49}/><circle cx="202" cy="49" r="5" fill="#fda876"/><circle cx="98" cy="49" r="5" fill="#bcc5ff"/>
      <path d="M92 49H58m151 0h50" stroke={pale}/><text x="53" y="69">Loin du Soleil</text><text x="263" y="69">Près du Soleil</text></>,
  },
  'matiere-noire': {
    viewpoint: 'Vu de l’espace',
    caption: 'Cercle doré = calcul sans halo · Point turquoise = ton calcul. Ils partent ensemble sur le même anneau.',
    drawing: <><Galaxy x={118}/><ellipse cx="118" cy="42" rx="66" ry="25" fill="none" stroke={ice} strokeDasharray="3 3"/>
      <circle cx="184" cy="42" r="6" fill="none" stroke={gold} strokeWidth="2"/><circle cx="184" cy="42" r="3" fill={ice}/><path d="M190 38h22" stroke={gold}/><text x="257" y="43">Départ commun</text>
      <path d="M118 46v19" stroke={pale}/><text x="118" y="86">Centre de la galaxie</text></>,
  },
  m31: {
    viewpoint: 'Vu de l’espace',
    caption: 'Chaque spirale est une galaxie entière. Le pointillé doré mesure l’écart entre leurs deux centres.',
    drawing: <><path d="M65 42H251" stroke={gold} strokeDasharray="4 4"/><Galaxy x={65}/><Galaxy x={251} inclined/>
      <text x="65" y="85">Voie lactée</text><text x="251" y="85">Andromède</text></>,
  },
};

export function LessonSketch({ topic }: { topic: ObservatoryLab }) {
  if (topic === 'cometes') return <div className="max-w-xl"><CometPassage day={-40} wind/>
    <p className="mt-2 text-sm">La flèche blanche montre où avance le noyau de Halley sur son orbite en pointillés.</p></div>;
  const { viewpoint, drawing, caption } = sketches[topic];
  return <figure className="mx-0 max-w-xl overflow-hidden rounded-xl bg-[#122236] text-[#eff3f5]">
    <svg viewBox="0 0 320 100" aria-hidden="true" className="mx-auto block w-full max-w-sm" fill="currentColor" textAnchor="middle" fontSize="13">
      {topic === 'crepuscule' ? <g opacity=".55"><SkyWash width={320} height={100} daylight={.56} /></g> : <SpaceWash width={320} height={100} />}
      {drawing}
      <text x="8" y="15" textAnchor="start" fill="#cbd5e1" fontSize="11.5" fontWeight="600" paintOrder="stroke" stroke="#122236" strokeWidth="3">{viewpoint}</text>
    </svg>
    <figcaption className="px-4 pb-3 text-sm leading-snug">{caption}</figcaption>
  </figure>;
}
