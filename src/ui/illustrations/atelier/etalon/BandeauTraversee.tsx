/**
 * ÉTALON — le bandeau de route de l'univers Traversée (type `bandeau`, cadre ≈ 4 : 1).
 *
 * Mer, quatre phares (les escales : deux franchis, une en cours, une à faire dans la brume), le port (l'arrivée), le chemin
 * (fait à l'accent cerné de clair, à faire en points d'écume) et le voilier (le pion). Soir = nuit en mer : lune, phares allumés,
 * faisceaux, étoiles ; jamais de soleil la nuit. Un seul dessin pour les trois thèmes (`tokens.css`).
 *
 * Structure (à reprendre par `z-route` pour les cinq univers) :
 *   <Decor>
 *     <Defs>                     dégradés partagés (8 sur 12)
 *     <CadrePeint>               décor découpé : ciel, terres, mer, escales, chemin, avant-plan
 *     <g data-role="pawn">       le pion, FRÈRE du décor (jamais dans le groupe découpé : règle A-2)
 *   </Decor>
 * Aucun filtre, aucun `mix-blend-mode`, aucun masque. Budget : ≤ 450 éléments, ≤ 12 dégradés, ≤ 12 lavis.
 */

import type { RouteStepStatus } from '@/ui/illustrations/route/types';
import { Astre, Ciel, Etoiles, Filament, Nuage } from '../ciel';
import { Decor, Defs, Fin, Jour } from '../Decor';
import { Cretes, Mer, Reflet, VagueAvant } from '../eau';
import { f, pointsCourbe, type Pt } from '../geometrie';
import { Phare } from '../phare';
import { mix, R, voile } from '../palette';
import { Goemon, Lointain, Maison, RocherAvant } from '../terre';
import { Anneau, CadrePeint, RouteAVenir, RouteFaite } from '../traits';
import { Voilier } from '../voilier';
import { detailPour, type Detail } from '../budget';

export interface BandeauTraverseeProps {
  /** Un statut par escale (quatre ; les autres sont ignorées). */
  statuts?: readonly RouteStepStatus[];
  /** Largeur du dessin, en unités : 1 000 (tablette) ou ≈ 640 (téléphone : les positions se resserrent, les objets gardent leur taille). */
  w?: number;
  /** Mode compact (carte de la prochaine mission, en-tête de séance) : la bande utile du décor, 64 px de haut à l'écran. */
  compact?: boolean;
  /** Largeur d'affichage en px, pour choisir le niveau de détail. */
  px?: number;
  detail?: Detail;
  className?: string;
}

const H = 250;
const HZ = 112;

/** Les jalons du chemin, dans le repère 1 000 de large (voir `sx`). */
const JALONS: readonly Pt[] = [[16, 240], [96, 238], [196, 234], [262, 224], [338, 208], [412, 221], [470, 233], [560, 240], [650, 232], [730, 196], [790, 163], [850, 150], [900, 146]];
/** Où se tient le pion pour chaque étape en cours (abscisse dans le repère 1 000) : juste avant son phare. */
const PION_X = [74, 262, 478, 690, 846];

