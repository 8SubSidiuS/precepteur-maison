"use client";
/** Public fencing metadata only. Cookie values remain HttpOnly and never enter this controller. */
export const AUTH_CONTEXT_INTERRUPTED_EVENT = 'precepteur:auth-context-interrupted';
const BOOTSTRAP_KEY = 'precepteur:auth-bootstrap-v1';
const ACK_KEY = 'precepteur:auth-bootstrap-ack-v1';
const REPAIR_KEY = 'precepteur:auth-repair-pending-v1';
const NOTIFY_KEY = 'precepteur:auth-context-notify-v1';
const LOCK = 'precepteur:auth-context-bootstrap-v1';
const CHANNEL = 'precepteur:auth-context-v1';
const TIMEOUT_MS = 30_000;
type Reference = { readonly contextRef: string; readonly authEpoch: number; readonly authGeneration: string };
export interface AuthContextLease extends Reference { readonly revision: number }
let current: Reference | null = null, revision = 0, attached = false;
let channel: BroadcastChannel | null = null;
const preparing = new Set<AbortController>();
interface RepairState { id: string; oldId: string | null; oldAck: string | null; issued: boolean }
const nullableString = (value: unknown): value is string | null => value === null || typeof value === 'string';
function pendingRepair(): RepairState | null {
  const raw = localStorage.getItem(REPAIR_KEY); if (!raw) return null;
  const value: unknown = JSON.parse(raw);
  if (!value || typeof value !== 'object') throw refused('Ce navigateur ne peut pas reprendre la réparation de la connexion. Essayez avec un autre navigateur.');
  const v = value as Record<string, unknown>;
  if (typeof v.id !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(v.id) || typeof v.issued !== 'boolean'
    || !nullableString(v.oldId) || !nullableString(v.oldAck)) throw refused();
  return { id: v.id, oldId: v.oldId, oldAck: v.oldAck, issued: v.issued };
}
function saveRepair(state: RepairState) {
  const encoded = JSON.stringify(state); localStorage.setItem(REPAIR_KEY, encoded);
  if (localStorage.getItem(REPAIR_KEY) !== encoded) throw refused('Ce navigateur n’a pas pu enregistrer la connexion. Quittez la navigation privée si elle est active, puis réessayez.');
}
function ownsRepair(state: RepairState): boolean {
  const saved = pendingRepair(), ack = localStorage.getItem(ACK_KEY);
  return saved?.id === state.id && localStorage.getItem(BOOTSTRAP_KEY) === state.id && (ack === null || ack === state.id);
}
const hex = (v: unknown): v is string => typeof v === 'string' && /^[a-f0-9]{64}$/.test(v);
function refused(message = 'Votre connexion parent a changé dans ce navigateur. Recommencez votre action.') { return new Error(message); }
class ContextResponseError extends Error { constructor(message: string, readonly status: number) { super(message); } }
function reference(raw: unknown): Reference {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw refused();
  const value = raw as Record<string, unknown>;
  if (!hex(value.contextRef) || !hex(value.authGeneration) || typeof value.authEpoch !== 'number'
    || !Number.isSafeInteger(value.authEpoch) || value.authEpoch < 0) throw refused();
  return Object.freeze({ contextRef: value.contextRef, authEpoch: value.authEpoch, authGeneration: value.authGeneration });
}
function same(a: Reference, b: Reference) { return a.contextRef === b.contextRef && a.authEpoch === b.authEpoch && a.authGeneration === b.authGeneration; }
function lease(): AuthContextLease { if (!current) throw refused(); return Object.freeze({ ...current, revision }); }
export function authContextLeaseIsCurrent(value: AuthContextLease): boolean { return !!current && revision === value.revision && same(current, value); }
function interrupt() { window.dispatchEvent(new Event(AUTH_CONTEXT_INTERRUPTED_EVENT)); }
function receive(raw: unknown) {
  let next: Reference; try { next = reference(raw); } catch { return; }
  if (!current) return; // A broadcast cannot replace the first real bootstrap/ACK.
  if (same(current, next) || (next.contextRef === current.contextRef && next.authEpoch < current.authEpoch)) return;
  if (next.contextRef === current.contextRef && next.authGeneration === current.authGeneration) current = next;
  else current = null; // Resynchronize with the server rather than trusting a new namespace.
  revision++; interrupt();
}
function attach() {
  if (attached) return; attached = true;
  if (typeof BroadcastChannel !== 'undefined') {
    channel = new BroadcastChannel(CHANNEL); channel.addEventListener('message', event => receive(event.data));
  }
  window.addEventListener('storage', storageNotification);
  window.addEventListener('pagehide', leavePage);
}
function storageNotification(event: StorageEvent) {
  if (event.key !== NOTIFY_KEY || !event.newValue || event.newValue.length > 1024) return;
  try { receive(JSON.parse(event.newValue).context); } catch { /* Untrusted notification is not authorization. */ }
}
function leavePage() {
  const wasAttached = attached; attached = false;
  window.removeEventListener('storage', storageNotification); window.removeEventListener('pagehide', leavePage);
  for (const controller of preparing) controller.abort(refused('La connexion a été interrompue, car la page a été quittée.'));
  preparing.clear(); channel?.close(); channel = null; invalidateAuthContext();
  if (wasAttached) interrupt();
}
function publish(context: Reference) {
  try { channel?.postMessage(context); } catch { /* A missed notification never grants a server permission. */ }
  try { localStorage.setItem(NOTIFY_KEY, JSON.stringify({ context, nonce: crypto.randomUUID() })); }
  catch { /* The authoritative server fence still applies if a later notification cannot be delivered. */ }
}
function randomBootstrapId() {
  const bytes = crypto.getRandomValues(new Uint8Array(32)); let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}
