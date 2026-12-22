/**
 * Cap, allure Moussaillon (6-8 ans) : la même loutre que le Navigateur, entière et assise, mais toute ronde : la tête est aussi grosse
 * que le corps (1 : 1), les yeux sont grands et ronds (deux reflets, permis pour cette allure seule), les joues sont roses, les pattes
 * courtes, la queue plate bien visible, les pieds petits. Elle reste une loutre (crâne large et aplati, museau en coussinet, queue en
 * pagaie), jamais un nourrisson : pas de grosse tête sur un petit corps, pas de bouche minuscule. Pelage NATUREL ; la couleur de
 * l'enfant est sur l'écharpe (posée par `Cap`, ancrée au cou). Les humeurs sont des visages et des poses pré-dessinés, échangés
 * sans morphing (Tome 11 § 3).
 */

import type { ReactNode } from 'react';
import { bords, type Ell, ellipse, MOUS, MOUS_CENTRE, MOUS_DORT, MOUS_K, PELAGE, R, SPOTS, useIdLocal } from '@/ui/illustrations/atelier';
import type { MascotMood } from './contract';
import type { FigureProps } from './figureTypes';
import { Bras, BrasArticule, Carnet, Epaule, Etoile, fabriqueParts, GaletEnVol, GaletRepos, LigneVague, Ondes, type PartFn, Patte, ZZ } from './parts';
import { PiecePeinte } from './PiecePeinte';
import { Tete } from './tete';

const A = {
  corps: [60, 112],
  tail: [84, 103],
  brasG: [44, 80],
  brasD: [76, 80],
  tete: [60, 72],
} as const;

/** Inclinaison de la tête autour du cou (degrés, positif = vers la droite de l'écran) et décalage vertical, par humeur. */
const TETE_POSE: Record<MascotMood, { rot: number; dy: number }> = {
  calme: { rot: 0, dy: 0 },
  joie: { rot: -4, dy: -1 },
  curieux: { rot: 8, dy: 1 },
  fier: { rot: 0, dy: -2 },
  ecoute: { rot: -6, dy: 0 },
  soutien: { rot: 3, dy: 0.5 },
  endormi: { rot: 0, dy: 0 },
};

/** Où est le galet dans cette pose (sa copie en vol part de là). */
const galetDe = (mood: MascotMood): Ell => (mood === 'joie' || mood === 'fier' ? MOUS.galetBas : mood === 'soutien' ? MOUS.galetTendu : MOUS.galetCalme);

/** La tête de l'allure : celle du Navigateur, agrandie autour de son centre. */
const placeTete = `translate(${MOUS_CENTRE[0]} ${MOUS_CENTRE[1]}) scale(${MOUS_K}) translate(-60 -35)`;

/* -------------------------------------------------------------------------- */
/* La loutre assise                                                            */
/* -------------------------------------------------------------------------- */

/** Les bras, les pattes et le galet : la pose change avec l'humeur. */
function BrasEtGalet({ mood, notebook, v, P }: { mood: MascotMood; notebook: boolean; v: FigureProps['v']; P: PartFn }): ReactNode {
  const membre = (side: 'G' | 'D', d: string, main: ReactNode) => P(`bras${side}`, A[`bras${side}`], <>
    <Epaule e={MOUS[`epaule${side}`]} rot={side === 'G' ? 8 : -8} />
    <BrasArticule d={d} w={9} P={P} cote={`coude${side}`}>{main}</BrasArticule>
  </>);
  const brasG = (d: string, patte: Ell, doigts: 2 | 3 = 2) => membre('G', d, <Patte e={patte} doigts={doigts} />);
  const brasD = (d: string, patte: Ell, doigts: 2 | 3 = 2) => membre('D', d, <Patte e={patte} doigts={doigts} />);

  if (notebook) {
    // le carnet de bord, tenu à deux pattes : la loutre travaille à côté
    return (
      <>
        <Carnet cx={60} cy={95} w={34} />
        {brasG(MOUS.brasLivreG, MOUS.patteLivreG)}
        {brasD(MOUS.brasLivreD, MOUS.patteLivreD)}
      </>
    );
  }
  switch (mood) {
    case 'joie':
      // petit bond, salut de la patte
      return (
        <>
          <GaletRepos v={v} e={MOUS.galetBas} />
          {brasG(MOUS.brasG, MOUS.patteG)}
          {brasD(MOUS.brasSalut, MOUS.patteSalut, 3)}
        </>
      );
    case 'fier':
      // bras en l'air
      return (
        <>
          <GaletRepos v={v} e={MOUS.galetBas} />
          {brasG(MOUS.brasHautG, MOUS.patteHautG, 3)}
          {brasD(MOUS.brasHautD, MOUS.patteHautD, 3)}
        </>
      );
    case 'soutien':
      // elle tend son galet porte-bonheur
      return (
        <>
          {brasG(MOUS.brasG, MOUS.patteG)}
          {brasD(MOUS.brasTend, MOUS.patteTend)}
          <GaletRepos v={v} e={MOUS.galetTendu} />
        </>
      );
    default:
      // calme, curieux, écoute : le galet contre le ventre, tenu à deux pattes
      return (
        <>
          <GaletRepos v={v} e={MOUS.galetCalme} />
          {brasG(MOUS.brasG, MOUS.patteG)}
          {brasD(MOUS.brasD, MOUS.patteD)}
        </>
      );
  }
}

/** Signes posés autour du personnage : étoile de la fierté, ondes de l'écoute. */
function Signes({ mood }: { mood: MascotMood }): ReactNode {
  if (mood === 'fier') return <Etoile cx={101} cy={20} r={9} rotate={12} />;
  if (mood === 'ecoute') return <Ondes cx={90} cy={44} r={12} side={1} />;
  return null;
}

