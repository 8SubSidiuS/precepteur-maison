import type { StudioContrastSketch, StudioWorkshopId } from '@/engines/daily-life/studio-director';
import { cn } from '@/ui/cn';
import { atelierParId } from './donnees-studio';

const DETAILS_POUSSES: Record<StudioWorkshopId, Record<StudioContrastSketch['sketchId'], string>> = {
  WORKSHOP_SHIP_ENGINEERING: {
    A: 'Un réservoir relie les deux coques. L’eau peut passer d’un côté du bateau à l’autre.',
    B: 'Deux amortisseurs encadrent la cabine ronde pour amortir ses mouvements.',
  },
  WORKSHOP_CLIMBING_TOPO_ADVENTURE: {
    A: 'Une tyrolienne relie la falaise au pont du bateau.',
    B: 'La mer recouvre le passage au pied de la falaise.',
  },
  WORKSHOP_FREE_CURIOSITY_LAB: {
    A: 'Au fond du canyon, l’air chaud fait trembler les contours du paysage.',
    B: 'Le flot s’élargit et l’eau blanche envahit le canyon.',
  },
  WORKSHOP_CHALLENGE_MINIGAME_CREATOR: {
    A: 'Une cloche et un petit drapeau apparaissent au-dessus des leviers.',
    B: 'Sur la table, un coffre ouvert permet de comparer les indices avec le vase.',
  },
};

export function EtudeEsquisse({ atelier, variante, poussee = false, className }: {
  atelier: string;
  variante: string;
  poussee?: boolean;
  className?: string;
}) {
  const meta = atelierParId(atelier);
  if (!meta || (variante !== 'A' && variante !== 'B')) return null;
  const nom = `hp-etude-${meta.slug}-${variante.toLowerCase()}${poussee ? '-poussee' : ''}`;
  return <img
    key={nom}
    src={`/illustrations/gouache-v1/${nom}.webp`}
    alt={poussee ? DETAILS_POUSSES[meta.id][variante] : ''}
    width={580}
    height={322}
    className={cn('hp-etude block aspect-[580/322] h-auto w-full rounded-xl object-cover', className)}
  />;
}