async function rawAuth(body: unknown, signal: AbortSignal) {
  const response = await fetch('/api/agent/auth', { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body), signal });
  signal.throwIfAborted();
  const value: unknown = await response.json().catch(() => null); signal.throwIfAborted();
  if (!response.ok) {
    const message = value && typeof value === 'object' && 'message' in value && typeof value.message === 'string'
      ? value.message : 'La connexion n’a pas pu être préparée. Réessayez dans un instant.';
    throw new ContextResponseError(message, response.status);
  }
  if (!value || typeof value !== 'object' || !('context' in value)) throw refused();
  return value.context;
}

/** Bootstrap and ACK are coordinated across tabs; no memory-only or legacy fallback. */
async function coordinated<T>(signal: AbortSignal | undefined, run: (signal: AbortSignal) => Promise<T>): Promise<T> {
  signal?.throwIfAborted(); attach();
  if (!navigator.locks?.request) throw refused('Ce navigateur ne permet pas d’ouvrir l’accès parent en sécurité. Mettez-le à jour ou utilisez-en un autre.');
  const controller = new AbortController();
  preparing.add(controller);
  const stop = () => controller.abort(signal?.reason);
  signal?.addEventListener('abort', stop, { once: true });
  const timer = setTimeout(() => controller.abort(refused('La connexion a pris trop de temps. Réessayez. Aucune action n’a été relancée.')), TIMEOUT_MS);
  try {
    return await navigator.locks.request(LOCK, { mode: 'exclusive', signal: controller.signal }, () => run(controller.signal));
  } finally { preparing.delete(controller); clearTimeout(timer); signal?.removeEventListener('abort', stop); }
}
async function acknowledge(raw: unknown, id: string, signal: AbortSignal): Promise<AuthContextLease> {
  const initial = reference(raw);
  const acknowledged = await rawAuth({ action: 'context_ack', contextRef: initial.contextRef }, signal);
  if (!acknowledged || typeof acknowledged !== 'object' || !('acknowledged' in acknowledged) || acknowledged.acknowledged !== true) throw refused();
  const observed = reference(acknowledged); if (observed.contextRef !== initial.contextRef) throw refused();
  signal.throwIfAborted();
  localStorage.setItem(ACK_KEY, id); if (localStorage.getItem(ACK_KEY) !== id) throw refused('Ce navigateur n’a pas pu enregistrer la connexion. Quittez la navigation privée si elle est active, puis réessayez.');
  if (pendingRepair()?.id === id) localStorage.removeItem(REPAIR_KEY);
  current = observed; revision++; publish(observed); return lease();
}
export async function ensureAuthContext(signal?: AbortSignal): Promise<AuthContextLease> {
  signal?.throwIfAborted(); attach(); if (current) return lease();
  return coordinated(signal, async signal => {
      signal.throwIfAborted(); if (current) return lease();
      if (pendingRepair()) throw refused('Une réparation de la connexion n’est pas terminée. Ouvrez « Dépanner la connexion », puis appuyez sur « Réparer une connexion expirée ».');
      let id: string;
      try {
        const saved = localStorage.getItem(BOOTSTRAP_KEY);
        if (saved !== null && !/^[A-Za-z0-9_-]{43}$/.test(saved)) throw refused('La connexion de ce navigateur doit être réparée. Ouvrez « Dépanner la connexion », puis appuyez sur « Réparer une connexion expirée ».');
        id = saved ?? randomBootstrapId();
        if (saved === null) { localStorage.setItem(BOOTSTRAP_KEY, id); if (localStorage.getItem(BOOTSTRAP_KEY) !== id) throw refused(); }
      } catch (error) { throw error instanceof Error ? error : refused('Ce navigateur n’a pas pu enregistrer la connexion. Quittez la navigation privée si elle est active, puis réessayez.'); }
      // After one real ACK, missing/expired cookies require the explicit repair
      // action. Ordinary parent requests never silently issue a new context.
      const previouslyAcknowledged = localStorage.getItem(ACK_KEY) === id;
      const body = previouslyAcknowledged ? { action: 'context_resume' } : { action: 'context_bootstrap', bootstrapId: id };
      return acknowledge(await rawAuth(body, signal), id, signal);
  });
}
/** Explicit user action only; no automatic caller/retry from agentFetch. */
export function repairAuthContext(signal?: AbortSignal): Promise<AuthContextLease> {
  return coordinated(signal, async signal => {
    const previous = pendingRepair();
    if (previous && !ownsRepair(previous)) throw refused('Une autre réparation a remplacé celle-ci, peut-être dans un autre onglet. Fermez les autres onglets de Précepteur, puis réessayez.');
    const state: RepairState = previous ?? { id: randomBootstrapId(), oldId: localStorage.getItem(BOOTSTRAP_KEY),
      oldAck: localStorage.getItem(ACK_KEY), issued: false };
    localStorage.setItem(BOOTSTRAP_KEY, state.id); localStorage.removeItem(ACK_KEY); saveRepair(state);
    if (localStorage.getItem(BOOTSTRAP_KEY) !== state.id) throw refused('Ce navigateur n’a pas pu enregistrer la connexion. Quittez la navigation privée si elle est active, puis réessayez.');
    invalidateAuthContext();
    try {
      const response = await rawAuth({ action: previous ? 'context_repair_resume' : 'context_repair', bootstrapId: state.id }, signal);
      if (!ownsRepair(state)) throw refused('Une autre réparation a remplacé celle-ci, peut-être dans un autre onglet. Fermez les autres onglets de Précepteur, puis réessayez.');
      state.issued = true; saveRepair(state);
      return await acknowledge(response, state.id, signal);
    }
    catch (error) {
      // A definitive rejection did not issue a replacement. An uncertain request
      // keeps its id so a pending issuance cannot be replaced by another retry.
      if (!state.issued && error instanceof ContextResponseError && error.status < 500 && ownsRepair(state)) {
        if (state.oldId === null) localStorage.removeItem(BOOTSTRAP_KEY); else localStorage.setItem(BOOTSTRAP_KEY, state.oldId);
        if (state.oldAck === null) localStorage.removeItem(ACK_KEY); else localStorage.setItem(ACK_KEY, state.oldAck);
        localStorage.removeItem(REPAIR_KEY);
      }
      throw error;
    }
  });
}
export function authContextHeaders(value: AuthContextLease): Record<string, string> {
  if (!authContextLeaseIsCurrent(value)) throw refused();
  return { 'x-precepteur-context': value.contextRef, 'x-precepteur-epoch': String(value.authEpoch), 'x-precepteur-generation': value.authGeneration };
}
export function invalidateAuthContext(): void { current = null; revision++; }

