/**
 * Règles de la soute (fonctions pures, testées) : quand un devoir est « commencé » et comment on efface son
 * avancement. Le store s'en sert, comme l'écran des missions et l'Espace Parents : une seule définition.
 *
 * Un devoir PAS ENCORE COMMENCÉ peut être retiré de la soute (saisi par erreur, mauvaise matière, doublon). Jamais un
 * devoir commencé ou bouclé : son avancement et ses tampons appartiennent à l'enfant. (Les missions bouclées les plus
 * anciennes, elles, partent d'elles-mêmes au-delà de `MAX_FINISHED_MISSIONS_KEPT`, voir le store.)
 */

import type { SlicedHomeworkMission } from '@/ai/schemas/monoconsigne.schema';

type StepsMap = Record<string, Record<number, string>>;
type FlashMap = Record<string, boolean>;

/** Nombre d'étapes faites d'une mission (plafonné au nombre d'étapes : un état abîmé n'affiche jamais « 5 sur 3 »). */
export function doneStepCount(mission: Pick<SlicedHomeworkMission, 'missionId' | 'steps'>, completedStepsMap: StepsMap): number {
  return Math.min(Object.keys(completedStepsMap[mission.missionId] ?? {}).length, mission.steps.length);
}

/** Au moins une étape faite, ou le défi flash passé. */
export function isMissionStarted(
  mission: Pick<SlicedHomeworkMission, 'missionId' | 'steps'>,
  completedStepsMap: StepsMap,
  flashValidationPassedMap: FlashMap
): boolean {
  return doneStepCount(mission, completedStepsMap) > 0 || Boolean(flashValidationPassedMap[mission.missionId]);
}

interface ProgressMaps {
  completedStepsMap: StepsMap;
  childDraftTracesMap: StepsMap;
  flashValidationPassedMap: FlashMap;
}

/** Les trois tables d'avancement sans les missions `ids` (les autres ne sont pas touchées). */
export function withoutMissionProgress(maps: ProgressMaps, ids: Iterable<string>): ProgressMaps {
  const completedStepsMap = { ...maps.completedStepsMap };
  const childDraftTracesMap = { ...maps.childDraftTracesMap };
  const flashValidationPassedMap = { ...maps.flashValidationPassedMap };
  for (const id of ids) {
    delete completedStepsMap[id];
    delete childDraftTracesMap[id];
    delete flashValidationPassedMap[id];
  }
  return { completedStepsMap, childDraftTracesMap, flashValidationPassedMap };
}

/** Une simple préparation du matériel ne demande ni exercice ni Défi Flash. */
export function requiresMissionFlash(mission: Pick<SlicedHomeworkMission, 'homeworkMode'>): boolean {
  return mission.homeworkMode !== 'organize_only';
}