export function BandeauTraversee({ statuts = ['done', 'done', 'current', 'todo'], w = 1000, compact = false, px, detail, className }: BandeauTraverseeProps) {
  const sx = w / 1000;
  const niveau = detail ?? (px ? detailPour(px) : 'complet');
  const X = (x: number) => x * sx;
  const courant = statuts.indexOf('current');
  const faits = statuts.filter((s) => s === 'done').length;
  const indicePion = courant >= 0 ? courant : Math.min(faits, 4);
  const lit = (i: number) => statuts[i] === 'done' || statuts[i] === 'current';

  const jalons = JALONS.map(([x, y]): Pt => [X(x), y]);
  const courbe = pointsCourbe(jalons, 14);
  const pionX = X(PION_X[indicePion]);
  const coupe = Math.max(1, courbe.findIndex(([px2]) => px2 >= pionX));
  const faite = courbe.slice(0, coupe + 1);
  const avenir = courbe.slice(coupe);
  const pionY = courbe[coupe]?.[1] ?? 228;

  const nuages = [
    [338, 46, 150, 30, 3],
    [566, 76, 112, 20, 4],
    [820, 38, 176, 34, 5],
    [70, 84, 96, 18, 6],
  ] as const;

  const escales = [
    { x: 150, y: 212, s: 0.92, brume: 0, graine: 3 },
    { x: 330, y: 166, s: 0.6, brume: 0.1, graine: 4 },
    { x: 610, y: 206, s: 1.1, brume: 0, graine: 5 },
    { x: 790, y: 146, s: 0.46, brume: 0.52, graine: 6 },
  ];

  return (
    <Decor
      kind="bandeau"
      viewBox={compact ? `0 64 ${f(w)} 132` : `0 0 ${f(w)} ${H}`}
      detail={niveau}
      className={className}
      data={{ 'data-univers': 'traversee' }}
    >
      <Defs noms={['ciel', 'mer', 'halo', 'mur', 'rouge', 'voile', 'faisceau', 'lueur']} />
      <CadrePeint w={w} h={H} marge={6} graine={21}>
        <Ciel w={w} hz={HZ} />
        <Etoiles w={w} hauteur={HZ - 14} nombre={42} graine={11} />
        <Astre cx={X(186)} cy={62} r={24} halo={150} />
        {nuages.map(([cx, cy, cw, ch, g]) => (
          <Nuage key={g} cx={X(cx)} cy={cy} w={cw} h={ch} graine={g} />
        ))}
        <Filament x1={X(430)} y1={22} x2={X(560)} y2={18} />
        <Filament x1={X(640)} y1={52} x2={X(770)} y2={50} w={3.4} />
        <Jour>
          <Fin>
            <path
              d={`M${f(X(520))} 40q5-5 10 0q5-5 10 0M${f(X(548))} 56q4-4 8 0q4-4 8 0M${f(X(496))} 62q3-3 6 0q3-3 6 0M${f(X(760))} 30q6-6 12 0q6-6 12 0`}
              fill="none"
              stroke={mix(R.encre, 55, R.cielBas)}
              strokeWidth={1.8}
              strokeLinecap="round"
            />
          </Fin>
        </Jour>
        <Lointain pts={[[-10, HZ + 1], [-10, 96], [28, 88], [52, 92], [84, 79], [122, 90], [152, 86], [190, 100], [226, 107], [256, HZ + 1]].map(([x, y]): Pt => [X(x), y])} plan="loin" graine={7} />
        <Lointain pts={[[-10, HZ + 1], [-10, 103], [40, 99], [72, 105], [112, 100], [142, HZ + 1]].map(([x, y]): Pt => [X(x), y])} plan="cote" graine={8} />
        <Lointain pts={[[664, HZ + 1], [692, 103], [722, 99], [756, 106], [806, HZ + 1]].map(([x, y]): Pt => [X(x), y])} plan="loin" graine={9} />
        <Mer w={w} hz={HZ} bas={H} densite={100} graine={21} />
        <Reflet cx={X(186)} hz={HZ} />
        <Cretes w={w} hz={HZ} bas={H} nombre={15} />
        {/* l'arrivée et les escales lointaines d'abord, puis le chemin, puis les escales proches */}
        <g data-role="marker" data-status={statuts[3] ?? 'todo'} data-step={3}>
          <Phare x={X(escales[3].x)} y={escales[3].y} s={escales[3].s} allume={lit(3)} brume={lit(3) ? 0.2 : escales[3].brume} graine={escales[3].graine} />
        </g>
        <g data-role="arrival">
          <Port x={X(905)} y={136} s={0.78} />
        </g>
        <g data-role="marker" data-status={statuts[1] ?? 'todo'} data-step={1}>
          <Phare x={X(escales[1].x)} y={escales[1].y} s={escales[1].s} allume={lit(1)} brume={lit(1) ? escales[1].brume : 0.45} graine={escales[1].graine} />
        </g>
        <RouteAVenir pts={avenir} hz={HZ} bas={H} />
        <RouteFaite pts={faite} />
        <g data-role="marker" data-status={statuts[2] ?? 'todo'} data-step={2}>
          <Phare x={X(escales[2].x)} y={escales[2].y} s={escales[2].s} allume={lit(2)} brume={lit(2) ? 0 : 0.5} graine={escales[2].graine} />
        </g>
        <g data-role="marker" data-status={statuts[0] ?? 'todo'} data-step={0}>
          <Phare x={X(escales[0].x)} y={escales[0].y} s={escales[0].s} allume={lit(0)} brume={lit(0) ? 0 : 0.5} graine={escales[0].graine} />
        </g>
        {/* l'avant-plan : un rocher sombre à gauche, du goémon, la vague */}
        <RocherAvant pts={[[-14, H + 8], [-14, 222], [8, 214], [34, 220], [52, 232], [82, 240], [112, 256], [126, H + 8]]} />
        <Goemon x={10} y={240} hauteur={56} />
        <VagueAvant x0={X(380)} x1={w + 30} y={243} bas={H + 4} />
      </CadrePeint>
      <g data-role="pawn" transform={`translate(${f(pionX)} ${f(pionY - 12)})`}>
        <g transform="translate(0 10)">
          <Anneau rx={60} ry={10} />
        </g>
        <Voilier s={0.8} />
      </g>
    </Decor>
  );
}

