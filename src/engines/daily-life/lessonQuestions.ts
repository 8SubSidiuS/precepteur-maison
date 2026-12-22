// Sélection pure utilisée par la leçon et par la simulation avant publication.
import { fogIssue, challengeIssue } from '@/shared/agent/question-integrity';
import { autonomousSeries } from '@/shared/agent/subject-practice';
import { recallAvailability } from '@/shared/agent/recall';
import { fogChoices, fogFeedback, type PlayableLesson } from '@/ui/lecons/data';
import { plainFogQuestion } from '@/ui/mission-end/text';
import type { Echo20sFlashChallenge } from './echo-scheduler';
import { recallCard } from './recall-series';

/** Au plus ce nombre de questions par leçon terminée. */
export const MAX_ECHOES_PER_LESSON = 2;
/** Réponses proposées : la bonne et deux fausses (trois choix au plus, pour un enfant qui s'éparpille). */
const ANSWERS_SHOWN = 3;

export interface LessonEchoQuestion {
  stopoverNumber: number;
  question: string;
  /** La bonne réponse et les fausses, dans l'ordre où la leçon les montre. */
  answers: Array<{ label: string; isCorrect: boolean; feedback?: string }>;
  guidedOnly?: boolean;
  lessonReview?: Echo20sFlashChallenge['lessonReview'];
}

/** Les questions de la leçon qu'on peut reposer telles quelles, dans l'ordre des escales. */
export function lessonEchoQuestions(lesson: PlayableLesson) {
  return lessonRevisionQuestions(lesson).filter(q => !q.guidedOnly);
}

export function lessonRevisionQuestions(lesson: PlayableLesson): LessonEchoQuestion[] {
  const usable: LessonEchoQuestion[] = [];
  const imported = lesson.lessonId.startsWith('lecon-agent-');
  for (const stop of lesson.stopovers) {
    if (fogIssue(lesson,stop)) continue;
    const question = imported ? stop.fogQuestionPrompt : plainFogQuestion(stop.fogQuestionPrompt);
    const answers = stop.expectedFogAnswers ?? [stop.expectedFogAnswer];
    const choices = fogChoices(lesson, stop, ANSWERS_SHOWN);
    const wrong = choices.filter(choice => !answers.includes(choice));
    const availability = recallAvailability(question, answers, wrong, imported && !!stop.support, imported && !!stop.visual);
    if (!availability.exam || !answers.every(answer=>choices.includes(answer))) continue;
    usable.push({
      ...(!availability.flash && {guidedOnly:true}),
      stopoverNumber: stop.stopoverNumber,
      question,
      answers: choices.map((label) => {
        const feedback = fogFeedback(lesson, stop, label);
        return { label, isCorrect: answers.includes(label), ...(feedback && { feedback }) };
      }),
      ...(imported && { lessonReview: { summary: stop.visibleSummary, ...(stop.memoryAid && { memoryAid: stop.memoryAid }), ...(stop.support && { support: stop.support }) } }),
    });
  }
  return usable;
}

export function cardsFor(lesson: PlayableLesson, stop: PlayableLesson['stopovers'][number]) {
  if (fogIssue(lesson,stop) || stop.revisits?.some(q=>challengeIssue(q) || (q.retry && challengeIssue(q.retry)))) return;
  return stop.revisits ?? (lesson.lessonId.startsWith('lecon-agent-') ? autonomousSeries(stop.fogQuestionPrompt) : undefined);
}

export function scheduledQuestions(lesson: PlayableLesson) {
  // Un support, plusieurs réponses ou une manipulation ne rendent pas les
  // trois rappels autonomes impossibles. Le contrôle guidé conserve son support.
  const legacy = lessonEchoQuestions(lesson);
  return lesson.stopovers.flatMap((s): LessonEchoQuestion[] => {
    const cards = cardsFor(lesson, s);
    return cards ? [{ stopoverNumber: s.stopoverNumber, ...recallCard(cards, 'J_PLUS_3') }]
      : legacy.filter(q => q.stopoverNumber === s.stopoverNumber);
  });
}


type Review = readonly { stop: number; reason: string; trapMisses?: number }[];

export function selectedQuestions(lesson: PlayableLesson, review?: Review) {
  const usable = scheduledQuestions(lesson);
  const priority = (n: number) => review?.find(r => r.stop === n);
  const weight = (q: LessonEchoQuestion) => {
    const { reason, trapMisses } = priority(q.stopoverNumber) ?? {};
    // Une série préparée départage deux besoins équivalents, sans évincer une difficulté.
    const series = lesson.stopovers.find(s=>s.stopoverNumber===q.stopoverNumber)?.revisits;
    const need = trapMisses ? 4 + trapMisses : reason === 'shown' ? 4 : reason === 'retry' ? 3 :
      reason && reason !== 'independent' ? 2 : 0;
    if (need || series) return need * 4 + (series ? 2 : 0);
    return q === usable[0] || q === usable.at(-1) ? 1 : 0;
  };
  return [...usable].sort((a, b) => weight(b) - weight(a)).slice(0, MAX_ECHOES_PER_LESSON);
}

// Seules des hypothèses déterministes alimentent la prévisualisation.
// Aucun accès aux notes, aux réponses ni aux journaux du profil.
export function simulateLesson(lesson: PlayableLesson) {
  const ordinary = selectedQuestions(lesson).map(q => q.stopoverNumber);
  const guided = lessonRevisionQuestions(lesson).filter(q => q.guidedOnly).map(q => q.stopoverNumber);
  const possible = scheduledQuestions(lesson).map(q => q.stopoverNumber);
  const series = lesson.stopovers.filter(s => cardsFor(lesson,s)).map(s => s.stopoverNumber);
  const after_reveal = lesson.stopovers.map(({stopoverNumber:stop}) => ({
    stop, selected: selectedQuestions(lesson,[{stop, reason:'shown'}]).map(q => q.stopoverNumber),
  }));
  const after_help = lesson.stopovers.map(({stopoverNumber:stop})=>({
    stop, selected:selectedQuestions(lesson,[{stop,reason:'hint'}]).map(q=>q.stopoverNumber),
  }));
  const without_follow_up = after_reveal.filter(r=>!r.selected.includes(r.stop) && !guided.includes(r.stop)).map(r=>r.stop);
  const conditional = series.filter(n => !ordinary.includes(n) && after_reveal.some(s => s.selected.includes(n)));
  return { unassisted: ordinary, after_reveal, after_help, without_follow_up, autonomous: possible, guided_only: guided,
    default_series: series.filter(n => ordinary.includes(n)), conditional_series: conditional,
    unselected_series: series.filter(n => !ordinary.includes(n) && !conditional.includes(n)) };
}
