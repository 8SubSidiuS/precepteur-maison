'use client';

/**
 * Le texte à lire, mot par mot, avec sa règle de lecture : la ligne en cours est mise en évidence, les autres sont
 * estompées ou cachées si la règle est active. Un clic sur un mot ramène la position sur sa ligne.
 *
 * Les couleurs viennent des jetons du thème (jour, doux, soir) : bande `accent-soft` pour la ligne, `wax` pour le
 * mot ou la phrase lus à voix haute, `cap` et `hint`/`kelp` en alternance pour les syllabes.
 */

import { forwardRef, memo, useLayoutEffect, useMemo, useRef, type CSSProperties, type MouseEvent } from 'react';
import type { ReaderText, ReaderWord } from '@/engines/french/texte';
import type { ReadingMark } from '@/engines/french/lecture';
import { cn } from '@/ui/cn';
import { FREE_TEXT } from '../shared';
import { LetterMarks, type LetterMarkSettings } from './LetterMarks';
import type { ReaderSettings } from './reglages';

/** État d'un mot par rapport à la règle de lecture. */
export type WordState = 'active' | 'dim' | 'hide' | 'plain';

interface WordProps {
  word: ReaderWord;
  state: WordState;
  /** Dans la phrase lue à voix haute (surlignage doux). */
  reading: boolean;
  /** Le mot que la voix est en train de lire. */
  current: boolean;
  /** Repères relatifs au mot et seuls réglages qui modifient ses lettres. */
  marks: ReadingMark[];
  settings: LetterMarkSettings;
  /** Premier ou dernier mot de la ligne en cours : seuls ses bords sont arrondis (la bande reste continue). */
  edge: 'start' | 'end' | 'both' | null;
}

const Word = memo(function Word({ word, state, reading, current, marks, settings, edge }: WordProps) {
  return (
    <span
      data-w={word.i}
      data-ligne={state}
      data-voix={reading || current || undefined}
      data-mot-lu={current ? 'oui' : undefined}
      className={cn(
        'cursor-pointer px-[0.12em] -mx-[0.12em] transition-[opacity,background-color] duration-150',
        state === 'active' && 'bg-accent-soft',
        edge === 'start' && 'rounded-l-[0.35em]',
        edge === 'end' && 'rounded-r-[0.35em]',
        edge === 'both' && 'rounded-[0.35em]',
        (state === 'hide' || current) && 'rounded-[0.2em]',
        state === 'dim' && 'opacity-[0.35]',
        state === 'hide' && 'select-none bg-ink/5 text-transparent',
        reading && state !== 'hide' && 'bg-wax-soft',
        current && 'bg-wax-soft underline decoration-wax decoration-[0.14em] underline-offset-[0.22em]'
      )}
    >
      {state !== 'hide' && (settings.syllabes || settings.groupes || settings.muettes)
        ? <LetterMarks text={word.text} marks={marks} settings={settings} /> : word.text}{' '}
    </span>
  );
});

/** Posée sur la ligne affichée, la règle suit aussi les changements de police et de largeur. */
function ReadingRule({ from, layout }: { from: number; layout: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const rule = ref.current;
    const page = rule?.parentElement;
    const word = page?.querySelector<HTMLElement>(`[data-w="${from}"]`);
    if (!rule || !page || !word) return;
    let mounted = true;
    const align = () => {
      if (!mounted) return;
      const box = word.getClientRects()[0];
      if (!box || !box.height) return;
      const height = Math.max(box.height, parseFloat(getComputedStyle(page).lineHeight) || 0);
      rule.style.top = `${box.top - page.getBoundingClientRect().top - (height - box.height) / 2}px`;
      rule.style.height = `${height}px`;
      rule.dataset.mesuree = 'true';
    };
    align();
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(align) : null;
    observer?.observe(page);
    document.fonts?.ready.then(align);
    return () => { mounted = false; observer?.disconnect(); };
  }, [from, layout]);
  return <span ref={ref} className="lecture-regle" aria-hidden="true" />;
}

