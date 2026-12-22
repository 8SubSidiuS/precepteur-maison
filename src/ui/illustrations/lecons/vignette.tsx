/**
 * La vignette d'une leçon (type `vignette`, cadre 540 × 200, ≈ 2,7 : 1) : une mini-carte au trésor peinte, la même pour les
 * cinq matières. Le départ à gauche (anneau), autant d'îlots à cairn que d'escales, puis la SCÈNE DE LA MATIÈRE à droite, sur la
 * même mer, sous le même ciel : l'Acropole (histoire), l'île du géomètre (maths), l'île-bibliothèque (français), l'îlot vivant
 * (SVT), le port d'ailleurs (anglais). Le modèle est `atelier/etalon/VignetteAthenes`.
 *
 * États, à la FORME (R10) :
 * - à DÉCOUVRIR : îlots dans la brume, route en points d'écume, scène voilée par la brume ;
 * - FAITE : îlots nets, un fanion à l'accent planté sur chaque cairn, route faite cernée de clair, scène nette.
 *
 * La couleur de la matière n'est jamais écrite dans le dessin : le cadre la pose (`--il-mat`) et le dessin ne dit que
 * `R.mat`, `R.pierre`, `R.pierreClair`. Soir = une nuit en mer (lune, étoiles, fenêtres et lanternes allumées, jamais de soleil).
 *
 * Budget : ≤ 300 éléments, ≤ 8 dégradés (ici 6 à 7), un seul lavis (le banc de brume), 0 filtre, 0 motif.
 */

import { PaysagePeint } from '@/ui/illustrations/atelier/Peinture';
import type { CSSProperties } from 'react';
import {
  Astre,
  CadrePeint,
  Ciel,
  Decor,
  Defs,
  type Detail,
  detailPour,
  Etoiles,
  f,
  Fanion,
  Fin,
  Ilot,
  Lisere,
  Lointain,
  Mer,
  mix,
  Nuage,
  pointsCourbe,
  polyligne,
  type Pt,
  R,
  Reflet,
  RouteAVenir,
  useIdLocal,
} from '../atelier';
import type { EmblemKind } from './emblems';
import { SceneAnglais } from './scenes/anglais';
import { SceneFrancais } from './scenes/francais';
import { H, HZ, JALONS, W, type SceneProps } from './scenes/geometrie';
import { SceneHistoire } from './scenes/histoire';
import { SceneMaths } from './scenes/maths';
import { SceneSvt } from './scenes/svt';
import { ScenePhysique } from './scenes/physique';

const SCENES: Record<EmblemKind, (props: SceneProps) => React.JSX.Element> = {
  histoire: SceneHistoire,
  maths: SceneMaths,
  francais: SceneFrancais,
  svt: SceneSvt,
  anglais: SceneAnglais,
  physique: ScenePhysique,
};

export interface LessonVignetteProps {
  /** La matière : elle choisit la scène. */
  kind: EmblemKind;
  /** Le jeton de couleur de la matière (`SUBJECTS[…].color`) : posé en `--il-mat` sur le dessin (recette 7 de la bible). */
  color?: string;
  /** Nombre d'escales de la leçon (1 à 6). */
  count: number;
  /** La leçon a déjà été faite. */
  done: boolean;
  /** Largeur d'affichage en pixels, pour choisir le niveau de détail (par défaut : `complet`, la vignette fait ≥ 300 px). */
  px?: number;
  detail?: Detail;
  className?: string;
}

/** Les positions des escales : à égale distance le long de la route, départ et port exclus. */
export function vignetteStops(count: number): Pt[] {
  const n = Math.max(1, Math.min(6, count));
  const courbe = pointsCourbe(JALONS, 12);
  return Array.from({ length: n }, (_, i) => courbe[Math.round(((i + 1) / (n + 1)) * (courbe.length - 1))]);
}

