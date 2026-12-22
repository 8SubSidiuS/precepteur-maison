'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { Button } from '@/ui/kit';
import { plural } from '@/ui/parents/format';
import { describeProgram, HEADING } from '@/ui/programming/editing';
import { de } from '@/ui/text';
import type { ApprovedSelection, ClosedReviewModel } from './approval-client';

export interface SelectedReviewProps {
  readonly review: ClosedReviewModel;
  /** The consumer supplies its actual closed client.confirm, never a login or an IDB write. */
  readonly onConfirm: (signal: AbortSignal) => Promise<ApprovedSelection>;
  readonly onCancel: () => void;
}

type ReviewState = { review: ClosedReviewModel; phase: 'reading' | 'confirming' | 'approved' | 'failed' | 'cancelled' | 'expired'; approval?: ApprovedSelection };
const initial = (review: ClosedReviewModel): ReviewState => ({ review, phase: 'reading' });
const textClass = 'whitespace-pre-wrap break-words';
interface ReviewClock { review: ClosedReviewModel; wall: number; monotonic: number; lastWall: number; lastMonotonic: number; invalid: boolean }
function phaseDeadline(state: ReviewState) {
  return state.approval?.expiresAtMs ?? (state.phase === 'confirming' ? state.review.selectionExpiresAtMs : state.review.expiresAtMs);
}
/** One anchor per delivered model. Clicks and successful responses cannot rearm elapsed time. */
function remaining(clock: ReviewClock, deadline: number) {
  const wall = Date.now(), monotonic = performance.now();
  if (!Number.isSafeInteger(wall) || wall < 0 || wall < clock.lastWall || !Number.isFinite(monotonic) || monotonic < 0 || monotonic < clock.lastMonotonic
    || !Number.isSafeInteger(deadline) || deadline < 0) clock.invalid = true;
  clock.lastWall = wall; clock.lastMonotonic = monotonic;
  if (clock.invalid) return 0;
  return Math.max(0, Math.min(deadline - wall, clock.monotonic + Math.max(0, deadline - clock.wall) - monotonic));
}

