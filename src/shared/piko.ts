import { z } from 'zod';

export const PIKO_MODEL = 'gpt-6.3-astra';
export const triggers = ['calin', 'gouter', 'sieste', 'memoire', 'revision'] as const;
export const moves = ['saute', 'danse', 'tourne', 'flotte'] as const;
export const effects = ['etoiles', 'coeurs', 'bulles', 'fleurs'] as const;
export const hues = ['soleil', 'corail', 'lagon', 'lilas'] as const;
export const rhythms = ['doux', 'vif', 'double'] as const;
export const ideaSchema = z.object({
  trigger: z.enum(triggers), move: z.enum(moves), effect: z.enum(effects),
}).strict();
export const ruleSchema = ideaSchema.extend({
  hue: z.enum(hues), rhythm: z.enum(rhythms), encore: z.enum(moves),
}).strict();
export const proposalSchema = z.object({ model: z.literal(PIKO_MODEL), rule: ruleSchema }).strict();
export type Idea = z.infer<typeof ideaSchema>;
export type Rule = z.infer<typeof ruleSchema>;
export type Trigger = Rule['trigger'];
export const matches = (rule: Rule, idea: Idea) =>
  rule.trigger === idea.trigger && rule.effect === idea.effect && rule.move === idea.move;
