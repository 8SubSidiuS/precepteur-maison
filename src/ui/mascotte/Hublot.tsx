/**
 * Cap, allure Hublot (13 ans et plus) : un glyphe minimal. Un anneau épais DE LA COULEUR DE L'ENFANT (celle de l'écharpe du carnet,
 * sinon celle du compagnon), cerné d'ombre et d'un liseré clair (R5) ; une vitre au ton du visage de la loutre ; deux pastilles pour
 * les yeux, un museau en coussinet et un nez minuscule ; deux petites oreilles rondes posées sur l'anneau, au pelage NATUREL :
 * ce sont elles et le museau qui gardent l'identité (le Hublot n'est pas un animal : l'anneau n'a pas de pelage). Aucune bouche,
 * aucune joue, aucun accessoire (pas de `data-extra`). L'humeur passe uniquement par les yeux : arcs = joie ou fierté, traits =
 * sommeil, pastilles décalées = curiosité, ondes = écoute (Tome 11 § 2).
 */

import type { ReactNode } from 'react';
import { Regard } from './Regard';
import { darken, ellipse, Fin, lighten, mix, PELAGE, R, useDecor } from '@/ui/illustrations/atelier';
import { MotifAnneau } from '@/ui/illustrations/atelier/cap/pieces';
import type { MascotMood } from './contract';
import type { FigureProps } from './figureTypes';
import { Etoile, fabriqueParts, Ondes, Oreille, ZZ } from './parts';

const CX = 60;
const CY = 64;
/** Inclinaison du glyphe par humeur (degrés) : « léger penché » de la curiosité, hochement du soutien. */
const TILT: Record<MascotMood, number> = {
  calme: 0,
  joie: 0,
  curieux: 7,
  fier: 0,
  ecoute: -5,
  soutien: 2,
  endormi: -4,
};

/** Un point du cercle de centre (60, 64) à l'angle `deg` (degrés, sens horaire, 0 = à droite). */
const surCercle = (r: number, deg: number): [number, number] => {
  const a = (deg * Math.PI) / 180;
  return [Math.round((CX + r * Math.cos(a)) * 10) / 10, Math.round((CY + r * Math.sin(a)) * 10) / 10];
};

const arc = (r: number, de: number, a: number): string => {
  const [x1, y1] = surCercle(r, de);
  const [x2, y2] = surCercle(r, a);
  return `M${x1} ${y1}A${r} ${r} 0 0 1 ${x2} ${y2}`;
};

