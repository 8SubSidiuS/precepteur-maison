'use client';

import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { Button } from '@/ui/kit';
import { AGENT_SESSION_EXPIRED_EVENT, parentSessionClock, type ParentSessionClock, type ProviderSetupRequestPort } from '@/ui/agent/client';
import { AUTH_CONTEXT_INTERRUPTED_EVENT } from '@/ui/agent/auth-context';
import { readParentActivitySession } from '@/ui/lib/parentLock';
import { useFamilyStore } from '@/stores/useFamilyStore';
import { useProfileStore } from '@/stores/useProfileStore';
import { createProviderSetupClient, type ProviderSetupPresentation } from './provider-setup-client';
import type { ProviderSetupResponse } from './provider-setup-response';

const defaultTransport: ProviderSetupRequestPort['transport'] = request => fetch(request);
const CLOSED = 'Cette lecture est arrêtée, ou la configuration a changé. Ouvrez votre accès parent, puis lisez à nouveau la configuration. Rien ne repartira tout seul.';
const FAILED = 'Cette demande n’a pas abouti. Une modification peut déjà avoir été enregistrée. Relisez la configuration avant de recommencer. Rien ne repartira tout seul.';
type Client = ReturnType<typeof createProviderSetupClient>;
type Session = NonNullable<ReturnType<typeof readParentActivitySession>>;
interface Operation {
  readonly transport: ProviderSetupRequestPort['transport']; readonly session: Session; readonly epoch: number;
  readonly controller: AbortController; readonly client: Client; readonly started: ParentSessionClock;
  last: ParentSessionClock; end: ParentSessionClock; valid: boolean;
  phase: 'loading' | 'reading' | 'establishing'; presentation?: ProviderSetupPresentation;
}
type State = { phase: 'idle' } | { phase: 'active'; op: Operation } | { phase: 'closed'; message: string };
function stopped(): never { throw new Error(CLOSED); }
function dollars(micros: number): string {
  const whole = Math.floor(micros / 1_000_000).toLocaleString('fr-FR');
  const fraction = String(micros % 1_000_000).padStart(6, '0').replace(/0+$/, '').padEnd(2, '0');
  return `${whole},${fraction} USD`;
}

/** Local presentation only. Existing parent gates and the server own admission. */
export function ProviderSetupPanel({ transport = defaultTransport }: { transport?: ProviderSetupRequestPort['transport'] }) {
  const [state, setState] = useState<State>({ phase: 'idle' });
  const mounted = useRef(false), active = useRef<Operation | null>(null), epoch = useRef(0);
  const currentTransport = useRef(transport); currentTransport.current = transport;
  const close = useCallback((op: Operation | null, message = CLOSED) => {
    if (!op) return;
    op.valid = false; op.controller.abort(); op.client.close();
    if (active.current === op) { active.current = null; if (mounted.current) setState({ phase: 'closed', message }); }
  }, []);
  const guard = useCallback((op: Operation) => {
    const now = parentSessionClock();
    if (!mounted.current || active.current !== op || !op.valid || op.controller.signal.aborted
      || epoch.current !== op.epoch || currentTransport.current !== op.transport || !op.session.isCurrent()
      || !Number.isSafeInteger(now.wall) || now.wall < 0 || now.wall < op.last.wall
      || !Number.isFinite(now.monotonic) || now.monotonic < 0 || now.monotonic < op.last.monotonic
      || now.wall >= op.end.wall || now.monotonic >= op.end.monotonic) { close(op); return stopped(); }
    op.last = now;
  }, [close]);
  useLayoutEffect(() => {
    mounted.current = true;
    const invalidate = () => { ++epoch.current; close(active.current); };
    const check = () => { const op = active.current; if (op) try { guard(op); } catch { /* The captured operation is already closed. */ } };
    const visible = () => { if (document.visibilityState !== 'hidden') check(); };
    // Identity/import publications matter; ThemeController pointer samples do not.
    const offFamily = useFamilyStore.subscribe(invalidate), offProfile = useProfileStore.subscribe(invalidate);
    window.addEventListener('pagehide', invalidate); window.addEventListener(AUTH_CONTEXT_INTERRUPTED_EVENT, invalidate);
    window.addEventListener(AGENT_SESSION_EXPIRED_EVENT, invalidate);
    window.addEventListener('focus', check); window.addEventListener('storage', check);
    document.addEventListener('visibilitychange', visible);
    const timer = window.setInterval(check, 250);
    return () => {
      mounted.current = false; ++epoch.current; close(active.current); offFamily(); offProfile(); window.clearInterval(timer);
      window.removeEventListener('pagehide', invalidate); window.removeEventListener(AUTH_CONTEXT_INTERRUPTED_EVENT, invalidate);
      window.removeEventListener(AGENT_SESSION_EXPIRED_EVENT, invalidate);
      window.removeEventListener('focus', check); window.removeEventListener('storage', check);
      document.removeEventListener('visibilitychange', visible);
    };
  }, [close, guard]);
  useLayoutEffect(() => { if (active.current && active.current.transport !== transport) close(active.current); }, [transport, close]);
  async function read() {
    if (!mounted.current || currentTransport.current !== transport) return;
    close(active.current);
    let created: Operation | null = null;
    try {
      const session = readParentActivitySession(), started = parentSessionClock();
      if (!mounted.current || !session?.isCurrent() || !Number.isSafeInteger(started.wall) || started.wall < 0
        || !Number.isFinite(started.monotonic) || started.monotonic < 0
        || !Number.isSafeInteger(started.wall + 300_000) || !Number.isFinite(started.monotonic + 300_000)) return stopped();
      // The anchor precedes view(), including its bootstrap, body and digest waits.
      const op: Operation = { transport, session, epoch: epoch.current, started, last: started,
        end: { wall: started.wall + 300_000, monotonic: started.monotonic + 300_000 }, controller: new AbortController(),
        valid: true, phase: 'loading', client: createProviderSetupClient({ transport, assertViewCurrent: () => guard(op) }) };
      created = op; active.current = op; setState({ phase: 'active', op });
      guard(op); const presentation = await op.client.view(op.controller.signal); guard(op);
      if (presentation.response.state === 'not-established') {
        const end = presentation.response.view.expiresAtMs;
        op.end = { wall: Math.min(op.end.wall, end), monotonic: Math.min(op.end.monotonic, started.monotonic + end - started.wall) };
      }
      guard(op); op.presentation = presentation; op.phase = 'reading'; setState({ phase: 'active', op });
    } catch {
      if (created && active.current === created) close(created, FAILED);
      else if (!created && mounted.current) setState({ phase: 'closed', message: CLOSED });
    }
  }
  async function establish(op: Operation) {
    if (active.current !== op || op.phase !== 'reading' || !op.presentation?.view || op.presentation.response.state !== 'not-established') return;
    try {
      guard(op); const view = op.presentation.view; op.phase = 'establishing'; setState({ phase: 'active', op });
      const response = await op.client.establish(view, op.controller.signal); guard(op);
      op.presentation = Object.freeze({ response, view: null }); op.phase = 'reading'; setState({ phase: 'active', op });
    } catch { if (active.current === op) close(op, FAILED); }
  }
  const op = state.phase === 'active' && state.op.valid ? state.op : null;
  const response = op?.presentation?.response;
  return <section aria-label="Configuration des aides pour l’enfant" className="space-y-4 rounded-2xl border border-ink-faint p-4 sm:p-6">
    <h2 className="font-display text-2xl">Configuration des aides pour l’enfant</h2>
    <p>Relisez les données et les limites prévues avant de préparer une relecture. Rien n’est envoyé à une IA ici, et aucune dépense n’est autorisée.</p>
    <Button type="button" onClick={() => void read()}>{op ? 'Relire la configuration' : 'Lire la configuration'}</Button>
    {op?.phase === 'loading' && <p role="status">Lecture de la configuration…</p>}
    {state.phase === 'closed' && <p role="alert">{state.message}</p>}
    {op && response && <>
      <Configuration response={response} />
      {response.state === 'not-established' && op.presentation?.view && <div className="space-y-3">
        <p>Cette configuration n’est pas encore validée. La valider prépare seulement la relecture des aides. Chaque aide demandera ensuite votre confirmation.</p>
        <Button type="button" disabled={op.phase !== 'reading'} onClick={() => void establish(op)}>Valider cette configuration pour la relecture</Button>
      </div>}
      {op.phase === 'establishing' && <p role="status">Validation en cours… Aucune aide n’est envoyée.</p>}
      <Button type="button" variant="secondary" onClick={() => close(op)}>Fermer cette lecture</Button>
    </>}
  </section>;
}

