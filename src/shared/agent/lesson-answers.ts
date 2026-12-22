import { normalizeAgentLessonAnswer, usesStrictAgentNotation } from './notation';

export function lessonAnswerValues(answer: string | readonly string[]): readonly string[] {
  return typeof answer === 'string' ? [answer] : answer;
}

/** All selected values must be right; missing, extra and repeated selections fail. */
export function matchesLessonAnswerSet(selected: readonly string[], expected: readonly string[], scientific: boolean): boolean {
  const notation = expected.some(value => usesStrictAgentNotation(value, scientific));
  const normalize = (value: string) => normalizeAgentLessonAnswer(value, notation, scientific);
  const answers = new Set(expected.map(normalize)), choices = selected.map(normalize);
  return choices.length === answers.size && new Set(choices).size === choices.length && choices.every(value => answers.has(value));
}
