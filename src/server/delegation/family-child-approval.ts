/** Closed selected-byte family approval. No mounted route, model or spend permission. */
import { createAuthSafetyPasskeyService } from '@/server/agent/auth-safety-passkey';
import { createParentReviewPasskeyService } from '@/server/agent/parent-review-passkey';
import type { AuthSafetyStore } from '@/server/agent/auth-safety';
import { getFamilyRegistry } from '@/server/sync/family';
import { readSyncConfig } from '@/server/sync/config';
import { ChildAuthorizationError, childDigest, childMetadata, childOpaqueId, type ChildAuthority } from './child-authorization';
import { assertReviewedChildRunStore, type ReviewedChildRunStore } from './child-reviewed-run-store';
import { createFreshParentApproval, SHARED_APPROVAL_MAX_MS } from './child-shared-authorization';
import { createFreshSeparateReviewApproval } from './child-reviewed-authorization';
import { createFamilyChildAuthorityResolver, FamilyChildHandoffError } from './family-child-authority-resolver';
import { assertSelectedProjectionRegistry, captureSelectedPrepareRequest, SelectedProjectionError,
  type SelectedProjectionRegistry, type SelectedReservation, type SelectedDeliveryTicket, type SelectedReviewAttempt,
  type SelectedReviewEvidence, type SelectedContinuation } from './selected-projection-registry';

function invalid(): never { throw new ChildAuthorizationError('invalid-input'); }
function captureInput(raw: unknown, extra: readonly string[] = []): Record<string, unknown> & { childKey: string; runId: string } {
  const input = childMetadata(raw, ['childKey', 'runId', ...extra]);
  if (typeof input.childKey !== 'string' || !/^[a-z0-9-]{1,40}$/.test(input.childKey) || !childOpaqueId(input.runId)) invalid();
  return { ...input, childKey: input.childKey, runId: input.runId };
}
function delivery(input: Record<string, unknown>) {
  if (!childOpaqueId(input.deliveryId) || !childDigest(input.reviewSha256)) invalid();
  return { deliveryId: input.deliveryId, reviewSha256: input.reviewSha256 };
}
function live(request: Request) { if (request.signal.aborted) throw new ChildAuthorizationError('unauthorized'); }
/** Snapshot before any await; real verifier subsequently enforces its exact assertion schema. */
function captureResponse(raw: unknown): unknown {
  let count = 0, bytes = 0;
  function copy(value: unknown, depth: number): unknown {
    if (++count > 512 || depth > 8) invalid();
    if (typeof value === 'string') { bytes += Buffer.byteLength(value); if (bytes > 48 * 1024) invalid(); return value; }
    if (value === null || typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value))) return value;
    if (!value || typeof value !== 'object' || Object.getOwnPropertySymbols(value).length) invalid();
    const array = Array.isArray(value), prototype = Object.getPrototypeOf(value);
    if (prototype !== (array ? Array.prototype : Object.prototype) && !(prototype === null && !array)) invalid();
    const result: Record<string, unknown> | unknown[] = array ? [] : {};
    for (const [key, descriptor] of Object.entries(Object.getOwnPropertyDescriptors(value))) {
      if (array && key === 'length') continue;
      bytes += Buffer.byteLength(key); if (bytes > 48 * 1024) invalid();
      if (!descriptor.enumerable || !('value' in descriptor) || ['__proto__', 'constructor', 'prototype', 'toJSON'].includes(key)) invalid();
      Object.defineProperty(result, key, { value: copy(descriptor.value, depth + 1), enumerable: true });
    }
    return Object.freeze(result);
  }
  return copy(raw, 0);
}

