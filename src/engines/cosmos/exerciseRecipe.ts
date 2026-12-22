import { z } from 'zod';

// A recipe is also the portable contract sent to the child's device.
export const observatoryRecipeSchema = z.discriminatedUnion('scene', [
  z.object({
    version: z.literal(1), scene: z.literal('ballon'), world: z.enum(['earth', 'moon']),
    height_cm: z.union([z.literal(50), z.literal(100), z.literal(150), z.literal(200)]),
  }).strict(),
  z.object({
    version: z.literal(1), scene: z.literal('andromede'), trial: z.union([z.literal(1), z.literal(2)]),
    billions_of_years: z.union([z.literal(5), z.literal(8), z.literal(10)]),
  }).strict(),
]);

export type ObservatoryRecipe = z.infer<typeof observatoryRecipeSchema>;

/** Compare a reading in the unit requested by the exercise while keeping the child's original words in the notebook. */
export function normalizeObservatoryReading(scene: ObservatoryRecipe['scene'], answer: string): string {
  const text = answer.trim().replace(/\s+/gu, ' ').replace(/[.!]$/u, '').trimEnd();
  if (scene === 'andromede') {
    if (/^(?:1|un)(?: centre(?: commun)?)?$/iu.test(text)) return '1';
    if (/^(?:2|deux)(?: centres(?: distincts)?)?$/iu.test(text)) return '2';
  } else {
    // s is the SI symbol for seconds. Other units or an extra quantity require another answer.
    const match = /^(\d+)(?:[.,](\d+))?\s*(s|[sS]econdes?)?$/u.exec(text);
    if (match) {
      const whole = match[1].replace(/^0+(?=\d)/u, '');
      const decimal = match[2]?.replace(/0+$/u, '');
      return (decimal ? whole + ',' + decimal : whole) + ' s';
    }
  }
  return answer;
}
