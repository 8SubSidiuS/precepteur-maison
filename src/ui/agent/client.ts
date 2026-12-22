"use client";
import {
  startAuthentication,
  startRegistration,
  WebAuthnAbortService,
} from "@simplewebauthn/browser";
import { LEGACY_PARENT_SESSION_MS, PARENT_SESSION_MAX_MS } from "@/shared/agent/auth-session";
import {
  AUTH_CONTEXT_INTERRUPTED_EVENT, authContextHeaders, authContextLeaseIsCurrent,
  captureSharedReviewTransition, ensureAuthContext, invalidateAuthContext,
  captureProviderReviewTransition,
  observeAuthContextResponse, observeSharedReviewClosure, repairAuthContext,
  type AuthContextLease,
} from './auth-context';
import { captureAuthorizedJson } from '@/engines/delegation/projection-json';
import { noteSiteSignIn, SITE_SIGN_IN_TEXT } from '@/ui/lib/siteGate';
export { PARENT_SESSION_MAX_MS } from "@/shared/agent/auth-session";
export const AGENT_SESSION_EXPIRED_EVENT = "precepteur:agent-session-expired";
export const AGENT_SESSION_CONFIRMED_EVENT =
  "precepteur:agent-session-confirmed";
export type ParentSessionClock = { wall: number; monotonic: number };
export const parentSessionClock = (): ParentSessionClock => ({
  wall: Date.now(),
  monotonic: performance.now(),
});
export function parentSessionDeadline(
  remaining: unknown,
  startedAt: ParentSessionClock,
): ParentSessionClock {
  const duration =
    typeof remaining === "number" && Number.isFinite(remaining)
      ? Math.max(0, Math.min(remaining, PARENT_SESSION_MAX_MS))
      : LEGACY_PARENT_SESSION_MS;
  const now = parentSessionClock();
  const elapsed = Math.max(
    0,
    now.wall - startedAt.wall,
    now.monotonic - startedAt.monotonic,
  );
  const left = Math.max(0, duration - elapsed);
  return { wall: now.wall + left, monotonic: now.monotonic + left };
}
export function remainingParentSessionMs(deadline: ParentSessionClock): number {
  return Math.max(
    0,
    Math.min(
      PARENT_SESSION_MAX_MS,
      deadline.wall - Date.now(),
      deadline.monotonic - performance.now(),
    ),
  );
}
function confirmedSession(remaining: unknown, startedAt: ParentSessionClock) {
  const confirmation = {
    deadline: parentSessionDeadline(remaining, startedAt),
  };
  window.dispatchEvent(
    new CustomEvent(AGENT_SESSION_CONFIRMED_EVENT, { detail: confirmation }),
  );
  return confirmation;
}
export class AgentHttpError extends Error {
  constructor(
    message: string,
    public readonly status: number,
  ) {
    super(message);
    this.name = "AgentHttpError";
  }
}
const AUTH_REQUEST_TIMEOUT_MS = 30_000;
const PASSKEY_CEREMONY_TIMEOUT_MS = 90_000;
/** A provider can ignore WebAuthn's timeout or an abort; only the race may continue. */
async function withDeadline<T>(
  run: () => Promise<T>,
  delay: number,
  message: string,
  cancel: () => void,
  signal?: AbortSignal,
): Promise<T> {
  signal?.throwIfAborted();
  const startedAt = parentSessionClock();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let abort: (() => void) | undefined;
  let settled = false;
  const cancelSafely = () => {
    try {
      cancel();
    } catch {
      // The deadline still releases the caller if an extension throws.
    }
  };
  const expired = new Promise<never>((_, reject) => {
    const stop = (error: Error) => {
      if (settled) return;
      settled = true;
      reject(error);
      cancelSafely();
    };
    timer = setTimeout(() => stop(new Error(message)), delay);
    abort = () =>
      stop(signal?.reason instanceof Error
        ? signal.reason
        : new Error("La confirmation a été annulée."));
    signal?.addEventListener("abort", abort, { once: true });
  });
  try {
    const result = await Promise.race([run(), expired]);
    signal?.throwIfAborted();
    const now = parentSessionClock();
    // Timers can be suspended in background tabs. A late result must still fail.
    if (
      Math.max(now.wall - startedAt.wall, now.monotonic - startedAt.monotonic) >= delay
    ) {
      cancelSafely();
      throw new Error(message);
    }
    return result;
  } finally {
    settled = true;
    clearTimeout(timer);
    if (abort) signal?.removeEventListener("abort", abort);
  }
}
let ceremony = 0;
function confirmPasskey<T>(run: () => Promise<T>, signal: AbortSignal, delay = PASSKEY_CEREMONY_TIMEOUT_MS) {
  const current = ++ceremony;
  return withDeadline(
    run,
    Math.min(PASSKEY_CEREMONY_TIMEOUT_MS, delay),
    "La confirmation a pris trop de temps. Si aucune fenêtre ne s’est ouverte, cherchez la demande de clé d’accès dans votre navigateur ou votre gestionnaire de mots de passe, puis réessayez.",
    () => {
      // A superseded request must never cancel a newer ceremony.
      if (current === ceremony) WebAuthnAbortService.cancelCeremony();
    },
    signal,
  );
}
/** Le navigateur et la bibliothèque parlent anglais : on garde le nom de l’erreur, jamais son texte. */
function passkeyRefused(cause: unknown): never {
  const name = cause instanceof Error || cause instanceof DOMException ? cause.name : "";
  const error = new Error(name === "NotAllowedError"
    ? "La demande de clé d’accès a été annulée ou a pris trop de temps. Réessayez, puis validez la fenêtre qui s’ouvre."
    : name === "InvalidStateError"
      ? "Cet appareil a déjà une clé d’accès pour Précepteur. Ajoutez la nouvelle clé depuis un autre appareil."
      : "Ce navigateur n’a pas pu utiliser de clé d’accès. Mettez-le à jour, ou essayez avec un autre appareil.", { cause });
  if (name) error.name = name;
  throw error;
}
let parentAttempt: AbortController | undefined;
let contextListenerAttached = false;
function attachContextListener() {
  if (!contextListenerAttached && typeof window !== 'undefined') {
    contextListenerAttached = true;
    window.addEventListener(AUTH_CONTEXT_INTERRUPTED_EVENT, () => {
      parentAttempt?.abort(new Error("La connexion parent a été fermée dans un autre onglet."));
      window.dispatchEvent(new Event(AGENT_SESSION_EXPIRED_EVENT));
    });
  }
}
function beginParentAttempt() {
  attachContextListener();
  parentAttempt?.abort(
    new Error("Une nouvelle confirmation a remplacé cette demande."),
  );
  const attempt = new AbortController();
  parentAttempt = attempt;
  return attempt;
}
function endParentAttempt(attempt: AbortController) {
  if (parentAttempt === attempt) parentAttempt = undefined;
}

