'use client';

/**
 * Format 2 — « Le piège du Précepteur » : une phrase d'un élève imaginaire contient une erreur.
 * L'enfant touche l'endroit exact. La phrase est découpée en segments cliquables ; si le défi
 * ne contient pas de phrase citée, les réponses deviennent des lignes de copie à inspecter.
 */

import { ScanSearch } from 'lucide-react';
import { useMemo, type CSSProperties } from 'react';
import { Card, Eyebrow, ReadAloudButton } from '@/ui/kit';
import { cn } from '@/ui/cn';
import { useChoiceHotkeys } from '../shared';
import { AnswerButton } from './AnswerButton';
import { buildTrapSentence } from './derive';
import type { FormatViewProps } from './types';
import { ReadingPassage } from '@/ui/reading/ReadingPassage';
import { ReadingText } from '@/ui/reading/ReadingText';

/** Lignes de cahier légères derrière la phrase (couleurs = jetons du thème). */
const PAPER_LINES: CSSProperties = {
  backgroundImage:
    'repeating-linear-gradient(to bottom, transparent 0, transparent calc(3.1rem - 1px), color-mix(in oklab, var(--c-cap) 22%, transparent) calc(3.1rem - 1px), color-mix(in oklab, var(--c-cap) 22%, transparent) 3.1rem)',
};

export function TrapFormat(props: FormatViewProps) {
  const { challenge, prompt, tried, locked, onAnswer } = props;
  const sentence = useMemo(() => buildTrapSentence(challenge), [challenge]);

  if (!sentence) return <TrapLines {...props} />;

  return (
    <Card tone="raised" className="space-y-5 p-5 sm:p-6">
      <div className="flex flex-col items-start gap-3 min-[400px]:flex-row">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-wax-soft text-hint">
          <ScanSearch className="size-6" aria-hidden="true" />
        </span>
        <div className="min-w-0 space-y-1">
          <Eyebrow>Inspecte la copie</Eyebrow>
          <p className="reading break-words text-[1.1rem] font-medium leading-snug text-ink">
            <ReadingPassage text={sentence.intro || prompt} label="Consigne du défi" />
          </p>
        </div>
      </div>

      <div
        role="group"
        aria-label="La phrase à inspecter : touche l’endroit de l’erreur"
        className="rounded-card border border-line bg-surface px-4 py-4 shadow-soft sm:px-6"
        style={PAPER_LINES}
      >
        <div className="flex flex-wrap items-center gap-x-2 gap-y-[0.55rem]">
          <ReadingText text={sentence.segments.map((segment) => segment.text).join(' ')}>{(render) => {
            let at = 0;
            return sentence.segments.map((segment) => {
              const start = at;
              at += segment.text.length + 1;
              const isTried = tried.has(segment.id);
              return (
                <button
                  key={segment.id}
                  type="button"
                  aria-label={`${segment.text}${isTried ? ' (pas ici)' : ''}`}
                  disabled={locked || isTried}
                  onClick={() =>
                    onAnswer({ kind: segment.isSpot ? 'right' : 'wrong' }, segment.isSpot ? undefined : [segment.id])
                  }
                  className={cn(
                    'tap cursor-pointer rounded-xl border-2 border-dashed px-3 py-1 font-display text-[1.55rem] leading-tight transition-all',
                    'hover:-translate-y-0.5 hover:border-wax hover:bg-wax-soft disabled:cursor-not-allowed',
                    isTried
                      ? 'border-hint/50 bg-hint-soft text-ink-soft'
                      : 'border-transparent text-ink'
                  )}
                >
                  {render(start, at - 1)}
                  {isTried ? <span className="sr-only"> (pas ici)</span> : null}
                </button>
              );
            });
          }}</ReadingText>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[0.95rem] text-ink-soft">Touche directement le morceau où se cache l’erreur.</p>
        <ReadAloudButton autoRead={!locked && !tried.size} text={`${sentence.intro} ${sentence.segments.map((s) => s.text).join(' ')}`} />
      </div>
    </Card>
  );
}

/** Repli : pas de phrase à découper, les réponses sont des « lignes de copie » à inspecter. */
function TrapLines({ prompt, options, tried, locked, onAnswer }: FormatViewProps) {
  useChoiceHotkeys(
    options.length,
    (index) => {
      const option = options[index];
      if (option && !tried.has(option.id)) onAnswer({ kind: 'option', optionId: option.id }, [option.id]);
    },
    !locked
  );
  return (
    <Card tone="raised" className="space-y-5 p-5 sm:p-6">
      <div className="flex flex-col items-start gap-3 min-[400px]:flex-row">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-wax-soft text-hint">
          <ScanSearch className="size-6" aria-hidden="true" />
        </span>
        <div className="min-w-0 space-y-2">
          <Eyebrow>À toi de choisir</Eyebrow>
          <p className="reading break-words text-[1.15rem] font-medium leading-snug text-ink"><ReadingPassage text={prompt} label="Consigne du défi" /></p>
          <ReadAloudButton autoRead={!locked && !tried.size} text={prompt} />
        </div>
      </div>
      <div role="group" aria-label="Les lignes à inspecter" className="grid grid-cols-1 gap-3">
        {options.map((option, index) => (
          <AnswerButton
            key={option.id}
            index={index}
            icon={<ScanSearch />}
            label={option.text}
            tried={tried.has(option.id)}
            disabled={locked}
            onClick={() => onAnswer({ kind: 'option', optionId: option.id }, [option.id])}
          >
            <ReadingText text={option.text} />
          </AnswerButton>
        ))}
      </div>
    </Card>
  );
}
