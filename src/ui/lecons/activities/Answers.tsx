'use client';
import type { LessonQuestion } from '@/shared/correction';
import { answerLanguage } from '@/shared/agent/answer-language';
import { VoiceButton } from '../VoiceButton';
import { focusRetry, revealPracticeResult } from '../practiceFocus';
import { LessonFeedback, PendingReview, RetryHint } from '../LessonFeedback';
import { useLessonReview, type ReviewResult } from '../useLessonReview';
import { withinTolerance } from '@/engines/lesson-visual/activities/measurement';
import { dictationFeedback } from '@/engines/lesson-visual/activities/dictation';
import { initialOrder, typeset } from '@/engines/lesson-visual/activities/text';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowDown, ArrowUp, Check, ChevronDown, PencilLine } from 'lucide-react';
import { useCalmMotion } from '@/ui/hooks';
import { evaluateParentAnswer } from '@/engines/parent-preparation/answer-key';
import type { WorkshopResponse } from '@/engines/lesson-visual/activities/schema';
import { Button } from '@/ui/kit';

export function decimalInput(raw: string) {
  const text = raw.trim().replace('−', '-').replace(',', '.');
  return /^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(text) ? Number(text) : NaN;
}

const splitMeasurement = (raw: string) => /^([+−-]?(?:\d+(?:[.,]\d+)?|[.,]\d+))\s*(.*?)$/u.exec(raw.trim());
// Both l and L denote a litre. Prefix and electrical-unit case stays significant.
const normalizeUnit = (u: string) =>
  u.normalize('NFC')
    .replace(/^tours?$/iu, 'tour')
    .replace(/^(m|c|d|da|h|k|µ|μ)?[lL]$/u, (_, prefix) => (prefix ?? '') + 'L')
    .replace(/^((?:m|c|d|da|h|k)?m)\^?([23])$/u, (_, length, n) => length + (n === '2' ? '²' : '³'));

export function measuredAnswer(raw: string, answer: Extract<WorkshopResponse, { type: 'number' }>) {
  const parts = splitMeasurement(raw);
  if (!parts) return false;
  if (normalizeUnit(parts[2]) !== normalizeUnit(answer.unit)) return false;
  return withinTolerance(decimalInput(parts[1]), answer);
}

export const fieldStyle = 'block w-full min-h-11 rounded-btn border border-line bg-surface px-3 py-2';

function StepOrder({ order, retryIndex, onChange }: {
  order: string[];
  retryIndex: number;
  onChange: (steps: string[]) => void;
}) {
  const calm = useCalmMotion();
  const list = useRef<HTMLOListElement>(null);
  const focusAfterMove = useRef<{ index: number; direction: number } | null>(null);
  const [moveNotice, announceMove] = useState('');

  useLayoutEffect(() => {
    const move = focusAfterMove.current;
    if (!move) return;
    focusAfterMove.current = null;
    const row = list.current?.children[move.index];
    const button = row?.querySelector<HTMLButtonElement>(`[data-direction="${move.direction}"]:enabled`)
      ?? row?.querySelector<HTMLButtonElement>('button:enabled');
    button?.focus();
  }, [order]);

  function move(i: number, d: number) {
    const copy = [...order];
    [copy[i], copy[i + d]] = [copy[i + d], copy[i]];
    focusAfterMove.current = { index: i + d, direction: d };
    announceMove(`« ${order[i]} » est maintenant à la place ${i + d + 1} sur ${order.length}.`);
    onChange(copy);
  }

  return (
    <>
      <ol ref={list} className="space-y-2" aria-label="Ordre des étapes">
        {order.map((step, i) => (
          <motion.li key={step} layout={calm ? false : 'position'} transition={{ type: 'spring', bounce: 0, duration: 0.28 }}
            className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-btn border border-line bg-raised px-3 py-2 focus-within:border-accent">
            <span className="flex min-w-0 flex-[1_1_11rem] items-baseline gap-2.5">
              <strong className="inline-grid size-7 shrink-0 place-items-center rounded-full bg-accent-soft text-sm tabular-nums text-ink">
                <span className="sr-only">Étape </span>{i + 1}
              </strong>
              <span className="min-w-0 break-words font-medium text-ink">{step}
                {i === retryIndex &&
                  <span className="mt-1 block w-fit rounded bg-wax-soft px-1.5 py-0.5 text-sm">À revoir</span>}
              </span>
            </span>
            <span className="ms-auto flex gap-1">
              {([-1, 1] as const).map(direction => {
                const name = direction === -1 ? 'Monter' : 'Descendre';
                const Icon = direction === -1 ? ArrowUp : ArrowDown;
                return <Button key={direction} size="sm" variant="soft" className="min-w-11 px-2"
                  aria-label={name + ' ' + step} title={name} data-direction={direction}
                  disabled={i + direction < 0 || i + direction >= order.length}
                  onClick={() => move(i, direction)}><Icon aria-hidden="true" size={18} /></Button>;
              })}
            </span>
          </motion.li>
        ))}
      </ol>
      <span className="sr-only" aria-live="polite" aria-atomic="true">{moveNotice}</span>
    </>
  );
}