export interface ParentInteraction {
  readonly signal: AbortSignal;
  assertCurrent(): void;
  authenticate(optionsJSON: Parameters<typeof startAuthentication>[0]['optionsJSON'], nonceExpiresAtMs: number): Promise<Awaited<ReturnType<typeof startAuthentication>>>;
}
interface InteractionState { readonly controller: AbortController; active: boolean }
const interactions = new WeakMap<ParentInteraction, InteractionState>();
function staleInteraction(): Error { return new Error('Cette confirmation a été interrompue ou remplacée. Reprenez votre action.'); }

/**
 * One actual slot shared with login/logout/registration, never a second UV
 * owner. Callers release it during human reading and reacquire on confirmation.
 */
export async function withParentInteraction<T>(work: (owner: ParentInteraction) => Promise<T>, signal?: AbortSignal): Promise<T> {
  if (typeof work !== 'function') throw staleInteraction();
  signal?.throwIfAborted();
  const controller = beginParentAttempt(), state: InteractionState = { controller, active: true };
  const stop = () => controller.abort(signal?.reason);
  signal?.addEventListener('abort', stop, { once: true });
  if (signal?.aborted) stop();
  let authenticationStarted = false;
  const assertCurrent = () => {
    if (!state.active || parentAttempt !== controller) throw staleInteraction();
    controller.signal.throwIfAborted();
  };
  const owner: ParentInteraction = Object.freeze({
    signal: controller.signal,
    assertCurrent,
    async authenticate(raw: Parameters<typeof startAuthentication>[0]['optionsJSON'], nonceExpiresAtMs: number) {
      assertCurrent();
      const started = Date.now();
      if (authenticationStarted || !Number.isSafeInteger(nonceExpiresAtMs) || nonceExpiresAtMs <= started) throw staleInteraction();
      const optionsJSON = captureClosedJson(raw);
      assertCurrent();
      const now = Date.now();
      if (now < started || now >= nonceExpiresAtMs) throw staleInteraction();
      authenticationStarted = true;
      const response = await confirmPasskey(() => {
        assertCurrent();
        return startAuthentication({ optionsJSON });
      }, controller.signal, nonceExpiresAtMs - now);
      assertCurrent();
      if (Date.now() < now || Date.now() >= nonceExpiresAtMs) throw staleInteraction();
      return response; // No administrative session or confirmation event is created.
    },
  });
  interactions.set(owner, state);
  try { assertCurrent(); const value = await work(owner); assertCurrent(); return value; }
  finally { state.active = false; signal?.removeEventListener('abort', stop); endParentAttempt(controller); }
}

/**
 * Inert JSON wire copy. Object undefined fields are omitted, as on the real
 * SDK's optional userHandle/attachment; array holes/undefined remain errors.
 * No getter, toJSON, symbol or foreign prototype is consulted by serialization.
 */
