'use client';

/** Separate-device receiver only: no provider, program application or child-status channel. */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '@/ui/kit';
import { PasskeyGate } from '@/ui/agent/PasskeyGate';
import { AGENT_SESSION_EXPIRED_EVENT } from '@/ui/agent/client';
import { AUTH_CONTEXT_INTERRUPTED_EVENT } from '@/ui/agent/auth-context';
import { fetchSyncStatus, type SyncStatus } from '@/ui/sync/client';
import { SelectedReview } from './SelectedReview';
import {
  createClosedApprovalClient, type ApprovedSelection, type ClosedApprovalClient,
  type ClosedApprovalTransport, type ClosedReviewDelivery, type ClosedRunSelector,
} from './approval-client';

const transport: ClosedApprovalTransport = request => fetch(request);
const CHANGED = 'Cette relecture a été interrompue, ou le projet a changé. Vérifiez les deux codes, puis ouvrez de nouveau le projet. Rien ne repartira tout seul.';
interface Operation {
  readonly selector: ClosedRunSelector; readonly inputEpoch: number; readonly statusEpoch: number;
  readonly deviceId: string; readonly transport: ClosedApprovalTransport; readonly controller: AbortController;
  client: ClosedApprovalClient; valid: boolean; lastWall: number; readonly startedMono: number;
  deadline?: number; monotonicDeadline?: number; selectionDeadline?: number; selectionMonotonicDeadline?: number; delivery?: ClosedReviewDelivery;
  phase: 'loading' | 'reading' | 'confirming' | 'authorized';
}
type ReceiverState =
  | { status: 'idle' | 'loading' }
  | { status: 'invalidated' | 'refused'; message: string }
  | { status: 'reading' | 'confirming' | 'authorized'; operation: Operation; delivery: ClosedReviewDelivery };
const parentDevice = (status: SyncStatus | null): status is SyncStatus & { deviceId: string } =>
  status !== null && status.reachable && status.enabled && status.paired && status.parentRights
  && typeof status.deviceId === 'string' && status.deviceId.length > 0 && !status.awaitingFirstKey && !status.codeTooShort;
function changed(): never { throw new Error(CHANGED); }

/** transport is an explicit integration seam, not a grant. The closed client and server decide authority. */
export function ParentSelectedReview({ transport: send = transport }: { transport?: ClosedApprovalTransport }) {
  return <div className="mx-auto w-full max-w-3xl space-y-6">
    <h1 className="font-display text-3xl">Relire un projet de votre enfant</h1>
    <p>Ouvrez votre accès parent, puis recopiez les deux codes affichés sur l’appareil de l’enfant. Vous verrez seulement ce que l’enfant a choisi de montrer.</p>
    <p>Cette étape ne contacte aucune IA et ne modifie aucun programme. Votre clé d’accès (empreinte, visage ou code de votre appareil) sera demandée pour confirmer, même si votre accès parent est déjà ouvert.</p>
    <PasskeyGate><Receiver transport={send} /></PasskeyGate>
  </div>;
}

