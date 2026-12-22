'use client';

import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { Button } from '@/ui/kit';
import { TextField } from '@/ui/parents/fields';
import { PasskeyGate } from '@/ui/agent/PasskeyGate';
import { AGENT_SESSION_EXPIRED_EVENT, type ProviderReviewRequestPort, type ParentSessionClock } from '@/ui/agent/client';
import { AUTH_CONTEXT_INTERRUPTED_EVENT } from '@/ui/agent/auth-context';
import { readParentActivitySession } from '@/ui/lib/parentLock';
import { useFamilyStore } from '@/stores/useFamilyStore';
import { useProfileStore } from '@/stores/useProfileStore';
import { fetchSyncStatus, type SyncStatus } from '@/ui/sync/client';
import { createProviderReviewClient, type ProviderReviewDelivery } from './provider-review-client';
import { ProviderSelectedReview, captureProviderReviewPresentationClock, providerReviewFailureMessage, type ProviderReviewBrowserClient } from './ProviderSelectedReview';

const transport: ProviderReviewRequestPort['transport'] = request => fetch(request);
const CHANGED = 'Cette relecture a été interrompue, ou la demande a changé. Rouvrez votre accès parent, puis ouvrez de nouveau la demande d’aide. Rien ne repartira tout seul.';
const NOT_OPENED = 'La demande d’aide n’a pas pu être ouverte. Le temps prévu est peut-être passé. Vérifiez les deux codes et votre accès parent, puis réessayez.';
type ParentSession = NonNullable<ReturnType<typeof readParentActivitySession>>;
interface Operation {
  readonly selector: { childKey: string; runId: string }; readonly inputEpoch: number; readonly statusEpoch: number;
  readonly transport: ProviderReviewRequestPort['transport']; readonly session: ParentSession; readonly deviceId: string;
  readonly controller: AbortController; readonly startedAt: Readonly<ParentSessionClock>;
  client: ProviderReviewBrowserClient; valid: boolean; last: ParentSessionClock; delivery?: ProviderReviewDelivery;
}
type ReceiverState = { phase: 'idle' | 'loading' } | { phase: 'refused' | 'invalidated'; message: string }
  | { phase: 'reading'; op: Operation; delivery: ProviderReviewDelivery };
const parentDevice = (status: SyncStatus | null): status is SyncStatus & { deviceId: string } =>
  status !== null && status.reachable && status.enabled && status.paired && status.parentRights
  && typeof status.deviceId === 'string' && status.deviceId.length > 0 && !status.awaitingFirstKey && !status.codeTooShort;
function changed(): never { throw new Error(CHANGED); }

/** ParentGate belongs to the existing route layout; the separate receiver also uses the real server login gate. */
export function ParentProviderSelectedReview({ transport: send = transport }: { transport?: ProviderReviewRequestPort['transport'] }) {
  return <div className="mx-auto w-full max-w-3xl space-y-6 p-4">
    <h1 className="font-display text-3xl">Relire une demande d’aide</h1>
    <p>Ouvrez votre accès parent. Recopiez ensuite les deux codes affichés sur l’appareil de l’enfant. Le profil de l’enfant n’a pas besoin d’être sur cet appareil.</p>
    <p>Vous verrez seulement ce que l’enfant a choisi de montrer. Votre clé d’accès (empreinte, visage ou code de votre appareil) sera demandée pour confirmer, même si votre connexion est ouverte. Aucun envoi à une IA ni dépense n’est autorisé ici.</p>
    <PasskeyGate><Receiver transport={send} /></PasskeyGate>
  </div>;
}

