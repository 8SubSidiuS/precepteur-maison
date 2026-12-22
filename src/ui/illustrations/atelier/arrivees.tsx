import { PaysagePeint } from './Peinture';
import { R } from './palette';

/** Le bas de l'anneau est à l'origine. Les deux plaquettes reposent sur la paroi peinte. */
export function RelaisPeint({ s = 1, atteint = false }: { s?: number; atteint?: boolean }) {
  return (
    <g transform={`scale(${s})`}>
      <PaysagePeint nom="relais" x={-28} y={-58} width={56} height={58} preserveAspectRatio="xMidYMax meet">
        <path d="M-20 -35Q-13 -15 0 -8Q12 -15 19 -29" fill="none" stroke={R.metalClair} strokeWidth={2.8} />
        <circle cx={0} cy={-5} r={4} fill="none" stroke={R.metalClair} strokeWidth={2.2} />
      </PaysagePeint>
      {atteint && <path d="M-1 -6C-6 0 -7 9 -3 12Q1 14 2 9L1 -2" fill="none" stroke={R.acc} strokeWidth={2.2} strokeLinecap="round" />}
    </g>
  );
}

/** Le montant du premier plan descend devant la ligne, celui de l'autre rive derrière elle. */
export function PortiquePeint({ s = 1, atteint = false }: { s?: number; atteint?: boolean }) {
  return (
    <g transform={`scale(${s})`}>
      <PaysagePeint nom="portique" x={-52} y={-68} width={102} height={80} preserveAspectRatio="xMidYMax meet">
        <path d="M-44 -13L-43 -54L39 -63V9" fill="none" stroke={R.metal} strokeWidth={3} />
        <path d="M-42 -52L37 -61" fill="none" stroke={R.mur} strokeWidth={5} strokeDasharray="5 3" />
      </PaysagePeint>
      {atteint && <circle cx={31} cy={-58} r={2.5} fill={R.lumiere} />}
    </g>
  );
}