/** Readable data only. Rendering, reading and scrolling never ACK, prompt UV or apply a program. */
export function SelectedReview({ review, onConfirm, onCancel }: SelectedReviewProps) {
  const heading = useId(), [state, setState] = useState<ReviewState>(() => initial(review));
  const current = useRef(review), mounted = useRef(false), pending = useRef<AbortController | null>(null);
  const confirmButton = useRef<HTMLButtonElement>(null), result = useRef<HTMLParagraphElement>(null), focusResult = useRef(false);
  current.current = review;
  const visible = state.review === review ? state : initial(review);
  const input = review.projection.input, scene = input.activity.scene;
  const deliveryClock = useRef<ReviewClock | null>(null);
  if (!deliveryClock.current || deliveryClock.current.review !== review) {
    const wall = Date.now(), monotonic = performance.now();
    deliveryClock.current = { review, wall, monotonic, lastWall: wall, lastMonotonic: monotonic,
      invalid: !Number.isSafeInteger(wall) || wall < 0 || !Number.isFinite(monotonic) || monotonic < 0 };
  }
  const clock = deliveryClock.current, deadline = phaseDeadline(visible);
  const liveDeadline = useRef(deadline); liveDeadline.current = deadline;
  const expired = visible.phase === 'expired' || remaining(clock, deadline) <= 0;
  const busy = visible.phase === 'confirming', canConfirm = !expired && visible.phase === 'reading';
  useEffect(() => {
    mounted.current = true; setState(initial(review));
    return () => { mounted.current = false; pending.current?.abort(); pending.current = null; };
  }, [review]);
  useEffect(() => {
    let timer: number;
    const expire = () => {
      if (!mounted.current || current.current !== review || liveDeadline.current !== deadline) return;
      const left = remaining(clock, deadline);
      if (left > 0) { timer = window.setTimeout(expire, Math.ceil(left)); return; }
      setState(previous => previous.review !== review || phaseDeadline(previous) !== deadline
        ? previous : { ...previous, phase: 'expired' });
      pending.current?.abort();
    };
    timer = window.setTimeout(expire, Math.ceil(remaining(clock, deadline)));
    return () => window.clearTimeout(timer);
  }, [review, clock, deadline]);
  useEffect(() => {
    const requested = focusResult.current; focusResult.current = false;
    if (requested && visible.phase === 'approved' && (document.activeElement === confirmButton.current || document.activeElement === document.body)) result.current?.focus();
  }, [visible.phase, review]);
  async function confirm() {
    if (pending.current || !canConfirm || remaining(clock, review.expiresAtMs) <= 0) return;
    const controller = new AbortController(); pending.current = controller;
    // The client still bounds ACK/options/UV/verify by their real nonce. A
    // completed server grant may arrive after that earlier review deadline.
    liveDeadline.current = review.selectionExpiresAtMs;
    setState({ review, phase: 'confirming' });
    const ownsFocus = () => document.activeElement === confirmButton.current || document.activeElement === document.body;
    try {
      const approval = await onConfirm(controller.signal);
      if (!mounted.current || current.current !== review || controller.signal.aborted) return;
      if (remaining(clock, review.selectionExpiresAtMs) <= 0) {
        controller.abort(); setState({ review, phase: 'expired' }); return;
      }
      if (approval.runId !== review.runId || approval.status !== 'approved' || !Number.isSafeInteger(approval.expiresAtMs) || approval.expiresAtMs <= Date.now()
        || approval.expiresAtMs > review.selectionExpiresAtMs || approval.approvalExpiresAtMs !== approval.expiresAtMs
        || approval.selectionExpiresAtMs !== review.selectionExpiresAtMs) throw new Error('Invalid closed approval');
      if (remaining(clock, approval.expiresAtMs) <= 0) { controller.abort(); setState({ review, phase: 'expired' }); return; }
      liveDeadline.current = approval.expiresAtMs;
      focusResult.current = ownsFocus(); setState({ review, phase: 'approved', approval });
    } catch {
      if (mounted.current && current.current === review && !controller.signal.aborted) setState({ review, phase: 'failed' });
    } finally { if (pending.current === controller) pending.current = null; }
  }
  function cancel() {
    pending.current?.abort(); pending.current = null; focusResult.current = false; setState({ review, phase: 'cancelled' }); onCancel();
  }
  return <section aria-labelledby={heading} className="min-w-0 space-y-5 rounded-2xl border-2 border-ink-faint bg-paper p-4 sm:p-6">
    <header className="space-y-2">
      <h2 id={heading} className="font-display text-2xl">Relire le projet {de(review.recipient.name)}</h2>
      <p>{review.approvalMode === 'shared-passkey'
        ? 'Cet appareil est partagé : votre connexion parent a été fermée avant cette relecture.'
        : 'Votre confirmation concerne seulement ce que vous relisez ici. Elle ne prolonge pas votre connexion.'}</p>
      <p>Aucune IA n’est contactée ici. Votre confirmation ne modifie aucun programme.</p>
    </header>
    <div className="space-y-3">
      <h3 className="font-semibold">Ce que l’enfant a choisi de montrer</h3>
      <p className={textClass}>{input.activity.instruction}</p>
      <dl className="space-y-2">
        <div><dt className="font-semibold">Ce que l’enfant veut faire</dt><dd className={textClass}>{input.task.intent}</dd></div>
        <div><dt className="font-semibold">Le résultat que l’enfant veut vérifier</dt><dd className={textClass}>{input.task.expected}</dd></div>
      </dl>
      <h4 className="font-semibold">Les faits choisis</h4>
      {input.task.facts.length ? <ul className="list-disc space-y-1 pl-5">{input.task.facts.map(fact => <li key={fact.id} className={textClass}><strong>{fact.key} : </strong>{fact.text}</li>)}</ul> : <p>Aucun fait ajouté.</p>}
      <h4 className="font-semibold">Les hypothèses choisies, à vérifier</h4>
      {input.task.hypotheses.length ? <ul className="list-disc space-y-1 pl-5">{input.task.hypotheses.map(item => <li key={item.id} className={textClass}><strong>{item.key} : </strong>{item.text}</li>)}</ul> : <p>Aucune hypothèse ajoutée.</p>}
      {input.task.sourceText !== undefined && <div><h4 className="font-semibold">Le texte choisi</h4><p className={textClass}>{input.task.sourceText}</p></div>}
      <h4 className="font-semibold">Le programme choisi</h4>
      {input.task.program?.blocks.length ? <ol className="list-decimal space-y-1 pl-5">{describeProgram(input.task.program.blocks).map((line, index) => <li key={index} className={textClass}>{line}</li>)}</ol> : <p>Ce programme ne contient encore aucune instruction.</p>}
      <h4 className="font-semibold">La scène choisie</h4>
      <p>Grille de {scene.width} colonnes et {scene.height} lignes. Départ : colonne {scene.initial.x + 1}, ligne {scene.initial.y + 1}, vers {HEADING[scene.initial.direction]} ; lumière {scene.initial.signal ? 'allumée' : 'éteinte'}, compteur {scene.initial.variable}.</p>
      <p>Quai : colonne {scene.goal.x + 1}, ligne {scene.goal.y + 1}{scene.goal.direction !== undefined ? `, vers ${HEADING[scene.goal.direction]}` : ''}{scene.goal.signal !== undefined ? `, lumière ${scene.goal.signal ? 'allumée' : 'éteinte'}` : ''}{scene.goal.variable !== undefined ? `, compteur ${scene.goal.variable}` : ''}{scene.goal.signalChanges !== undefined ? `, ${scene.goal.signalChanges} ${plural(scene.goal.signalChanges, 'changement', 'changements')} de lumière` : ''}.</p>
      <p>{scene.obstacles.length ? `Obstacles : ${scene.obstacles.map(point => `colonne ${point.x + 1}, ligne ${point.y + 1}`).join(' ; ')}.` : 'Aucun obstacle.'}</p>
    </div>
    <div className="space-y-2 rounded-xl border border-ink-faint p-3">
      <h3 className="font-semibold">Ce que cette autorisation permet</h3>
      <p>Préparer une proposition de programme, sans contacter d’IA. Deux outils sont prévus : essayer le programme dans un simulateur et convertir des mesures.</p>
      <p>Le programme a 40 blocs au plus, emboîtés sur 4 niveaux au plus. L’essai s’arrête après 1 000 étapes au plus. Aucun envoi à une IA, aucune dépense.</p>
      <p>Confirmer ne veut pas dire que l’enfant a tout compris, ni que vous avez tout vérifié. Vous pouvez aussi vous arrêter sans confirmer.</p>
      <p>Cette relecture est valable jusqu’à <time dateTime={new Date(review.expiresAtMs).toISOString()}>{new Date(review.expiresAtMs).toLocaleTimeString()}</time>. Si l’enfant change quelque chose, il faudra une nouvelle relecture.</p>
    </div>
    {busy && <p role="status">Confirmation en cours… Suivez la demande de votre clé d’accès si elle s’ouvre.</p>}
    {visible.phase === 'failed' && <p role="alert">La confirmation n’a pas abouti, ou elle n’a pas pu être vérifiée. Rien ne repartira tout seul. Pour continuer, préparez une nouvelle relecture sur l’appareil de l’enfant.</p>}
    {visible.phase === 'cancelled' && <p role="status">La relecture a été fermée. Si vous aviez commencé à confirmer, votre accord a peut-être été enregistré. Rien ne repartira tout seul. Pour continuer, préparez une nouvelle relecture sur l’appareil de l’enfant.</p>}
    {expired && <p role="alert">Le temps prévu est passé. Il faut préparer une nouvelle relecture sur l’appareil de l’enfant.</p>}
    {visible.phase === 'approved' && !expired && <p ref={result} tabIndex={-1} role="status">Vous avez approuvé ce projet, tel qu’il est affiché ici. Aucune IA n’a été contactée et le programme de l’enfant n’a pas changé.</p>}
    <div className="flex flex-wrap gap-3">
      <Button ref={confirmButton} aria-disabled={!canConfirm} aria-busy={busy} onClick={() => void confirm()}>Confirmer avec ma clé d’accès</Button>
      <Button variant="secondary" onClick={cancel}>{busy ? 'Interrompre la confirmation' : 'Arrêter cette relecture'}</Button>
    </div>
  </section>;
}
