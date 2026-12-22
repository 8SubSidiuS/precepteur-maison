import { z } from 'zod';
import { validateProgram, type Program } from '@/engines/programming';
import { parseProgramProposal } from '@/engines/delegation';
import type { AcceptedDelegationInput, ProgramProposal } from '@/engines/delegation/types';

/** Métadonnées d'une décision locale, jamais une attestation de fournisseur ni de compétence. */
export const DELEGATION_HISTORY_LIMIT = 20;
export const DELEGATION_PROGRAM_LIMITS = { maxBlocks: 40, maxDepth: 4, maxSteps: 1000 } as const;
const id = z.string().trim().min(1).max(160);
const text = z.string().trim().min(1).max(4000);
const proposal = z.custom<ProgramProposal>((value) => {
  try { parseProgramProposal(value); return true; } catch { return false; }
}, 'Proposition de programme invalide.');
const program = z.custom<Program>((value) => validateProgram(value, DELEGATION_PROGRAM_LIMITS).valid, 'Programme appliqué invalide ou trop grand.');
const binding = {
  requestId: id, sourceVersionId: id, sourceRevision: z.number().int().min(0), proposal,
  reason: text, provider: z.enum(['fixture', 'manual-claude']),
};
export const acceptedDelegationSchema: z.ZodType<AcceptedDelegationInput> = z.object({
  ...binding, decision: z.enum(['accepted', 'adapted']), appliedProgram: program, prediction: text,
}).strict();
export const rejectedDelegationSchema = z.object(binding).strict();
export type RejectedDelegationInput = z.infer<typeof rejectedDelegationSchema>;

const trace = {
  ...binding, id, createdAt: z.string().datetime({ offset: true }), provenance: z.enum(['local', 'external-history']),
  providerEvidence: z.literal('declared'), versionId: id,
};
export const delegationDecisionSchema = z.discriminatedUnion('decision', [
  z.object({ ...trace, decision: z.literal('accepted'), beforeVersionId: id, trialId: id, contributionId: id }).strict(),
  z.object({ ...trace, decision: z.literal('adapted'), beforeVersionId: id, trialId: id, contributionId: id }).strict(),
  z.object({ ...trace, decision: z.literal('rejected') }).strict(),
]);
export type ProjectDelegationDecision = z.infer<typeof delegationDecisionSchema>;

export function sameProgramExactly(left: Program, right: Program): boolean {
  const a = validateProgram(left, DELEGATION_PROGRAM_LIMITS), b = validateProgram(right, DELEGATION_PROGRAM_LIMITS);
  return a.valid && b.valid && JSON.stringify(a.value) === JSON.stringify(b.value);
}

/** Renommer un bloc ne suffit pas à prétendre avoir adapté une proposition. */
export function sameProgramMeaning(left: Program, right: Program): boolean {
  const a = validateProgram(left, DELEGATION_PROGRAM_LIMITS), b = validateProgram(right, DELEGATION_PROGRAM_LIMITS);
  if (!a.valid || !b.valid) return false;
  const withoutIds = (value: unknown): unknown => Array.isArray(value) ? value.map(withoutIds) : value && typeof value === 'object'
    ? Object.fromEntries(Object.entries(value).filter(([key]) => key !== 'id').map(([key, item]) => [key, withoutIds(item)])) : value;
  return JSON.stringify(withoutIds(a.value)) === JSON.stringify(withoutIds(b.value));
}
