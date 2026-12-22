import { useProfileStore } from '@/stores/useProfileStore';
import { selectActiveProfile, useFamilyStore } from '@/stores/useFamilyStore';
import { beginAttempt } from './reviewAttempt';
import { practiceRow } from './practice';
import { isPaperLine } from '@/shared/paper';
import { isFreeAnswer, isHomeworkAnswer } from '@/shared/homeworkAnswer';
import type { MonoconsigneStep, SlicedHomeworkMission } from '@/ai/schemas/monoconsigne.schema';
import { activeChildStorageKey, refreshProgressBeforeDelivery } from '@/stores/childStorage';
import { unwrittenValue } from '@/stores/storageHealth';
import { CHILD_STORAGE_KEYS } from '@/stores/storageKeys';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { answerIsOwn } from './own';
import type { ValidatedStep } from './types';

export function editableAnswer(mission: SlicedHomeworkMission, step: MonoconsigneStep) {
  return isHomeworkAnswer(step) && answerIsOwn(mission, step) &&
    (!step.parentAnswerRule || step.parentAnswerRule.kind === 'self-check');
}

/** La première validation avance la mission. La relecture ne change que la
 * ligne du cahier et sa copie dans la soute, jamais la trace ni les points. */
export function saveAnswer(id: string, result: Pick<ValidatedStep, 'step'|'line'|'draft'|'parentCorrection'|'paperResult'>, previousLine?: string): boolean {
  const key = activeChildStorageKey(CHILD_STORAGE_KEYS.progression);
  if (!key || !refreshProgressBeforeDelivery()) return false;
  const before = usePrecepteurStore.getState();
  const number = result.step.stepNumber;
  const mission = before.ferryHoldMissions.find(m => m.missionId === id);
  const index = mission?.steps.findIndex(s => s.stepNumber === number) ?? -1;
  if (!mission || index < 0 || before.completedStepsMap[id]?.[number] !== previousLine ||
      (before.answerReviews[id]?.[number] && !before.answerReviews[id][number].deferred)) return false;
  if (previousLine !== undefined) {
    if (!editableAnswer(mission, mission.steps[index]) || !previousLine || !result.line.trim()) return false;
    usePrecepteurStore.setState({
      completedStepsMap: { ...before.completedStepsMap, [id]: { ...before.completedStepsMap[id], [number]: result.line } },
      ferryHoldMissions: before.ferryHoldMissions.map(m => m !== mission ? m : {
        ...m, steps: m.steps.map(s => s.stepNumber === number ? { ...s, completedLineForNotebook: result.line } : s),
      }),
    });
  } else {
    if (before.activeMissionId !== id || before.flashValidationPassedMap[id]) return false;
    if (before.activeStepIndex !== index) before.goToMonoconsigneStep(index);
    usePrecepteurStore.getState().completeCurrentMonoconsigneStep(result.line, result.draft,
      result.paperResult?.status === 'incertain' ? 'paper' : result.parentCorrection === 'adult-review');
  }
  if (activeChildStorageKey(CHILD_STORAGE_KEYS.progression) !== key) return false;
  if (unwrittenValue(key) !== null) {
    // Ne jamais laisser une avancée refusée dans la file de réécriture du profil.
    usePrecepteurStore.setState(before, true);
    return false;
  }
  if (usePrecepteurStore.getState().completedStepsMap[id]?.[number] !== result.line) return false;
  if (previousLine !== result.line && !result.parentCorrection && isFreeAnswer(mission,result.step) && !isPaperLine(number,result.line)) {
    const {childName,parentNickname}=useProfileStore.getState();
    const profile=selectActiveProfile(useFamilyStore.getState());
    const row=practiceRow(mission,result.step,result.line,[childName,parentNickname].flatMap(name=>name.split(/[\s-]/u)));
    if (row.local.source==='guide' || row.local.status==='incertain') {
      const local=!row.eligible || !profile?.syncChildKey || profile.demo;
      beginAttempt(mission,number,result.line,true,local);
    } else if (before.answerReviews[id]?.[number]?.deferred) {
      const next={...before.answerReviews[id]};
      delete next[number];
      usePrecepteurStore.setState({answerReviews:{...before.answerReviews,[id]:next}});
    }
  }
  return true;
}
