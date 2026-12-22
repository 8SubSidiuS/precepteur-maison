'use client';

import { useLayoutEffect, useRef, useState } from 'react';
import { ENGINE_VERSION } from '@/engines/programming';
import { captureLocalSource, fingerprintLocalSource, assertLocalSource, type LocalSourceSnapshot } from '@/engines/delegation/local-context';
import { authorizedCanonicalJson, captureAuthorizedJson } from '@/engines/delegation/projection-json';
import { authorizedDigest } from '@/engines/delegation/authorized-preparation';
import { prepareProviderSelection, getProviderArtifactPolicy, type ProviderSelection } from '@/engines/delegation/provider-selection';
import { createVersion, getProject } from '@/stores/projects';
import { useFamilyStore, selectActiveProfile, type ChildProfileEntry } from '@/stores/useFamilyStore';
import { useProfileStore } from '@/stores/useProfileStore';
import { AUTH_CONTEXT_INTERRUPTED_EVENT } from '@/ui/agent/auth-context';
import { parentSessionClock, type ParentSessionClock, type ProviderReviewRequestPort } from '@/ui/agent/client';
import { fetchSyncFamily, fetchSyncStatus, type SyncFamilyMember, type SyncStatus } from '@/ui/sync/client';
import { createProviderReviewClient, type ProviderPreparedSelection, type ProviderReviewDelivery } from '@/ui/delegation/provider-review-client';
import { providerReviewFailureMessage, type ProviderReviewBrowserClient } from '@/ui/delegation/ProviderSelectedReview';
import type { ProviderReviewUvCompleted } from '@/ui/delegation/provider-review-response';
import type { ProjectDraftFence } from './useProjectDraft';
import { errorMessage } from '@/shared/errorMessage';

export interface ProviderProgramForm { readonly intent: string; readonly expected: string; readonly shareProgram: boolean; readonly shareScene: boolean }
export interface ProviderProgramHostSnapshot {
  readonly projectId: string; readonly busy: boolean; readonly pendingTrial: boolean; readonly running: boolean;
  readonly pendingEditor: boolean; readonly epoch: number; readonly form: { readonly epoch: number; readonly value: ProviderProgramForm };
}
/** Local UI observations only. Distinct from the CLOSED host and every server actor. */
export interface ProviderProgramHost {
  read(): ProviderProgramHostSnapshot;
  subscribe(listener: () => void): () => void;
  stop(): void;
}
/** Entire selected artifact, without a fabricated text interval or a server permit. */
export interface ProviderProgramCapture { readonly selection: ProviderSelection; readonly fingerprint: string }
interface Pending { readonly controller: AbortController; readonly end: number }
interface Capture {
  readonly fence: ProjectDraftFence; readonly host: ProviderProgramHost; readonly hostRead: ProviderProgramHost['read'];
  readonly hostSubscribe: ProviderProgramHost['subscribe']; readonly hostStop: ProviderProgramHost['stop'];
  readonly beginFence: () => ProjectDraftFence; readonly transport: ProviderReviewRequestPort['transport'];
  readonly profile: ChildProfileEntry; readonly hostKey: string; readonly ownerId: string; readonly projectId: string;
  readonly controller: AbortController; readonly anchor: ParentSessionClock;
  last: ParentSessionClock; end: number; live: boolean; source?: LocalSourceSnapshot; value?: ProviderProgramCapture;
  metadata?: { readonly status: SyncStatus; readonly recipients: readonly SyncFamilyMember[] };
  pending?: Pending; choice: number; childKey: string; op?: ProviderProgramOperation;
}
export interface ProviderProgramOperation {
  readonly client: ProviderReviewBrowserClient; readonly controller: AbortController;
  readonly childKey: string; readonly choice: number; readonly capture: ProviderProgramCapture;
  prepared?: ProviderPreparedSelection; delivery?: ProviderReviewDelivery; startedAt?: Readonly<ParentSessionClock>;
  end: number;
}
export type ProviderProgramReviewState =
  | { status: 'idle' | 'capturing' }
  | { status: 'selected' | 'metadata'; capture: ProviderProgramCapture }
  | { status: 'choosing'; capture: ProviderProgramCapture; recipients: readonly SyncFamilyMember[]; childKey: string; message?: string }
  | { status: 'preparing'; capture: ProviderProgramCapture; op: ProviderProgramOperation }
  | { status: 'awaiting-parent'; capture: ProviderProgramCapture; op: ProviderProgramOperation; rendezvous: Readonly<{ childKey: string; runId: string }> }
  | { status: 'reading' | 'confirmed'; capture: ProviderProgramCapture; op: ProviderProgramOperation; delivery: ProviderReviewDelivery; startedAt: Readonly<ParentSessionClock> }
  | { status: 'invalidated' | 'refused'; message: string };
