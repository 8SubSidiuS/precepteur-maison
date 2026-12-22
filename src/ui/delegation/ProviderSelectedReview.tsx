'use client';

import { useCallback, useId, useLayoutEffect, useRef, useState } from 'react';
import { Button } from '@/ui/kit';
import { CheckRow } from '@/ui/parents/fields';
import { plural } from '@/ui/parents/format';
import { describeProgram, HEADING } from '@/ui/programming/editing';
import { de } from '@/ui/text';
import { useFamilyStore } from '@/stores/useFamilyStore';
import { useProfileStore } from '@/stores/useProfileStore';
import { AUTH_CONTEXT_INTERRUPTED_EVENT } from '@/ui/agent/auth-context';
import { AgentHttpError, parentSessionClock, type ParentSessionClock } from '@/ui/agent/client';
import { ProviderReviewClientError, type createProviderReviewClient, type ProviderReviewDelivery } from './provider-review-client';
import type { ProviderReviewUvCompleted } from './provider-review-response';
import type { HelpAction, HelpSituation } from '@/engines/delegation/types';

export type ProviderReviewBrowserClient = ReturnType<typeof createProviderReviewClient>;
/** Local presentation anchor, captured by the host BEFORE reviewShared/reviewSeparate. Never an authority. */
export function captureProviderReviewPresentationClock(): Readonly<ParentSessionClock> { return Object.freeze(parentSessionClock()); }
type Phase = 'reading' | 'confirming' | 'confirmed' | 'failed' | 'expired' | 'cancelled';
interface Presentation {
  client: ProviderReviewBrowserClient; delivery: ProviderReviewDelivery; anchor: ParentSessionClock;
  last: ParentSessionClock; end: number; phase: Phase; checked: Set<string>; invalid: boolean;
  readonly signal?: AbortSignal;
  pending?: AbortController;
}
export interface ProviderSelectedReviewProps {
  client: ProviderReviewBrowserClient;
  delivery: ProviderReviewDelivery;
  /** Same pre-request anchor for the entire lifetime of this delivery. */
  startedAt: Readonly<ParentSessionClock>;
  signal?: AbortSignal;
  onCancel?: (delivery: ProviderReviewDelivery) => void;
  onCompleted?: (result: ProviderReviewUvCompleted, delivery: ProviderReviewDelivery) => void;
}

const situation: Record<HelpSituation, string> = { learn: 'Apprendre', correct: 'Corriger après une tentative', access: 'Faciliter l’accès au texte', project: 'Construire un projet', verify: 'Montrer sa compréhension', homework: 'Faire un devoir' };
const action: Record<HelpAction, string> = { rephrase: 'Reformuler', hint: 'Donner un indice', analogy: 'Proposer une analogie', 'explain-correction': 'Expliquer la correction choisie', transcribe: 'Transcrire', read: 'Lire le texte choisi', organize: 'Organiser', 'propose-program': 'Proposer un programme', solve: 'Résoudre' };
const textClass = 'whitespace-pre-wrap break-words';
function remaining(p: Presentation) {
  const now = parentSessionClock();
  if (!Number.isSafeInteger(now.wall) || now.wall < 0 || !Number.isFinite(now.monotonic) || now.monotonic < 0
    || !Number.isSafeInteger(p.anchor.wall) || p.anchor.wall < 0 || !Number.isFinite(p.anchor.monotonic) || p.anchor.monotonic < 0
    || now.wall < p.last.wall || now.monotonic < p.last.monotonic || now.wall < p.anchor.wall || now.monotonic < p.anchor.monotonic) p.invalid = true;
  p.last = now;
  return p.invalid ? 0 : Math.max(0, Math.min(p.end - now.wall, p.anchor.monotonic + p.end - p.anchor.wall - now.monotonic));
}
/** Safe messages, without private JSON, raw errors or a claim that a consumed nonce was rolled back. `fallback` says which step failed when it is not the confirmation. */
export function providerReviewFailureMessage(error: unknown, fallback = 'La confirmation n’a pas abouti. Rien ne repartira tout seul. Il faut préparer une nouvelle relecture.'): string {
  if (error instanceof ProviderReviewClientError && error.code === 'expired') return 'Le temps prévu est passé. Il faut préparer une nouvelle relecture.';
  if ((error instanceof ProviderReviewClientError && error.code === 'stale') || (error instanceof AgentHttpError && error.status === 401)) return 'L’accès parent ou les passages choisis ont changé. Il faut rouvrir l’accès parent, puis choisir à nouveau les passages.';
  if (error instanceof AgentHttpError && error.status === 503) return 'Cette relecture n’est pas disponible pour le moment. Aucune IA n’a été contactée.';
  if (error instanceof AgentHttpError && error.status === 409) return 'Les passages choisis ont changé, ou le temps prévu est passé. Il faut préparer une nouvelle relecture.';
  return fallback;
}