/** Registry is mandatory and real; the old hashes-only frontdoor has no compatibility fallback. */
export function createFamilyChildApprovalCoordinator(options: {
  runs: ReviewedChildRunStore;
  resolver: ReturnType<typeof createFamilyChildAuthorityResolver>;
  authStore: AuthSafetyStore;
  parentReview: ReturnType<typeof createParentReviewPasskeyService>;
  registry: SelectedProjectionRegistry;
}) {
  const { runs, resolver, authStore, registry, parentReview } = options;
  assertReviewedChildRunStore(runs); assertSelectedProjectionRegistry(registry, runs);
  const readParentContext = parentReview.readParentReviewContext.bind(parentReview);
  const parentOptions = parentReview.createParentReviewOptions.bind(parentReview);
  const parentVerify = parentReview.verifyParentReviewAssertion.bind(parentReview);
  async function checked(request: Request, child: ChildAuthority, runId: string) {
    live(request); const run = await runs.get(child, runId); live(request); registry.assertPrepared(child, run); return run;
  }
  return {
    /** Read current approval only; get's existing expiry cleanup is allowed, never a grant/nonce renewal. */
    async observe(request: Request, raw: unknown) {
      const input = captureInput(raw);
      const first = await resolver.withChild(request, input.childKey, async child => {
        live(request); const run = await runs.get(child, input.runId); live(request);
        if (run.status === 'prepared') return { kind: 'pending' as const, reply: registry.observePending(child, run) };
        if (!['approved', 'running', 'proposed', 'claimed'].includes(run.status)) throw new ChildAuthorizationError('unauthorized');
        return { kind: 'requires-grant' as const };
      });
      live(request);
      if (first.kind === 'pending') { registry.assertConfirmation(first.reply.confirmation); return first.reply; }
      let continuation: SelectedContinuation | undefined;
      // A separate lifecycle entry, never nested in withChild. Failure is never downgraded to pending.
      await resolver.withRun(request, input.childKey, input.runId, async (_actors, proof) => { continuation = proof; });
      live(request); if (!continuation) throw new SelectedProjectionError('state');
      const reply = registry.observeApproved(continuation);
      registry.assertConfirmation(reply.confirmation); return reply;
    },
    async prepare(request: Request, raw: unknown) {
      const captured = captureSelectedPrepareRequest(raw); let reservation: SelectedReservation | undefined;
      try {
        const reply = await resolver.withChild(request, captured.childKey, async child => {
          live(request);
          const held = registry.reserve(child, captured); reservation = held.reservation;
          const run = await runs.prepare(child, held.binding, held.selection); live(request);
          const installed = await registry.install(held.reservation, child, run); live(request); return installed;
        });
        live(request); registry.assertConfirmation(reply.confirmation); return reply;
      } catch (error) { registry.discardReservation(reservation); throw error; }
    },
    /** A general session/operator ticket never substitutes for the selected-run UV protocol. */
    separateApprove(_request: Request, _raw: unknown): Promise<never> {
      return Promise.reject(new ChildAuthorizationError('scope'));
    },
    async sharedReview(request: Request, raw: unknown) {
      const input = captureInput(raw); let ticket: SelectedDeliveryTicket | undefined;
      try {
        const result = await resolver.withSharedHandoff(request, input.childKey, async ({ child, context }) => {
          let run = await checked(request, child, input.runId);
          // Only the minimal real family recipient label, never a local profile.
          const members = await getFamilyRegistry(readSyncConfig().dataDir).list(); live(request); registry.assertPrepared(child, run);
          const name = members.find(member => member.key === input.childKey)?.name;
          if (!name) throw new ChildAuthorizationError('unauthorized');
          run = await checked(request, child, input.runId);
          const review = registry.sharedReview(child, context, run, name); ticket = review.ticket;
          return { body: review.body, confirmation: review.confirmation };
        });
        try { live(request); registry.assertConfirmation(result.value.confirmation); }
        catch (error) { throw new FamilyChildHandoffError(error, result.headers); }
        return { ...result.value, headers: result.headers };
      } catch (error) { registry.invalidateDelivery(ticket); throw error; }
    },
    async reviewAck(request: Request, raw: unknown) {
      const input = captureInput(raw, ['deliveryId', 'reviewSha256']), receipt = delivery(input);
      const reply = await resolver.withSharedChild(request, input.childKey, async ({ child, context }) => {
        const run = await checked(request, child, input.runId);
        return registry.acknowledge(child, { mode: 'shared-passkey', context }, run, receipt.deliveryId, receipt.reviewSha256);
      });
      live(request); registry.assertConfirmation(reply.confirmation); return reply;
    },
    async sharedOptions(request: Request, raw: unknown) {
      const input = captureInput(raw, ['deliveryId', 'reviewSha256']), receipt = delivery(input);
      let proof: SelectedReviewAttempt | undefined;
      try {
        // Review already durably fenced this context. A second handoff here would
        // invalidate the delivery that the parent has just acknowledged.
        const reply = await resolver.withSharedChild(request, input.childKey, async ({ child, context }) => {
          const evidence: SelectedReviewEvidence = { mode: 'shared-passkey', context };
          let run = await checked(request, child, input.runId);
          const held = registry.beginAttempt(child, evidence, run, receipt.deliveryId, receipt.reviewSha256); proof = held.attempt;
          const challenge = await runs.beginSharedApproval(child, context, input.runId, held.binding, held.review, SHARED_APPROVAL_MAX_MS);
          live(request); registry.assertAttempt(held.attempt, child, evidence, run);
          run = await checked(request, child, input.runId); registry.bindChallenge(held.attempt, child, evidence, run, challenge);
          const passkeys = createAuthSafetyPasskeyService({ store: authStore });
          const publicOptions = await passkeys.createParentApprovalOptions(request, { context, expectedChallenge: challenge.challenge });
          live(request); registry.assertAttempt(held.attempt, child, evidence, run);
          run = await checked(request, child, input.runId); registry.assertAttempt(held.attempt, child, evidence, run);
          return { body: { runId: input.runId, deliveryId: receipt.deliveryId, reviewSha256: receipt.reviewSha256,
            challengeId: challenge.challengeId, expiresAtMs: challenge.expiresAtMs, options: publicOptions },
            confirmation: registry.confirmOptions(held.attempt, child, evidence, run) };
        });
        live(request); registry.assertConfirmation(reply.confirmation); return reply;
      } catch (error) { registry.failAttempt(proof); throw error; }
    },
    async sharedVerify(request: Request, raw: unknown) {
      const input = captureInput(raw, ['deliveryId', 'reviewSha256', 'challengeId', 'response']), receipt = delivery(input);
      if (!childOpaqueId(input.challengeId)) invalid();
      const challengeId = input.challengeId, response = captureResponse(input.response);
      let proof: SelectedReviewAttempt | undefined, approvalAttempted = false;
      try {
        const reply = await resolver.withSharedChild(request, input.childKey, async ({ child, context }) => {
          const evidence: SelectedReviewEvidence = { mode: 'shared-passkey', context };
          let run = await checked(request, child, input.runId);
          const attempt = registry.beginVerification(child, evidence, run, receipt.deliveryId, receipt.reviewSha256, challengeId); proof = attempt;
          const held = registry.assertAttempt(attempt, child, evidence, run);
          const consumed = await runs.consumeSharedApproval(child, context, input.runId, challengeId, held.binding);
          live(request); registry.assertAttempt(attempt, child, evidence, run);
          run = await checked(request, child, input.runId); registry.assertAttempt(attempt, child, evidence, run);
          const passkeys = createAuthSafetyPasskeyService({ store: authStore });
          const assertion = await passkeys.verifyParentApprovalAssertion(request, {
            context, expectedChallenge: consumed.challenge.challenge, response, nonceExpiresAtMs: consumed.challenge.expiresAtMs,
          });
          live(request); registry.assertAttempt(attempt, child, evidence, run);
          const refreshed = await authStore.sharedContextByServerReference({ contextRef: consumed.challenge.contextRef,
            authEpoch: consumed.challenge.authEpoch, authGeneration: consumed.challenge.authGeneration });
          live(request); if (!refreshed) throw new ChildAuthorizationError('unauthorized');
          const currentEvidence: SelectedReviewEvidence = { mode: 'shared-passkey', context: refreshed };
          registry.assertAttempt(attempt, child, currentEvidence, run);
          const fresh = createFreshParentApproval(assertion, refreshed, consumed.challenge);
          run = await checked(request, child, input.runId);
          const current = registry.assertAttempt(attempt, child, currentEvidence, run);
          approvalAttempted = true;
          const approved = await runs.approveShared(child, consumed.consumed, fresh, current.binding, current.grantDeadlineMs);
          live(request); return registry.completeApproval(attempt, child, currentEvidence, approved);
        });
        live(request); registry.assertConfirmation(reply.confirmation); return reply;
      } catch (error) { registry.failAttempt(proof, approvalAttempted); throw error; }
    },
    async separateReview(request: Request, raw: unknown) {
      const input = captureInput(raw); let ticket: SelectedDeliveryTicket | undefined;
      try {
        const reply = await resolver.withSeparateReview(request, input.childKey, input.runId, async ({ actors, context }) => {
          let run = await checked(request, actors.child, input.runId);
          const members = await getFamilyRegistry(readSyncConfig().dataDir).list(); live(request); registry.assertPrepared(actors.child, run);
          const name = members.find(member => member.key === input.childKey)?.name;
          if (!name) throw new ChildAuthorizationError('unauthorized');
          run = await checked(request, actors.child, input.runId);
          const review = registry.separateReview(actors.child, context, run, name); ticket = review.ticket;
          return { body: review.body, confirmation: review.confirmation };
        });
        live(request); registry.assertConfirmation(reply.confirmation); return reply;
      } catch (error) { registry.invalidateDelivery(ticket); throw error; }
    },
    async separateAck(request: Request, raw: unknown) {
      const input = captureInput(raw, ['deliveryId', 'reviewSha256']), receipt = delivery(input);
      const reply = await resolver.withSeparateReview(request, input.childKey, input.runId, async ({ actors, context }) => {
        const run = await checked(request, actors.child, input.runId);
        return registry.acknowledge(actors.child, { mode: 'separate-reviewed-passkey', context }, run, receipt.deliveryId, receipt.reviewSha256);
      });
      live(request); registry.assertConfirmation(reply.confirmation); return reply;
    },
    async separateOptions(request: Request, raw: unknown) {
      const input = captureInput(raw, ['deliveryId', 'reviewSha256']), receipt = delivery(input);
      let proof: SelectedReviewAttempt | undefined;
      try {
        const reply = await resolver.withSeparateReview(request, input.childKey, input.runId, async ({ actors, context }) => {
          const evidence: SelectedReviewEvidence = { mode: 'separate-reviewed-passkey', context };
          let run = await checked(request, actors.child, input.runId);
          const held = registry.beginAttempt(actors.child, evidence, run, receipt.deliveryId, receipt.reviewSha256); proof = held.attempt;
          const scope = held.scope; if (!scope) throw new SelectedProjectionError('state');
          const challenge = await runs.beginSeparateReview(actors, context, input.runId, scope, held.review.ceremonyExpiresAtMs);
          live(request); registry.assertAttempt(held.attempt, actors.child, evidence, run);
          run = await checked(request, actors.child, input.runId); registry.bindChallenge(held.attempt, actors.child, evidence, run, challenge);
          const publicOptions = await parentOptions(request, { context, challenge });
          live(request); registry.assertAttempt(held.attempt, actors.child, evidence, run);
          run = await checked(request, actors.child, input.runId);
          return { body: { runId: input.runId, deliveryId: receipt.deliveryId, reviewSha256: receipt.reviewSha256,
            challengeId: challenge.challengeId, expiresAtMs: challenge.expiresAtMs, options: publicOptions },
            confirmation: registry.confirmOptions(held.attempt, actors.child, evidence, run) };
        });
        live(request); registry.assertConfirmation(reply.confirmation); return reply;
      } catch (error) { registry.failAttempt(proof); throw error; }
    },
    async separateVerify(request: Request, raw: unknown) {
      const input = captureInput(raw, ['deliveryId', 'reviewSha256', 'challengeId', 'response']), receipt = delivery(input);
      if (!childOpaqueId(input.challengeId)) invalid();
      const challengeId = input.challengeId, response = captureResponse(input.response);
      let proof: SelectedReviewAttempt | undefined, approvalAttempted = false;
      try {
        const reply = await resolver.withSeparateReview(request, input.childKey, input.runId, async ({ actors, context }) => {
          const evidence: SelectedReviewEvidence = { mode: 'separate-reviewed-passkey', context };
          let run = await checked(request, actors.child, input.runId);
          const attempt = registry.beginVerification(actors.child, evidence, run, receipt.deliveryId, receipt.reviewSha256, challengeId); proof = attempt;
          const held = registry.assertAttempt(attempt, actors.child, evidence, run), scope = held.scope;
          if (!scope) throw new SelectedProjectionError('state');
          const consumed = await runs.consumeSeparateReview(actors, context, input.runId, challengeId, scope);
          live(request); registry.assertAttempt(attempt, actors.child, evidence, run);
          run = await checked(request, actors.child, input.runId); registry.assertAttempt(attempt, actors.child, evidence, run);
          const assertion = await parentVerify(request, { context, challenge: consumed.challenge, response });
          live(request); registry.assertAttempt(attempt, actors.child, evidence, run);
          const refreshed = await readParentContext(request); live(request);
          const currentEvidence: SelectedReviewEvidence = { mode: 'separate-reviewed-passkey', context: refreshed };
          registry.assertAttempt(attempt, actors.child, currentEvidence, run);
          const fresh = createFreshSeparateReviewApproval(assertion, refreshed, consumed.challenge);
          run = await checked(request, actors.child, input.runId);
          const current = registry.assertAttempt(attempt, actors.child, currentEvidence, run);
          approvalAttempted = true;
          const approved = await runs.approveSeparateReviewed(actors, consumed.consumed, fresh, current.binding, current.grantDeadlineMs);
          live(request); return registry.completeApproval(attempt, actors.child, currentEvidence, approved);
        });
        live(request); registry.assertConfirmation(reply.confirmation); return reply;
      } catch (error) { registry.failAttempt(proof, approvalAttempted); throw error; }
    },
  };
}