const CHANGED = 'Ton programme ou ta scène a changé. Touche à nouveau « Garder ce programme pour une aide ».';
const TOO_LONG = 'Ce programme est trop long pour être relu ici. Ton projet est gardé.';
const TOO_LATE = 'Le temps prévu est passé. Ton travail est gardé. Tu peux recommencer.';
const NOT_DONE = 'La relecture n’a pas abouti. Ton travail est gardé. Tu peux recommencer.';
function changed(): never { throw new Error(CHANGED); }
function validClock(now: ParentSessionClock) { return Number.isSafeInteger(now.wall) && now.wall >= 0 && Number.isFinite(now.monotonic) && now.monotonic >= 0; }
function observe(value: unknown) {
  if (value && typeof value === 'object') { try { void Promise.prototype.then.call(value, undefined, () => undefined); } catch { /* Not a native Promise. */ } }
}
function snapshot(host: ProviderProgramHost) {
  const raw = host.read();
  try {
    const value = captureAuthorizedJson(raw);
    if (!value.projectId || !Number.isSafeInteger(value.epoch) || value.epoch < 0 || !Number.isSafeInteger(value.form.epoch) || value.form.epoch < 0
      || ['busy', 'pendingTrial', 'running', 'pendingEditor'].some(key => typeof Reflect.get(value, key) !== 'boolean')) changed();
    return value;
  } catch (error) { observe(raw); throw error; }
}

