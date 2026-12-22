/**
 * Closed P4-B foundation only. One active store instance per installation/process.
 * No HTTP, provider, environment key, ledger reset or project writer is present.
 * All future auth resolvers and mutations must share the outer lifecycle guard.
 * Disk v2 deliberately REFUSES v1 unchanged: this closed module was never deployed.
 * Any eventual deployed-format migration needs an explicit, separately reviewed plan.
 */
import { createHash, generateKeyPairSync, randomBytes, randomUUID, sign } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { createChildRunFileIo, ChildRunStoreError, type ChildRunStoreCode } from './child-run-file-io';
import {
  CHILD_APPROVAL_MAX_MS, CHILD_CLAIM_MAX_MS, CHILD_AUTHORITY_FRESHNESS_MS,
  childDigest, childMetadata, childOpaqueId, childTime, parseChildClaimPayload, parseChildRunBinding,
  readChildRunActor, readChildRunActors,
  type ChildApplicationPermit, type ChildAuthority, type ChildClaimTrust, type ChildRunActor,
  type ChildRunActors, type ChildRunBinding, type ParentAuthority,
} from './child-authorization';
import { readParentApprovalContextEvidence, type ParentApprovalContextEvidence } from '../agent/auth-safety';
import {
  SHARED_APPROVAL_ATTEMPTS_MAX, SHARED_APPROVAL_MAX_MS, isChildRunParentAuthority,
  parseSharedApprovalChallenge, readChildRunParentAuthority, readFreshParentApproval,
  sameSharedScope, sharedScope, takeFreshParentApproval,
  type ChildRunParentAuthority, type FreshParentApproval,
  type SharedApprovalChallenge, type SharedApprovalScope,
} from './child-shared-authorization';
import { captureReviewedSelection, captureReviewedDelivery, parseStoredReviewedRuns, REVIEWED_SELECTION_MAX_MS,
  REVIEWED_ATTEMPTS_MAX, type ReviewedSelection, type ReviewedDelivery, type ReviewedChildRunSnapshot,
  type CurrentSelectedReview, type ConsumedSeparateReviewChallenge } from './child-reviewed-run-schema';
import { PARENT_REVIEW_SCOPE_KEYS, parseParentReviewScope, parseSeparateReviewChallenge, readParentReviewContextEvidence,
  type ParentReviewScope, type ParentReviewContextEvidence, type SeparateReviewChallenge } from '../agent/parent-review-passkey';
import { readReviewedRunParentAuthority, readFreshSeparateReviewApproval, takeFreshSeparateReviewApproval,
  type ReviewedRunParentAuthority, type FreshSeparateReviewApproval } from './child-reviewed-authorization';
import type { UnbrandedReviewedChildRunStore } from './child-reviewed-run-store';

export const CHILD_RUNS_FILENAME = 'child-runs.json';
export const CHILD_RUNS_LOCK_FILENAME = '.child-runs.lock';
export const CHILD_RUNS_MAX = 256;
const MAX_FILE_BYTES = 1024 * 1024;
export type ChildRunStatus = 'prepared' | 'approved' | 'running' | 'proposed' | 'claimed' | 'stopped' | 'revoked' | 'expired';
export { ChildRunStoreError, type ChildRunStoreCode } from './child-run-file-io';
const fail = (code: ChildRunStoreCode): never => { throw new ChildRunStoreError(code); };
const digest = (bytes: string | Buffer) => createHash('sha256').update(bytes).digest('hex');
const nonce = () => randomBytes(32).toString('hex');
const errno = (error: unknown, code: string) => (error as NodeJS.ErrnoException)?.code === code;
const statuses: readonly string[] = ['prepared', 'approved', 'running', 'proposed', 'claimed', 'stopped', 'revoked', 'expired'];

/** Metadata returned to trusted server code; not an HTTP response schema. */
export interface ChildRunSnapshot extends ChildRunBinding {
  runId: string; installationId: string; familyEpoch: string; bootId: string;
  childKey: string; deviceId: string; status: ChildRunStatus;
  createdAtMs: number; expiresAtMs: number;
  parentAuthorityId: string | null; parentDeviceId: string | null; approvedAtMs: number | null;
  approvalMode: 'separate-parent-device' | 'shared-passkey' | null;
  approvalChallengeId: string | null; approvalCredentialIdSha256: string | null;
  contextRef: string | null; authEpoch: number | null; authGeneration: string | null;
  startedAtMs: number | null; proposedAtMs: number | null; proposalSha256: string | null;
  claimId: string | null; claimIssuedAtMs: number | null; claimExpiresAtMs: number | null;
  terminalAtMs: number | null;
}
interface StoredRuns {
  version: 2; installationId: string; familyEpoch: string; bootId: string; keyId: string;
  clockMs: number; runs: ChildRunSnapshot[]; challenges: SharedApprovalChallenge[];
}
const runKeys = ['activityId', 'projectionSha256', 'bindingSha256', 'manifestSha256', 'runId', 'installationId',
  'familyEpoch', 'bootId', 'childKey', 'deviceId', 'status', 'createdAtMs', 'expiresAtMs', 'parentAuthorityId',
  'parentDeviceId', 'approvedAtMs', 'startedAtMs', 'proposedAtMs', 'proposalSha256', 'claimId', 'claimIssuedAtMs',
  'claimExpiresAtMs', 'terminalAtMs', 'approvalMode', 'approvalChallengeId', 'approvalCredentialIdSha256',
  'contextRef', 'authEpoch', 'authGeneration'] as const;
const optionalTime = (v: unknown): v is number | null => v === null || childTime(v);
const isDevice = (v: unknown): v is string => typeof v === 'string' && /^app-[a-f0-9]{10}$/.test(v);
const isChild = (v: unknown): v is string => typeof v === 'string' && /^[a-z0-9-]{1,40}$/.test(v);

