'use client';

/** Les mots courants, par thème : un seul thème à la fois. Tous ont une voix enregistrée (`scripts/audio/vocabulaire-anglais.mjs`). */

import { Volume2 } from 'lucide-react';
import { useId, useState } from 'react';
import { Button } from '@/ui/kit';
import { ListeDeMots, type KeepWords } from './ListeDeMots';
import vocabulary from './vocabulaire-catalogue';

export function MotsParTheme({ canListen, onListen, ...keep }: KeepWords & { canListen: boolean; onListen: (en: string) => void }) {
  const id = useId();
  const [title, setTitle] = useState('');
  const theme = vocabulary.themes.find((entry) => entry.title === title);
  if (!vocabulary.themes.length) return null;
  return (
    <section aria-label="Des mots par thème" className="space-y-2">
      <label htmlFor={id} className="block font-semibold text-ink">Des mots par thème</label>
      <select id={id} value={title} onChange={(event) => setTitle(event.target.value)}
        className="tap w-full max-w-sm rounded-btn border-2 border-line bg-raised px-3 text-ink focus:border-accent">
        <option value="">Choisis un thème…</option>
        {vocabulary.themes.map((entry) => <option key={entry.title} value={entry.title}>{entry.title}</option>)}
      </select>
      {theme && (
        <ListeDeMots {...keep} words={theme.words.map(({ word, fr }) => ({ en: word, fr }))}
          listen={(en) => (
            <Button variant="secondary" size="sm" icon={<Volume2 />} disabled={!canListen} aria-label={`Écouter ${en}`} onClick={() => onListen(en)}>
              Écouter
            </Button>
          )} />
      )}
    </section>
  );
}
