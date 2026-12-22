/**
 * Les décors des mini-jeux du Dojo : la mer, la colonne d'eau, le quai, la bouée, le pont du ferry, la vague. Peints à la manière de
 * l'étalon (aplats mats à trois valeurs, touches de pinceau groupées, écume en tirets), en rôles `--il-*` (Soir = une nuit en mer).
 *
 * Ces jeux sont des scènes de TRAVAIL : le décor est FIXE (aucune animation), discret (contraste faible avec le fond : les zones de
 * clic et les textes restent ce qui se lit), et il ne porte jamais un clic (`pointer-events-none`, `aria-hidden`). Les enveloppes sont
 * des `div` HTML qui remplissent le conteneur (`absolute inset-0`) ; les peintures sont des `<svg>` rognés (`slice`), ancrés en haut ou en
 * bas, pour ne jamais se déformer quelle que soit la forme du conteneur (810 × 300 sur tablette, 354 × 376 sur téléphone…).
 * Trois plans : l'horizon pâle et ses terres lointaines, la mer de pinceaux, le premier plan.
 *
 * Signatures GELÉES (les jeux importent `SeaScene`, `WaveFront`, `FerryTopArt`, `PierPlanks`, `BuoyArt`, `SeaColumn`) : seul le dessin change.
 */

import { EtudePeinte, PaysagePeint } from '@/ui/illustrations/atelier/Peinture';
import { cn } from '@/ui/cn';
import { Decor, Defs, Fin, Lueur, R, mix } from '../atelier';

/** Le dégradé de la mer d'un jeu : un ciel pâle en haut, l'horizon, puis une eau un peu plus profonde vers le bas (toujours claire : les textes restent lisibles). */
function seaGradient(horizonPct: number): string {
  return `linear-gradient(180deg, ${mix(R.cielBas, 60, R.horizon)} 0%, ${R.horizon} ${horizonPct}%, ${R.mer1} ${horizonPct}%, ${mix(R.mer1, 62, R.mer2)} 46%, ${mix(R.mer2, 46, R.mer1)} 100%)`;
}

/**
 * La mer d'un jeu, en fond de la scène. Le conteneur doit être `relative` ; le décor le remplit (`absolute inset-0`).
 * `horizon` : un ciel pâle en haut (les bouées restent toujours sous cette bande), en % de la hauteur.
 */
export function SeaScene({ horizon = 8, className }: { horizon?: number; className?: string }) {
  return (
    <div aria-hidden="true" data-scene="sea" className={cn('pointer-events-none absolute inset-0', className)} style={{ backgroundImage: seaGradient(horizon) }}>
      <svg className="absolute inset-0 size-full" aria-hidden="true" focusable="false">
        <image className="il-j" href="/illustrations/gouache-v1/jeu-large.webp" width="100%" height="100%" preserveAspectRatio="xMidYMin slice" />
        <image className="il-n" href="/illustrations/gouache-v1/jeu-large-nuit.webp" width="100%" height="100%" preserveAspectRatio="xMidYMin slice" />
      </svg>
    </div>
  );
}

/** La colonne d'eau de l'ancre : la surface, l'eau de plus en plus profonde, un fond de sable et de rochers tout en bas (l'ancre ne s'y pose jamais). */
export function SeaColumn({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      data-scene="column"
      className={cn('pointer-events-none absolute inset-0', className)}
      style={{ backgroundImage: `linear-gradient(180deg, ${mix(R.ecume, 34, R.mer1)} 0%, ${R.mer1} 38%, ${mix(R.mer2, 32, R.mer1)} 100%)` }}
    >
      <Decor kind="scene" viewBox="0 0 1000 400" preserveAspectRatio="none" className="absolute inset-0 size-full">
        <PaysagePeint nom="profondeurs" width={1000} height={400} preserveAspectRatio="none" />
      </Decor>
    </div>
  );
}