function parseStored(raw: unknown): StoredRuns {
  try {
    const v = childMetadata(raw, ['version', 'installationId', 'familyEpoch', 'bootId', 'keyId', 'clockMs', 'runs', 'challenges']);
    if (v.version !== 2 || !childOpaqueId(v.installationId) || !childDigest(v.familyEpoch)
      || !childDigest(v.bootId) || !childDigest(v.keyId) || !childTime(v.clockMs)
      || !Array.isArray(v.runs) || v.runs.length > CHILD_RUNS_MAX || !Array.isArray(v.challenges)
      || v.challenges.length > CHILD_RUNS_MAX * SHARED_APPROVAL_ATTEMPTS_MAX) return fail('corrupt');
    const installation = v.installationId, familyEpoch = v.familyEpoch, bootId = v.bootId;
    const storedKeyId = v.keyId, clockMs = v.clockMs;
    const ids = new Set<string>();
    const runs = v.runs.map(rawRun => {
      const r = childMetadata(rawRun, runKeys);
      parseChildRunBinding({ activityId: r.activityId, projectionSha256: r.projectionSha256,
        bindingSha256: r.bindingSha256, manifestSha256: r.manifestSha256 });
      if (!childOpaqueId(r.runId) || ids.has(r.runId) || r.installationId !== installation
        || !childDigest(r.familyEpoch) || !childDigest(r.bootId) || !isChild(r.childKey) || !isDevice(r.deviceId)
        || typeof r.status !== 'string' || !statuses.includes(r.status)
        || !childTime(r.createdAtMs) || !childTime(r.expiresAtMs) || r.expiresAtMs <= r.createdAtMs
        || r.createdAtMs > clockMs || !optionalTime(r.approvedAtMs) || !optionalTime(r.startedAtMs)
        || !optionalTime(r.proposedAtMs) || !optionalTime(r.claimIssuedAtMs) || !optionalTime(r.claimExpiresAtMs)
        || !optionalTime(r.terminalAtMs)) return fail('corrupt');
      ids.add(r.runId);
      const approved = r.approvedAtMs !== null, started = r.startedAtMs !== null;
      const proposed = r.proposedAtMs !== null, claimed = r.claimIssuedAtMs !== null;
      const shared = r.approvalMode === 'shared-passkey';
      if ((!approved && r.approvalMode !== null) || (approved && (typeof r.approvalMode !== 'string'
          || !['shared-passkey', 'separate-parent-device'].includes(r.approvalMode)))
        || (shared && (!childOpaqueId(r.approvalChallengeId) || !childDigest(r.approvalCredentialIdSha256)
          || !childDigest(r.contextRef) || !childTime(r.authEpoch) || !childDigest(r.authGeneration) || r.parentDeviceId !== r.deviceId))
        || (!shared && [r.approvalChallengeId, r.approvalCredentialIdSha256, r.contextRef, r.authEpoch, r.authGeneration].some(field => field !== null))
        || (r.approvalMode === 'separate-parent-device' && r.parentDeviceId === r.deviceId)) return fail('corrupt');
      if (approved !== (r.parentAuthorityId !== null) || approved !== (r.parentDeviceId !== null)
        || (approved && (!childDigest(r.parentAuthorityId) || !isDevice(r.parentDeviceId)
          || r.approvedAtMs! < r.createdAtMs || r.expiresAtMs > r.approvedAtMs! + CHILD_APPROVAL_MAX_MS))
        || (!approved && r.expiresAtMs > r.createdAtMs + CHILD_APPROVAL_MAX_MS)
        || (started && (!approved || r.startedAtMs! < r.approvedAtMs!))
        || proposed !== (r.proposalSha256 !== null) || (proposed && (!started || !childDigest(r.proposalSha256) || r.proposedAtMs! < r.startedAtMs!))
        || claimed !== (r.claimId !== null) || claimed !== (r.claimExpiresAtMs !== null)
        || (claimed && (!proposed || !childOpaqueId(r.claimId) || r.claimIssuedAtMs! < r.proposedAtMs!
          || r.claimExpiresAtMs! <= r.claimIssuedAtMs! || r.claimExpiresAtMs! > r.expiresAtMs
          || r.claimExpiresAtMs! - r.claimIssuedAtMs! > CHILD_CLAIM_MAX_MS))
        || [r.approvedAtMs, r.startedAtMs, r.proposedAtMs, r.claimIssuedAtMs, r.terminalAtMs]
          .some(time => time !== null && time > clockMs)
        || (r.status === 'prepared' && approved) || (r.status === 'approved' && (!approved || started))
        || (r.status === 'running' && (!started || proposed)) || (r.status === 'proposed' && (!proposed || claimed))
        || (r.status === 'claimed' && !claimed)
        || (['stopped', 'revoked', 'expired'].includes(r.status) !== (r.terminalAtMs !== null))) return fail('corrupt');
      return r as unknown as ChildRunSnapshot;
    });
    const challengeIds = new Set<string>(), nonces = new Set<string>(), authorityIds = new Set<string>();
    const attempts = new Map<string, number>(), active = new Set<string>();
    const challenges = v.challenges.map(rawChallenge => {
      const challenge = parseSharedApprovalChallenge(rawChallenge);
      const run = runs.find(item => item.runId === challenge.runId);
      const count = (attempts.get(challenge.runId) ?? 0) + 1;
      if (!run || challengeIds.has(challenge.challengeId) || nonces.has(challenge.challenge)
        || authorityIds.has(challenge.parentAuthorityId) || count > SHARED_APPROVAL_ATTEMPTS_MAX
        || challenge.installationId !== run.installationId || challenge.familyEpoch !== run.familyEpoch || challenge.bootId !== run.bootId
        || challenge.deviceId !== run.deviceId || challenge.childKey !== run.childKey
        || challenge.activityId !== run.activityId || challenge.projectionSha256 !== run.projectionSha256
        || challenge.bindingSha256 !== run.bindingSha256 || challenge.manifestSha256 !== run.manifestSha256
        || challenge.createdAtMs < run.createdAtMs || challenge.createdAtMs > clockMs
        || (challenge.consumedAtMs !== null && challenge.consumedAtMs > clockMs)
        || (challenge.status !== 'invalidated' && active.has(run.runId))
        || (challenge.status === 'pending' && run.status !== 'prepared')
        || (challenge.status === 'consumed' && run.status !== 'prepared'
          && (run.approvalMode !== 'shared-passkey' || run.approvalChallengeId !== challenge.challengeId))
        || (['stopped', 'revoked', 'expired'].includes(run.status) && challenge.status !== 'invalidated')) return fail('corrupt');
      challengeIds.add(challenge.challengeId); nonces.add(challenge.challenge); authorityIds.add(challenge.parentAuthorityId);
      attempts.set(run.runId, count); if (challenge.status !== 'invalidated') active.add(run.runId);
      return challenge;
    });
    for (const run of runs) if (run.approvalMode === 'shared-passkey') {
      const challenge = challenges.find(item => item.challengeId === run.approvalChallengeId);
      if (!challenge || !sameSharedScope(challenge, runScope(run)) || challenge.consumedAtMs === null
        || challenge.consumedAtMs > run.approvedAtMs! || run.approvedAtMs! >= challenge.expiresAtMs
        || (!['stopped', 'revoked', 'expired'].includes(run.status) && challenge.status !== 'consumed')) return fail('corrupt');
    }
    return { version: 2, installationId: installation, familyEpoch,
      bootId, keyId: storedKeyId, clockMs, runs, challenges };
  } catch { return fail('corrupt'); }
}

