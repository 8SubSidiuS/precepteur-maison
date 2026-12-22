/**
 * La tête de la loutre, partagée par le Navigateur et le Moussaillon (une seule identité : même crâne large et aplati, même museau
 * en coussinet, même nez, mêmes moustaches). Elle est dessinée dans le repère du Navigateur (centre en (60, 35)) ; le Moussaillon
 * la pose agrandie (× 1,22) : sa tête est aussi grosse que son corps. Ce qui change d'une allure à l'autre est le REGARD :
 * - Navigateur : yeux petits à paupière et un seul reflet franc, sourcils qui parlent, pas de joues ;
 * - Moussaillon : grands yeux ronds à deux reflets, joues roses (la seule exception hexadécimale du chantier : `g[fill="#ff8a8a"]`,
 *   exigée par `age.dom.test`), sourcils légers, mobiles pendant l’observation.
 */

import { PiecePeinte } from './PiecePeinte';
import { Regard } from './Regard';
import type { ReactNode } from 'react';
import { ellipse, Fin, FrontDegrade, mix, MOUS_TETE, NAV, PELAGE, R, traitEncre, useIdLocal } from '@/ui/illustrations/atelier';
import type { MascotMood } from './contract';
import type { FigureProps } from './figureTypes';
import { Oreille, type PartFn } from './parts';

export type Allure = 'navigateur' | 'moussaillon';

const A = {
  oreilleG: [39, 28],
  oreilleD: [81, 28],
  bouche: [60, 46],
} as const;

/** Oreilles dressées de l'écoute. */
const OREILLE_DRESSEE = {
  G: 'translate(-1.2 -2.2) rotate(-14 38 26)',
  D: 'translate(1.2 -2.2) rotate(14 82 26)',
} as const;

/* -------------------------------------------------------------------------- */
/* La bouche                                                                   */
/* -------------------------------------------------------------------------- */

function Bouche({ mood, speaking, v, P }: { mood: MascotMood; speaking: boolean; v: FigureProps['v']; P: PartFn }): ReactNode {
  if (speaking && v) {
    return P(
      'bouche',
      A.bouche,
      <>
        <path d={NAV.boucheParle} fill={PELAGE.encre} />
        <path d={NAV.langue} fill={R.langue} transform="translate(0 -1.8)" />
      </>,
    );
  }
  switch (mood) {
    case 'joie':
      return (
        <>
          <path d={NAV.boucheOuverte} fill={PELAGE.encre} />
          <path d={NAV.langue} fill={R.langue} />
        </>
      );
    case 'fier':
      return <path d={NAV.sourireLarge} {...traitEncre(1.5)} />;
    case 'curieux':
      return <ellipse {...ellipse(NAV.boucheO)} fill={PELAGE.encre} />;
    case 'ecoute':
      return <path d={NAV.boucheNeutre} {...traitEncre(1.4)} />;
    case 'soutien':
      return <path d={NAV.sourirePetit} {...traitEncre(1.4)} />;
    case 'endormi':
      return <path d={NAV.boucheDort} {...traitEncre(1.4)} />;
    default:
      return <path d={NAV.sourire} {...traitEncre(1.4)} />;
  }
}

/* -------------------------------------------------------------------------- */
/* La tête                                                                     */
/* -------------------------------------------------------------------------- */

/**
 * Ses oreilles (animables), le crâne et ses ombres, le museau en coussinet, le nez, le visage de l'humeur.
 */
export function Tete({
  allure,
  mood,
  notebook,
  speaking,
  v,
  P,
  fromRight,
}: {
  allure: Allure;
  mood: MascotMood;
  notebook: boolean;
  speaking: boolean;
  v: FigureProps['v'];
  P: PartFn;
  fromRight: boolean;
}) {
  const dressee = mood === 'ecoute';
  const mous = allure === 'moussaillon';
  const oreilleG = mous ? MOUS_TETE.oreilleG : NAV.oreilleG;
  const oreilleD = mous ? MOUS_TETE.oreilleD : NAV.oreilleD;
  const brows = mous ? (MOUS_TETE.sourcils[mood] || 'M44 25.9Q47.4 23.5 50.3 24.4M69.4 24.4Q73.2 23.2 76 26') : NAV.sourcils[mood].join('');
  const front = useIdLocal('front');
  return (
    <>
      <FrontDegrade id={front.id} />
      {P(
        'oreilleG',
        A.oreilleG,
        <g transform={dressee ? OREILLE_DRESSEE.G : undefined}>
          <Oreille e={oreilleG} />
        </g>,
      )}
      {P(
        'oreilleD',
        A.oreilleD,
        <g transform={dressee ? OREILLE_DRESSEE.D : undefined}>
          <Oreille e={oreilleD} />
        </g>,
      )}
      <PiecePeinte nom={allure} x={32.2} y={12.5} w={55.6} h={44.8} fond={front.url} />
      {/* joues roses du Moussaillon (a11y des âges : `age.dom.test`) : un aplat translucide, jamais en lavis étendu */}
      {mous ? (
        <g fill="#ff8a8a" fillOpacity={0.31}>
          <ellipse {...ellipse(MOUS_TETE.joueG)} />
          <ellipse {...ellipse(MOUS_TETE.joueD)} />
        </g>
      ) : null}
      <path d="M46.4 44.1C46.8 39.5 53.8 36.8 59.9 38.9C66.7 36.6 73.6 39.8 73.6 44.6C73.6 49.7 67.6 51.7 60 51.6C51.7 51.7 45.9 49 46.4 44.1Z"
        fill={PELAGE.museau} fillOpacity={.58} />
      <path d="M48.2 47.6Q53.6 53.6 60 49.3Q65.4 53.1 71.6 47.8Q68.8 52.9 59.9 52.4Q51.1 52.7 48.2 47.6Z"
        fill="var(--bounce)" fillOpacity={.5} />
      <Fin>
        <path d={NAV.pores} fill="none" stroke={mix(R.capEncre, 40, R.pelageMuseau)} strokeWidth={0.9} strokeLinecap="round" />
        <path d={[...NAV.vibrissesG, ...NAV.vibrissesD].join('')} fill="none" stroke={R.vibrisse} strokeWidth={0.58} strokeLinecap="round" />
      </Fin>
      <path d="M54.4 37.9C53.9 35.5 57.1 35.2 59.9 35.7C62.4 35.4 65.8 35.1 65.6 37.8C65.2 40 61.6 42.7 60 42.8C58 42.6 54.9 40.7 54.4 37.9Z" fill={PELAGE.encre} />
      <ellipse cx={fromRight ? 62.3 : 57.6} cy={36.5} rx={2.4} ry={1.1} fill={mix('var(--glass-light)', 55, R.capEncre)} />
      <path d={NAV.philtrum} {...traitEncre(1.3)} />
      <Bouche mood={mood} speaking={speaking} v={v} P={P} />
      <Regard stage={allure} mood={mood} notebook={notebook} P={P} fromRight={fromRight} />
      {P('sourcils', [60, 25], <path d={brows} {...traitEncre(mous ? 1.05 : 1.35)} stroke={PELAGE.sourcil} />)}
    </>
  );
}
