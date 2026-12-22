'use client';

import { ExerciseSource } from './ExerciseSource';
import { Application } from '@/ui/memory/Discovery';
import { revealPracticeResult } from '@/ui/lecons/practiceFocus';
import { revealReview } from './revealReview';
import { AnswerEditor } from './AnswerEditor';
import type { StepReview } from './useStepFeedback';
import { ReviewDialogue, codexCaution } from '@/ui/codex/CodexAdvice';
import { labels } from './practice';
import { QuotedAnswer } from '@/ui/kit/QuotedAnswer';
import { editableAnswer } from './saveAnswer';
import type { SlicedHomeworkMission } from '@/ai/schemas/monoconsigne.schema';
import { MemoryPanel } from '@/ui/memory/MemoryPanel';
import type { MemoryItem } from '@/ui/memory/items';

/**
 * La ligne est enregistrée avant la relecture. Le tampon est réservé aux
 * exercices à corrigé vérifié. Sur une question libre, l'enfant peut reprendre
 * sa réponse ou arrêter la relecture avant de passer à la suite.
 */

import { ArrowRight, Check, PencilLine, ScanSearch } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { useProfileStore } from '@/stores/useProfileStore';
import { useAgeUi, useByAge } from '@/ui/age';
import { useUiSound } from '@/ui/hooks';
import { isIdleKeyTarget, isSheetOpen } from '@/ui/bienvenue/keys';
import { Button, ButtonLink, Card, CompanionSays, ReadAloudButton, Stamp } from '@/ui/kit';
import { glueGuillemets } from '@/ui/text';
import { franchi, useUnivers } from '@/ui/univers';
import { BluffNote } from './BluffNote';
import { capitalize, tokenLabel } from './text';
import type { ValidatedStep } from './types';

