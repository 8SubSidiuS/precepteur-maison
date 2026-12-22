/** Separate selected-review capabilities only. No store-v3 durability or approval is implemented here. */
import { AUTH_CONTEXT_FRESHNESS_MS } from '../agent/auth-safety';
import { PARENT_REVIEW_SCOPE_KEYS, parseParentReviewScope, parseSeparateReviewChallenge,
  readParentReviewContextEvidence, takeVerifiedParentReviewAssertion,
  type ParentReviewContextEvidence, type ParentReviewContextView, type ParentReviewScope,
  type SeparateReviewChallenge, type VerifiedParentReviewAssertion, type VerifiedParentReviewAssertionView } from '../agent/parent-review-passkey';
import { childDigest, childMetadata, childTime, readChildRunActor, ChildAuthorizationError, type ChildAuthority } from './child-authorization';

function fail(): never { throw new ChildAuthorizationError('scope'); }
function fresh(verifiedAtMs: number, expiresAtMs: number, now: number) {
  if (!childTime(now) || now < verifiedAtMs || now >= expiresAtMs || now - verifiedAtMs > AUTH_CONTEXT_FRESHNESS_MS) fail();
}
function context(raw: ParentReviewContextEvidence, now: number) {
  try { return readParentReviewContextEvidence(raw, now); } catch { return fail(); }
}
function sameContext(scope: ParentReviewScope, current: ParentReviewContextView) {
  for (const key of ['parentAuthorityId', 'parentDeviceId', 'contextRef', 'authEpoch', 'authGeneration'] as const)
    if (scope[key] !== current[key]) fail();
}
/** Project only data descriptors; full trusted proof views have additional metadata. */
function scopeOf(raw: ParentReviewScope): ParentReviewScope {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || ![Object.prototype, null].includes(Object.getPrototypeOf(raw))
    || Object.getOwnPropertySymbols(raw).length) fail();
  const d = Object.getOwnPropertyDescriptors(raw);
  if (PARENT_REVIEW_SCOPE_KEYS.some(k => !d[k] || !('value' in d[k]))) fail();
  return parseParentReviewScope(Object.fromEntries(PARENT_REVIEW_SCOPE_KEYS.map(k => [k, d[k].value])));
}
function sameScope(left: ParentReviewScope, right: ParentReviewScope) {
  const a = scopeOf(left), b = scopeOf(right);
  if (PARENT_REVIEW_SCOPE_KEYS.some(k => a[k] !== b[k])) fail();
}
declare const freshBrand: unique symbol;
export interface FreshSeparateReviewApproval { readonly [freshBrand]: true }
export interface FreshSeparateReviewApprovalView extends VerifiedParentReviewAssertionView {}
const approvals = new WeakMap<object, { view: FreshSeparateReviewApprovalView; context: ParentReviewContextEvidence }>();