declare const executionBrand: unique symbol;
export interface ChildExecutionPermit { readonly runId: string; readonly [executionBrand]: true }
declare const consumedBrand: unique symbol;
export interface ConsumedSharedChallenge { readonly kind: 'consumed-shared-challenge'; readonly [consumedBrand]: true }
type RunActor = ChildRunActor | ChildRunParentAuthority | ReviewedRunParentAuthority;
type RunActors = { readonly child: ChildAuthority; readonly parent: ParentAuthority | ChildRunParentAuthority | ReviewedRunParentAuthority };
type CoreRun = Omit<ChildRunSnapshot, 'approvalMode'> & {
  approvalMode: ChildRunSnapshot['approvalMode'] | 'separate-reviewed-passkey';
  selection?: ReviewedSelection; selectedReview?: CurrentSelectedReview | null; grantDeadlineMs?: number | null;
};
type CoreStored = Omit<StoredRuns, 'version' | 'runs'> & { version: 2 | 3; runs: CoreRun[]; separateReviewChallenges?: SeparateReviewChallenge[] };
function runScope(run: CoreRun): SharedApprovalScope {
  if (run.approvalMode !== 'shared-passkey' || run.parentAuthorityId === null || run.contextRef === null
    || run.authEpoch === null || run.authGeneration === null) return fail('scope');
  return sharedScope({ ...run, parentAuthorityId: run.parentAuthorityId, contextRef: run.contextRef,
    authEpoch: run.authEpoch, authGeneration: run.authGeneration });
}
function reviewedScope(run: CoreRun): ParentReviewScope {
  const review = run.selectedReview;
  if (run.approvalMode !== 'separate-reviewed-passkey' || !review || run.parentAuthorityId === null
    || run.parentDeviceId === null || run.contextRef === null || run.authEpoch === null || run.authGeneration === null) return fail('scope');
  return parseParentReviewScope({ activityId: run.activityId, projectionSha256: run.projectionSha256,
    bindingSha256: run.bindingSha256, manifestSha256: run.manifestSha256, installationId: run.installationId,
    familyEpoch: run.familyEpoch, bootId: run.bootId, runId: run.runId, deviceId: run.deviceId, childKey: run.childKey,
    parentAuthorityId: run.parentAuthorityId, parentDeviceId: run.parentDeviceId, contextRef: run.contextRef,
    authEpoch: run.authEpoch, authGeneration: run.authGeneration, policyId: review.policyId,
    revisionToken: review.revisionToken, deliveryId: review.deliveryId, reviewSha256: review.reviewSha256 });
}
interface ChildRunFileOptions { directory: string; installationId: string; now?: () => number }
function createChildRunInstallation(options: ChildRunFileOptions, edition: 2 | 3 = 2) {
  if (!options.directory || typeof options.directory !== 'string' || !childOpaqueId(options.installationId)) return fail('invalid-input');
  const directory = path.resolve(options.directory), installationId = options.installationId;
  const io = createChildRunFileIo<CoreStored>({ directory, installationId, filename: CHILD_RUNS_FILENAME,
    lockFilename: CHILD_RUNS_LOCK_FILENAME, temporaryPrefix: '.child-runs-', maximumBytes: MAX_FILE_BYTES,
    strict: edition === 3, parse: raw => parseFile(raw), readKeyId: () => keyId, now: () => clock() });
  const { state: ioState, now, syncDirectory, readStored, locked, serial, afterCommit } = io;
  const clock = options.now ?? Date.now;
  const signing = generateKeyPairSync('ed25519');
  const publicKey = signing.publicKey.export({ format: 'der', type: 'spki' });
  const publicKeySpki = publicKey.toString('base64url'), keyId = digest(publicKey);
  const executions = new WeakMap<object, { runId: string; familyEpoch: string; bootId: string }>();
  const consumed = new WeakMap<object, { challenge: SharedApprovalChallenge; context: ParentApprovalContextEvidence; verifiedAtMs: number }>();
  const consumedReviews = new WeakMap<object, { challenge: SeparateReviewChallenge; context: ParentReviewContextEvidence;
    review: CurrentSelectedReview; verifiedAtMs: number }>();
  const consumedSharedReviews = new WeakMap<object, CurrentSelectedReview>();
  const parseFile = (raw: unknown): CoreStored => {
    try { return edition === 3 ? parseStoredReviewedRuns(raw) : parseStored(raw); }
    catch { return fail('corrupt'); }
  };
  const copy = (run: CoreRun): CoreRun => structuredClone(run);
  function scope(actor: ChildRunActor, data: CoreStored, time: number) {
    const checked = readChildRunActor(actor, time);
    if (checked.installationId !== installationId || checked.familyEpoch !== data.familyEpoch) return fail('scope');
    return checked;
  }
  function find(data: CoreStored, runId: string, actor: RunActor, time: number) {
    if (!childOpaqueId(runId)) return fail('invalid-input');
    const run = data.runs.find(item => item.runId === runId && item.familyEpoch === data.familyEpoch && item.bootId === data.bootId);
    if (isChildRunParentAuthority(actor)) {
      if (!run) return fail('not-found');
      const checked = readChildRunParentAuthority(actor, runScope(run), time);
      if (checked.credentialIdSha256 !== run.approvalCredentialIdSha256) return fail('scope');
      return run;
    }
    if (edition === 3 && run?.approvalMode === 'separate-reviewed-passkey') {
      try {
        const parent = readReviewedRunParentAuthority(actor, reviewedScope(run), time);
        if (parent.credentialIdSha256 !== run.approvalCredentialIdSha256) return fail('scope'); return run;
      } catch { /* A real child or general admin is checked by its own reader below. */ }
    }
    const checked = scope(actor as ChildRunActor, data, time);
    if (!run || (checked.kind === 'child' && (run.childKey !== checked.childKey || run.deviceId !== checked.deviceId))) return fail('not-found');
    return run;
  }
  function actors(data: CoreStored, run: CoreRun, proofs: RunActors, time: number) {
    if (isChildRunParentAuthority(proofs.parent)) {
      const child = scope(proofs.child, data, time);
      if (child.kind !== 'child' || child.deviceId !== run.deviceId || child.childKey !== run.childKey) return fail('scope');
      const parent = readChildRunParentAuthority(proofs.parent, runScope(run), time);
      if (parent.credentialIdSha256 !== run.approvalCredentialIdSha256) return fail('scope');
      return { child, parent };
    }
    if (edition === 3 && run.approvalMode === 'separate-reviewed-passkey') {
      const child = scope(proofs.child, data, time);
      if (child.kind !== 'child' || child.deviceId !== run.deviceId || child.childKey !== run.childKey) return fail('scope');
      const parent = readReviewedRunParentAuthority(proofs.parent, reviewedScope(run), time);
      if (parent.credentialIdSha256 !== run.approvalCredentialIdSha256) return fail('scope'); return { child, parent };
    }
    // General administrative proofs never adopt a shared grant, even with matching strings.
    if (run.approvalMode !== 'separate-parent-device') return fail('scope');
    const checked = readChildRunActors(proofs as ChildRunActors, time);
    find(data, run.runId, checked.child, time); scope(checked.parent, data, time);
    if (run.parentAuthorityId !== checked.parent.authorityId || run.parentDeviceId !== checked.parent.deviceId) return fail('scope');
    return checked;
  }
  function same(run: CoreRun, expected: ChildRunBinding) {
    if (Object.keys(expected).some(key => run[key as keyof ChildRunBinding] !== expected[key as keyof ChildRunBinding])) return fail('altered');
  }
  function expires(data: CoreStored, time: number) {
    let changed = 0;
    for (const run of data.runs) {
      if (!['stopped', 'revoked', 'expired'].includes(run.status)
        && time >= (run.claimExpiresAtMs ?? run.expiresAtMs)) {
        run.status = 'expired'; run.terminalAtMs = time; invalidateChallenges(data, run.runId); changed++;
      }
    }
    for (let i = 0; i < data.challenges.length; i++) {
      const challenge = data.challenges[i];
      if (challenge.status !== 'invalidated' && time >= challenge.expiresAtMs
        && data.runs.find(run => run.runId === challenge.runId)?.status === 'prepared') {
        data.challenges[i] = { ...challenge, status: 'invalidated' }; changed++;
      }
    }
    for (let i = 0; i < (data.separateReviewChallenges?.length ?? 0); i++) {
      const challenge = data.separateReviewChallenges![i];
      if (challenge.status !== 'invalidated' && time >= challenge.expiresAtMs
        && data.runs.find(run => run.runId === challenge.runId)?.status === 'prepared') {
        data.separateReviewChallenges![i] = { ...challenge, status: 'invalidated' }; changed++;
      }
    }
    return changed;
  }
  /** Admission-only v3 housekeeping; selection expiry dominates every claim/nonce.
   * Keep every attempt of each retained run, including invalidated tombstones. */
  function compactReviewedRuns(data: CoreStored, time: number) {
    if (edition !== 3) return;
    const separateReviewChallenges = data.separateReviewChallenges;
    if (!separateReviewChallenges) return fail('corrupt');
    const removed = new Set<string>();
    for (const run of data.runs) {
      const selection = run.selection;
      if (!selection) return fail('corrupt');
      if (['stopped', 'revoked', 'expired'].includes(run.status) && time >= selection.expiresAtMs) removed.add(run.runId);
    }
    if (!removed.size) return;
    data.runs = data.runs.filter(run => !removed.has(run.runId));
    data.challenges = data.challenges.filter(challenge => !removed.has(challenge.runId));
    data.separateReviewChallenges = separateReviewChallenges.filter(challenge => !removed.has(challenge.runId));
  }
  function invalidateChallenges(data: CoreStored, runId?: string) {
    data.challenges = data.challenges.map(challenge => (runId === undefined || challenge.runId === runId)
      && challenge.status !== 'invalidated' ? { ...challenge, status: 'invalidated' as const } : challenge);
    if (data.separateReviewChallenges) data.separateReviewChallenges = data.separateReviewChallenges.map(challenge => (runId === undefined || challenge.runId === runId)
      && challenge.status !== 'invalidated' ? { ...challenge, status: 'invalidated' as const } : challenge);
  }
  function contextView(proof: ParentApprovalContextEvidence, time: number) {
    try { return readParentApprovalContextEvidence(proof, time); } catch { return fail('scope'); }
  }
  function challengeContext(challenge: SharedApprovalChallenge, proof: ParentApprovalContextEvidence, time: number) {
    const view = contextView(proof, time);
    if (view.contextRef !== challenge.contextRef || view.authEpoch !== challenge.authEpoch || view.authGeneration !== challenge.authGeneration
      || view.origin !== challenge.origin || view.rpId !== challenge.rpId || time >= challenge.expiresAtMs) return fail('scope');
    return view;
  }
  function selected(run: CoreRun): ReviewedSelection {
    if (edition !== 3 || !run.selection) return fail('scope'); return run.selection;
  }
  function deliveryFor(run: CoreRun, raw: ReviewedDelivery, time: number) {
    const selection = selected(run), review = captureReviewedDelivery(raw);
    if (review.policyId !== selection.policyId || review.revisionToken !== selection.revisionToken
      || time >= review.ceremonyExpiresAtMs || review.ceremonyExpiresAtMs > selection.expiresAtMs
      || review.ceremonyExpiresAtMs - time > SHARED_APPROVAL_MAX_MS) return fail('scope'); return review;
  }
  function attemptsFor(data: CoreStored, runId: string) {
    return data.challenges.filter(c => c.runId === runId).length + (data.separateReviewChallenges?.filter(c => c.runId === runId).length ?? 0);
  }
  function sameCurrent(run: CoreRun, expected: CurrentSelectedReview) {
    const current = run.selectedReview;
    if (!current || Object.keys(expected).some(key => current[key as keyof CurrentSelectedReview] !== expected[key as keyof CurrentSelectedReview])) return fail('scope');
  }
  function separateContext(proofs: ChildRunActors, context: ParentReviewContextEvidence, review: ParentReviewScope,
    data: CoreStored, run: CoreRun, time: number) {
    const pair = readChildRunActors(proofs, time); scope(pair.child, data, time); scope(pair.parent, data, time);
    const view = separateContextView(context, time);
    if (pair.child.deviceId !== run.deviceId || pair.child.childKey !== run.childKey || pair.child.deviceId === pair.parent.deviceId
      || review.parentAuthorityId !== pair.parent.authorityId || review.parentDeviceId !== pair.parent.deviceId
      || view.parentAuthorityId !== review.parentAuthorityId || view.parentDeviceId !== review.parentDeviceId
      || view.contextRef !== review.contextRef || view.authEpoch !== review.authEpoch || view.authGeneration !== review.authGeneration
      || review.installationId !== run.installationId || review.familyEpoch !== run.familyEpoch || review.bootId !== run.bootId
      || review.runId !== run.runId || review.deviceId !== run.deviceId || review.childKey !== run.childKey) return fail('scope');
    same(run, parseChildRunBinding({ activityId: review.activityId, projectionSha256: review.projectionSha256,
      bindingSha256: review.bindingSha256, manifestSha256: review.manifestSha256 })); return { ...pair, context: view };
  }
  function separateContextView(context: ParentReviewContextEvidence, time: number) {
    try { return readParentReviewContextEvidence(context, time); } catch { return fail('scope'); }
  }
  function absolute(raw: number | undefined) {
    if (raw === undefined) { if (edition === 3) return fail('invalid-input'); return Number.MAX_SAFE_INTEGER; }
    if (!childTime(raw)) return fail('invalid-input'); return raw;
  }
  function timeFor(data: CoreStored) { const time = now(); data.clockMs = time; return time; }
  function ttl(raw: number, max: number) { if (!Number.isSafeInteger(raw) || raw < 1 || raw > max) return fail('invalid-input'); return raw; }
  function captureActors(raw: RunActors): RunActors {
    const pair = childMetadata(raw, ['child', 'parent']);
    return Object.freeze({ child: pair.child as ChildAuthority, parent: pair.parent as RunActors['parent'] });
  }
  const currentTrust = (): ChildClaimTrust => {
    if (ioState.closed || (edition === 3 && ioState.closing)) return fail('closed'); if (!ioState.ready || !ioState.current) return fail('not-initialized'); if (ioState.poisoned) return fail('storage');
    return Object.freeze({ installationId, familyEpoch: ioState.current.familyEpoch, bootId: ioState.current.bootId, keyId, publicKeySpki });
  };

  async function commitFamilyReset(data: CoreStored, save: (data: CoreStored) => Promise<void>) {
    data.familyEpoch = nonce(); data.runs = []; data.challenges = []; if (edition === 3) data.separateReviewChallenges = []; await save(data);
    ioState.current = { familyEpoch: data.familyEpoch, bootId: data.bootId };
    return edition === 3 ? afterCommit(() => { now(); return currentTrust(); }) : currentTrust();
  }
  const runs = {
    /** Startup only; never initialize in a request handler or reset a ledger here. */
    initialize(): Promise<ChildClaimTrust> {
      return serial(async () => {
        try { await mkdir(directory, { mode: 0o700 }); await syncDirectory(path.dirname(directory)); }
        catch (error) { if (errno(error, 'EEXIST')) return fail('already-initialized'); ioState.poisoned = true; throw new ChildRunStoreError('storage'); }
        return locked(async save => {
          const data: CoreStored = { version: edition, installationId, familyEpoch: nonce(), bootId: nonce(), keyId, clockMs: now(), runs: [], challenges: [],
            ...(edition === 3 ? { separateReviewChallenges: [] } : {}) };
          await save(data); ioState.current = { familyEpoch: data.familyEpoch, bootId: data.bootId }; ioState.ready = true;
          return edition === 3 ? afterCommit(() => { now(); return currentTrust(); }) : currentTrust();
        });
      }, true);
    },
    /** Startup after a real process stop: rotate boot/signing key and revoke old grants. */
    resume(): Promise<ChildClaimTrust> {
      return serial(() => locked(async save => {
        const { data } = await readStored(); const time = timeFor(data);
        for (const run of data.runs) { run.status = 'revoked'; run.terminalAtMs = time; }
        invalidateChallenges(data);
        data.bootId = nonce(); data.keyId = keyId;
        await save(data); ioState.current = { familyEpoch: data.familyEpoch, bootId: data.bootId }; ioState.ready = true;
        return edition === 3 ? afterCommit(() => { now(); return currentTrust(); }) : currentTrust();
      }), true);
    },
    context: currentTrust,
    async prepare(child: ChildAuthority, rawBinding: ChildRunBinding, rawSelection?: ReviewedSelection): Promise<CoreRun> {
      const binding = parseChildRunBinding(rawBinding);
      const selection = edition === 3 ? captureReviewedSelection(rawSelection) : undefined;
      return serial(() => locked(async save => {
        const { data } = await readStored(); const time = timeFor(data), actor = scope(child, data, time);
        if (actor.kind !== 'child') return fail('scope');
        if (edition === 3) { expires(data, time); compactReviewedRuns(data, time); }
        if (data.runs.length >= CHILD_RUNS_MAX) return fail('full');
        const run: CoreRun = { ...binding, runId: randomUUID(), installationId, familyEpoch: data.familyEpoch,
          bootId: data.bootId, childKey: actor.childKey, deviceId: actor.deviceId, status: 'prepared', createdAtMs: time,
          expiresAtMs: time + CHILD_APPROVAL_MAX_MS, parentAuthorityId: null, parentDeviceId: null, approvedAtMs: null,
          approvalMode: null, approvalChallengeId: null, approvalCredentialIdSha256: null,
          contextRef: null, authEpoch: null, authGeneration: null,
          startedAtMs: null, proposedAtMs: null, proposalSha256: null, claimId: null, claimIssuedAtMs: null,
          claimExpiresAtMs: null, terminalAtMs: null };
        if (selection) {
          const deadline = Math.min(selection.expiresAtMs, time + REVIEWED_SELECTION_MAX_MS, actor.expiresAtMs, run.expiresAtMs);
          if (deadline <= time) return fail('state'); run.selection = { ...selection, expiresAtMs: deadline };
          run.expiresAtMs = deadline; run.selectedReview = null; run.grantDeadlineMs = null;
        }
        data.runs.push(run); await save(data); afterCommit(() => { const after = now(); scope(child, data, after); if (edition === 3 && after >= run.expiresAtMs) return fail('state'); }); return copy(run);
      }));
    },
    async beginSharedApproval(child: ChildAuthority, context: ParentApprovalContextEvidence, runId: string,
      rawExpected: ChildRunBinding, challengeTtlMs = SHARED_APPROVAL_MAX_MS, absoluteDeadlineMs?: number,
      rawReview?: ReviewedDelivery): Promise<SharedApprovalChallenge> {
      const expected = parseChildRunBinding(rawExpected), duration = ttl(challengeTtlMs, SHARED_APPROVAL_MAX_MS);
      // A relative duration captured before queued IO must not outlive a delivery.
      const deadline = absoluteDeadlineMs === undefined ? Number.MAX_SAFE_INTEGER : absoluteDeadlineMs;
      if (!childTime(deadline)) return fail('invalid-input');
      const selectedReview = edition === 3 ? captureReviewedDelivery(rawReview) : undefined;
      return serial(() => locked(async save => {
        const { data } = await readStored(); const time = timeFor(data), run = find(data, runId, child, time);
        const actor = scope(child, data, time), view = contextView(context, time); same(run, expected);
        if (actor.kind !== 'child') return fail('scope');
        if (expires(data, time)) { await save(data); if (edition === 3) { scope(child, data, now()); contextView(context, now()); } }
        if (run.status !== 'prepared') return fail('state');
        if (time >= deadline) return fail('state');
        if ((edition === 3 ? attemptsFor(data, runId) : data.challenges.filter(item => item.runId === runId).length) >= SHARED_APPROVAL_ATTEMPTS_MAX) return fail('full');
        if (selectedReview) deliveryFor(run, selectedReview, now());
        const challengeBytes = randomBytes(32);
        const challenge = parseSharedApprovalChallenge({ version: 1, purpose: 'shared-run-approval-v1',
          challengeId: randomUUID(), challenge: challengeBytes.toString('base64url'), challengeSha256: digest(challengeBytes),
          origin: view.origin, rpId: view.rpId, installationId, familyEpoch: data.familyEpoch, bootId: data.bootId,
          runId, deviceId: run.deviceId, childKey: run.childKey, parentAuthorityId: nonce(), ...expected,
          contextRef: view.contextRef, authEpoch: view.authEpoch, authGeneration: view.authGeneration,
          createdAtMs: time, expiresAtMs: Math.min(time + duration, run.expiresAtMs, actor.expiresAtMs, view.expiresAtMs, deadline,
            selectedReview?.ceremonyExpiresAtMs ?? Number.MAX_SAFE_INTEGER),
          status: 'pending', consumedAtMs: null });
        // A new attempt supersedes even a consumed-but-not-approved old attempt.
        invalidateChallenges(data, runId); data.challenges.push(challenge);
        if (selectedReview) run.selectedReview = { ...selectedReview, mode: 'shared-passkey', challengeId: challenge.challengeId };
        await save(data); afterCommit(() => { scope(child, data, now()); challengeContext(challenge, context, now()); });
        return challenge;
      }));
    },
    async consumeSharedApproval(child: ChildAuthority, context: ParentApprovalContextEvidence, runId: string,
      challengeId: string, rawExpected: ChildRunBinding): Promise<{ challenge: SharedApprovalChallenge; consumed: ConsumedSharedChallenge }> {
      const expected = parseChildRunBinding(rawExpected);
      if (!childOpaqueId(challengeId)) return fail('invalid-input');
      const result = await serial(() => locked(async save => {
        const { data } = await readStored(); const time = timeFor(data), run = find(data, runId, child, time);
        same(run, expected);
        if (scope(child, data, time).kind !== 'child') return fail('scope');
        if (expires(data, time)) { await save(data); if (edition === 3) { scope(child, data, now()); contextView(context, now()); } }
        if (run.status !== 'prepared') return fail('state');
        const index = data.challenges.findIndex(item => item.challengeId === challengeId && item.runId === runId);
        const prior = data.challenges[index];
        if (!prior || prior.status !== 'pending') return fail('state');
        challengeContext(prior, context, time);
        if (edition === 3) challengeContext(prior, context, now());
        const review = edition === 3 ? run.selectedReview : undefined;
        if (edition === 3 && (!review || review.mode !== 'shared-passkey' || review.challengeId !== challengeId)) return fail('scope');
        const challenge = parseSharedApprovalChallenge({ ...prior, status: 'consumed', consumedAtMs: time });
        data.challenges[index] = challenge;
        await save(data); afterCommit(() => { scope(child, data, now()); challengeContext(challenge, context, now()); });
        let legacy: ConsumedSharedChallenge | undefined;
        if (edition === 2) {
          legacy = Object.freeze({ kind: 'consumed-shared-challenge' as const }) as ConsumedSharedChallenge;
          consumed.set(legacy, { challenge, context, verifiedAtMs: time });
        }
        return { challenge, review, verifiedAtMs: time, legacy };
      }));
      if (result.legacy) return Object.freeze({ challenge: result.challenge, consumed: result.legacy });
      // No opaque receipt exists until the durable write AND lock cleanup resolve.
      afterCommit(() => { currentTrust(); readChildRunActor(child, now()); challengeContext(result.challenge, context, now()); });
      const proof = Object.freeze({ kind: 'consumed-shared-challenge' as const }) as ConsumedSharedChallenge;
      consumed.set(proof, { challenge: result.challenge, context, verifiedAtMs: result.verifiedAtMs });
      if (result.review) consumedSharedReviews.set(proof, result.review);
      return Object.freeze({ challenge: result.challenge, consumed: proof });
    },
    async approveShared(child: ChildAuthority, proof: ConsumedSharedChallenge, fresh: FreshParentApproval,
      rawExpected: ChildRunBinding, approvalTtlMs = CHILD_APPROVAL_MAX_MS, absoluteGrantDeadlineMs?: number): Promise<CoreRun> {
      const expected = parseChildRunBinding(rawExpected), duration = ttl(approvalTtlMs, CHILD_APPROVAL_MAX_MS);
      const ceiling = absolute(absoluteGrantDeadlineMs);
      return serial(() => locked(async save => {
        const entry = proof && typeof proof === 'object' ? consumed.get(proof) : undefined;
        if (!entry) return fail('scope');
        const { data } = await readStored(); const time = timeFor(data), run = find(data, entry.challenge.runId, child, time);
        const actor = scope(child, data, time); same(run, expected);
        if (actor.kind !== 'child') return fail('scope');
        const expired = expires(data, time); if (edition === 2 && expired) await save(data);
        if (run.status !== 'prepared') return fail('state');
        if (edition === 3) {
          const review = consumedSharedReviews.get(proof); if (!review) return fail('scope'); sameCurrent(run, review);
          if (time >= review.ceremonyExpiresAtMs || time >= ceiling) return fail('state');
        }
        const challenge = data.challenges.find(item => item.challengeId === entry.challenge.challengeId);
        if (!challenge || challenge.status !== 'consumed' || !sameSharedScope(challenge, entry.challenge)
          || challenge.challengeSha256 !== entry.challenge.challengeSha256 || time < entry.verifiedAtMs
          || time - entry.verifiedAtMs > CHILD_AUTHORITY_FRESHNESS_MS) return fail('scope');
        challengeContext(challenge, entry.context, time);
        const approved = readFreshParentApproval(fresh, time);
        if (!sameSharedScope(approved, challenge) || approved.challengeId !== challenge.challengeId
          || approved.challengeSha256 !== challenge.challengeSha256 || approved.origin !== challenge.origin || approved.rpId !== challenge.rpId) return fail('scope');
        // Both proofs are burned BEFORE the first approval write. Failures never re-arm them.
        if (edition === 2) { takeFreshParentApproval(fresh, time); consumed.delete(proof); }
        else { consumed.delete(proof); consumedSharedReviews.delete(proof); takeFreshParentApproval(fresh, time); }
        run.status = 'approved'; run.approvedAtMs = time; run.parentAuthorityId = challenge.parentAuthorityId;
        run.parentDeviceId = run.deviceId; run.approvalMode = 'shared-passkey'; run.approvalChallengeId = challenge.challengeId;
        run.approvalCredentialIdSha256 = approved.credentialIdSha256; run.contextRef = challenge.contextRef;
        run.authEpoch = challenge.authEpoch; run.authGeneration = challenge.authGeneration;
        run.expiresAtMs = Math.min(run.expiresAtMs, time + duration, actor.expiresAtMs, approved.contextExpiresAtMs, ceiling);
        if (edition === 3) run.grantDeadlineMs = run.expiresAtMs;
        await save(data);
        afterCommit(() => {
          const after = now(); scope(child, data, after); challengeContext(challenge, entry.context, after);
          if (after < approved.verifiedAtMs || after >= approved.expiresAtMs || after - approved.verifiedAtMs > CHILD_AUTHORITY_FRESHNESS_MS) return fail('scope');
          if (edition === 3 && after >= run.expiresAtMs) return fail('state');
        }, true);
        return copy(run);
      }));
    },
    async beginSeparateReview(proofs: ChildRunActors, context: ParentReviewContextEvidence, runId: string,
      rawReview: ParentReviewScope, ceremonyDeadlineMs: number, challengeTtlMs = SHARED_APPROVAL_MAX_MS): Promise<SeparateReviewChallenge> {
      if (edition !== 3) return fail('scope'); proofs = captureActors(proofs) as ChildRunActors;
      const review = parseParentReviewScope(rawReview), deadline = absolute(ceremonyDeadlineMs), duration = ttl(challengeTtlMs, SHARED_APPROVAL_MAX_MS);
      return serial(() => locked(async save => {
        const { data } = await readStored(); const time = timeFor(data), run = find(data, runId, proofs.child, time);
        const checked = separateContext(proofs, context, review, data, run, time);
        const delivery = deliveryFor(run, { policyId: selected(run).policyId, revisionToken: review.revisionToken,
          deliveryId: review.deliveryId, reviewSha256: review.reviewSha256, ceremonyExpiresAtMs: deadline }, time);
        if (review.policyId !== delivery.policyId) return fail('scope');
        if (expires(data, time)) { await save(data); separateContext(proofs, context, review, data, run, now()); }
        if (run.status !== 'prepared' || now() >= deadline) return fail('state');
        if (attemptsFor(data, runId) >= REVIEWED_ATTEMPTS_MAX) return fail('full');
        const bytes = randomBytes(32), challenge = parseSeparateReviewChallenge({ ...review, version: 1, purpose: 'separate-selected-review-v1',
          challengeId: randomUUID(), challenge: bytes.toString('base64url'), challengeSha256: digest(bytes), origin: checked.context.origin,
          rpId: checked.context.rpId, createdAtMs: time, expiresAtMs: Math.min(time + duration, deadline, run.expiresAtMs,
            checked.child.expiresAtMs, checked.parent.expiresAtMs, checked.context.expiresAtMs), status: 'pending', consumedAtMs: null, credentialIdSha256: null });
        invalidateChallenges(data, runId); data.separateReviewChallenges!.push(challenge);
        run.selectedReview = { ...delivery, mode: 'separate-reviewed-passkey', challengeId: challenge.challengeId };
        await save(data); afterCommit(() => { const after = now(); separateContext(proofs, context, review, data, run, after);
          if (after >= challenge.expiresAtMs) return fail('state'); }); return challenge;
      }));
    },
    async consumeSeparateReview(proofs: ChildRunActors, context: ParentReviewContextEvidence, runId: string, challengeId: string,
      rawReview: ParentReviewScope): Promise<{ challenge: SeparateReviewChallenge; consumed: ConsumedSeparateReviewChallenge }> {
      if (edition !== 3) return fail('scope'); proofs = captureActors(proofs) as ChildRunActors;
      const review = parseParentReviewScope(rawReview); if (!childOpaqueId(challengeId)) return fail('invalid-input');
      const result = await serial(() => locked(async save => {
        const { data } = await readStored(); const time = timeFor(data), run = find(data, runId, proofs.child, time);
        separateContext(proofs, context, review, data, run, time);
        if (expires(data, time)) { await save(data); separateContext(proofs, context, review, data, run, now()); }
        if (run.status !== 'prepared') return fail('state');
        const index = data.separateReviewChallenges!.findIndex(c => c.challengeId === challengeId && c.runId === runId), prior = data.separateReviewChallenges![index];
        if (!prior || prior.status !== 'pending' || now() >= prior.expiresAtMs || !run.selectedReview
          || run.selectedReview.mode !== 'separate-reviewed-passkey' || run.selectedReview.challengeId !== challengeId
          || Object.keys(review).some(key => prior[key as keyof ParentReviewScope] !== review[key as keyof ParentReviewScope])) return fail('scope');
        const view = separateContextView(context, time);
        if (view.origin !== prior.origin || view.rpId !== prior.rpId) return fail('scope');
        const challenge = parseSeparateReviewChallenge({ ...prior, status: 'consumed', consumedAtMs: time });
        data.separateReviewChallenges![index] = challenge; await save(data);
        afterCommit(() => { const after = now(); separateContext(proofs, context, review, data, run, after); if (after >= challenge.expiresAtMs) return fail('state'); });
        return { challenge, review: run.selectedReview, verifiedAtMs: time };
      }));
      afterCommit(() => { currentTrust(); const time = now(); readChildRunActors(proofs, time); readParentReviewContextEvidence(context, time);
        if (time >= result.challenge.expiresAtMs) return fail('state'); });
      const receipt = Object.freeze({}) as ConsumedSeparateReviewChallenge;
      consumedReviews.set(receipt, { ...result, context }); return Object.freeze({ challenge: result.challenge, consumed: receipt });
    },
    async approveSeparateReviewed(proofs: ChildRunActors, receipt: ConsumedSeparateReviewChallenge, fresh: FreshSeparateReviewApproval,
      rawExpected: ChildRunBinding, absoluteGrantDeadlineMs: number, approvalTtlMs = CHILD_APPROVAL_MAX_MS): Promise<CoreRun> {
      if (edition !== 3) return fail('scope'); proofs = captureActors(proofs) as ChildRunActors;
      const expected = parseChildRunBinding(rawExpected), ceiling = absolute(absoluteGrantDeadlineMs), duration = ttl(approvalTtlMs, CHILD_APPROVAL_MAX_MS);
      return serial(() => locked(async save => {
        const entry = receipt && typeof receipt === 'object' ? consumedReviews.get(receipt) : undefined; if (!entry) return fail('scope');
        const { data } = await readStored(); const time = timeFor(data), run = find(data, entry.challenge.runId, proofs.child, time);
        const checked = separateContext(proofs, entry.context, entry.challenge, data, run, time); same(run, expected); sameCurrent(run, entry.review);
        expires(data, time); if (run.status !== 'prepared' || time >= ceiling || time >= entry.challenge.expiresAtMs
          || time < entry.verifiedAtMs || time - entry.verifiedAtMs > CHILD_AUTHORITY_FRESHNESS_MS) return fail('state');
        const index = data.separateReviewChallenges!.findIndex(c => c.challengeId === entry.challenge.challengeId), challenge = data.separateReviewChallenges![index];
        if (!challenge || challenge.status !== 'consumed' || challenge.credentialIdSha256 !== null
          || JSON.stringify(challenge) !== JSON.stringify(entry.challenge)) return fail('scope');
        if (checked.context.origin !== challenge.origin || checked.context.rpId !== challenge.rpId) return fail('scope');
        const approved = readFreshSeparateReviewApproval(fresh, time);
        if (PARENT_REVIEW_SCOPE_KEYS.some(key => approved[key] !== challenge[key])
          || approved.challengeId !== challenge.challengeId || approved.challengeSha256 !== challenge.challengeSha256
          || approved.origin !== challenge.origin || approved.rpId !== challenge.rpId) return fail('scope');
        consumedReviews.delete(receipt); takeFreshSeparateReviewApproval(fresh, time);
        run.status = 'approved'; run.approvedAtMs = time; run.parentAuthorityId = challenge.parentAuthorityId; run.parentDeviceId = challenge.parentDeviceId;
        run.approvalMode = 'separate-reviewed-passkey'; run.approvalChallengeId = challenge.challengeId; run.approvalCredentialIdSha256 = approved.credentialIdSha256;
        run.contextRef = challenge.contextRef; run.authEpoch = challenge.authEpoch; run.authGeneration = challenge.authGeneration;
        run.expiresAtMs = Math.min(run.expiresAtMs, selected(run).expiresAtMs, ceiling, time + duration,
          checked.child.expiresAtMs, checked.parent.expiresAtMs, checked.context.expiresAtMs); run.grantDeadlineMs = run.expiresAtMs;
        data.separateReviewChallenges![index] = { ...challenge, credentialIdSha256: approved.credentialIdSha256 };
        await save(data); afterCommit(() => { const after = now(); separateContext(proofs, entry.context, challenge, data, run, after);
          if (after >= approved.expiresAtMs || after >= challenge.expiresAtMs || after >= run.expiresAtMs) return fail('scope'); }); return copy(run);
      }));
    },
    async approve(proofs: ChildRunActors, runId: string, rawExpected: ChildRunBinding, approvalTtlMs = CHILD_APPROVAL_MAX_MS): Promise<CoreRun> {
      if (edition !== 2) return fail('scope');
      const expected = parseChildRunBinding(rawExpected), duration = ttl(approvalTtlMs, CHILD_APPROVAL_MAX_MS);
      proofs = captureActors(proofs) as ChildRunActors;
      return serial(() => locked(async save => {
        const { data } = await readStored(); const time = timeFor(data);
        const run = find(data, runId, proofs.child, time); const checked = readChildRunActors(proofs, time);
        scope(checked.parent, data, time); same(run, expected);
        if (expires(data, time)) await save(data);
        if (run.status !== 'prepared') return fail('state');
        if (checked.parent.deviceId === checked.child.deviceId) return fail('scope');
        invalidateChallenges(data, runId);
        run.status = 'approved'; run.approvedAtMs = time; run.parentAuthorityId = checked.parent.authorityId;
        run.approvalMode = 'separate-parent-device';
        run.parentDeviceId = checked.parent.deviceId; run.expiresAtMs = Math.min(time + duration, checked.parent.expiresAtMs, checked.child.expiresAtMs);
        await save(data); actors(data, run, proofs, now()); return copy(run);
      }));
    },
    async start(proofs: RunActors, runId: string, rawExpected: ChildRunBinding): Promise<ChildExecutionPermit> {
      const expected = parseChildRunBinding(rawExpected);
      proofs = captureActors(proofs);
      return serial(() => locked(async save => {
        const { data } = await readStored(); const time = timeFor(data), run = find(data, runId, proofs.child, time);
        actors(data, run, proofs, time); same(run, expected);
        if (expires(data, time)) { await save(data); if (edition === 3) { actors(data, run, proofs, now()); if (now() >= run.expiresAtMs) return fail('state'); } }
        if (run.status !== 'approved') return fail('state');
        run.status = 'running'; run.startedAtMs = time; await save(data);
        afterCommit(() => { actors(data, run, proofs, now()); if (now() >= run.expiresAtMs) return fail('state'); });
        const permit = Object.freeze({ runId }) as ChildExecutionPermit;
        executions.set(permit, { runId, familyEpoch: data.familyEpoch, bootId: data.bootId }); return permit;
      }));
    },
    async proposed(execution: ChildExecutionPermit, proofs: RunActors, proposalSha256: string): Promise<CoreRun> {
      if (!childDigest(proposalSha256)) return Promise.reject(new ChildRunStoreError('invalid-input'));
      proofs = captureActors(proofs);
      const capability = execution && typeof execution === 'object' ? executions.get(execution) : undefined;
      if (!capability) return Promise.reject(new ChildRunStoreError('scope'));
      return serial(() => locked(async save => {
        const { data } = await readStored(); const time = timeFor(data), run = find(data, capability.runId, proofs.child, time);
        actors(data, run, proofs, time);
        if (capability.familyEpoch !== data.familyEpoch || capability.bootId !== data.bootId) return fail('scope');
        if (expires(data, time)) { await save(data); if (edition === 3) { actors(data, run, proofs, now()); if (now() >= run.expiresAtMs) return fail('state'); } }
        if (run.status !== 'running') return fail('state');
        run.proposalSha256 = proposalSha256; run.proposedAtMs = time; run.status = 'proposed';
        await save(data); afterCommit(() => { actors(data, run, proofs, now()); if (edition === 3 && now() >= run.expiresAtMs) return fail('state'); }); return copy(run);
      }));
    },
    /**
     * Linearization point: durable claim consumption BEFORE returning this signature.
     * Later stop/revoke is not a retroactive IDB rollback. The future client verifies
     * payload/signature/deadline outside IDB, then synchronously checks its CAS there.
     */
    async claim(proofs: RunActors, runId: string, rawExpected: ChildRunBinding, proposalSha256: string, claimTtlMs = CHILD_CLAIM_MAX_MS): Promise<ChildApplicationPermit> {
      const expected = parseChildRunBinding(rawExpected), duration = ttl(claimTtlMs, CHILD_CLAIM_MAX_MS);
      proofs = captureActors(proofs);
      if (!childDigest(proposalSha256)) return Promise.reject(new ChildRunStoreError('invalid-input'));
      return serial(() => locked(async save => {
        const { data } = await readStored(); const time = timeFor(data), run = find(data, runId, proofs.child, time);
        const checked = actors(data, run, proofs, time); same(run, expected);
        if (expires(data, time)) { await save(data); if (edition === 3) { actors(data, run, proofs, now()); if (now() >= run.expiresAtMs) return fail('state'); } }
        if (run.status !== 'proposed') return fail('state');
        if (proposalSha256 !== run.proposalSha256) return fail('altered');
        run.claimId = randomUUID(); run.claimIssuedAtMs = time;
        run.claimExpiresAtMs = Math.min(time + duration, run.expiresAtMs, checked.parent.expiresAtMs, checked.child.expiresAtMs);
        run.status = 'claimed';
        const payload = parseChildClaimPayload({ version: 1, claimId: run.claimId, runId, installationId,
          familyEpoch: data.familyEpoch, bootId: data.bootId, deviceId: run.deviceId, childKey: run.childKey,
          parentAuthorityId: run.parentAuthorityId, ...expected, proposalSha256, issuedAtMs: time,
          expiresAtMs: run.claimExpiresAtMs, keyId });
        await save(data); afterCommit(() => { actors(data, run, proofs, now()); if (now() >= payload.expiresAtMs) return fail('state'); });
        return Object.freeze({ payload, signature: sign(null, Buffer.from(JSON.stringify(payload)), signing.privateKey).toString('base64url') });
      }));
    },
    stop(actor: RunActor, runId: string): Promise<CoreRun> {
      return serial(() => locked(async save => {
        const { data } = await readStored(); const time = timeFor(data), run = find(data, runId, actor, time);
        if (!['stopped', 'revoked', 'expired'].includes(run.status)) {
          run.status = 'stopped'; run.terminalAtMs = time; invalidateChallenges(data, runId); await save(data);
        }
        if (edition === 3) afterCommit(() => find(data, runId, actor, now()));
        return copy(run);
      }));
    },
    revoke(parent: ParentAuthority | ChildRunParentAuthority | ReviewedRunParentAuthority, runId: string): Promise<CoreRun> {
      return serial(() => locked(async save => {
        const { data } = await readStored(); const time = timeFor(data);
        if (edition === 2 && !isChildRunParentAuthority(parent) && scope(parent as ParentAuthority, data, time).kind !== 'parent') return fail('scope');
        const run = find(data, runId, parent, time);
        if (edition === 3 && !isChildRunParentAuthority(parent)) {
          let reviewed = false;
          if (edition === 3 && run.approvalMode === 'separate-reviewed-passkey') {
            try { const view = readReviewedRunParentAuthority(parent, reviewedScope(run), time); reviewed = view.credentialIdSha256 === run.approvalCredentialIdSha256; }
            catch { /* Only a real general administrative proof can use the fallback reader. */ }
          }
          if (!reviewed && scope(parent as ParentAuthority, data, time).kind !== 'parent') return fail('scope');
        }
        if (!['revoked', 'expired'].includes(run.status)) { run.status = 'revoked'; run.terminalAtMs = time; invalidateChallenges(data, runId); await save(data); }
        if (edition === 3) afterCommit(() => find(data, runId, parent, now()));
        return copy(run);
      }));
    },
    get(actor: RunActor, runId: string): Promise<CoreRun> {
      return serial(() => locked(async save => {
        const { data } = await readStored(); const time = timeFor(data), run = find(data, runId, actor, time);
        if (expires(data, time)) await save(data); if (edition === 3) afterCommit(() => find(data, runId, actor, now())); return copy(run);
      }));
    },
    /** Trusted server maintenance, never an endpoint granting permissions. */
    expire(): Promise<number> {
      return serial(() => locked(async save => {
        const { data } = await readStored(); const time = timeFor(data), count = expires(data, time);
        if (count) await save(data); return count;
      }));
    },
    /** Must run before family recipient keys are reused. Never touches spend ledger. */
    reset(parent: ParentAuthority): Promise<ChildClaimTrust> {
      if (edition !== 2) return Promise.reject(new ChildRunStoreError('scope'));
      return serial(() => locked(async save => {
        const { data } = await readStored(); const time = timeFor(data), checked = scope(parent, data, time);
        if (checked.kind !== 'parent') return fail('scope');
        return commitFamilyReset(data, save);
      }));
    },
    /** Dispose before reopening after a process/boot boundary; no automatic recovery. */
    close: io.close,
  };
  // This closure is not an actor and is never accepted by reset/approve/revoke.
  // Only the installation owner receives it. Caller already holds lifecycle.
  const maintenance = Object.freeze({
    resetFamilyUnderLifecycle(): Promise<ChildClaimTrust> {
      return serial(() => locked(async save => {
        const { data } = await readStored(); timeFor(data); return commitFamilyReset(data, save);
      }));
    },
  });
  return Object.freeze({ runs, maintenance });
}

