'use client';

import { Fragment, useMemo, useSyncExternalStore, type ReactNode } from 'react';
import { LetterMarks, syllableMarks } from './LetterMarks';
import { getServerSpokenWord, getSpokenWord, spokenRange, subscribeSpokenWord } from './spokenWord';
import { useReadingMarks } from './useReadingMarks';
import { useReadingSettings } from './useReadingSettings';

export type RenderReadingRange = (start: number, end: number, options?: { preserveColor?: boolean }) => ReactNode;

/**
 * Les repères sont calculés sur la phrase entière, puis projetés dans les morceaux riches.
 * Cela garde les liaisons, les surlignages pédagogiques et les mots cachés sous le contrôle de l'exercice.
 */
export function ReadingText({ text, children, lang = 'fr', part = false }: {
  text: string;
  children?: (render: RenderReadingRange) => ReactNode;
  lang?: string;
  part?: boolean;
}) {
  const [settings] = useReadingSettings();
  const french = /^fr(?:-|$)/i.test(lang);
  const phonetics = useReadingMarks(text, french && (settings.groupes || settings.muettes));
  const spoken = useSyncExternalStore(subscribeSpokenWord, () => {
    const word = settings.suiviVoix ? getSpokenWord() : null;
    return spokenRange(word, text, part) ? word : null;
  }, getServerSpokenWord);
  const followed = spokenRange(spoken, text, part);
  const annotated = french && (settings.syllabes || settings.groupes || settings.muettes);
  const syllables = useMemo(() => french && settings.syllabes ? syllableMarks(text) : [], [french, settings.syllabes, text]);

  const render: RenderReadingRange = (start, end, options) => {
    const cuts = [...new Set([start, end, ...[followed?.start, followed?.end].filter((n): n is number => n !== undefined && n > start && n < end)])].sort((a, b) => a - b);
    return cuts.slice(0, -1).map((from, i) => {
      const to = cuts[i + 1];
      const active = followed && from >= followed.start && to <= followed.end;
      const content = annotated ? <LetterMarks text={text} marks={phonetics.marks} settings={settings}
        range={{ start: from, end: to }} preserveColor={options?.preserveColor} syllables={syllables} /> : text.slice(from, to);
      return active ? <span key={from} data-reading-spoken="true" className={options?.preserveColor ? undefined : 'rounded-sm bg-wax-soft underline decoration-wax underline-offset-4'}>{content}</span>
        : <Fragment key={from}>{content}</Fragment>;
    });
  };

  return <>{children ? children(render) : render(0, text.length)}</>;
}
