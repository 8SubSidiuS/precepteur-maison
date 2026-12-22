'use client';

/** Local selection + closed parent review. No execution, claim, application or model. */
import { useCallback, useEffect, useRef, useState } from 'react';
import { createVersion, getProject } from '@/stores/projects';
import { useFamilyStore } from '@/stores/useFamilyStore';
import { captureLocalSource, fingerprintLocalSource, assertLocalSource } from '@/engines/delegation/local-context';
import {
  authorizedCanonicalJson, authorizedDigest, captureAuthorizedJson, captureAuthorizedPreparation,
  CLOSED_AUTHORIZED_MANIFEST, type AuthorizedPreparation,
} from '@/engines/delegation/authorized-preparation';
import { CLOSED_SELECTED_POLICY_ID, type SelectedProjection } from '@/engines/delegation/selected-projection';
import type { DelegationContext, HelpContract } from '@/engines/delegation/types';
import {
  createClosedApprovalClient, type ApprovedSelection, type ClosedApprovalClient, type ClosedApprovalTransport,
  type ClosedReviewDelivery, type ClosedRunSelector, type PreparedSelection, type ChildReviewObservation, type ChildReviewApprovedObservation,
} from '@/ui/delegation/approval-client';
import { AUTH_CONTEXT_INTERRUPTED_EVENT } from '@/ui/agent/auth-context';
import type { ProjectDraftFence } from './useProjectDraft';

export interface SelectedProgramPanel { readonly contract: HelpContract; readonly context: Omit<DelegationContext, 'program'> }
export interface SelectedProgramHostSnapshot {
  readonly projectId: string;
  readonly busy: boolean; readonly pendingTrial: boolean; readonly running: boolean;
  readonly recipient: null | { readonly profileId: string; readonly childKey: string; readonly explicit: true; readonly epoch: number };
  readonly panel: { readonly epoch: number; readonly value: SelectedProgramPanel };
}
/** Stable host port. Epochs never rewind; subscribe notifies synchronously, including ABA. */
export interface SelectedProgramHost {
  read(): SelectedProgramHostSnapshot;
  subscribe(changed: () => void): () => void;
  /** Stop actual simulation; read() must still report busy/pendingTrial until it is really quiescent. */
  stop(): void;
}
export interface LocalProgramSelection {
  readonly packet: AuthorizedPreparation; readonly projection: SelectedProjection;
  readonly childKey: string;
  readonly bindingSha256: string; readonly projectionSha256: string; readonly manifestSha256: string;
}
export type SelectedProgramReviewState =
  | { readonly status: 'idle' | 'capturing' | 'preparing' }
  | { readonly status: 'selected'; readonly selection: LocalProgramSelection }
  | { readonly status: 'review'; readonly selection: LocalProgramSelection; readonly delivery: ClosedReviewDelivery }
  | { readonly status: 'awaiting-parent'; readonly selection: LocalProgramSelection; readonly rendezvous: ClosedRunSelector; readonly checking?: true }
  | { readonly status: 'remote-authorized'; readonly selection: LocalProgramSelection; readonly rendezvous: ClosedRunSelector; readonly observation: ChildReviewApprovedObservation }
  | { readonly status: 'confirming'; readonly selection: LocalProgramSelection; readonly delivery: ClosedReviewDelivery }
  | { readonly status: 'authorized'; readonly selection: LocalProgramSelection; readonly delivery: ClosedReviewDelivery; readonly approval: ApprovedSelection }
  | { readonly status: 'invalidated' | 'refused'; readonly message: string };
