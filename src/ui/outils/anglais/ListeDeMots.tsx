'use client';

/** Une liste de mots à garder : le mot, son sens, son bouton d'écoute et « Garder ». */

import { Check, Plus } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button } from '@/ui/kit';
import { sameWord, type MotAnglais } from './etat';

export interface KeepWords {
  saved: readonly MotAnglais[];
  full: boolean;
  onKeep: (en: string, fr: string) => void;
}

export function ListeDeMots({ words, listen, saved, full, onKeep }: KeepWords & {
  words: readonly { en: string; fr: string }[];
  listen: (en: string) => ReactNode;
}) {
  return (
    <ul className="divide-y divide-line">
      {words.map(({ en, fr }) => {
        const kept = saved.some((word) => sameWord(word.en, en));
        return (
          <li key={en} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-2">
            <p className="min-w-0 flex-1 basis-32 text-ink">
              <strong lang="en">{en}</strong><span className="block text-ink-soft">{fr}</span>
            </p>
            {listen(en)}
            <Button variant="ghost" size="sm" icon={kept ? <Check /> : <Plus />} aria-disabled={kept || full || undefined}
              onClick={() => { if (!kept && !full) onKeep(en, fr); }}
              aria-label={kept ? `${en} est dans tes mots` : `Garder ${en} dans mes mots`}>
              {kept ? 'Gardé' : 'Garder'}
            </Button>
          </li>
        );
      })}
    </ul>
  );
}