export function Answers({
  answer,
  successDetail,
  question,
  onReviewPending,
  onAttempt,
  dictation = false,
  sideBySide = false,
}: {
  answer: WorkshopResponse;
  successDetail?: string;
  question?: LessonQuestion;
  onReviewPending?: (pending: boolean) => void;
  onAttempt?: () => void;
  dictation?: boolean;
  sideBySide?: boolean;
}) {
  const [text, write] = useState('');
  const [feedback, setFeedback] = useState<{ ok: boolean; message: string } | null>(null);
  const [pairHints, setPairHints] = useState<Record<number, string>>({});
  const measurement = answer.type === 'number' ? splitMeasurement(text) : null;
  const options = answer.type === 'pairs' ? answer.pairs.map(p => p.right).sort((a, b) => a.localeCompare(b, 'fr')) : [];
  const feedbackId = useId();
  const [order, reorder] = useState(() =>
    answer.type === 'order' ? initialOrder(answer.items) : []
  );
  const [pairs, pair] = useState<Record<number, string>>({});
  const [differences, setDifferences] = useState<ReturnType<typeof dictationFeedback>>([]);

  const firstMisplaced = answer.type === 'order' ? answer.items.findIndex((step, i) => step !== order[i]) : -1;
  const hint = (message: string) => setFeedback({ ok: false, message });
  const retryHintId = useId();
  const [retryHint, setRetryHint] = useState<string>();
  const [review, setReview] = useState<ReviewResult>({});
  const written = answer.type === 'number' || answer.type === 'short_text';
  const field = useRef<HTMLInputElement>(null);
  const resumeEditing = useRef(false);
  const controls = useRef<HTMLFieldSetElement>(null);
  const localResult = useRef<HTMLDivElement>(null);
  const unitButton = useRef<HTMLButtonElement>(null);
  const needsUnit = answer.type === 'number' && !!answer.unit && !!measurement && normalizeUnit(measurement[2]) !== normalizeUnit(answer.unit);
  const firstPair = answer.type === 'pairs'
    ? answer.pairs.findIndex((_, i) => pairHints[i] && pairHints[i] !== 'Bien associé') : -1;
  useLayoutEffect(() => {
    if (resumeEditing.current) {
      resumeEditing.current = false;
      const first = controls.current?.querySelector<HTMLElement>('select,li button:enabled');
      first?.focus();
    }
    if (!feedback || !localResult.current) return;
    if (!feedback.ok) {
      // Avancer jusqu’au premier geste utile, même dans une longue liste.
      const target = answer.type === 'pairs' ? controls.current?.querySelectorAll('select')[firstPair]
        : answer.type === 'order' ? controls.current?.querySelectorAll('li')[firstMisplaced]?.querySelector('button:enabled')
        : needsUnit ? unitButton.current : field.current;
      if (target instanceof HTMLElement) {
        target.focus({ preventScroll: true });
        if (!written) {
          revealPracticeResult(target.closest('label,li') ?? target);
          return;
        }
      }
    }
    if (feedback.ok) localResult.current.focus({ preventScroll: true });
    revealPracticeResult(localResult.current);
  }, [feedback, firstPair, firstMisplaced, answer.type, needsUnit, written]);
  const reviewRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (reviewRef.current && (review.suggestion || review.notice)) {
      revealPracticeResult(reviewRef.current);
      reviewRef.current.focus({ preventScroll: true });
    }
  }, [review]);
  const analysis = useLessonReview(written ? question : undefined, (submitted, result) => {
    onAttempt?.();
    const suggestion = result.suggestion;
    // Un corrigé exact prime sur le modèle. Une variante libre, elle, peut être valable
    // même si elle ne figure pas mot pour mot dans le corrigé.
    const exact = answer.type === 'number' ? measuredAnswer(submitted.answer, answer) :
      dictation && answer.type === 'short_text' ? dictationFeedback(submitted.answer, answer.accepted).length === 0 :
      answer.type === 'short_text' && answer.match !== 'keywords' && answer.accepted.includes(submitted.answer)
        ? true : undefined;
    const canRephrase = !dictation && answer.type === 'short_text';
    if (suggestion && (exact === undefined || (exact && (suggestion.status === 'solide' ||
        (canRephrase && suggestion.status === 'formulation'))))) {
      setReview(result);
      return;
    }
    if (!suggestion && result.notice && answer.type === 'short_text' && answer.match === 'keywords') {
      setReview({ ...result, notice: result.notice + ' Compare ton explication avec ces mots de la leçon : ' + answer.accepted.join(' · ') });
      return;
    }
    // Ne jamais afficher une valeur contradictoire proposée par le modèle.
    if (suggestion && exact === false && ['erreur', 'incomplet'].includes(suggestion.status) &&
        ((answer.type === 'number' && measuredAnswer(suggestion.example, answer)) ||
        (dictation && answer.type === 'short_text' && !dictationFeedback(suggestion.example, answer.accepted).length))) {
      setReview(result);
      return;
    }
    setReview({ notice: result.notice, retryable: result.retryable });
    checkLocal(submitted.answer);
  }, onReviewPending);
  const edit = (value: string) => {
    if (review.suggestion && review.suggestion.status !== 'solide') setRetryHint(review.suggestion.hint);
    write(value);
    setFeedback(null);
    setDifferences([]);
    setReview({});
  };
  function check() {
    if (analysis.pending || review.suggestion || feedback?.ok) return;
    if (written && !text.trim()) {
      checkLocal();
      return;
    }
    if (answer.type === 'pairs') {
      const first = answer.pairs.findIndex((_, i) => !pairs[i]);
      if (first >= 0) {
        const hints: Record<number, string> = { [first]: 'À compléter' };
        answer.pairs.forEach((p, i) => {
          if (pairs[i] === p.right) hints[i] = 'Bien associé';
        });
        setPairHints(hints);
        hint('Choisis ce qui va avec « ' + answer.pairs[first].left + ' ».');
        return;
      }
    }
    if (answer.type === 'number' && !measurement) {
      hint('Écris un nombre. Pour les décimales, tu peux utiliser une virgule.');
      return;
    }
    if (needsUnit && !measurement?.[2]) {
      checkLocal();
      return;
    }
    if (written && question) {
      submitFree(text, false);
      return;
    }
    onAttempt?.();
    checkLocal();
  }

  function submitFree(value: string, spoken: boolean) {
    if (analysis.pending || !value.trim()) return;
    edit(value);
    setRetryHint(undefined);
    // Garder toute la transcription. Ne jamais corriger une réponse tronquée.
    if (answer.type === 'short_text' && value.length > 240) {
      hint('Ta réponse dépasse 240 caractères. Raccourcis-la avant de la vérifier.');
      return;
    }
    analysis.submit(value, spoken);
  }

  function checkLocal(value = text) {
    if ((answer.type === 'number' || answer.type === 'short_text') && !value.trim()) {
      setDifferences([]);
      hint(answer.type === 'number' ? 'Écris ton nombre pour le vérifier.' : 'Écris ta réponse pour la vérifier.');
      return;
    }
    let ok: boolean;
    switch (answer.type) {
      case 'number':
        ok = measuredAnswer(value, answer);
        break;
      case 'short_text':
        if (answer.match === 'keywords') {
          const tokens = (v: string) =>
            ' ' +
            (
              v
                .toLocaleLowerCase('fr')
                .normalize('NFC')
                .match(/[\p{L}\p{N}]+/gu) ?? []
            ).join(' ') +
            ' ';
          ok = answer.accepted.every((keyword) => tokens(value).includes(tokens(keyword)));
          break;
        }
        if (dictation) {
          const diff = dictationFeedback(value, answer.accepted);
          setDifferences(diff);
          ok = diff.length === 0;
          break;
        }
        ok =
          evaluateParentAnswer({ kind: 'accepted-text', answers: answer.accepted }, value).status === 'correct';
        break;
      case 'order': {
        if (firstMisplaced >= 0) {
          hint(firstMisplaced === 0 ? 'Reprends à l’étape 1. Quelle action faut-il faire en premier ?'
            : `Reprends à l’étape ${firstMisplaced + 1}. Quelle action vient après « ${order[firstMisplaced - 1]} » ?`);
          return;
        }
        ok = true;
        break;
      }
      case 'pairs': {
        const hints = answer.pairs.map((p, i) => !pairs[i] ? 'À compléter' : pairs[i] === p.right ? 'Bien associé' : 'À revoir');
        setPairHints(Object.fromEntries(hints.entries()));
        const first = hints.findIndex(status => status !== 'Bien associé');
        if (first >= 0) {
          hint((pairs[first] ? 'Essaie un autre choix pour « ' : 'Choisis ce qui va avec « ') + answer.pairs[first].left + ' ».');
          return;
        }
        ok = true;
        break;
      }
    }

    if (ok) {
      setFeedback({ ok: true, message: answer.type === 'order' ? 'C’est juste ! Tes étapes sont dans le bon ordre.' : answer.type === 'pairs' ? 'Toutes les associations sont justes !' : 'C’est juste !' });
      return;
    }
    if (answer.type === 'number' && answer.unit && Number.isFinite(decimalInput(value))) {
      hint(
        `Il manque l’unité. Touche « Ajouter ${answer.unit} » puis vérifie ta réponse.`
      );
      return;
    }
    if (answer.type === 'number' && measurement && normalizeUnit(measurement[2]) !== normalizeUnit(answer.unit)) {
      hint(answer.unit ? `Vérifie l’unité. La mesure est demandée en ${answer.unit}.` : 'Écris seulement le nombre demandé.');
      return;
    }
    hint(
      dictation
        ? 'Compare les mots, puis corrige ta phrase.'
        : answer.type === 'number' ? 'Vérifie ton nombre et réessaie.' : 'Relis la question et essaie une autre réponse.'
    );
  }

  return (
    <fieldset ref={controls} onKeyDown={event => {
      // Ne pas activer le raccourci de l’escale quand on vient de recevoir le retour.
      if (event.key === 'Enter' && event.target === reviewRef.current) event.stopPropagation();
    }} className={sideBySide ? 'min-w-0 space-y-3 border-t border-line pt-3 lg:border-t-0 lg:pt-0' : 'min-w-0 space-y-3 border-t border-line pt-3'}>
      <legend className="max-w-full break-words text-[1.05rem] font-semibold leading-snug text-ink">{typeset(answer.prompt)}</legend>
      {answer.type === 'pairs' && !feedback?.ok && <p className="text-sm text-ink-soft">
        Choisis une réponse dans chaque liste.
      </p>}
      {answer.type === 'number' || answer.type === 'short_text' ? (
        <div className="space-y-2" data-retry-area="">
          <RetryHint id={retryHintId} hint={retryHint} />
          <label className="block space-y-1">
            <span className="block font-medium">
              Ta réponse{answer.type === 'number' && answer.unit ? ' (avec l’unité ' + answer.unit + ')' : ''}
            </span>
            <input
              className={fieldStyle}
              inputMode={answer.type === 'number' ? 'decimal' : 'text'}
              ref={field}
              readOnly={analysis.pending}
              value={text}
              aria-invalid={review.suggestion ? ['erreur', 'incomplet'].includes(review.suggestion.status) : feedback ? !feedback.ok : undefined}
              aria-describedby={feedback ? feedbackId : retryHint ? retryHintId : undefined}
              enterKeyHint="done"
              onKeyDown={e => {
                if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  e.stopPropagation();
                  if (!e.repeat) check();
                }
              }}
              maxLength={answer.type === 'short_text' ? 240 : 150}
              onChange={e => edit(e.target.value)}
            />
          </label>
          {question && answer.type === 'short_text' && !dictation && !analysis.pending && !review.suggestion && !feedback?.ok &&
            <VoiceButton language={answerLanguage(answer.prompt,false)} label="Dicter ma réponse" fallback="write" size="md" onHeard={value => submitFree(value, true)} />}
          {answer.type === 'number' && answer.unit && (
            <Button
              ref={unitButton}
              size="sm"
              variant="secondary"
              disabled={analysis.pending || !needsUnit}
              onClick={() => {
                if (!measurement) return;
                edit(measurement[1] + (answer.unit === '°' ? '' : ' ') + answer.unit);
                field.current?.focus({ preventScroll: true });
              }}
            >
              {needsUnit && measurement?.[2] ? 'Remplacer l’unité par ' : 'Ajouter '}{answer.unit}
            </Button>
          )}
        </div>
      ) : feedback?.ok ? (
        <ol className="space-y-1.5">
          {answer.type === 'order' ? order.map((step, i) =>
            <li key={step} className="break-words"><strong>{i + 1}.</strong> {step}</li>
          ) : answer.pairs.map((p, i) =>
            <li key={p.left} className="break-words"><strong>{p.left}</strong> · {pairs[i]}</li>
          )}
        </ol>
      ) : answer.type === 'order' ? (
        <>
          <p className="text-sm text-ink-soft">Utilise les flèches pour monter ou descendre une étape.</p>
          <StepOrder order={order} retryIndex={feedback && !feedback.ok ? firstMisplaced : -1}
            onChange={next => { reorder(next); setFeedback(null); }} />
        </>
      ) : (
        answer.pairs.map((p, i) => (
          <label key={p.left} className="block min-w-0 space-y-1.5 rounded-btn border border-line bg-raised px-3 py-2.5">
            <span className="flex flex-wrap items-baseline justify-between gap-x-2">
              <span className="min-w-0 break-words font-medium text-ink">{p.left}</span>
              {pairHints[i] && <span id={feedbackId + i} className="text-sm font-semibold text-ink-soft">{pairHints[i]}</span>}
            </span>
            <span className="relative flex min-h-11 items-center gap-2 rounded-btn border border-line bg-surface px-3 py-2 focus-within:outline-2 focus-within:outline-accent">
              <span aria-hidden="true" className="min-w-0 flex-1 break-words">{pairs[i] || 'Choisir une réponse'}</span>
              <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-ink-soft" />
              <select
                aria-label={p.left}
                aria-describedby={pairHints[i] ? feedbackId + i : undefined}
                aria-invalid={pairHints[i] === 'À revoir' || undefined}
                className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                value={pairs[i] ?? ''}
                onChange={(e) => {
                  pair({ ...pairs, [i]: e.target.value });
                  setPairHints(previous => ({ ...previous, [i]: '' }));
                  setFeedback(null);
                }}
              >
                <option value="">Choisir une réponse</option>
                {options.map(s => <option key={s}>{s}</option>)}
              </select>
            </span>
          </label>
        ))
      )}
      {analysis.available && !analysis.pending && !review.suggestion && !feedback?.ok && <p className="text-sm text-ink-soft">
        Si un parent l’a autorisé, Codex lira ta réponse quand tu la vérifieras. Codex est une intelligence artificielle. N’écris pas ton nom, ton adresse ni d’autres informations personnelles.
      </p>}
      {analysis.pending ? <PendingReview skip={analysis.skip} /> : review.retryable
        ? <Button size="sm" variant="primary" onClick={() => submitFree(text, false)}>Réessayer avec Codex</Button>
        : !review.suggestion && !feedback?.ok &&
          <Button size="sm" variant="primary" onClick={check}>Vérifier ma réponse</Button>}
      {review.notice && <p ref={feedback ? undefined : reviewRef} tabIndex={-1} role="status" className="scroll-my-3 rounded-btn bg-cap-soft p-3">{review.notice}</p>}
      {review.suggestion && <div ref={reviewRef} role="status" tabIndex={-1} className="scroll-my-3 space-y-3 outline-none">
        <LessonFeedback answer={text.trim()} suggestion={review.suggestion}
          target={answer.type === 'short_text' && !dictation ? question : undefined}
          onRevised={suggestion => setReview({ suggestion })} />
        {review.suggestion.status === 'solide' && successDetail && <p>{successDetail}</p>}
        {review.suggestion.status !== 'solide' && <Button variant="secondary" size="sm" onClick={() => {
          edit(text);
          field.current?.focus({ preventScroll: true });
          requestAnimationFrame(() => focusRetry(field.current));
        }}>{review.suggestion.status === 'formulation' ? 'Je reformule' : 'Je réessaie'}</Button>}
      </div>}
      <div ref={localResult} tabIndex={feedback?.ok ? -1 : undefined} id={feedbackId} role="status" aria-atomic="true" className={feedback ? 'space-y-2 rounded-btn px-3 py-2.5 ' + (feedback.ok ? 'bg-kelp-soft' : 'bg-wax-soft') : ''}>
        {feedback && <p className="flex items-start gap-2 font-medium text-ink">
          {feedback.ok ? <Check aria-hidden="true" className="mt-0.5 size-5 shrink-0" /> : <PencilLine aria-hidden="true" className="mt-0.5 size-5 shrink-0" />}
          {feedback.message}
        </p>}
        {feedback?.ok && successDetail && <p>{successDetail}</p>}
        {question && feedback && !feedback.ok && !!text.trim() &&
          (answer.type !== 'number' || (measurement && (!answer.unit || measurement[2]))) &&
          (answer.type === 'number' || (answer.type === 'short_text' && answer.match !== 'keywords')) &&
          <details>
            <summary className="cursor-pointer font-semibold">Voir une réponse correcte</summary>
            <p className="whitespace-pre-wrap break-words">{answer.type === 'number'
              ? String(answer.value).replace('.', ',') + (answer.unit === '°' ? '' : ' ') + answer.unit : answer.accepted[0]}</p>
          </details>}
        {feedback && differences.length > 0 && (
          <ul className="list-disc space-y-1 pl-5 text-[0.92rem]">
            {differences.map((e, i) => (
              <li key={i}>
                {e.from && e.to
                  ? 'À corriger : « ' + e.from + ' » → « ' + e.to + ' »'
                  : e.from
                    ? 'Mot en trop : « ' + e.from + ' »'
                    : 'Mot oublié : « ' + e.to + ' »'}
              </li>
            ))}
          </ul>
        )}
      </div>
      {feedback?.ok && !written && <Button size="sm" variant="ghost" onClick={() => {
        resumeEditing.current = true;
        setFeedback(null);
        setPairHints({});
      }}>Modifier mes réponses</Button>}
    </fieldset>
  );
}
