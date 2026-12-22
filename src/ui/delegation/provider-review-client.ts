'use client';

/** Same browser ceremony, provider REVIEW data only. No setup, observation, grant or producer. */
import { authorizedCanonicalJson, captureAuthorizedJson } from '@/engines/delegation/projection-json';
import { prepareProviderSelection } from '@/engines/delegation/provider-selection';
import { buildSelectedAnthropicRequest } from '@/engines/delegation/provider-anthropic-wire';
import { providerReviewFetch, withParentInteraction, parentSessionClock,
  type ParentInteraction, type ParentSessionClock, type ProviderReviewRequestPort } from '@/ui/agent/client';
import { authContextLeaseIsCurrent, type AuthContextLease } from '@/ui/agent/auth-context';
import { captureProviderReviewResponse, providerReviewDigest, type DeliveredProviderReview,
  type ProviderPreparedResponse, type ProviderReviewUvCompleted } from './provider-review-response';

export class ProviderReviewClientError extends Error {
  constructor(readonly code: 'input' | 'response' | 'stale' | 'expired' | 'used') {
    super('Cette relecture doit être reprise depuis sa sélection et sa connexion actuelles.'); this.name = 'ProviderReviewClientError';
  }
}
function fail(code: ProviderReviewClientError['code']): never { throw new ProviderReviewClientError(code); }
declare const preparationBrand: unique symbol;
declare const deliveryBrand: unique symbol;
export interface ProviderPreparedSelection { readonly [preparationBrand]: true; readonly summary: Readonly<ProviderPreparedResponse> }
export interface ProviderReviewDelivery { readonly [deliveryBrand]: true; readonly review: DeliveredProviderReview }
interface SelectionRequest { childKey: string; selection: unknown; bindingSha256: string }
interface Preparation { request: SelectionRequest; projectionSha256: string; source: () => void; lease: AuthContextLease;
  deadline: ParentSessionClock; summary: ProviderPreparedResponse }
interface Delivery { review: DeliveredProviderReview; lease: AuthContextLease; source?: () => void;
  preparation?: ProviderPreparedSelection; deadline: ParentSessionClock; phase: 'delivered' | 'confirming' | 'finished' }
type Target = ProviderPreparedSelection | ProviderReviewDelivery;
interface Operation { controller: AbortController; revision: number; started: ParentSessionClock; deadline: ParentSessionClock;
  source?: () => void; target?: Target; release(): void }
const hex = (raw: unknown): raw is string => typeof raw === 'string' && /^[a-f0-9]{64}$/.test(raw);
const id = (raw: unknown): raw is string => typeof raw === 'string' && /^[A-Za-z0-9_-]{1,120}$/.test(raw);
const childKey = (raw: unknown): raw is string => typeof raw === 'string' && /^[a-z0-9-]{1,40}$/.test(raw);
function capture<T>(raw: T): T {
  try { const value = captureAuthorizedJson(raw);
    if (new TextEncoder().encode(authorizedCanonicalJson(value)).byteLength > 65_536) return fail('input'); return value;
  } catch { return fail('input'); }
}
function fields(raw: unknown, expected: readonly string[]): Record<string, unknown> {
  const value = capture(raw);
  if (!value || typeof value !== 'object' || Array.isArray(value)) return fail('input');
  const actual = Object.keys(value); if (actual.length !== expected.length || actual.some(k => !expected.includes(k))) return fail('input');
  return value as Record<string, unknown>;
}
function local(check: () => void) {
  const result: unknown = check();
  if (result !== undefined) {
    if (result && typeof result === 'object') { try { void Promise.prototype.then.call(result, undefined, () => undefined); } catch { /* Not a native Promise. */ } }
    return fail('stale');
  }
}
function anchor(end: number, started: ParentSessionClock): ParentSessionClock {
  if (!Number.isSafeInteger(end) || end <= started.wall) return fail('expired');
  const monotonic = started.monotonic + end - started.wall; if (!Number.isFinite(monotonic)) return fail('response');
  return { wall: end, monotonic };
}
function minimum(a: ParentSessionClock, b: ParentSessionClock): ParentSessionClock {
  return { wall: Math.min(a.wall, b.wall), monotonic: Math.min(a.monotonic, b.monotonic) };
}
async function digest(text: string) {
  const bytes = new TextEncoder().encode(text), subtle = globalThis.crypto?.subtle; if (!subtle) return fail('response');
  const result = await subtle.digest('SHA-256', bytes); if (result.byteLength !== 32) return fail('response');
  return Array.from(new Uint8Array(result), b => b.toString(16).padStart(2, '0')).join('');
}

