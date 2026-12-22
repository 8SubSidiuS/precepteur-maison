/**
 * Illustrations du Hors-piste : les huit vignettes du bureau du détective (`DossierArt`), les quatre ateliers du studio
 * (`AtelierArt`) et les deux grandes portes du hub (`PorteDetective`, `PorteStudio`).
 *
 * Gouache économe du Tome 13 (bible v1) : une seule lumière en haut à gauche, trois valeurs, contour fin de la teinte d'ombre, rôles
 * du kit seulement (la teinte du dossier arrive par `--il-mat`). Décoratives : toujours `aria-hidden`, le texte porte le sens.
 */

import { EtudePeinte } from '@/ui/illustrations/atelier/Peinture';
import type { ReactNode } from 'react';
import type { StudioWorkshopId } from '@/engines/daily-life/studio-director';
import { cn } from '@/ui/cn';
import { CadreVignette, type Detail, detailPour } from '@/ui/illustrations/atelier';
import { DecorVignette, ObjetTeinte, type Teinte } from './teinte';
import { OBJETS_ATELIER, OBJETS_DOSSIER } from './objets-dossiers';
import type { DossierId } from './progression';

export type { Teinte };

interface PropsVignette {
  teinte: Teinte;
  /** Largeur d'affichage en px, pour choisir le niveau de détail (`detailPour`) ; sans elle, tout le détail. */
  px?: number;
  detail?: Detail;
  className?: string;
}

function Vignette({ teinte, px, detail, className, graine, children }: PropsVignette & { graine: number; children: ReactNode }) {
  return (
    <DecorVignette teinte={teinte} detail={detail ?? (px ? detailPour(px) : undefined)} className={cn('block w-full', className)}>
      <CadreVignette graine={graine}>
        <ObjetTeinte>{children}</ObjetTeinte>
        <rect x={2} y={2} width={116} height={86} rx={3} fill="none" stroke="var(--hp-matiere)" strokeWidth={1.8} />
      </CadreVignette>
    </DecorVignette>
  );
}

/** Vignette illustrée d'un dossier du détective (fond teinté + objet-indice). */
export function DossierArt({ id, teinte, px, detail, className }: { id: DossierId } & PropsVignette) {
  const Objet = OBJETS_DOSSIER[id];
  return (
    <Vignette teinte={teinte} px={px} detail={detail} className={className} graine={id.length + 3}>
      <Objet />
      <EtudePeinte nom={id} width={120} height={90} />
    </Vignette>
  );
}

const PLANCHES_ATELIER = {
  WORKSHOP_SHIP_ENGINEERING: 'navire',
  WORKSHOP_CLIMBING_TOPO_ADVENTURE: 'escalade',
  WORKSHOP_FREE_CURIOSITY_LAB: 'telescope',
  WORKSHOP_CHALLENGE_MINIGAME_CREATOR: 'defis',
} as const satisfies Record<StudioWorkshopId, string>;

/** Vignette illustrée d'un atelier du studio. */
export function AtelierArt({ id, teinte, px, detail, className }: { id: StudioWorkshopId } & PropsVignette) {
  const Objet = OBJETS_ATELIER[id];
  return (
    <Vignette teinte={teinte} px={px} detail={detail} className={className} graine={(id.length % 7) + 2}>
      <Objet />
      <EtudePeinte nom={PLANCHES_ATELIER[id]} width={120} height={90} />
    </Vignette>
  );
}

/** Les deux grandes portes du hub : voir `portes.tsx` (le bureau du détective, l'établi du studio). */
export { PorteDetective, PorteStudio } from './portes';
