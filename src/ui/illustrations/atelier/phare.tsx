/**
 * Le phare : UN SEUL phare pour toute l'application (il y en avait quatre). Une tour conique éclairée à gauche, deux bandes
 * rouges, une galerie, une lanterne (allumée ou éteinte), un rocher à trois valeurs, ses reflets dans l'eau, ses faisceaux.
 *
 * Dessiné autour de (0, 0) = pied de la tour ; 128 de haut à l'échelle 1. À poser dans un `<g transform>` ou avec `x`, `y`, `s`.
 * « Pas encore » se dit par la perspective atmosphérique (`brume`) : plus loin, plus pâle, lanterne éteinte. Jamais un contour.
 * `bandes` (1 à 3) : le nombre de bandes rouges de la tour : de quoi lire un numéro à la FORME (le Hors-piste numérote ses trois phares).
 * `couleur` : la lumière (la lanterne, la lueur, les faisceaux) quand ce n'est pas la lumière du jour (un phare d'alerte, un phare calme).
 * `faisceaux` : `false` quand le dessin pose ses propres faisceaux (animés), sans les deux du kit.
 * Besoin : `Defs noms={['mur', 'rouge', 'faisceau', 'lueur']}` (les trois phares proches partagent leurs dégradés).
 */

import { EtudePeinte } from './Peinture';
import { Fin, useDegrade } from './Decor';
import { f, touche } from './geometrie';
import { Faisceaux, Lueur } from './lumiere';
import { mix, R, voile } from './palette';
import { Rocher } from './terre';

const HAUT = 88;
const demiLargeur = (t: number): number => 14 - 4.6 * t;
const tranche = (t0: number, t1: number): string =>
  `M${f(-demiLargeur(t0))} ${f(-HAUT * t0)}L${f(-demiLargeur(t1))} ${f(-HAUT * t1)}H${f(demiLargeur(t1))}L${f(demiLargeur(t0))} ${f(-HAUT * t0)}Z`;

/** Les bandes rouges de la tour, de bas en haut (fractions de la hauteur) : deux par défaut, une ou trois pour numéroter. */
const BANDES: Record<1 | 2 | 3, ReadonlyArray<readonly [number, number]>> = {
  1: [[0.4, 0.64]],
  2: [[0.2, 0.42], [0.62, 0.84]],
  3: [[0.1, 0.26], [0.4, 0.56], [0.7, 0.86]],
};
/** Les fenêtres de la tour : `[haut, hauteur]` du petit carré de métal, une par bande. */
const FENETRES: Record<1 | 2 | 3, ReadonlyArray<readonly [number, number]>> = {
  1: [[-48, 5]],
  2: [[-33, 6], [-57, 5]],
  3: [[-22, 6], [-47, 5], [-71, 5]],
};

export interface PhareProps {
  x?: number;
  y?: number;
  s?: number;
  /** Lanterne allumée : une escale franchie ou en cours. */
  allume?: boolean;
  /** 0 net … 1 fondu dans la brume. Au-dessus de 0, la tour est peinte en aplats (sans dégradé) : un phare lointain ne coûte rien. */
  brume?: number;
  graine?: number;
  /** Le nombre de bandes rouges de la tour (2 par défaut). */
  bandes?: 1 | 2 | 3;
  /** La tour peinte à deux bandes des cartes de route. */
  peint?: boolean;
  /** La couleur de la lumière (`R.lumiere` par défaut) : lanterne, lueur et faisceaux. */
  couleur?: string;
  /** Poser (ou non) les deux faisceaux et la lueur du kit quand la lanterne est allumée : `false` si le dessin a les siens. */
  faisceaux?: boolean;
}

export function Phare({ x = 0, y = 0, s = 1, allume = false, brume = 0, graine = 1, bandes = 2, peint = false, couleur, faisceaux = true }: PhareProps) {
  const g = useDegrade();
  const c = (couleur: string) => voile(couleur, brume);
  const net = brume === 0;
  const vitreEteinte = mix(R.brume, 70, R.metal);
  const lumiere = couleur ?? R.lumiere;
  const tour = (
    <>
      <Rocher graine={graine} brume={brume} />
      <rect x={-17} y={-5} width={34} height={9} rx={2} fill={c(R.rocheOmbre)} />
      {/* la tour : un cône éclairé à gauche */}
      <path d={`M-14 0L-9.4 ${-HAUT}H9.4L14 0Z`} fill={net ? g('mur') : voile(R.mur, brume)} />
      {net ? null : <path d={`M2 0L1.4 ${-HAUT}H9.4L14 0Z`} fill={c(R.murOmbre)} />}
      <path data-bandes={bandes} d={BANDES[bandes].map(([a, b]) => tranche(a, b)).join('')} fill={net ? g('rouge') : c(R.rouge)} />
      <path d="M-11.6 -4L-8 -82" stroke={c(R.lueur)} strokeWidth={1.5} strokeLinecap="round" fill="none" />
      <path d={`M-3 0V-7Q0 -11 3 -7V0Z${FENETRES[bandes].map(([haut, h]) => `M-2 ${haut}h4v${h}h-4Z`).join('')}`} fill={c(R.metal)} />
      {/* galerie, garde-corps, lanterne, toit */}
      <rect x={-13.6} y={-91} width={27.2} height={4.6} rx={1.6} fill={c(R.metal)} />
      <path d="M-12.2 -94.4H12.2" stroke={c(R.metal)} strokeWidth={5} strokeDasharray="1.2 2.5" fill="none" />
      <path d="M-12.8 -97H12.8" stroke={c(R.metal)} strokeWidth={1.2} strokeLinecap="round" fill="none" />
      <path d="M-8.6 -111Q0 -123 8.6 -111Z" fill={c(R.rougeOmbre)} />
      <Fin niveau={2}>
        <path d="M0 -122V-128" stroke={c(R.metal)} strokeWidth={1.4} strokeLinecap="round" fill="none" />
        <circle cx={0} cy={-129} r={1.5} fill={c(R.metal)} />
      </Fin>
    </>
  );
  return (
    <g transform={`translate(${f(x)} ${f(y)}) scale(${s})`}>
      {/* reflets dans l'eau : opaques */}
      <path d={touche(-1, 17, 2, 64, 15, 3)} fill={mix(c(R.mur), 30, R.mer2)} />
      <path d={touche(1, 28, 3, 56, 11, -2)} fill={mix(c(R.rouge), 28, R.mer2)} />
      {allume ? <path d={touche(0, 19, 0, 78, 5.2, 1.6)} fill={mix(lumiere, 50, R.mer2)} /> : null}
      {peint && bandes === 2 ? (
        <EtudePeinte nom="phare" x={-39} y={-132} width={78} height={139} preserveAspectRatio="xMidYMin meet" opacity={brume ? 1 - brume * 0.6 : undefined}>{tour}</EtudePeinte>
      ) : tour}
      <rect data-lanterne={allume ? 'pleine' : 'vide'} x={-6.2} y={-111} width={12.4} height={14} rx={1.4} fill={allume ? lumiere : c(vitreEteinte)} />
      {allume ? <rect x={-3.4} y={-108} width={4.4} height={8} rx={1.6} fill={couleur ? mix('white', 50, lumiere) : R.lueur} /> : null}
      <path d="M-2 -111V-97M2 -111V-97" stroke={c(R.metal)} strokeWidth={1} fill="none" />
      {allume && faisceaux ? (
        <g transform="translate(0 -103)">
          <Faisceaux couleur={couleur} />
          <Lueur r={30} couleur={couleur} />
        </g>
      ) : null}
    </g>
  );
}
