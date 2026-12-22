'use client';

import Link from 'next/link';
import { ChevronRight, Search, Telescope, X } from 'lucide-react';
import { useEffect, useId, useRef } from 'react';
import { QuestionPainting } from '@/ui/cosmos/QuestionPainting';
import { isSkyQuestion } from '@/ui/cosmos/questionCatalogue';
import { PLANET_IDS } from '@/engines/cosmos/labs/planets';
import { useAgeUi } from '@/ui/age';
import { WorkshopPainting } from './WorkshopHeader';
import { ToolLink } from './ToolLink';
import { findTools, meaningfulWords } from './findTools';
import { findSkyPlaces, forgetSkyReturn, readSkyReturn, rememberSkyResult, searchable, skySearchFragment } from './skySearch';

export function ToolFinder({
  query,
  onChange,
  grade,
  age,
}: {
  query: string;
  onChange: (next: string) => void;
  grade: string | null | undefined;
  age: number | null;
}) {
  const id = useId();
  const field = useRef<HTMLInputElement>(null);
  const { band } = useAgeUi();
  const terms = searchable(query).split(/\s+/u).filter(Boolean);
  const searching = query.trim().length > 0;
  const results = findTools(meaningfulWords(terms), grade, age);
  const skyPlaces = searching ? findSkyPlaces(terms) : [];
  const pendingFocus = useRef<string | null>(null);
  useEffect(() => {
    if (window.location.hash !== skySearchFragment) return;
    const result = readSkyReturn();
    if (result) {
      pendingFocus.current = result.id;
      onChange(result.query);
    } else {
      field.current?.focus();
    }
  }, [onChange]);
  useEffect(() => {
    if (!pendingFocus.current || !query) return;
    const result = document.getElementById(`ciel-${pendingFocus.current}`);
    (result ?? field.current)?.focus();
    pendingFocus.current = null;
  }, [query]);
  function change(value: string) {
    if (window.location.hash === skySearchFragment) forgetSkyReturn();
    onChange(value);
  }
  const clear = () => {
    change('');
    field.current?.focus();
  };
  let status = '';
  if (skyPlaces.length) {
    const total = skyPlaces.length + results.length;
    status = total === 1 ? '1 résultat trouvé' : `${total} résultats trouvés`;
  } else if (searching) {
    status =
      results.length === 0
        ? 'Aucun outil trouvé. Essaie un autre mot ou efface ta recherche.'
        : results.length === 1
          ? '1 outil trouvé'
          : `${results.length} outils trouvés`;
  }

  return (
    <>
      <div role="search" aria-label="Boîte à outils" className="outils-recherche">
        <label htmlFor={id} className="sr-only">
          Trouver un outil
        </label>
        <div className="tap flex min-w-0 items-center gap-2 rounded-btn border border-line bg-raised px-3 focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/40">
          <Search aria-hidden="true" className="size-4 shrink-0 text-ink-soft" />
          <input
            id={id}
            ref={field}
            type="search"
            value={query}
            placeholder="Chercher un outil…"
            autoComplete="off"
            onChange={(event) => change(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.nativeEvent.isComposing && results.length + skyPlaces.length === 1) {
                event.preventDefault();
                if (!event.repeat) document.getElementById(id + '-resultats')?.querySelector('a')?.click();
              }
              if (event.key === 'Escape' && query) {
                event.preventDefault();
                clear();
              }
            }}
            className="min-h-11 min-w-0 flex-1 bg-transparent text-[0.95rem] text-ink [&::-webkit-search-cancel-button]:hidden"
          />
          {query && (
            <button
              type="button"
              onClick={clear}
              aria-label="Effacer la recherche"
              className="tap grid size-11 shrink-0 place-items-center rounded-btn text-ink-soft hover:bg-accent-soft"
            >
              <X className="size-4" />
            </button>
          )}
        </div>
      </div>
      <div id={id + '-resultats'} className={searching ? 'outils-resultats space-y-3' : 'sr-only'}>
        <p role="status" className="text-sm text-ink-soft">
          {status}
        </p>
        {results.length > 0 && (
          <ul aria-label="Outils trouvés" className="divide-y divide-line rounded-card border border-line bg-raised">
            {results.map((tool) => (
              <li key={tool.id}>
                <ToolLink tool={tool.id} source="recherche" query={query}
                  data-tool-result={tool.id}
                  className="tap flex min-h-12 items-center justify-between gap-3 rounded-btn px-4 py-3 hover:bg-accent-soft"
                >
                  <span aria-hidden="true" className="finder-art shrink-0 overflow-hidden">
                    <WorkshopPainting tool={tool.id} thumbnail />
                  </span>
                  <span className="min-w-0 flex-1">
                    <strong className="block text-ink">{tool.title}</strong>
                    <span className="block text-sm text-ink-soft">{tool.description[band]}</span>
                  </span>
                  <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-ink-faint" />
                </ToolLink>
              </li>
            ))}
          </ul>
        )}
        {skyPlaces.length > 0 && (
          <section aria-labelledby={`${id}-ciel`} className="space-y-1.5">
            <h2 id={`${id}-ciel`} className="flex items-center gap-2 text-sm font-semibold text-ink-soft">
              <Telescope aria-hidden="true" className="size-4" /> Exploration libre
            </h2>
            <ul aria-label="Destinations de l’Observatoire" className="divide-y divide-line rounded-card border border-line bg-raised">
              {skyPlaces.map(place => (
                <li key={place.id}>
                  <Link id={`ciel-${place.id}`} href={place.href} onNavigate={() => rememberSkyResult(query, place.id)}
                    className="tap flex items-center justify-between gap-3 rounded-btn px-4 py-3 font-semibold text-ink hover:bg-accent-soft">
                    {isSkyQuestion(place.id) && <QuestionPainting subject={place.id} sizes="52px" className="sky-menu-painting" />}
                    {place.planet && <span aria-hidden="true" className="aspect-[4/3] w-12 shrink-0 rounded-btn bg-black bg-[url('/cosmos/portraits/planetes-vignettes.webp')] bg-size-[800%_100%]"
                      style={{ backgroundPosition: `${100 * PLANET_IDS.indexOf(place.planet) / (PLANET_IDS.length - 1)}% center` }} />}
                    <span className="min-w-0 flex-1">{place.title}</span><ChevronRight aria-hidden="true" className="size-4 shrink-0 text-ink-faint" />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </>
  );
}
