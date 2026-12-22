/** Owner-local selected bytes, never a project store, provider grant or HTTP capability. */
import { createHash, randomUUID } from 'node:crypto';
import { captureSelectedProjection, CLOSED_SELECTED_POLICY_ID, type SelectedProjection } from '@/engines/delegation/selected-projection';
import { AuthorizedPreparationError, authorizedCanonicalJson, captureAuthorizedJson, CLOSED_AUTHORIZED_MANIFEST } from '@/engines/delegation/authorized-preparation';
import { DelegationError } from '@/engines/delegation/contract';
import { readParentApprovalContextEvidence, type ParentApprovalContextEvidence } from '../agent/auth-safety';
import { PARENT_REVIEW_SCOPE_KEYS, parseParentReviewScope, parseSeparateReviewChallenge, readParentReviewContextEvidence,
  type ParentReviewContextEvidence, type ParentReviewScope, type SeparateReviewChallenge } from '../agent/parent-review-passkey';
import { childDigest, childMetadata, childTime, readChildRunActor,
  type ChildAuthority, type ChildClaimTrust, type ChildRunBinding, type ParentAuthority } from './child-authorization';
import { assertReviewedChildRunStore, type ReviewedChildRunStore } from './child-reviewed-run-store';
import type { ReviewedChildRunSnapshot, ReviewedSelection, ReviewedDelivery } from './child-reviewed-run-schema';
import { parseSharedApprovalChallenge, type SharedApprovalChallenge } from './child-shared-authorization';

export const SELECTED_LIMITS = Object.freeze({ entries: 64, perDevice: 4, perChild: 8,
  representationBytes: 1024 * 1024, entryBytes: 20 * 1024, ttlMs: 5 * 60_000, reviewMs: 120_000 });
const METADATA_RESERVATION_BYTES = 4096;
export type SelectedProjectionCode = 'invalid-input' | 'not-found' | 'expired' | 'state' | 'altered' | 'full' | 'closed' | 'clock' | 'storage';
export class SelectedProjectionError extends Error {
  constructor(readonly code: SelectedProjectionCode) { super(`Selected projection refused: ${code}.`); this.name = 'SelectedProjectionError'; }
}
const refuse = (code: SelectedProjectionCode): never => { throw new SelectedProjectionError(code); };
const digest = (value: unknown) => createHash('sha256').update(authorizedCanonicalJson(value)).digest('hex');
const bytes = (value: unknown) => Buffer.byteLength(authorizedCanonicalJson(value), 'utf8');
const recipient = (v: unknown): v is string => typeof v === 'string' && /^[a-z0-9-]{1,40}$/.test(v);

export interface SelectedPrepareRequest {
  readonly format: 'precepteur-p4-selected-request'; readonly version: 1; readonly action: 'prepare';
  readonly childKey: string; readonly policyId: typeof CLOSED_SELECTED_POLICY_ID;
  readonly bindingSha256: string; readonly projection: SelectedProjection;
}
/** The server reconstructs projection/manifest bytes. No client hash is an authority. */
export function captureSelectedPrepareRequest(raw: unknown): SelectedPrepareRequest {
  try {
    const copy = captureAuthorizedJson(raw);
    const v = childMetadata(copy, ['format', 'version', 'action', 'childKey', 'policyId', 'bindingSha256', 'projection']);
    if (v.format !== 'precepteur-p4-selected-request' || v.version !== 1 || v.action !== 'prepare'
      || !recipient(v.childKey) || v.policyId !== CLOSED_SELECTED_POLICY_ID || !childDigest(v.bindingSha256)) return refuse('invalid-input');
    const envelope = childMetadata(v.projection, ['format', 'version', 'input']);
    if (envelope.format !== 'precepteur-p4-selected-projection' || envelope.version !== 1) return refuse('invalid-input');
    return captureAuthorizedJson({ format: 'precepteur-p4-selected-request' as const, version: 1 as const, action: 'prepare' as const,
      childKey: v.childKey, policyId: CLOSED_SELECTED_POLICY_ID, bindingSha256: v.bindingSha256,
      projection: captureSelectedProjection(envelope.input, v.policyId) });
  } catch (error) {
    if (error instanceof SelectedProjectionError) throw error;
    if (error instanceof DelegationError || error instanceof AuthorizedPreparationError) return refuse('invalid-input');
    return refuse('invalid-input');
  }
}

type LeasePhase = 'delivered' | 'acknowledged' | 'options-pending' | 'options-ready' | 'verifying' | 'approved' | 'failed';
/** Private server dispatch. Actual opaque readers, not this discriminant, prove authority. */
export type SelectedReviewEvidence = Readonly<{ mode: 'shared-passkey'; context: ParentApprovalContextEvidence }>
  | Readonly<{ mode: 'separate-reviewed-passkey'; context: ParentReviewContextEvidence }>;