/** Guards only revoke LOCAL work. They never attest source, parent, policy, budget or UV. */
export function createProviderReviewClient(config: { transport: ProviderReviewRequestPort['transport']; assertViewCurrent(): void }) {
  const transportMethod = config.transport, viewMethod = config.assertViewCurrent;
  if (typeof transportMethod !== 'function' || typeof viewMethod !== 'function') return fail('input');
  const transport: ProviderReviewRequestPort['transport'] = request => transportMethod.call(config, request);
  const viewCurrent = () => viewMethod.call(config);
  let preparations = new WeakMap<ProviderPreparedSelection, Preparation>(), deliveries = new WeakMap<ProviderReviewDelivery, Delivery>();
  let currentPreparation: ProviderPreparedSelection | undefined, currentDelivery: ProviderReviewDelivery | undefined;
  let active: Operation | undefined, revision = 0, closed = false, last = parentSessionClock();
  if (!Number.isSafeInteger(last.wall) || last.wall < 0 || !Number.isFinite(last.monotonic) || last.monotonic < 0) return fail('stale');
  function clock() {
    const next = parentSessionClock();
    if (!Number.isSafeInteger(next.wall) || next.wall < 0 || !Number.isFinite(next.monotonic) || next.monotonic < 0
      || next.wall < last.wall || next.monotonic < last.monotonic) return fail('stale'); last = next; return next;
  }
  function available() { if (closed) return fail('stale'); local(viewCurrent); return clock(); }
  function finishDelivery() {
    if (currentDelivery) { const d = deliveries.get(currentDelivery); if (d) d.phase = 'finished'; }
    currentDelivery = undefined;
  }
  function start(signal?: AbortSignal, source?: () => void, target?: Target): Operation {
    const started = available(); signal?.throwIfAborted(); if (source) local(source);
    active?.controller.abort(); const controller = new AbortController(), own = ++revision;
    const abort = () => controller.abort(signal?.reason); signal?.addEventListener('abort', abort, { once: true }); if (signal?.aborted) abort();
    const op: Operation = { controller, revision: own, started, deadline: anchor(started.wall + 30_000, started), source, target,
      release() { signal?.removeEventListener('abort', abort); if (active === op) active = undefined; } };
    active = op; return op;
  }
  function guard(op: Operation, owner?: ParentInteraction, lease?: AuthContextLease, end = op.deadline) {
    const now = available(); if (op.source) local(op.source);
    if (op.revision !== revision || active !== op || op.controller.signal.aborted) return fail('stale');
    owner?.assertCurrent(); if (lease && !authContextLeaseIsCurrent(lease)) return fail('stale');
    if (now.wall >= end.wall || now.monotonic >= end.monotonic) return fail('expired'); return now;
  }
  async function wait<T>(op: Operation, owner: ParentInteraction, run: () => Promise<T>, lease?: AuthContextLease, end = op.deadline): Promise<T> {
    const now = guard(op, owner, lease, end); let abort: (() => void) | undefined, timer: ReturnType<typeof setTimeout> | undefined;
    const stopped = new Promise<never>((_, reject) => {
      abort = () => reject(new ProviderReviewClientError('stale'));
      owner.signal.addEventListener('abort', abort, { once: true }); if (owner.signal.aborted) abort();
      timer = setTimeout(() => { reject(new ProviderReviewClientError('expired')); op.controller.abort(); },
        Math.max(0, Math.min(end.wall - now.wall, end.monotonic - now.monotonic)));
    });
    try {
      // Handlers are installed before any thunk/crypto/SDK/transport can start.
      const pending = Promise.resolve().then(() => { guard(op, owner, lease, end); return run(); });
      const result = await Promise.race([pending, stopped]); guard(op, owner, lease, end); return result;
    } finally { clearTimeout(timer); if (abort) owner.signal.removeEventListener('abort', abort); }
  }
  const requestPort = (op: Operation) => ({ transport, assertCurrent() { guard(op); } });
  function preparation(raw: ProviderPreparedSelection) {
    const value = preparations.get(raw); if (!value || currentPreparation !== raw) return fail('stale');
    return value;
  }
  function reference(value: DeliveredProviderReview) {
    const p = value.protocol; return { childKey: p.childKey, runId: p.runId, deliveryId: p.deliveryId, reviewSha256: value.reviewSha256 };
  }
  async function integrity(op: Operation, owner: ParentInteraction, review: DeliveredProviderReview, lease: AuthContextLease) {
    const selected = review.parent.selection, wire = buildSelectedAnthropicRequest(selected), p = review.protocol;
    const hashes = await wait(op, owner, () => Promise.all([
      providerReviewDigest(review), digest(authorizedCanonicalJson(selected)), digest(wire.body.system),
      digest(authorizedCanonicalJson(wire.body.output_config.format.schema)), digest(authorizedCanonicalJson(wire.body.tools ?? [])), digest(JSON.stringify(wire.body)),
    ]), lease);
    if (hashes[0] !== review.reviewSha256 || hashes[1] !== p.binding.projectionSha256 || hashes[2] !== p.provider.systemUtf8Sha256
      || hashes[3] !== p.provider.schemaCanonicalSha256 || hashes[4] !== p.provider.toolsCanonicalSha256 || hashes[5] !== p.provider.initialBodyJsonSha256) return fail('response');
  }
  async function review(op: Operation, owner: ParentInteraction, mode: DeliveredProviderReview['protocol']['mode'],
    target: { childKey: string; runId: string }, previous?: Preparation): Promise<ProviderReviewDelivery> {
    if (previous) guard(op, owner, previous.lease);
    // Shared handoff must be allowed to replace its own lease before our post-await guard.
    const response = await wait(op, owner, () => providerReviewFetch({ action: mode === 'shared-passkey' ? 'shared_review' : 'separate_review', ...target },
      owner, requestPort(op), previous?.lease));
    guard(op, owner, response.lease);
    const value = captureProviderReviewResponse(response.value); if (value.stage !== 'review') return fail('response');
    const p = value.protocol;
    if (p.mode !== mode || p.childKey !== target.childKey || p.runId !== target.runId) return fail('response');
    if (previous && (p.selectionExpiresAtMs !== previous.summary.selectionExpiresAtMs || p.binding.bindingSha256 !== previous.request.bindingSha256
      || p.binding.projectionSha256 !== previous.projectionSha256 || authorizedCanonicalJson(value.parent.selection) !== authorizedCanonicalJson(previous.request.selection))) return fail('response');
    op.deadline = minimum(op.deadline, anchor(p.expiresAtMs, op.started)); guard(op, owner, response.lease);
    await integrity(op, owner, value, response.lease); guard(op, owner, response.lease);
    const delivery = Object.freeze({ review: value }) as ProviderReviewDelivery;
    deliveries.set(delivery, { review: value, lease: response.lease, source: previous?.source,
      preparation: previous ? currentPreparation : undefined,
      deadline: anchor(p.expiresAtMs, op.started), phase: 'delivered' });
    if (previous) previous.lease = response.lease; currentDelivery = delivery; return delivery;
  }
  return Object.freeze({
    async prepare(raw: unknown, source: { assertSourceCurrent(): void }, signal?: AbortSignal): Promise<ProviderPreparedSelection> {
      const value = fields(raw, ['childKey', 'selection', 'bindingSha256']), sourceMethod = source?.assertSourceCurrent;
      if (!childKey(value.childKey) || !hex(value.bindingSha256) || typeof sourceMethod !== 'function') return fail('input');
      const sourceCurrent = () => sourceMethod.call(source);
      const selected = prepareProviderSelection(value.selection); if (selected.kind !== 'reviewable') return fail('input');
      const input = capture({ childKey: value.childKey, selection: selected.selection, bindingSha256: value.bindingSha256 });
      const op = start(signal, sourceCurrent); finishDelivery(); currentPreparation = undefined;
      try { return await withParentInteraction(async owner => {
        const projectionSha256 = await wait(op, owner, () => digest(authorizedCanonicalJson(input.selection)));
        const reply = await wait(op, owner, () => providerReviewFetch({ action: 'prepare', ...input }, owner, requestPort(op)));
        const now = guard(op, owner, reply.lease), summary = captureProviderReviewResponse(reply.value);
        if (summary.stage !== 'prepared' || summary.childKey !== input.childKey || !id(summary.runId)
          || summary.selectionExpiresAtMs > op.started.wall + Math.max(now.wall - op.started.wall, now.monotonic - op.started.monotonic) + 300_000) return fail('response');
        const deadline = anchor(summary.selectionExpiresAtMs, op.started); guard(op, owner, reply.lease, deadline);
        const result = Object.freeze({ summary }) as ProviderPreparedSelection;
        preparations.set(result, { request: input, source: sourceCurrent, projectionSha256, lease: reply.lease, deadline, summary }); currentPreparation = result;
        return result;
      }, op.controller.signal); } finally { op.release(); }
    },
    async reviewShared(raw: ProviderPreparedSelection, signal?: AbortSignal): Promise<ProviderReviewDelivery> {
      const previous = preparation(raw), op = start(signal, previous.source, raw); finishDelivery(); op.deadline = minimum(op.deadline, previous.deadline);
      try { return await withParentInteraction(owner => review(op, owner, 'shared-passkey', { childKey: previous.request.childKey, runId: previous.summary.runId }, previous), op.controller.signal); }
      finally { op.release(); }
    },
    async reviewSeparate(raw: { childKey: string; runId: string }, signal?: AbortSignal): Promise<ProviderReviewDelivery> {
      const target = fields(raw, ['childKey', 'runId']); if (!childKey(target.childKey) || !id(target.runId)) return fail('input');
      const input = { childKey: target.childKey, runId: target.runId }, op = start(signal); finishDelivery(); currentPreparation = undefined;
      try { return await withParentInteraction(owner => review(op, owner, 'separate-reviewed-passkey', input), op.controller.signal); }
      finally { op.release(); }
    },
    async confirm(raw: ProviderReviewDelivery, parentDeclarations: unknown, signal?: AbortSignal): Promise<ProviderReviewUvCompleted> {
      const delivery = deliveries.get(raw); if (!delivery || currentDelivery !== raw || delivery.phase !== 'delivered') return fail('used');
      delivery.phase = 'confirming'; let op: Operation | undefined;
      try {
        const declared = capture(parentDeclarations), required = delivery.review.parent.declarations.map(d => d.id);
        if (!Array.isArray(declared) || declared.length !== required.length || new Set(declared).size !== declared.length || declared.some(id => !required.includes(id))) return fail('input');
        const current = start(signal, delivery.source, raw); op = current; current.deadline = delivery.deadline;
        return await withParentInteraction(async owner => {
          const op = current;
          const lease = delivery.lease, view = delivery.review, ref = reference(view), prefix = view.protocol.mode === 'shared-passkey' ? 'shared' : 'separate';
          guard(op, owner, lease);
          const ack = await wait(op, owner, () => providerReviewFetch({ action: `${prefix}_ack`, ...ref, parentDeclarations: declared }, owner, requestPort(op), lease), lease);
          const acknowledged = captureProviderReviewResponse(ack.value);
          if (acknowledged.stage !== 'acknowledged' || authorizedCanonicalJson(acknowledged.parentDeclarations) !== authorizedCanonicalJson(required)) return fail('response');
          sameReference(acknowledged, view, true); guard(op, owner, lease);
          const optionsStart = clock();
          const available = await wait(op, owner, () => providerReviewFetch({ action: `${prefix}_options`, ...ref }, owner, requestPort(op), lease), lease);
          const challenge = captureProviderReviewResponse(available.value); if (challenge.stage !== 'options') return fail('response');
          sameReference(challenge, view, true); if (challenge.options.rpId !== window.location.hostname) return fail('response');
          // Public expiresAtMs is the DELIVERY expiry. Only the SDK receives this
          // conservative timeout bound, anchored BEFORE the options request.
          const sdkEnd = minimum(delivery.deadline, anchor(optionsStart.wall + challenge.options.timeout, optionsStart));
          guard(op, owner, lease, sdkEnd);
          const assertion = await wait(op, owner, () => owner.authenticate(challenge.options, sdkEnd.wall), lease, sdkEnd);
          guard(op, owner, lease);
          const verified = await wait(op, owner, () => providerReviewFetch({ action: `${prefix}_verify`, ...ref,
            challengeId: challenge.challengeId, response: assertion }, owner, requestPort(op), lease), lease);
          const completed = captureProviderReviewResponse(verified.value); if (completed.stage !== 'review-uv-completed' || completed.challengeId !== challenge.challengeId) return fail('response');
          sameReference(completed, view, false);
          // SDK timeout is NOT a grant/nonce/completion deadline. The real server
          // may finish verification later, still under the delivery and its nonce.
          guard(op, owner, lease, minimum(delivery.deadline, anchor(completed.expiresAtMs, op.started))); return completed;
        }, current.controller.signal);
      } finally { delivery.phase = 'finished'; op?.release(); }
    },
    cancel(target: Target) {
      const p = preparations.get(target as ProviderPreparedSelection), d = deliveries.get(target as ProviderReviewDelivery);
      if (!p && !d) return fail('stale'); if (d) d.phase = 'finished';
      if (p && currentDelivery) {
        const related = deliveries.get(currentDelivery);
        if (related?.preparation === target) {
          related.phase = 'finished'; if (active?.target === currentDelivery) active.controller.abort(); currentDelivery = undefined;
        }
      }
      if (currentDelivery === target) currentDelivery = undefined;
      if (currentPreparation === target) currentPreparation = undefined;
      if (active?.target === target) active.controller.abort();
    },
    close() { if (closed) return; closed = true; revision++; active?.controller.abort(); active = undefined;
      preparations = new WeakMap(); deliveries = new WeakMap(); currentPreparation = undefined; currentDelivery = undefined; },
  });
}
function sameReference(value: { childKey: string; runId: string; deliveryId: string; reviewSha256: string; expiresAtMs: number }, review: DeliveredProviderReview, exact: boolean) {
  const p = review.protocol;
  if (value.childKey !== p.childKey || value.runId !== p.runId || value.deliveryId !== p.deliveryId || value.reviewSha256 !== review.reviewSha256
    || (exact ? value.expiresAtMs !== p.expiresAtMs : value.expiresAtMs > p.expiresAtMs)) return fail('response');
}
