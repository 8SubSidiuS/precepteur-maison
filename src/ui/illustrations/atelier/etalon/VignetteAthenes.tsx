/**
 * ÉTALON — la vignette de leçon d'Histoire-Géo « La cité d'Athènes » (type `vignette`, cadre ≈ 2,7 : 1, 350 × 130 px dans la
 * carte de leçon). Une mini-carte au trésor peinte : le départ à gauche, les escales de la leçon (des îlots à cairn), puis la cité
 * au pied de l'Acropole et son Parthénon. Chaque matière a SA scène (la cellule, les fractions, Rome…) : même structure, même
 * palette, autre sujet.
 *
 * États : leçon à DÉCOUVRIR (îlots dans la brume, route en points d'écume) ; leçon FAITE (îlots nets, un fanion à l'accent planté
 * sur chaque cairn, route faite cernée de clair). La couleur de la matière (`couleur`, ici le jaune de l'Histoire-Géo) teinte la
 * lumière et la pierre (`--il-mat`).
 *
 * Budget : ≤ 300 éléments, ≤ 8 dégradés, ≤ 1 motif, ≤ 6 lavis. Aucun filtre.
 */

import type { CSSProperties } from 'react';
import { Astre, Ciel, Etoiles, Nuage } from '../ciel';
import { Decor, Defs, Fin, useDecor, useDegrade, useIdLocal } from '../Decor';
import { Mer, Reflet } from '../eau';
import { f, hasard, pointsCourbe, polyligne, rugueux, type Pt } from '../geometrie';
import { mix, R } from '../palette';
import { Cypres, Ilot, Lointain, Maison, Olivier } from '../terre';
import { CadrePeint, Lisere, RouteAVenir } from '../traits';
import { detailPour, type Detail } from '../budget';

const W = 540;
const H = 200;
const HZ = 112;

const marbre = mix(R.mat, 26, R.mur);

export interface VignetteAthenesProps {
  /** Nombre d'escales de la leçon (1 à 6). */
  escales?: number;
  /** La leçon a déjà été faite. */
  fait?: boolean;
  /** La couleur de la matière (`SUBJECTS[…].color`) ; par défaut le jaune de l'Histoire-Géo (`--c-wax`). */
  couleur?: string;
  px?: number;
  detail?: Detail;
  className?: string;
}

/** Les jalons de la route marine, du départ au port. */
const JALONS: readonly Pt[] = [[20, 178], [62, 170], [104, 158], [148, 160], [196, 152], [244, 164], [290, 158]];

export function VignetteAthenes({ escales = 3, fait = false, couleur, px, detail, className }: VignetteAthenesProps) {
  const niveau = detail ?? (px ? detailPour(px) : 'complet');
  const n = Math.max(1, Math.min(6, escales));
  const courbe = pointsCourbe(JALONS, 12);
  // les escales sont réparties à égale distance le long de la route, départ et port exclus
  const ilots = Array.from({ length: n }, (_, i) => courbe[Math.round(((i + 1) / (n + 1)) * (courbe.length - 1))]);
  const style = couleur ? ({ '--il-mat': couleur } as CSSProperties) : undefined;

  return (
    <Decor kind="vignette" viewBox={`0 0 ${W} ${H}`} detail={niveau} className={className} style={style} data={{ 'data-fait': fait ? 'oui' : 'non' }}>
      <Defs noms={['ciel', 'mer', 'halo', 'pierre']} />
      <CadrePeint w={W} h={H} marge={5} amp={1.6} graine={41}>
        <Ciel w={W} hz={HZ} />
        <Etoiles w={W} hauteur={80} nombre={26} graine={13} />
        <Astre cx={92} cy={46} r={15} halo={90} />
        <Nuage cx={196} cy={28} w={74} h={18} graine={3} />
        <Nuage cx={330} cy={16} w={58} h={13} graine={4} />
        <Nuage cx={470} cy={32} w={70} h={16} graine={5} />
        <Lointain pts={[[-6, HZ + 1], [-6, 100], [24, 96], [48, 101], [76, 97], [106, 104], [124, HZ + 1]]} graine={7} amp={1} />
        <Mer w={W} hz={HZ} bas={H} densite={40} graine={9} />
        <Reflet cx={92} hz={HZ} longueur={56} nombre={9} />
        <Triere x={176} y={120} />
        <Acropole />
        <Cite />
        <Premierplan />
        <Route pts={courbe} fait={fait} />
        {ilots.map(([x, y], i) => (
          <g key={i} data-role="escale" transform={`translate(${f(x)} ${f(y - 4)}) scale(${n > 4 ? 0.78 : 1})`}>
            <Ilot brume={fait ? 0 : 0.34} graine={i + 1} />
            {fait ? <Fanion /> : null}
          </g>
        ))}
        <circle cx={20} cy={178} r={8} fill={R.ecume} />
        <circle cx={20} cy={178} r={5.6} fill="none" stroke={R.acc} strokeWidth={3} />
      </CadrePeint>
    </Decor>
  );
}