export function StepDone({
  validated,
  correction,
  mission,
  onEdited,
  memory,
  isLast,
  organizationOnly = false,
  landing,
  sanctuary,
  preserveData = false,
  literalPhrasing = false,
  onNext,
}: {
  validated: ValidatedStep;
  correction?: StepReview;
  mission?: SlicedHomeworkMission;
  onEdited?: (line:string) => void;
  memory?: MemoryItem;
  isLast: boolean;
  organizationOnly?: boolean;
  landing: boolean;
  sanctuary: boolean;
  preserveData?: boolean;
  literalPhrasing?: boolean;
  onNext: () => void;
}) {
  const waiting = correction?.pending ?? false;
  const feedback = correction?.feedback;
  const quiet = usePrecepteurStore(s=>s.energyCheckin === 'BIVOUAC_LOW');
  const univers = useUnivers();
  const { maxChoices } = useAgeUi();
  const byAge = useByAge();
  const play = useUiSound();
  const companionName = useProfileStore((s) => s.companion.name);
  const recordSensors = usePrecepteurStore((s) => s.recordCriticalSensorObservation);
  const [selectedData, setSelectedData] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const editRef = useRef<HTMLButtonElement>(null);
  const cancelled = useRef(false);
  const mountedAt = useRef(0);
  // « C'est juste ! » reçoit le focus à l'arrivée : le bouton « Valider » a disparu, et le lecteur d'écran annonce le résultat.
  const titleRef = useRef<HTMLParagraphElement>(null);
  const reviewRef = useRef<HTMLDivElement>(null);
  const { step, line, bluff, noted, parentCorrection } = validated;
  const missedBluff = !sanctuary && !landing && bluff && !bluff.caught ? bluff.bluff : null;

  const instruction = noted?.instruction ?? step.planAHighEnergy.instructionLine;
  const editable = noted && mission && onEdited && !parentCorrection && editableAnswer(mission, step);

  const tryAgain = editable && feedback && (['erreur', 'incomplet', 'formulation'].includes(feedback.status) || (feedback.status === 'incertain' && feedback.source === 'document'));

  useEffect(() => { play('step'); }, []);
  useEffect(() => {
    if (editing) return;
    mountedAt.current = Date.now();
    // Après une modification, le lecteur d'écran retrouve le résultat. Si
    // l'enfant annule, il revient sur la commande qu'il avait choisie.
    const target = cancelled.current ? editRef.current : titleRef.current;
    cancelled.current = false;
    target?.focus({ preventScroll: true });
    target?.scrollIntoView?.({ block: 'nearest', behavior: 'instant' });
  }, [editing]);

  useEffect(() => {
    mountedAt.current = Date.now();
    const card = reviewRef.current;
    if (!card || editing || isSheetOpen()) return;
    // Une longue réponse peut repousser l’explication sous l’écran.
    // Ne jamais reprendre le focus à un enfant qui consulte déjà la consigne.
    const focused = document.activeElement;
    if (focused && focused !== document.body && focused !== titleRef.current && !card.contains(focused)) return;
    revealPracticeResult(card);
    if (!waiting) card.focus({ preventScroll: true });
  }, [waiting, editing]);

  // Entrée suit l’action principale (en ignorant la frappe qui vient de valider).
  const nextRef = useRef(onNext);
  useEffect(() => {
    nextRef.current = tryAgain ? () => setEditing(true) : onNext;
  });
  useEffect(() => {
    if (editing || waiting) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Enter' || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
      // Une feuille ouverte par-dessus (respiration, ambiance) garde Entrée ; sur un bouton ou un champ, la touche fait son travail.
      if (isSheetOpen() || !isIdleKeyTarget(event.target)) return;
      if (Date.now() - mountedAt.current < 400) return;
      event.preventDefault();
      nextRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [editing, waiting]);

  if (editing && mission) return (
    <AnswerEditor source={<ExerciseSource compact step={step} mission={mission} />} retry={!waiting && feedback && feedback.status !== 'solide'
      ? { hint: feedback.hint, ai: feedback.source === 'Codex' } : undefined} id={mission.missionId} step={step} line={line} instruction={instruction} onClose={next => {
      cancelled.current = !next;
      if (next) onEdited?.(next);
      setEditing(false);
    }} />
  );

  const suggestedData = [...new Set(step.extractedDataTokens.map((token) => preserveData ? token : tokenLabel(token)))].slice(0, maxChoices);
  const showSuggestedData = !waiting && !parentCorrection && !landing && !sanctuary && suggestedData.length > 0;
  const nextLabel = !isLast ? 'Étape suivante' : organizationOnly
    ? 'Terminer le devoir'
    : (literalPhrasing ? 'Commencer le Défi Flash' : 'Au Défi Flash');
  const title = correction && (waiting || feedback?.source !== 'guide') ? 'Ta réponse' : parentCorrection === 'matched'
    ? 'Ta réponse correspond au corrigé vérifié.'
    : parentCorrection === 'adult-review'
      ? 'Réponse gardée pour un adulte.'
      : noted
        ? byAge({ explorateur: 'C’est noté !', aventurier: 'C’est noté.', pilote: 'C’est noté.' })
        : byAge({ explorateur: 'C’est juste !', aventurier: 'C’est juste !', pilote: 'C’est juste.' });

  const spoken = `${title} ${line}`;
  const result = (
    <div className="step-result space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-1">
        <p ref={titleRef} tabIndex={-1} data-step-title="" className="flex min-w-0 items-center gap-2 break-words font-display text-[1.5rem] text-ink outline-none">
          {!noted && (
            <span className="inline-flex size-8 items-center justify-center rounded-full bg-kelp text-on-kelp">
              <Check className="size-5" strokeWidth={3} aria-hidden="true" />
            </span>
          )}
          {title}
        </p>
        {noted && !sanctuary && <ReadAloudButton text={spoken} autoRead={false} compact about="ma réponse" />}
      </div>
      {correction ? <QuotedAnswer labelled={title === 'Ta réponse'} answer={line.replace(/^\d+\)\s*/u, '')} excerpt={feedback?.status !== 'solide' ? feedback?.excerpt : undefined} /> : <>
      <p className={noted ? 'sr-only' : 'text-[0.9rem] text-ink-soft'}>Ta réponse</p>
      <p
        className={
          noted
            ? 'whitespace-pre-wrap break-words rounded-card bg-surface px-4 py-3 text-[1.05rem] font-semibold leading-snug text-ink'
            : 'break-words rounded-card bg-kelp-soft px-4 py-3 text-[1.05rem] font-semibold leading-snug text-ink'
        }
      >
        {line}
      </p></>}
    </div>
  );

  return (
    <div className="step-confirmation grid min-w-0 gap-4" data-noted={noted ? true : undefined}>
      {sanctuary ? (
        <Card tone="raised">{result}</Card>
      ) : (
        <CompanionSays mood={noted ? 'calme' : 'joie'} text={noted ? undefined : spoken} autoRead={false}>
          {result}
        </CompanionSays>
      )}

      {validated.codex && !noted && <p className="rounded-btn bg-kelp-soft p-3">
        Tu l’as dit autrement que le corrigé. Codex a reconnu la bonne idée. {codexCaution}
      </p>}

      {noted ? (
        <Card tone="tinted" className="step-check flex items-start gap-3 p-4">
          <ScanSearch className="mt-0.5 size-5 shrink-0 text-accent-deep" aria-hidden="true" />
          <div className="min-w-0 space-y-1">
            {correction && feedback ? <div ref={reviewRef} tabIndex={-1} aria-label="Retour sur ma réponse"
              className="scroll-my-3 space-y-2 outline-none [overflow-wrap:anywhere]" role="group" aria-live="polite">
              {waiting ? <>
                <p className="font-semibold">Codex relit ta réponse…</p>
                <p>Il vérifie ton idée et la façon dont tu l’expliques.</p>
                <Button size="sm" variant="secondary" onClick={correction.stop}>Arrêter la relecture</Button>
              </> : <>
                {correction.notice && <p>{correction.notice}</p>}
                {feedback.source !== 'guide' && <p className="font-semibold">{feedback.source==='indice' ? 'Un indice' : labels[feedback.status]}</p>}
                {feedback.status !== 'relire' && <p>{feedback.explanation}</p>}
                {feedback.source==='calcul' && feedback.excerpt && <p>Égalité à revoir · {feedback.excerpt}</p>}
                {feedback.status !== 'solide' && <p>{feedback.hint}</p>}
                {feedback.status !== 'solide' && feedback.example && <details key={line} className="rounded-btn bg-surface px-3">
                  <summary className="tap cursor-pointer py-2 font-semibold">{feedback.source === 'calcul' ? 'Voir le calcul' :
                    feedback.source === 'document' ? 'Voir la solution' :
                    feedback.status === 'formulation' ? 'Voir une reformulation' : 'Voir un exemple'}</summary>
                  <p className="pb-3">{feedback.example}</p>
                </details>}
                {correction.dialogue && <ReviewDialogue key={correction.dialogue.answer} target={correction.dialogue.target} answer={correction.dialogue.answer}
                  suggestion={correction.dialogue.suggestion} onRevised={correction.dialogue.revise} />}
                {feedback.source === 'Codex' && <small>{codexCaution}</small>}
                {correction.retry && <Button size="sm" variant="secondary" onClick={correction.retry}>{correction.interrupted ? 'Reprendre la correction' : 'Réessayer avec Codex'}</Button>}
              </>}
            </div> : <>
              <p className={parentCorrection === 'adult-review' ? 'font-semibold text-ink' : 'font-semibold text-ink max-sm:sr-only'}>{parentCorrection === 'adult-review' ? 'À vérifier avec un adulte' : 'Un indice pour relire'}</p>
              <p className="text-[1rem] leading-snug text-ink">{glueGuillemets(noted.check.text)}</p>
            </>}
            {mission && <ExerciseSource compact step={step} mission={mission} />}
            {instruction && (
              <details>
                <summary onClick={revealReview} className="tap cursor-pointer py-2 text-sm font-semibold">Revoir la consigne</summary>
                <p className="whitespace-pre-wrap rounded-btn bg-surface p-3">{instruction}</p>
              </details>
            )}
          </div>
        </Card>
      ) : null}

      {missedBluff ? (
        <BluffNote bluff={missedBluff} state="reveal" speaker={companionName} />
      ) : null}

      <div className="step-next flex flex-wrap items-center justify-between gap-4">
        {editable && !waiting && (
          <Button ref={editRef} variant={tryAgain ? 'primary' : 'secondary'} hint={tryAgain ? 'Entrée' : undefined} icon={<PencilLine />} onClick={() => setEditing(true)}>
            {tryAgain ? feedback?.status === 'formulation' ? 'Je reformule' : 'Je réessaie' : 'Modifier ma réponse'}
          </Button>
        )}
        {!noted && <Stamp
          label={`${capitalize(univers.stepNoun.one)} ${step.stepNumber}`}
          sublabel={franchi(univers.stepNoun)}
          tone="kelp"
        />}
        {quiet && !landing && !organizationOnly && <ButtonLink variant="secondary" href="/">Faire une pause ici</ButtonLink>}
        {!waiting && <Button variant={tryAgain ? 'secondary' : 'primary'} size={tryAgain ? 'lg' : 'xl'} hint={tryAgain ? undefined : 'Entrée'} iconRight={<ArrowRight />} onClick={onNext} className="ml-auto max-sm:px-5">
          {nextLabel}
        </Button>}
      </div>

      {!organizationOnly && !landing && !sanctuary && parentCorrection !== 'adult-review' && memory?.visual && (
        <details className="rounded-card border border-line/70 bg-surface px-4 py-2" open={validated.hadErrors}>
          <summary onClick={revealReview} className="tap flex min-h-11 cursor-pointer items-center font-semibold text-ink">Comprendre en image</summary>
          <MemoryPanel item={memory} />
        </details>
      )}
      {step.discovery && mission?.answerMode === 'verified_key' && !quiet && !organizationOnly && !landing && !sanctuary && parentCorrection !== 'adult-review' &&
        <details><summary onClick={revealReview} className="tap flex min-h-11 cursor-pointer items-center py-2 font-semibold text-accent-deep dark:text-ink">Quand ça peut me servir ?</summary>
          <Application item={step.discovery}/>
        </details>}
      {showSuggestedData ? (
        <details className="rounded-card border border-line/70 bg-surface px-4 py-2">
          <summary onClick={revealReview} className="tap flex min-h-11 cursor-pointer items-center text-[0.95rem] font-medium text-ink-soft hover:text-ink">
            Revoir une donnée (facultatif)
          </summary>
          <div className="space-y-3 pb-2 pt-3">
            <p className="text-[0.92rem] text-ink-soft">Choisis une donnée si tu veux, ou passe à la suite.</p>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Données proposées">
              {suggestedData.map((data) => (
                <Button
                  key={data}
                  variant={selectedData === data ? 'soft' : 'secondary'}
                  size="sm"
                  aria-pressed={selectedData === data}
                  onClick={() => {
                    setSelectedData(data);
                    recordSensors({ didSelectSuggestedData: true });
                  }}
                >
                  {data}
                </Button>
              ))}
            </div>
            <div role="status" aria-live="polite">
              {selectedData && (
                <div className="space-y-1 rounded-card bg-raised px-3 py-2 text-[0.92rem] text-ink">
                  <p>Donnée choisie · <strong>{selectedData}</strong></p>
                  <p>À quoi cette donnée peut-elle servir dans ta réponse ? Tu peux l’expliquer à voix haute si tu veux.</p>
                </div>
              )}
            </div>
          </div>
        </details>
      ) : null}
    </div>
  );
}
