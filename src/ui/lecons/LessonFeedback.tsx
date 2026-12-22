'use client';

import { useLayoutEffect, useRef } from 'react';
import { revealPracticeResult } from './practiceFocus';
import { CheckCircle2, Lightbulb } from 'lucide-react';
import type { LessonReviewTarget, Suggestion } from '@/shared/correction';
import { Button } from '@/ui/kit';
import { ReviewDialogue, codexCaution } from '@/ui/codex/CodexAdvice';
import { QuotedAnswer } from '@/ui/kit/QuotedAnswer';

export function PendingReview({ skip }: { skip: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (ref.current) revealPracticeResult(ref.current);
  }, []);
  return <div ref={ref} className="scroll-my-3 space-y-2 rounded-btn bg-cap-soft p-3">
    <p role="status" className="font-semibold">Codex relit ta réponse…</p>
    <p>Codex est une intelligence artificielle. Il vérifie ton idée et la façon dont tu l’expliques.</p>
    <Button size="sm" variant="secondary" onClick={skip}>Arrêter la relecture et voir le corrigé</Button>
  </div>;
}

/** L’indice reste visible pendant la réécriture, sans recopier la solution. */
export function RetryHint({ id, hint }: { id: string; hint?: string }) {
  if (!hint) return null;
  return <div id={id} role="note" className="flex items-start gap-2 rounded-btn bg-cap-soft p-3 text-ink">
    <Lightbulb aria-hidden className="mt-1 size-5 shrink-0" />
    <p className="min-w-0 [overflow-wrap:anywhere]">{hint}</p>
  </div>;
}

const titles = {
  solide: 'Bien compris !',
  formulation: 'À reformuler : ton idée est juste',
  incomplet: 'À compléter : tu as compris une partie',
  erreur: 'À corriger',
  incertain: 'À vérifier avec la leçon',
};

/** Child text and AI output are never reading passages or inputs to the voice service. */
export function LessonFeedback({ answer, suggestion, onExample, target, onRevised }: { answer: string; suggestion: Suggestion; onExample?: () => void;
  target?: LessonReviewTarget; onRevised?: (next: Suggestion) => void }) {
  const { status, explanation, example, excerpt } = suggestion;
  const understood = status === 'solide' || status === 'formulation';
  const Icon = understood ? CheckCircle2 : Lightbulb;
  return <section aria-label="Relecture de ta réponse" className="space-y-2 [overflow-wrap:anywhere]">
    <div className={'space-y-2 rounded-btn p-3 ' + (understood ? 'bg-kelp-soft' : 'bg-cap-soft')}>
      <h3 className="flex items-center gap-2 text-lg font-bold"><Icon className="shrink-0" size={22} aria-hidden />{titles[status]}</h3>
      <QuotedAnswer answer={answer} excerpt={status === 'solide' ? undefined : excerpt} />
      <p className="leading-relaxed">{explanation}</p>
    </div>
    {status !== 'solide' && suggestion.hint && <p>{suggestion.hint}</p>}
    {status !== 'solide' && example && <details key={answer} onToggle={event => { if (event.currentTarget.open) onExample?.(); }} className="planche-correction space-y-1">
      <summary className="tap cursor-pointer font-bold">{status === 'formulation' ? 'Voir une reformulation' : 'Voir un exemple'}</summary>
      <p className="text-[1.07rem] leading-relaxed">{example}</p>
    </details>}
    {target && <ReviewDialogue key={answer} target={target} answer={answer} suggestion={suggestion}
      onRevised={onRevised && (next => onRevised({ ...next, excerpt: answer.includes(next.excerpt) ? next.excerpt : '' }))} />}
    <p className="text-sm text-ink-soft">{codexCaution}</p>
  </section>;
}