/** Le chemin : points d'écume à venir, ou route faite cernée de clair. */
function Route({ pts, fait }: { pts: readonly Pt[]; fait: boolean }) {
  return fait ? <Lisere d={polyligne(pts)} large={4.2} contour={1.8} /> : <RouteAVenir pts={pts} hz={HZ} bas={H} />;
}

/** Un petit fanion à l'accent planté sur le cairn : l'escale est faite (un état lisible à la forme, jamais à la seule couleur). */
function Fanion() {
  return (
    <g>
      <path d="M0.2 -15V-27" stroke={R.metal} strokeWidth={1.2} strokeLinecap="round" fill="none" />
      <path d="M0.2 -27L9 -24L0.2 -21Z" fill={R.acc} />
    </g>
  );
}

/** La trière, au large : une coque rouge à rames, une voile carrée. Autour de (0, 0) = flottaison. */
function Triere({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(0.9)`}>
      <ellipse cx={-3} cy={10} rx={20} ry={3.4} fill={mix(R.mer4, 40, R.mer2)} />
      <path d="M-24 -3Q-22 5 -10 6H16Q26 4 30 -8L24 -6Q14 -4 -4 -4Z" fill={R.rougeOmbre} />
      <path d="M30 -8L36 -6L30 -4Z" fill={R.metal} />
      <path d="M-24 -3L-27 -9L-22 -6" fill="none" stroke={R.rougeOmbre} strokeWidth={1.6} strokeLinecap="round" />
      <path d="M-18 0H20" stroke={R.mur} strokeWidth={1.6} strokeLinecap="round" fill="none" />
      <Fin niveau={2}>
        <path d="M-14 5L-21 12M-6 6L-12 13M2 6L-3 13M10 5L6 12M18 3L15 10" fill="none" stroke={mix(R.metal, 75, R.mer2)} strokeWidth={1} strokeLinecap="round" />
      </Fin>
      <path d="M2 -4V-34" stroke={R.metal} strokeWidth={1.4} strokeLinecap="round" fill="none" />
      <path d="M-12 -32H16V-12Q2 -8 -12 -12Z" fill={R.mur} />
      <path d="M5 -32H16V-12Q10.6 -10.6 5 -11Z" fill={R.murOmbre} />
      <path d="M-12 -24H16" stroke={R.rouge} strokeWidth={3} fill="none" />
    </g>
  );
}

/** L'Acropole : un plateau à falaises (pierre éclairée à gauche, ombre à droite), strates, sentier clair, le Parthénon, le fanion. */
function Acropole() {
  const g = useDegrade();
  const r = hasard(5);
  const { id, url } = useIdLocal('colline');
  const colline: readonly Pt[] = [[222, 154], [258, 146], [288, 130], [306, 112], [318, 94], [327, 78], [336, 72], [380, 70], [430, 71], [462, 72], [472, 80], [482, 98], [496, 120], [520, 138], [552, 150], [552, 170], [222, 170]];
  const d = rugueux(colline, 0.9, r, { sub: 2 });
  return (
    <g>
      <clipPath id={id}>
        <path d={d} />
      </clipPath>
      <path d={d} fill={g('pierre')} />
      <g clipPath={url}>
        <path d={rugueux([[300, 110], [334, 82], [350, 98], [338, 124], [320, 150], [290, 150]], 1.2, r, { sub: 2 })} fill={mix(R.pierreClair, 62, R.pierre)} />
        <path d={rugueux([[440, 74], [470, 76], [500, 124], [540, 150], [440, 160], [452, 118]], 1.2, r, { sub: 2 })} fill={mix(R.pierreOmbre, 62, R.pierre)} />
        <Fin niveau={2}>
          <path d="M336 78Q380 82 430 80M322 94Q352 100 380 98M312 108Q330 112 350 110M470 82Q482 96 490 112M486 104Q498 118 510 128" fill="none" stroke={mix(R.pierreOmbre, 55, R.pierre)} strokeWidth={1.3} strokeLinecap="round" />
        </Fin>
        <path d="M338 150Q344 138 352 130Q364 120 360 108Q356 98 366 90Q374 84 372 74" fill="none" stroke={mix(marbre, 75, R.pierre)} strokeWidth={3} strokeLinecap="round" strokeDasharray="5 3.4" />
      </g>
      <g transform="translate(406 72)">
        <Parthenon />
      </g>
      <path d="M345 71V50" stroke={R.metal} strokeWidth={1.5} strokeLinecap="round" fill="none" />
      <path d="M345 50L360 55L345 60Z" fill={R.acc} />
    </g>
  );
}

/** Le Parthénon : huit colonnes éclairées à gauche (un dégradé répété, une seule forme), fronton, entablement, deux marches. */
function Parthenon() {
  const { uid } = useDecor();
  const colonnes = Array.from({ length: 8 }, (_, i) => -49.2 + i * 13.8);
  const rects = colonnes.map((x) => `M${f(x - 4.2)} -6h8.4V-32.5h-8.4Z`).join('');
  const chapiteaux = colonnes.map((x) => `M${f(x - 5.2)} -32.5h10.4v-2.6h-10.4Z`).join('');
  const triglyphes = Array.from({ length: 15 }, (_, i) => `M${f(-52 + i * 6.9)} -42.4h2.6v5.2h-2.6Z`).join('');
  return (
    <g>
      <defs>
        {/* le dégradé se répète tous les 13,8 : chaque colonne est éclairée à gauche, dans l'ombre à droite */}
        <linearGradient id={`${uid}-colonne`} gradientUnits="userSpaceOnUse" x1={-53.4} x2={-53.4 + 13.8} spreadMethod="repeat">
          <stop offset={0} stopColor={mix(R.lueur, 40, marbre)} />
          <stop offset={0.42} stopColor={marbre} />
          <stop offset={0.609} stopColor={mix(R.murOmbre, 55, marbre)} />
        </linearGradient>
      </defs>
      <path d="M54 -1L84 -5L70 0Z" fill={mix(R.rocheOmbre, 40, R.pierre)} />
      <rect x={-59} y={-3} width={118} height={3} fill={R.murOmbre} />
      <rect x={-57} y={-6} width={114} height={3.2} fill={marbre} />
      <rect x={-52} y={-33} width={104} height={27} fill={mix(R.pierreOmbre, 60, R.murOmbre)} />
      <path d={rects} fill={`url(#${uid}-colonne)`} />
      <path d={chapiteaux} fill={marbre} />
      <rect x={-54} y={-43} width={108} height={8} fill={marbre} />
      <path d={triglyphes} fill={mix(R.murOmbre, 55, marbre)} />
      <rect x={-57} y={-46.4} width={114} height={3.6} fill={mix(R.lueur, 22, marbre)} />
      <path d="M-58 -46.4L0 -64.6L58 -46.4Z" fill={mix(R.murOmbre, 20, marbre)} />
      <path d="M-47.6 -48.4L0 -61L47.6 -48.4Z" fill={mix(R.murOmbre, 78, marbre)} />
      <path d="M-30 -48.4Q-27 -53 -22 -50.4Q-18 -55 -12 -50.6Q-4 -57 2 -50.6Q9 -55 14 -50.4Q20 -53 25 -48.4Z" fill={mix(marbre, 85, R.murOmbre)} />
    </g>
  );
}

/** La cité au pied de la colline : maisons blanches à toits de tuiles, cyprès, olivier. */
function Cite() {
  return (
    <g>
      <Maison x={238} y={150} w={18} h={14} toit={R.rouge} mur={marbre} />
      <Maison x={258} y={146} w={16} h={12} toit={R.rougeOmbre} mur={mix(R.rougeClair, 18, R.mur)} />
      <Maison x={276} y={140} w={20} h={15} toit={R.rouge} mur={marbre} />
      <Maison x={298} y={134} w={16} h={13} toit={R.rougeOmbre} mur={marbre} />
      <Maison x={262} y={156} w={22} h={13} toit={R.rouge} mur={mix(R.rougeClair, 18, R.mur)} />
      <Maison x={288} y={154} w={18} h={12} toit={R.rougeOmbre} mur={marbre} />
      <g transform="translate(232 150) scale(0.9)">
        <Cypres />
      </g>
      <g transform="translate(306 136) scale(0.7)">
        <Cypres />
      </g>
      <g transform="translate(318 156) scale(0.8)">
        <Olivier graine={2} />
      </g>
    </g>
  );
}

/** Le premier plan : terre ocre et oliviers (cadrent le coin droit). */
function Premierplan() {
  const r = hasard(8);
  return (
    <g>
      <path d={rugueux([[296, 162], [330, 156], [380, 154], [440, 150], [500, 144], [552, 142], [552, 210], [296, 210]], 1.2, r, { sub: 3 })} fill={mix(R.vert, 50, R.pierreClair)} />
      <path d={rugueux([[330, 180], [420, 168], [520, 160], [552, 160], [552, 210], [330, 210]], 1.2, r, { sub: 3 })} fill={mix(R.pierreOmbre, 40, R.vert)} />
      <g transform="translate(470 170) scale(1.5)">
        <Olivier graine={3} />
      </g>
      <g transform="translate(512 160) scale(1.1)">
        <Olivier graine={4} />
      </g>
      <g transform="translate(400 168) scale(1.05)">
        <Olivier graine={5} />
      </g>
      <Fin niveau={2}>
        <path d="M340 188h6M372 180h5M430 190h6M490 192h5" stroke={mix(R.pierreClair, 70, R.vert)} strokeWidth={2.4} strokeLinecap="round" fill="none" />
      </Fin>
    </g>
  );
}

