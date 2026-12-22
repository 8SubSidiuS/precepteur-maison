'use client';

/** Closed review only. No route mounting, model, execution, claim or IDB write. */
import type { PublicKeyCredentialRequestOptionsJSON } from '@simplewebauthn/browser';
import { authorizedCanonicalJson, authorizedDigest, captureAuthorizedJson, CLOSED_AUTHORIZED_MANIFEST } from '@/engines/delegation/authorized-preparation';
import { captureSelectedProjection, CLOSED_SELECTED_POLICY_ID, type SelectedProjection } from '@/engines/delegation/selected-projection';
import { closedApprovalFetch, withParentInteraction, type ParentInteraction } from '@/ui/agent/client';
import { authContextLeaseIsCurrent, type AuthContextLease } from '@/ui/agent/auth-context';

export type ClosedReviewMode = 'shared-passkey' | 'separate-reviewed-passkey';
export type ClosedApprovalTransport = (request: Request) => Promise<Response>;
export class ClosedApprovalClientError extends Error {
  constructor(readonly code: 'invalid-input' | 'invalid-response' | 'stale' | 'expired' | 'used') {
    super('Cette sélection ou sa confirmation est absente, différente ou périmée. Reprenez sa préparation.');
    this.name = 'ClosedApprovalClientError';
  }
}
const fail = (code: ClosedApprovalClientError['code']): never => { throw new ClosedApprovalClientError(code); };
const digest = (value: unknown): value is string => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const opaque = (value: unknown): value is string => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,120}$/.test(value);
const recipient = (value: unknown): value is string => typeof value === 'string' && /^[a-z0-9-]{1,40}$/.test(value);
const time = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
function metadata(raw: unknown, keys: readonly string[]): Record<string, unknown> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return fail('invalid-response');
  const value = raw as Record<string, unknown>, actual = Object.keys(value).sort(), expected = [...keys].sort();
  if (actual.length !== expected.length || actual.some((key, index) => key !== expected[index])) return fail('invalid-response');
  return value;
}
/** Shared inert encoder rejects getters/prototypes/cycles before any asynchronous work. */
function captured<T>(raw: T): T {
  try {
    const value = captureAuthorizedJson(raw);
    if (new TextEncoder().encode(authorizedCanonicalJson(value)).byteLength > 48 * 1024) return fail('invalid-response');
    return value;
  } catch { return fail('invalid-response'); }
}
export interface ClosedRunSelector { readonly childKey: string; readonly runId: string }
interface Binding { readonly activityId: string; readonly bindingSha256: string; readonly projectionSha256: string; readonly manifestSha256: string }
export interface PreparedSummary extends Binding {
  readonly runId: string; readonly status: 'prepared'; readonly policyId: typeof CLOSED_SELECTED_POLICY_ID;
  readonly expiresAtMs: number; readonly selectionExpiresAtMs: number;
}
declare const preparedBrand: unique symbol;
export interface PreparedSelection {
  readonly [preparedBrand]: true; readonly childKey: string; readonly summary: PreparedSummary; readonly lease: AuthContextLease;
}
export interface ClosedReviewModel extends Binding {
  readonly format: 'precepteur-p4-selected-review'; readonly version: 1; readonly stage: 'closed-local-application';
  readonly approvalMode: ClosedReviewMode; readonly runId: string; readonly deliveryId: string;
  readonly recipient: { readonly childKey: string; readonly name: string };
  readonly policyId: typeof CLOSED_SELECTED_POLICY_ID; readonly selectionExpiresAtMs: number; readonly expiresAtMs: number;
  readonly projection: SelectedProjection; readonly manifest: typeof CLOSED_AUTHORIZED_MANIFEST;
  readonly permissions: { readonly provider: 'none'; readonly network: false; readonly spendUsdMicros: 0 };
  readonly acknowledgementIsNotHumanComprehension: true; readonly reviewSha256: string;
}
declare const deliveryBrand: unique symbol;
export interface ClosedReviewDelivery { readonly [deliveryBrand]: true; readonly review: ClosedReviewModel; readonly lease: AuthContextLease }
export interface ApprovedSelection {
  readonly runId: string; readonly status: 'approved'; readonly expiresAtMs: number;
  readonly approvalExpiresAtMs: number; readonly selectionExpiresAtMs: number;
}
/** Authenticated status information only, never an execution or application capability. */
export type ChildReviewObservation = Readonly<Binding & {
  format: 'precepteur-p4-child-observation'; version: 1; childKey: string; runId: string;
  policyId: typeof CLOSED_SELECTED_POLICY_ID; selectionExpiresAtMs: number;
} & ({ approval: 'pending'; approvalExpiresAtMs: null; approvalMode: null }
  | { approval: 'approved'; approvalExpiresAtMs: number; approvalMode: ClosedReviewMode })>;
