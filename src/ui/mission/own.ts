/**
 * Une étape dont la réponse est celle de l'enfant : le Précepteur n'en connaît pas la solution (un devoir saisi, une vérification rapide,
 * une question de plan, un devoir préparé et relu avec le parent). Pas de début de réponse écrit d'avance, pas de verdict. Une seule
 * définition, pour l'écran de l'étape (`StepView`) et pour la télécommande (`RemoteDock`, dont le retour de F3 dit autre chose dans ce cas).
 */

import type { MonoconsigneStep, SlicedHomeworkMission } from '@/ai/schemas/monoconsigne.schema';
import { isHomeworkWithoutKnownSolution } from '@/engines/scaffolding-6e/monoconsigne-slicer';

export function answerIsOwn(
  mission: Pick<SlicedHomeworkMission, 'missionId' | 'answerMode' | 'sourceOrigin'>,
  step: Pick<MonoconsigneStep, 'stepKind'|'verifiedHere'> | undefined
): boolean {
  return mission.sourceOrigin === 'PARENT_CLAUDE_REVIEWED' || step?.stepKind === 'check' || step?.stepKind === 'plan_question' || (!step?.verifiedHere && isHomeworkWithoutKnownSolution(mission));
}