export function Moussaillon(props: FigureProps) {
  const { mood, v, speaking, notebook, neck, hat, fromRight } = props;
  const P = fabriqueParts(v);
  if (mood === 'endormi') return <MoussaillonDort {...props} />;
  const pose = TETE_POSE[mood];
  return (
    <>
      {!props.footing && <ellipse {...ellipse(MOUS.ombreSol)} fill={R.solOmbre} />}
      {P(
        'corps',
        A.corps,
        <>
          {props.footing}
          {P('tail', A.tail, <PiecePeinte nom="queue" x={75} y={79} w={46} h={34} fond={PELAGE.ombre} />)}
          {P(
            'respiration',
            A.corps,
            <>
              <PiecePeinte nom="poitrail" x={32} y={66} w={56} h={49} fond={PELAGE.base} />
              <BrasEtGalet mood={mood} notebook={notebook} v={v} P={P} />
              {/* l'écharpe : à la couleur de l'enfant (ancrée au cou, posée par `Cap`) */}
              {neck?.(SPOTS.moussaillon.sit.neck)}
              <GaletEnVol v={v} e={notebook ? null : galetDe(mood)} />
              {P(
                'tete',
                A.tete,
                <g transform={`translate(0 ${pose.dy}) rotate(${pose.rot} 60 72)`} data-mood={mood}>
                  <g transform={placeTete}>
                    <Tete fromRight={fromRight} allure="moussaillon" mood={mood} notebook={notebook} speaking={speaking} v={v} P={P} />
                  </g>
                  {hat?.(SPOTS.moussaillon.sit.head)}
                </g>,
              )}
            </>,
          )}
          {/* petits pieds, tournés vers l'extérieur */}
          {[MOUS.piedG, MOUS.piedD].map(([cx, cy, rx, ry, angle]) => (
            <g key={cx} transform={`rotate(${angle} ${cx} ${cy})`}>
              <PiecePeinte nom="patte" x={cx-rx} y={cy-ry} w={2*rx} h={2*ry} fond={PELAGE.ombre} miroir={cx>60} />
            </g>
          ))}
          <Signes mood={mood} />
        </>,
      )}
    </>
  );
}

/* -------------------------------------------------------------------------- */
/* La loutre qui dort : flotte sur le dos, sur une ligne de vague               */
/* -------------------------------------------------------------------------- */

function MoussaillonDort({ v, hat, neck, speaking, lighting, fromRight }: FigureProps) {
  const P = fabriqueParts(v);
  const clip = useIdLocal('mou-dort');
  const pieds = [MOUS_DORT.piedA, MOUS_DORT.piedB];
  return (
    <>
      {P(
        'corps',
        [60, 84],
        <>
          {P(
            'respiration',
            [66, 80],
            <>
              {P(
                'tail',
                [102, 84],
                <>
                  <path d={MOUS_DORT.queue} fill={PELAGE.ombre} {...bords()} />
                  <path d={MOUS_DORT.queueClair} fill={PELAGE.base} />
                </>,
              )}
              <clipPath id={clip.id}>
                <path d={MOUS_DORT.corps} />
              </clipPath>
              <path d={MOUS_DORT.corps} fill={PELAGE.base} {...bords()} />
              <g clipPath={clip.url}>
                <path d={MOUS_DORT.lumiereHaut} fill={PELAGE.lumiere} />
                <path d={MOUS_DORT.ombreBas} fill={PELAGE.ombre} />
                <path d={MOUS_DORT.ventre} fill={PELAGE.ventre} />
                <image href="/illustrations/gouache-v1/cap-fourrure.webp" x={40} y={58} width={74} height={38} opacity={.54} preserveAspectRatio="none" />
                <path d={MOUS_DORT.corps} fill={lighting} />
              </g>
              {/* les petits pieds qui dépassent */}
              {pieds.map((e, k) => (
                <g key={k} transform={`translate(${e[0]} ${e[1]}) rotate(${e[2]})`}>
                  <path d="M-3.8 0L-6.8 -9.4Q-7.2 -14.8 -3.2 -15.2Q0 -15.6 3.2 -15.2Q7.2 -14.8 6.8 -9.4L3.8 0Z" fill={PELAGE.ombre} {...bords()} />
                  <path d="M-2.4 -14.4V-10M2.2 -14.6V-10" fill="none" stroke={PELAGE.contour} strokeWidth={0.8} strokeLinecap="round" />
                </g>
              ))}
              <GaletRepos v={v} e={MOUS_DORT.galet} />
              <Bras d={MOUS_DORT.brasA} w={8.4} />
              <Patte e={MOUS_DORT.patteA} />
              <Bras d={MOUS_DORT.brasB} w={8.4} />
              <Patte e={MOUS_DORT.patteB} />
              {neck?.(SPOTS.moussaillon.sleep.neck)}
              <GaletEnVol v={v} e={MOUS_DORT.galet} />
              {P(
                'tete',
                [52, 72],
                <g data-mood="endormi">
                  <g transform="translate(32 66) rotate(-6) scale(0.98) translate(-60 -35)">
                    <Tete fromRight={fromRight} allure="moussaillon" mood="endormi" notebook={false} speaking={speaking} v={v} P={P} />
                  </g>
                  {hat?.(SPOTS.moussaillon.sleep.head)}
                </g>,
              )}
            </>,
          )}
          <LigneVague y={88} />
          <ZZ x={64} y={36} size={6.5} />
          <ZZ x={75} y={25} size={9} />
          <ZZ x={88} y={12} size={11} />
        </>,
      )}
    </>
  );
}