interface Lease {
  id: string; reviewSha256: string; recipientName: string; phase: LeasePhase; expiresAtMs: number;
  contextRef: string; authEpoch: number; authGeneration: string; challengeId: string | null;
  mode: SelectedReviewEvidence['mode']; parentAuthorityId: string | null; parentDeviceId: string;
  grantDeadlineMs: number | null;
}
interface Entry {
  id: string; revisionToken: string; runId: string | null; deviceId: string; childKey: string;
  binding: ChildRunBinding; projection: SelectedProjection; manifest: typeof CLOSED_AUTHORIZED_MANIFEST;
  createdAtMs: number; expiresAtMs: number; chargedBytes: number; lease: Lease | null;
}
declare const reservationBrand: unique symbol;
export interface SelectedReservation { readonly [reservationBrand]: true }
declare const deliveryBrand: unique symbol;
export interface SelectedDeliveryTicket { readonly [deliveryBrand]: true }
declare const attemptBrand: unique symbol;
export interface SelectedReviewAttempt { readonly [attemptBrand]: true }
declare const resetBrand: unique symbol;
export interface SelectedReset { readonly [resetBrand]: true }
declare const confirmationBrand: unique symbol;
export interface SelectedConfirmation { readonly [confirmationBrand]: true }
declare const continuationBrand: unique symbol;
export interface SelectedContinuation { readonly [continuationBrand]: true }
export type SelectedChildObservation = Readonly<{
  format: 'precepteur-p4-child-observation'; version: 1; childKey: string; runId: string;
  activityId: string; policyId: typeof CLOSED_SELECTED_POLICY_ID;
  bindingSha256: string; projectionSha256: string; manifestSha256: string; selectionExpiresAtMs: number;
} & ({ approval: 'pending'; approvalExpiresAtMs: null; approvalMode: null }
  | { approval: 'approved'; approvalExpiresAtMs: number; approvalMode: SelectedReviewEvidence['mode'] })>;
interface Reference { id: string; generation: number; deliveryId?: string }
interface ConfirmationReference extends Reference {
  actor: ChildAuthority; context?: SelectedReviewEvidence;
  kind: 'prepare' | 'review' | 'ack' | 'options' | 'approved' | 'observe-pending' | 'observe-approved';
  revisionToken?: string; pendingLeaseSha256?: string; continuation?: SelectedContinuation;
}
interface ContinuationObservation { actor: ChildAuthority; evidence: SelectedReviewEvidence; run: ReviewedChildRunSnapshot; revisionToken: string }
const realRegistries = new WeakMap<object, ReviewedChildRunStore>();

