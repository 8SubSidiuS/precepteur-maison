'use client';

import { useIsDemoProfile } from '@/stores/useFamilyStore';
import { useJournalReport, useWorkedEvenings } from './journal/useJournalReport';

/**
 * Le Précepteur a-t-il réellement observé cet enfant ? Tant qu'aucune étape n'a été travaillée (ni soir enregistré), les
 * verdicts du moteur ne sont que ses valeurs de départ : les présenter comme « observés » reviendrait à les inventer.
 * La démonstration, elle, porte ses propres observations d'exemple.
 */
export function useHasObservations(): boolean {
  const demo = useIsDemoProfile();
  const report = useJournalReport();
  // Une soirée mise de côté n'a rien appris au Précepteur : elle ne fait pas une observation.
  const workedDays = useWorkedEvenings();
  return demo || report.totalSteps > 0 || workedDays.length > 0;
}
