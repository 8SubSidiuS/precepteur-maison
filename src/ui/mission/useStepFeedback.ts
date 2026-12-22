import type { SlicedHomeworkMission } from '@/ai/schemas/monoconsigne.schema';
import { isPaperLine } from '@/shared/paper';
import { isFreeAnswer } from '@/shared/homeworkAnswer';
import { isSyncChildKey } from '@/stores/syncRecipients';
import { selectActiveProfile, useFamilyStore } from '@/stores/useFamilyStore';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { useProfileStore } from '@/stores/useProfileStore';
import type { Suggestion } from '@/shared/correction';
import { privateText } from '@/shared/privateText';
import { practiceRow } from './practice';
import type { ValidatedStep } from './types';
import { usePracticeFeedback } from './usePracticeFeedback';

export function useStepFeedback(mission: SlicedHomeworkMission, done: ValidatedStep | null) {
  const profile = useFamilyStore(selectActiveProfile);
  const child = profile && !profile.demo && isSyncChildKey(profile.syncChildKey) ? profile.syncChildKey : null;
  const learner = useProfileStore(s => s.childName);
  const adult = useProfileStore(s => s.parentNickname);
  const id = mission.missionId;
  const n = done?.step.stepNumber;
  const stored = usePrecepteurStore(s => n && s.completedStepsMap[id]?.[n]);
  const review = usePrecepteurStore(s => n ? s.answerReviews[id]?.[n] : undefined);
  const names = [learner, adult].flatMap(name => name.split(/[\s-]/u));
  const row = done?.noted && !done.parentCorrection && (!review || review.deferred) && stored === done.line &&
    !isPaperLine(done.step.stepNumber, done.line) && isFreeAnswer(mission, done.step)
    ? practiceRow(mission, done.step, done.line, names) : undefined;
  const ai = usePracticeFeedback(child, mission, row?.eligible ? [{ step: row.n, answer: row.answer,
    ...(done?.previousAnswer && !privateText(done.previousAnswer, names) && { previous: done.previousAnswer.slice(0, 1800) }) }] : []);
  if (!row) return { results: ai.results };

  const result = row.eligible && child ? ai.results[row.n] : undefined;
  const current = result?.answer === row.answer ? result : undefined;
  const pending = !!child && row.eligible && !current;
  const feedback = current?.suggestion ? { ...current.suggestion, source: 'Codex' as const } : row.local;
  const notice = pending || feedback.source === 'Codex' || (feedback.source !== 'guide' && !row.eligible) ? undefined :
    row.personal ? 'Cette réponse contient peut-être des informations personnelles, comme un nom. Elle n’est pas envoyée à Codex.' :
    row.answer.length > 1800 ? 'Ta réponse est trop longue pour Codex. Essaie une version plus courte.' :
    !child ? 'Codex ne peut pas relire cette réponse ici. Demande à un adulte de regarder l’Espace Parents.' :
    current?.issue === 'busy' ? 'Codex est occupé. Tu peux réessayer dans un instant.' :
    current?.issue === 'interrupted' ? 'La correction a été interrompue. Ta réponse est gardée.' :
    current?.issue === 'stopped' ? 'Tu as arrêté la relecture.' :
    current?.issue === 'error' || current?.issue === 'partial' ? 'Codex n’a pas pu vérifier cette réponse.' :
    'La correction avec Codex n’est pas disponible pour cet exercice. Demande à un adulte de regarder l’Espace Parents.';
  return { results: ai.results, review: { pending, feedback, notice,
    dialogue: child && current?.suggestion ? { target: { missionId: id, step: row.n }, answer: row.answer, suggestion: current.suggestion,
      revise: (next: Suggestion) => ai.revise(row.n, row.answer, next) } : undefined,
    interrupted: current?.issue === 'interrupted', stop: ai.stop,
    retry: current?.issue && current.issue !== 'local' ? ai.retry : undefined } };
}
export type StepReview = NonNullable<ReturnType<typeof useStepFeedback>['review']>;