export interface ReaderPageProps {
  text: ReaderText;
  /** Premier et dernier mot de la ligne en cours. */
  activeFrom: number;
  activeTo: number;
  settings: ReaderSettings;
  marks: ReadingMark[];
  /** Mots de la phrase lue, si la voix lit une phrase entière (affichés en entier, surlignés doucement). */
  readingRange: { from: number; to: number } | null;
  /** Le mot lu à voix haute en ce moment. */
  currentWord: number | null;
  fontScale: number;
  lineHeight: number;
  maxWidth: string;
  letterSpacing?: string;
  onPickWord: (wordIndex: number) => void;
}

export const ReaderPage = forwardRef<HTMLDivElement, ReaderPageProps>(function ReaderPage(
  { text, activeFrom, activeTo, settings, marks, readingRange, currentWord, fontScale, lineHeight, maxWidth, letterSpacing, onPickWord },
  ref
) {
  const { syllabes, groupes, groupesCibles, muettes, styleMuettes, palette } = settings;
  const letterSettings = useMemo(() => ({ syllabes, groupes, groupesCibles, muettes, styleMuettes, palette }),
    [syllabes, groupes, groupesCibles, muettes, styleMuettes, palette]);
  const wordMarks = useMemo(() => {
    let index = 0;
    return text.words.map((word) => {
      const found: ReadingMark[] = [];
      while (index < marks.length && marks[index].start < word.end) {
        const mark = marks[index++];
        if (mark.start >= word.start && mark.end <= word.end) found.push({ ...mark, start: mark.start - word.start, end: mark.end - word.start });
      }
      return found;
    });
  }, [marks, text]);

  const paragraphs = useMemo(() => {
    const out: ReaderWord[][] = [];
    text.words.forEach((word) => {
      (out[word.paragraph] ??= []).push(word);
    });
    return out;
  }, [text]);

  const style: CSSProperties = {
    fontSize: `${fontScale}rem`,
    lineHeight,
    maxWidth,
    letterSpacing,
  };

  const onClick = (event: MouseEvent<HTMLDivElement>) => {
    const target = (event.target as HTMLElement).closest<HTMLElement>('[data-w]');
    if (target) onPickWord(Number(target.dataset.w));
  };

  return (
    <div
      ref={ref}
      tabIndex={0}
      role="group"
      aria-label="Ton texte. Flèche bas ou espace : ligne suivante. Flèche haut : ligne précédente."
      onClick={onClick}
      className={cn('lecture-page reading relative w-full rounded-card px-1 py-2 text-ink outline-none focus-visible:outline-accent', FREE_TEXT)}
      style={style}
    >
      {settings.regle && <ReadingRule from={activeFrom} layout={`${fontScale}|${lineHeight}|${maxWidth}|${letterSpacing}|${text.words.length}`} />}
      {paragraphs.map((words, p) => (
        <p key={p} className="mb-[0.8em] last:mb-0">
          {words.map((word) => {
            const inActive = word.i >= activeFrom && word.i <= activeTo;
            const inReading = readingRange !== null && word.i >= readingRange.from && word.i <= readingRange.to;
            const state: WordState = !settings.regle ? 'plain' : inActive || inReading ? 'active' : settings.mode === 'cacher' ? 'hide' : 'dim';
            const edge =
              word.i === activeFrom && word.i === activeTo
                ? 'both'
                : word.i === activeFrom
                  ? 'start'
                  : word.i === activeTo
                    ? 'end'
                    : null;
            return (
              <Word
                key={word.i}
                word={word}
                state={state}
                reading={inReading}
                current={currentWord === word.i}
                marks={wordMarks[word.i]}
                settings={letterSettings}
                edge={settings.regle ? edge : null}
              />
            );
          })}
        </p>
      ))}
    </div>
  );
});
