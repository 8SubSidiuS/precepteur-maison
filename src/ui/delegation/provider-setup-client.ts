'use client';

/** Setup intentions only. No child IDB, passkey ceremony, session renewal, grant or emission. */
import { authorizedCanonicalJson } from '@/engines/delegation/projection-json';
import { providerSetupFetch, withParentInteraction, parentSessionClock,
  type ParentInteraction, type ParentSessionClock, type ProviderSetupRequestPort } from '@/ui/agent/client';
import { authContextLeaseIsCurrent, type AuthContextLease } from '@/ui/agent/auth-context';
import { captureProviderSetupResponse, providerSetupConfigurationDigest,
  type ProviderSetupResponse, type ProviderSetupNotEstablishedResponse, type ProviderSetupReadyResponse } from './provider-setup-response';

export class ProviderSetupClientError extends Error {
  constructor(readonly code: 'input' | 'response' | 'stale' | 'expired' | 'used') {
    super('Votre accès parent a changé. Lisez à nouveau la configuration. Rien n’a été relancé.'); this.name = 'ProviderSetupClientError';
  }
}
function fail(code: ProviderSetupClientError['code']): never { throw new ProviderSetupClientError(code); }
declare const viewBrand: unique symbol;
export interface ProviderSetupView { readonly [viewBrand]: true; readonly response: ProviderSetupNotEstablishedResponse }
export interface ProviderSetupPresentation { readonly response: ProviderSetupResponse; readonly view: ProviderSetupView | null }
interface HeldView { response: ProviderSetupNotEstablishedResponse; lease: AuthContextLease; deadline: ParentSessionClock; used: boolean }
interface Operation { controller: AbortController; revision: number; started: ParentSessionClock; deadline: ParentSessionClock;
  target?: ProviderSetupView; release(): void }
function local(check: () => void) {
  const result: unknown = check();
  if (result !== undefined) {
    if (result && typeof result === 'object') { try { void Promise.prototype.then.call(result, undefined, () => undefined); } catch { /* Not a native Promise. */ } }
    return fail('stale');
  }
}
const minimum = (a: ParentSessionClock, b: ParentSessionClock): ParentSessionClock => ({ wall: Math.min(a.wall, b.wall), monotonic: Math.min(a.monotonic, b.monotonic) });
function anchored(end: number, start: ParentSessionClock): ParentSessionClock {
  if (!Number.isSafeInteger(end) || end <= start.wall || !Number.isFinite(start.monotonic + end - start.wall)) return fail('expired');
  return { wall: end, monotonic: start.monotonic + end - start.wall };
}

