/** Historical receipts are NEVER capabilities. No server runtime imports here. */
import { z } from 'zod';
import { validateProgram, type Program } from '@/engines/programming';
import { parseProgramProposal } from '@/engines/delegation/tools';
import { captureAuthorizedJson, type AuthorizedPreparation } from '@/engines/delegation/authorized-preparation';
import type { ProgramProposal } from '@/engines/delegation/types';
import type { LocalSourceSnapshot } from '@/engines/delegation/local-context';
import type { ApplicationPermitExpectations } from '@/engines/delegation/application-permit';
import type { ChildApplicationPermit, ChildClaimTrust } from '@/server/delegation/child-authorization';

const id = z.string().min(1).max(160), opaque = z.string().regex(/^[a-zA-Z0-9_-]{1,120}$/);
const digest = z.string().regex(/^[a-f0-9]{64}$/), time = z.number().int().safe().nonnegative();
const text = z.string().trim().min(1).max(4000);
const proposal = z.custom<ProgramProposal>(raw => { try { parseProgramProposal(raw); return true; } catch { return false; } });
const program = z.custom<Program>(raw => validateProgram(raw, { maxBlocks: 40, maxDepth: 4, maxSteps: 1000 }).valid);
/** Fixed original server payload; import remaps local artifact links, never these fields. */
export const authorizedClaimPayloadSchema = z.object({
  version: z.literal(1), claimId: opaque, runId: opaque, installationId: opaque,
  familyEpoch: digest, bootId: digest, deviceId: z.string().regex(/^app-[a-f0-9]{10}$/),
  childKey: z.string().regex(/^[a-z0-9-]{1,40}$/), parentAuthorityId: digest, activityId: opaque,
  projectionSha256: digest, bindingSha256: digest, manifestSha256: digest, proposalSha256: digest,
  issuedAtMs: time, expiresAtMs: time, keyId: digest,
}).strict().refine(p => p.expiresAtMs > p.issuedAtMs && p.expiresAtMs - p.issuedAtMs <= 10_000);
export const authorizedDecisionSchema = z.object({
  format: z.literal('precepteur-p4-authorized-decision'), version: z.literal(1), id,
  requestId: id, sourceVersionId: id, sourceRevision: z.number().int().safe().nonnegative(),
  proposal, appliedProgram: program, decision: z.enum(['accepted', 'adapted']), reason: text, prediction: text,
  beforeVersionId: id, versionId: id, trialId: id, contributionId: id,
  createdAt: z.string().datetime({ offset: true }), provenance: z.enum(['local', 'external-history']),
  receipt: z.object({ format: z.literal('precepteur-p4-application-receipt'), version: z.literal(1),
    stage: z.literal('closed-local-application'), verification: z.enum(['checked-locally', 'historical-unverified']),
    providerEvidence: z.literal('not-attested'), payload: authorizedClaimPayloadSchema,
  }).strict(),
}).strict().refine(d => (d.provenance === 'local') === (d.receipt.verification === 'checked-locally'));
export type AuthorizedDelegationDecision = z.infer<typeof authorizedDecisionSchema>;
export interface AuthorizedDelegationInput {
  readonly prepared: AuthorizedPreparation;
  readonly permit: ChildApplicationPermit;
  readonly proposal: ProgramProposal;
  readonly appliedProgram: Program;
  readonly decision: 'accepted' | 'adapted'; readonly reason: string; readonly prediction: string;
}
/**
 * Explicit TRUSTED integration port, not HTTP JSON/import/claim data. The future
 * application must independently fetch authenticated fresh server trust and own
 * run expectations. This module cannot attest that network origin/freshness.
 * assertCurrent MUST be pure (no IO/crypto) and synchronously recheck live profile/controller/latest draft,
 * task selection and context at the final mutation point; throwing refuses all.
 */
export interface AuthorizedApplicationIntegration {
  readonly trust: ChildClaimTrust;
  readonly expected: ApplicationPermitExpectations;
  readonly assertCurrent: (source: LocalSourceSnapshot) => void;
}
const trustSchema = z.object({ installationId: opaque, familyEpoch: digest, bootId: digest, keyId: digest,
  publicKeySpki: z.string().regex(/^[A-Za-z0-9_-]{1,160}$/) }).strict();
const expectedSchema = z.object({ runId: opaque, deviceId: z.string().regex(/^app-[a-f0-9]{10}$/),
  childKey: z.string().regex(/^[a-z0-9-]{1,40}$/), parentAuthorityId: digest,
  activityId: opaque, projectionSha256: digest, bindingSha256: digest, manifestSha256: digest, proposalSha256: digest }).strict();
export function captureAuthorizedIntegration(raw: AuthorizedApplicationIntegration): AuthorizedApplicationIntegration {
  if (!raw || Object.getOwnPropertySymbols(raw).length || ![Object.prototype, null].includes(Object.getPrototypeOf(raw))) throw new Error('Intégration de confiance attendue.');
  const fields = Object.getOwnPropertyDescriptors(raw);
  if (Object.keys(fields).sort().join(',') !== 'assertCurrent,expected,trust'
    || Object.values(fields).some(f => !f.enumerable || !('value' in f))
    || typeof fields.assertCurrent.value !== 'function') throw new Error('Garde synchrone obligatoire.');
  return Object.freeze({ trust: Object.freeze(trustSchema.parse(captureAuthorizedJson(fields.trust.value))),
    expected: Object.freeze(expectedSchema.parse(captureAuthorizedJson(fields.expected.value))), assertCurrent: fields.assertCurrent.value });
}
export function captureAuthorizedInput(raw: AuthorizedDelegationInput): AuthorizedDelegationInput {
  const copy = captureAuthorizedJson(raw);
  const parsed = z.object({ prepared: z.unknown(), permit: z.object({ payload: authorizedClaimPayloadSchema,
    signature: z.string().regex(/^[A-Za-z0-9_-]{86}$/) }).strict(), proposal,
    appliedProgram: program, decision: z.enum(['accepted', 'adapted']), reason: text, prediction: text }).strict().parse(copy);
  return captureAuthorizedJson({ ...parsed, prepared: copy.prepared });
}
