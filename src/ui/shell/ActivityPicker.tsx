'use client';

import Link from 'next/link';
import { ChevronRight, List, Search, X } from 'lucide-react';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { useAgeUi } from '@/ui/age';
import { Button, Sheet, SUBJECTS } from '@/ui/kit';
import { SubjectDot } from '@/ui/kit/Subject';
import { browseResults } from './finderKeys';
import { matchesStudy, studyTerms } from './studySearch';

interface Entry {
  href: string;
  subject: keyof typeof SUBJECTS;
  title: string;
  shortTitle?: string;
  detail: string;
  added?: string;
  keywords?: string;
}

/** Même navigation au clavier pour le cartable de leçons et la soute. */
export function ActivityPicker({ entries, kind }: { entries: Entry[]; kind: 'leçon' | 'devoir' }) {
  const lesson = kind === 'leçon';
  const action = lesson ? 'Choisir une leçon' : 'Chercher un devoir';
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const { maxChoices } = useAgeUi();
  const [expanded, setExpanded] = useState(false);
  const firstNew = useRef<HTMLAnchorElement>(null);
  useLayoutEffect(() => {
    if (expanded) firstNew.current?.focus();
  }, [expanded]);
  function search(text: string) {
    setExpanded(false);
    setQuery(text);
  }
  const field = useRef<HTMLInputElement>(null);
  const fieldId = useId();
  const single = useRef<HTMLAnchorElement>(null);
  const terms = studyTerms(query);
  const matches = !open ? [] : terms.length ? entries.filter(entry => {
    const subject = SUBJECTS[entry.subject];
    return matchesStudy([kind, entry.title, entry.shortTitle, entry.keywords, entry.detail, entry.added, subject.label, subject.short].join(' '), terms);
  }) : entries;

  // La recherche porte toujours sur tout le cartable, même si on ne montre
  // que quelques choix. Garder la date pour distinguer deux titres identiques.
  const visible = expanded ? matches : matches.slice(0, maxChoices);
  const remaining = matches.length - visible.length;
  const titles = new Set<string>();
  const repeated = new Set<string>();
  for (const entry of matches) {
    const title = entry.shortTitle ?? entry.title;
    if (titles.has(title)) repeated.add(title);
    titles.add(title);
  }
  const found = lesson
    ? ['Aucune leçon trouvée.', '1 leçon trouvée', `${matches.length} leçons trouvées`]
    : ['Aucun devoir trouvé.', '1 devoir trouvé', `${matches.length} devoirs trouvés`];
  return <>
    <Button variant={lesson ? 'secondary' : 'soft'} size={lesson ? 'md' : 'sm'}
      icon={lesson ? <List /> : <Search />} aria-haspopup="dialog" aria-label={action}
      onClick={() => { search(''); setOpen(true); }}>
      {lesson ? action : <>Chercher<span className="max-sm:sr-only"> un devoir</span></>}
    </Button>
    <Sheet open={open} onClose={() => setOpen(false)} title={action} stableHeight>
      <div className="activity-lookup" onKeyDown={browseResults}>
        <div className="sheet-search">
          <label htmlFor={fieldId} className="text-sm font-semibold text-ink">{lesson ? 'Titre ou matière' : 'Titre, matière ou référence'}</label>
          <div className="finder-field">
            <Search aria-hidden="true" className="size-5 shrink-0 text-ink-soft" />
            <input ref={field} id={fieldId} type="search" value={query} maxLength={96} autoComplete="off"
              onChange={event => search(event.target.value)} placeholder={lesson ? 'Athènes, anglais…' : 'Maths, page 52…'}
              onKeyDown={event => {
                if (event.key !== 'Enter' || event.nativeEvent.isComposing || event.shiftKey || event.ctrlKey || event.altKey || event.metaKey || !terms.length) return;
                event.preventDefault();
                if (!event.repeat) single.current?.click();
              }}
              className="min-h-11 min-w-0 flex-1 bg-transparent text-ink [&::-webkit-search-cancel-button]:hidden" />
            {query && <button type="button" aria-label="Effacer la recherche"
              className="tap grid size-11 shrink-0 place-items-center rounded-btn text-ink-soft hover:bg-accent-soft"
              onClick={() => { search(''); field.current?.focus(); }}>
              <X aria-hidden="true" className="size-5" />
            </button>}
          </div>
        </div>
        <p role="status" className={terms.length ? 'finder-count' : 'sr-only'}>
          {terms.length > 0 && (matches.length ? found[Math.min(matches.length, 2)] : `${found[0]} Essaie un autre mot.`)}
        </p>
        {matches.length > 0 && <ul aria-label={lesson ? 'Leçons disponibles' : 'Devoirs disponibles'} className="mt-3 divide-y divide-line">
          {visible.map((entry, index) => <li key={entry.href}>
            <Link ref={matches.length === 1 ? single : index === maxChoices ? firstNew : undefined} href={entry.href} prefetch={false} onNavigate={() => setOpen(false)} className="flex min-h-11 items-center gap-2 rounded-btn [overflow-wrap:anywhere] px-1 py-2.5 hover:bg-accent-soft focus-visible:outline-accent sm:gap-3">
              <SubjectDot subject={entry.subject} size={38} />
              <span className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="text-sm text-ink-soft">
                  {entry.detail}
                  {entry.added && (terms.length > 0 || repeated.has(entry.shortTitle ?? entry.title)) && ' · ' + entry.added}
                </span>
                <span className="order-first font-semibold leading-tight text-ink">
                  {terms.length || repeated.has(entry.shortTitle ?? entry.title) ? entry.title : entry.shortTitle ?? entry.title}
                </span>
              </span>
              <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-ink-soft" />
            </Link>
          </li>)}
        </ul>}
        {remaining > 0 && <Button data-finder-choice="" variant="ghost" size="sm" onClick={() => setExpanded(true)}>
          {remaining === 1 ? `Voir l’autre ${kind}` : `Voir les ${remaining} autres ${kind}s`}
        </Button>}
      </div>
    </Sheet>
  </>;
}
