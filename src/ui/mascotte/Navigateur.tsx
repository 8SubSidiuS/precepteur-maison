/**
 * Cap, allure Navigateur (9-12 ans) : la loutre de l'étalon du chantier « Illustrations » (Tome 13) portée dans le moteur
 * d'animation. La silhouette dit « loutre » avant le visage : tête large et aplatie, museau en coussinet, cou épais, corps en
 * poire, queue épaisse en pagaie, galet porte-bonheur contre la poitrine. Plus élancée que le Moussaillon (tête : corps ≈ 1 : 1,4),
 * yeux petits à paupière et un seul reflet franc, sourcils qui parlent, petite bouche, pas de joues. Complice, jamais « bébé » :
 * demi-sourire, clin d'œil, regard de côté, pouce levé (Tome 11 § 2). Pelage NATUREL ; la couleur de l'enfant est sur l'écharpe
 * (posée par `Cap`, ancrée au cou). Les humeurs sont des visages et des poses pré-dessinés, échangés sans morphing.
 */

import type { ReactNode } from 'react';
import { bords, type Ell, ellipse, Nageoire, NAV, NAV_DORT, PELAGE, PouceLeve, R, SPOTS, useIdLocal } from '@/ui/illustrations/atelier';
import type { MascotMood } from './contract';
import type { FigureProps } from './figureTypes';
import { PiecePeinte } from './PiecePeinte';
import { Tete } from './tete';
import { Bras, BrasArticule, Carnet, Epaule, Etoile, fabriqueParts, GaletEnVol, GaletRepos, LigneVague, Ondes, type PartFn, Patte, ZZ } from './parts';

const A = {
  corps: [60, 112],
  tail: [80, 101],
  brasG: [46, 60],
  brasD: [74, 60],
  tete: [60, 55],
} as const;

/** Inclinaison de la tête autour du cou (degrés, positif = vers la droite de l'écran) et décalage vertical, par humeur. */
const TETE_POSE: Record<MascotMood, { rot: number; dy: number }> = {
  calme: { rot: 0, dy: 0 },
  joie: { rot: -3, dy: -0.6 },
  curieux: { rot: 8, dy: 0.8 },
  fier: { rot: -2, dy: -1.6 },
  ecoute: { rot: -6, dy: 0 },
  soutien: { rot: 3, dy: 0.4 },
  endormi: { rot: 0, dy: 0 },
};

/** Où est le galet dans cette pose (sa copie en vol part de là). */
const galetDe = (mood: MascotMood): Ell =>
  mood === 'joie' || mood === 'fier' ? NAV.galetBas : mood === 'soutien' ? NAV.galetTendu : mood === 'curieux' ? NAV.galetCuri : NAV.galetCalme;

/* -------------------------------------------------------------------------- */
/* La loutre assise                                                            */
/* -------------------------------------------------------------------------- */

/** Les bras, les pattes et le galet : la pose change avec l'humeur. */
function BrasEtGalet({ mood, notebook, v, P }: { mood: MascotMood; notebook: boolean; v: FigureProps['v']; P: PartFn }): ReactNode {
  const membre = (side: 'G' | 'D', d: string, main: ReactNode) => P(`bras${side}`, A[`bras${side}`], <>
    <Epaule e={NAV[`epaule${side}`]} rot={side === 'G' ? 8 : -8} />
    <BrasArticule d={d} P={P} cote={`coude${side}`}>{main}</BrasArticule>
  </>);
  const brasG = (d: string, patte: Ell, doigts: 2 | 3 = 2) => membre('G', d, <Patte e={patte} doigts={doigts} />);
  const brasD = (d: string, patte: Ell, doigts: 2 | 3 = 2) => membre('D', d, <Patte e={patte} doigts={doigts} />);

  if (notebook) {
    // le carnet de bord, tenu à deux pattes : la loutre travaille à côté
    return (
      <>
        <Carnet cx={60} cy={79} w={30} />
        {brasG(NAV.brasLivreG, NAV.patteLivreG)}
        {brasD(NAV.brasLivreD, NAV.patteLivreD)}
      </>
    );
  }

  const pouceLeve = v && mood !== 'fier' ? (
    // le pouce levé qui s'allume un instant sur « réussite » (patte droite au repos)
    P(
      'pouce',
      A.brasD,
      <>
        <Epaule e={NAV.epauleD} rot={-8} />
        <Bras d={NAV.brasPouce} />
        <PouceLeve />
      </>,
    )
  ) : null;

  switch (mood) {
    case 'joie':
      return (
        <>
          <GaletRepos v={v} e={NAV.galetBas} />
          {brasG(NAV.brasG, NAV.patteG)}
          {brasD(NAV.brasSalut, NAV.patteSalut, 3)}
        </>
      );
    case 'fier':
      return (
        <>
          <GaletRepos v={v} e={NAV.galetBas} />
          {brasG(NAV.brasG, NAV.patteG)}
          {membre('D', NAV.brasPouce, <PouceLeve />)}
        </>
      );
    case 'curieux':
      // une main sur la hanche (Tome 11 § 2), le galet dans l'autre patte : elle se penche pour regarder
      return (
        <>
          <GaletRepos v={v} e={NAV.galetCuri} />
          {brasG(NAV.brasHanche, NAV.patteHanche)}
          {brasD(NAV.brasD, NAV.patteD)}
          {pouceLeve}
        </>
      );
    case 'soutien':
      // elle tend son galet porte-bonheur
      return (
        <>
          {brasG(NAV.brasG, NAV.patteG)}
          {brasD(NAV.brasTend, NAV.patteTend)}
          <GaletRepos v={v} e={NAV.galetTendu} />
          {pouceLeve}
        </>
      );
    default:
      // calme, curieux, écoute : le galet contre la poitrine, tenu à deux pattes
      return (
        <>
          <GaletRepos v={v} e={NAV.galetCalme} />
          {brasG(NAV.brasG, NAV.patteG)}
          {brasD(NAV.brasD, NAV.patteD)}
          {pouceLeve}
        </>
      );
  }
}