/** Une bouée de jeu : corps rouge à bande blanche en trois valeurs, mât, lanterne (sa lueur plus forte la nuit), écume et ombre à la ligne d'eau. Boîte 40 × 48. */
export function BuoyArt({ size, className }: { size: number; className?: string }) {
  const contour = mix(R.rougeOmbre, 70, R.encre);
  return (
    <Decor kind="objet" viewBox="0 0 40 48" width={size} height={size * 1.2} className={className}>
      <Defs noms={['lueur']} />
      <Lueur r={6} cx={20} cy={4} jour={0.1} />
      <path d="M3 41q4 3 9 3m12 0q7 1 13-3" fill="none" stroke={R.ecume} strokeWidth={1.1} opacity={0.7} strokeLinecap="round" />
      <EtudePeinte nom="bouee" x={1} y={0} width={38} height={45} preserveAspectRatio="xMidYMax meet">
        <path d="M10 41q1-19 10-22 9 2 11 22z" fill={R.rouge} stroke={contour} />
        <path d="M12 32h16" stroke={R.mur} strokeWidth={4.5} />
      </EtudePeinte>
    </Decor>
  );
}

/** La superstructure du ferry, posée sur le pont : passerelle, fenêtres (allumées la nuit), cheminée, fanion, bastingage. Boîte 400 × 70. */
export function FerryTopArt({ className }: { className?: string }) {
  const coque = mix(R.mer3, 62, R.metal);
  return (
    <Decor kind="objet" viewBox="0 0 400 70" className={className}>
      <EtudePeinte nom="passerelle" x={0} y={0} width={400} height={70} preserveAspectRatio="xMidYMax meet">
        <path d="M131 68V31h94v37M208 30V12h14v18" fill={R.mur} stroke={coque} strokeWidth={2} />
        <path d="M139 41h74" stroke={coque} strokeWidth={8} strokeDasharray="12 4" />
      </EtudePeinte>
      <path d="M0 69h400" stroke={coque} strokeWidth={2} />
    </Decor>
  );
}

/** Le quai vu en plongée. Le cadre large montre la défense et l’eau. En portrait, le centre reste sur les planches, sous les véhicules. */
export function PierPlanks({ className }: { className?: string }) {
  return (
    <div aria-hidden="true" data-scene="pier" className={cn('pointer-events-none absolute inset-0', className)} style={{ backgroundColor: R.bois }}>
      <svg className="absolute inset-0 size-full" aria-hidden="true" focusable="false">
        <image className="il-j" href="/illustrations/gouache-v1/jeu-quai.webp" width="100%" height="100%" preserveAspectRatio="xMidYMid slice" />
        <image className="il-n" href="/illustrations/gouache-v1/jeu-quai-nuit.webp" width="100%" height="100%" preserveAspectRatio="xMidYMid slice" />
      </svg>
    </div>
  );
}

/**
 * Le front de la vague qui efface la phrase : un corps d'eau, une bande plus claire, une crête d'écume le long du bord avant et des
 * gouttes qui s'en détachent. La peinture conserve ses proportions avec un cadrage ancré à droite, du côté de l’écume. L'animation (le balayage) vient du jeu, pas de ce dessin.
 */
export function WaveFront({ className }: { className?: string }) {
  const ns = { vectorEffect: 'non-scaling-stroke' } as const;
  const front = 'M0 0H146C170 12 190 22 176 34C194 44 196 56 178 64C196 74 186 90 160 100H0Z';
  return (
    <Decor kind="objet" viewBox="0 0 200 100" preserveAspectRatio="xMaxYMid slice" className={className}>
      <EtudePeinte nom="ecume" width={200} height={100} preserveAspectRatio="xMaxYMid slice">
        <path d={front} fill={R.mer3} />
        <path d="M0 0H112C132 12 146 24 138 36C150 46 150 58 138 66C148 76 140 90 122 100H0Z" fill={R.mer2} />
        <path d="M0 0H70C86 14 96 26 90 40C98 52 96 62 88 74C94 84 90 94 82 100H0Z" fill={mix(R.mer1, 60, R.mer2)} />
        <path {...ns} d="M146 0C170 12 190 22 176 34C194 44 196 56 178 64C196 74 186 90 160 100" fill="none" stroke={R.ecume} strokeWidth={7} strokeLinecap="round" strokeLinejoin="round" />
        <path {...ns} d="M142 2C166 14 184 22 172 34C188 44 190 56 174 64C190 74 180 88 156 98" fill="none" stroke={R.mur} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" />
        <Fin>
          <path {...ns} d="M182 6h.01M190 30h.01M186 50h.01M193 70h.01M178 86h.01M196 18h.01" stroke={R.ecume} strokeWidth={4} strokeLinecap="round" fill="none" />
        </Fin>
      </EtudePeinte>
    </Decor>
  );
}