export type ChildReviewApprovedObservation = Extract<ChildReviewObservation, { approval: 'approved' }>;
interface PrepareWire {
  readonly format: 'precepteur-p4-selected-request'; readonly version: 1; readonly action: 'prepare';
  readonly childKey: string; readonly policyId: typeof CLOSED_SELECTED_POLICY_ID; readonly bindingSha256: string; readonly projection: SelectedProjection;
}
function selector(raw: unknown): ClosedRunSelector {
  const value = metadata(captured(raw), ['childKey', 'runId']);
  if (!recipient(value.childKey) || !opaque(value.runId)) return fail('invalid-input');
  return Object.freeze({ childKey: value.childKey, runId: value.runId });
}
function prepareWire(raw: unknown): PrepareWire {
  const value = metadata(captured(raw), ['format', 'version', 'action', 'childKey', 'policyId', 'bindingSha256', 'projection']);
  if (value.format !== 'precepteur-p4-selected-request' || value.version !== 1 || value.action !== 'prepare'
    || !recipient(value.childKey) || value.policyId !== CLOSED_SELECTED_POLICY_ID || !digest(value.bindingSha256)) return fail('invalid-input');
  const envelope = metadata(value.projection, ['format', 'version', 'input']);
  if (envelope.format !== 'precepteur-p4-selected-projection' || envelope.version !== 1) return fail('invalid-input');
  return captured({ format: value.format, version: value.version, action: value.action, childKey: value.childKey,
    policyId: CLOSED_SELECTED_POLICY_ID, bindingSha256: value.bindingSha256, projection: captureSelectedProjection(envelope.input) });
}
const bindingKeys = ['activityId', 'bindingSha256', 'projectionSha256', 'manifestSha256'] as const;
function sameBinding(value: Record<string, unknown>, expected: Binding) {
  if (bindingKeys.some(key => value[key] !== expected[key])) return fail('invalid-response');
}
function prepared(raw: unknown, expected: Binding, receivedAt: number): PreparedSummary {
  const value = metadata(captured(raw), ['runId', 'status', 'policyId', 'expiresAtMs', 'selectionExpiresAtMs', ...bindingKeys]);
  sameBinding(value, expected);
  if (!opaque(value.runId) || value.status !== 'prepared' || value.policyId !== CLOSED_SELECTED_POLICY_ID
    || !time(value.expiresAtMs) || value.selectionExpiresAtMs !== value.expiresAtMs || value.expiresAtMs > receivedAt + 300_000) return fail('invalid-response');
  return captured({ ...expected, runId: value.runId, status: value.status, policyId: CLOSED_SELECTED_POLICY_ID,
    expiresAtMs: value.expiresAtMs, selectionExpiresAtMs: value.expiresAtMs });
}
function options(raw: unknown, review: ClosedReviewModel): { options: PublicKeyCredentialRequestOptionsJSON; challengeId: string; expiresAtMs: number } {
  const value = metadata(captured(raw), ['runId', 'deliveryId', 'reviewSha256', 'challengeId', 'expiresAtMs', 'options']);
  if (value.runId !== review.runId || value.deliveryId !== review.deliveryId || value.reviewSha256 !== review.reviewSha256
    || !opaque(value.challengeId) || !time(value.expiresAtMs) || value.expiresAtMs > review.expiresAtMs) return fail('invalid-response');
  const input = metadata(value.options, ['rpId', 'challenge', 'allowCredentials', 'timeout', 'userVerification']);
  function base64(raw: unknown, maxBytes: number) {
    if (typeof raw !== 'string' || !/^[A-Za-z0-9_-]+$/.test(raw) || raw.length > Math.ceil(maxBytes * 4 / 3)) return fail('invalid-response');
    let bytes: string;
    try { bytes = atob(raw.replace(/-/g, '+').replace(/_/g, '/')); } catch { return fail('invalid-response'); }
    if (!bytes.length || bytes.length > maxBytes || btoa(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '') !== raw) return fail('invalid-response');
    return { text: raw, bytes: bytes.length };
  }
  const challenge = base64(input.challenge, 32);
  if (challenge.bytes !== 32 || input.rpId !== window.location.hostname || input.userVerification !== 'required'
    || !time(input.timeout) || input.timeout === 0 || input.timeout > 90_000
    || !Array.isArray(input.allowCredentials) || !input.allowCredentials.length || input.allowCredentials.length > 5) return fail('invalid-response');
  const credentials = input.allowCredentials.map(rawCredential => {
    const credential = metadata(rawCredential, ['id', 'type']);
    if (credential.type !== 'public-key') return fail('invalid-response');
    return { id: base64(credential.id, 2048).text, type: 'public-key' as const };
  });
  if (new Set(credentials.map(credential => credential.id)).size !== credentials.length) return fail('invalid-response');
  return captured({ challengeId: value.challengeId, expiresAtMs: value.expiresAtMs, options: { rpId: window.location.hostname,
    challenge: challenge.text, allowCredentials: credentials, timeout: input.timeout, userVerification: 'required' as const } });
}

