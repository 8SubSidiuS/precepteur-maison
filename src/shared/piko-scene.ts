import { z } from 'zod';
import { hues, PIKO_MODEL, triggers, type Trigger } from './piko';

// The same closed lists live in docker/piko/scene.mjs. A test compares them.
export const gestures = ['saute', 'danse', 'tourne', 'flotte', 'etire', 'cache', 'rougit', 'rit', 'grandit', 'salue', 'chante'] as const;
export const trails = ['etoiles', 'coeurs', 'bulles', 'fleurs', 'notes', 'neige'] as const;
export const extras = ['arcenciel', 'artifice', 'crabe', 'poisson', 'chapeau', 'lunettes'] as const;
export const acts = [...gestures, ...trails, ...extras] as const;
export const paces = ['lent', 'normal', 'vite'] as const;
export const tints = [...hues, 'aucune'] as const;
export const PROMPT_LENGTH = 240;
export type Act = typeof acts[number];

export const stepSchema = z.object({
  act: z.enum(acts), pace: z.enum(paces), hue: z.enum(tints), together: z.boolean(),
}).strict();
export type Step = z.infer<typeof stepSchema>;
export const sceneSchema = z.object({ trigger: z.enum(triggers), steps: z.array(stepSchema).min(1).max(6) }).strict();
export type Scene = z.infer<typeof sceneSchema>;

export const sceneRequest = z.object({
  prompt: z.string().trim().min(1).max(PROMPT_LENGTH), before: sceneSchema.nullable(),
}).strict();
export type SceneRequest = z.infer<typeof sceneRequest>;

const words = z.string().max(PROMPT_LENGTH);
const workerReply = z.object({
  model: z.literal(PIKO_MODEL), worry: z.boolean(), trigger: z.enum([...triggers, 'aucun']),
  steps: z.array(stepSchema.extend({ words })).min(1).max(6),
  missing: z.array(z.object({ words, near: z.enum([...acts, 'aucune']) }).strict()).max(4),
}).strict();

export const sceneReply = z.object({
  model: z.literal(PIKO_MODEL), trigger: z.enum(triggers).nullable(),
  steps: z.array(stepSchema.extend({ from: z.enum(['dit', 'garde', 'codex']), words })).min(1).max(6),
  missing: z.array(z.object({ words: words.min(1), near: z.enum(acts).nullable() }).strict()).max(4),
}).strict();
export type SceneReply = z.infer<typeof sceneReply>;

const fold = (text: string) => text.normalize('NFD').toLowerCase().replace(/\p{M}/gu, '').replace(/œ/g, 'oe')
  .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** Codex must quote the child. A quote that is not in the sentence is never shown as the child's wish. */
export function readScene(value: unknown, { prompt, before }: SceneRequest): SceneReply | 'worry' {
  const reply = workerReply.parse(value);
  if (reply.worry) return 'worry';
  const sentence = ' ' + fold(prompt) + ' ';
  const quoted = (text: string) => !!fold(text) && sentence.includes(' ' + fold(text) + ' ');
  return {
    model: reply.model,
    trigger: reply.trigger === 'aucun' ? before?.trigger ?? null : reply.trigger as Trigger,
    steps: reply.steps.map(({ words, ...step }, index) => {
      const said = quoted(words);
      return { ...step, together: index > 0 && step.together, words: said ? words.trim() : '',
        from: said ? 'dit' : before?.steps.some(old => old.act === step.act) ? 'garde' : 'codex' };
    }),
    missing: reply.missing.filter(item => quoted(item.words))
      .map(({ words, near }) => ({ words: words.trim(), near: near === 'aucune' ? null : near })),
  };
}

export const sceneOf = (trigger: Trigger, steps: Step[]): Scene =>
  ({ trigger, steps: steps.map(({ act, pace, hue, together }) => ({ act, pace, hue, together })) });
