'use client';

import { Check, ChevronDown, ChevronUp } from 'lucide-react';
import { useState } from 'react';
import { cn } from '@/ui/cn';
import { Button, Card, Chip, ReadAloudButton } from '@/ui/kit';
import type { DefiSpec } from './defis-spec';

export function DefiPanel({
  defi,
  done,
  solved,
  move,
  onSetRadius,
}: {
  defi: DefiSpec;
  /** Nombre d'étapes déjà faites. */
  done: number;
  /** Le défi est déjà réussi (garde la coche, même si l'enfant continue de tracer). */
  solved: boolean;
  move: string;
  onSetRadius?: () => void;
}) {
  const [all, setAll] = useState(false);
  const total = defi.steps.length;
  const ready = done >= total;
  return (
    <Card tone="sea" className="space-y-2 px-3 py-2 outline-none focus-visible:ring-4 focus-visible:ring-accent/40"
      as="section" aria-label={`Défi du permis : ${defi.title}`} data-tool-practice="" data-defi-panel="" tabIndex={-1}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <p className="reading min-w-0 flex-1 basis-64 text-ink">{defi.prompt}</p>
        <ReadAloudButton text={defi.prompt} />
        {solved && <Chip tone="kelp" icon={<Check />}>Défi réussi</Chip>}
        <Button variant="ghost" size="sm" icon={all ? <ChevronUp /> : <ChevronDown />} aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? 'Masquer les étapes' : 'Voir toutes les étapes'}
        </Button>
      </div>
      {!solved && (
        <div className="flex min-h-[3.6em] flex-col items-start gap-1 @[32rem]/feuille:flex-row @[32rem]/feuille:items-center @[32rem]/feuille:gap-3 rounded-btn bg-raised px-3 py-1.5 leading-snug text-ink ring-1 ring-accent" aria-live="polite" aria-atomic="true">
          <span className="max-w-full shrink-0 text-[0.86rem] font-semibold text-accent-deep">
            {ready ? 'Dernier geste' : `Étape ${done + 1} sur ${total}`}
          </span>
          <span className="min-w-0 font-semibold">{move}</span>
          {onSetRadius && (
            <button type="button" className="tap font-semibold text-accent-deep underline @[42rem]/feuille:hidden"
              onClick={onSetRadius}>Aller au réglage</button>
          )}
        </div>
      )}
      {all ? (
        <ol className="space-y-1.5" aria-label="Les étapes du défi">
          {defi.steps.map((label, i) => {
            const isDone = i < done || solved;
            return (
              <li key={label} className={cn('flex items-start gap-2.5 px-1 text-[0.95rem] leading-snug', isDone ? 'text-ink-soft' : 'text-ink')}>
                <span className="mt-0.5 shrink-0 [&>svg]:size-[1.1em]" aria-hidden="true">
                  {isDone ? <Check className="text-kelp" /> : <span className="inline-block size-[1.1em] rounded-full border-2 border-line" />}
                </span>
                <span>{label}</span>
              </li>
            );
          })}
        </ol>
      ) : null}
    </Card>
  );
}
