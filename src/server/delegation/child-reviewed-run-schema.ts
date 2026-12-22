/** Strict v3 metadata codec. It neither authenticates a caller nor migrates a file. */
import { CLOSED_SELECTED_POLICY_ID } from '@/engines/delegation/selected-projection';
import { CHILD_APPROVAL_MAX_MS, CHILD_CLAIM_MAX_MS, childDigest, childMetadata, childOpaqueId,
  childTime, parseChildRunBinding, type ChildRunBinding } from './child-authorization';
import { parseSharedApprovalChallenge, type SharedApprovalChallenge } from './child-shared-authorization';
import { parseSeparateReviewChallenge, type SeparateReviewChallenge } from '../agent/parent-review-passkey';
import type { ChildRunSnapshot, ChildRunStatus } from './child-run-store';

export const REVIEWED_RUNS_MAX = 256;
export const REVIEWED_FILE_MAX_BYTES = 1024 * 1024;
export const REVIEWED_SELECTION_MAX_MS = 300_000;
export const REVIEWED_CEREMONY_MAX_MS = 120_000;
export const REVIEWED_ATTEMPTS_MAX = 4;
export type ReviewedApprovalMode = 'shared-passkey' | 'separate-reviewed-passkey';
export interface ReviewedSelection {
  readonly policyId: typeof CLOSED_SELECTED_POLICY_ID;
  readonly revisionToken: string;
  readonly expiresAtMs: number;
}
export interface ReviewedDelivery {
  readonly policyId: typeof CLOSED_SELECTED_POLICY_ID;
  readonly revisionToken: string;
  readonly deliveryId: string;
  readonly reviewSha256: string;
  readonly ceremonyExpiresAtMs: number;
}
export interface CurrentSelectedReview extends ReviewedDelivery {
  readonly mode: ReviewedApprovalMode;
  readonly challengeId: string;
}
export interface ReviewedChildRunSnapshot extends Omit<ChildRunSnapshot, 'approvalMode'> {
  approvalMode: ReviewedApprovalMode | null;
  selection: ReviewedSelection;
  selectedReview: CurrentSelectedReview | null;
  /** Fixed once at approval; equal to expiresAtMs, never the nonce's expiry. */
  grantDeadlineMs: number | null;
}
export interface StoredReviewedRuns {
  version: 3; installationId: string; familyEpoch: string; bootId: string; keyId: string;
  clockMs: number; runs: ReviewedChildRunSnapshot[];
  challenges: SharedApprovalChallenge[]; separateReviewChallenges: SeparateReviewChallenge[];
}
declare const consumedSeparateBrand: unique symbol;
export interface ConsumedSeparateReviewChallenge { readonly [consumedSeparateBrand]: true }
export class ReviewedRunSchemaError extends Error {
  constructor() { super('Reviewed run metadata refused.'); this.name = 'ReviewedRunSchemaError'; }
}
function invalid(): never { throw new ReviewedRunSchemaError(); }
const hex = (v: unknown): string => childDigest(v) ? v : invalid();
const id = (v: unknown): string => childOpaqueId(v) ? v : invalid();
const time = (v: unknown): number => childTime(v) && !Object.is(v, -0) ? v : invalid();
const maybeTime = (v: unknown): number | null => v === null ? null : time(v);
const maybeHex = (v: unknown): string | null => v === null ? null : hex(v);
const maybeId = (v: unknown): string | null => v === null ? null : id(v);
function device(v: unknown): string { return typeof v === 'string' && /^app-[a-f0-9]{10}$/.test(v) ? v : invalid(); }
function child(v: unknown): string { return typeof v === 'string' && /^[a-z0-9-]{1,40}$/.test(v) ? v : invalid(); }
function fields(raw: unknown, keys: readonly string[]) {
  const result = childMetadata(raw, keys);
  if (Object.values(Object.getOwnPropertyDescriptors(raw)).some(d => !d.enumerable)) invalid();
  return result;
}
/** Own bounded JSON copies before parsing. Accessors/holes/extras are never evaluated. */
function capture(raw: unknown): unknown {
  let nodes = 0, textBytes = 0; const ancestors = new Set<object>();
  function copy(v: unknown, depth: number): unknown {
    if (++nodes > 120_000 || depth > 8) invalid();
    if (typeof v === 'string') { textBytes += Buffer.byteLength(v); if (textBytes > REVIEWED_FILE_MAX_BYTES) invalid(); return v; }
    if (v === null || typeof v === 'boolean') return v;
    if (typeof v === 'number') { if (!Number.isFinite(v) || Object.is(v, -0)) invalid(); return v; }
    if (!v || typeof v !== 'object' || Object.getOwnPropertySymbols(v).length || ancestors.has(v)) invalid();
    const array = Array.isArray(v), proto = Object.getPrototypeOf(v);
    if (proto !== (array ? Array.prototype : Object.prototype) && !(proto === null && !array)) invalid();
    const descriptors = Object.getOwnPropertyDescriptors(v); ancestors.add(v);
    if (array) {
      const length = descriptors.length;
      if (!length || !('value' in length) || !Number.isSafeInteger(length.value) || length.value > REVIEWED_RUNS_MAX * REVIEWED_ATTEMPTS_MAX
        || Object.keys(descriptors).length !== length.value + 1) invalid();
      const result: unknown[] = [];
      for (let i = 0; i < length.value; i++) {
        const d = descriptors[String(i)]; if (!d || !('value' in d) || !d.enumerable) invalid();
        result.push(copy(d.value, depth + 1));
      }
      ancestors.delete(v); return result;
    }
    const result: Record<string, unknown> = {};
    for (const [key, d] of Object.entries(descriptors)) {
      textBytes += Buffer.byteLength(key); if (textBytes > REVIEWED_FILE_MAX_BYTES || !d.enumerable || !('value' in d)
        || ['__proto__', 'constructor', 'prototype', 'toJSON'].includes(key)) invalid();
      Object.defineProperty(result, key, { value: copy(d.value, depth + 1), enumerable: true, writable: true, configurable: true });
    }
    ancestors.delete(v); return result;
  }
  const result = copy(raw, 0);
  if (Buffer.byteLength(JSON.stringify(result)) > REVIEWED_FILE_MAX_BYTES) invalid(); return result;
}
export function captureReviewedSelection(raw: unknown): ReviewedSelection {
  try {
    const v = fields(raw, ['policyId', 'revisionToken', 'expiresAtMs']);
    if (v.policyId !== CLOSED_SELECTED_POLICY_ID) invalid();
    return Object.freeze({ policyId: CLOSED_SELECTED_POLICY_ID, revisionToken: id(v.revisionToken), expiresAtMs: time(v.expiresAtMs) });
  } catch { return invalid(); }
}
export function captureReviewedDelivery(raw: unknown): ReviewedDelivery {
  try {
    const v = fields(raw, ['policyId', 'revisionToken', 'deliveryId', 'reviewSha256', 'ceremonyExpiresAtMs']);
    if (v.policyId !== CLOSED_SELECTED_POLICY_ID) invalid();
    return Object.freeze({ policyId: CLOSED_SELECTED_POLICY_ID, revisionToken: id(v.revisionToken), deliveryId: id(v.deliveryId),
      reviewSha256: hex(v.reviewSha256), ceremonyExpiresAtMs: time(v.ceremonyExpiresAtMs) });
  } catch { return invalid(); }
}
function parseCurrent(raw: unknown): CurrentSelectedReview {
  const v = fields(raw, ['mode', 'challengeId', 'policyId', 'revisionToken', 'deliveryId', 'reviewSha256', 'ceremonyExpiresAtMs']);
  if (v.mode !== 'shared-passkey' && v.mode !== 'separate-reviewed-passkey') invalid();
  return Object.freeze({ ...captureReviewedDelivery(Object.fromEntries(['policyId', 'revisionToken', 'deliveryId', 'reviewSha256', 'ceremonyExpiresAtMs'].map(k => [k, v[k]]))),
    mode: v.mode, challengeId: id(v.challengeId) });
}
const runKeys = ['activityId', 'projectionSha256', 'bindingSha256', 'manifestSha256', 'runId', 'installationId',
  'familyEpoch', 'bootId', 'childKey', 'deviceId', 'status', 'createdAtMs', 'expiresAtMs', 'parentAuthorityId',
  'parentDeviceId', 'approvedAtMs', 'startedAtMs', 'proposedAtMs', 'proposalSha256', 'claimId', 'claimIssuedAtMs',
  'claimExpiresAtMs', 'terminalAtMs', 'approvalMode', 'approvalChallengeId', 'approvalCredentialIdSha256',
  'contextRef', 'authEpoch', 'authGeneration', 'selection', 'selectedReview', 'grantDeadlineMs'] as const;
