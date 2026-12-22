import { z } from 'zod';
import { PIKO_MODEL } from './piko';

export const goals = ['C2', 'D2', 'E2'] as const;
export const challenges = ['egalite', 'detour', 'libre'] as const;
export const briefSchema = z.object({
  goal: z.enum(goals), count: z.number().int().min(3).max(6), challenge: z.enum(challenges),
}).strict();
export type Brief = z.infer<typeof briefSchema>;

export const levelResponse = z.object({
  model: z.literal(PIKO_MODEL),
  rocks: z.array(z.string().regex(/^[A-E][1-4]$/)).min(3).max(6),
}).strict();
export type LevelResponse = z.infer<typeof levelResponse>;

// Reject malformed layouts. The child can still investigate a well-formed but unfair map.
export function validLayout(brief: Brief, { rocks }: LevelResponse) {
  return rocks.length === brief.count && new Set(rocks).size === rocks.length &&
    !rocks.some(cell => cell === 'A1' || cell === 'A3' || cell === brief.goal);
}