function captureClosedJson<T>(raw: T): T {
  let nodes = 0, bytes = 0;
  const encoder = new TextEncoder(), ancestors = new Set<object>();
  const add = (text: string) => { bytes += encoder.encode(text).byteLength; if (bytes > 65_536) throw staleInteraction(); };
  function visit(value: unknown, depth: number): unknown {
    if (++nodes > 12_000 || depth > 28) throw staleInteraction();
    if (typeof value === 'string') { add(value); return value; }
    if (value === null || typeof value === 'boolean') return value;
    if (typeof value === 'number' && Number.isFinite(value) && !Object.is(value, -0)) return value;
    if (!value || typeof value !== 'object' || ancestors.has(value) || Object.getOwnPropertySymbols(value).length) throw staleInteraction();
    const array = Array.isArray(value), proto = Object.getPrototypeOf(value);
    if (proto !== (array ? Array.prototype : Object.prototype) && !(proto === null && !array)) throw staleInteraction();
    const fields = Object.getOwnPropertyDescriptors(value), keys = Object.keys(fields);
    const length = array ? fields.length?.value : 0;
    if (array && (!Number.isSafeInteger(length) || length > 12_000 || keys.length !== length + 1)) throw staleInteraction();
    const result: unknown[] | Record<string, unknown> = array ? [] : {};
    ancestors.add(value);
    try {
      for (const key of keys) {
        if (array && key === 'length') continue;
        add(key);
        const field = fields[key];
        if (!field.enumerable || !('value' in field) || ['__proto__', 'prototype', 'constructor', 'toJSON'].includes(key)
          || (array && (!/^(0|[1-9][0-9]*)$/.test(key) || Number(key) >= length))) throw staleInteraction();
        if (field.value === undefined && !array) continue;
        Object.defineProperty(result, key, { value: visit(field.value, depth + 1), enumerable: true });
      }
      return Object.freeze(result);
    } finally { ancestors.delete(value); }
  }
  return visit(raw, 0) as T;
}
const CLOSED_APPROVAL_PATH = 'delegation/approval';
const closedApprovalActions = new Set(['prepare', 'shared_review', 'separate_review', 'review_ack', 'shared_options', 'shared_verify', 'separate_ack', 'separate_options', 'separate_verify', 'observe']);
const initialApprovalActions = new Set(['prepare', 'shared_review', 'separate_review']);

/** Private injection only: no endpoint mounting, default network or provider. */
export async function closedApprovalFetch(raw: unknown, owner: ParentInteraction, transport: (request: Request) => Promise<Response>, expectedLease?: AuthContextLease): Promise<{ value: unknown; lease: AuthContextLease }> {
  const state = interactions.get(owner);
  if (!state || typeof transport !== 'function') throw staleInteraction();
  owner.assertCurrent();
  const body = captureClosedJson(raw);
  if (!body || typeof body !== 'object' || Array.isArray(body) || !('action' in body) || typeof body.action !== 'string'
    || !closedApprovalActions.has(body.action)) throw staleInteraction();
  const action = body.action, serializedBody = JSON.stringify(body);
  if (new TextEncoder().encode(serializedBody).byteLength > 65_536) throw staleInteraction();
  const expected = expectedLease ? captureClosedJson(expectedLease) : undefined;
  if ((!expected && !initialApprovalActions.has(action)) || (expected && !authContextLeaseIsCurrent(expected))) throw staleInteraction();
  const transition = action === 'shared_review' ? captureSharedReviewTransition(CLOSED_APPROVAL_PATH, 'POST', serializedBody) : undefined;
  const network = new AbortController();
  try {
    return await withDeadline(async () => {
      let context = expected ?? await ensureAuthContext(network.signal);
      owner.assertCurrent();
      if (!authContextLeaseIsCurrent(context)) throw staleInteraction();
      const response = await transport(new Request(new URL(`/api/agent/${CLOSED_APPROVAL_PATH}`, window.location.href), {
        method: 'POST', cache: 'no-store', credentials: 'same-origin', headers: { ...authContextHeaders(context), 'Content-Type': 'application/json' },
        body: serializedBody, signal: network.signal,
      }));
      // Closing headers remain security-relevant even after abort, a superseding
      // attempt, a failed HTTP action or an unreadable/late JSON body.
      let closed = false;
      if (transition) {
        const observed = observeSharedReviewClosure(response, context, transition);
        context = observed.lease; closed = observed.closed;
        if (closed) {
          if (parentAttempt && parentAttempt !== state.controller) parentAttempt.abort(staleInteraction());
          window.dispatchEvent(new Event(AGENT_SESSION_EXPIRED_EVENT));
        }
      } else if (response.ok || response.headers.get('x-precepteur-auth-fenced') === '1') {
        context = observeAuthContextResponse(response, context);
      }
      if (response.status === 401 && !closed && authContextLeaseIsCurrent(context)) {
        invalidateAuthContext(); window.dispatchEvent(new Event(AGENT_SESSION_EXPIRED_EVENT));
      }
      owner.assertCurrent(); network.signal.throwIfAborted();
      if (!authContextLeaseIsCurrent(context)) throw staleInteraction();
      const value: unknown = await response.json().catch(() => null);
      owner.assertCurrent(); network.signal.throwIfAborted();
      if (!authContextLeaseIsCurrent(context)) throw staleInteraction();
      if (!response.ok) {
        const message = value && typeof value === 'object' && 'message' in value && typeof value.message === 'string'
          ? value.message : 'La confirmation de cette sélection a été refusée.';
        throw new AgentHttpError(message, response.status);
      }
      if (value === null) throw new AgentHttpError('La réponse de confirmation est illisible.', 502);
      return { value, lease: context };
    }, AUTH_REQUEST_TIMEOUT_MS, 'Le délai de confirmation de cette relecture a expiré. Rien ne repartira tout seul.', () => network.abort(), owner.signal);
  } finally { network.abort(); }
}