/** A success may advance its own epoch. An older response never advances or reconnects the current view. */
export function observeAuthContextResponse(response: Response, value: AuthContextLease, action?: unknown): AuthContextLease {
  if (!authContextLeaseIsCurrent(value)) throw refused();
  const contextRef = response.headers.get('x-precepteur-context'), epoch = response.headers.get('x-precepteur-epoch'), generation = response.headers.get('x-precepteur-generation');
  if (contextRef === null && epoch === null && generation === null) return value;
  if (!hex(contextRef) || !hex(generation) || epoch === null || !/^(0|[1-9][0-9]{0,15})$/.test(epoch)) throw refused();
  const next = reference({ contextRef, authEpoch: Number(epoch), authGeneration: generation });
  if (next.contextRef !== value.contextRef || next.authGeneration !== value.authGeneration) throw refused();
  if (same(next, value)) return value;
  if (!['login_verify', 'register_verify', 'login_code', 'logout', 'context_handoff'].includes(String(action))
    || next.authEpoch !== value.authEpoch + 1) throw refused();
  current = next; revision++; publish(next); return lease();
}

declare const sharedReviewTransitionBrand: unique symbol;
/** One captured request, never an HTTP/body permission or a general observer exception. */
export interface SharedReviewTransition { readonly [sharedReviewTransitionBrand]: true }
const sharedReviewTransitions = new WeakSet<SharedReviewTransition>();
export function captureSharedReviewTransition(path: string, method: string, serializedBody: string): SharedReviewTransition {
  if (path !== 'delegation/approval' || method !== 'POST') throw refused();
  return capturedSharedReviewTransition(serializedBody);
}
/** Fixed provider-review POST only; no path supplied by a request or caller. */
export function captureProviderReviewTransition(serializedBody: string): SharedReviewTransition {
  return capturedSharedReviewTransition(serializedBody);
}
function capturedSharedReviewTransition(serializedBody: string): SharedReviewTransition {
  if (typeof serializedBody !== 'string' || new TextEncoder().encode(serializedBody).byteLength > 65_536) throw refused();
  const body: unknown = JSON.parse(serializedBody);
  if (!body || typeof body !== 'object' || Array.isArray(body) || !('action' in body) || body.action !== 'shared_review') throw refused();
  const ticket = Object.freeze({}) as SharedReviewTransition;
  sharedReviewTransitions.add(ticket); return ticket;
}

