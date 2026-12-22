import type { SpatialLessonStopover } from '@/engines/scaffolding-6e/spatial-lesson-map';

/** Une activité intégrée compte une fois, même si l'enfant peut y faire plusieurs essais. */
export function lessonContentsLabel(stopovers: readonly Pick<SpatialLessonStopover, 'visual'>[]): string {
  let figures = 0;
  let workshops = 0;
  for (const { visual } of stopovers) {
    if (!visual) continue;
    if (visual.kind === 'learning_activity') workshops++;
    else figures++;
  }

  const parts = [`${stopovers.length} escale${stopovers.length > 1 ? 's' : ''}`];
  if (figures) parts.push(`${figures} figure${figures > 1 ? 's' : ''} à manipuler`);
  if (workshops) parts.push(workshops === 1 ? '1 atelier interactif' : `${workshops} ateliers interactifs`);
  return parts.join(' · ');
}
