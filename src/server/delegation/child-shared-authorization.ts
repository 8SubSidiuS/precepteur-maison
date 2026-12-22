/**
 * Closed, server-only shared-device proofs. No HTTP/body is an authority source.
 * Auth owns UV/context proofs; this module owns run-scoped proofs, never admin.
 * A valid signature/approval does not attest an IDB write or distributed rollback.
 */
import { createHash } from 'node:crypto';
import {
  readParentApprovalContextEvidence,
  type ParentApprovalContextEvidence, type ParentApprovalContextView,
} from '../agent/auth-safety';
import { takeVerifiedParentAssertion, type VerifiedParentAssertion, type VerifiedParentAssertionView } from '../agent/auth-safety-passkey';
import {
  CHILD_AUTHORITY_FRESHNESS_MS, ChildAuthorizationError, childDigest, childMetadata,
  childOpaqueId, childTime, parseChildRunBinding, readChildRunActor,
  type ChildAuthority, type ChildRunBinding,
} from './child-authorization';

export const SHARED_APPROVAL_MAX_MS = 120_000;
export const SHARED_APPROVAL_ATTEMPTS_MAX = 4;
export interface SharedApprovalBinding extends ChildRunBinding {
  readonly installationId: string; readonly familyEpoch: string; readonly bootId: string;
  readonly runId: string; readonly deviceId: string; readonly childKey: string;
  readonly parentAuthorityId: string;
}
export interface SharedApprovalScope extends SharedApprovalBinding {
  readonly contextRef: string; readonly authEpoch: number; readonly authGeneration: string;
}
export interface SharedApprovalChallenge extends SharedApprovalScope {
  readonly version: 1; readonly purpose: 'shared-run-approval-v1';
  readonly challengeId: string; readonly challenge: string; readonly challengeSha256: string;
  readonly origin: string; readonly rpId: string;
  readonly createdAtMs: number; readonly expiresAtMs: number;
  readonly status: 'pending' | 'consumed' | 'invalidated'; readonly consumedAtMs: number | null;
}
const sharedScopeKeys = ['installationId', 'familyEpoch', 'bootId', 'runId', 'deviceId', 'childKey',
  'parentAuthorityId', 'activityId', 'projectionSha256', 'bindingSha256', 'manifestSha256',
  'contextRef', 'authEpoch', 'authGeneration'] as const;
const challengeKeys = ['version', 'purpose', 'challengeId', 'challenge', 'challengeSha256', 'origin', 'rpId',
  ...sharedScopeKeys, 'createdAtMs', 'expiresAtMs', 'status', 'consumedAtMs'] as const;
