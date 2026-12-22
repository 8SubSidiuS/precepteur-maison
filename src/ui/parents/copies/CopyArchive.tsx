'use client';

import { Check, ChevronRight, Files } from 'lucide-react';
import { useState } from 'react';
import type { GradedExamCopySample } from '@/engines/daily-life/exam-debriefer';
import { CopySearch } from '@/ui/copie/CopySearch';
import { copyDate, duplicateCopyNumbers, filterCopies } from '@/ui/copie/copyArchive';
import { Button, Sheet } from '@/ui/kit';

export function CopyArchive({ copies, current, onRead }: {
  copies: GradedExamCopySample[];
  current: GradedExamCopySample;
  onRead: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const sorted = [...copies].sort((a, b) => b.examDateIso.localeCompare(a.examDateIso));
  const matches = filterCopies(sorted, query);
  // Le numéro d'un doublon est celui de l'archive entière, même après filtrage.
  const numbers = duplicateCopyNumbers(sorted, copy => JSON.stringify([copy.examTitleFr, copy.subject, copyDate(copy.examDateIso)]));
  return <>
    <Button variant="secondary" size="md" icon={<Files />} aria-haspopup="dialog" onClick={() => { setQuery(''); setOpen(true); }}>
      Parcourir les {copies.length} copies
    </Button>
    <Sheet open={open} onClose={() => setOpen(false)} title="Choisir une copie" stableHeight>
      <CopySearch query={query} onChange={setQuery} count={matches.length} />
      {matches.length > 0 && <ul aria-label="Copies disponibles" className="mt-3 divide-y divide-line">
        {matches.map(copy => {
          const selected = copy.id === current.id;
          const date = copyDate(copy.examDateIso);
          const number = numbers.get(copy.id);
          return <li key={copy.id}>
            <button type="button" aria-current={selected ? 'true' : undefined}
              className="flex min-h-12 w-full items-center justify-between gap-3 rounded-btn px-2 py-3 text-left hover:bg-accent-soft aria-[current=true]:bg-accent-soft"
              onClick={() => { setOpen(false); onRead(copy.id); }}>
              <span className="min-w-0 break-words">
                <span className="block font-semibold leading-tight text-ink">{copy.examTitleFr}{number && ` (${number})`}</span>
                <span className="block text-sm text-ink-soft">{copy.subject}{date && ` · ${date}`}</span>
              </span>
              {selected ? <Check aria-hidden="true" className="size-5 shrink-0 text-accent" /> : <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-ink-soft" />}
            </button>
          </li>;
        })}
      </ul>}
    </Sheet>
  </>;
}