/** The guard is caller-owned synchronous editor/profile control, NEVER server authority. */
export function createClosedApprovalClient(config: { transport: ClosedApprovalTransport; assertCurrent(): void }) {
  const transport = config.transport, assertCurrent = config.assertCurrent;
  if (typeof transport !== 'function' || typeof assertCurrent !== 'function') return fail('invalid-input');
  const preparations = new WeakMap<PreparedSelection, PrepareWire>();
  const deliveries = new WeakMap<ClosedReviewDelivery, { phase: 'delivered' | 'confirming' | 'finished' }>();
  const observedGrants = new WeakMap<PreparedSelection, { end: number; mode: ClosedReviewMode }>();
  let currentPreparation: PreparedSelection | undefined;
  let currentDelivery: ClosedReviewDelivery | undefined, lastClock = Date.now();
  function guard(owner?: ParentInteraction, lease?: AuthContextLease) {
    const result: unknown = assertCurrent();
    if (result !== undefined) {
      if (result && typeof result === 'object') { try { void Promise.prototype.then.call(result, undefined, () => undefined); } catch { /* Not a native Promise. */ } }
      return fail('stale');
    }
    const now = Date.now(); if (!time(now) || now < lastClock) return fail('stale'); lastClock = now;
    owner?.assertCurrent(); if (lease && !authContextLeaseIsCurrent(lease)) return fail('stale');
    return now;
  }
  function deadline(end: number, owner?: ParentInteraction, lease?: AuthContextLease) { if (guard(owner, lease) >= end) return fail('expired'); }
  async function observed<T>(owner: ParentInteraction, run: () => Promise<T>, lease?: AuthContextLease): Promise<T> {
    guard(owner, lease); const result = await run(); guard(owner, lease); return result;
  }
  function replaceDelivery() { if (currentDelivery) { const state = deliveries.get(currentDelivery); if (state) state.phase = 'finished'; } currentDelivery = undefined; }
  async function review(owner: ParentInteraction, mode: ClosedReviewMode, target: ClosedRunSelector, preparation?: PreparedSelection) {
    replaceDelivery();
    const reply = await observed(owner, () => closedApprovalFetch({ action: mode === 'shared-passkey' ? 'shared_review' : 'separate_review', ...target },
      owner, transport, preparation?.lease));
    // Shared review intentionally changed its own lease; the old lease must not
    // be checked after this captured, genuine closing transition.
    guard(owner, reply.lease);
    const value = metadata(captured(reply.value), ['format', 'version', 'stage', 'approvalMode', 'runId', 'deliveryId', 'recipient', ...bindingKeys,
      'policyId', 'selectionExpiresAtMs', 'expiresAtMs', 'projection', 'manifest', 'permissions', 'acknowledgementIsNotHumanComprehension', 'reviewSha256']);
    const child = metadata(value.recipient, ['childKey', 'name']), permission = metadata(value.permissions, ['provider', 'network', 'spendUsdMicros']);
    const childName = child.name, deliveryId = value.deliveryId, reviewHash = value.reviewSha256;
    const selectionExpiry = value.selectionExpiresAtMs, reviewExpiry = value.expiresAtMs, opaqueBinding = value.bindingSha256;
    if (value.format !== 'precepteur-p4-selected-review' || value.version !== 1 || value.stage !== 'closed-local-application'
      || value.approvalMode !== mode || value.runId !== target.runId || !opaque(deliveryId) || !digest(reviewHash) || !digest(opaqueBinding)
      || child.childKey !== target.childKey || typeof childName !== 'string' || !childName.trim() || childName.length > 40
      || value.policyId !== CLOSED_SELECTED_POLICY_ID || !time(selectionExpiry) || !time(reviewExpiry)
      || reviewExpiry > selectionExpiry || reviewExpiry > guard(owner, reply.lease) + 120_000
      || selectionExpiry > guard(owner, reply.lease) + 300_000 || permission.provider !== 'none' || permission.network !== false
      || permission.spendUsdMicros !== 0 || value.acknowledgementIsNotHumanComprehension !== true
      || authorizedCanonicalJson(value.manifest) !== authorizedCanonicalJson(CLOSED_AUTHORIZED_MANIFEST)) return fail('invalid-response');
    const envelope = metadata(value.projection, ['format', 'version', 'input']);
    if (envelope.format !== 'precepteur-p4-selected-projection' || envelope.version !== 1) return fail('invalid-response');
    const projection = captureSelectedProjection(envelope.input);
    const expected = { activityId: projection.input.activity.id, bindingSha256: opaqueBinding,
      projectionSha256: await observed(owner, () => authorizedDigest(projection), reply.lease),
      manifestSha256: await observed(owner, () => authorizedDigest(CLOSED_AUTHORIZED_MANIFEST), reply.lease) };
    sameBinding(value, expected);
    const { reviewSha256: _hash, ...model } = value;
    if (reviewHash !== await observed(owner, () => authorizedDigest(model), reply.lease)) return fail('invalid-response');
    if (preparation) {
      const request = preparations.get(preparation); if (!request) return fail('stale');
      sameBinding(value, preparation.summary);
      if (value.selectionExpiresAtMs !== preparation.summary.selectionExpiresAtMs
        || authorizedCanonicalJson(projection) !== authorizedCanonicalJson(request.projection)) return fail('invalid-response');
    }
    deadline(reviewExpiry, owner, reply.lease);
    const checkedReview: ClosedReviewModel = captured({ format: 'precepteur-p4-selected-review', version: 1, stage: 'closed-local-application',
      approvalMode: mode, runId: target.runId, deliveryId, recipient: { childKey: target.childKey, name: childName },
      activityId: expected.activityId, bindingSha256: expected.bindingSha256, projectionSha256: expected.projectionSha256,
      manifestSha256: expected.manifestSha256, policyId: CLOSED_SELECTED_POLICY_ID, selectionExpiresAtMs: selectionExpiry,
      expiresAtMs: reviewExpiry, projection, manifest: CLOSED_AUTHORIZED_MANIFEST,
      permissions: { provider: 'none', network: false, spendUsdMicros: 0 }, acknowledgementIsNotHumanComprehension: true, reviewSha256: reviewHash });
    const delivery = Object.freeze({ review: checkedReview, lease: reply.lease }) as ClosedReviewDelivery;
    deliveries.set(delivery, { phase: 'delivered' }); currentDelivery = delivery; return delivery;
  }
  return Object.freeze({
    async prepare(raw: unknown, signal?: AbortSignal): Promise<PreparedSelection> {
      const request = prepareWire(raw); guard(); replaceDelivery(); currentPreparation = undefined;
      return withParentInteraction(async owner => {
        guard(owner); const expected = { activityId: request.projection.input.activity.id, bindingSha256: request.bindingSha256,
          projectionSha256: await observed(owner, () => authorizedDigest(request.projection)),
          manifestSha256: await observed(owner, () => authorizedDigest(CLOSED_AUTHORIZED_MANIFEST)) };
        const reply = await observed(owner, () => closedApprovalFetch(request, owner, transport));
        const receivedAt = guard(owner, reply.lease), summary = prepared(reply.value, expected, receivedAt); deadline(summary.expiresAtMs, owner, reply.lease);
        const result = Object.freeze({ childKey: request.childKey, summary, lease: reply.lease }) as PreparedSelection;
        preparations.set(result, request); currentPreparation = result; return result;
      }, signal);
    },
    async observe(preparation: PreparedSelection, signal?: AbortSignal): Promise<ChildReviewObservation> {
      guard(); const request = preparations.get(preparation);
      if (!request || currentPreparation !== preparation) return fail('stale');
      deadline(preparation.summary.selectionExpiresAtMs, undefined, preparation.lease);
      return withParentInteraction(async owner => {
        deadline(preparation.summary.selectionExpiresAtMs, owner, preparation.lease);
        const reply = await observed(owner, () => closedApprovalFetch({ action: 'observe', childKey: request.childKey,
          runId: preparation.summary.runId }, owner, transport, preparation.lease), preparation.lease);
        deadline(preparation.summary.selectionExpiresAtMs, owner, preparation.lease);
        const value = metadata(captured(reply.value), ['format', 'version', 'childKey', 'runId', ...bindingKeys,
          'policyId', 'selectionExpiresAtMs', 'approval', 'approvalExpiresAtMs', 'approvalMode']);
        sameBinding(value, preparation.summary);
        if (value.format !== 'precepteur-p4-child-observation' || value.version !== 1 || value.childKey !== request.childKey
          || value.runId !== preparation.summary.runId || value.policyId !== CLOSED_SELECTED_POLICY_ID
          || value.selectionExpiresAtMs !== preparation.summary.selectionExpiresAtMs) return fail('invalid-response');
        const base = { format: 'precepteur-p4-child-observation' as const, version: 1 as const, childKey: request.childKey,
          runId: preparation.summary.runId, activityId: preparation.summary.activityId, policyId: CLOSED_SELECTED_POLICY_ID,
          bindingSha256: preparation.summary.bindingSha256, projectionSha256: preparation.summary.projectionSha256,
          manifestSha256: preparation.summary.manifestSha256, selectionExpiresAtMs: preparation.summary.selectionExpiresAtMs };
        const previous = observedGrants.get(preparation);
        if (value.approval === 'pending') {
          if (value.approvalExpiresAtMs !== null || value.approvalMode !== null || previous) return fail('invalid-response');
          return captured({ ...base, approval: 'pending' as const, approvalExpiresAtMs: null, approvalMode: null });
        }
        const end = value.approvalExpiresAtMs, mode = value.approvalMode;
        if (value.approval !== 'approved' || !time(end) || end > preparation.summary.selectionExpiresAtMs
          || (mode !== 'shared-passkey' && mode !== 'separate-reviewed-passkey')
          || (previous && (end > previous.end || mode !== previous.mode))) return fail('invalid-response');
        deadline(end, owner, preparation.lease);
        observedGrants.set(preparation, { end, mode });
        return captured({ ...base, approval: 'approved' as const, approvalExpiresAtMs: end, approvalMode: mode });
      }, signal);
    },
    async reviewShared(preparation: PreparedSelection, signal?: AbortSignal): Promise<ClosedReviewDelivery> {
      guard(); const request = preparations.get(preparation); if (!request) return Promise.reject(new ClosedApprovalClientError('stale'));
      deadline(preparation.summary.expiresAtMs, undefined, preparation.lease);
      return withParentInteraction(owner => review(owner, 'shared-passkey', { childKey: request.childKey, runId: preparation.summary.runId }, preparation), signal);
    },
    async reviewSeparate(raw: ClosedRunSelector, signal?: AbortSignal): Promise<ClosedReviewDelivery> {
      const target = selector(raw); guard(); return withParentInteraction(owner => review(owner, 'separate-reviewed-passkey', target), signal);
    },
    async confirm(delivery: ClosedReviewDelivery, signal?: AbortSignal): Promise<ApprovedSelection> {
      guard(); const state = deliveries.get(delivery);
      if (!state || state.phase !== 'delivered' || currentDelivery !== delivery) return Promise.reject(new ClosedApprovalClientError('used'));
      deadline(delivery.review.expiresAtMs, undefined, delivery.lease); state.phase = 'confirming';
      return withParentInteraction(async owner => {
        const review = delivery.review, prefix = review.approvalMode === 'shared-passkey' ? 'shared' : 'separate';
        const receipt = { childKey: review.recipient.childKey, runId: review.runId, deliveryId: review.deliveryId, reviewSha256: review.reviewSha256 };
        try {
          deadline(review.expiresAtMs, owner, delivery.lease);
          const ack = await observed(owner, () => closedApprovalFetch({ action: prefix === 'shared' ? 'review_ack' : 'separate_ack', ...receipt }, owner, transport, delivery.lease), delivery.lease);
          const acknowledged = metadata(captured(ack.value), ['runId', 'deliveryId', 'reviewSha256', 'acknowledged', 'expiresAtMs']);
          if (acknowledged.runId !== review.runId || acknowledged.deliveryId !== review.deliveryId || acknowledged.reviewSha256 !== review.reviewSha256
            || acknowledged.acknowledged !== true || acknowledged.expiresAtMs !== review.expiresAtMs) return fail('invalid-response');
          deadline(review.expiresAtMs, owner, delivery.lease);
          const available = await observed(owner, () => closedApprovalFetch({ action: `${prefix}_options`, ...receipt }, owner, transport, delivery.lease), delivery.lease);
          const challenge = options(available.value, review); deadline(challenge.expiresAtMs, owner, delivery.lease);
          const response = await observed(owner, () => owner.authenticate(challenge.options, challenge.expiresAtMs), delivery.lease);
          deadline(challenge.expiresAtMs, owner, delivery.lease);
          const verified = await observed(owner, () => closedApprovalFetch({ action: `${prefix}_verify`, ...receipt, challengeId: challenge.challengeId, response }, owner, transport, delivery.lease), delivery.lease);
          const value = metadata(captured(verified.value), ['runId', 'status', 'expiresAtMs', 'approvalExpiresAtMs', 'selectionExpiresAtMs']);
          if (value.runId !== review.runId || value.status !== 'approved' || !time(value.expiresAtMs) || value.approvalExpiresAtMs !== value.expiresAtMs
            || value.selectionExpiresAtMs !== review.selectionExpiresAtMs || value.expiresAtMs > review.selectionExpiresAtMs) return fail('invalid-response');
          deadline(value.expiresAtMs, owner, delivery.lease);
          return captured({ runId: review.runId, status: 'approved' as const, expiresAtMs: value.expiresAtMs,
            approvalExpiresAtMs: value.expiresAtMs, selectionExpiresAtMs: review.selectionExpiresAtMs });
        } finally { state.phase = 'finished'; }
      }, signal).finally(() => { state.phase = 'finished'; });
    },
  });
}
export type ClosedApprovalClient = ReturnType<typeof createClosedApprovalClient>;
