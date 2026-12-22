'use client';

import { Search, X } from 'lucide-react';
import { useId, useRef } from 'react';

export function CopySearch({ query, onChange, count }: {
  query: string;
  onChange: (value: string) => void;
  count: number;
}) {
  const id = useId();
  const field = useRef<HTMLInputElement>(null);
  const searching = Boolean(query.trim());
  return (
    <div role="search" aria-label="Copies corrigées" className="space-y-2">
      <label htmlFor={id} className="font-semibold text-ink">Rechercher une copie</label>
      <div className="flex items-center gap-2 rounded-btn border border-line bg-raised px-3 focus-within:border-accent">
        <Search aria-hidden="true" className="size-5 shrink-0 text-ink-soft" />
        <input ref={field} id={id} type="search" autoComplete="off" value={query} onChange={event => onChange(event.target.value)}
          placeholder="Titre, matière ou date" className="min-h-11 min-w-0 flex-1 bg-transparent text-ink [&::-webkit-search-cancel-button]:hidden" />
        {query && <button type="button" aria-label="Effacer la recherche" className="flex size-11 shrink-0 items-center justify-center rounded-btn text-ink-soft hover:bg-accent-soft"
          onClick={() => { onChange(''); field.current?.focus(); }}>
          <X aria-hidden="true" className="size-5" />
        </button>}
      </div>
      <p role="status" className={searching ? 'text-sm text-ink-soft' : 'sr-only'}>
        {searching && (count === 0 ? 'Aucune copie trouvée.' : count === 1 ? '1 copie trouvée' : `${count} copies trouvées`)}
      </p>
    </div>
  );
}