function Configuration({ response }: { response: ProviderSetupResponse }) {
  if (response.state === 'disabled') return <p role="status">Les aides de l’enfant sont désactivées : la dépense maximale est de 0,00 USD (dollars américains). Aucun réglage de service d’IA n’a été chargé.</p>;
  const { configuration: config } = response;
  return <div className="space-y-3">
    {response.state === 'ready-review-only' && <p role="status">Configuration validée pour la relecture seulement. Aucun envoi à une IA n’est autorisé. Cette page n’augmente pas la dépense maximale.</p>}
    <h3 className="font-semibold">Montants déclarés</h3>
    <p>Dépense maximale en tout pour cette installation : {dollars(config.installationBudgetUsdMicros)}.</p>
    <p>Coût maximal des textes échangés : {dollars(response.configuredTokenCeilingUsdMicros)} pour les deux réponses, aux tarifs déclarés ci-dessous.</p>
    <p>Tarifs déclarés le {config.prices.declaredAsOf}, non vérifiés, pour un million de « jetons » (des morceaux de mots) :</p>
    <ul className="list-disc pl-5"><li>Compter le texte : {dollars(config.prices.countInput)}.</li><li>Envoyer le texte : {dollars(config.prices.input)}.</li><li>Recevoir la réponse : {dollars(config.prices.output)}.</li></ul>
    <p>Ces montants sont calculés avec les tarifs déclarés. Ils ne sont ni un solde disponible ni un plafond de facture : des taxes et d’autres frais peuvent s’ajouter.</p>
    <h3 className="font-semibold">Données et limites prévues</h3>
    <p>Service d’IA prévu : Claude, de la société Anthropic. Il recevrait seulement les passages que vous avez choisis. Cette page n’envoie rien.</p>
    <p>Au plus {config.limits.maxGenerations} réponses, {config.limits.maxTools} outils de Précepteur et {config.limits.totalDeadlineMs / 1000} secondes. Taille maximale des textes : {config.limits.maxInputTokens} jetons pour l’envoi et {config.limits.maxOutputTokens} par réponse.</p>
    <p>L’état du compte et ses conditions ne sont pas contrôlés ici. La conservation des données et leur utilisation pour l’entraînement des IA ne sont pas vérifiées non plus. Cette configuration ne permet pas de garder les textes en mémoire entre deux demandes (le « cache »).</p>
    <details><summary className="tap flex min-h-11 cursor-pointer items-center font-medium">Références de la configuration</summary><p className="break-all">Modèle : {config.model}. Code de contrôle : {response.configurationSha256}.</p></details>
  </div>;
}