const PROVIDER_REVIEW_PATH = 'delegation/provider-review';
type ProviderReviewAction = 'prepare' | 'shared_review' | 'separate_review' | 'shared_ack' | 'separate_ack'
  | 'shared_options' | 'separate_options' | 'shared_verify' | 'separate_verify';
const providerReviewFields: Readonly<Record<ProviderReviewAction, readonly string[]>> = Object.freeze({
  prepare: ['action', 'childKey', 'selection', 'bindingSha256'],
  shared_review: ['action', 'childKey', 'runId'], separate_review: ['action', 'childKey', 'runId'],
  shared_ack: ['action', 'childKey', 'runId', 'deliveryId', 'reviewSha256', 'parentDeclarations'],
  separate_ack: ['action', 'childKey', 'runId', 'deliveryId', 'reviewSha256', 'parentDeclarations'],
  shared_options: ['action', 'childKey', 'runId', 'deliveryId', 'reviewSha256'],
  separate_options: ['action', 'childKey', 'runId', 'deliveryId', 'reviewSha256'],
  shared_verify: ['action', 'childKey', 'runId', 'deliveryId', 'reviewSha256', 'challengeId', 'response'],
  separate_verify: ['action', 'childKey', 'runId', 'deliveryId', 'reviewSha256', 'challengeId', 'response'],
});
function providerAction(value: unknown): value is ProviderReviewAction {
  return typeof value === 'string' && Object.hasOwn(providerReviewFields, value);
}
/** Local source revocation only. This callback never establishes server authority. */
export interface ProviderReviewRequestPort {
  readonly transport: (request: Request) => Promise<Response>;
  readonly assertCurrent: () => void;
}
function providerReviewWire(raw: unknown): { action: ProviderReviewAction; serializedBody: string } {
  try {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw) || Object.getOwnPropertySymbols(raw).length) throw staleInteraction();
    const fields = Object.getOwnPropertyDescriptors(raw), action = fields.action;
    if (!action || !action.enumerable || !('value' in action) || !providerAction(action.value)) throw staleInteraction();
    const names = Object.keys(fields), expected = providerReviewFields[action.value];
    if (names.length !== expected.length || names.some(key => !expected.includes(key))) throw staleInteraction();
    if (action.value === 'shared_verify' || action.value === 'separate_verify') {
      const response = fields.response;
      if (!response || !response.enumerable || !('value' in response)) throw staleInteraction();
      // Only the SDK assertion may contain its own absent optional fields.
      // Unknown outer fields and undefined selection fields are never pruned.
      fields.response = { ...response, value: captureClosedJson(response.value) };
    }
    // The strict copy preserves selected fields; the existing wire capture also
    // refuses values such as -0 that JSON.stringify would silently rewrite.
    const captured: unknown = captureClosedJson(captureAuthorizedJson(Object.create(Object.getPrototypeOf(raw), fields)));
    const serializedBody = JSON.stringify(captured);
    if (typeof serializedBody !== 'string' || new TextEncoder().encode(serializedBody).byteLength > 65_536) throw staleInteraction();
    return { action: action.value, serializedBody };
  } catch { throw staleInteraction(); }
}
function cancelProviderReader(reader: ReadableStreamDefaultReader<Uint8Array>, reason?: unknown) {
  try {
    const cancelled = reader.cancel(reason);
    void Promise.prototype.then.call(cancelled, () => undefined, () => undefined);
  } catch { /* Cancellation is advisory; it must never retain the caller. */ }
}
function cancelProviderBody(response: Response) {
  try {
    const cancelled = response.body?.cancel();
    if (cancelled) void Promise.prototype.then.call(cancelled, () => undefined, () => undefined);
  } catch { /* A failed or locked body cannot hold the response-header fence. */ }
}
async function readProviderReviewJson(response: Response, signal: AbortSignal, check: () => void): Promise<unknown> {
  const reader = response.body?.getReader();
  if (!reader) throw new AgentHttpError('La réponse de relecture est illisible.', 502);
  let stopped = false, complete = false, cancelIssued = false, abort: (() => void) | undefined;
  const cancel = (reason?: unknown) => { if (!cancelIssued) { cancelIssued = true; cancelProviderReader(reader, reason); } };
  const interrupted = new Promise<never>((_, reject) => {
    abort = () => {
      stopped = true;
      reject(signal.reason instanceof Error ? signal.reason : staleInteraction());
      cancel(signal.reason);
    };
    signal.addEventListener('abort', abort, { once: true });
    if (signal.aborted) abort();
  });
  // A guard may fail before the first read; the abort branch is still observed.
  void interrupted.catch(() => undefined);
  const chunks: Uint8Array[] = []; let size = 0;
  try {
    for (;;) {
      check();
      const pending = Promise.resolve().then(() => { check(); return reader.read(); });
      const part = await Promise.race([pending, interrupted]);
      check(); if (stopped) throw staleInteraction();
      if (part.done) { complete = true; break; }
      if (!ArrayBuffer.isView(part.value) || part.value.BYTES_PER_ELEMENT !== 1) throw staleInteraction();
      size += part.value.byteLength;
      if (size > 65_536) throw new AgentHttpError('La réponse de relecture dépasse la limite autorisée.', 502);
      chunks.push(new Uint8Array(part.value));
    }
    const bytes = new Uint8Array(size); let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    check();
    let value: unknown;
    try { value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)); }
    catch { throw new AgentHttpError('La réponse de relecture est illisible.', 502); }
    check(); return value;
  } finally {
    stopped = true;
    if (abort) signal.removeEventListener('abort', abort);
    if (!complete) cancel();
    try { reader.releaseLock(); } catch { /* A native pending read can retain its own lock until cancellation. */ }
  }
}
/** Provider REVIEW transport only: no setup, response-stage parser, grant or default fetch. */
export async function providerReviewFetch(raw: unknown, owner: ParentInteraction, port: ProviderReviewRequestPort,
  expectedLease?: AuthContextLease): Promise<{ value: unknown; lease: AuthContextLease }> {
  const state = interactions.get(owner), transport = port?.transport, sourceCurrent = port?.assertCurrent;
  if (!state || typeof transport !== 'function' || typeof sourceCurrent !== 'function') throw staleInteraction();
  const source = () => {
    const value: unknown = sourceCurrent();
    if (value !== undefined) {
      if (value && typeof value === 'object') { try { void Promise.prototype.then.call(value, undefined, () => undefined); } catch { /* Not a native Promise. */ } }
      throw staleInteraction();
    }
  };
  source(); owner.assertCurrent();
  const body = providerReviewWire(raw), expected = expectedLease ? captureClosedJson(expectedLease) : undefined;
  if ((!expected && body.action !== 'prepare' && body.action !== 'separate_review')
    || (expected && !authContextLeaseIsCurrent(expected))) throw staleInteraction();
  const transition = body.action === 'shared_review' ? captureProviderReviewTransition(body.serializedBody) : undefined;
  const target = new URL(`/api/agent/${PROVIDER_REVIEW_PATH}`, window.location.href).href;
  const started = parentSessionClock(), network = new AbortController(); let lastWall = started.wall, lastMonotonic = started.monotonic;
  const check = () => {
    source(); owner.assertCurrent(); network.signal.throwIfAborted();
    const now = parentSessionClock();
    if (!Number.isSafeInteger(now.wall) || !Number.isFinite(now.monotonic) || now.wall < lastWall || now.monotonic < lastMonotonic) throw staleInteraction();
    lastWall = now.wall; lastMonotonic = now.monotonic;
    if (Math.max(now.wall - started.wall, now.monotonic - started.monotonic) >= AUTH_REQUEST_TIMEOUT_MS) {
      network.abort(); throw new Error('Le délai de relecture a expiré. Aucune action n’a été relancée.');
    }
  };
  try {
    return await withDeadline(async () => {
      check();
      let context = expected ?? await ensureAuthContext(network.signal);
      check(); if (!authContextLeaseIsCurrent(context)) throw staleInteraction();
      const response = await transport(new Request(target, {
        method: 'POST', cache: 'no-store', credentials: 'same-origin', headers: { ...authContextHeaders(context), 'Content-Type': 'application/json' },
        body: body.serializedBody, signal: network.signal,
      }));
      let readStarted = false;
      try {
        // Even a losing/aborted request must observe its genuine closing headers.
        let closed = false;
        if (transition) {
          const observed = observeSharedReviewClosure(response, context, transition);
          context = observed.lease; closed = observed.closed;
          if (closed) {
            if (parentAttempt && parentAttempt !== state.controller) parentAttempt.abort(staleInteraction());
            window.dispatchEvent(new Event(AGENT_SESSION_EXPIRED_EVENT));
          }
        } else if (response.ok || response.headers.get('x-precepteur-auth-fenced') === '1') {
          context = observeAuthContextResponse(response, context);
        }
        if (response.status === 401 && !closed && authContextLeaseIsCurrent(context)) {
          invalidateAuthContext(); window.dispatchEvent(new Event(AGENT_SESSION_EXPIRED_EVENT));
        }
        check(); if (!authContextLeaseIsCurrent(context)) throw staleInteraction();
        readStarted = true;
        const value = await readProviderReviewJson(response, network.signal, () => {
          check(); if (!authContextLeaseIsCurrent(context)) throw staleInteraction();
        });
        check(); if (!authContextLeaseIsCurrent(context)) throw staleInteraction();
        if (!response.ok) {
          const message = value && typeof value === 'object' && 'message' in value && typeof value.message === 'string'
            ? value.message : 'La relecture de cette sélection a été refusée.';
          throw new AgentHttpError(message, response.status);
        }
        if (response.status !== 200 || value === null) throw new AgentHttpError('La réponse de relecture est illisible.', 502);
        return { value, lease: context };
      } finally { if (!readStarted) cancelProviderBody(response); }
    }, AUTH_REQUEST_TIMEOUT_MS, 'Le délai de relecture a expiré. Aucune action n’a été relancée.', () => network.abort(), owner.signal);
  } finally { network.abort(); }
}

