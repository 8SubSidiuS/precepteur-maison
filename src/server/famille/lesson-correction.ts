import { getLesson } from '@/ui/lecons/data';
import { lessonRevisionQuestions } from '@/engines/daily-life/lessonQuestions';
import { dependentPrompt, needsDocument, standaloneRecall, standaloneClaim } from '@/shared/practice-context';
import { findStudySupport } from '@/shared/agent/study-support';
import { builtInLesson } from '@/ui/memory/presets';
import { fogQuestion } from '@/ui/lecons/text';
import { CHILD_CLEAR_ROLE_CHALLENGES } from '@/shared/catalogueRoles';
import type { ImportedLesson } from '@/shared/agent/schema';
import type { LessonReviewTarget } from '@/shared/correction';

// Sert à la photo d'une feuille : les données doivent alors être visibles sur l'image.
export function missingLessonContext(target: LessonReviewTarget, instruction:string, lesson?: ImportedLesson) {
  if (needsDocument(instruction)) return true;
  const question = target.question;
  if (!lesson || typeof question !== 'object') return false;
  const stop = 'recall' in question ? lesson.stopovers[question.recall] :
    lesson.stopovers.find(s=>s.stopoverNumber===question.oral);
  return !!stop && ((!!stop.support && !standaloneRecall(instruction)) ||
    dependentPrompt(stop.visibleSummary, instruction, lesson.subjectBridgeColor==='ROUGE_MATHS'));
}

/** Reconstruire la tâche à partir de la version autorisée. Le document et
 * l'idée attendue l'accompagnent à part, voir review-context. */
export function lessonInstruction(target: LessonReviewTarget, lesson?: ImportedLesson) {
  const { question, lessonId, revision } = target;
  if (lesson && lesson.lessonId !== lessonId) return;
  if ((lesson?.contentRevision ?? 0) !== revision) return;
  if (typeof question === 'object' && 'oral' in question) {
    // Ne jamais prendre la question de mémoire à la place de celle réellement dictée.
    const source = lesson ?? getLesson(lessonId);
    if (!source) return;
    const stop = source.stopovers.find(s=>s.stopoverNumber===question.oral);
    if (!stop) return;
    return lessonRevisionQuestions(source).find(q=>q.stopoverNumber===question.oral)?.question;
  }
  if (typeof question === 'object') {
    // Même ordre source que lessonItems, avant le tri des notions à revoir.
    // Les rappels sont des questions ouvertes, distinctes des choix du défi.
    const index = question.recall;
    if (!lesson) return builtInLesson(lessonId, index + 1)?.question;
    const stop = lesson.stopovers[index];
    if (stop) return stop.memoryAid?.question ?? fogQuestion(stop.fogQuestionPrompt);
    const challenges = [...lesson.trueOrTrapStatements, lesson.roleReversalChallenge];
    return challenges[index - lesson.stopovers.length]?.memoryAid?.question;
  }
  if (question === 'role') {
    const role = lesson?.roleReversalChallenge ??
      (Object.hasOwn(CHILD_CLEAR_ROLE_CHALLENGES, lessonId) ? CHILD_CLEAR_ROLE_CHALLENGES[lessonId] : undefined);
    if (!role) return;
    const ref = lesson?.roleReversalChallenge.supportRef;
    const prompt = ref && !(lesson && findStudySupport(lesson.stopovers, ref) && standaloneClaim(role.precepteurHesitantClaim))
      ? 'Avec le document, corrige cette phrase et explique pourquoi.'
      : 'Corrige cette affirmation et explique pourquoi.';
    return prompt + ' « ' + role.precepteurHesitantClaim + ' »';
  }
  const visual = lesson?.stopovers.find(stop => stop.stopoverNumber === question)?.visual;
  if (visual?.kind !== 'learning_activity') return;
  const task = visual.response;
  if (task?.type !== 'short_text' && task?.type !== 'number') return;
  const prompt = task.prompt.trim();
  const instruction = visual.instruction.trim();
  return instruction === prompt ? prompt : instruction + '\n' + prompt;
}