type LegacyRunActor = ChildRunActor | ChildRunParentAuthority;
type LegacyRunActors = { readonly child: ChildAuthority; readonly parent: ParentAuthority | ChildRunParentAuthority };
type CoreInstallation = ReturnType<typeof createChildRunInstallation>;
function legacySnapshot(run: CoreRun): ChildRunSnapshot {
  if (run.approvalMode === 'separate-reviewed-passkey' || run.selection !== undefined) return fail('scope');
  return { ...run, approvalMode: run.approvalMode };
}
function reviewedSnapshot(run: CoreRun): ReviewedChildRunSnapshot {
  if (run.approvalMode === 'separate-parent-device' || !run.selection || run.selectedReview === undefined || run.grantDeadlineMs === undefined) return fail('scope');
  return { ...run, approvalMode: run.approvalMode, selection: run.selection, selectedReview: run.selectedReview, grantDeadlineMs: run.grantDeadlineMs };
}
function legacyFacade(core: CoreInstallation['runs']) {
  return Object.freeze({ initialize: core.initialize, resume: core.resume, context: core.context,
    prepare: (child: ChildAuthority, binding: ChildRunBinding) => core.prepare(child, binding).then(legacySnapshot),
    beginSharedApproval: (child: ChildAuthority, context: ParentApprovalContextEvidence, runId: string, binding: ChildRunBinding,
      ttlMs?: number, deadline?: number) => core.beginSharedApproval(child, context, runId, binding, ttlMs, deadline),
    consumeSharedApproval: core.consumeSharedApproval,
    approveShared: (child: ChildAuthority, receipt: ConsumedSharedChallenge, fresh: FreshParentApproval, binding: ChildRunBinding,
      ttlMs?: number) => core.approveShared(child, receipt, fresh, binding, ttlMs).then(legacySnapshot),
    approve: (actors: ChildRunActors, runId: string, binding: ChildRunBinding, ttlMs?: number) => core.approve(actors, runId, binding, ttlMs).then(legacySnapshot),
    start: (actors: LegacyRunActors, runId: string, binding: ChildRunBinding) => core.start(actors, runId, binding),
    proposed: (execution: ChildExecutionPermit, actors: LegacyRunActors, proposal: string) => core.proposed(execution, actors, proposal).then(legacySnapshot),
    claim: (actors: LegacyRunActors, runId: string, binding: ChildRunBinding, proposal: string, ttlMs?: number) => core.claim(actors, runId, binding, proposal, ttlMs),
    stop: (actor: LegacyRunActor, runId: string) => core.stop(actor, runId).then(legacySnapshot),
    revoke: (parent: ParentAuthority | ChildRunParentAuthority, runId: string) => core.revoke(parent, runId).then(legacySnapshot),
    get: (actor: LegacyRunActor, runId: string) => core.get(actor, runId).then(legacySnapshot),
    expire: core.expire, reset: core.reset, close: core.close });
}
/** Existing actor API remains unchanged. It does not expose a maintenance capability. */
export function createFileChildRunStore(options: ChildRunFileOptions) { return legacyFacade(createChildRunInstallation(options, 2).runs); }

