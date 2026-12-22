'use client';

import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { authorizedCanonicalJson, captureAuthorizedJson } from '@/engines/delegation/projection-json';
import type { ProviderSelection } from '@/engines/delegation/provider-selection';
import { useFamilyStore, selectActiveProfile, type ChildProfileEntry } from '@/stores/useFamilyStore';
import { useProfileStore } from '@/stores/useProfileStore';
import { AUTH_CONTEXT_INTERRUPTED_EVENT } from '@/ui/agent/auth-context';
import { parentSessionClock, type ParentSessionClock, type ProviderReviewRequestPort } from '@/ui/agent/client';
import { fetchSyncFamily, fetchSyncStatus, type SyncFamilyMember, type SyncStatus } from '@/ui/sync/client';
import { createProviderReviewClient, type ProviderPreparedSelection, type ProviderReviewDelivery } from './provider-review-client';
import { providerReviewFailureMessage, type ProviderReviewBrowserClient } from './ProviderSelectedReview';
import type { ProviderReviewUvCompleted } from './provider-review-response';

export interface SelectedTextCapture {
  readonly source: unknown; readonly start: number; readonly end: number; readonly selection: ProviderSelection;
}
export interface SelectedTextSource<C extends SelectedTextCapture> {
  assertCurrent(capture: C): void;
  subscribe(listener: () => void): () => void;
}
interface Pending { controller: AbortController; deadline: ParentSessionClock }
export interface SelectedTextProviderOperation extends Pending {
  readonly client: ProviderReviewBrowserClient; readonly childKey: string; readonly choice: number;
  readonly metadata: object; readonly started: ParentSessionClock;
  prepared?: ProviderPreparedSelection; delivery?: ProviderReviewDelivery; reviewStarted?: ParentSessionClock;
}
export type SelectedTextProviderState =
  | { phase: 'closed' }
  | { phase: 'metadata' }
  | { phase: 'choosing'; recipients: readonly SyncFamilyMember[]; childKey: string; message?: string }
  | { phase: 'preparing'; op: SelectedTextProviderOperation }
  | { phase: 'awaiting-parent'; op: SelectedTextProviderOperation; rendezvous: Readonly<{ childKey: string; runId: string }> }
  | { phase: 'reading' | 'confirmed'; op: SelectedTextProviderOperation; delivery: ProviderReviewDelivery; startedAt: Readonly<ParentSessionClock> }
  | { phase: 'invalidated' | 'refused'; message: string };
interface Lifetime<C extends SelectedTextCapture> {
  readonly source: SelectedTextSource<C>; readonly capture: C; readonly transport: ProviderReviewRequestPort['transport'];
  readonly assert: SelectedTextSource<C>['assertCurrent']; readonly subscribe: SelectedTextSource<C>['subscribe'];
  live: boolean; invalid: boolean; opened: boolean; render: object | null; generation: number; choice: number;
  profile?: ChildProfileEntry; last: ParentSessionClock; pending?: Pending; op?: SelectedTextProviderOperation;
  metadata?: { status: SyncStatus; recipients: readonly SyncFamilyMember[] }; childKey: string;
}
const CHANGED = 'Le texte ou le profil a changé. Choisis de nouveau ton passage, puis prépare la relecture.';
const NOT_PREPARED = 'La relecture n’a pas pu être préparée. Aucune IA n’a été contactée. Réessaie.';
function changed(): never { throw new Error(CHANGED); }
function validClock(now: ParentSessionClock) { return Number.isSafeInteger(now.wall) && now.wall >= 0 && Number.isFinite(now.monotonic) && now.monotonic >= 0; }
function endAt(wall: number, start: ParentSessionClock): ParentSessionClock {
  if (!Number.isSafeInteger(wall) || wall <= start.wall || !validClock(start)) return changed();
  const monotonic = start.monotonic + wall - start.wall; if (!Number.isFinite(monotonic)) return changed();
  return { wall, monotonic };
}
const min = (a: ParentSessionClock, b: ParentSessionClock): ParentSessionClock => ({ wall: Math.min(a.wall, b.wall), monotonic: Math.min(a.monotonic, b.monotonic) });