export class SelectedProgramReviewError extends Error {
  constructor(readonly code: 'changed' | 'not-ready' | 'recipient' | 'input') {
    super(code === 'not-ready' ? 'Arrête l’essai et attends qu’il soit enregistré. Puis recommence.'
      : code === 'recipient' ? 'Choisis d’abord un prénom dans la liste.'
        : 'Ton projet a changé. Touche à nouveau « Choisir ce programme pour la relecture ».');
    this.name = 'SelectedProgramReviewError';
  }
}
interface Operation {
  readonly fence: ProjectDraftFence; readonly host: SelectedProgramHost;
  readonly hostRead: SelectedProgramHost['read']; readonly hostSubscribe: SelectedProgramHost['subscribe']; readonly hostStop: SelectedProgramHost['stop'];
  readonly beginFence: () => ProjectDraftFence; readonly transport: ClosedApprovalTransport;
  readonly controller: AbortController; readonly profileEpoch: number; readonly ownerId: string; readonly projectId: string;
  readonly hostKey: string; readonly snapshot: SelectedProgramHostSnapshot;
  client: ClosedApprovalClient; selection?: LocalProgramSelection; prepared?: PreparedSelection; delivery?: ClosedReviewDelivery; rendezvous?: ClosedRunSelector;
  phase: 'capturing' | 'selected' | 'preparing' | 'review' | 'awaiting-parent' | 'observing-parent' | 'remote-authorized' | 'confirming' | 'authorized';
  valid: boolean; lastClock: number; lastMonotonic: number; deadline?: number; monotonicDeadline?: number;
  selectionClock?: { readonly wall: number; readonly monotonic: number; readonly end: number };
}
function changed(): never { throw new SelectedProgramReviewError('changed'); }
const epoch = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
function observeRejectedPromise(value: unknown) {
  if (value && typeof value === 'object') { try { void Promise.prototype.then.call(value, undefined, () => undefined); } catch { /* Not a native promise. */ } }
}
function exact(value: object, keys: readonly string[]) {
  const actual = Object.keys(value);
  if (actual.length !== keys.length || actual.sort().join(',') !== [...keys].sort().join(',')) throw new SelectedProgramReviewError('input');
}
function readHost(host: SelectedProgramHost): SelectedProgramHostSnapshot {
  const raw = host.read();
  let snapshot: SelectedProgramHostSnapshot;
  try { snapshot = captureAuthorizedJson(raw); }
  catch (error) { observeRejectedPromise(raw); throw error; }
  exact(snapshot, ['projectId', 'busy', 'pendingTrial', 'running', 'recipient', 'panel']);
  if (typeof snapshot.projectId !== 'string' || !snapshot.projectId || typeof snapshot.busy !== 'boolean'
    || typeof snapshot.pendingTrial !== 'boolean' || typeof snapshot.running !== 'boolean'
    || !snapshot.panel || !epoch(snapshot.panel.epoch)) throw new SelectedProgramReviewError('input');
  exact(snapshot.panel, ['epoch', 'value']); exact(snapshot.panel.value, ['contract', 'context']);
  exact(snapshot.panel.value.context, ['intent', 'expected', 'facts', 'hypotheses', 'unknowns', 'sourceText', 'shareSourceText', 'shareProgram']);
  const recipient = snapshot.recipient;
  if (!recipient || recipient.explicit !== true || !epoch(recipient.epoch) || typeof recipient.profileId !== 'string'
    || typeof recipient.childKey !== 'string' || !/^[a-z0-9-]{1,40}$/.test(recipient.childKey)) throw new SelectedProgramReviewError('recipient');
  exact(recipient, ['profileId', 'childKey', 'explicit', 'epoch']);
  return snapshot;
}