/**
 * Observe closing metadata BEFORE body/abort checks. A genuine shared handoff
 * alone advances exactly one epoch. The caller closes local admin access while
 * retaining only its current initiator; external broadcasts still interrupt.
 */
export function observeSharedReviewClosure(response: Response, value: AuthContextLease, ticket: SharedReviewTransition): { lease: AuthContextLease; closed: boolean } {
  if (!sharedReviewTransitions.delete(ticket)) throw refused();
  const success = response.status === 200;
  if (response.ok && !success) throw refused();
  if (!success && !(response.status >= 400 && response.headers.get('x-precepteur-auth-fenced') === '1'))
    return { lease: value, closed: false };
  if (!authContextLeaseIsCurrent(value)) throw refused();
  const contextRef = response.headers.get('x-precepteur-context'), epoch = response.headers.get('x-precepteur-epoch'), generation = response.headers.get('x-precepteur-generation');
  if (!hex(contextRef) || !hex(generation) || epoch === null || !/^(0|[1-9][0-9]{0,15})$/.test(epoch)) throw refused();
  const next = reference({ contextRef, authEpoch: Number(epoch), authGeneration: generation });
  if (next.contextRef !== value.contextRef || next.authGeneration !== value.authGeneration || next.authEpoch !== value.authEpoch + 1) throw refused();
  current = next; revision++; publish(next);
  return { lease: lease(), closed: true };
}