/** Setup has two fixed endpoints and no review action, configuration setter or
 * provider dispatch. Only the actual shared parent interaction owns this IO. */
export interface ProviderSetupRequestPort {
  readonly transport: (request: Request) => Promise<Response>;
  readonly assertCurrent: () => void;
}
function providerSetupWire(raw: unknown): { action: 'view' | 'establish'; serializedBody: string } {
  try {
    const value: unknown = captureClosedJson(captureAuthorizedJson(raw));
    if (!value || typeof value !== 'object' || Array.isArray(value) || !('action' in value)) throw staleInteraction();
    const keys = Object.keys(value);
    if (value.action === 'view' && keys.length === 1) return { action: 'view', serializedBody: '{}' };
    if (value.action === 'establish' && keys.length === 2 && keys.includes('viewId') && 'viewId' in value
      && typeof value.viewId === 'string' && /^[A-Za-z0-9_-]{43}$/.test(value.viewId))
      return { action: 'establish', serializedBody: JSON.stringify({ viewId: value.viewId }) };
    throw staleInteraction();
  } catch { throw staleInteraction(); }
}
/** Descriptive JSON plus the real context lease, never an established-view
 * handle or authority. An opaque client must still recognize the view before
 * offering its explicit confirmation. No default fetch, bootstrap on establish,
 * silent repair, retry, SDK, budget/configuration input or financial balance. */