export function useSelectedProgramReview(options: {
  beginFence(): ProjectDraftFence; host: SelectedProgramHost; transport: ClosedApprovalTransport;
}) {
  const [state, setState] = useState<SelectedProgramReviewState>({ status: 'idle' });
  const latest = useRef(options); latest.current = options;
  const alive = useRef(false), current = useRef<Operation | null>(null), profileEpoch = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const clearTimer = useCallback(() => { if (timer.current !== undefined) clearTimeout(timer.current); timer.current = undefined; }, []);
  const invalidate = useCallback((op: Operation | null = current.current) => {
    if (!op || !op.valid) return;
    op.valid = false; op.controller.abort();
    if (current.current === op) { clearTimer(); if (alive.current) setState({ status: 'invalidated', message: 'Ton projet a changé, ou la relecture a été arrêtée. Touche à nouveau « Choisir ce programme pour la relecture ».' }); }
  }, [clearTimer]);
  const guard = useCallback((op: Operation) => {
    try {
      if (!alive.current || current.current !== op || !op.valid || op.controller.signal.aborted
        || latest.current.beginFence !== op.beginFence || latest.current.host !== op.host || latest.current.transport !== op.transport
        || op.host.read !== op.hostRead || op.host.subscribe !== op.hostSubscribe || op.host.stop !== op.hostStop
        || profileEpoch.current !== op.profileEpoch) changed();
      const family = useFamilyStore.getState();
      if (family.activeProfileId !== op.ownerId || !family.profiles.some(p => p.id === op.ownerId && !p.demo)) changed();
      const host = readHost(op.host);
      if (authorizedCanonicalJson(host) !== op.hostKey || host.busy || host.pendingTrial || host.running) changed();
      const view = op.fence.read();
      if (view.confirmed.ownerId !== op.ownerId || view.confirmed.id !== op.projectId) changed();
      if (op.selection) assertLocalSource(view.confirmed, op.selection.packet.source);
      const now = Date.now(), monotonic = performance.now();
      if (!epoch(now) || now < op.lastClock || !Number.isFinite(monotonic) || monotonic < 0 || !Number.isFinite(op.lastMonotonic) || monotonic < op.lastMonotonic
        || (op.deadline !== undefined && now >= op.deadline) || (op.monotonicDeadline !== undefined && monotonic >= op.monotonicDeadline)) changed();
      op.lastClock = now; op.lastMonotonic = monotonic;
    } catch (error) { invalidate(op); throw error; }
  }, [invalidate]);
  const physical = useCallback(async (op: Operation) => {
    guard(op); const selection = op.selection; if (!selection) changed();
    const record = await getProject(op.ownerId, op.projectId); guard(op);
    try { if (!record) changed(); assertLocalSource(record, selection.packet.source); }
    catch (error) { invalidate(op); throw error; }
  }, [guard, invalidate]);
  const arm = useCallback((op: Operation, deadline: number) => {
    const now = Date.now(), monotonic = performance.now();
    const clock = op.selectionClock; if (!clock || deadline > clock.end) { invalidate(op); changed(); }
    const end = clock.monotonic + Math.max(0, deadline - clock.wall);
    if (!epoch(deadline) || deadline <= now || !Number.isFinite(end) || end <= monotonic) { invalidate(op); changed(); }
    clearTimer(); op.deadline = deadline; op.monotonicDeadline = end;
    timer.current = setTimeout(() => invalidate(op), Math.min(deadline - now, end - monotonic));
  }, [clearTimer, invalidate]);
  const refuse = useCallback((op: Operation | null, error: unknown): never => {
    if (op && current.current === op && op.valid) {
      op.valid = false; op.controller.abort(); clearTimer();
      if (alive.current) setState({ status: 'refused', message: 'La relecture n’a pas pu être préparée. Ton programme est gardé. Tu peux recommencer.' });
    } else if (!op && alive.current) setState({ status: 'refused', message: error instanceof SelectedProgramReviewError ? error.message : 'La relecture n’a pas pu être préparée. Ton travail est gardé.' });
    throw error;
  }, [clearTimer]);
  useEffect(() => {
    alive.current = true;
    const check = () => { const op = current.current; if (op?.valid) { try { guard(op); } catch { /* guard already invalidated it. */ } } };
    const unsubscribe = useFamilyStore.subscribe((next, before) => {
      if (next.activeProfileId !== before.activeProfileId) { profileEpoch.current += 1; invalidate(); }
      else check();
    });
    const unsubscribeHost = options.host.subscribe(check);
    if (typeof unsubscribeHost !== 'function') {
      observeRejectedPromise(unsubscribeHost); unsubscribe(); alive.current = false;
      setState({ status: 'refused', message: 'Cet écran ne peut plus suivre la relecture. Recommence si tu veux.' });
      return () => { invalidate(); clearTimer(); };
    }
    const interrupted = () => invalidate();
    window.addEventListener('pagehide', interrupted); window.addEventListener(AUTH_CONTEXT_INTERRUPTED_EVENT, interrupted);
    return () => {
      alive.current = false; invalidate(); clearTimer(); unsubscribe(); unsubscribeHost();
      window.removeEventListener('pagehide', interrupted); window.removeEventListener(AUTH_CONTEXT_INTERRUPTED_EVENT, interrupted);
    };
  }, [options.host, guard, invalidate, clearTimer]);
  // Edits/foreign confirmations also rerender the actual draft hook. This
  // refreshes the visible state; synchronous guards still protect every action
  // and await, and store/host subscriptions independently detect ABA.
  useEffect(() => {
    const op = current.current;
    if (op?.valid) { try { guard(op); } catch { /* Already invalidated. */ } }
  });

  const capture = useCallback(async (): Promise<LocalProgramSelection> => {
    invalidate(); current.current = null; clearTimer();
    let op: Operation | null = null;
    try {
      if (!alive.current) changed();
      const config = latest.current, startingProfileEpoch = profileEpoch.current;
      const hostRead = config.host.read, hostSubscribe = config.host.subscribe, hostStop = config.host.stop;
      const before = readHost(config.host);
      if (before.busy || before.pendingTrial) throw new SelectedProgramReviewError('not-ready');
      if (before.panel.value.contract.situation !== 'project' || before.panel.value.contract.action !== 'propose-program'
        || before.panel.value.context.shareProgram !== true) throw new SelectedProgramReviewError('input');
      const fence = config.beginFence();
      const stopped: unknown = config.host.stop();
      if (stopped !== undefined) {
        observeRejectedPromise(stopped);
        throw new SelectedProgramReviewError('not-ready');
      }
      const snapshot = readHost(config.host);
      if (snapshot.busy || snapshot.pendingTrial || snapshot.running) throw new SelectedProgramReviewError('not-ready');
      if (snapshot.projectId !== before.projectId || authorizedCanonicalJson(snapshot.panel) !== authorizedCanonicalJson(before.panel)
        || authorizedCanonicalJson(snapshot.recipient) !== authorizedCanonicalJson(before.recipient)) changed();
      const view = fence.read(), recipient = snapshot.recipient;
      if (!recipient || recipient.profileId !== view.confirmed.ownerId || snapshot.projectId !== view.confirmed.id) throw new SelectedProgramReviewError('recipient');
      const holder: { operation?: Operation } = {};
      const client = createClosedApprovalClient({ transport: config.transport, assertCurrent() {
        const own = holder.operation; if (!own) changed(); guard(own);
      } });
      const startedWall = Date.now(), startedMonotonic = performance.now();
      const created: Operation = { fence, host: config.host, hostRead, hostSubscribe, hostStop,
        beginFence: config.beginFence, transport: config.transport,
        controller: new AbortController(), profileEpoch: startingProfileEpoch, ownerId: view.confirmed.ownerId, projectId: view.confirmed.id,
        snapshot, hostKey: authorizedCanonicalJson(snapshot), client,
        phase: 'capturing', valid: true, lastClock: startedWall, lastMonotonic: startedMonotonic };
      holder.operation = created;
      op = created; current.current = op; guard(op); setState({ status: 'capturing' });
      await fence.flush(); guard(op);
      const record = await fence.transact(currentRecord => {
        guard(created);
        return createVersion(currentRecord.ownerId, currentRecord.id, 'Programme montré à un parent', currentRecord.revision);
      });
      guard(op);
      const source = captureLocalSource(record, crypto.randomUUID());
      const program = record.draft.program; if (!program) throw new SelectedProgramReviewError('input');
      const { packet, projection } = captureAuthorizedPreparation({ format: 'precepteur-p4-child-prepared', version: 1,
        source, manifest: CLOSED_AUTHORIZED_MANIFEST,
        request: { binding: source.binding, activityId: source.activityId, contract: snapshot.panel.value.contract,
          context: { ...snapshot.panel.value.context, program } } });
      const bindingSha256 = await fingerprintLocalSource(source); guard(op);
      const projectionSha256 = await authorizedDigest(projection); guard(op);
      const manifestSha256 = await authorizedDigest(CLOSED_AUTHORIZED_MANIFEST); guard(op);
      const selection = captureAuthorizedJson({ packet, projection, childKey: recipient.childKey, bindingSha256, projectionSha256, manifestSha256 });
      op.selection = selection; await physical(op); guard(op);
      op.phase = 'selected'; setState({ status: 'selected', selection }); return selection;
    } catch (error) { return refuse(op, error); }
  }, [invalidate, clearTimer, guard, physical, refuse]);
  const prepare = useCallback(async (shared: boolean): Promise<ClosedReviewDelivery | ClosedRunSelector> => {
    const op = current.current;
    if (!op || op.phase !== 'selected' || !op.selection) throw new SelectedProgramReviewError('changed');
    op.phase = 'preparing';
    try {
      await physical(op); guard(op); setState({ status: 'preparing' });
      const selection = op.selection;
      const prepared = await op.client.prepare({ format: 'precepteur-p4-selected-request', version: 1, action: 'prepare',
        childKey: selection.childKey, policyId: CLOSED_SELECTED_POLICY_ID, bindingSha256: selection.bindingSha256, projection: selection.projection }, op.controller.signal);
      guard(op);
      // Anchor the genuine prepared selection exactly once, before another local
      // read can wait. Observation clicks/responses never renew this clock.
      op.selectionClock = { wall: Date.now(), monotonic: performance.now(), end: prepared.summary.selectionExpiresAtMs };
      await physical(op);
      if (prepared.summary.bindingSha256 !== selection.bindingSha256 || prepared.summary.projectionSha256 !== selection.projectionSha256
        || prepared.summary.manifestSha256 !== selection.manifestSha256 || prepared.summary.activityId !== selection.packet.source.activityId) changed();
      op.prepared = prepared; arm(op, prepared.summary.selectionExpiresAtMs);
      if (!shared) {
        const rendezvous = Object.freeze({ childKey: selection.childKey, runId: prepared.summary.runId });
        op.rendezvous = rendezvous; op.phase = 'awaiting-parent'; setState({ status: 'awaiting-parent', selection, rendezvous }); return rendezvous;
      }
      const delivery = await op.client.reviewShared(prepared, op.controller.signal); guard(op); await physical(op);
      op.delivery = delivery; op.phase = 'review'; arm(op, delivery.review.expiresAtMs);
      setState({ status: 'review', selection, delivery }); return delivery;
    } catch (error) { return refuse(op, error); }
  }, [physical, guard, arm, refuse]);
  const prepareShared = useCallback(async (): Promise<ClosedReviewDelivery> => {
    const result = await prepare(true); if (!('review' in result)) changed(); return result;
  }, [prepare]);
  const prepareSeparate = useCallback(async (): Promise<ClosedRunSelector> => {
    const result = await prepare(false); if ('review' in result) changed(); return result;
  }, [prepare]);
  const checkParent = useCallback(async (rendezvous: ClosedRunSelector, signal?: AbortSignal): Promise<ChildReviewObservation> => {
    const op = current.current;
    if (!op || (op.phase !== 'awaiting-parent' && op.phase !== 'remote-authorized') || op.rendezvous !== rendezvous || !op.prepared || !op.selection) changed();
    guard(op); signal?.throwIfAborted();
    const interrupted = () => invalidate(op);
    signal?.addEventListener('abort', interrupted, { once: true });
    if (signal?.aborted || !op.valid) { signal?.removeEventListener('abort', interrupted); interrupted(); changed(); }
    op.phase = 'observing-parent';
    setState({ status: 'awaiting-parent', selection: op.selection, rendezvous, checking: true });
    try {
      await physical(op); guard(op);
      const observation = await op.client.observe(op.prepared, op.controller.signal); guard(op); await physical(op);
      if (observation.approval === 'pending') {
        // The already-armed absolute selection deadline is deliberately retained.
        op.phase = 'awaiting-parent'; setState({ status: 'awaiting-parent', selection: op.selection, rendezvous });
      } else {
        if (observation.approvalMode !== 'separate-reviewed-passkey') changed();
        arm(op, Math.min(op.prepared.summary.selectionExpiresAtMs, observation.approvalExpiresAtMs));
        op.phase = 'remote-authorized'; setState({ status: 'remote-authorized', selection: op.selection, rendezvous, observation });
      }
      return observation;
    } catch (error) { return refuse(op, error); }
    finally { signal?.removeEventListener('abort', interrupted); }
  }, [physical, guard, arm, refuse, invalidate]);
  const confirm = useCallback(async (delivery: ClosedReviewDelivery, signal?: AbortSignal): Promise<ApprovedSelection> => {
    const op = current.current;
    if (!op || op.phase !== 'review' || delivery !== op.delivery || !op.selection || !op.prepared) throw new SelectedProgramReviewError('changed');
    guard(op);
    const interrupted = () => invalidate(op);
    signal?.addEventListener('abort', interrupted, { once: true });
    if (signal?.aborted || !op.valid) {
      signal?.removeEventListener('abort', interrupted); interrupted(); throw new SelectedProgramReviewError('changed');
    }
    op.phase = 'confirming';
    try {
      await physical(op); guard(op);
      // The client owns nonce/UV deadlines. A successful grant is not revoked
      // merely because its earlier review nonce subsequently expired.
      arm(op, op.prepared.summary.selectionExpiresAtMs); setState({ status: 'confirming', selection: op.selection, delivery });
      const approval = await op.client.confirm(delivery, op.controller.signal); guard(op); await physical(op);
      op.phase = 'authorized'; arm(op, approval.expiresAtMs);
      setState({ status: 'authorized', selection: op.selection, delivery, approval }); return approval;
    } catch (error) { return refuse(op, error); }
    finally { signal?.removeEventListener('abort', interrupted); }
  }, [physical, guard, arm, refuse, invalidate]);
  const cancel = useCallback((delivery?: ClosedReviewDelivery) => {
    const op = current.current;
    if (delivery && op?.delivery !== delivery) return;
    invalidate(op);
  }, [invalidate]);
  return { state, capture, prepareShared, prepareSeparate, checkParent, confirm, cancel };
}