/** Shared usage stays OUTSIDE PasskeyGate: its own handoff legitimately closes the old admin session. */
export function ProviderSelectedReview({ client, delivery, startedAt, signal, onCancel, onCompleted }: ProviderSelectedReviewProps) {
  const heading = useId(), [, redraw] = useState(0), [failure, setFailure] = useState('');
  const current = useRef<Presentation | null>(null), mounted = useRef(false), lifetime = useRef<object | null>(null);
  const confirmButton = useRef<HTMLButtonElement>(null), result = useRef<HTMLParagraphElement>(null);
  if (!current.current || current.current.delivery !== delivery || current.current.client !== client) {
    const anchor = { wall: startedAt.wall, monotonic: startedAt.monotonic };
    current.current = { client, delivery, signal, anchor, last: { ...anchor }, end: delivery.review.protocol.expiresAtMs,
      phase: 'reading', checked: new Set(), invalid: false };
  }
  const p = current.current, review = delivery.review, parent = review.parent, task = parent.selection.task;
  const callbacks = useRef({ onCancel, onCompleted }); callbacks.current = { onCancel, onCompleted };
  const owns = useCallback(() => mounted.current && current.current === p, [p]);
  const refresh = useCallback(() => { if (owns()) redraw(value => value + 1); }, [owns]);
  const cancelTarget = useCallback((phase: Phase = 'cancelled') => {
    p.invalid = true; p.phase = phase; p.pending?.abort();
    try { p.client.cancel(p.delivery); } catch { /* Already consumed or closed; never cancel another target. */ }
    refresh();
  }, [p, refresh]);
  useLayoutEffect(() => {
    const token = {}; lifetime.current = token; mounted.current = true; setFailure('');
    const close = () => cancelTarget();
    const expired = () => { if (p.phase !== 'cancelled' && p.phase !== 'expired' && remaining(p) <= 0) cancelTarget('expired'); };
    const offFamily = useFamilyStore.subscribe(close), offProfile = useProfileStore.subscribe(close);
    p.signal?.addEventListener('abort', close, { once: true }); if (p.signal?.aborted) close();
    window.addEventListener(AUTH_CONTEXT_INTERRUPTED_EVENT, close); window.addEventListener('pagehide', close);
    const timer = window.setInterval(expired, 100); expired();
    return () => {
      mounted.current = false; p.pending?.abort(); offFamily(); offProfile(); window.clearInterval(timer);
      p.signal?.removeEventListener('abort', close); window.removeEventListener(AUTH_CONTEXT_INTERRUPTED_EVENT, close); window.removeEventListener('pagehide', close);
      // StrictMode immediately replaces this setup. A real unmount retires only
      // its captured delivery; an old cleanup cannot cancel a newer B.
      queueMicrotask(() => { if (current.current !== p || (lifetime.current === token && !mounted.current)) { try { p.client.cancel(p.delivery); } catch { /* Already retired. */ } } });
    };
    // A new parent callback or render cannot rearm this presentation's clock.
  }, [p, cancelTarget]);
  // A replacement host lifetime retires this delivery, rather than aborting a
  // pending confirm and leaving its presentation permanently busy. StrictMode
  // replays the same signal and cannot reopen a retired presentation.
  useLayoutEffect(() => { if (p.signal !== signal) cancelTarget(); }, [p, signal, cancelTarget]);
  const expired = p.phase === 'expired' || (p.phase !== 'cancelled' && remaining(p) <= 0), busy = p.phase === 'confirming';
  const ready = p.phase === 'reading' && !expired && parent.declarations.every(item => p.checked.has(item.id));
  async function confirm() {
    if (!owns() || p.phase !== 'reading' || p.pending || remaining(p) <= 0
      || !parent.declarations.every(item => p.checked.has(item.id))) return;
    const controller = new AbortController(); p.pending = controller; p.phase = 'confirming'; refresh();
    // Only the explicit checked subset is sent. Client enforces the exact required set.
    const chosen = parent.declarations.filter(item => p.checked.has(item.id)).map(item => item.id);
    try {
      const completed = await p.client.confirm(p.delivery, chosen, controller.signal);
      if (!owns() || controller.signal.aborted) return;
      p.end = Math.min(p.end, completed.expiresAtMs);
      if (remaining(p) <= 0) { cancelTarget('expired'); return; }
      p.phase = 'confirmed'; refresh(); callbacks.current.onCompleted?.(completed, p.delivery);
      if (document.activeElement === confirmButton.current || document.activeElement === document.body) {
        queueMicrotask(() => { if (owns() && p.phase === 'confirmed') result.current?.focus(); });
      }
    } catch (error) {
      if (owns() && !controller.signal.aborted) { p.phase = remaining(p) <= 0 ? 'expired' : 'failed'; setFailure(providerReviewFailureMessage(error)); refresh(); }
    } finally { if (p.pending === controller) p.pending = undefined; }
  }
  const artifact = task.artifact, scene = artifact?.scene;
  return <section aria-labelledby={heading} className="min-w-0 space-y-5 rounded-2xl border-2 border-ink-faint bg-paper p-4 sm:p-6">
    <header className="space-y-2">
      <h2 id={heading} className="font-display text-2xl">Relire la demande d’aide {de(parent.recipient)}</h2>
      <p>{review.protocol.mode === 'shared-passkey' ? 'Cet appareil est partagé : votre connexion parent a été fermée avant cette relecture.' : 'Cette demande a été ouverte sur votre appareil.'}</p>
      <p>Vous confirmez une relecture seulement. Aucun envoi à une IA, aucune dépense et aucune proposition ne sont autorisés ici.</p>
    </header>
    <div className="space-y-3">
      <h3 className="font-semibold">Ce que l’enfant a choisi de montrer</h3>
      <dl className="space-y-2">
        <div><dt>Ce que l’enfant veut faire</dt><dd className={textClass}>{task.intent}</dd></div>
        <div><dt>Le résultat que l’enfant veut vérifier</dt><dd className={textClass}>{task.expected}</dd></div>
        {(['instruction', 'sourceText', 'attempt', 'correction'] as const).map(key => task[key] !== undefined && <div key={key}>
          <dt>{{ instruction: 'La consigne choisie', sourceText: 'Le texte choisi', attempt: 'La tentative choisie', correction: 'Le texte apporté par un parent ou un enseignant (non vérifié)' }[key]}</dt>
          <dd className={textClass}>{task[key]}</dd></div>)}
      </dl>
      {task.facts.length > 0 && <><h4>Faits choisis</h4><ul>{task.facts.map((item, index) => <li key={index} className={textClass}>{item.key} : {item.text}</li>)}</ul></>}
      {task.hypotheses.length > 0 && <><h4>Hypothèses à vérifier</h4><ul>{task.hypotheses.map((item, index) => <li key={index} className={textClass}>{item.key} : {item.text}</li>)}</ul></>}
      {task.unknowns.length > 0 && <><h4>Ce qui reste inconnu</h4><ul>{task.unknowns.map((item, index) => <li key={index} className={textClass}>{item}</li>)}</ul></>}
      <p>Aide choisie : {situation[parent.selection.contract.situation]} · {action[parent.selection.contract.action]}. La relecture ne change ni ce choix ni la règle de l’école.</p>
      {artifact && scene && <div className="space-y-2"><h3>Programme et scène choisis</h3>
        <details><summary className="tap flex min-h-11 cursor-pointer items-center font-medium">Références du programme</summary><p>Activité {artifact.activityId}, contenu {artifact.contentVersion}, moteur {artifact.engineVersion}, programme version {artifact.program.version}.</p></details>
        <ol className="list-decimal pl-5">{describeProgram(artifact.program.blocks).map((line, index) => <li key={index} className={textClass}>{line}</li>)}</ol>
        <p>Scène {scene.id} : {scene.width} colonnes et {scene.height} lignes.</p>
        <p>Départ : colonne {scene.initial.x + 1}, ligne {scene.initial.y + 1}, vers {HEADING[scene.initial.direction]}, lumière {scene.initial.signal ? 'allumée' : 'éteinte'}, compteur {scene.initial.variable}.</p>
        <p>But : colonne {scene.goal.x + 1}, ligne {scene.goal.y + 1}{scene.goal.direction !== undefined && `, vers ${HEADING[scene.goal.direction]}`}{scene.goal.signal !== undefined && `, lumière ${scene.goal.signal ? 'allumée' : 'éteinte'}`}{scene.goal.variable !== undefined && `, compteur ${scene.goal.variable}`}{scene.goal.signalChanges !== undefined && `, ${scene.goal.signalChanges} ${plural(scene.goal.signalChanges, 'changement', 'changements')} de lumière`}.</p>
        <p>{scene.obstacles.length ? `Obstacles : ${scene.obstacles.map(point => `colonne ${point.x + 1}, ligne ${point.y + 1}`).join(' ; ')}.` : 'Aucun obstacle.'}</p>
      </div>}
    </div>
    <div className="space-y-2 rounded-xl border border-ink-faint p-3">
      <h3 className="font-semibold">Données et limites prévues</h3>
      <p>Service d’IA prévu : {parent.provider.name}, modèle {parent.provider.model}. Cette relecture ne le contacte pas.</p>
      {parent.tools.length ? <><p>Outils de Précepteur prévus :</p><ul className="list-disc pl-5">{parent.tools.map(item => <li key={item.name}>{item.label}</li>)}</ul></> : <p>Aucun outil prévu pour cette demande.</p>}
      <p>Au plus {parent.limits.responsesAtMost} réponses, {parent.limits.localToolsAtMost} outils de Précepteur, {parent.limits.totalSecondsAtMost} secondes. Taille maximale des textes, comptée en « jetons » (des morceaux de mots) : {parent.limits.inputTokensAtMost} pour l’envoi et {parent.limits.tokensPerResponseAtMost} par réponse.</p>
      <p>Tarifs déclarés le {parent.cost.declaredAsOf}, pour un million de jetons : {parent.cost.countPerMillionTokens} pour compter le texte, {parent.cost.inputPerMillionTokens} pour l’envoyer, {parent.cost.outputPerMillionTokens} pour la réponse.</p>
      <p>Dépense maximale déclarée pour toute l’installation : {parent.cost.installationCeiling}. Coût maximal calculé pour les réponses d’une aide : {parent.cost.configuredTokenCeiling}. Ce coût est calculé avec les tarifs déclarés, que Précepteur n’a pas vérifiés. Aucun de ces montants n’est un solde disponible ni un plafond de facture : des taxes et d’autres frais peuvent s’ajouter.</p>
      {/* Le contrat fixe ces limites en termes exacts (provider-review-response.ts). Ici, les mêmes limites en mots courants. */}
      <p>L’IA recevrait seulement ce qui est affiché ici et, s’il y en a, les résultats des outils prévus. Précepteur ne vérifie pas d’où viennent ces textes, ni si ce qu’ils disent est vrai. Il ne vérifie pas non plus les conditions du compte, la durée de conservation des données, ni leur usage pour entraîner des IA.</p>
      <p>Confirmer ne veut pas dire que l’enfant a tout compris, ni que vous avez tout vérifié. Votre clé d’accès est demandée pour chaque relecture.</p>
      <p>Valable jusqu’à {new Date(review.protocol.expiresAtMs).toLocaleTimeString()}. Pour une autre aide, il faudra préparer une nouvelle relecture.</p>
    </div>
    <fieldset disabled={p.phase !== 'reading' || expired} className="space-y-3"><legend>Vos déclarations pour cette relecture</legend>
      {parent.declarations.map(item => <CheckRow key={item.id} checked={p.checked.has(item.id)} label={item.label}
        onChange={checked => { if (!owns() || p.phase !== 'reading' || remaining(p) <= 0) return; if (checked) p.checked.add(item.id); else p.checked.delete(item.id); refresh(); }} />)}
      {!parent.declarations.length && <p>Aucune case à cocher pour cette aide. Vous restez libre de confirmer ou non.</p>}
    </fieldset>
    {busy && <p role="status">Confirmation de la relecture… Suivez la demande de votre clé d’accès.</p>}
    {p.phase === 'failed' && <p role="alert">{failure}</p>}
    {(expired || p.phase === 'expired') && <p role="alert">Le temps prévu est passé. Il faut préparer une nouvelle relecture.</p>}
    {p.phase === 'cancelled' && !expired && <p role="status">Cette relecture est arrêtée. Rien ne repartira tout seul.</p>}
    {p.phase === 'confirmed' && !expired && <p ref={result} tabIndex={-1} role="status">Votre clé d’accès a confirmé cette relecture. Aucun envoi à une IA n’est autorisé et aucune proposition n’a été demandée.{review.protocol.mode === 'separate-reviewed-passkey' && ' Cette page ne montre pas si l’appareil de l’enfant a reçu votre confirmation.'}</p>}
    <div className="flex flex-wrap gap-3">
      <Button ref={confirmButton} disabled={!ready} aria-busy={busy} onClick={() => void confirm()}>Confirmer avec ma clé d’accès</Button>
      <Button variant="secondary" onClick={() => { if (!owns()) return; cancelTarget(); callbacks.current.onCancel?.(p.delivery); }}>{busy ? 'Interrompre la confirmation' : 'Arrêter cette relecture'}</Button>
    </div>
  </section>;
}