function fail(code: 'invalid-input' | 'unauthorized' | 'authority-expired' | 'scope' = 'scope'): never {
  throw new ChildAuthorizationError(code);
}
const device = (v: unknown): v is string => typeof v === 'string' && /^app-[a-f0-9]{10}$/.test(v);
const recipient = (v: unknown): v is string => typeof v === 'string' && /^[a-z0-9-]{1,40}$/.test(v);
function location(origin: unknown, rpId: unknown) {
  if (typeof origin !== 'string' || origin.length > 2048 || typeof rpId !== 'string' || rpId.length > 253) return fail('invalid-input');
  try {
    const url = new URL(origin);
    if (url.origin !== origin || !['http:', 'https:'].includes(url.protocol) || url.hostname !== rpId) return fail('invalid-input');
  } catch { return fail('invalid-input'); }
}
export function parseSharedApprovalScope(raw: unknown): SharedApprovalScope {
  const v = childMetadata(raw, sharedScopeKeys);
  parseChildRunBinding({ activityId: v.activityId, projectionSha256: v.projectionSha256,
    bindingSha256: v.bindingSha256, manifestSha256: v.manifestSha256 });
  if (!childOpaqueId(v.installationId) || !childDigest(v.familyEpoch) || !childDigest(v.bootId)
    || !childOpaqueId(v.runId) || !device(v.deviceId) || !recipient(v.childKey) || !childDigest(v.parentAuthorityId)
    || !childDigest(v.contextRef) || !childTime(v.authEpoch) || !childDigest(v.authGeneration)) return fail('invalid-input');
  return Object.freeze(v) as unknown as SharedApprovalScope;
}
export function parseSharedApprovalChallenge(raw: unknown): SharedApprovalChallenge {
  const v = childMetadata(raw, challengeKeys);
  parseSharedApprovalScope(Object.fromEntries(sharedScopeKeys.map(key => [key, v[key]])));
  location(v.origin, v.rpId);
  if (v.version !== 1 || v.purpose !== 'shared-run-approval-v1' || !childOpaqueId(v.challengeId)
    || typeof v.challenge !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(v.challenge)
    || !childDigest(v.challengeSha256) || !childTime(v.createdAtMs) || !childTime(v.expiresAtMs)
    || v.expiresAtMs <= v.createdAtMs || v.expiresAtMs - v.createdAtMs > SHARED_APPROVAL_MAX_MS
    || typeof v.status !== 'string' || !['pending', 'consumed', 'invalidated'].includes(v.status)
    || !(v.consumedAtMs === null || (childTime(v.consumedAtMs) && v.consumedAtMs >= v.createdAtMs && v.consumedAtMs < v.expiresAtMs))
    || (v.status === 'pending' && v.consumedAtMs !== null) || (v.status === 'consumed' && v.consumedAtMs === null)) return fail('invalid-input');
  const bytes = Buffer.from(v.challenge, 'base64url');
  if (bytes.length !== 32 || bytes.toString('base64url') !== v.challenge
    || createHash('sha256').update(bytes).digest('hex') !== v.challengeSha256) return fail('invalid-input');
  return Object.freeze(v) as unknown as SharedApprovalChallenge;
}
export function sharedScope(raw: SharedApprovalScope): SharedApprovalScope {
  // Full checked records contain extra fields; never run even a selected accessor.
  if (!raw || typeof raw !== 'object' || ![Object.prototype, null].includes(Object.getPrototypeOf(raw))
    || Object.getOwnPropertySymbols(raw).length) return fail('invalid-input');
  const fields = Object.getOwnPropertyDescriptors(raw);
  if (sharedScopeKeys.some(key => !fields[key] || !('value' in fields[key]))) return fail('invalid-input');
  return parseSharedApprovalScope(Object.fromEntries(sharedScopeKeys.map(key => [key, fields[key].value])));
}
export function sameSharedScope(a: SharedApprovalScope, b: SharedApprovalScope): boolean {
  const left = sharedScope(a), right = sharedScope(b);
  return sharedScopeKeys.every(key => left[key] === right[key]);
}
function context(raw: ParentApprovalContextEvidence, now: number): ParentApprovalContextView {
  try { return readParentApprovalContextEvidence(raw, now); } catch { return fail('unauthorized'); }
}
function checkContext(view: ParentApprovalContextView, expected: SharedApprovalScope, origin?: string, rpId?: string) {
  if (view.contextRef !== expected.contextRef || view.authEpoch !== expected.authEpoch || view.authGeneration !== expected.authGeneration
    || (origin !== undefined && view.origin !== origin) || (rpId !== undefined && view.rpId !== rpId)) return fail();
}
function freshTime(verifiedAtMs: number, expiresAtMs: number, now: number) {
  if (!childTime(now) || now < verifiedAtMs || now >= expiresAtMs || now - verifiedAtMs > CHILD_AUTHORITY_FRESHNESS_MS) return fail('authority-expired');
}

declare const freshBrand: unique symbol;
export interface FreshParentApproval { readonly kind: 'fresh-parent-approval'; readonly [freshBrand]: true }
export interface FreshParentApprovalView extends SharedApprovalScope {
  readonly challengeId: string; readonly challengeSha256: string; readonly credentialIdSha256: string;
  readonly origin: string; readonly rpId: string; readonly verifiedAtMs: number; readonly expiresAtMs: number;
  /** Actual durable POST-UV context lifetime, distinct from this short proof/nonce deadline. */
  readonly contextExpiresAtMs: number;
}
const approvals = new WeakMap<object, { view: FreshParentApprovalView; context: ParentApprovalContextEvidence }>();

/** Real UV proof is consumed once; a store-owned consumed capability is ALSO required to approve. */
export function createFreshParentApproval(assertion: VerifiedParentAssertion, rawContext: ParentApprovalContextEvidence,
  rawChallenge: SharedApprovalChallenge, now = Date.now()): FreshParentApproval {
  const challenge = parseSharedApprovalChallenge(rawChallenge), current = context(rawContext, now);
  if (challenge.status !== 'consumed' || challenge.consumedAtMs === null || now < challenge.consumedAtMs || now >= challenge.expiresAtMs) return fail();
  checkContext(current, challenge, challenge.origin, challenge.rpId);
  let verified: VerifiedParentAssertionView;
  try { verified = takeVerifiedParentAssertion(assertion, now); } catch { return fail('unauthorized'); }
  if (verified.contextRef !== challenge.contextRef || verified.authEpoch !== challenge.authEpoch
    || verified.authGeneration !== challenge.authGeneration || verified.origin !== challenge.origin || verified.rpId !== challenge.rpId
    || verified.challengeSha256 !== challenge.challengeSha256 || !childDigest(verified.credentialIdSha256)
    || current.expiresAtMs < verified.expiresAtMs) return fail();
  freshTime(verified.verifiedAtMs, verified.expiresAtMs, now);
  const view: FreshParentApprovalView = Object.freeze({ ...sharedScope(challenge), challengeId: challenge.challengeId,
    challengeSha256: challenge.challengeSha256, credentialIdSha256: verified.credentialIdSha256,
    origin: challenge.origin, rpId: challenge.rpId, verifiedAtMs: verified.verifiedAtMs,
    contextExpiresAtMs: verified.expiresAtMs,
    expiresAtMs: Math.min(challenge.expiresAtMs, verified.verifiedAtMs + CHILD_AUTHORITY_FRESHNESS_MS,
      current.expiresAtMs, verified.expiresAtMs) });
  const proof = Object.freeze({ kind: 'fresh-parent-approval' as const }) as FreshParentApproval;
  approvals.set(proof, { view, context: rawContext }); return proof;
}
export function readFreshParentApproval(raw: unknown, now: number): FreshParentApprovalView {
  const entry = raw && typeof raw === 'object' ? approvals.get(raw) : undefined;
  if (!entry) return fail('unauthorized');
  freshTime(entry.view.verifiedAtMs, entry.view.expiresAtMs, now);
  checkContext(context(entry.context, now), entry.view, entry.view.origin, entry.view.rpId);
  return entry.view;
}
export function takeFreshParentApproval(raw: unknown, now: number): FreshParentApprovalView {
  const view = readFreshParentApproval(raw, now); approvals.delete(raw as object); return view;
}

