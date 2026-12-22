import { z } from 'zod';
import type { PlayableLesson } from './data';

const count = z.number().int().nonnegative();
export const fogStats = z.object({
  found: count, shown: count, skipped: count.max(4).optional(),
  review: z.array(z.object({ stop: count.min(1).max(4), method:z.literal('choice').optional(), trapMisses: count.min(1).max(5).optional(), reason: z.enum(['retry', 'shown', 'hint', 'independent']) })).max(4).optional(),
});
const fogQuestion = z.object({
  hintUsed: z.boolean().optional(), selected: z.array(z.string()), picked: z.array(z.string()), failures: count,
  feedback: z.enum(['none', 'hint', 'retry', 'solved', 'revealed']),
});
const trapQuestion = z.object({
  missedStops: z.array(count.min(1).max(4)).max(5).optional(),
  index: count, firstTry: count, choice: z.enum(['VRAI', 'PIEGE']).nullable(),
});
const common = { revision: z.string(), standing: z.boolean(), fog: fogStats };

export const practiceBookmarkSchema = z.discriminatedUnion('step', [
  z.object({ ...common, step: z.literal('fog'), question: fogQuestion }),
  z.object({ ...common, step: z.literal('trap'), question: trapQuestion }),
]);
export type PracticeBookmark = z.infer<typeof practiceBookmarkSchema>;
export type FogPractice = Extract<PracticeBookmark, { step: 'fog' }>;
export type TrapPractice = Extract<PracticeBookmark, { step: 'trap' }>;

export const firstFogQuestion: FogPractice['question'] = { selected: [], picked: [], failures: 0, feedback: 'none' };
export const firstTrapQuestion: TrapPractice['question'] = { index: 0, firstTry: 0, choice: null };

export function currentPractice(lesson: PlayableLesson, revision: string | undefined, saved?: PracticeBookmark) {
  if (!saved || saved.revision !== revision) return;
  const completed = saved.fog.found + saved.fog.shown + (saved.fog.skipped ?? 0);
  if (saved.step === 'fog') return completed < lesson.stopovers.length ? saved : undefined;
  const { index, firstTry } = saved.question;
  if (completed === lesson.stopovers.length && index < lesson.trueOrTrapStatements.length && firstTry <= index) return saved;
}