/** Private application composition only; never export the returned maintenance through HTTP or actor callbacks. */
export function createOwnedFileChildRunStore(options: ChildRunFileOptions) {
  const owned = createChildRunInstallation(options, 2); return Object.freeze({ runs: legacyFacade(owned.runs), maintenance: owned.maintenance });
}
/** Internal factory port. The nominal reviewed owner is the sole production consumer. */
export function createReviewedChildRunInstallation(options: ChildRunFileOptions) {
  const owned = createChildRunInstallation(options, 3), core = owned.runs;
  const operations: UnbrandedReviewedChildRunStore = { initialize: core.initialize, resume: core.resume, context: core.context,
    prepare: (child, binding, selection) => core.prepare(child, binding, selection).then(reviewedSnapshot),
    beginSharedApproval: async (child, context, runId, binding, review, ttlMs) => {
      const captured = captureReviewedDelivery(review); return core.beginSharedApproval(child, context, runId, binding, ttlMs, captured.ceremonyExpiresAtMs, captured);
    }, consumeSharedApproval: core.consumeSharedApproval,
    approveShared: (child, receipt, fresh, binding, ceiling, ttlMs) => core.approveShared(child, receipt, fresh, binding, ttlMs, ceiling).then(reviewedSnapshot),
    beginSeparateReview: core.beginSeparateReview, consumeSeparateReview: core.consumeSeparateReview,
    approveSeparateReviewed: (actors, receipt, fresh, binding, ceiling, ttlMs) => core.approveSeparateReviewed(actors, receipt, fresh, binding, ceiling, ttlMs).then(reviewedSnapshot),
    start: core.start, proposed: (execution, actors, proposal) => core.proposed(execution, actors, proposal).then(reviewedSnapshot), claim: core.claim,
    get: (actor, runId) => core.get(actor, runId).then(reviewedSnapshot), stop: (actor, runId) => core.stop(actor, runId).then(reviewedSnapshot),
    revoke: (actor, runId) => core.revoke(actor, runId).then(reviewedSnapshot), expire: core.expire, close: core.close };
  const runs = Object.freeze(operations);
  return Object.freeze({ runs, maintenance: owned.maintenance });
}