function Receiver({ transport: send }: { transport: ClosedApprovalTransport }) {
  const [childKey, setChildKey] = useState(''), [runId, setRunId] = useState('');
  const [status, setStatus] = useState<SyncStatus | null>(null), [checking, setChecking] = useState(true);
  const [state, setState] = useState<ReceiverState>({ status: 'idle' });
  const mounted = useRef(false), active = useRef<Operation | null>(null), inputEpoch = useRef(0), statusEpoch = useRef(0);
  const fields = useRef({ childKey: '', runId: '' }), currentStatus = useRef<SyncStatus | null>(null), currentTransport = useRef(send);
  currentTransport.current = send;
  const invalidate = useCallback((op: Operation | null, message = CHANGED) => {
    if (!op) return;
    op.valid = false; op.controller.abort();
    if (active.current === op) {
      active.current = null;
      if (mounted.current) setState({ status: 'invalidated', message });
    }
  }, []);
  const guard = useCallback((op: Operation) => {
    const now = Date.now(), monotonic = performance.now(), paired = currentStatus.current;
    if (!mounted.current || active.current !== op || !op.valid || op.controller.signal.aborted
      || inputEpoch.current !== op.inputEpoch || statusEpoch.current !== op.statusEpoch
      || fields.current.childKey !== op.selector.childKey || fields.current.runId !== op.selector.runId
      || currentTransport.current !== op.transport || !parentDevice(paired) || paired.deviceId !== op.deviceId
      || !Number.isSafeInteger(now) || now < op.lastWall || !Number.isFinite(monotonic) || monotonic < op.startedMono
      || (op.deadline !== undefined && now >= op.deadline)
      || (op.monotonicDeadline !== undefined && monotonic >= op.monotonicDeadline)) {
      invalidate(op); return changed();
    }
    op.lastWall = now;
  }, [invalidate]);
  const refresh = useCallback(async () => {
    const epoch = ++statusEpoch.current;
    invalidate(active.current); currentStatus.current = null;
    if (mounted.current) { setChecking(true); setStatus(null); }
    const next = await fetchSyncStatus();
    if (!mounted.current || epoch !== statusEpoch.current) return;
    currentStatus.current = next; setStatus(next); setChecking(false);
  }, [invalidate]);
  useEffect(() => {
    mounted.current = true; void refresh();
    const close = () => { ++statusEpoch.current; currentStatus.current = null; invalidate(active.current); setStatus(null); setChecking(false); };
    const revisit = () => { if (document.visibilityState !== 'hidden') void refresh(); };
    window.addEventListener(AUTH_CONTEXT_INTERRUPTED_EVENT, close);
    window.addEventListener(AGENT_SESSION_EXPIRED_EVENT, close);
    window.addEventListener('pagehide', close); window.addEventListener('focus', revisit); window.addEventListener('online', revisit);
    document.addEventListener('visibilitychange', revisit);
    const timer = window.setInterval(() => { const op = active.current; if (op) { try { guard(op); } catch { /* invalidated synchronously */ } } }, 250);
    return () => {
      mounted.current = false; ++statusEpoch.current; currentStatus.current = null; invalidate(active.current);
      window.clearInterval(timer);
      window.removeEventListener(AUTH_CONTEXT_INTERRUPTED_EVENT, close);
      window.removeEventListener(AGENT_SESSION_EXPIRED_EVENT, close);
      window.removeEventListener('pagehide', close); window.removeEventListener('focus', revisit); window.removeEventListener('online', revisit);
      document.removeEventListener('visibilitychange', revisit);
    };
  }, [guard, invalidate, refresh]);
  useEffect(() => { if (active.current && active.current.transport !== send) invalidate(active.current); }, [send, invalidate]);
  function update(field: 'childKey' | 'runId', value: string) {
    ++inputEpoch.current; fields.current = { ...fields.current, [field]: value };
    invalidate(active.current); if (field === 'childKey') setChildKey(value); else setRunId(value);
  }
  async function open() {
    invalidate(active.current);
    const paired = currentStatus.current, selector = Object.freeze({ ...fields.current });
    if (!parentDevice(paired) || !/^[a-z0-9-]{1,40}$/.test(selector.childKey) || !/^[A-Za-z0-9_-]{1,120}$/.test(selector.runId)) {
      setState({ status: 'refused', message: 'Le projet n’a pas pu être ouvert. Vérifiez les deux codes. Vérifiez aussi que cet appareil est relié à la famille et que votre accès parent est ouvert.' }); return;
    }
    const op: Operation = { selector, inputEpoch: inputEpoch.current, statusEpoch: statusEpoch.current,
      deviceId: paired.deviceId, transport: send, controller: new AbortController(),
      client: createClosedApprovalClient({ transport: send, assertCurrent: () => guard(op) }), valid: true, lastWall: Date.now(), startedMono: performance.now(), phase: 'loading' };
    active.current = op; setState({ status: 'loading' });
    try {
      guard(op); const delivery = await op.client.reviewSeparate(selector, op.controller.signal); guard(op);
      const receivedWall = Date.now(), receivedMonotonic = performance.now();
      op.delivery = delivery; op.deadline = delivery.review.expiresAtMs;
      // One delivery-time clock anchor. Neither a later click nor a flat wall
      // clock may extend the selection while its genuine confirmation is pending.
      op.selectionDeadline = delivery.review.selectionExpiresAtMs;
      op.selectionMonotonicDeadline = receivedMonotonic + Math.max(0, op.selectionDeadline - receivedWall);
      op.monotonicDeadline = receivedMonotonic + Math.max(0, op.deadline - receivedWall); op.phase = 'reading'; guard(op);
      setState({ status: 'reading', operation: op, delivery });
    } catch {
      if (mounted.current && active.current === op && op.valid) {
        op.valid = false; op.controller.abort(); active.current = null;
        setState({ status: 'refused', message: 'Le projet n’a pas pu être ouvert. Le temps prévu est peut-être passé. Vérifiez les deux codes et votre accès parent, puis réessayez.' });
      }
    }
  }
  async function confirm(op: Operation, delivery: ClosedReviewDelivery, signal: AbortSignal): Promise<ApprovedSelection> {
    // Old handlers and old view cleanups may affect only their captured operation.
    if (active.current !== op || op.delivery !== delivery || op.phase !== 'reading') return changed();
    guard(op); signal.throwIfAborted(); const stop = () => invalidate(op);
    signal.addEventListener('abort', stop, { once: true }); if (signal.aborted) stop();
    try {
      // Entry still requires a fresh review. Once started, the client keeps
      // nonce/UV deadlines; an already committed grant can outlive its review.
      guard(op);
      const selectionEnd = op.selectionDeadline, selectionMonotonicEnd = op.selectionMonotonicDeadline;
      if (selectionEnd === undefined || selectionMonotonicEnd === undefined) return changed();
      op.deadline = selectionEnd; op.monotonicDeadline = selectionMonotonicEnd;
      op.phase = 'confirming'; setState({ status: 'confirming', operation: op, delivery });
      const approval = await op.client.confirm(delivery, op.controller.signal); guard(op);
      op.deadline = approval.expiresAtMs;
      op.monotonicDeadline = selectionMonotonicEnd - (selectionEnd - approval.expiresAtMs);
      op.phase = 'authorized'; guard(op); setState({ status: 'authorized', operation: op, delivery }); return approval;
    } catch (error) { invalidate(op); throw error; }
    finally { signal.removeEventListener('abort', stop); }
  }
  const delivered = 'delivery' in state ? state : null;
  return <div className="space-y-5">
    <p>Adresse de cette page, à ouvrir sur un autre appareil que celui de l’enfant : <code className="break-all">/parents/relire-selection</code>. N’ajoutez aucun code à l’adresse.</p>
    {checking ? <p role="status">Vérification des droits parent de cet appareil…</p> : !parentDevice(status) ? <p role="alert">Cet appareil doit être relié à la famille. Cela ne se fait pas ici : ouvrez Réglages, puis « Appareils de la famille ». Votre accès parent doit aussi être ouvert dans ce navigateur.</p> : null}
    <form className="space-y-4" onSubmit={event => { event.preventDefault(); void open(); }}>
      <label className="block space-y-2">Code de l’enfant
        <input className="block w-full rounded-xl border border-line bg-paper p-3" value={childKey} maxLength={40} autoComplete="off" spellCheck={false} onChange={event => update('childKey', event.target.value)} />
      </label>
      <label className="block space-y-2">Code de la relecture
        <input className="block w-full rounded-xl border border-line bg-paper p-3" value={runId} maxLength={120} autoComplete="off" spellCheck={false} onChange={event => update('runId', event.target.value)} />
      </label>
      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={checking || !parentDevice(status) || state.status === 'loading'}>Ouvrir ce projet</Button>
        <Button type="button" variant="secondary" onClick={() => void refresh()}>Vérifier à nouveau cet appareil</Button>
      </div>
    </form>
    {state.status === 'loading' && <p role="status">Ouverture du projet…</p>}
    {(state.status === 'invalidated' || state.status === 'refused') && <p role="alert">{state.message}</p>}
    {delivered && <SelectedReview review={delivered.delivery.review}
      onConfirm={signal => confirm(delivered.operation, delivered.delivery, signal)}
      onCancel={() => invalidate(delivered.operation, 'Cette relecture est arrêtée. Rien ne repartira tout seul.')} />}
    {state.status === 'authorized' && <p role="status">Votre confirmation concerne seulement ce que vous venez de relire. Cette page ne montre pas si l’appareil de l’enfant l’a reçue.</p>}
  </div>;
}