declare const runParentBrand: unique symbol;
export interface ChildRunParentAuthority extends SharedApprovalScope {
  readonly kind: 'parent-run'; readonly credentialIdSha256: string;
  readonly verifiedAtMs: number; readonly expiresAtMs: number; readonly [runParentBrand]: true;
}
export interface ChildSharedRunActors { readonly child: ChildAuthority; readonly parent: ChildRunParentAuthority }
export interface SharedRunServerPrincipal {
  readonly child: ChildAuthority; readonly context: ParentApprovalContextEvidence;
  readonly scope: SharedApprovalScope; readonly credentialIdSha256: string; readonly expiresAtMs: number;
}
const runParents = new WeakMap<object, { view: ChildRunParentAuthority; context: ParentApprovalContextEvidence }>();
/**
 * Private resolver seam only: production MUST load the grant from the real store,
 * then check its status, current credential and family/device under lifecycle.
 * Never bind this callback to a request body or expose it as an HTTP extension.
 */
export function createChildSharedAuthorizationBridge<C>(options: {
  resolveRun(input: C): Promise<SharedRunServerPrincipal | null>; now?: () => number;
}) {
  const resolve = options.resolveRun.bind(options), clock = options.now ?? Date.now;
  return {
    async parentRun(input: C): Promise<ChildRunParentAuthority> {
      const before = clock(); if (!childTime(before)) return fail('unauthorized');
      let raw: SharedRunServerPrincipal | null;
      try { raw = await resolve(input); } catch { return fail('unauthorized'); }
      const now = clock(); if (!childTime(now) || now < before || !raw) return fail('unauthorized');
      const source = childMetadata(raw, ['child', 'context', 'scope', 'credentialIdSha256', 'expiresAtMs']);
      const scope = parseSharedApprovalScope(source.scope);
      const child = readChildRunActor(source.child as ChildAuthority, now);
      const current = context(source.context as ParentApprovalContextEvidence, now);
      if (child.kind !== 'child' || child.installationId !== scope.installationId || child.familyEpoch !== scope.familyEpoch
        || child.deviceId !== scope.deviceId || child.childKey !== scope.childKey || !childDigest(source.credentialIdSha256)
        || !childTime(source.expiresAtMs) || source.expiresAtMs <= now) return fail();
      checkContext(current, scope);
      const proof = Object.freeze({ ...scope, kind: 'parent-run' as const, credentialIdSha256: source.credentialIdSha256,
        verifiedAtMs: now, expiresAtMs: Math.min(source.expiresAtMs, current.expiresAtMs, child.expiresAtMs) }) as ChildRunParentAuthority;
      runParents.set(proof, { view: proof, context: source.context as ParentApprovalContextEvidence }); return proof;
    },
  };
}
export function isChildRunParentAuthority(raw: unknown): raw is ChildRunParentAuthority {
  return !!raw && typeof raw === 'object' && runParents.has(raw);
}
export function readChildRunParentAuthority(raw: unknown, expected: SharedApprovalScope, now: number): ChildRunParentAuthority {
  const scope = parseSharedApprovalScope(expected);
  const entry = raw && typeof raw === 'object' ? runParents.get(raw) : undefined;
  if (!entry) return fail('unauthorized');
  freshTime(entry.view.verifiedAtMs, entry.view.expiresAtMs, now);
  if (!sameSharedScope(entry.view, scope)) return fail();
  checkContext(context(entry.context, now), entry.view); return entry.view;
}
