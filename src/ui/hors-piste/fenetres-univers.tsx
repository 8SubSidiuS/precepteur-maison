/**
 * La vue lointaine de l'univers derrière la fenêtre des deux portes (66 × 86) : le même sujet que le bandeau (`decors-univers.tsx`),
 * réduit à sa silhouette — l'horizon, la forme dominante, l'arrivée (≤ 40 éléments). Une seule source de sujets pour les cinq univers.
 * Besoin : `Defs noms={['ciel', 'halo', 'faisceau', 'lueur']}` dans le dessin qui la pose. Coordonnées : 0 à 66 × 0 à 86.
 */

import {
  Astre,
  Ciel,
  Cypres,
  Etoiles,
  Fanion,
  hasard,
  Lointain,
  mix,
  Phare,
  type Pt,
  R,
  Refuge,
  rugueux,
  Station,
  Tribune,
  voile,
} from '@/ui/illustrations/atelier';
import type { ResolvedUnivers } from '@/ui/univers';

export const FENETRE_W = 66;
export const FENETRE_H = 86;

const AUCUN = 'none';
const sx = (pts: ReadonlyArray<readonly [number, number]>): Pt[] => pts.map(([x, y]) => [x, y] as Pt);

/** Une graine déterministe par univers (le même dessin au rendu serveur et au rendu client). */
const graineDe = (univers: ResolvedUnivers): number => univers.length * 17 + univers.charCodeAt(0);

export function VueFenetre({ univers }: { univers: ResolvedUnivers }) {
  const r = hasard(graineDe(univers));
  switch (univers) {
    case 'traversee':
      return (
        <g>
          <Ciel w={66} hz={46} />
          <Astre cx={16} cy={22} r={6.4} halo={34} graine={2} />
          <Lointain pts={sx([[-2, 47], [-2, 40], [8, 36], [18, 40], [26, 47]])} plan="loin" graine={2} amp={0.6} />
          <Lointain pts={sx([[50, 47], [56, 42], [68, 40], [68, 47]])} plan="cote" graine={3} amp={0.6} />
          <rect x={0} y={46} width={66} height={40} fill={mix(R.mer1, 70, R.mer2)} />
          <path d="M0 56Q16 53 33 56T66 55V86H0Z" fill={R.mer2} />
          <path d="M0 68Q18 65 36 68T66 67V86H0Z" fill={R.mer3} />
          <path d="M6 60h8M30 63h10M46 58h9M14 74h10M42 76h12" stroke={R.ecume} strokeWidth={1.1} strokeLinecap="round" fill={AUCUN} />
          <Phare x={44} y={72} s={0.36} allume brume={0.01} graine={2} />
        </g>
      );
    case 'horizon':
      return (
        <g>
          <Ciel w={66} hz={42} />
          <Astre cx={46} cy={18} r={6} halo={30} graine={3} />
          <Lointain pts={sx([[-2, 42], [-2, 28], [14, 22], [28, 28], [44, 20], [68, 26], [68, 42]])} plan="loin" graine={3} amp={0.7} />
          <Lointain pts={sx([[-2, 54], [-2, 36], [16, 32], [34, 38], [52, 31], [68, 36], [68, 54]])} plan="cote" graine={4} amp={0.7} />
          <path d={rugueux(sx([[-2, 88], [-2, 50], [20, 44], [40, 50], [68, 42], [68, 88]]), 0.8, r, { sub: 2 })} fill={voile(R.vert, 0.42)} />
          <g transform="translate(46 52)">
            <Refuge s={0.3} />
          </g>
          <path d={rugueux(sx([[-2, 88], [-2, 68], [26, 60], [50, 66], [68, 60], [68, 88]]), 0.8, r, { sub: 2 })} fill={R.vert} />
          <g transform="translate(12 68) scale(0.55)">
            <Cypres />
          </g>
          <g transform="translate(20 70) scale(0.7)">
            <Cypres />
          </g>
          <path d={rugueux(sx([[-2, 88], [-2, 78], [30, 74], [68, 78], [68, 88]]), 0.8, r, { sub: 2 })} fill={R.vertOmbre} />
        </g>
      );
    case 'falaise': {
      const roche = mix(R.u1, 34, R.roche);
      return (
        <g>
          <Ciel w={66} hz={86} />
          <Astre cx={54} cy={13} r={5} halo={26} graine={4} />
          <Lointain pts={sx([[24, 88], [30, 52], [44, 38], [58, 46], [68, 36], [68, 88]])} plan="loin" graine={4} amp={0.8} />
          <path d={rugueux(sx([[-2, 88], [-2, -2], [32, -2], [44, 14], [54, 26], [60, 22], [68, 40], [68, 88]]), 0.9, r, { sub: 3 })} fill={roche} />
          <path d={rugueux(sx([[-2, 88], [-2, -2], [20, -2], [30, 30], [22, 60], [14, 88]]), 0.9, r, { sub: 2 })} fill={mix(R.rocheClair, 52, roche)} />
          <path d="M-2 28L66 14V20L-2 34ZM-2 54L66 38V46L-2 60ZM-2 78L66 62V70L-2 86Z" fill={mix(R.pierre, 48, roche)} />
          <Fanion x={58} y={25} s={0.5} />
        </g>
      );
    }
    case 'orbite': {
      const planete = mix(R.u1, 46, R.mer3);
      return (
        <g>
          <rect x={0} y={0} width={66} height={52} fill={mix(R.u1, 24, R.cielZenith)} />
          <rect x={0} y={52} width={66} height={34} fill={mix(R.u4, 26, R.cielHaut)} />
          <Etoiles w={66} hauteur={60} nombre={14} graine={5} />
          <Astre cx={50} cy={12} r={4.6} halo={26} graine={5} />
          <circle cx={6} cy={112} r={62} fill={mix(R.ecume, 46, R.u4)} />
          <circle cx={6} cy={112} r={59} fill={planete} />
          <path d="M-52 112A59 59 0 0 1 4 53A59 59 0 0 0 -36 112Z" fill={mix(R.u1, 62, R.mer1)} />
          <g transform="translate(42 32)">
            <Station s={0.3} />
          </g>
        </g>
      );
    }
    default:
      return (
        <g>
          <Ciel w={66} hz={44} />
          <Astre cx={46} cy={16} r={5.6} halo={28} graine={6} />
          <Lointain pts={sx([[-2, 45], [-2, 36], [12, 32], [26, 38], [34, 45]])} plan="loin" graine={6} amp={0.6} />
          <rect x={0} y={44} width={66} height={44} fill={voile(R.vert, 0.3)} />
          <path d="M-2 88V66Q12 60 34 56T68 50V88Z" fill={R.vert} />
          <g transform="translate(24 52)">
            <Tribune w={34} h={7} />
          </g>
          <path d="M-2 78Q16 72 34 66T68 60V70Q40 80 20 86L-2 88Z" fill={mix(R.u1, 26, R.roche)} />
          <path d="M-2 78Q16 72 34 66T68 60" stroke={R.rouge} strokeWidth={1.8} fill={AUCUN} />
          <path d="M-2 78Q16 72 34 66T68 60" stroke={R.mur} strokeWidth={1.8} strokeDasharray="4 4" fill={AUCUN} />
          <path d="M52 64V44M62 62V44" stroke={R.metal} strokeWidth={1.6} strokeLinecap="round" fill={AUCUN} />
          <rect x={50} y={40} width={14} height={6} rx={1} fill={R.rouge} />
          <Fanion x={63} y={44} s={0.45} />
        </g>
      );
  }
}
