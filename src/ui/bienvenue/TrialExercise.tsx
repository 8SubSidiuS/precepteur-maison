'use client';

import { useLayoutEffect, useId, useRef, useState } from 'react';
import { TRIAL_LABELS, type TrialLevel, type TrialOutcome, type TrialSkill } from '@/engines/learning/welcome-trials';
import { Button, ReadAloudButton } from '@/ui/kit';
import { StatementNumberCues } from '@/ui/mission/StatementNumberCues';
import { trialFeedbackSpeech, trialItem, trialQuestionSpeech } from './trialItems';

export function TrialExercise({ skill, level, review = false, onAnswered, onSave }: {
  skill: TrialSkill;
  level: TrialLevel;
  review?: boolean;
  onAnswered?: () => void;
  onSave: (outcome: TrialOutcome, useCue: boolean) => void;
}) {
  const item = trialItem(skill, level, review);
  const [hint, setHint] = useState(false);
  const [tried, setTried] = useState('');
  const [selected, setSelected] = useState('');
  const [outcome, setOutcome] = useState<TrialOutcome | null>(null);
  const group = useId();
  const feedbackRef = useRef<HTMLParagraphElement>(null);
  useLayoutEffect(() => {
    const feedback = feedbackRef.current;
    if (!feedback) return;
    // Le navigateur peut garder la position du bouton qui vient de disparaître.
    // Lire l’indice avant les choix, et la solution avant les réglages, même dans une feuille.
    feedback.focus({ preventScroll: true });
    feedback.scrollIntoView?.({ block: 'start', behavior: 'instant' });
  }, [hint, tried, outcome]);

  function check() {
    if (!selected || selected === tried || outcome) return;
    if (selected !== item.answer && !tried) {
      setTried(selected);
      setHint(true);
      return;
    }
    setOutcome(selected !== item.answer ? 'shown' : hint ? 'withCue' : 'first');
    onAnswered?.();
  }

  if (outcome) {
    const feedback = trialFeedbackSpeech(item, outcome === 'shown');
    return (
      <div className="space-y-4 rounded-card border border-line bg-raised p-4">
        <div className="space-y-2">
          <p ref={feedbackRef} tabIndex={-1} role="status" className="reading scroll-mt-5">
            {outcome === 'shown' && <strong className="block text-lg">La réponse était « {skill === 'length' ? <span className="whitespace-nowrap">{item.answer}</span> : item.answer} ».</strong>}
            {feedback}
          </p>
          <ReadAloudButton text={feedback} about="l’explication" />
        </div>
        {skill === 'length' && hint && <StatementNumberCues text={item.text} compact />}
        {(hint || review) ? (
          <div className="space-y-3 border-t border-line pt-4">
            <p className="font-semibold">Veux-tu cette aide pour tes devoirs ?</p>
            <p>{TRIAL_LABELS[skill].cue}</p>
            <div className="flex flex-wrap gap-3">
              <Button onClick={() => onSave(outcome, true)}>Garder cette aide</Button>
              <Button variant="secondary" onClick={() => onSave(outcome, false)}>Continuer sans cette aide</Button>
            </div>
            <p className="text-sm text-ink-soft">Tu peux changer d’avis dans « Mon confort ».</p>
          </div>
        ) : <Button onClick={() => onSave(outcome, false)}>Continuer</Button>}
      </div>
    );
  }

  return (
    <div className="space-y-4 rounded-card border border-line bg-raised p-4">
      <p className="reading text-lg">{item.text}</p>
      <fieldset className="space-y-2">
        <legend className="mb-2 font-semibold">{item.question}</legend>
        {hint && <div className="space-y-2 rounded-btn bg-accent-soft p-3">
          <p ref={feedbackRef} tabIndex={-1} role="status" className="scroll-mt-20">
            {tried && <strong className="block">{selected === tried ? 'Essaie un autre choix.' : 'Tu peux vérifier ton choix.'}</strong>}
            {item.hint}
          </p>
          <ReadAloudButton text={item.hint} about="l’indice" />
          {skill === 'length' && <StatementNumberCues text={item.text} compact />}
        </div>}
        {item.choices.map(choice => (
          <label key={choice} className="tap flex min-h-12 cursor-pointer items-center gap-3 rounded-btn border border-line px-4 py-2">
            <input type="radio" name={group} checked={selected === choice} onChange={() => setSelected(choice)} className="size-5 shrink-0 accent-[var(--c-focus,var(--c-accent))]" />
            {choice}
          </label>
        ))}
      </fieldset>
      <ReadAloudButton text={trialQuestionSpeech(item)} about="la question et les choix" />
      <div className="flex flex-wrap gap-3">
        <Button disabled={!selected || selected === tried} onClick={check}>Vérifier mon choix</Button>
        {!hint && <Button variant="secondary" onClick={() => setHint(true)}>Un indice</Button>}
      </div>
      <p className="text-sm text-ink-soft">Tes parents pourront voir si tu as trouvé la réponse, si tu as utilisé l’indice et quelle aide tu as choisie.</p>
    </div>
  );
}
