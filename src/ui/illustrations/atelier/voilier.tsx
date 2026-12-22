/**
 * Le voilier : le pion de la route Traversée (il remplace le ferry). Sa grand-voile est à l'ACCENT de l'enfant ; sa coque, son
 * foc et son sillage sont du décor. Dessiné autour de (0, 0) = ligne de flottaison au centre, 100 de large, 72 de haut.
 *
 * Le voilier est un frère du décor, jamais un enfant d'un groupe découpé : l'application l'anime (translation, vers l'étape suivante)
 * par un `<g data-role="pawn">` posé après le décor. Besoin : `Defs noms={['voile', 'mur']}`.
 */

import { EtudePeinte } from './Peinture';
import { useDegrade } from './Decor';
import { f, touche } from './geometrie';
import { mix, R } from './palette';

export function Voilier({ x = 0, y = 0, s = 1 }: { x?: number; y?: number; s?: number }) {
  const g = useDegrade();
  return (
    <g transform={`translate(${f(x)} ${f(y)}) scale(${s})`}>
      <ellipse cx={2} cy={9} rx={36} ry={5} fill={mix(R.mer4, 40, R.mer2)} />
      <path d={touche(-6, 12, -4, 50, 24, 2)} fill={mix(R.acc, 26, R.mer2)} />
      <path d="M-34 6Q-48 9-66 6M-30 10Q-40 12-52 10" stroke={R.ecume} strokeWidth={2.6} strokeLinecap="round" fill="none" />
      <EtudePeinte nom="voilier" x={-34} y={-69} width={74} height={80} preserveAspectRatio="xMidYMax meet">
        <path d="M-31 -4L35 -7Q31 8 14 10L-18 10Q-28 6-31 -4Z" fill={R.rougeOmbre} />
        <path d="M-30 -4L35 -7Q34 -3 33 0L-29 2Z" fill={R.mur} />
        <path d="M-27 5Q-8 9 14 8" stroke={R.rouge} strokeWidth={2} strokeLinecap="round" fill="none" />
        <path d="M-9 -7V-15Q-9 -17 -7 -17H9Q11 -17 11 -15V-7Z" fill={R.murMi} />
        <path d="M-5 -13h3M2 -13h3" stroke={R.metal} strokeWidth={3} strokeLinecap="round" fill="none" />
        <path d="M3 -4V-62M-27 -11L3 -14" stroke={R.metal} strokeWidth={1.7} strokeLinecap="round" fill="none" />
        <path d="M2 -58L2 -15L-27 -11Q-15 -36 2 -58Z" fill={g('voile')} />
        <path d="M5 -54L5 -14L38 -8Q26 -32 5 -54Z" fill={g('mur')} />
        <path d="M3 -62L15 -65L3 -68Z" fill={R.accClair} />
      </EtudePeinte>
      <path d="M5 -68l10 2.5L5 -63Z" fill={R.acc} stroke={R.accOmbre} strokeWidth={0.6} />
    </g>
  );
}