function Receiver({ transport: send }: { transport: ProviderReviewRequestPort['transport'] }) {
  const [fields, setFields] = useState({ childKey: '', runId: '' }), [state, setState] = useState<ReceiverState>({ phase: 'idle' });
  const [status, setStatus] = useState<SyncStatus | null>(null), [checking, setChecking] = useState(true);
  const mounted = useRef(false), active = useRef<Operation | null>(null), inputEpoch = useRef(0), statusEpoch = useRef(0);
  const input = useRef(fields), paired = useRef<SyncStatus | null>(null), currentTransport = useRef(send); currentTransport.current = send;
  const close = useCallback((op: Operation | null, message = CHANGED) => {
    if (!op) return; op.valid = false; op.controller.abort(); op.client.close();
    if (active.current === op) { active.current = null; if (mounted.current) setState({ phase: 'invalidated', message }); }
  }, []);
  const guard = useCallback((op: Operation) => {
    const now = captureProviderReviewPresentationClock(), current = paired.current;
    if (!mounted.current || active.current !== op || !op.valid || op.controller.signal.aborted || !op.session.isCurrent()
      || inputEpoch.current !== op.inputEpoch || statusEpoch.current !== op.statusEpoch
      || input.current.childKey !== op.selector.childKey || input.current.runId !== op.selector.runId
      || currentTransport.current !== op.transport || !parentDevice(current) || current.deviceId !== op.deviceId
      || !Number.isSafeInteger(now.wall) || now.wall < op.last.wall || !Number.isFinite(now.monotonic) || now.monotonic < op.last.monotonic
      || (op.delivery && (now.wall >= op.delivery.review.protocol.expiresAtMs
        || now.monotonic >= op.startedAt.monotonic + op.delivery.review.protocol.expiresAtMs - op.startedAt.wall))) {
      close(op); return changed();
    }
    op.last = now;
  }, [close]);
  const refresh = useCallback(async () => {
    const epoch = ++statusEpoch.current; close(active.current); paired.current = null;
    if (mounted.current) { setChecking(true); setStatus(null); }
    const next = await fetchSyncStatus();
    if (!mounted.current || epoch !== statusEpoch.current) return;
    paired.current = next; setStatus(next); setChecking(false);
  }, [close]);
  useLayoutEffect(() => {
    mounted.current = true; void refresh();
    const invalidate = () => { ++inputEpoch.current; close(active.current); };
    // These are identity/import stores. Pointer samples in usePrecepteurStore
    // (ThemeController) are unrelated and must not close a human relecture.
    const offFamily = useFamilyStore.subscribe(invalidate), offProfile = useProfileStore.subscribe(invalidate);
    const interrupt = () => { ++statusEpoch.current; close(active.current); paired.current = null; setStatus(null); setChecking(false); };
    const checkActive = () => { const op = active.current; if (op) try { guard(op); } catch { /* Captured operation closed. */ } };
    const revisit = () => {
      if (document.visibilityState === 'hidden') return;
      // The authenticator may return focus while its own confirmation is still
      // pending. Keep that operation and check its current local fences; only
      // an idle receiver may refresh device metadata, without opening a review.
      if (active.current) checkActive(); else void refresh();
    };
    window.addEventListener(AUTH_CONTEXT_INTERRUPTED_EVENT, interrupt); window.addEventListener(AGENT_SESSION_EXPIRED_EVENT, interrupt);
    window.addEventListener('pagehide', interrupt); window.addEventListener('focus', revisit); window.addEventListener('online', revisit);
    // Unrelated preference storage events are not identity changes. The real
    // session re-reads its own numeric/companion/lock tuple in isCurrent().
    window.addEventListener('storage', checkActive); document.addEventListener('visibilitychange', revisit);
    const timer = window.setInterval(checkActive, 250);
    return () => {
      mounted.current = false; ++statusEpoch.current; close(active.current); paired.current = null;
      offFamily(); offProfile(); window.clearInterval(timer);
      window.removeEventListener(AUTH_CONTEXT_INTERRUPTED_EVENT, interrupt); window.removeEventListener(AGENT_SESSION_EXPIRED_EVENT, interrupt);
      window.removeEventListener('pagehide', interrupt); window.removeEventListener('focus', revisit); window.removeEventListener('online', revisit);
      window.removeEventListener('storage', checkActive); document.removeEventListener('visibilitychange', revisit);
    };
  }, [close, guard, refresh]);
  useLayoutEffect(() => { if (active.current?.transport !== send) close(active.current); }, [send, close]);
  function update(key: 'childKey' | 'runId', value: string) {
    ++inputEpoch.current; input.current = { ...input.current, [key]: value }; close(active.current); setFields(input.current);
  }
  async function open() {
    close(active.current); const current = paired.current, session = readParentActivitySession(), selector = Object.freeze({ ...input.current });
    if (!parentDevice(current) || !session?.isCurrent() || !/^[a-z0-9-]{1,40}$/.test(selector.childKey) || !/^[A-Za-z0-9_-]{1,120}$/.test(selector.runId)) {
      setState({ phase: 'refused', message: 'La demande d’aide n’a pas pu être ouverte. Vérifiez les deux codes. Vérifiez aussi que cet appareil est relié à la famille et que votre accès parent est ouvert. Si besoin, saisissez à nouveau votre code parent.' }); return;
    }
    const startedAt = captureProviderReviewPresentationClock();
    const op: Operation = { selector, session, startedAt, last: startedAt, deviceId: current.deviceId,
      inputEpoch: inputEpoch.current, statusEpoch: statusEpoch.current, transport: send, controller: new AbortController(), valid: true,
      client: createProviderReviewClient({ transport: send, assertViewCurrent: () => guard(op) }) };
    active.current = op; setState({ phase: 'loading' });
    try {
      guard(op); const delivery = await op.client.reviewSeparate(selector, op.controller.signal); guard(op);
      op.delivery = delivery; guard(op); setState({ phase: 'reading', op, delivery });
    } catch (error) {
      if (active.current === op && mounted.current) { op.valid = false; op.controller.abort(); op.client.close(); active.current = null;
        setState({ phase: 'refused', message: providerReviewFailureMessage(error, NOT_OPENED) }); }
    }
  }
  return <section aria-label="Ouvrir une demande d’aide" className="space-y-5">
    <p>Adresse de cette page : <code>/parents/reglages/agent/relire-aide</code>. N’ajoutez aucun code à l’adresse.</p>
    {checking ? <p role="status">Vérification des droits parent de cet appareil…</p> : !parentDevice(status) && <p role="alert">Cet appareil doit être relié à la famille. Cela ne se fait pas ici : ouvrez Réglages, puis « Appareils de la famille ». Votre accès parent doit aussi être ouvert dans ce navigateur.</p>}
    <form className="space-y-3" onSubmit={event => { event.preventDefault(); void open(); }}>
      <TextField label="Code de l’enfant" value={fields.childKey} maxLength={40} autoComplete="off" spellCheck={false} onChange={event => update('childKey', event.target.value)} />
      <TextField label="Code de la relecture" value={fields.runId} maxLength={120} autoComplete="off" spellCheck={false} onChange={event => update('runId', event.target.value)} />
      <Button type="submit" disabled={checking || !parentDevice(status) || state.phase === 'loading'}>Ouvrir cette demande</Button>
      <Button type="button" variant="secondary" onClick={() => void refresh()}>Vérifier à nouveau cet appareil</Button>
    </form>
    {state.phase === 'loading' && <p role="status">Ouverture de la demande d’aide…</p>}
    {(state.phase === 'refused' || state.phase === 'invalidated') && <p role="alert">{state.message}</p>}
    {state.phase === 'reading' && <ProviderSelectedReview client={state.op.client} delivery={state.delivery} startedAt={state.op.startedAt}
      signal={state.op.controller.signal} onCancel={delivery => { if (state.op.delivery === delivery) close(state.op, 'Cette relecture est arrêtée. Rien ne repartira tout seul.'); }} />}
  </section>;
}
