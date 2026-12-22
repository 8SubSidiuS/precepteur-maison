'use client';

import { createContext, useContext } from 'react';
export { lessonChapter } from '@/shared/lesson-order';

/**
 * Les couvertures attribuées aux leçons de l'écran (`coversOf`) : les parties d'un même chapitre n'ont pas la même image.
 * Calculées à l'affichage, jamais enregistrées dans la leçon : une version plus ancienne de l'application refuserait
 * une couverture qu'elle ne connaît pas.
 */
export const LessonCovers = createContext<ReadonlyMap<string, string>>(new Map());

export function useAssignedCover(lessonId: string | undefined) {
  const covers = useContext(LessonCovers);
  return lessonId ? covers.get(lessonId) : undefined;
}

export function partLabel(part: { number: number; total: number } | undefined) {
  return part ? `Partie ${part.number} sur ${part.total}` : undefined;
}