/** Flush/CAS/physical continuity plus one real provider client per explicit recipient operation. No grant or emission. */
export function useSelectedProgramProviderReview(options: { beginFence(): ProjectDraftFence; host: ProviderProgramHost; transport: ProviderReviewRequestPort['transport'] }) {
  const [state, publish] = useState<ProviderProgramReviewState>({ status: 'idle' });
  const latest = useRef(options); latest.current = options;
  const active = useRef<Capture | null>(null), nominal = useRef(new WeakMap<ProviderProgramCapture, Capture>());
  const mounted = useRef(false), committed = useRef<object | null>(null); const renderToken = {}, renderCapture = active.current, renderChoice = active.current?.choice, renderMetadata = active.current?.metadata;
  function owns(c: Capture) { return mounted.current && active.current === c && c.live; }
  function set(c: Capture, next: ProviderProgramReviewState) { if (owns(c)) publish(next); }
  function retire(op?: ProviderProgramOperation) {
    if (!op) return; op.controller.abort();
    try { if (op.delivery) op.client.cancel(op.delivery); else if (op.prepared) op.client.cancel(op.prepared); } catch { /* Exact old target only. */ }
    op.client.close();
  }
  function invalidate(c: Capture | null, message = CHANGED) {
    if (!c || !c.live) return; c.live = false; c.controller.abort(); c.pending?.controller.abort(); retire(c.op);
    if (active.current === c && mounted.current) publish({ status: 'invalidated', message });
  }
  function guard(c: Capture, op?: ProviderProgramOperation) {
    const config = latest.current;
    if (!owns(c) || config.beginFence !== c.beginFence || config.host !== c.host || config.transport !== c.transport
      || c.host.read !== c.hostRead || c.host.subscribe !== c.hostSubscribe || c.host.stop !== c.hostStop) changed();
    const profile = selectActiveProfile(useFamilyStore.getState());
    if (!profile || profile !== c.profile || profile.demo || profile.id !== c.ownerId) changed();
    const view = snapshot(c.host);
    if (authorizedCanonicalJson(view) !== c.hostKey || view.busy || view.pendingTrial || view.running || view.pendingEditor) changed();
    const current = c.fence.read().confirmed;
    if (current.ownerId !== c.ownerId || current.id !== c.projectId) changed();
    if (c.source) assertLocalSource(current, c.source);
    const now = parentSessionClock();
    if (!validClock(now) || now.wall < c.last.wall || now.monotonic < c.last.monotonic
      || now.wall >= c.end || now.monotonic >= c.anchor.monotonic + c.end - c.anchor.wall) changed();
    c.last = now;
    if (op && (c.op !== op || op.controller.signal.aborted || op.choice !== c.choice || op.childKey !== c.childKey
      || now.wall >= op.end || now.monotonic >= c.anchor.monotonic + op.end - c.anchor.wall)) changed();
    return now;
  }
  async function wait<T>(c: Capture, run: () => Promise<T>, op?: ProviderProgramOperation, signal?: AbortSignal, deadline?: number): Promise<T> {
    const now = guard(c, op), end = Math.min(c.end, op?.end ?? c.end, deadline ?? now.wall + 30_000);
    const signals = [c.controller.signal, ...(op ? [op.controller.signal] : []), ...(signal ? [signal] : [])];
    let stop: (() => void) | undefined, timer: ReturnType<typeof setTimeout> | undefined;
    const denied = new Promise<never>((_, reject) => {
      stop = () => reject(new Error(CHANGED));
      for (const value of signals) { value.addEventListener('abort', stop, { once: true }); if (value.aborted) stop(); }
      timer = setTimeout(() => reject(new Error(TOO_LATE)), Math.max(0, Math.min(end - now.wall, c.anchor.monotonic + end - c.anchor.wall - now.monotonic)));
    });
    try {
      const work = Promise.resolve().then(() => { guard(c, op); for (const value of signals) value.throwIfAborted(); return run(); });
      const value = await Promise.race([work, denied]); guard(c, op); for (const value of signals) value.throwIfAborted(); return value;
    } finally { clearTimeout(timer); if (stop) for (const value of signals) value.removeEventListener('abort', stop); }
  }
  async function physical(c: Capture, op?: ProviderProgramOperation, signal?: AbortSignal, deadline?: number) {
    guard(c, op); if (!c.source) changed();
    const source = c.source, record = await wait(c, () => getProject(c.ownerId, c.projectId), op, signal, deadline); guard(c, op);
    if (!record) changed(); assertLocalSource(record, source);
  }
  function held(value: ProviderProgramCapture): Capture {
    const c = nominal.current.get(value); // Identity lookup BEFORE any capture property read.
    if (!c || active.current !== c) changed(); guard(c); return c;
  }
  function fail(c: Capture | null, error: unknown) {
    if (!c || !owns(c)) return;
    invalidate(c);
    if (active.current === c && mounted.current) publish({ status: 'refused', message: error instanceof Error && [CHANGED, TOO_LONG, TOO_LATE].includes(error.message) ? error.message : providerReviewFailureMessage(error, NOT_DONE) });
  }
  useLayoutEffect(() => { committed.current = renderToken; });
  useLayoutEffect(() => {
    mounted.current = true;
    const check = () => { const c = active.current; if (c?.live) { try { guard(c, c.op); } catch { invalidate(c); } } };
    const close = () => invalidate(active.current);
    const offHost = options.host.subscribe(check), offFamily = useFamilyStore.subscribe(close), offProfile = useProfileStore.subscribe(close);
    if (typeof offHost !== 'function') { observe(offHost); publish({ status: 'refused', message: CHANGED }); }
    window.addEventListener('pagehide', close); window.addEventListener(AUTH_CONTEXT_INTERRUPTED_EVENT, close);
    const timer = setInterval(check, 100);
    return () => {
      mounted.current = false; invalidate(active.current); offFamily(); offProfile(); if (typeof offHost === 'function') offHost(); clearInterval(timer);
      window.removeEventListener('pagehide', close); window.removeEventListener(AUTH_CONTEXT_INTERRUPTED_EVENT, close);
    };
  }, [options.host]);
  useLayoutEffect(() => { const c = active.current; if (c?.live) { try { guard(c, c.op); } catch { invalidate(c); } } });
  const rendered = () => mounted.current && committed.current === renderToken;
  async function capture(): Promise<void> {
    if (!rendered() || active.current !== renderCapture || (renderCapture && renderCapture.choice !== renderChoice)) return; invalidate(active.current); active.current = null; let c: Capture | null = null;
    try {
      const config = latest.current, profile = selectActiveProfile(useFamilyStore.getState()), before = snapshot(config.host);
      if (!profile || profile.demo || before.busy || before.pendingTrial || before.pendingEditor) throw new Error('Termine ce que tu écris et attends la fin de l’essai.');
      const form = before.form.value;
      if (!form.shareProgram || !form.shareScene || !form.intent.trim() || !form.expected.trim()) throw new Error('Coche ton programme et sa scène, puis écris ce que tu veux vérifier.');
      const fence = config.beginFence(), stopped: unknown = config.host.stop(); if (stopped !== undefined) { observe(stopped); changed(); }
      const next = snapshot(config.host);
      if (next.busy || next.pendingTrial || next.running || next.pendingEditor || next.projectId !== before.projectId
        || authorizedCanonicalJson(next.form) !== authorizedCanonicalJson(before.form) || next.epoch !== before.epoch) changed();
      const record = fence.read().confirmed, now = parentSessionClock(); if (!validClock(now) || record.ownerId !== profile.id || record.id !== next.projectId) changed();
      const own: Capture = { fence, host: config.host, hostRead: config.host.read, hostSubscribe: config.host.subscribe, hostStop: config.host.stop,
        beginFence: config.beginFence, transport: config.transport, profile, ownerId: record.ownerId, projectId: record.id, hostKey: authorizedCanonicalJson(next),
        controller: new AbortController(), anchor: now, last: now, end: now.wall + 30_000, live: true, choice: 0, childKey: '' };
      c = own; active.current = own; guard(own); publish({ status: 'capturing' });
      await wait(own, () => fence.flush()); guard(own);
      const saved = await wait(own, () => fence.transact(current => {
        guard(own); return createVersion(current.ownerId, current.id, 'Programme montré à un parent', current.revision);
      })); guard(own);
      const source = captureLocalSource(saved, crypto.randomUUID());
      const prepared = prepareProviderSelection({ format: 'precepteur-p4-provider-selection', version: 1, consumer: 'program-project',
        contract: { situation: 'project', action: 'propose-program', schoolPolicy: 'unknown' },
        task: { intent: form.intent, expected: form.expected, facts: [], hypotheses: [], unknowns: [], artifact: {
          activityId: source.activityId, contentVersion: source.contentVersion, engineVersion: ENGINE_VERSION, program: source.program, scene: source.scene } } });
      if (prepared.kind !== 'reviewable') throw new Error(TOO_LONG);
      const artifact = prepared.selection.task.artifact;
      if (!artifact || !getProviderArtifactPolicy({ activityId: artifact.activityId, contentVersion: artifact.contentVersion, engineVersion: artifact.engineVersion })) changed();
      own.source = source;
      const fingerprint = await wait(own, () => fingerprintLocalSource(source)); guard(own);
      const value: ProviderProgramCapture = Object.freeze({ selection: prepared.selection, fingerprint });
      own.value = value; nominal.current.set(value, own); await physical(own); guard(own);
      own.end = own.anchor.wall + 300_000; set(own, { status: 'selected', capture: value });
    } catch (error) { if (c) fail(c, error); else if (rendered()) publish({ status: 'refused', message: errorMessage(error, CHANGED) }); }
  }
  async function open(value: ProviderProgramCapture): Promise<void> {
    if (!rendered()) return; let c: Capture | null = null, pending: Pending | undefined;
    try {
      c = held(value); if (c.choice !== renderChoice) return; retire(c.op); c.op = undefined; c.pending?.controller.abort(); c.choice++; c.childKey = ''; c.metadata = undefined;
      const own = c; pending = { controller: new AbortController(), end: Math.min(own.end, guard(own).wall + 30_000) }; const request = pending; own.pending = request; set(own, { status: 'metadata', capture: value });
      await physical(own, undefined, request.controller.signal, request.end);
      const [status, members] = await wait(own, () => Promise.all([fetchSyncStatus(), fetchSyncFamily()]), undefined, request.controller.signal, request.end);
      await physical(own, undefined, request.controller.signal, request.end); if (own.pending !== request) return;
      const child = status.reachable && status.enabled && status.paired && !status.formerParent && !!status.deviceId && !status.awaitingFirstKey && !status.legacyRefused && !status.codeTooShort;
      const recipients = child && members ? members.filter((member, i) => status.childKeys.includes(member.key) && members.findIndex(other => other.key === member.key) === i).map(member => Object.freeze({ key: member.key, name: member.name })) : [];
      own.metadata = { status: { ...status, childKeys: [...status.childKeys] }, recipients: Object.freeze(recipients) }; own.pending = undefined;
      set(own, { status: 'choosing', capture: value, recipients, childKey: '', message: recipients.length ? undefined : 'Aucun enfant de la famille n’est relié à cet appareil. Demande à un parent de vérifier dans les Réglages de l’Espace Parents.' });
    } catch (error) { if (c && pending && c.pending === pending && !pending.controller.signal.aborted) fail(c, error); }
  }
  function chooseRecipient(value: ProviderProgramCapture, key: string) {
    if (!rendered()) return; let c: Capture | null = null;
    try {
      c = held(value); if (!c.metadata || c.metadata !== renderMetadata || (key !== '' && !c.metadata.recipients.some(member => member.key === key))) return;
      retire(c.op); c.op = undefined; c.choice++; c.childKey = key;
      set(c, { status: 'choosing', capture: value, recipients: c.metadata.recipients, childKey: key });
    } catch (error) { fail(c, error); }
  }
  async function prepare(value: ProviderProgramCapture, shared: boolean) {
    if (!rendered()) return; let c: Capture | null = null, op: ProviderProgramOperation | undefined;
    try {
      c = held(value); if (state.status !== 'choosing' || c.op || c.choice !== renderChoice) return; if (!c.metadata || !c.childKey || !c.metadata.recipients.some(member => member.key === c!.childKey)) changed();
      const own = c, selected = c.value; if (!selected) changed(); const now = guard(own);
      const actual = createProviderReviewClient({ transport: own.transport, assertViewCurrent: () => { if (!op) changed(); guard(own, op); } });
      const current: ProviderProgramOperation = { controller: new AbortController(), client: actual, childKey: own.childKey, choice: own.choice, capture: selected, end: Math.min(own.end, now.wall + 30_000) };
      op = current; own.op = current;
      // Same opaque client and delivery. The facade adds real physical reads around
      // public confirmation, never a post-guard on transport/closing headers.
      const facade: ProviderReviewBrowserClient = { ...actual, async confirm(delivery, declarations, signal) {
        if (current.delivery !== delivery) changed();
        const abort = () => current.controller.abort(); signal?.addEventListener('abort', abort, { once: true }); if (signal?.aborted) abort();
        try { await physical(own, current, signal); const result = await wait(own, () => actual.confirm(delivery, declarations, signal), current, signal, current.end);
          await physical(own, current, signal); return result;
        } catch (error) { if (own.op === current) fail(own, error); throw error; }
        finally { signal?.removeEventListener('abort', abort); }
      } };
      // client is a stable facade per operation; it never creates/adopts handles.
      Object.defineProperty(current, 'client', { value: Object.freeze(facade), enumerable: true });
      set(own, { status: 'preparing', capture: selected, op: current }); await physical(own, current);
      const bindingSha256 = await wait(own, () => authorizedDigest(captureAuthorizedJson({ format: 'precepteur-local-provider-program-binding', version: 1,
        fingerprint: selected.fingerprint, nonce: crypto.randomUUID(), profileId: own.profile.id, deviceId: own.metadata!.status.deviceId,
        childKey: current.childKey, choice: current.choice, selection: selected.selection })), current);
      await physical(own, current);
      const prepared = await wait(own, () => actual.prepare({ childKey: current.childKey, selection: selected.selection, bindingSha256 },
        { assertSourceCurrent: () => { guard(own, current); } }, current.controller.signal), current);
      current.prepared = prepared; current.end = Math.min(own.end, prepared.summary.selectionExpiresAtMs); await physical(own, current);
      if (!shared) { set(own, { status: 'awaiting-parent', capture: selected, op: current, rendezvous: Object.freeze({ childKey: current.childKey, runId: prepared.summary.runId }) }); return; }
      const anchor = Object.freeze(guard(own, current)); current.startedAt = anchor; current.end = Math.min(current.end, anchor.wall + 30_000);
      const delivery = await wait(own, () => actual.reviewShared(prepared, current.controller.signal), current);
      current.delivery = delivery; current.end = Math.min(own.end, prepared.summary.selectionExpiresAtMs, delivery.review.protocol.expiresAtMs);
      await physical(own, current); guard(own, current);
      set(own, { status: 'reading', capture: selected, op: current, delivery, startedAt: anchor });
    } catch (error) { if (op) retire(op); if (c && (!op || c.op === op)) fail(c, error); }
  }
  function cancel(value?: ProviderProgramCapture, target?: ProviderProgramOperation) {
    if (!rendered() || (!value && active.current !== renderCapture)) return;
    try { const c = value ? held(value) : active.current; if (!c || !owns(c) || c.choice !== renderChoice || (target && c.op !== target)) return;
      retire(c.op); c.op = undefined; c.pending?.controller.abort(); c.pending = undefined;
      if (c.value) set(c, c.metadata ? { status: 'choosing', capture: c.value, recipients: c.metadata.recipients, childKey: c.childKey } : { status: 'selected', capture: c.value });
    } catch { /* A retired A cannot cancel B. */ }
  }
  function completed(target: ProviderProgramOperation, delivery: ProviderReviewDelivery, result: ProviderReviewUvCompleted) {
    const c = active.current;
    try { if (!c || c.op !== target || target.delivery !== delivery || result.permissionToEmit !== 'none' || !target.startedAt || !c.value) changed();
      guard(c, target); set(c, { status: 'confirmed', capture: c.value, op: target, delivery, startedAt: target.startedAt });
    } catch { if (c?.op === target) invalidate(c); }
  }
  return { state, capture, open, chooseRecipient, prepareShared: (value: ProviderProgramCapture) => prepare(value, true),
    prepareSeparate: (value: ProviderProgramCapture) => prepare(value, false), cancel, completed,
    leave() { if (rendered() && active.current === renderCapture && renderCapture?.choice === renderChoice) invalidate(renderCapture); } };
}
