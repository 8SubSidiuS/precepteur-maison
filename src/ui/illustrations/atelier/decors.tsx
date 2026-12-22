/**
 * Les pièces de décor partagées : le fanion de l'enfant, le drapeau à damier, l'île sur sable, le banc de brume, le port, le cairn, le refuge,
 * la station orbitale, la tribune, le phare en forme réduite, le mât d'éclairage, l'anneau rond du pion, le chemin du retour. Chacune est
 * en rôles (`R`), en géométrie du kit, sans filtre et sans transparence. Promues dans le kit depuis `lecons/atelier-local.tsx`,
 * `hors-piste/decors-univers.tsx`, `route/atelier-local.tsx` et `perdu/ScenePerdue.tsx` (rangement d'intégration, 2026-10-21).
 */

import { EtudePeinte, PaysagePeint } from './Peinture';
import { Fin, Nuit } from './Decor';
import { f, hasard, lisse, points, rugueux, tache, type Pt } from './geometrie';
import { darken, lighten, mix, R, tonsDe, traitDe, voile } from './palette';
import { Maison } from './terre';

const AUCUN = 'none';
const ROND = { strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
const mer4 = () => mix(R.mer4, 40, R.mer2);

/* -------------------------------------------------------------------------- */
/* Le fanion de l'enfant : deux dessins, une seule entrée                      */
/* -------------------------------------------------------------------------- */


/** Le fanion de l'enfant (accent, cerné de son ombre) : mât planté en (x, y), 44 de haut à l'échelle 1, pennon vers la droite. */
function FanionGrand({ x, y, s }: { x: number; y: number; s: number }) {
  return (
    <g transform={`translate(${f(x)} ${f(y)}) scale(${s})`}>
      <path d="M0 0V-46" stroke={traitDe(R.metal)} strokeWidth={4} strokeLinecap="round" fill={AUCUN} />
      <path d="M0 0V-46" stroke={R.metal} strokeWidth={2.2} strokeLinecap="round" fill={AUCUN} />
      <path d="M1.4 -45L30 -36.4L1.4 -27.6Z" fill={R.acc} stroke={R.accOmbre} strokeWidth={1.6} {...ROND} />
      <path d="M1.4 -45L30 -36.4L1.4 -36.4Z" fill={R.accClair} />
      <circle cx={0} cy={-47} r={2.4} fill={R.metal} />
    </g>
  );
}

/** Un fanion planté : mât de métal, fanion à l'accent cerné de son ombre. Autour de (0, 0) = pied du mât. */
function FanionPetit({
  haut = 14,
  large = 9,
  flottement = 1.4,
  couleur = R.acc,
  ombre = R.accOmbre,
}: {
  haut?: number;
  large?: number;
  flottement?: number;
  /** La couleur du fanion (l'accent de l'enfant par défaut) et son ombre (le contour d'un accent est de son ombre, R5). */
  couleur?: string;
  ombre?: string;
}) {
  const y0 = -haut;
  const y1 = -haut + large * 0.62;
  return (
    <g data-role="fanion">
      <path d={`M0 0V${f(y0 - 1.2)}`} stroke={R.metal} strokeWidth={1.2} strokeLinecap="round" fill="none" />
      <path
        d={`M0.4 ${f(y0)}Q${f(large * 0.5)} ${f(y0 - flottement)} ${f(large)} ${f(y0 + large * 0.3)}Q${f(large * 0.5)} ${f(y1 + flottement * 0.4)} 0.4 ${f(y1)}Z`}
        fill={couleur}
        stroke={ombre}
        strokeWidth={0.8}
        strokeLinejoin="round"
      />
    </g>
  );
}

/**
 * Un fanion planté, à l'accent de l'enfant et cerné de son ombre (R5). DEUX dessins, qui n'ont pas la même main et que seul un choix visuel
 * réunira (voir la bible, § kit) :
 * - `gabarit="grand"` (par défaut) : le fanion des routes et du Hors-piste, mât planté en `(x, y)`, 44 de haut à l'échelle 1 : `s` (échelle)
 *   ou `h` (la hauteur voulue : `s = h / 44`) ;
 * - `gabarit="petit"` : le fanion d'une île d'escale, autour de `(0, 0)` = pied du mât : `haut`, `large`, `flottement`, `couleur`, `ombre`.
 */
export type FanionProps =
  | { gabarit?: 'grand'; x?: number; y?: number; s?: number; h?: number }
  | { gabarit: 'petit'; haut?: number; large?: number; flottement?: number; couleur?: string; ombre?: string };

export function Fanion(props: FanionProps) {
  if (props.gabarit === 'petit') {
    const { gabarit: _g, ...reste } = props;
    return <FanionPetit {...reste} />;
  }
  const { x = 0, y = 0, s, h } = props;
  return <FanionGrand x={x} y={y} s={s ?? (h !== undefined ? h / 44 : 1)} />;
}


/* -------------------------------------------------------------------------- */
/* Les arrivées et les repères                                                  */
/* -------------------------------------------------------------------------- */

/** Le drapeau d'arrivée : un mât et un damier (blanc et encre). Autour de (0, 0) = pied du mât. */
export function Damier({ haut = 34, large = 15, brume = 0 }: { haut?: number; large?: number; brume?: number }) {
  const c = (couleur: string) => voile(couleur, brume);
  const h = large * 0.66;
  const u = large / 3;
  const cases: string[] = [];
  for (let j = 0; j < 2; j += 1) for (let i = 0; i < 3; i += 1) if ((i + j) % 2 === 0) cases.push(`M${f(i * u)} ${f(-haut + j * (h / 2))}h${f(u)}v${f(h / 2)}h${f(-u)}Z`);
  return (
    <g data-role="damier">
      <path d={`M0 0V${-haut - 1}`} stroke={c(R.metal)} strokeWidth={1.3} strokeLinecap="round" fill="none" />
      <rect x={0} y={-haut} width={large} height={h} fill={c(R.mur)} stroke={c(R.rocheOmbre)} strokeWidth={0.8} />
      <path d={cases.join('')} fill={c(R.encre)} />
    </g>
  );
}

/** Le port : une colline verte dans la brume, cinq maisons, un clocher, le quai. Autour de (0, 0) = quai ; 200 de large à l'échelle 1. */
export function Port({ s = 1 }: { s?: number }) {
  const v = 0.26;
  const c = (couleur: string) => voile(couleur, v);
  const mur = voile(mix(R.lumiere, 30, R.mur), v);
  return (
    <g transform={`scale(${s})`}>
      <PaysagePeint nom="port" x={-98} y={-65} width={208} height={77} preserveAspectRatio="xMidYMax meet">
        <ellipse cx={10} cy={9} rx={104} ry={7} fill={mer4()} />
        <path d="M-84 0C-76 -14 -58 -30 -22 -40C8 -42 40 -30 74 -16L100 0Z" fill={c(R.vert)} />
        <path d="M-20 0C-4 -14 22 -22 56 -16L100 0Z" fill={c(mix(R.vert, 70, R.roche))} />
        <Maison x={-60} y={-8} w={22} h={17} toit={c(R.rouge)} mur={mur} />
        <Maison x={-34} y={-14} w={20} h={19} toit={c(R.rougeOmbre)} mur={c(R.mur)} />
        <Maison x={-10} y={-18} w={26} h={22} toit={c(R.rouge)} mur={c(mix(R.rougeClair, 22, R.mur))} />
        <Maison x={22} y={-12} w={20} h={17} toit={c(R.rougeOmbre)} mur={mur} />
        <Maison x={46} y={-6} w={24} h={15} toit={c(R.roche)} mur={c(R.mur)} />
        <rect x={10} y={-50} width={8} height={28} fill={c(R.mur)} />
        <rect x={14.5} y={-50} width={3.5} height={28} fill={c(R.murOmbre)} />
        <path d="M8.4 -50L14 -66L19.6 -50Z" fill={c(R.rougeOmbre)} />
        <path d="M-96 0H108V8H-96Z" fill={c(R.roche)} />
        <path d="M-96 0H108V2.6H-96Z" fill={c(R.rocheClair)} />
        <path d="M-80 8V16M-40 8V16M0 8V16M40 8V16M80 8V16" stroke={c(R.rocheOmbre)} strokeWidth={3} fill={AUCUN} />
      </PaysagePeint>
    </g>
  );
}

/** Un cairn : cinq pierres empilées, trois valeurs. Autour de (0, 0) = pied ; 30 de haut à l'échelle 1. */
export function Cairn({ s = 1, brume = 0 }: { s?: number; brume?: number }) {
  const c = (couleur: string) => voile(couleur, brume);
  const pierres: ReadonlyArray<readonly [number, number, number, number]> = [
    [0, -5, 15, 5.4],
    [1.4, -12.6, 11.4, 4.6],
    [-0.6, -19.2, 8.4, 3.8],
    [0.8, -24.6, 5.8, 3.2],
  ];
  return (
    <g transform={`scale(${s})`}>
      <ellipse cx={3} cy={1} rx={19} ry={3.2} fill={darken(R.terre, 26)} />
      <EtudePeinte nom="cairn" x={-18} y={-32} width={36} height={34} preserveAspectRatio="xMidYMax meet" opacity={brume ? 1 - brume * 0.65 : undefined}>
        {pierres.map(([x, y, rx, ry], i) => (
          <g key={i}>
            <ellipse cx={x} cy={y} rx={rx} ry={ry} fill={c(R.roche)} stroke={c(traitDe(R.roche))} strokeWidth={0.9} />
            <path d={`M${f(x - rx * 0.86)} ${f(y - 0.4)}A${rx} ${ry} 0 0 1 ${f(x + rx * 0.1)} ${f(y - ry)}`} fill={AUCUN} stroke={c(R.rocheClair)} strokeWidth={1.8} strokeLinecap="round" />
            <path d={`M${f(x + rx * 0.2)} ${f(y + ry * 0.96)}A${rx} ${ry} 0 0 0 ${f(x + rx * 0.94)} ${f(y + ry * 0.2)}`} fill={AUCUN} stroke={c(R.rocheOmbre)} strokeWidth={1.8} strokeLinecap="round" />
          </g>
        ))}
      </EtudePeinte>
    </g>
  );
}

/** Le refuge de montagne : un chalet au toit de planches, une cheminée qui fume, une porte éclairée la nuit. Autour de (0, 0) = pied ; 60 de large. */
export function Refuge({ s = 1 }: { s?: number }) {
  return (
    <g transform={`scale(${s})`}>
      <PaysagePeint nom="refuge" x={-39} y={-58} width={78} height={60} preserveAspectRatio="xMidYMax meet">
        <ellipse cx={4} cy={1.6} rx={36} ry={4.4} fill={darken(R.vert, 34)} />
        <path d="M20 -42Q24 -50 20 -56Q16 -62 22 -68" stroke={R.nuage} strokeWidth={5} {...ROND} fill={AUCUN} />
        <path d="M23 -46Q28 -52 25 -58" stroke={R.nuageOmbre} strokeWidth={2.4} {...ROND} fill={AUCUN} />
        <rect x={-30} y={-26} width={60} height={26} fill={R.bois} stroke={traitDe(R.bois)} strokeWidth={0.9} />
        <rect x={-30} y={-26} width={14} height={26} fill={lighten(R.bois, 22)} />
        <rect x={14} y={-26} width={16} height={26} fill={darken(R.bois, 24)} />
        <path d="M-4 -26V0M-14 -26V0M6 -26V0" stroke={darken(R.bois, 30)} strokeWidth={0.9} fill={AUCUN} />
        <rect x={14} y={-52} width={9} height={18} fill={R.roche} stroke={traitDe(R.roche)} strokeWidth={0.9} />
        <path d="M-36 -24L0 -52L36 -24Z" fill={R.rouge} stroke={traitDe(R.rouge)} strokeWidth={1} {...ROND} />
        <path d="M-36 -24L0 -52L-2 -24Z" fill={R.rougeClair} />
        <path d="M18 -34L0 -52L36 -24Z" fill={R.rougeOmbre} />
        <rect x={-22} y={-18} width={10} height={9} fill={R.lumiere} stroke={traitDe(R.lumiere)} strokeWidth={0.8} />
        <rect x={6} y={-16} width={12} height={16} rx={1.4} fill={darken(R.bois, 40)} />
        <circle cx={15} cy={-7} r={1} fill={R.lumiere} />
      </PaysagePeint>
    </g>
  );
}

/** La station orbitale : un module cylindrique, deux grands panneaux solaires quadrillés, un hublot allumé. Autour de (0, 0) = centre ; 150 de large. */
export function Station({ s = 1 }: { s?: number }) {
  const panneau = (x: number) => (
    <g>
      <rect x={x} y={-14} width={44} height={28} rx={1.6} fill={mix(R.mer1, 70, R.mer3)} stroke={traitDe(R.mer3)} strokeWidth={0.9} />
      <rect x={x + 1} y={-13} width={14} height={26} fill={mix(R.ecume, 30, R.mer1)} />
      <path d={`M${x + 1} -4.4H${x + 43}M${x + 1} 4.6H${x + 43}M${x + 11} -13V13M${x + 22} -13V13M${x + 33} -13V13`} stroke={mix(R.ecume, 55, R.mer3)} strokeWidth={1} fill={AUCUN} />
    </g>
  );
  return (
    <g transform={`scale(${s})`}>
      <PaysagePeint nom="station" x={-79} y={-44} width={158} height={83} preserveAspectRatio="xMidYMax meet">
        <path d="M-30 0H-16M16 0H30" stroke={R.metal} strokeWidth={4} strokeLinecap="round" fill={AUCUN} />
        {panneau(-76)}
        {panneau(32)}
        <rect x={-18} y={-17} width={36} height={34} rx={9} fill={R.mur} stroke={traitDe(R.murOmbre)} strokeWidth={1} />
        <rect x={-17} y={-16} width={11} height={32} rx={5} fill={lighten(R.mur, 24)} />
        <rect x={7} y={-16} width={10} height={32} rx={5} fill={R.murOmbre} />
        <circle cx={0} cy={-2} r={7} fill={R.metal} stroke={traitDe(R.metal)} strokeWidth={0.9} />
        <circle cx={0} cy={-2} r={5} fill={R.lumiere} />
        <path d="M-4 -5Q-2 -7 1 -6.6" stroke={lighten(R.lumiere, 60)} strokeWidth={1.2} strokeLinecap="round" fill={AUCUN} />
        <rect x={-18} y={9} width={36} height={4} fill={R.rouge} />
        <path d="M0 -17V-28" stroke={R.metal} strokeWidth={1.8} strokeLinecap="round" fill={AUCUN} />
      </PaysagePeint>
    </g>
  );
}

/** La tribune lointaine : un socle, un toit, une foule de points, des fenêtres allumées la nuit. Autour de (0, 0) = pied à gauche. */
export function Tribune({ w = 190, h = 26, brume = 0.22 }: { w?: number; h?: number; brume?: number }) {
  const c = (couleur: string) => voile(couleur, brume);
  const foule: Pt[] = [];
  const r = hasard(5);
  for (let i = 0; i < 26; i += 1) foule.push([6 + (i * (w - 12)) / 26 + r.range(-2, 2), -h * 0.62 + r.range(-3, 5)]);
  return (
    <g>
      <rect x={0} y={-h} width={w} height={h} fill={c(R.mur)} stroke={c(traitDe(R.murOmbre))} strokeWidth={0.9} />
      <rect x={0} y={-h} width={w * 0.3} height={h} fill={c(lighten(R.mur, 20))} />
      <rect x={w * 0.72} y={-h} width={w * 0.28} height={h} fill={c(R.murOmbre)} />
      <path d={points(foule)} stroke={c(R.rouge)} strokeWidth={4} strokeLinecap="round" fill={AUCUN} />
      <path d={points(foule.filter((_, i) => i % 3 === 0).map(([x, y]) => [x + 3, y + 6] as Pt))} stroke={c(R.lumiere)} strokeWidth={4} strokeLinecap="round" fill={AUCUN} />
      <path d={`M-6 ${-h - 1}H${w + 6}L${w - 4} ${-h - 11}H4Z`} fill={c(R.rougeOmbre)} stroke={c(traitDe(R.rougeOmbre))} strokeWidth={0.9} {...ROND} />
      <path d={`M4 ${-h - 11}H${w * 0.4}L${w * 0.36} ${-h - 1}H-6Z`} fill={c(R.rouge)} />
      <Nuit>
        <path d={`M8 ${-h * 0.34}H${w - 8}`} stroke={R.lumiere} strokeWidth={4} strokeLinecap="round" strokeDasharray="9 7" fill={AUCUN} />
      </Nuit>
    </g>
  );
}

/* -------------------------------------------------------------------------- */
/* Îles, brume, phare réduit, mât, anneau, chemin                              */
/* -------------------------------------------------------------------------- */

/** La teinte d'une terre d'île : la couleur de matière, tirée vers la terre pour rester une île et non une pastille. */
export function terreDe(couleur: string) {
  return tonsDe(mix(couleur, 54, R.terre));
}

/**
 * La colline sur sable d'une île d'escale ou d'un
 * niveau du Permis PC : eau claire, frange d'écume, plage à deux valeurs, colline à trois valeurs (lumière à gauche, ombre à droite).
 * Boîte de 120 × 100, ligne d'eau à y = 77 (celle de l'ancien `IslandBase` : les consommateurs n'ont rien à changer).
 * `brume` : 0 net … 1 dans la brume (perspective atmosphérique : plus pâle, rivage en pointillés).
 */
export function IleSocle({ couleur, brume = 0, graine = 3 }: { couleur: string; brume?: number; graine?: number }) {
  const r = hasard(graine);
  const c = (x: string) => voile(x, brume);
  const terre = terreDe(couleur);
  const sable = mix(R.lueur, 30, R.terre);
  const sableOmbre = mix(R.rocheOmbre, 26, sable);
  const dans = brume > 0;
  const plage: readonly Pt[] = [[12, 77], [18, 70], [34, 65], [60, 63], [86, 65], [102, 70], [108, 77], [100, 85], [78, 90], [60, 91], [40, 90], [20, 85]];
  const colline: readonly Pt[] = [[22, 76], [24, 68], [34, 62], [46, 59], [56, 54], [66, 54], [78, 58], [90, 62], [98, 68], [99, 76], [84, 80], [60, 82], [36, 80]];
  const ombre: readonly Pt[] = [[98, 72], [92, 63], [82, 58], [70, 55], [72, 66], [78, 76], [90, 80], [99, 77]];
  const lumiere: readonly Pt[] = [[24, 73], [26, 66], [34, 61], [46, 59], [54, 55], [48, 64], [40, 72], [30, 77]];
  return (
    <g data-base={dans ? 'brume' : 'solid'}>
      <path d="M13 83q6 4 13 4m3 1q13 5 27 4m8 1q19 0 30-5m3-1 10-4" fill="none" stroke={c(R.ecume)} strokeWidth={1.4} strokeDasharray={dans ? '3 4' : undefined} opacity={0.64} strokeLinecap="round" />
      <path d="M22 87q12 4 20 3m30 2q14-1 22-5" stroke={c(couleur)} strokeWidth={1.5} opacity={0.48} fill="none" />
      <EtudePeinte nom="ile" x={9} y={54} width={103} height={38} preserveAspectRatio="none" opacity={dans ? 1 - brume * 0.55 : undefined}>
        <path d={rugueux(plage, 1.1, r, { sub: 2 })} fill={c(sable)} />
        <path d={rugueux([[20, 85], [40, 90], [60, 91], [78, 90], [100, 85], [108, 77], [100, 82], [78, 86], [58, 87], [38, 86]], 0.7, r, { sub: 1 })} fill={c(sableOmbre)} />
        <path d={rugueux(colline, 1.2, r, { sub: 2 })} fill={c(terre.base)} />
        <path d={rugueux(ombre, 0.8, r, { sub: 1 })} fill={c(terre.ombre)} />
        <path d={rugueux(lumiere, 0.8, r, { sub: 1 })} fill={c(terre.clair)} />
      </EtudePeinte>
    </g>
  );
}

/**
 * Brume de surface. Le bord du rivage reste visible à travers les filaments.
 */
export function BancDeBrume({ cx = 60, cy = 84, w = 112, h = 22, graine = 5 }: { cx?: number; cy?: number; w?: number; h?: number; graine?: number }) {
  return (
    <g data-role="brume">
      <EtudePeinte nom="brume-marine" x={cx - w / 2} y={cy - h / 2} width={w} height={h} preserveAspectRatio="none" opacity={0.84}>
        <path d={tache(cx, cy, w * 0.46, h * 0.32, hasard(graine), 0.14, 12)} fill={R.brume} opacity={0.45} />
      </EtudePeinte>
    </g>
  );
}

/** Un phare en forme réduite : un rocher, la tour en deux valeurs, une bande rouge, la lanterne (allumée ou éteinte), le toit. */
export function PhareReduit({ x = 0, y = 0, s = 1, allume = false, brume = 0 }: { x?: number; y?: number; s?: number; allume?: boolean; brume?: number }) {
  const c = (couleur: string) => voile(couleur, brume);
  return (
    <g transform={`translate(${f(x)} ${f(y)}) scale(${f(s)})`}>
      <ellipse cx={2} cy={13} rx={46} ry={6} fill={mix(R.mer4, 40, R.mer2)} />
      <EtudePeinte nom="phare" x={-39} y={-132} width={78} height={139} preserveAspectRatio="xMidYMin meet">
        <path d="M-42 12L-38 -1L-24 -9L-4 -13L18 -10L36 -3L44 9L36 16L2 20L-30 18Z" fill={c(R.roche)} />
        <path d="M-38 -1L-24 -9L-4 -13L-8 -4L-26 3L-36 8Z" fill={c(R.rocheClair)} />
        <path d="M44 9L36 -3L18 -10L22 0L32 8L36 16Z" fill={c(R.rocheOmbre)} />
        <path d="M-14 0L-9.4 -88H9.4L14 0Z" fill={c(R.mur)} />
        <path d="M3 0L2 -88H9.4L14 0Z" fill={c(R.murOmbre)} />
        <path d="M-12.8 -18L-11.6 -36H11.6L12.8 -18ZM-10.6 -54L-9.8 -70H9.8L10.6 -54Z" fill={c(R.rouge)} />
        <rect x={-13.6} y={-91} width={27.2} height={4.6} rx={1.6} fill={c(R.metal)} />
        <path d="M-8.6 -111Q0 -123 8.6 -111Z" fill={c(R.rougeOmbre)} />
      </EtudePeinte>
      <rect x={-6.2} y={-111} width={12.4} height={14} rx={1.4} fill={allume ? R.lumiere : c(mix(R.brume, 70, R.metal))} />
      <path d="M-44 15Q-26 22-2 21T40 17" fill="none" stroke={R.ecume} strokeWidth={3} strokeLinecap="round" strokeDasharray="6 5" />
    </g>
  );
}

/** Un mât d'éclairage de piste ou de quai : un pylône fin et sa rampe de projecteurs. Autour de (0, 0) = pied. */
export function Mat({ x = 0, y = 0, h = 60, couleur = R.metal }: { x?: number; y?: number; h?: number; couleur?: string }) {
  return (
    <g transform={`translate(${f(x)} ${f(y)})`}>
      <path d={`M0 0V${f(-h)}`} stroke={couleur} strokeWidth={2.2} strokeLinecap="round" fill="none" />
      <rect x={-9} y={-h - 5} width={18} height={6} rx={1.6} fill={couleur} />
      <Fin niveau={2}>
        <path d={`M-6 ${f(-h - 2)}h.01M-2 ${f(-h - 2)}h.01M2 ${f(-h - 2)}h.01M6 ${f(-h - 2)}h.01`} stroke={R.lueur} strokeWidth={2} strokeLinecap="round" fill="none" />
      </Fin>
    </g>
  );
}

/**
 * L'anneau ROND de l'étape en cours, pour un pion qui n'est posé sur aucun plan d'eau ni de sol (grimpeur sur sa paroi, fusée dans
 * l'espace) : même grammaire que `Anneau` du kit (liseré clair, accent, anneau extérieur fin), mais en cercles. Autour de (0, 0).
 */
export function AnneauRond({ r = 30 }: { r?: number }) {
  return (
    <g>
      <circle cx={0} cy={0} r={r} fill="none" stroke={R.lisere} strokeWidth={3.4} />
      <circle cx={0} cy={0} r={r} fill="none" stroke={R.acc} strokeWidth={1.7} />
      <circle cx={0} cy={0} r={r + 4} fill="none" stroke={R.lisere} strokeWidth={0.85} />
    </g>
  );
}

/** Le chemin du retour : un ruban qui se rétrécit en montant vers la porte (une ligne médiane, deux bords décalés, lissés). */
export function rubanChemin(centre: readonly Pt[], largeurBas: number, largeurHaut: number): { d: string; bord: string } {
  const gauche: Pt[] = [];
  const droite: Pt[] = [];
  centre.forEach((p, i) => {
    const a = centre[Math.max(0, i - 1)];
    const b = centre[Math.min(centre.length - 1, i + 1)];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const nx = -(b[1] - a[1]) / len;
    const ny = (b[0] - a[0]) / len;
    const l = (largeurBas + (largeurHaut - largeurBas) * (i / (centre.length - 1))) / 2;
    gauche.push([p[0] + nx * l, p[1] + ny * l]);
    droite.push([p[0] - nx * l, p[1] - ny * l]);
  });
  return { d: lisse([...gauche, ...droite.reverse()], true), bord: lisse(gauche) };
}
