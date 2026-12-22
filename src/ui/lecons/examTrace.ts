import { z } from 'zod';
import { contentFingerprint } from '@/shared/contentFingerprint';
import { useToolDraft } from '@/ui/outils/useToolDraft';

// Une trace par contrôle, dans les brouillons bornés de cet enfant. Jamais la dictée.
export function examTraceKey(...identity: unknown[]) {
  return 'revision/' + contentFingerprint([JSON.stringify(['controle',...identity])]);
}
const trace = z.object({
  stop:z.number().int().positive().optional(),
  picks:z.array(z.boolean()).max(12),
  index:z.number().int().min(0).max(11),
  masked:z.boolean().optional(),
  opened:z.boolean().optional(),
  idea:z.enum(['right','different','unknown']).optional(),
  outcome:z.enum(['retry','found','recognized']).optional(),
}).strict();
export type ExamTrace = z.infer<typeof trace>;
const valid = (value:unknown):value is ExamTrace => trace.safeParse(value).success;
export function useExamTrace(key:string) {
  return useToolDraft<ExamTrace|undefined>(key,undefined,valid);
}