export function Navigateur(props: FigureProps) {
  const { mood, v, speaking, notebook, neck, hat, fromRight } = props;
  const P = fabriqueParts(v);
  if (mood === 'endormi') return <NavigateurDort {...props} />;
  const pose = TETE_POSE[mood];
  return (
    <>
      {!props.footing && <ellipse {...ellipse(NAV.ombreSol)} fill={R.solOmbre} />}
      {P(
        'corps',
        A.corps,
        <>
          {props.footing}
          {P('tail', A.tail, <PiecePeinte nom="queue" x={74} y={75} w={47} h={36} fond={PELAGE.ombre} />)}
          {P(
            'respiration',
            A.corps,
            <>
              <PiecePeinte nom="poitrail" x={33} y={51} w={54} h={61} fond={PELAGE.base} />
              <BrasEtGalet mood={mood} notebook={notebook} v={v} P={P} />
              {/* l'écharpe, par-dessus les épaules : à la couleur de l'enfant (ancrée au cou, posée par `Cap`) */}
              {neck?.(SPOTS.navigateur.sit.neck)}
              <GaletEnVol v={v} e={notebook ? null : galetDe(mood)} />
              {P(
                'tete',
                A.tete,
                <g transform={`translate(0 ${pose.dy}) rotate(${pose.rot} 60 55)`} data-mood={mood}>
                  <Tete fromRight={fromRight} allure="navigateur" mood={mood} notebook={notebook} speaking={speaking} v={v} P={P} />
                  {hat?.(SPOTS.navigateur.sit.head)}
                </g>,
              )}
            </>,
          )}
          {/* pattes arrière */}
          {[NAV.piedG, NAV.piedD].map(([cx, cy, rx, ry, angle]) => (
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

/** Signes posés autour du personnage : étoile de la fierté, ondes de l'écoute. */
function Signes({ mood }: { mood: MascotMood }): ReactNode {
  if (mood === 'fier') return <Etoile cx={101} cy={14} r={8} rotate={12} />;
  if (mood === 'ecoute') return <Ondes cx={36} cy={30} r={13} side={-1} />;
  return null;
}

/* -------------------------------------------------------------------------- */
/* La loutre qui dort : flotte sur le dos, sur une ligne de vague               */
/* -------------------------------------------------------------------------- */

function NavigateurDort({ v, hat, neck, speaking, lighting, fromRight }: FigureProps) {
  const P = fabriqueParts(v);
  const clip = useIdLocal('nav-dort');
  const queue = [NAV_DORT.piedA, NAV_DORT.piedB];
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
                [102, 82],
                <>
                  <path d={NAV_DORT.queue} fill={PELAGE.ombre} {...bords()} />
                  <path d={NAV_DORT.queueClair} fill={PELAGE.base} />
                </>,
              )}
              <clipPath id={clip.id}>
                <path d={NAV_DORT.corps} />
              </clipPath>
              <path d={NAV_DORT.corps} fill={PELAGE.base} {...bords()} />
              <g clipPath={clip.url}>
                <path d={NAV_DORT.lumiereHaut} fill={PELAGE.lumiere} />
                <path d={NAV_DORT.ombreBas} fill={PELAGE.ombre} />
                <path d={NAV_DORT.ventre} fill={PELAGE.ventre} />
                <image href="/illustrations/gouache-v1/cap-fourrure.webp" x={40} y={58} width={74} height={38} opacity={.54} preserveAspectRatio="none" />
                <path d={NAV_DORT.corps} fill={lighting} />
              </g>
              {/* les pattes arrière qui dépassent */}
              {queue.map((e, k) => (
                <Nageoire key={k} e={e} />
              ))}
              {/* le galet porte-bonheur sur la poitrine, sous les pattes croisées */}
              <GaletRepos v={v} e={NAV_DORT.galet} />
              <Bras d={NAV_DORT.brasA} />
              <Patte e={NAV_DORT.patteA} />
              <Bras d={NAV_DORT.brasB} />
              <Patte e={NAV_DORT.patteB} />
              {neck?.(SPOTS.navigateur.sleep.neck)}
              <GaletEnVol v={v} e={NAV_DORT.galet} />
              {P(
                'tete',
                [48, 74],
                <g data-mood="endormi">
                  <g transform="translate(29.2 66) rotate(-6) scale(0.84) translate(-60 -35)">
                    <Tete fromRight={fromRight} allure="navigateur" mood="endormi" notebook={false} speaking={speaking} v={v} P={P} />
                  </g>
                  {hat?.(SPOTS.navigateur.sleep.head)}
                </g>,
              )}
            </>,
          )}
          <LigneVague y={88} />
          <ZZ x={60} y={38} size={6} />
          <ZZ x={70} y={27} size={8.5} />
          <ZZ x={82} y={14} size={11} />
        </>,
      )}
    </>
  );
}
