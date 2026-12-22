/** Private reviewed-v3 owner factory; not mounted and never an HTTP-selected format. */
import { createReviewedChildRunInstallation } from './child-run-store';
import type { ChildExecutionPermit, ConsumedSharedChallenge } from './child-run-store';
import type { ChildAuthority, ParentAuthority, ChildRunActors, ChildClaimTrust, ChildRunBinding, ChildApplicationPermit } from './child-authorization';
import type { ParentApprovalContextEvidence } from '../agent/auth-safety';
import type { ParentReviewContextEvidence, ParentReviewScope, SeparateReviewChallenge } from '../agent/parent-review-passkey';
import type { ChildRunParentAuthority, FreshParentApproval, SharedApprovalChallenge } from './child-shared-authorization';
import type { ReviewedRunParentAuthority, FreshSeparateReviewApproval } from './child-reviewed-authorization';
import type { ReviewedSelection, ReviewedDelivery, ReviewedChildRunSnapshot, ConsumedSeparateReviewChallenge } from './child-reviewed-run-schema';

export type ReviewedRunActors = { readonly child: ChildAuthority; readonly parent: ChildRunParentAuthority | ReviewedRunParentAuthority };
export type ReviewedRunActor = ChildAuthority | ChildRunParentAuthority | ReviewedRunParentAuthority;
export interface UnbrandedReviewedChildRunStore {
  initialize(): Promise<ChildClaimTrust>; resume(): Promise<ChildClaimTrust>; context(): ChildClaimTrust;
  prepare(child: ChildAuthority, binding: ChildRunBinding, selection: ReviewedSelection): Promise<ReviewedChildRunSnapshot>;
  beginSharedApproval(child: ChildAuthority, context: ParentApprovalContextEvidence, runId: string,
    binding: ChildRunBinding, review: ReviewedDelivery, challengeTtlMs?: number): Promise<SharedApprovalChallenge>;
  consumeSharedApproval(child: ChildAuthority, context: ParentApprovalContextEvidence, runId: string, challengeId: string,
    binding: ChildRunBinding): Promise<{ challenge: SharedApprovalChallenge; consumed: ConsumedSharedChallenge }>;
  approveShared(child: ChildAuthority, receipt: ConsumedSharedChallenge, fresh: FreshParentApproval, binding: ChildRunBinding,
    absoluteGrantDeadlineMs: number, approvalTtlMs?: number): Promise<ReviewedChildRunSnapshot>;
  beginSeparateReview(actors: ChildRunActors, context: ParentReviewContextEvidence, runId: string, review: ParentReviewScope,
    ceremonyDeadlineMs: number, challengeTtlMs?: number): Promise<SeparateReviewChallenge>;
  consumeSeparateReview(actors: ChildRunActors, context: ParentReviewContextEvidence, runId: string, challengeId: string,
    review: ParentReviewScope): Promise<{ challenge: SeparateReviewChallenge; consumed: ConsumedSeparateReviewChallenge }>;
  approveSeparateReviewed(actors: ChildRunActors, receipt: ConsumedSeparateReviewChallenge, fresh: FreshSeparateReviewApproval,
    binding: ChildRunBinding, absoluteGrantDeadlineMs: number, approvalTtlMs?: number): Promise<ReviewedChildRunSnapshot>;
  start(actors: ReviewedRunActors, runId: string, binding: ChildRunBinding): Promise<ChildExecutionPermit>;
  proposed(execution: ChildExecutionPermit, actors: ReviewedRunActors, proposalSha256: string): Promise<ReviewedChildRunSnapshot>;
  claim(actors: ReviewedRunActors, runId: string, binding: ChildRunBinding, proposalSha256: string, ttlMs?: number): Promise<ChildApplicationPermit>;
  get(actor: ReviewedRunActor, runId: string): Promise<ReviewedChildRunSnapshot>;
  stop(actor: ReviewedRunActor, runId: string): Promise<ReviewedChildRunSnapshot>;
  revoke(actor: ParentAuthority | ChildRunParentAuthority | ReviewedRunParentAuthority, runId: string): Promise<ReviewedChildRunSnapshot>;
  expire(): Promise<number>; close(): Promise<void>;
}
const reviewedBrand: unique symbol = Symbol('private-reviewed-child-run-store');
export interface ReviewedChildRunStore extends UnbrandedReviewedChildRunStore { readonly [reviewedBrand]: true }
const instances = new WeakSet<object>();
export function assertReviewedChildRunStore(raw: unknown): asserts raw is ReviewedChildRunStore {
  if (!raw || typeof raw !== 'object' || !instances.has(raw)) throw new Error('Reviewed child run store required.');
}
/** One common IO owner. The actor facade physically omits approve/reset/maintenance/raw core. */
export function createOwnedReviewedChildRunStore(options: { directory: string; installationId: string; now?: () => number }) {
  const owned = createReviewedChildRunInstallation(options);
  const runs: ReviewedChildRunStore = Object.freeze({ ...owned.runs, [reviewedBrand]: true as const });
  instances.add(runs); return Object.freeze({ runs, maintenance: owned.maintenance });
}
