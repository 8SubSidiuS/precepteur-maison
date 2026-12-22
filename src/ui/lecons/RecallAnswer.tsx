'use client';

import { PaperExercise } from '@/ui/PaperExercise';
import { useId, useLayoutEffect, useRef, type ReactNode } from 'react';
import type { LessonQuestion } from '@/shared/correction';
import { Button } from '@/ui/kit';
import { LessonFeedback, PendingReview, RetryHint } from './LessonFeedback';
import { focusRetry, revealPracticeResult } from './practiceFocus';
import { useLessonReview, type ReviewResult } from './useLessonReview';
import { VoiceButton } from './VoiceButton';

export type RecallAttempt = { text: string; result?: ReviewResult; hint?: string };

/** Rappel facultatif. L'essai reste en mémoire uniquement tant que le bilan est ouvert. */
export function RecallAnswer({ target, language, onPending, children, attempt, onChange }: {
  target: LessonQuestion; language?: 'en'|'fr'; onPending: (pending: boolean) => void; children: ReactNode;
  attempt?: RecallAttempt; onChange: (answer: RecallAttempt) => void;
}) {
  const { text = '', result, hint } = attempt ?? {};
  const feedback = useRef<HTMLDivElement>(null);
  const hintId = useId();
  const input = useRef<HTMLTextAreaElement>(null);
  const analysis = useLessonReview(target, ({ answer }, reply) => onChange({ text: answer, result: reply }), onPending);
  useLayoutEffect(() => {
    if (result && feedback.current) {
      revealPracticeResult(feedback.current);
      feedback.current.focus({ preventScroll: true });
    }
  }, [result]);

  const reviewed = useRef<string>(undefined);
  function submit(value: string) {
    if (analysis.pending || !value.trim()) return;
    onChange({ text: value.trim() });
    analysis.submit(value, false, reviewed.current);
    reviewed.current = value.trim();
  }

  if (analysis.pending) return <PendingReview skip={analysis.skip} />;
  if (result) return <div ref={feedback} role="group" aria-label="Relecture de ta réponse" tabIndex={-1}
    className="scroll-my-3 space-y-3 outline-none">
    {result.suggestion ? <LessonFeedback answer={text} suggestion={result.suggestion} target={target}
      onRevised={suggestion => onChange({ text, result: { suggestion } })} /> : <>
      <p role="status" className="rounded-btn bg-cap-soft p-3">{result.notice}</p>
      <blockquote className="planche-correction [overflow-wrap:anywhere]">
        <b>Ta réponse</b><p className="whitespace-pre-wrap">{text}</p>
      </blockquote>
      <h4 className="font-semibold">L’explication de la leçon</h4>
      {children}
    </>}
    {result.retryable && <Button onClick={() => submit(text)}>Réessayer avec Codex</Button>}
    {result.suggestion?.status !== 'solide' && <Button variant="secondary" onClick={() => {
      onChange({ text, hint: result.suggestion?.hint });
      requestAnimationFrame(() => focusRetry(input.current));
    }}>{result.suggestion?.status === 'formulation' ? 'Je reformule' : 'Je réessaie'}</Button>}
  </div>;

  return <div className="space-y-3">
    <div data-retry-area="" className="space-y-2">
      <RetryHint id={hintId} hint={hint} />
      <label className="block font-medium">Ta réponse, avec tes mots
        <textarea className="mt-1 block w-full resize-y rounded-btn border border-line bg-surface p-3" ref={input}
          aria-describedby={hint ? hintId : undefined} maxLength={1800} rows={2} value={text} onChange={event => onChange({ text: event.target.value, hint })} />
      </label>
    </div>
    {analysis.available && <p className="text-sm text-ink-soft">
      Si un parent l’a autorisé, Codex lira ta réponse quand tu la vérifieras. Codex est une intelligence artificielle. N’écris pas ton nom, ton adresse ni d’autres informations personnelles.
    </p>}
    <div className="flex flex-wrap items-start gap-2">
      <VoiceButton language={language} label="Dicter ma réponse" fallback="write" size="md" onHeard={submit} />
      <Button variant="primary" disabled={!text.trim()} onClick={() => submit(text)}>Vérifier ma réponse</Button>
    </div>
    {target.lessonId.startsWith('lecon-agent-') && <PaperExercise target={target} onOpen={onPending} />}
  </div>;
}
