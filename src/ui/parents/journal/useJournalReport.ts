'use client';

import { useMemo } from 'react';
import { isHomeworkWithoutKnownSolution } from '@/engines/scaffolding-6e/monoconsigne-slicer';
import { buildJournalReport, countedWorkedDays, type JournalReport } from '@/stores/journalAggregates';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { useJournalStore } from '@/stores/useJournalStore';
import { useProfileStore } from '@/stores/useProfileStore';

/**
 * Rapport du journal de l'enfant actif (semaines glissantes, soirées mises de côté exclues).
 * Il se recalcule à chaque nouvel événement ou changement de quarantaine, jamais à chaque rendu.
 */
export function useJournalReport(): JournalReport {
  const events = useJournalStore((s) => s.events);
  const quarantinedDays = useJournalStore((s) => s.quarantinedDays);
  return useMemo(() => buildJournalReport({ events, quarantinedDays, now: new Date() }), [events, quarantinedDays]);
}

/**
 * Les soirs travaillés de l'enfant actif qui comptent : ceux du profil, sans les soirées mises de côté (comme les courbes et le
 * résumé, tout total de l'Espace Parents les ignore).
 */
export function useWorkedEvenings(): string[] {
  const workedDays = useProfileStore((s) => s.workedDays);
  const quarantinedDays = useJournalStore((s) => s.quarantinedDays);
  return useMemo(() => countedWorkedDays(workedDays, quarantinedDays), [workedDays, quarantinedDays]);
}

/**
 * « Du premier coup » (étape validée sans réponse « pas encore ») n'a de sens que s'il existe un devoir dont la réponse est connue.
 * Un devoir saisi par le parent n'a aucune réponse attendue : le Précepteur n'y dit JAMAIS « pas encore » (voir `StepView`), donc aucune
 * étape n'y compte d'erreur et la part « du premier coup » vaut 100 % par construction, quel que soit l'enfant. Cette mesure n'est montrée
 * que si le profil a au moins un devoir à réponse vérifiée (la démonstration, un cours de l'assistant avec sa clé).
 */
export function useFirstTryMeasurable(): boolean {
  return usePrecepteurStore((s) => s.ferryHoldMissions.some((mission) => !isHomeworkWithoutKnownSolution(mission)));
}