export function createSelectedProjectionRegistry(options: {
  runs: ReviewedChildRunStore; assertCurrent(): void; now?: () => number;
}) {
  const runs = options.runs, assertCurrent = options.assertCurrent, now = options.now ?? Date.now;
  assertReviewedChildRunStore(runs);
  let trust = captureAuthorizedJson(runs.context()), generation = 0, lastMs = now();
  let phase: 'open' | 'resetting' | 'failed' | 'closed' = 'open';
  let expiryTimer: ReturnType<typeof setTimeout> | undefined;
  const entries = new Map<string, Entry>(), byRun = new Map<string, string>();
  const reservations = new WeakMap<object, Reference>(), deliveries = new WeakMap<object, Reference>(), attempts = new WeakMap<object, Reference>();
  const resets = new WeakMap<object, { generation: number; reopen: boolean }>();
  const confirmations = new WeakMap<object, ConfirmationReference>(), responses = new WeakMap<Response, SelectedConfirmation>();
  const continuations = new WeakMap<object, Reference>();
  // Populated only after the resolver's second real load, never by the work callback.
  const observedContinuations = new WeakMap<SelectedContinuation, ContinuationObservation>();
  function owner() {
    const result: unknown = assertCurrent();
    if (result !== undefined) {
      if (result && typeof result === 'object') {
        try { void Promise.prototype.then.call(result, undefined, () => undefined); } catch { /* Not a native Promise. */ }
      }
      return refuse('storage');
    }
  }
  const sameTrust = (a: ChildClaimTrust, b: ChildClaimTrust) => a.installationId === b.installationId
    && a.familyEpoch === b.familyEpoch && a.bootId === b.bootId && a.keyId === b.keyId && a.publicKeySpki === b.publicKeySpki;
  function detach() { clearTimeout(expiryTimer); expiryTimer = undefined; entries.clear(); byRun.clear(); generation++; }
  function drop(entry: Entry) { entries.delete(entry.id); if (entry.runId) byRun.delete(entry.runId); }
  function scheduleExpiry() {
    clearTimeout(expiryTimer); expiryTimer = undefined;
    if (phase !== 'open' || !entries.size) return;
    const deadline = Math.min(...[...entries.values()].map(entry => entry.expiresAtMs));
    expiryTimer = setTimeout(() => {
      expiryTimer = undefined;
      try { clock(); } catch { detach(); phase = 'failed'; }
    }, Math.max(0, deadline - now()));
    if (typeof expiryTimer === 'object' && expiryTimer !== null && 'unref' in expiryTimer && typeof expiryTimer.unref === 'function') expiryTimer.unref();
  }
  function clock() {
    if (phase !== 'open') return refuse('closed'); owner();
    if (!sameTrust(runs.context(), trust)) { phase = 'failed'; detach(); return refuse('storage'); }
    const time = now();
    if (!childTime(time) || !childTime(lastMs) || time < lastMs) { phase = 'failed'; detach(); return refuse('clock'); }
    lastMs = time;
    for (const entry of entries.values()) if (time >= entry.expiresAtMs) drop(entry);
    scheduleExpiry();
    return time;
  }
  function child(raw: ChildAuthority, time: number, entry?: Entry) {
    const actor = readChildRunActor(raw, time);
    if (actor.kind !== 'child' || actor.installationId !== trust.installationId || actor.familyEpoch !== trust.familyEpoch
      || (entry && (actor.childKey !== entry.childKey || actor.deviceId !== entry.deviceId))) return refuse('not-found');
    return actor;
  }
  function representation(entry: Entry) {
    return { id: entry.id, revisionToken: entry.revisionToken, runId: entry.runId, deviceId: entry.deviceId,
      childKey: entry.childKey, binding: entry.binding, projection: entry.projection, manifest: entry.manifest,
      createdAtMs: entry.createdAtMs, expiresAtMs: entry.expiresAtMs, lease: entry.lease };
  }
  function bounded(entry: Entry) {
    if (bytes(representation(entry)) > entry.chargedBytes || entry.chargedBytes > SELECTED_LIMITS.entryBytes) return refuse('full');
  }
  function checkBytes(entry: Entry) {
    if (digest(entry.projection) !== entry.binding.projectionSha256 || digest(entry.manifest) !== entry.binding.manifestSha256
      || authorizedCanonicalJson(entry.manifest) !== authorizedCanonicalJson(CLOSED_AUTHORIZED_MANIFEST)) return refuse('altered');
    bounded(entry);
  }
  function scope(raw: ChildAuthority, run: ReviewedChildRunSnapshot, statuses: readonly string[]) {
    const time = clock(), id = byRun.get(run.runId), entry = id && entries.get(id);
    if (!entry) return refuse('not-found'); child(raw, time, entry); checkBytes(entry);
    if (run.installationId !== trust.installationId || run.familyEpoch !== trust.familyEpoch || run.bootId !== trust.bootId
      || run.deviceId !== entry.deviceId || run.childKey !== entry.childKey || run.expiresAtMs <= time
      || run.selection.policyId !== CLOSED_SELECTED_POLICY_ID || run.selection.revisionToken !== entry.revisionToken
      || run.selection.expiresAtMs !== entry.expiresAtMs
      || !statuses.includes(run.status) || Object.keys(entry.binding).some(key => run[key as keyof ChildRunBinding] !== entry.binding[key as keyof ChildRunBinding])) return refuse('state');
    return { entry, time };
  }
  function reference(map: WeakMap<object, Reference>, raw: object): Entry {
    const ref = raw && typeof raw === 'object' ? map.get(raw) : undefined;
    if (!ref || ref.generation !== generation) return refuse('state');
    const entry = entries.get(ref.id); if (!entry) return refuse('expired');
    if (ref.deliveryId !== undefined && entry.lease?.id !== ref.deliveryId) return refuse('state');
    return entry;
  }
  function captureEvidence(raw: SelectedReviewEvidence, time: number): SelectedReviewEvidence {
    const value = childMetadata(raw, ['mode', 'context']);
    if (value.mode === 'shared-passkey') {
      readParentApprovalContextEvidence(value.context, time);
      return Object.freeze({ mode: value.mode, context: value.context as ParentApprovalContextEvidence });
    }
    if (value.mode === 'separate-reviewed-passkey') {
      readParentReviewContextEvidence(value.context, time);
      return Object.freeze({ mode: value.mode, context: value.context as ParentReviewContextEvidence });
    }
    return refuse('state');
  }
  function evidenceView(raw: SelectedReviewEvidence, time: number) {
    const evidence = captureEvidence(raw, time);
    if (evidence.mode === 'separate-reviewed-passkey') return { ...readParentReviewContextEvidence(evidence.context, time), mode: evidence.mode };
    return { ...readParentApprovalContextEvidence(evidence.context, time), mode: evidence.mode, parentAuthorityId: null, parentDeviceId: null };
  }
  function context(raw: SelectedReviewEvidence, lease: Lease, time: number) {
    const current = evidenceView(raw, time), deadline = lease.phase === 'approved' ? lease.grantDeadlineMs : lease.expiresAtMs;
    if (current.contextRef !== lease.contextRef || current.authEpoch !== lease.authEpoch || current.authGeneration !== lease.authGeneration
      || current.mode !== lease.mode || deadline === null || time >= deadline
      || (current.mode === 'separate-reviewed-passkey' && (current.parentAuthorityId !== lease.parentAuthorityId || current.parentDeviceId !== lease.parentDeviceId))) return refuse('expired');
    return current;
  }
  function leaseFor(raw: ChildAuthority, evidence: SelectedReviewEvidence, run: ReviewedChildRunSnapshot, deliveryId: string, reviewSha256: string) {
    const { entry, time } = scope(raw, run, ['prepared']), lease = entry.lease;
    if (!lease || lease.id !== deliveryId || lease.reviewSha256 !== reviewSha256) return refuse('state');
    context(evidence, lease, time); return { entry, lease, time };
  }
  function attempt(raw: SelectedReviewAttempt, actor: ChildAuthority, evidence: SelectedReviewEvidence, run: ReviewedChildRunSnapshot) {
    const entry = reference(attempts, raw), lease = entry.lease;
    if (!lease) return refuse('state');
    const checked = leaseFor(actor, evidence, run, lease.id, lease.reviewSha256);
    if (checked.entry !== entry || !['options-pending', 'options-ready', 'verifying'].includes(lease.phase)) return refuse('state');
    return checked;
  }
  function publicBinding(entry: Entry) { return captureAuthorizedJson({ ...entry.binding, policyId: CLOSED_SELECTED_POLICY_ID,
    selectionExpiresAtMs: entry.expiresAtMs }); }
  function selection(entry: Entry): ReviewedSelection {
    return Object.freeze({ policyId: CLOSED_SELECTED_POLICY_ID, revisionToken: entry.revisionToken, expiresAtMs: entry.expiresAtMs });
  }
  function review(entry: Entry, lease: Lease): ReviewedDelivery {
    return Object.freeze({ policyId: CLOSED_SELECTED_POLICY_ID, revisionToken: entry.revisionToken, deliveryId: lease.id,
      reviewSha256: lease.reviewSha256, ceremonyExpiresAtMs: lease.expiresAtMs });
  }
  function scope19(entry: Entry, lease: Lease, run: ReviewedChildRunSnapshot): ParentReviewScope | null {
    if (lease.mode !== 'separate-reviewed-passkey') return null;
    return parseParentReviewScope({ ...entry.binding, installationId: trust.installationId, familyEpoch: trust.familyEpoch,
      bootId: trust.bootId, runId: run.runId, deviceId: entry.deviceId, childKey: entry.childKey,
      parentAuthorityId: lease.parentAuthorityId, parentDeviceId: lease.parentDeviceId, contextRef: lease.contextRef,
      authEpoch: lease.authEpoch, authGeneration: lease.authGeneration, policyId: CLOSED_SELECTED_POLICY_ID,
      revisionToken: entry.revisionToken, deliveryId: lease.id, reviewSha256: lease.reviewSha256 });
  }
  function details(actor: ChildAuthority, evidence: SelectedReviewEvidence, entry: Entry, lease: Lease, run: ReviewedChildRunSnapshot, time: number) {
    const current = context(evidence, lease, time), childView = child(actor, time, entry);
    return Object.freeze({ binding: entry.binding, review: review(entry, lease), scope: scope19(entry, lease, run),
      expiresAtMs: lease.expiresAtMs, selectionExpiresAtMs: entry.expiresAtMs,
      grantDeadlineMs: Math.min(entry.expiresAtMs, run.expiresAtMs, childView.expiresAtMs, current.expiresAtMs) });
  }
  function sameRunReview(entry: Entry, lease: Lease, run: ReviewedChildRunSnapshot) {
    const current = run.selectedReview;
    if (!current || current.mode !== lease.mode || current.challengeId !== lease.challengeId || current.policyId !== CLOSED_SELECTED_POLICY_ID
      || current.revisionToken !== entry.revisionToken || current.deliveryId !== lease.id || current.reviewSha256 !== lease.reviewSha256
      || current.ceremonyExpiresAtMs !== lease.expiresAtMs) return refuse('state');
  }
  function approved(rawChild: ChildAuthority, evidence: SelectedReviewEvidence, run: ReviewedChildRunSnapshot) {
    const checked = scope(rawChild, run, ['approved', 'running', 'proposed', 'claimed']), lease = checked.entry.lease;
    if (!lease || lease.phase !== 'approved' || lease.grantDeadlineMs === null || run.grantDeadlineMs !== lease.grantDeadlineMs
      || run.expiresAtMs !== lease.grantDeadlineMs || run.approvalMode !== lease.mode || run.approvalChallengeId !== lease.challengeId
      || run.parentAuthorityId !== lease.parentAuthorityId || run.parentDeviceId !== lease.parentDeviceId
      || run.contextRef !== lease.contextRef || run.authEpoch !== lease.authEpoch || run.authGeneration !== lease.authGeneration
      || !childDigest(run.approvalCredentialIdSha256) || (run.claimExpiresAtMs !== null && checked.time >= run.claimExpiresAtMs)) return refuse('state');
    sameRunReview(checked.entry, lease, run); context(evidence, lease, checked.time); return { ...checked, lease };
  }
  function assertConfirmation(proof: SelectedConfirmation) {
    const time = clock(), ref = confirmations.get(proof), entry = ref && ref.generation === generation && entries.get(ref.id);
    if (!ref || !entry) return refuse('expired'); child(ref.actor, time, entry); checkBytes(entry);
    if (ref.kind === 'observe-pending') {
      if (entry.revisionToken !== ref.revisionToken || digest(entry.lease) !== ref.pendingLeaseSha256 || entry.lease?.phase === 'approved') return refuse('state');
    } else if (ref.kind === 'observe-approved') {
      const continuation = ref.continuation, observed = continuation && observedContinuations.get(continuation);
      if (!continuation || !observed || reference(continuations, continuation) !== entry || observed.revisionToken !== entry.revisionToken) return refuse('state');
      const current = approved(observed.actor, observed.evidence, observed.run);
      if (current.entry !== entry) return refuse('state');
    } else if (ref.kind === 'prepare') {
      // Once review starts, a delayed preparation response is no longer the
      // response for the current phase, even before its durable UV transition.
      if (entry.lease !== null) return refuse('state');
    } else {
      const lease = entry.lease;
      if (!lease || lease.id !== ref.deliveryId || !ref.context) return refuse('state');
      context(ref.context, lease, time);
      const expected: Record<'review' | 'ack' | 'options' | 'approved', readonly LeasePhase[]> = {
        review: ['delivered', 'acknowledged'], ack: ['acknowledged'], options: ['options-ready'], approved: ['approved'],
      };
      if (!expected[ref.kind].includes(lease.phase)) return refuse('state');
    }
  }
  function observationBody(entry: Entry, approvedMode?: SelectedReviewEvidence['mode']): SelectedChildObservation {
    if (entry.runId === null) return refuse('state');
    const base = { format: 'precepteur-p4-child-observation' as const, version: 1 as const,
      childKey: entry.childKey, runId: entry.runId, ...publicBinding(entry) };
    if (approvedMode === undefined) return captureAuthorizedJson({ ...base, approval: 'pending' as const, approvalExpiresAtMs: null, approvalMode: null });
    const deadline = entry.lease?.grantDeadlineMs;
    if (!childTime(deadline) || deadline > entry.expiresAtMs) return refuse('state');
    return captureAuthorizedJson({ ...base, approval: 'approved' as const, approvalExpiresAtMs: deadline, approvalMode: approvedMode });
  }
  function confirmation(entry: Entry, actor: ChildAuthority, kind: 'prepare' | 'review' | 'ack' | 'options' | 'approved', evidence?: SelectedReviewEvidence): SelectedConfirmation {
    const proof = Object.freeze({}) as SelectedConfirmation;
    confirmations.set(proof, { id: entry.id, generation, actor, kind, context: evidence ? captureEvidence(evidence, lastMs) : undefined,
      ...(kind === 'prepare' ? {} : { deliveryId: entry.lease?.id }) });
    assertConfirmation(proof); return proof;
  }
  function makeReview(rawChild: ChildAuthority, evidence: SelectedReviewEvidence, run: ReviewedChildRunSnapshot, recipientName: string) {
    const { entry, time } = scope(rawChild, run, ['prepared']), current = evidenceView(evidence, time);
    if (typeof recipientName !== 'string' || !recipientName.trim() || recipientName.length > 40) return refuse('invalid-input');
    const lease: Lease = { id: randomUUID(), reviewSha256: '', recipientName, phase: 'delivered', mode: current.mode,
      expiresAtMs: Math.min(time + SELECTED_LIMITS.reviewMs, entry.expiresAtMs, run.expiresAtMs, current.expiresAtMs),
      contextRef: current.contextRef, authEpoch: current.authEpoch, authGeneration: current.authGeneration, challengeId: null,
      parentAuthorityId: current.parentAuthorityId, parentDeviceId: current.parentDeviceId ?? entry.deviceId, grantDeadlineMs: null };
    const model = captureAuthorizedJson({ format: 'precepteur-p4-selected-review' as const, version: 1 as const,
      stage: 'closed-local-application' as const, approvalMode: lease.mode, runId: run.runId, deliveryId: lease.id,
      recipient: { childKey: entry.childKey, name: recipientName }, ...publicBinding(entry), expiresAtMs: lease.expiresAtMs,
      projection: entry.projection, manifest: entry.manifest,
      permissions: { provider: 'none' as const, network: false, spendUsdMicros: 0 }, acknowledgementIsNotHumanComprehension: true });
    lease.reviewSha256 = digest(model); entry.lease = lease; bounded(entry);
    const ticket = Object.freeze({}) as SelectedDeliveryTicket; deliveries.set(ticket, { id: entry.id, generation, deliveryId: lease.id });
    return Object.freeze({ ticket, body: captureAuthorizedJson({ ...model, reviewSha256: lease.reviewSha256 }),
      confirmation: confirmation(entry, rawChild, 'review', evidence) });
  }
  const registry = {
    reserve(rawChild: ChildAuthority, rawRequest: SelectedPrepareRequest) {
      const request = captureSelectedPrepareRequest(rawRequest), time = clock(), actor = child(rawChild, time);
      if (request.childKey !== actor.childKey) return refuse('not-found');
      const manifest = captureAuthorizedJson(CLOSED_AUTHORIZED_MANIFEST), projection = request.projection;
      const charge = bytes({ projection, manifest }) + METADATA_RESERVATION_BYTES;
      const all = [...entries.values()];
      if (charge > SELECTED_LIMITS.entryBytes || all.length >= SELECTED_LIMITS.entries
        || all.filter(e => e.deviceId === actor.deviceId).length >= SELECTED_LIMITS.perDevice
        || all.filter(e => e.childKey === actor.childKey).length >= SELECTED_LIMITS.perChild
        || all.reduce((sum, e) => sum + e.chargedBytes, charge) > SELECTED_LIMITS.representationBytes) return refuse('full');
      const binding = captureAuthorizedJson({ activityId: projection.input.activity.id,
        projectionSha256: digest(projection), manifestSha256: digest(manifest), bindingSha256: request.bindingSha256 });
      const entry: Entry = { id: randomUUID(), revisionToken: randomUUID(), runId: null,
        deviceId: actor.deviceId, childKey: actor.childKey, binding, projection, manifest,
        createdAtMs: time, expiresAtMs: Math.min(time + SELECTED_LIMITS.ttlMs, actor.expiresAtMs), chargedBytes: charge, lease: null };
      bounded(entry); entries.set(entry.id, entry); scheduleExpiry();
      const reservation = Object.freeze({}) as SelectedReservation; reservations.set(reservation, { id: entry.id, generation });
      return Object.freeze({ reservation, binding, selection: selection(entry), selectionExpiresAtMs: entry.expiresAtMs });
    },
    async install(reservation: SelectedReservation, rawChild: ChildAuthority, rawRun: ReviewedChildRunSnapshot) {
      const captured = captureAuthorizedJson(rawRun); clock(); const first = reference(reservations, reservation); child(rawChild, lastMs, first);
      const actual = await runs.get(rawChild, captured.runId);
      const time = clock(), entry = reference(reservations, reservation); child(rawChild, time, entry);
      if (entry.runId !== null || byRun.has(actual.runId) || authorizedCanonicalJson(actual) !== authorizedCanonicalJson(captured)
        || actual.status !== 'prepared' || actual.installationId !== trust.installationId || actual.familyEpoch !== trust.familyEpoch
        || actual.bootId !== trust.bootId || actual.deviceId !== entry.deviceId || actual.childKey !== entry.childKey
        || actual.createdAtMs < entry.createdAtMs || actual.expiresAtMs <= time
        || actual.selection.policyId !== CLOSED_SELECTED_POLICY_ID || actual.selection.revisionToken !== entry.revisionToken
        || actual.selection.expiresAtMs > entry.expiresAtMs || actual.selection.expiresAtMs !== actual.expiresAtMs || actual.selectedReview !== null
        || Object.keys(entry.binding).some(key => actual[key as keyof ChildRunBinding] !== entry.binding[key as keyof ChildRunBinding])) return refuse('state');
      entry.runId = actual.runId; entry.expiresAtMs = actual.selection.expiresAtMs; bounded(entry);
      byRun.set(actual.runId, entry.id); scheduleExpiry();
      return Object.freeze({ body: captureAuthorizedJson({ runId: actual.runId, status: 'prepared' as const, expiresAtMs: entry.expiresAtMs, ...publicBinding(entry) }),
        confirmation: confirmation(entry, rawChild, 'prepare') });
    },
    discardReservation(reservation: SelectedReservation | undefined) {
      const ref = reservation && reservations.get(reservation);
      if (ref?.generation === generation) { const entry = entries.get(ref.id); if (entry) drop(entry); scheduleExpiry(); }
    },
    assertPrepared(rawChild: ChildAuthority, run: ReviewedChildRunSnapshot) { return publicBinding(scope(rawChild, run, ['prepared']).entry); },
    assertApprovalRun(rawChild: ChildAuthority, evidence: SelectedReviewEvidence, run: ReviewedChildRunSnapshot) {
      if (run.status === 'approved') { approved(rawChild, evidence, run); return; }
      const { entry, time } = scope(rawChild, run, ['prepared']), lease = entry.lease;
      if (!lease) return refuse('state'); context(evidence, lease, time);
      if (lease.challengeId !== null) sameRunReview(entry, lease, run);
    },
    sharedReview(rawChild: ChildAuthority, evidence: ParentApprovalContextEvidence, run: ReviewedChildRunSnapshot, recipientName: string) {
      return makeReview(rawChild, { mode: 'shared-passkey', context: evidence }, run, recipientName);
    },
    separateReview(rawChild: ChildAuthority, evidence: ParentReviewContextEvidence, run: ReviewedChildRunSnapshot, recipientName: string) {
      return makeReview(rawChild, { mode: 'separate-reviewed-passkey', context: evidence }, run, recipientName);
    },
    reviewTarget(parent: ParentAuthority, key: string, runId: string) {
      const time = clock(), actor = readChildRunActor(parent, time);
      if (actor.kind !== 'parent' || actor.installationId !== trust.installationId || actor.familyEpoch !== trust.familyEpoch
        || !recipient(key) || typeof runId !== 'string') return refuse('not-found');
      const id = byRun.get(runId), entry = id && entries.get(id);
      if (!entry || entry.childKey !== key) return refuse('not-found'); checkBytes(entry);
      return Object.freeze({ childKey: entry.childKey, deviceId: entry.deviceId });
    },
    acknowledge(rawChild: ChildAuthority, evidence: SelectedReviewEvidence, run: ReviewedChildRunSnapshot, deliveryId: string, reviewSha256: string) {
      const { entry, lease } = leaseFor(rawChild, evidence, run, deliveryId, reviewSha256);
      if (!['delivered', 'acknowledged'].includes(lease.phase)) return refuse('state');
      lease.phase = 'acknowledged';
      return Object.freeze({ body: Object.freeze({ runId: run.runId, deliveryId, reviewSha256, acknowledged: true, expiresAtMs: lease.expiresAtMs }),
        confirmation: confirmation(entry, rawChild, 'ack', evidence) });
    },
    beginAttempt(rawChild: ChildAuthority, evidence: SelectedReviewEvidence, run: ReviewedChildRunSnapshot, deliveryId: string, reviewSha256: string) {
      const { entry, lease } = leaseFor(rawChild, evidence, run, deliveryId, reviewSha256);
      if (lease.phase !== 'acknowledged') return refuse('state');
      lease.phase = 'options-pending'; const proof = Object.freeze({}) as SelectedReviewAttempt;
      attempts.set(proof, { id: entry.id, generation, deliveryId });
      return Object.freeze({ attempt: proof, ...details(rawChild, evidence, entry, lease, run, lastMs) });
    },
    bindChallenge(proof: SelectedReviewAttempt, rawChild: ChildAuthority, evidence: SelectedReviewEvidence, run: ReviewedChildRunSnapshot, rawChallenge: SharedApprovalChallenge | SeparateReviewChallenge) {
      const { entry, lease, time } = attempt(proof, rawChild, evidence, run);
      const challenge = lease.mode === 'shared-passkey' ? parseSharedApprovalChallenge(rawChallenge) : parseSeparateReviewChallenge(rawChallenge);
      if (lease.phase !== 'options-pending' || challenge.runId !== entry.runId || challenge.deviceId !== entry.deviceId
        || challenge.childKey !== entry.childKey || challenge.installationId !== trust.installationId
        || challenge.familyEpoch !== trust.familyEpoch || challenge.bootId !== trust.bootId
        || challenge.contextRef !== lease.contextRef || challenge.authEpoch !== lease.authEpoch || challenge.authGeneration !== lease.authGeneration
        || challenge.status !== 'pending' || challenge.expiresAtMs > lease.expiresAtMs || challenge.expiresAtMs <= time
        || Object.keys(entry.binding).some(key => challenge[key as keyof ChildRunBinding] !== entry.binding[key as keyof ChildRunBinding])) return refuse('state');
      if (lease.mode === 'separate-reviewed-passkey') {
        const expected = scope19(entry, lease, run); if (!expected || !('deliveryId' in challenge)
          || PARENT_REVIEW_SCOPE_KEYS.some(key => challenge[key] !== expected[key])) return refuse('state');
      }
      sameRunReview(entry, { ...lease, challengeId: challenge.challengeId }, run);
      lease.parentAuthorityId = challenge.parentAuthorityId; lease.challengeId = challenge.challengeId; lease.phase = 'options-ready';
    },
    assertAttempt(proof: SelectedReviewAttempt, rawChild: ChildAuthority, evidence: SelectedReviewEvidence, run: ReviewedChildRunSnapshot) {
      const checked = attempt(proof, rawChild, evidence, run);
      return details(rawChild, evidence, checked.entry, checked.lease, run, checked.time);
    },
    confirmOptions(proof: SelectedReviewAttempt, rawChild: ChildAuthority, evidence: SelectedReviewEvidence, run: ReviewedChildRunSnapshot) {
      const { entry, lease } = attempt(proof, rawChild, evidence, run);
      if (lease.phase !== 'options-ready') return refuse('state');
      return confirmation(entry, rawChild, 'options', evidence);
    },
    beginVerification(rawChild: ChildAuthority, evidence: SelectedReviewEvidence, run: ReviewedChildRunSnapshot, deliveryId: string, reviewSha256: string, challengeId: string) {
      const { entry, lease } = leaseFor(rawChild, evidence, run, deliveryId, reviewSha256);
      if (lease.phase !== 'options-ready' || lease.challengeId !== challengeId) return refuse('state');
      lease.phase = 'verifying'; const proof = Object.freeze({}) as SelectedReviewAttempt;
      attempts.set(proof, { id: entry.id, generation, deliveryId }); return proof;
    },
    completeApproval(proof: SelectedReviewAttempt, rawChild: ChildAuthority, evidence: SelectedReviewEvidence, run: ReviewedChildRunSnapshot) {
      const entry = reference(attempts, proof), checked = scope(rawChild, run, ['approved']), lease = entry.lease;
      if (checked.entry !== entry || !lease || lease.phase !== 'verifying' || run.approvalMode !== lease.mode
        || run.approvalChallengeId !== lease.challengeId || run.contextRef !== lease.contextRef
        || run.authEpoch !== lease.authEpoch || run.authGeneration !== lease.authGeneration || run.parentAuthorityId !== lease.parentAuthorityId
        || run.parentDeviceId !== lease.parentDeviceId || run.grantDeadlineMs !== run.expiresAtMs) return refuse('state');
      sameRunReview(entry, lease, run); const ceilings = details(rawChild, evidence, entry, lease, run, checked.time);
      if (run.expiresAtMs > ceilings.grantDeadlineMs) return refuse('state');
      context(evidence, lease, checked.time); lease.phase = 'approved'; lease.grantDeadlineMs = run.grantDeadlineMs;
      approved(rawChild, evidence, run);
      return Object.freeze({ body: Object.freeze({ runId: run.runId, status: 'approved' as const, expiresAtMs: Math.min(run.expiresAtMs, entry.expiresAtMs),
        approvalExpiresAtMs: run.expiresAtMs, selectionExpiresAtMs: entry.expiresAtMs }), confirmation: confirmation(entry, rawChild, 'approved', evidence) });
    },
    beginContinuation(rawChild: ChildAuthority, evidence: SelectedReviewEvidence, run: ReviewedChildRunSnapshot): SelectedContinuation {
      const { entry, lease } = approved(rawChild, evidence, run), proof = Object.freeze({}) as SelectedContinuation;
      continuations.set(proof, { id: entry.id, generation, deliveryId: lease.id }); return proof;
    },
    assertContinuation(proof: SelectedContinuation, rawChild: ChildAuthority, evidence: SelectedReviewEvidence, run: ReviewedChildRunSnapshot) {
      const entry = reference(continuations, proof), current = approved(rawChild, evidence, run);
      if (current.entry !== entry) return refuse('state');
      return details(rawChild, evidence, entry, current.lease, run, current.time);
    },
    /** Resolver-only finish: invoked after callback AND second full withRun load. No new actor or permission. */
    sealObservedContinuation(proof: SelectedContinuation, rawChild: ChildAuthority, evidence: SelectedReviewEvidence, run: ReviewedChildRunSnapshot) {
      const entry = reference(continuations, proof), current = approved(rawChild, evidence, run);
      if (entry !== current.entry || observedContinuations.has(proof)) return refuse('state');
      observedContinuations.set(proof, { actor: rawChild, evidence: captureEvidence(evidence, current.time),
        run: captureAuthorizedJson(run), revisionToken: entry.revisionToken });
    },
    observePending(rawChild: ChildAuthority, run: ReviewedChildRunSnapshot) {
      const { entry } = scope(rawChild, run, ['prepared']);
      if (entry.lease?.phase === 'approved') return refuse('state');
      const proof = Object.freeze({}) as SelectedConfirmation;
      confirmations.set(proof, { id: entry.id, generation, actor: rawChild, kind: 'observe-pending',
        revisionToken: entry.revisionToken, pendingLeaseSha256: digest(entry.lease) });
      assertConfirmation(proof);
      return Object.freeze({ body: observationBody(entry), confirmation: proof });
    },
    observeApproved(proof: SelectedContinuation) {
      const entry = reference(continuations, proof), observed = observedContinuations.get(proof);
      if (!observed || observed.revisionToken !== entry.revisionToken) return refuse('state');
      const current = approved(observed.actor, observed.evidence, observed.run);
      if (current.entry !== entry) return refuse('state');
      const confirmation = Object.freeze({}) as SelectedConfirmation;
      confirmations.set(confirmation, { id: entry.id, generation, actor: observed.actor,
        kind: 'observe-approved', deliveryId: current.lease.id, continuation: proof });
      assertConfirmation(confirmation);
      return Object.freeze({ body: observationBody(entry, current.lease.mode), confirmation });
    },
    invalidateDelivery(ticket: SelectedDeliveryTicket | undefined) {
      const ref = ticket && deliveries.get(ticket), entry = ref && ref.generation === generation && entries.get(ref.id);
      const lease = entry && entry.lease;
      if (lease && lease.id === ref?.deliveryId) lease.phase = 'failed';
    },
    failAttempt(proof: SelectedReviewAttempt | undefined, discard = false) {
      const ref = proof && attempts.get(proof), entry = ref && ref.generation === generation && entries.get(ref.id);
      const lease = entry && entry.lease;
      if (entry && lease && lease.id === ref?.deliveryId) { if (discard) { drop(entry); scheduleExpiry(); } else lease.phase = 'failed'; }
    },
    assertOpen() { clock(); },
    assertConfirmation,
    attachResponse(response: Response, proof: SelectedConfirmation) {
      if (!response.ok) return refuse('state'); assertConfirmation(proof); responses.set(response, proof);
    },
    assertResponseCurrent(response: Response) {
      if (!response.ok) return;
      const proof = responses.get(response); if (!proof) return refuse('storage'); assertConfirmation(proof);
    },
    beginReset(): SelectedReset {
      const reopen = phase === 'open'; detach(); phase = 'resetting';
      const proof = Object.freeze({}) as SelectedReset; resets.set(proof, { generation, reopen }); return proof;
    },
    completeReset(proof: SelectedReset, expected: ChildClaimTrust) {
      const reset = resets.get(proof); owner();
      const current = runs.context(), time = now();
      if (!reset || reset.generation !== generation || phase !== 'resetting' || !sameTrust(current, expected)
        || current.installationId !== trust.installationId || current.bootId !== trust.bootId || current.keyId !== trust.keyId
        || current.publicKeySpki !== trust.publicKeySpki || !childTime(time) || time < lastMs) return refuse('storage');
      trust = captureAuthorizedJson(current); lastMs = time; resets.delete(proof); phase = reset.reopen ? 'open' : 'failed';
    },
    failReset(proof: SelectedReset) {
      if (resets.get(proof)?.generation === generation) { detach(); phase = 'failed'; }
    },
    closeAdmission() { detach(); phase = 'closed'; },
    state() { return Object.freeze({ phase, entries: entries.size, chargedBytes: [...entries.values()].reduce((n, entry) => n + entry.chargedBytes, 0) }); },
  };
  owner(); if (!childTime(lastMs)) return refuse('clock'); realRegistries.set(registry, runs); return Object.freeze(registry);
}
export type SelectedProjectionRegistry = ReturnType<typeof createSelectedProjectionRegistry>;
export function assertSelectedProjectionRegistry(raw: SelectedProjectionRegistry, expectedRuns?: ReviewedChildRunStore): void {
  if (!raw || typeof raw !== 'object' || !realRegistries.has(raw)
    || (expectedRuns !== undefined && realRegistries.get(raw) !== expectedRuns)) return refuse('storage');
}
