'use client';

/**
 * Format 3 — « Le secret d'ouvreuse » : l'enfant souffle à sa meilleure amie les 2 mots-clés
 * qu'il faut retenir. Il les choisit parmi quelques mots, ou les dit à voix haute (dictée).
 * Visuel : un billet à deux cases, comme un ticket de cinéma.
 */

import { Ear, Mic, Square } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Button, Card, Eyebrow, ReadAloudButton } from '@/ui/kit';
import { SpokenAnswerReview } from '@/ui/kit/SpokenAnswerReview';
import { useAgeUi } from '@/ui/age';
import { cn } from '@/ui/cn';
import { dictationErrorLine, useChoiceHotkeys, useDictationCommit } from '../shared';
import { AnswerButton } from './AnswerButton';
import { buildKeywordChips } from './derive';
import type { FormatViewProps } from './types';
import { ReadingPassage } from '@/ui/reading/ReadingPassage';
import { ReadingText } from '@/ui/reading/ReadingText';

export function SecretFormat({ challenge, prompt, options, tried, locked, onAnswer }: FormatViewProps) {
  const { maxChoices } = useAgeUi();
  const chips = useMemo(() => buildKeywordChips(challenge, maxChoices), [challenge, maxChoices]);
  const [picked, setPicked] = useState<string[]>([]);
  const validateRef = useRef<HTMLButtonElement>(null);

  const [draft, setDraft] = useState('');
  const dictation = useDictationCommit(setDraft, { commitOnRestart: false });

  // Si les deux mots sont validés au clic pendant la dictée, son brouillon ne
  // doit pas réapparaître à l'essai suivant après la pause.
  const { takePending } = dictation;
  useEffect(() => {
    if (!locked) return;
    takePending();
    setDraft('');
  }, [locked, takePending]);

  const toggleChip = (id: string) => {
    if (locked) return;
    setPicked((current) => {
      if (current.includes(id)) return current.filter((c) => c !== id);
      return current.length >= 2 ? [current[1], id] : [...current, id];
    });
  };

  // Deux mots choisis : le focus passe sur « Je souffle mon secret », Entrée valide.
  useEffect(() => {
    if (picked.length === 2) validateRef.current?.focus();
  }, [picked]);

  useChoiceHotkeys(
    chips ? chips.length : options.length,
    (index) => {
      if (chips) {
        const chip = chips[index];
        if (chip && !tried.has(chip.id)) toggleChip(chip.id);
      } else {
        const option = options[index];
        if (option && !tried.has(option.id)) onAnswer({ kind: 'option', optionId: option.id }, [option.id]);
      }
    },
    !locked
  );

  const validate = () => {
    if (!chips || picked.length < 2) return;
    const chosen = picked.map((id) => chips.find((c) => c.id === id)).filter((c) => c !== undefined);
    const allKeywords = chosen.every((c) => c.isKeyword);
    if (allKeywords) {
      onAnswer({ kind: 'speech', selectedWords:true, transcript: chosen.map((c) => c.spoken).join(' ') });
    } else {
      onAnswer({ kind: 'wrong' }, chosen.filter((c) => !c.isKeyword).map((c) => c.id));
      setPicked([]);
    }
  };

  return (
    <Card tone="lilac" className="space-y-5 p-5 sm:p-6">
      <div className="flex flex-col items-start gap-3 min-[400px]:flex-row">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-raised text-lilac shadow-soft">
          <Ear className="size-6" aria-hidden="true" />
        </span>
        <div className="min-w-0 space-y-2">
          <Eyebrow>{chips ? 'Choisis 2 mots-clés' : 'Choisis une réponse'}</Eyebrow>
          <p className="reading break-words text-[1.15rem] font-medium leading-snug text-ink"><ReadingPassage text={prompt} label="Consigne du défi" /></p>
          <ReadAloudButton autoRead={!locked && !tried.size} text={prompt} />
        </div>
      </div>

      {chips ? (
        <>
          {/* Le billet : deux cases à remplir. */}
          <div
            aria-live="polite"
            className="grid grid-cols-2 gap-0 overflow-hidden rounded-card border-2 border-dashed border-lilac/50 bg-raised"
          >
            {[0, 1].map((slot) => {
              const chip = chips.find((c) => c.id === picked[slot]);
              return (
                <button
                  key={slot}
                  type="button"
                  disabled={!chip || locked}
                  onClick={() => chip && toggleChip(chip.id)}
                  aria-label={chip ? `Retirer le mot ${chip.text}` : `Mot ${slot + 1} : vide`}
                  className={cn(
                    'tap flex min-h-16 items-center justify-center px-3 font-display text-[1.35rem] transition-colors',
                    slot === 0 && 'border-r-2 border-dashed border-lilac/40',
                    chip ? 'cursor-pointer text-ink hover:bg-lilac-soft' : 'cursor-default text-ink-faint'
                  )}
                >
                  {chip ? <ReadingText text={chip.text} /> : `mot ${slot + 1}`}
                </button>
              );
            })}
          </div>

          <div role="group" aria-label="Les mots à choisir" className="flex flex-wrap gap-2.5">
            {chips.map((chip, index) => {
              const isPicked = picked.includes(chip.id);
              const isTried = tried.has(chip.id);
              return (
                <button
                  key={chip.id}
                  type="button"
                  aria-label={chip.text}
                  aria-pressed={isPicked}
                  disabled={locked || isTried}
                  onClick={() => toggleChip(chip.id)}
                  className={cn(
                    'tap inline-flex cursor-pointer items-center gap-2 rounded-chip border-2 px-5 text-[1.1rem] font-semibold transition-colors',
                    'disabled:cursor-not-allowed',
                    isTried
                      ? 'border-hint/40 bg-hint-soft text-ink-soft'
                      : isPicked
                        ? 'border-lilac bg-raised text-ink ring-2 ring-lilac/40'
                        : 'border-line bg-raised text-ink hover:border-lilac'
                  )}
                >
                  <ReadingText text={chip.text} />
                  {!isTried ? <span className="hidden text-[0.72rem] font-medium text-ink-faint sm:inline">{index + 1}</span> : null}
                </button>
              );
            })}
          </div>
        </>
      ) : (
        <div role="group" aria-label="Les réponses possibles" className="grid grid-cols-1 gap-3">
          {options.map((option, index) => (
            <AnswerButton
              key={option.id}
              index={index}
              icon={<Ear />}
              label={option.text}
              tone="lilac"
              tried={tried.has(option.id)}
              disabled={locked}
              onClick={() => onAnswer({ kind: 'option', optionId: option.id }, [option.id])}
            >
              <ReadingText text={option.text} />
            </AnswerButton>
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        {chips ? (
          <Button
            ref={validateRef}
            variant="primary"
            size="lg"
            disabled={locked || picked.length < 2}
            onClick={validate}
            // « Entrée » n'est affiché que si le bouton répond : jamais sur un bouton grisé.
            hint={locked || picked.length < 2 ? undefined : 'Entrée'}
          >
            Valider mes 2 mots
          </Button>
        ) : null}
        {dictation.supported ? (
          <Button
            variant="secondary"
            size="lg"
            disabled={locked}
            icon={dictation.listening ? <Square /> : <Mic />}
            onClick={dictation.toggle}
          >
            {dictation.listening ? 'J’ai fini de parler' : 'Je le dis à voix haute'}
          </Button>
        ) : null}
      </div>

      {draft && !locked ? (
        <SpokenAnswerReview
          text={draft}
          onClose={() => setDraft('')}
          onRetry={dictation.toggle}
          onConfirm={(transcript) => onAnswer({ kind: 'speech', transcript })}
        />
      ) : null}
      {dictation.listening ? (
        <p role="status" className="rounded-btn bg-raised px-4 py-3 text-[0.98rem] text-ink-soft">
          Je t’écoute… <span className="font-medium text-ink">{dictation.transcript}</span>
        </p>
      ) : null}
      {dictation.error ? (
        <p role="status" className="text-[0.92rem] text-hint">
          {dictationErrorLine(dictation.error, 'choose')}
        </p>
      ) : null}
      {dictation.heardNothing ? (
        <p role="status" className="text-[0.92rem] text-hint">
          Je n’ai rien entendu. Réessaie, ou choisis tes mots.
        </p>
      ) : null}
    </Card>
  );
}