/** Guards revoke local view work only. The actual server reauthorizes auth5 at each intention. */
export function createProviderSetupClient(config: { transport: ProviderSetupRequestPort['transport']; assertViewCurrent(): void }) {
  const transportMethod = config.transport, viewMethod = config.assertViewCurrent;
  if (typeof transportMethod !== 'function' || typeof viewMethod !== 'function') return fail('input');
  const transport: ProviderSetupRequestPort['transport'] = request => transportMethod.call(config, request);
  const viewCurrent = () => viewMethod.call(config);
  let views = new WeakMap<object, HeldView>(), current: ProviderSetupView | undefined;
  let active: Operation | undefined, revision = 0, closed = false, last = parentSessionClock();
  if (!Number.isSafeInteger(last.wall) || last.wall < 0 || !Number.isFinite(last.monotonic) || last.monotonic < 0) return fail('stale');
  function clock() {
    const now = parentSessionClock();
    if (!Number.isSafeInteger(last.wall) || !Number.isFinite(last.monotonic) || !Number.isSafeInteger(now.wall)
      || now.wall < 0 || !Number.isFinite(now.monotonic) || now.monotonic < 0 || now.wall < last.wall || now.monotonic < last.monotonic) return fail('stale');
    last = now; return now;
  }
  function available() { if (closed) return fail('stale'); local(viewCurrent); return clock(); }
  function retireCurrent() { if (current) { const held = views.get(current); if (held) held.used = true; } current = undefined; }
  function start(signal?: AbortSignal, target?: ProviderSetupView): Operation {
    const started = available(); signal?.throwIfAborted(); active?.controller.abort();
    const controller = new AbortController(), own = ++revision, abort = () => controller.abort(signal?.reason);
    signal?.addEventListener('abort', abort, { once: true }); if (signal?.aborted) abort();
    const op: Operation = { controller, revision: own, started, deadline: anchored(started.wall + 30_000, started), target,
      release() { signal?.removeEventListener('abort', abort); if (active === op) active = undefined; } };
    active = op; return op;
  }
  function guard(op: Operation, owner?: ParentInteraction, lease?: AuthContextLease) {
    const now = available();
    if (active !== op || revision !== op.revision || op.controller.signal.aborted) return fail('stale');
    owner?.assertCurrent(); if (lease && !authContextLeaseIsCurrent(lease)) return fail('stale');
    if (now.wall >= op.deadline.wall || now.monotonic >= op.deadline.monotonic) return fail('expired'); return now;
  }
  async function wait<T>(op: Operation, owner: ParentInteraction, run: () => Promise<T>, lease?: AuthContextLease): Promise<T> {
    const now = guard(op, owner, lease); let abort: (() => void) | undefined, timer: ReturnType<typeof setTimeout> | undefined;
    const stopped = new Promise<never>((_, reject) => {
      abort = () => reject(new ProviderSetupClientError('stale'));
      owner.signal.addEventListener('abort', abort, { once: true }); if (owner.signal.aborted) abort();
      timer = setTimeout(() => { reject(new ProviderSetupClientError('expired')); op.controller.abort(); },
        Math.max(0, Math.min(op.deadline.wall - now.wall, op.deadline.monotonic - now.monotonic)));
    });
    try {
      const pending = Promise.resolve().then(() => { guard(op, owner, lease); return run(); });
      const result = await Promise.race([pending, stopped]); guard(op, owner, lease); return result;
    } finally { clearTimeout(timer); if (abort) owner.signal.removeEventListener('abort', abort); }
  }
  const port = (op: Operation) => ({ transport, assertCurrent() { guard(op); } });
  async function response(op: Operation, owner: ParentInteraction, raw: unknown, lease: AuthContextLease) {
    guard(op, owner, lease); const value = captureProviderSetupResponse(raw);
    if (value.state === 'not-established') op.deadline = minimum(op.deadline, anchored(value.view.expiresAtMs, op.started));
    guard(op, owner, lease);
    if (value.state !== 'disabled') {
      const actual = await wait(op, owner, () => providerSetupConfigurationDigest(value.configuration), lease);
      if (actual !== value.configurationSha256) return fail('response');
    }
    guard(op, owner, lease); return value;
  }
  return Object.freeze({
    async view(signal?: AbortSignal): Promise<ProviderSetupPresentation> {
      const op = start(signal); retireCurrent();
      try { return await withParentInteraction(async owner => {
        const reply = await wait(op, owner, () => providerSetupFetch({ action: 'view' }, owner, port(op)));
        const value = await response(op, owner, reply.value, reply.lease); guard(op, owner, reply.lease);
        if (value.state !== 'not-established') return Object.freeze({ response: value, view: null });
        const deadline = minimum(anchored(value.view.expiresAtMs, op.started), anchored(op.started.wall + 300_000, op.started));
        const now = guard(op, owner, reply.lease); if (now.wall >= deadline.wall || now.monotonic >= deadline.monotonic) return fail('expired');
        const handle = Object.freeze({ response: value }) as ProviderSetupView;
        views.set(handle, { response: value, lease: reply.lease, deadline, used: false }); current = handle;
        return Object.freeze({ response: value, view: handle });
      }, op.controller.signal); } finally { op.release(); }
    },
    async establish(raw: ProviderSetupView, signal?: AbortSignal): Promise<ProviderSetupReadyResponse> {
      const held = raw && typeof raw === 'object' ? views.get(raw) : undefined;
      if (!held || current !== raw || held.used) return fail('used');
      // Burn even if a later abort/guard refuses. No lost response is automatically replayed.
      held.used = true; current = undefined;
      const op = start(signal, raw); op.deadline = minimum(op.deadline, held.deadline);
      try { return await withParentInteraction(async owner => {
        guard(op, owner, held.lease);
        const reply = await wait(op, owner, () => providerSetupFetch({ action: 'establish', viewId: held.response.view.viewId }, owner, port(op), held.lease), held.lease);
        const value = await response(op, owner, reply.value, reply.lease); guard(op, owner, held.lease);
        if (value.state !== 'ready-review-only' || value.configurationSha256 !== held.response.configurationSha256
          || authorizedCanonicalJson(value.configuration) !== authorizedCanonicalJson(held.response.configuration)) return fail('response');
        return value;
      }, op.controller.signal); } finally { op.release(); }
    },
    /** Only this exact issued view or its own establish is retired. Pending view(): use its caller AbortSignal. */
    cancel(raw: unknown): void {
      const held = raw && typeof raw === 'object' ? views.get(raw) : undefined; if (!held) return;
      held.used = true; if (current === raw) current = undefined;
      if (active && active.target === raw) active.controller.abort();
    },
    close(): void { if (closed) return; closed = true; revision++; retireCurrent(); active?.controller.abort(); views = new WeakMap(); },
  });
}