const terminal = (status: string) => ['stopped', 'revoked', 'expired'].includes(status);
function parseRun(raw: unknown, installationId: string, clockMs: number): ReviewedChildRunSnapshot {
  const v = fields(raw, runKeys), binding = parseChildRunBinding(Object.fromEntries(['activityId', 'projectionSha256', 'bindingSha256', 'manifestSha256'].map(k => [k, v[k]])));
  if (typeof v.status !== 'string' || !['prepared', 'approved', 'running', 'proposed', 'claimed', 'stopped', 'revoked', 'expired'].includes(v.status)
    || (v.approvalMode !== null && v.approvalMode !== 'shared-passkey' && v.approvalMode !== 'separate-reviewed-passkey')) invalid();
  const r: ReviewedChildRunSnapshot = { ...binding, runId: id(v.runId), installationId: id(v.installationId), familyEpoch: hex(v.familyEpoch), bootId: hex(v.bootId),
    childKey: child(v.childKey), deviceId: device(v.deviceId), status: v.status as ChildRunStatus, createdAtMs: time(v.createdAtMs), expiresAtMs: time(v.expiresAtMs),
    parentAuthorityId: maybeHex(v.parentAuthorityId), parentDeviceId: v.parentDeviceId === null ? null : device(v.parentDeviceId),
    approvedAtMs: maybeTime(v.approvedAtMs), startedAtMs: maybeTime(v.startedAtMs), proposedAtMs: maybeTime(v.proposedAtMs),
    proposalSha256: maybeHex(v.proposalSha256), claimId: maybeId(v.claimId), claimIssuedAtMs: maybeTime(v.claimIssuedAtMs), claimExpiresAtMs: maybeTime(v.claimExpiresAtMs),
    terminalAtMs: maybeTime(v.terminalAtMs), approvalMode: v.approvalMode, approvalChallengeId: maybeId(v.approvalChallengeId),
    approvalCredentialIdSha256: maybeHex(v.approvalCredentialIdSha256), contextRef: maybeHex(v.contextRef), authEpoch: maybeTime(v.authEpoch),
    authGeneration: maybeHex(v.authGeneration), selection: captureReviewedSelection(v.selection), selectedReview: v.selectedReview === null ? null : parseCurrent(v.selectedReview),
    grantDeadlineMs: maybeTime(v.grantDeadlineMs) };
  const approved = r.approvedAtMs !== null, started = r.startedAtMs !== null, proposed = r.proposedAtMs !== null, claimed = r.claimIssuedAtMs !== null;
  if (r.installationId !== installationId || r.createdAtMs > clockMs || r.expiresAtMs <= r.createdAtMs
    || r.selection.expiresAtMs <= r.createdAtMs || r.selection.expiresAtMs - r.createdAtMs > REVIEWED_SELECTION_MAX_MS || r.expiresAtMs > r.selection.expiresAtMs
    || [r.approvedAtMs, r.startedAtMs, r.proposedAtMs, r.claimIssuedAtMs, r.terminalAtMs].some(t => t !== null && (t < r.createdAtMs || t > clockMs))
    || approved !== (r.approvalMode !== null) || approved !== (r.parentAuthorityId !== null) || approved !== (r.parentDeviceId !== null)
    || approved !== (r.approvalChallengeId !== null) || approved !== (r.approvalCredentialIdSha256 !== null)
    || approved !== (r.contextRef !== null) || approved !== (r.authEpoch !== null) || approved !== (r.authGeneration !== null)
    || approved !== (r.grantDeadlineMs !== null)
    || (approved && (!r.selectedReview || r.approvalMode !== r.selectedReview.mode || r.approvalChallengeId !== r.selectedReview.challengeId
      || r.grantDeadlineMs !== r.expiresAtMs || r.approvedAtMs! >= r.expiresAtMs || r.expiresAtMs > r.approvedAtMs! + CHILD_APPROVAL_MAX_MS))
    || (r.approvalMode === 'shared-passkey' && r.parentDeviceId !== r.deviceId)
    || (r.approvalMode === 'separate-reviewed-passkey' && r.parentDeviceId === r.deviceId)
    || (r.selectedReview && (r.selectedReview.policyId !== r.selection.policyId || r.selectedReview.revisionToken !== r.selection.revisionToken
      || r.selectedReview.ceremonyExpiresAtMs > r.selection.expiresAtMs || r.selectedReview.ceremonyExpiresAtMs <= r.createdAtMs))
    || (started && (!approved || r.startedAtMs! < r.approvedAtMs! || r.startedAtMs! >= r.expiresAtMs))
    || proposed !== (r.proposalSha256 !== null) || (proposed && (!started || r.proposedAtMs! < r.startedAtMs! || r.proposedAtMs! >= r.expiresAtMs))
    || claimed !== (r.claimId !== null) || claimed !== (r.claimExpiresAtMs !== null)
    || (claimed && (!proposed || r.claimIssuedAtMs! < r.proposedAtMs! || r.claimExpiresAtMs! <= r.claimIssuedAtMs!
      || r.claimExpiresAtMs! > r.expiresAtMs || r.claimExpiresAtMs! - r.claimIssuedAtMs! > CHILD_CLAIM_MAX_MS))
    || (r.status === 'prepared' && approved) || (r.status === 'approved' && (!approved || started))
    || (r.status === 'running' && (!started || proposed)) || (r.status === 'proposed' && (!proposed || claimed))
    || (r.status === 'claimed' && !claimed) || terminal(r.status) !== (r.terminalAtMs !== null)
    || (r.terminalAtMs !== null && [r.approvedAtMs, r.startedAtMs, r.proposedAtMs, r.claimIssuedAtMs].some(t => t !== null && t > r.terminalAtMs!))) invalid();
  return r;
}
function sameBinding(a: ChildRunBinding, b: ChildRunBinding) {
  return ['activityId', 'projectionSha256', 'bindingSha256', 'manifestSha256'].every(k => a[k as keyof ChildRunBinding] === b[k as keyof ChildRunBinding]);
}
/** Validated private copy, deliberately mutable for the single serialized IO kernel. */
export function parseStoredReviewedRuns(raw: unknown): StoredReviewedRuns {
  try {
    const v = fields(capture(raw), ['version', 'installationId', 'familyEpoch', 'bootId', 'keyId', 'clockMs', 'runs', 'challenges', 'separateReviewChallenges']);
    if (v.version !== 3 || !Array.isArray(v.runs) || v.runs.length > REVIEWED_RUNS_MAX || !Array.isArray(v.challenges)
      || !Array.isArray(v.separateReviewChallenges) || v.challenges.length + v.separateReviewChallenges.length > REVIEWED_RUNS_MAX * REVIEWED_ATTEMPTS_MAX) invalid();
    const installationId = id(v.installationId), familyEpoch = hex(v.familyEpoch), bootId = hex(v.bootId), keyId = hex(v.keyId), clockMs = time(v.clockMs);
    const runs = v.runs.map(r => parseRun(r, installationId, clockMs)), runMap = new Map(runs.map(r => [r.runId, r]));
    if (runMap.size !== runs.length || runs.some(r => !terminal(r.status) && (r.familyEpoch !== familyEpoch || r.bootId !== bootId))) invalid();
    const challenges = v.challenges.map(parseSharedApprovalChallenge), separateReviewChallenges = v.separateReviewChallenges.map(parseSeparateReviewChallenge);
    const ids = new Set<string>(), nonces = new Set<string>(), sharedAuthorities = new Set<string>(), count = new Map<string, number>(), active = new Set<string>();
    for (const [mode, list] of [['shared-passkey', challenges], ['separate-reviewed-passkey', separateReviewChallenges]] as const) {
      for (const c of list) {
        const r = runMap.get(c.runId), attempts = (count.get(c.runId) ?? 0) + 1;
        if (!r || ids.has(c.challengeId) || nonces.has(c.challenge) || attempts > REVIEWED_ATTEMPTS_MAX
          || c.installationId !== r.installationId || c.familyEpoch !== r.familyEpoch || c.bootId !== r.bootId
          || c.deviceId !== r.deviceId || c.childKey !== r.childKey || !sameBinding(c, r) || c.createdAtMs < r.createdAtMs || c.createdAtMs > clockMs
          || c.expiresAtMs > r.selection.expiresAtMs || (c.consumedAtMs !== null && c.consumedAtMs > clockMs)
          || (terminal(r.status) && c.status !== 'invalidated')) invalid();
        if (mode === 'shared-passkey') { if (sharedAuthorities.has(c.parentAuthorityId)) invalid(); sharedAuthorities.add(c.parentAuthorityId); }
        const current = r.selectedReview?.challengeId === c.challengeId;
        if (c.status !== 'invalidated') {
          if (active.has(r.runId) || !current || r.selectedReview?.mode !== mode || (c.status === 'pending' && r.status !== 'prepared')
            || (c.status === 'consumed' && r.status !== 'prepared' && r.approvalChallengeId !== c.challengeId)) invalid();
          active.add(r.runId);
        }
        if (current) {
          const review = r.selectedReview!;
          if (review.mode !== mode || c.expiresAtMs > review.ceremonyExpiresAtMs
            || review.ceremonyExpiresAtMs - c.createdAtMs > REVIEWED_CEREMONY_MAX_MS) invalid();
          if ('reviewSha256' in c && (c.policyId !== review.policyId || c.revisionToken !== review.revisionToken
            || c.deliveryId !== review.deliveryId || c.reviewSha256 !== review.reviewSha256)) invalid();
        }
        if ('credentialIdSha256' in c && c.credentialIdSha256 !== null
          && (!current || r.approvalMode !== mode || r.approvalCredentialIdSha256 !== c.credentialIdSha256)) invalid();
        ids.add(c.challengeId); nonces.add(c.challenge); count.set(c.runId, attempts);
      }
    }
    for (const r of runs) {
      const c = [...challenges, ...separateReviewChallenges].find(c => c.challengeId === r.selectedReview?.challengeId && c.runId === r.runId);
      if ((count.get(r.runId) ?? 0) !== 0 && !r.selectedReview || (r.selectedReview && !c)) invalid();
      if (r.approvedAtMs !== null) {
        if (!c || c.consumedAtMs === null || c.consumedAtMs > r.approvedAtMs || r.approvedAtMs >= c.expiresAtMs
          || (!terminal(r.status) && c.status !== 'consumed') || r.parentAuthorityId !== c.parentAuthorityId
          || r.contextRef !== c.contextRef || r.authEpoch !== c.authEpoch || r.authGeneration !== c.authGeneration
          || ('parentDeviceId' in c && r.parentDeviceId !== c.parentDeviceId)
          || ('credentialIdSha256' in c && r.approvalCredentialIdSha256 !== c.credentialIdSha256)) invalid();
      }
    }
    return { version: 3, installationId, familyEpoch, bootId, keyId, clockMs, runs, challenges, separateReviewChallenges };
  } catch { return invalid(); }
}
