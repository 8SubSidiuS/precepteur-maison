import { Fragment, type ReactNode } from 'react';
import { englishPronunciationSpans } from '@/shared/agent/pronunciation-context';
import { cn } from '@/ui/cn';

type Range = { start: number; end: number };
type Keyword = { text: string; keyword: boolean };

export function summaryPronunciation(text: string, words: readonly string[]) {
  const matches = words.flatMap(word => {
    const spans = englishPronunciationSpans(text, word);
    return spans.length ? [{ word, spans }] : [];
  });
  return {
    words: matches.map(match => match.word),
    spans: matches.flatMap(match => match.spans),
  };
}

/** Compose les repères sans répéter le texte à l’intersection de deux extraits. */
export function SummaryWithPronunciation({ text, pronunciation, keywords = [], render = (start, end) => text.slice(start, end) }: {
  text: string;
  pronunciation: readonly Range[];
  keywords?: readonly Keyword[];
  render?: (start: number, end: number) => ReactNode;
}) {
  const focusWords: Range[] = [];
  let offset = 0;
  for (const keyword of keywords) {
    const end = offset + keyword.text.length;
    if (keyword.keyword) focusWords.push({ start: offset, end });
    offset = end;
  }
  const cuts = [...new Set([0, text.length, ...[...focusWords, ...pronunciation].flatMap(({ start, end }) => [start, end])])]
    .sort((a, b) => a - b);
  return cuts.slice(0, -1).map((start, i) => {
    const end = cuts[i + 1];
    const isFocus = focusWords.some(range => start >= range.start && end <= range.end);
    const canListen = pronunciation.some(range => start >= range.start && end <= range.end);
    return isFocus || canListen ? (
      <mark key={start} lang={canListen ? 'en' : undefined} data-pronunciation={canListen || undefined}
        className={cn('text-ink', isFocus ? 'bg-wax-soft font-semibold' : 'bg-accent-soft',
          canListen && 'underline decoration-accent underline-offset-4')}>
        {render(start, end)}
      </mark>
    ) : <Fragment key={start}>{render(start, end)}</Fragment>;
  });
}