export async function providerSetupFetch(raw: unknown, owner: ParentInteraction, port: ProviderSetupRequestPort,
  expectedLease?: AuthContextLease): Promise<{ value: unknown; lease: AuthContextLease }> {
  const state = interactions.get(owner), transport = port?.transport, sourceCurrent = port?.assertCurrent;
  if (!state || typeof transport !== 'function' || typeof sourceCurrent !== 'function') throw staleInteraction();
  const source = () => {
    const value: unknown = sourceCurrent();
    if (value !== undefined) {
      if (value && typeof value === 'object') { try { void Promise.prototype.then.call(value, undefined, () => undefined); } catch { /* Not a native Promise. */ } }
      throw staleInteraction();
    }
  };
  source(); owner.assertCurrent();
  const body = providerSetupWire(raw), expected = expectedLease ? captureClosedJson(expectedLease) : undefined;
  if ((!expected && body.action !== 'view') || (expected && !authContextLeaseIsCurrent(expected))) throw staleInteraction();
  const target = new URL(`/api/agent/delegation/provider-setup/${body.action}`, window.location.href).href;
  const started = parentSessionClock(), network = new AbortController(); let lastWall = started.wall, lastMonotonic = started.monotonic;
  if (!Number.isSafeInteger(started.wall) || started.wall < 0 || !Number.isFinite(started.monotonic) || started.monotonic < 0) throw staleInteraction();
  const check = () => {
    source(); owner.assertCurrent(); network.signal.throwIfAborted();
    const now = parentSessionClock();
    if (!Number.isSafeInteger(now.wall) || !Number.isFinite(now.monotonic) || now.wall < lastWall || now.monotonic < lastMonotonic) throw staleInteraction();
    lastWall = now.wall; lastMonotonic = now.monotonic;
    if (Math.max(now.wall - started.wall, now.monotonic - started.monotonic) >= AUTH_REQUEST_TIMEOUT_MS) {
      network.abort(); throw new Error('Le délai de lecture de la configuration a expiré. Aucune action n’a été relancée.');
    }
  };
  try {
    return await withDeadline(async () => {
      check();
      const context = expected ?? await ensureAuthContext(network.signal);
      check(); if (!authContextLeaseIsCurrent(context)) throw staleInteraction();
      const response = await transport(new Request(target, {
        method: 'POST', cache: 'no-store', credentials: 'same-origin', headers: { ...authContextHeaders(context), 'Content-Type': 'application/json' },
        body: body.serializedBody, signal: network.signal,
      }));
      let readStarted = false;
      try {
        // Observe a genuine current closure before local cancellation. A stale
        // request cannot close/reconnect the context adopted by a newer action.
        let lease = context;
        if (response.ok || response.headers.get('x-precepteur-auth-fenced') === '1') lease = observeAuthContextResponse(response, context);
        if (response.status === 401 && authContextLeaseIsCurrent(lease)) {
          invalidateAuthContext(); window.dispatchEvent(new Event(AGENT_SESSION_EXPIRED_EVENT));
        }
        check(); if (!authContextLeaseIsCurrent(lease)) throw staleInteraction();
        const contentType = response.headers.get('content-type') ?? '';
        if (!/^application\/json(?:\s*;\s*charset\s*=\s*(?:utf-8|"utf-8"))?\s*$/i.test(contentType))
          throw new AgentHttpError('La réponse de configuration est illisible.', 502);
        readStarted = true;
        let value: unknown;
        try {
          value = await readProviderReviewJson(response, network.signal, () => {
            check(); if (!authContextLeaseIsCurrent(lease)) throw staleInteraction();
          });
        } catch (error) {
          if (error instanceof AgentHttpError) throw new AgentHttpError('La réponse de configuration est illisible ou trop volumineuse.', error.status);
          throw error;
        }
        check(); if (!authContextLeaseIsCurrent(lease)) throw staleInteraction();
        if (!response.ok) throw new AgentHttpError('La configuration ne peut pas être consultée ou établie. Reprenez explicitement sa lecture.', response.status);
        if (response.status !== 200 || value === null) throw new AgentHttpError('La réponse de configuration est illisible.', 502);
        return { value, lease };
      } finally { if (!readStarted) cancelProviderBody(response); }
    }, AUTH_REQUEST_TIMEOUT_MS, 'Le délai de lecture de la configuration a expiré. Aucune action n’a été relancée.', () => network.abort(), owner.signal);
  } finally { network.abort(); }
}