/** Le port : une colline verte dans la brume, cinq maisons, un clocher, le quai, le fanion à l'accent. Autour de (0, 0) = quai. */
function Port({ x, y, s }: { x: number; y: number; s: number }) {
  const v = 0.28;
  const c = (couleur: string) => voile(couleur, v);
  const mur = voile(mix(R.lumiere, 30, R.mur), v);
  return (
    <g transform={`translate(${f(x)} ${f(y)}) scale(${s})`}>
      <ellipse cx={10} cy={9} rx={100} ry={7} fill={mix(R.mer4, 36, R.mer2)} />
      <path d="M-84 0C-76 -14 -58 -30 -22 -40C8 -42 40 -30 74 -16L100 0Z" fill={c(R.vert)} />
      <path d="M-20 0C-4 -14 22 -22 56 -16L100 0Z" fill={c(mix(R.vert, 70, R.roche))} />
      <Maison x={-60} y={-8} w={22} h={17} toit={c(R.rouge)} mur={mur} />
      <Maison x={-34} y={-14} w={20} h={19} toit={R.acc} mur={c(R.mur)} />
      <Maison x={-10} y={-18} w={26} h={22} toit={c(R.rougeOmbre)} mur={c(mix(R.rougeClair, 22, R.mur))} />
      <Maison x={22} y={-12} w={20} h={17} toit={c(R.rouge)} mur={mur} />
      <Maison x={46} y={-6} w={24} h={15} toit={c(R.roche)} mur={c(R.mur)} />
      <rect x={10} y={-50} width={8} height={28} fill={c(R.mur)} />
      <rect x={14.5} y={-50} width={3.5} height={28} fill={c(R.murOmbre)} />
      <path d="M8.4 -50L14 -66L19.6 -50Z" fill={c(R.rougeOmbre)} />
      <path d="M-96 0H108V8H-96Z" fill={c(R.roche)} />
      <path d="M-96 0H108V2.6H-96Z" fill={c(R.rocheClair)} />
      <path d="M-80 8V16M-40 8V16M0 8V16M40 8V16M80 8V16" stroke={c(R.rocheOmbre)} strokeWidth={3} fill="none" />
      <path d="M-64 -26V-60" stroke={c(R.metal)} strokeWidth={1.8} strokeLinecap="round" fill="none" />
      <path d="M-64 -60L-42 -53L-64 -46Z" fill={R.acc} />
    </g>
  );
}
