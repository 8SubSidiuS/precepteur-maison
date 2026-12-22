'use client';

/**
 * Texte surligné : verbes d'action en gras (soulignés de la couleur préférée), données en « fluo »
 * (`bg-wax-soft`). Peut afficher un mot « suivi » (lecture mot à mot) et des ciseaux aux endroits
 * où la consigne a été coupée (palier 1).
 */

import { Scissors } from 'lucide-react';
import { Fragment, useMemo } from 'react';
import { cn } from '@/ui/cn';
import { ReadingText, type RenderReadingRange } from '@/ui/reading/ReadingText';
import { useReadingSettings } from '@/ui/reading/useReadingSettings';
import { buildSegments, type Segment } from './text';

// La lecture mot à mot ne doit pas scinder la pastille « 25 m » en deux
// ni ajouter des marges qui feraient changer la consigne de ligne.
function renderSegment({ start, end }: Segment, active: { start: number; end: number } | null, render: RenderReadingRange) {
  if (!active || active.end <= start || active.start >= end) return render(start, end);
  const from = Math.max(start, active.start);
  const to = Math.min(end, active.end);
  return <>
    {from > start && render(start, from)}
    <span className="rounded-md bg-accent text-on-accent">{render(from, to, { preserveColor: true })}</span>
    {to < end && render(to, end)}
  </>;
}

export function HighlightedText({
  text,
  verbs,
  data,
  active = null,
  boldData = false,
  showCuts = false,
  preserveData = false,
  className,
}: {
  text: string;
  verbs: string[];
  data: string[];
  active?: { start: number; end: number } | null;
  boldData?: boolean;
  showCuts?: boolean;
  /** Les données d’un cours importé gardent leur casse et leurs parenthèses. */
  preserveData?: boolean;
  className?: string;
}) {
  const [settings] = useReadingSettings();
  const followed = settings.suiviVoix ? active : null;
  const { segments } = useMemo(
    () => buildSegments(text, verbs, data, preserveData),
    [text, verbs, data, preserveData]
  );

  return (
    <span className={className}>
      <ReadingText text={text}>{(render) => segments.map((piece, index) => (
        <Fragment key={index}>
          {showCuts && piece.role === 'verb' ? (
            <span
              className="mx-1 inline-flex translate-y-0.5 items-center gap-0.5 rounded-chip bg-accent-soft px-1.5 py-0.5 text-[0.7em] font-semibold text-accent-deep"
              role="img"
              aria-label="Coupure"
            >
              <Scissors className="size-[1.1em]" aria-hidden="true" />
            </span>
          ) : null}
          <span
            className={cn(
              piece.role === 'verb' && 'font-bold underline decoration-accent decoration-[3px] underline-offset-[5px]',
              piece.role === 'data' && cn('rounded-md bg-wax-soft px-1 box-decoration-clone', boldData ? 'font-bold' : 'font-semibold'),
              // Laisser les données longues et les retours à la ligne du document intacts.
              piece.role === 'data' && piece.text.length <= 16 && /\d[ \u00a0\u202f]/u.test(piece.text) &&
                !/[\r\n]/u.test(piece.text) && 'inline-block max-w-full'
            )}
          >
            {renderSegment(piece, followed, render)}
          </span>
        </Fragment>
      ))}</ReadingText>
    </span>
  );
}