/** Local source continuity only. Neither callback, profile ID, digest nor recipient metadata is server authority. */
export function useSelectedTextProviderReview<C extends SelectedTextCapture>(options: {
  source: SelectedTextSource<C>; capture: C; transport: ProviderReviewRequestPort['transport'];
}) {
  const life = useMemo<Lifetime<C>>(() => ({ source: options.source, capture: options.capture, transport: options.transport,
    assert: options.source.assertCurrent, subscribe: options.source.subscribe, live: false, invalid: false, opened: false,
    render: null, generation: 0, choice: 0, last: parentSessionClock(), childKey: '' }), [options.source, options.capture, options.transport]);
  const active = useRef<Lifetime<C> | null>(null), [published, publish] = useState<{ life: Lifetime<C>; state: SelectedTextProviderState } | null>(null);
  const renderToken = {}, renderedGeneration = life.generation, renderedChoice = life.choice;
  const state: SelectedTextProviderState = published?.life === life ? published.state : { phase: 'closed' };
  const owns = (target: Lifetime<C>) => active.current === target && target.live;
  function set(target: Lifetime<C>, next: SelectedTextProviderState) { if (owns(target)) publish({ life: target, state: next }); }
  function retire(op?: SelectedTextProviderOperation) {
    if (!op) return; op.controller.abort();
    try { if (op.delivery) op.client.cancel(op.delivery); else if (op.prepared) op.client.cancel(op.prepared); } catch { /* Exact already retired target. */ }
    op.client.close();
  }
  function clearWork(target: Lifetime<C>) {
    target.pending?.controller.abort(); target.pending = undefined; retire(target.op); target.op = undefined;
  }
  function invalidate(target: Lifetime<C>) {
    target.invalid = true; target.generation++; target.choice++; target.childKey = ''; target.metadata = undefined; clearWork(target);
    if (target.opened) set(target, { phase: 'invalidated', message: CHANGED });
  }
  function guard(target: Lifetime<C>, op?: SelectedTextProviderOperation) {
    if (!owns(target) || target.invalid) return changed();
    // Nominal lookup MUST precede every capture property read, including a clone/getter candidate.
    const result: unknown = target.assert.call(target.source, target.capture);
    if (result !== undefined) {
      if (result && typeof result === 'object') { try { void Promise.prototype.then.call(result, undefined, () => undefined); } catch { /* Not native Promise. */ } }
      return changed();
    }
    const profile = selectActiveProfile(useFamilyStore.getState()), now = parentSessionClock();
    if (!profile || profile.demo || (target.profile && profile !== target.profile) || !validClock(now)
      || !validClock(target.last) || now.wall < target.last.wall || now.monotonic < target.last.monotonic) return changed();
    target.last = now;
    if (op && (target.op !== op || op.controller.signal.aborted || target.metadata !== op.metadata
      || target.choice !== op.choice || target.childKey !== op.childKey || now.wall >= op.deadline.wall || now.monotonic >= op.deadline.monotonic)) return changed();
    return now;
  }
  function rendered() { return owns(life) && life.render === renderToken && !life.invalid
    && life.generation === renderedGeneration && life.choice === renderedChoice; }
  async function wait<T>(target: Lifetime<C>, pending: Pending, run: () => Promise<T>, op?: SelectedTextProviderOperation): Promise<T> {
    const check = () => {
      const now = guard(target, op); pending.controller.signal.throwIfAborted();
      if (now.wall >= pending.deadline.wall || now.monotonic >= pending.deadline.monotonic) return changed(); return now;
    };
    const now = check(); let stop: (() => void) | undefined, timer: ReturnType<typeof setTimeout> | undefined;
    const refused = new Promise<never>((_, reject) => {
      stop = () => reject(new Error(CHANGED)); pending.controller.signal.addEventListener('abort', stop, { once: true });
      if (pending.controller.signal.aborted) stop();
      timer = setTimeout(() => { pending.controller.abort(); reject(new Error('Le délai de préparation est terminé. Reprends ton choix.')); },
        Math.max(0, Math.min(pending.deadline.wall - now.wall, pending.deadline.monotonic - now.monotonic)));
    });
    try {
      const work = Promise.resolve().then(() => { check(); return run(); });
      const value = await Promise.race([work, refused]); check(); return value;
    } finally { clearTimeout(timer); if (stop) pending.controller.signal.removeEventListener('abort', stop); }
  }
  async function metadata() {
    if (!rendered()) return;
    life.opened = true;
    try { guard(life); } catch { invalidate(life); return; }
    life.profile = selectActiveProfile(useFamilyStore.getState())!;
    const generation = ++life.generation; life.choice++; life.childKey = ''; life.metadata = undefined; clearWork(life);
    const started = parentSessionClock(), pending: Pending = { controller: new AbortController(), deadline: endAt(started.wall + 30_000, started) };
    life.pending = pending; set(life, { phase: 'metadata' });
    try {
      const [status, members] = await wait(life, pending, () => Promise.all([fetchSyncStatus(), fetchSyncFamily()]));
      guard(life); if (life.pending !== pending || life.generation !== generation) return;
      const child = status.reachable && status.enabled && status.paired && !status.formerParent && !!status.deviceId
        && !status.awaitingFirstKey && !status.legacyRefused && !status.codeTooShort;
      const recipients = child && members ? members.filter((member, index) => status.childKeys.includes(member.key)
        && members.findIndex(other => other.key === member.key) === index).map(member => Object.freeze({ key: member.key, name: member.name })) : [];
      life.metadata = { status: { ...status, childKeys: [...status.childKeys] }, recipients: Object.freeze(recipients) };
      set(life, { phase: 'choosing', recipients: life.metadata.recipients, childKey: '', message: recipients.length ? undefined
        : 'Aucun enfant de la famille n’est relié à cet appareil. Demande à un parent de vérifier dans les Réglages de l’Espace Parents.' });
    } catch {
      if (owns(life) && life.pending === pending && life.generation === generation && !life.invalid)
        set(life, { phase: 'refused', message: 'Les prénoms de ta famille n’ont pas pu être chargés. Rien n’a été envoyé. Vérifie ta connexion, puis réessaie.' });
    } finally { if (life.pending === pending) life.pending = undefined; }
  }
  function chooseRecipient(key: string) {
    // Keep both real field transitions in one React batch; only later action
    // buttons are tied to the choice revision captured by their render.
    if (!owns(life) || life.invalid || life.render !== renderToken || life.generation !== renderedGeneration) return;
    try { guard(life); } catch { invalidate(life); return; }
    const data = life.metadata; if (!data || (key !== '' && !data.recipients.some(member => member.key === key))) return;
    life.choice++; clearWork(life); life.childKey = key;
    set(life, { phase: 'choosing', recipients: data.recipients, childKey: key });
  }
  async function prepare(mode: 'shared' | 'separate') {
    if (!rendered() || state.phase !== 'choosing') return;
    let op: SelectedTextProviderOperation | undefined;
    try {
      const started = guard(life), data = life.metadata, key = life.childKey;
      if (!data || !data.recipients.some(member => member.key === key)) return;
      // Read captured bytes only AFTER the real source accepted this identity.
      const captured = captureAuthorizedJson({ source: life.capture.source, start: life.capture.start,
        end: life.capture.end, selection: life.capture.selection });
      clearWork(life); life.generation++;
      const own: SelectedTextProviderOperation = { controller: new AbortController(), started, deadline: endAt(started.wall + 30_000, started),
        metadata: data, choice: life.choice, childKey: key,
        client: createProviderReviewClient({ transport: life.transport, assertViewCurrent: () => { guard(life, own); } }) };
      op = own; life.op = own; set(life, { phase: 'preparing', op: own });
      const binding = authorizedCanonicalJson(captureAuthorizedJson({ format: 'precepteur-local-selected-text-binding', version: 1,
        profileId: life.profile!.id, deviceId: data.status.deviceId, childKey: key, choice: life.choice,
        nonce: crypto.randomUUID(), captured }));
      const bytes = new TextEncoder().encode(binding), subtle = crypto.subtle;
      const hashed = await wait(life, own, () => subtle.digest('SHA-256', bytes), own); guard(life, own);
      if (hashed.byteLength !== 32) return changed();
      const bindingSha256 = Array.from(new Uint8Array(hashed), byte => byte.toString(16).padStart(2, '0')).join('');
      const prepared = await wait(life, own, () => own.client.prepare({ childKey: key, selection: captured.selection, bindingSha256 },
        { assertSourceCurrent: () => { guard(life, own); } }, own.controller.signal), own); guard(life, own); own.prepared = prepared;
      const selectionEnd = endAt(Math.min(prepared.summary.selectionExpiresAtMs, started.wall + 300_000), started);
      own.deadline = selectionEnd;
      if (mode === 'separate') {
        set(life, { phase: 'awaiting-parent', op: own, rendezvous: Object.freeze({ childKey: key, runId: prepared.summary.runId }) }); return;
      }
      const reviewStarted = guard(life, own); own.reviewStarted = reviewStarted;
      own.deadline = min(selectionEnd, endAt(reviewStarted.wall + 30_000, reviewStarted));
      const delivery = await wait(life, own, () => own.client.reviewShared(prepared, own.controller.signal), own); guard(life, own);
      own.delivery = delivery; own.deadline = min(selectionEnd, endAt(delivery.review.protocol.expiresAtMs, reviewStarted)); guard(life, own);
      set(life, { phase: 'reading', op: own, delivery, startedAt: reviewStarted });
    } catch (error) {
      if (op) retire(op);
      if (owns(life) && !life.invalid && (!op || life.op === op)) { if (life.op === op) life.op = undefined; set(life, { phase: 'refused', message: providerReviewFailureMessage(error, NOT_PREPARED) }); }
    }
  }
  function cancel(target?: SelectedTextProviderOperation) {
    // Async callers provide their own operation; a UI no-argument handler is
    // bound to this committed render, never whichever replacement happens now.
    if (!owns(life) || (target ? life.op !== target : !rendered())) return;
    const own = target ?? life.op; if (own) retire(own); if (life.op === own) life.op = undefined;
    life.pending?.controller.abort(); life.pending = undefined;
    set(life, { phase: 'choosing', recipients: life.metadata?.recipients ?? [], childKey: life.childKey });
  }
  function completed(target: SelectedTextProviderOperation, delivery: ProviderReviewDelivery, result: ProviderReviewUvCompleted) {
    if (!owns(life) || life.op !== target || target.delivery !== delivery || !target.reviewStarted) return;
    try { guard(life, target); target.deadline = min(target.deadline, endAt(result.expiresAtMs, target.reviewStarted)); guard(life, target);
      set(life, { phase: 'confirmed', op: target, delivery, startedAt: target.reviewStarted }); } catch { invalidate(life); }
  }
  useLayoutEffect(() => { life.render = renderToken; });
  useLayoutEffect(() => {
    active.current = life; life.live = true;
    const stop = () => invalidate(life);
    let offSource: (() => void) | undefined;
    try { offSource = life.subscribe.call(life.source, stop); } catch { invalidate(life); }
    const offFamily = useFamilyStore.subscribe(stop), offProfile = useProfileStore.subscribe(stop);
    window.addEventListener(AUTH_CONTEXT_INTERRUPTED_EVENT, stop); window.addEventListener('pagehide', stop);
    const timer = window.setInterval(() => { if (!life.opened || life.invalid) return; try { guard(life, life.op); } catch { invalidate(life); } }, 100);
    return () => {
      life.live = false; offSource?.(); offFamily(); offProfile(); window.clearInterval(timer);
      window.removeEventListener(AUTH_CONTEXT_INTERRUPTED_EVENT, stop); window.removeEventListener('pagehide', stop);
      clearWork(life); if (active.current === life) active.current = null;
    };
  }, [life]);
  return { state, open: metadata, refresh: metadata, chooseRecipient, prepareShared: () => prepare('shared'), prepareSeparate: () => prepare('separate'), cancel, completed };
}