/** Burns the distinct real UV proof; the future store MUST additionally require its OWN consumed receipt. */
export function createFreshSeparateReviewApproval(assertion: VerifiedParentReviewAssertion,
  rawContext: ParentReviewContextEvidence, rawChallenge: SeparateReviewChallenge, now = Date.now()): FreshSeparateReviewApproval {
  let verified: VerifiedParentReviewAssertionView;
  try { verified = takeVerifiedParentReviewAssertion(assertion, now); } catch { return fail(); }
  const challenge = parseSeparateReviewChallenge(rawChallenge), current = context(rawContext, now);
  if (challenge.status !== 'consumed' || challenge.consumedAtMs === null || challenge.credentialIdSha256 !== null
    || now < challenge.consumedAtMs || now >= challenge.expiresAtMs || verified.verifiedAtMs < challenge.consumedAtMs) fail();
  sameScope(verified, challenge); sameContext(challenge, current);
  if (verified.challengeId !== challenge.challengeId || verified.challengeSha256 !== challenge.challengeSha256
    || verified.origin !== challenge.origin || verified.rpId !== challenge.rpId
    || current.origin !== challenge.origin || current.rpId !== challenge.rpId || !childDigest(verified.credentialIdSha256)) fail();
  fresh(verified.verifiedAtMs, verified.expiresAtMs, now);
  const view: FreshSeparateReviewApprovalView = Object.freeze({ ...verified,
    expiresAtMs: Math.min(verified.expiresAtMs, challenge.expiresAtMs, current.expiresAtMs) });
  fresh(view.verifiedAtMs, view.expiresAtMs, now);
  const proof = Object.freeze({}); approvals.set(proof, { view, context: rawContext }); return proof as FreshSeparateReviewApproval;
}
export function readFreshSeparateReviewApproval(raw: unknown, now: number): FreshSeparateReviewApprovalView {
  const entry = raw && typeof raw === 'object' ? approvals.get(raw) : undefined;
  if (!entry) fail(); fresh(entry.view.verifiedAtMs, entry.view.expiresAtMs, now);
  const current = context(entry.context, now); sameContext(entry.view, current);
  if (entry.view.origin !== current.origin || entry.view.rpId !== current.rpId) fail(); return entry.view;
}
export function takeFreshSeparateReviewApproval(raw: unknown, now: number): FreshSeparateReviewApprovalView {
  const entry = raw && typeof raw === 'object' ? approvals.get(raw) : undefined;
  if (raw && typeof raw === 'object') approvals.delete(raw);
  if (!entry) fail(); fresh(entry.view.verifiedAtMs, entry.view.expiresAtMs, now);
  const current = context(entry.context, now); sameContext(entry.view, current);
  if (entry.view.origin !== current.origin || entry.view.rpId !== current.rpId) fail(); return entry.view;
}
declare const runParentBrand: unique symbol;
export interface ReviewedRunParentAuthority { readonly [runParentBrand]: true }
export interface ReviewedRunParentAuthorityView extends ParentReviewScope {
  readonly credentialIdSha256: string; readonly verifiedAtMs: number; readonly expiresAtMs: number;
}
export interface ChildReviewedRunActors { readonly child: ChildAuthority; readonly parent: ReviewedRunParentAuthority }
export interface ReviewedRunServerPrincipal {
  readonly child: ChildAuthority; readonly context: ParentReviewContextEvidence;
  readonly scope: ParentReviewScope; readonly credentialIdSha256: string; readonly expiresAtMs: number;
}
const runParents = new WeakMap<object, { view: ReviewedRunParentAuthorityView; context: ParentReviewContextEvidence }>();
/** Private server-loader seam. The caller MUST load/revalidate actual grant, registry, credential and both devices under lifecycle. */
export function createChildReviewedAuthorizationBridge<C>(options: {
  resolveRun(input: C): Promise<ReviewedRunServerPrincipal | null>; now?: () => number;
}) {
  const resolve = options.resolveRun.bind(options), clock = options.now ?? Date.now;
  return {
    async parentRun(input: C): Promise<ReviewedRunParentAuthority> {
      const before = clock(); if (!childTime(before)) fail();
      const raw = await resolve(input), now = clock(); if (!raw || !childTime(now) || now < before) fail();
      const v = childMetadata(raw, ['child', 'context', 'scope', 'credentialIdSha256', 'expiresAtMs']);
      const scope = parseParentReviewScope(v.scope), current = context(v.context as ParentReviewContextEvidence, now);
      const child = readChildRunActor(v.child as ChildAuthority, now); sameContext(scope, current);
      if (child.kind !== 'child' || child.installationId !== scope.installationId || child.familyEpoch !== scope.familyEpoch
        || child.deviceId !== scope.deviceId || child.childKey !== scope.childKey || !childDigest(v.credentialIdSha256)
        || !childTime(v.expiresAtMs) || v.expiresAtMs <= now) fail();
      const view: ReviewedRunParentAuthorityView = Object.freeze({ ...scope, credentialIdSha256: v.credentialIdSha256,
        verifiedAtMs: now, expiresAtMs: Math.min(v.expiresAtMs, current.expiresAtMs, child.expiresAtMs) });
      const proof = Object.freeze({}); runParents.set(proof, { view, context: v.context as ParentReviewContextEvidence });
      return proof as ReviewedRunParentAuthority;
    },
  };
}
export function readReviewedRunParentAuthority(raw: unknown, expected: ParentReviewScope, now: number): ReviewedRunParentAuthorityView {
  const scope = parseParentReviewScope(expected), entry = raw && typeof raw === 'object' ? runParents.get(raw) : undefined;
  if (!entry) fail(); fresh(entry.view.verifiedAtMs, entry.view.expiresAtMs, now);
  sameScope(entry.view, scope); sameContext(entry.view, context(entry.context, now)); return entry.view;
}