export function Hublot({ footing, mood, v, lighting, fromRight, ringColor, motif = 'aucune' }: FigureProps) {
  const P = fabriqueParts(v);
  const { detail } = useDecor();
  // l'anneau prend la couleur de l'enfant : cerné de son ombre, lumière en haut à gauche, ombre en bas à droite
  const couleur = ringColor ?? R.acc;
  const ombre = darken(couleur, 36);
  const profond = darken(couleur, 52);
  const clair = lighten(couleur, 38);
  const reflect = fromRight ? "translate(120 0) scale(-1 1)" : undefined;
  return (
    <>
      {P(
        'corps',
        [CX, CY],
        <>
          {P(
            'respiration',
            [CX, CY + 8],
            <>
              {P(
                'tete',
                [CX, CY + 36],
                <g transform={`rotate(${TILT[mood]} ${CX} ${CY + 36})`} data-mood={mood}>
                  {P(
                    'anneau',
                    [CX, CY],
                    <>
                      {footing}
                      {/* le liseré clair, qui cerne l'anneau sur tous les fonds (R5) */}
                      <circle cx={CX} cy={CY} r={44.2} fill="none" stroke={R.lisere} strokeWidth={1.6} />
                      {/* la vitre : le ton du visage, son ombre en croissant, un reflet */}
                      <circle cx={CX} cy={CY} r={33.5} fill={PELAGE.visage} />
                      {detail !== 'silhouette' && <image href="/illustrations/gouache-v1/cap-vitre.webp" x={26.2} y={30.2} width={67.6} height={67.6} transform={reflect} preserveAspectRatio="none" />}
                      <circle cx={CX} cy={CY} r={33.5} fill={lighting} />
                      {/* l'anneau épais : cerne d'ombre, couleur, lumière, ombre, bord intérieur, trois rivets */}
                      <circle cx={CX} cy={CY} r={37.6} fill="none" stroke={ombre} strokeWidth={10.6} />
                      <circle cx={CX} cy={CY} r={37.6} fill="none" stroke={couleur} strokeWidth={8.6} />
                      <MotifAnneau motif={motif} cx={CX} cy={CY} r={37.6} largeur={8.6} couleur={couleur} />
                      <circle cx={CX} cy={CY} r={37.6} fill="none" stroke={lighting} strokeWidth={8.6} />
                      <path transform={reflect} d={arc(37.6, 206, 252)} fill="none" stroke={clair} strokeWidth={2.4} strokeLinecap="round" />
                      <path transform={reflect} d={arc(37.6, 18, 96)} fill="none" stroke={mix(ombre, 70, couleur)} strokeWidth={2.4} strokeLinecap="round" />
                      <path transform={reflect} d={arc(39.8, 214, 274) + arc(39.8, 285, 306) + arc(35.6, 25, 74)}
                        fill="none" stroke={clair} strokeWidth={0.8} strokeLinecap="round" />
                      <path d={arc(35.7, 189, 253)} fill="none" stroke={profond} strokeWidth={0.65} />
                      <circle cx={CX} cy={CY} r={33.1} fill="none" stroke={profond} strokeWidth={0.9} />
                      <path d={`M${CX - 37.6} ${CY}h.01M${CX + 37.6} ${CY}h.01M${CX} ${CY + 37.6}h.01`} fill="none" stroke={profond} strokeWidth={2.6} strokeLinecap="round" />
                    </>,
                  )}
                  {/* oreilles posées sur l'anneau : le pelage naturel garde l'identité */}
                  {P('oreilleG', [40, 36], <Oreille e={[34.2, 29.4, 8.6]} />)}
                  {P('oreilleD', [80, 36], <Oreille e={[85.8, 29.4, 8.6]} />)}
                  {/* visage : museau en coussinet, nez minuscule, moustaches très courtes, yeux */}
                  <ellipse {...ellipse([CX, 75, 11, 6.8])} fill={PELAGE.museau} stroke={mix(R.pelageOmbre, 45, R.pelageMuseau)} strokeWidth={0.7} />
                  <Fin>
                    <path
                      d="M51.6 72.4L40.6 69.6M51.2 75L39.6 75.2M52.4 77.6L42.4 80.8M68.4 72.4L79.4 69.6M68.8 75L80.4 75.2M67.6 77.6L77.6 80.8"
                      fill="none"
                      stroke={R.vibrisse}
                      strokeWidth={0.9}
                      strokeLinecap="round"
                    />
                  </Fin>
                  <path d="M55.8 72.2C55.8 69.9 64.2 69.9 64.2 72.2C64.2 75.4 61.6 76.2 60 76.2C58.4 76.2 55.8 75.4 55.8 72.2Z" fill={PELAGE.encre} />
                  <ellipse cx={fromRight ? 61.8 : 58.2} cy={72} rx={1.5} ry={0.75} fill={mix('white', 50, R.capEncre)} />
                  <Regard stage="hublot" mood={mood} P={P} fromRight={fromRight} />
                </g>,
              )}
              <Signes mood={mood} />
            </>,
          )}
        </>,
      )}
    </>
  );
}

function Signes({ mood }: { mood: MascotMood }): ReactNode {
  if (mood === 'fier') return <Etoile cx={101} cy={16} r={8.5} rotate={14} />;
  if (mood === 'ecoute') {
    return (
      <>
        <Ondes cx={CX} cy={CY} r={49} side={1} ouverture={0.46} />
        <Ondes cx={CX} cy={CY} r={49} side={-1} ouverture={0.46} />
      </>
    );
  }
  if (mood === 'endormi') {
    return (
      <>
        <ZZ x={92} y={30} size={6} />
        <ZZ x={101} y={19} size={8.5} />
        <ZZ x={110} y={6} size={11} />
      </>
    );
  }
  return null;
}