export async function agentFetch<T = Record<string, unknown>>(
  path: string,
  body?: unknown,
  method?: string,
  signal?: AbortSignal,
  readSuccess?: (response: Response) => Promise<T>,
): Promise<T> {
  attachContextListener();
  // Bootstrap adds asynchronous work; preserve the exact payload chosen before
  // it starts rather than observing a form object that changes while waiting.
  const serializedBody = body ? JSON.stringify(body) : undefined;
  const action = path === 'auth' && body && typeof body === 'object' && 'action' in body ? body.action : undefined;
  const request = async (signal?: AbortSignal): Promise<T> => {
    let context = await ensureAuthContext(signal);
    const response = await fetch(`/api/agent/${path}`, {
      method: method ?? (body ? "POST" : "GET"),
      cache: "no-store",
      headers: { ...authContextHeaders(context), ...(body ? { "Content-Type": "application/json" } : {}) },
      body: serializedBody,
      signal,
    });
    signal?.throwIfAborted();
    if (!authContextLeaseIsCurrent(context))
      throw new Error("Votre connexion parent a changé pendant la demande. Vérifiez si votre action a été faite avant de la recommencer. Rien ne repartira tout seul.");
    if (response.ok || response.headers.get('x-precepteur-auth-fenced') === '1') {
      if (path === 'auth' && !response.headers.has('x-precepteur-context'))
        throw new Error("Votre connexion parent a changé pendant la demande. Vérifiez si votre action a été faite avant de la recommencer. Rien ne repartira tout seul.");
      context = observeAuthContextResponse(response, context, action);
      if (!response.ok && typeof window !== 'undefined') window.dispatchEvent(new Event(AGENT_SESSION_EXPIRED_EVENT));
    }
    if (response.status === 401 && typeof window !== "undefined") {
      invalidateAuthContext();
      window.dispatchEvent(new Event(AGENT_SESSION_EXPIRED_EVENT));
    }
    const value = response.ok && readSuccess ? await readSuccess(response) : await response.json().catch(() => null);
    signal?.throwIfAborted();
    if (response.ok && !authContextLeaseIsCurrent(context))
      throw new Error("Votre connexion parent a changé pendant la demande. Vérifiez si votre action a été faite avant de la recommencer. Rien ne repartira tout seul.");
    if (!response.ok)
      throw new AgentHttpError(
        // La porte du site (et non l'assistant) demande de se reconnecter : sa réponse ne porte pas de message de l'assistant.
        noteSiteSignIn(response) ? SITE_SIGN_IN_TEXT : (value?.message ?? "Le serveur de votre famille n’a pas pu répondre. Réessayez dans un instant."),
        response.status,
      );
    if (value === null)
      throw new AgentHttpError("La réponse du serveur est incomplète. Vérifiez si votre action a été faite avant de la recommencer.", 502);
    return value;
  };
  if (path !== "auth") return request(signal);
  const controller = new AbortController();
  return withDeadline(
    () => request(controller.signal),
    AUTH_REQUEST_TIMEOUT_MS,
    "Le serveur ne répond pas à la demande de connexion. Vérifiez votre connexion à Internet, puis réessayez.",
    () => controller.abort(),
    signal,
  );
}
export async function unlockParent() {
  const attempt = beginParentAttempt();
  const { signal } = attempt;
  try {
    const options = await agentFetch<
      Parameters<typeof startAuthentication>[0]["optionsJSON"]
    >("auth", { action: "login_options" }, undefined, signal);
    const response = await confirmPasskey(
      () => startAuthentication({ optionsJSON: options }).catch(passkeyRefused),
      signal,
    );
    const startedAt = parentSessionClock();
    const session = await agentFetch<{ expires_in_ms?: number }>(
      "auth", { action: "login_verify", response }, undefined, signal,
    );
    signal.throwIfAborted();
    return confirmedSession(session.expires_in_ms, startedAt);
  } finally {
    endParentAttempt(attempt);
  }
}
/** Ordinary parent actions reuse the current login; they never open a passkey prompt. */
export async function ensureParentSession() {
  const status = await agentFetch<{ authenticated: boolean }>("auth", { action: "status" });
  if (status.authenticated !== true) {
    window.dispatchEvent(new Event(AGENT_SESSION_EXPIRED_EVENT));
    throw new AgentHttpError("Connectez-vous à nouveau, puis relancez votre action.", 401);
  }
}
export async function loginParentWithCode(code: string) {
  const attempt = beginParentAttempt();
  try {
    const startedAt = parentSessionClock();
    const session = await agentFetch<{ expires_in_ms?: number }>("auth", {
      action: "login_code", code: code.trim(),
    }, undefined, attempt.signal);
    attempt.signal.throwIfAborted();
    return confirmedSession(session.expires_in_ms, startedAt);
  } finally {
    endParentAttempt(attempt);
  }
}
export async function logoutParent() {
  // A delayed passkey or code response must not reconnect after explicit logout.
  const attempt = beginParentAttempt();
  try {
    await agentFetch("auth", { action: "logout" }, undefined, attempt.signal);
    attempt.signal.throwIfAborted();
  } finally {
    endParentAttempt(attempt);
  }
}
/** Explicit local repair only; never used as an automatic retry of a parent action. */
export async function repairParentConnection() {
  const attempt = beginParentAttempt();
  try {
    await repairAuthContext(attempt.signal); attempt.signal.throwIfAborted();
    window.dispatchEvent(new Event(AGENT_SESSION_EXPIRED_EVENT));
  } finally { endParentAttempt(attempt); }
}
/** Public operator target, not a cookie, parent code or administrative authority. */
export async function parentLoginTarget() {
  const context = await ensureAuthContext();
  return Object.freeze({ contextRef: context.contextRef, authEpoch: context.authEpoch, authGeneration: context.authGeneration });
}
export async function registerParent(
  familyCode: string,
  isActive: () => boolean = () => true,
) {
  const attempt = beginParentAttempt();
  const { signal } = attempt;
  try {
    const requireActive = () => {
      signal.throwIfAborted();
      if (!isActive())
        throw new Error("L’ajout de la clé a été annulé après avoir quitté cet écran.");
    };
    requireActive();
    const options = await agentFetch<
      Parameters<typeof startRegistration>[0]["optionsJSON"]
    >("auth", { action: "register_options", family_code: familyCode }, undefined, signal);
    requireActive();
    const response = await confirmPasskey(
      () => startRegistration({ optionsJSON: options }).catch(passkeyRefused),
      signal,
    );
    requireActive();
    const startedAt = parentSessionClock();
    const session = await agentFetch<{ expires_in_ms?: number }>(
      "auth", { action: "register_verify", response }, undefined, signal,
    );
    requireActive();
    return confirmedSession(session.expires_in_ms, startedAt);
  } finally {
    endParentAttempt(attempt);
  }
}
