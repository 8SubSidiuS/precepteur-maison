import type { PlayableLesson } from './data';
import type { FogStats } from './FogLoop';

const catalogue: Record<string, number> = {
  'trap-ath-1':3, 'trap-ath-2':3, 'trap-ath-3':2, 'trap-ath-4':1, 'trap-ath-5':1,
  'trap-svt-1':3, 'trap-svt-2':2, 'trap-svt-3':2, 'trap-svt-4':1, 'trap-svt-5':3,
  'trap-en-1':1, 'trap-en-2':1, 'trap-en-3':1, 'trap-en-4':2, 'trap-en-5':1,
};

const words = (s: string): string[] => s.normalize('NFC').toLowerCase().match(/\p{L}+/gu) ?? [];

/** Anciennes fiches sans lien explicite : un seul terme distinctif, dans
 * l'explication relue. L'affirmation peut justement contenir un leurre. */
export function trapStop(lesson: PlayableLesson, item: PlayableLesson['trueOrTrapStatements'][number]) {
  if (item.stopoverNumber) return lesson.stopovers.find(s => s.stopoverNumber === item.stopoverNumber)?.stopoverNumber;
  if (!lesson.lessonId.startsWith('lecon-agent-')) return catalogue[item.id];
  const explanation = words(item.explanation);
  const matches = lesson.stopovers.filter(s => {
    const answer = words(s.expectedFogAnswer);
    return !s.expectedFogAnswers && answer.length === 1 && answer[0].length >= 5 &&
      answer[0] === s.expectedFogAnswer.toLowerCase() && explanation.includes(answer[0]);
  });
  return matches.length === 1 ? matches[0].stopoverNumber : undefined;
}

export function afterTraps(fog: FogStats, missed?: number[]): FogStats {
  if (!missed?.length || !fog.review) return fog;
  return { ...fog, review: fog.review.map(item => {
    const trapMisses = missed.filter(stop => stop === item.stop).length;
    return trapMisses ? { ...item, trapMisses } : item;
  }) };
}
