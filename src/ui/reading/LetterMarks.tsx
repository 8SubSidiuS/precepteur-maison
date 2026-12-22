import type { ReadingMark } from '@/engines/french/lecture';
import { normalizedOffsets } from '@/engines/french/normalisation';
import { syllabifyText } from '@/engines/french/syllabes';
import { cn } from '@/ui/cn';
import { useMemo } from 'react';
import type { ReaderSettings } from './settings';

export interface Syllable { start: number; end: number; index: number }
export type LetterMarkSettings = Pick<ReaderSettings, 'syllabes' | 'groupes' | 'groupesCibles' | 'muettes' | 'styleMuettes' | 'palette'>;

/** Un seul découpage de la source, réutilisé par tous ses fragments et pendant le suivi vocal. */
export function syllableMarks(text: string): Syllable[] {
  const syllables: Syllable[] = [];
  const { normalized, offsets } = normalizedOffsets(text);
  let at = 0;
  for (const token of syllabifyText(normalized)) {
    token.syllables.forEach((syllable, index) => {
      const end = at + syllable.length;
      if (token.isWord) syllables.push({ start: offsets[at], end: offsets[end], index });
      at = end;
    });
  }
  return syllables;
}

/** Les couches partagent les mêmes caractères : aucun texte caché, remplacement ou doublon pour la voix. */
export function LetterMarks({ text, marks, settings, range, preserveColor = false, syllables: prepared }: {
  text: string;
  marks: readonly ReadingMark[];
  settings: LetterMarkSettings;
  /** Rend un morceau sans perdre les syllabes ni le contexte phonologique de la phrase entière. */
  range?: { start: number; end: number };
  preserveColor?: boolean;
  syllables?: readonly Syllable[];
}) {
  const from = range?.start ?? 0;
  const to = range?.end ?? text.length;
  const sourceSyllables = useMemo(() => settings.syllabes ? prepared ?? syllableMarks(text) : [], [prepared, text, settings.syllabes]);
  const syllables = sourceSyllables.filter((syllable) => syllable.end > from && syllable.start < to);

  // Sections et syllabes sont ordonnées : un curseur partagé visite chaque borne une seule fois.
  let syllableIndex = 0;
  const content = (start: number, end: number, muted: boolean) => {
    while (syllables[syllableIndex]?.end <= start) syllableIndex++;
    const fragments = [];
    for (let at = start; at < end;) {
      const next = syllables[syllableIndex];
      const syllable = next && next.start <= at ? next : undefined;
      const to = Math.min(end, syllable?.end ?? next?.start ?? end);
      fragments.push(<span key={at} data-syllabe={syllable ? syllable.index % 2 : undefined}
        className={syllable && !muted && !preserveColor ? (syllable.index % 2 === 0 ? 'text-cap' : settings.palette === 'bleu-vert' ? 'text-kelp' : 'text-hint') : undefined}>
        {text.slice(at, to)}
      </span>);
      at = to;
      if (next && at >= next.end) syllableIndex++;
    }
    return fragments;
  };

  const visible = marks.filter((mark) => mark.kind === 'muette' ? settings.muettes : settings.groupes && (settings.groupesCibles === 'tous' || mark.family === settings.groupesCibles))
    .filter((mark) => mark.kind === 'muette' ? mark.end > from && mark.start < to : mark.start >= from && mark.end <= to)
    .map((mark) => ({ ...mark, start: Math.max(from, mark.start), end: Math.min(to, mark.end) }));
  const sections: Array<{ start: number; end: number; mark?: ReadingMark }> = [];
  let at = from;
  for (const mark of visible) {
    if (mark.start > at) sections.push({ start: at, end: mark.start });
    sections.push({ start: mark.start, end: mark.end, mark });
    at = mark.end;
  }
  if (at < to) sections.push({ start: at, end: to });
  return <>{sections.map(({ start, end, mark }) => (
    <span key={start} data-groupe={mark?.kind === 'groupe' ? text.slice(start, end) : undefined}
      data-muette={mark?.kind === 'muette' ? 'oui' : undefined}
      className={cn(
        mark?.kind === 'groupe' && cn('underline decoration-[0.07em] underline-offset-[0.15em]', preserveColor ? 'decoration-current' : 'decoration-cap'),
        mark?.kind === 'muette' && (settings.styleMuettes === 'discretes' && !preserveColor ? 'text-ink-faint' : 'underline decoration-dotted decoration-current underline-offset-[0.2em]')
      )}>
      {content(start, end, mark?.kind === 'muette' && settings.styleMuettes === 'discretes')}
    </span>
  ))}</>;
}