export function LessonVignette({ kind, color, count, done, px, detail, className }: LessonVignetteProps) {
  const niveau = detail ?? (px ? detailPour(px) : 'complet');
  const n = Math.max(1, Math.min(6, count));
  const courbe = pointsCourbe(JALONS, 12);
  const ilots = vignetteStops(n);
  const style = color ? ({ '--il-mat': color } as CSSProperties) : undefined;
  const Scene = SCENES[kind];

  return (
    <Decor
      kind="vignette"
      viewBox={`0 0 ${W} ${H}`}
      detail={niveau}
      className={className}
      style={style}
      data={{ 'data-vignette': done ? 'done' : 'todo', 'data-fait': done ? 'oui' : 'non', 'data-matiere': kind }}
    >
      <Defs noms={['ciel', 'mer', 'halo', 'pierre', 'lueur']} />
      <CadrePeint w={W} h={H} marge={5} amp={1.6} graine={41}>
        <Ciel w={W} hz={HZ} />
        <Etoiles w={W} hauteur={80} nombre={26} graine={13} />
        <Astre cx={92} cy={46} r={15} halo={90} />
        <Nuage cx={196} cy={28} w={74} h={18} graine={3} />
        <Nuage cx={330} cy={16} w={58} h={13} graine={4} />
        <Nuage cx={470} cy={32} w={70} h={16} graine={5} />
        <Mouettes />
        <Lointain pts={[[-6, HZ + 1], [-6, 100], [24, 96], [48, 101], [76, 97], [106, 104], [124, HZ + 1]]} graine={7} amp={1} />
        <Mer w={W} hz={HZ} bas={H} densite={40} graine={9} />
        <Reflet cx={92} hz={HZ} longueur={56} nombre={9} />
        <Scene fait={done} />
        <PaysagePeint nom={kind} width={W} height={H} preserveAspectRatio="xMaxYMid slice" />
        {done ? <Clarte /> : null}
        {done ? null : <Brume />}
        <Route pts={courbe} fait={done} />
        {ilots.map(([x, y], i) => (
          <g key={i} data-role="escale" data-islet={done ? 'done' : 'todo'} transform={`translate(${f(x)} ${f(y - 4)}) scale(${f(echelle(y, n))})`}>
            <Ilot brume={done ? 0 : 0.34} graine={i + 1} />
            {done ? (
              <g transform="translate(0.2 -13)">
                <Fanion gabarit="petit" haut={13} large={9} />
              </g>
            ) : null}
          </g>
        ))}
        <g data-role="depart">
          <circle cx={20} cy={178} r={8} fill={R.lisere} />
          <circle cx={20} cy={178} r={5.6} fill="none" stroke={R.acc} strokeWidth={3} />
          <path d="M31 176L39 174.5M35.5 171.5L39.5 174.5L36.5 178.5" fill="none" stroke={R.lisere} strokeWidth={4.2} strokeLinecap="round" strokeLinejoin="round" />
          <path d="M31 176L39 174.5M35.5 171.5L39.5 174.5L36.5 178.5" fill="none" stroke={R.acc} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
        </g>
      </CadrePeint>
    </Decor>
  );
}

/**
 * L'échelle d'un îlot : les repères successifs d'une route n'ont pas la même échelle (R2) : le plus proche (le bas de la route) est plus
 * grand que le plus lointain ; au-delà de quatre escales, tous rapetissent (0,78).
 */
export function echelle(y: number, escales: number): number {
  const profondeur = Math.min(1, Math.max(0, (y - 150) / 28));
  return (escales > 4 ? 0.78 : 1) * (0.86 + 0.28 * profondeur);
}

/** Le chemin : points d'écume à venir, ou route faite cernée de clair. */
function Route({ pts, fait }: { pts: readonly Pt[]; fait: boolean }) {
  return fait ? (
    <g data-role="route-faite">
      <Lisere d={polyligne(pts)} large={4.2} contour={1.8} />
    </g>
  ) : (
    <RouteAVenir pts={pts} hz={HZ} bas={H} />
  );
}

/** Trois mouettes dans le ciel, entre le soleil et la scène : de petits « v » d'encre (détail fin : masqué à petite taille et à 6-8 ans). */
function Mouettes() {
  return (
    <Fin>
      <path
        d="M246 54q3.6 -3.8 7.2 0q3.6 -3.8 7.2 0M266 44q3 -3.2 6 0q3 -3.2 6 0M282 60q2.6 -2.8 5.2 0q2.6 -2.8 5.2 0"
        fill="none"
        stroke={mix(R.encre, 56, R.cielBas)}
        strokeWidth={1.4}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Fin>
  );
}

/**
 * La clarté d'une leçon faite : un halo de lumière doux DERRIÈRE la scène (elle est « lumineuse », par opposition à la brume de
 * la leçon à découvrir ; posé derrière, il éclaire le ciel et la mer sans voiler le sujet). Un seul lavis : un dégradé radial de la lueur (le soleil le jour, la lune la nuit), qui s'efface.
 */
function Clarte() {
  const { id, url } = useIdLocal('clarte');
  return (
    <g data-role="clarte-scene">
      <defs>
        <radialGradient id={id} cx="50%" cy="50%" r="50%">
          <stop offset={0} stopColor={R.lueur} stopOpacity={0.34} />
          <stop offset={0.6} stopColor={R.lueur} stopOpacity={0.12} />
          <stop offset={1} stopColor={R.lueur} stopOpacity={0} />
        </radialGradient>
      </defs>
      <ellipse cx={410} cy={92} rx={190} ry={104} fill={url} />
    </g>
  );
}

/**
 * La brume qui voile la scène d'une leçon à découvrir : un banc elliptique, dense au pied de la scène et fondu sur les bords
 * (un seul lavis : un dégradé radial de la brume, qui s'efface). La route et les îlots se posent par-dessus : ils restent nets.
 */
function Brume() {
  const { id, url } = useIdLocal('brume');
  return (
    <g data-role="brume-scene">
      <defs>
        <radialGradient id={id} cx="50%" cy="50%" r="50%">
          <stop offset={0} stopColor={R.brume} stopOpacity={0.34} />
          <stop offset={0.5} stopColor={R.brume} stopOpacity={0.19} />
          <stop offset={1} stopColor={R.brume} stopOpacity={0} />
        </radialGradient>
      </defs>
      <ellipse cx={398} cy={104} rx={196} ry={104} fill={url} />
    </g>
  );
}
