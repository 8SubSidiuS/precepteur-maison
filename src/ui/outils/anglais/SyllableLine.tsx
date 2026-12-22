'use client';

/**
 * Le découpage « visuel » d'un mot ou d'une phrase en anglais : « ba·na·na ». C'est approximatif et ça se dit.
 * Les syllabes alternent deux couleurs du thème ET sont séparées par un point : la couleur seule ne suffit pas.
 */

import { useId, useMemo } from 'react';
import { splitEnglishText } from '@/engines/english/syllables';
import { useAgeUi } from '@/ui/age';
import { cn } from '@/ui/cn';
import { revealOnOpen } from '../reveal';

export function SyllableLine({ text, charIndex, onListen }: {
  text: string; charIndex: number | null; onListen?: (word: string, start: number) => void;
}) {
  const { band } = useAgeUi();
  const prefix = useId();
  const words = useMemo(() => {
    let offset = 0;
    return splitEnglishText(text).flatMap(token => {
      const start = offset;
      offset += token.text.length;
      return token.isWord ? [{ ...token, start, end: offset }] : [];
    });
  }, [text]);
  if (words.length === 0) return null;

  const Word = onListen ? 'button' : 'span';
  const line = (
    <div className="space-y-1.5">
      <p className="text-[0.85rem] text-ink-soft">Ce découpage n’est pas toujours exact.{onListen ? ' Touche un mot pour le réécouter lentement.' : ''}</p>
      <p className={cn('ecoute-mots flex flex-wrap gap-x-5 gap-y-1 font-semibold', band === 'explorateur' ? 'text-[1.8rem]' : 'text-[1.4rem]')}>
        {words.map((word, w) => (
          <Word key={`${word.text}-${w}`} type={onListen ? 'button' : undefined}
            onClick={onListen ? () => onListen(word.text, word.start) : undefined}
            aria-label={onListen ? `Réécouter ${word.text}` : undefined}
            aria-describedby={onListen ? `${prefix}-${w}` : undefined} data-mot-anglais={word.text}
            data-lu={charIndex !== null && charIndex >= word.start && charIndex < word.end || undefined}>
            <span lang="en" role="img" id={`${prefix}-${w}`} aria-label={`${word.text} : ${word.syllables.join(', ')}`}>
            {word.syllables.map((syllable, s) => (
              <span key={s} aria-hidden="true">
                {s > 0 ? <span className="text-ink-faint">·</span> : null}
                <span className={s % 2 === 0 ? 'text-cap' : 'text-hint'}>{syllable}</span>
              </span>
            ))}
            </span>
          </Word>
        ))}
      </p>
    </div>
  );

  // Pour une phrase, garder le suivi mot à mot visible pendant la lecture.
  if (onListen && words.length > 1) return line;
  return (
    <details className="child-options">
      <summary onClick={revealOnOpen}>Les syllabes</summary>
      {line}
    </details>
  );
}
