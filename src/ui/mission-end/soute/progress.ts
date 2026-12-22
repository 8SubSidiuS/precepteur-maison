import { stepsLine, type MissionProgress } from '@/ui/missions';

/** Même repère que sur l’accueil, quel que soit le décor de l’enfant. */
export function progressText(progress: MissionProgress): string {
  if (progress.finished) return 'Tout est fait';
  if (progress.stepsFinished) return 'Défi Flash à faire : une question rapide';
  if (!progress.done) return stepsLine(progress);
  if (progress.started) return `${progress.done} ${progress.done > 1 ? 'étapes' : 'étape'} sur ${progress.total}`;
  return `${progress.total} ${progress.total > 1 ? 'étapes' : 'étape'}`;
}
