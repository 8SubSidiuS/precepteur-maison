'use client';

import Link from 'next/link';
import { ArrowRight, Search, X } from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';
import { searchable } from '@/ui/outils/searchTerms';
import { browseResults, focusSearchOnOpen } from '@/ui/shell/finderKeys';
import { SectionIcon } from './SectionIcon';
import { guideTopics } from './guide/content';
import { JOURNAL, LAB, SETTINGS } from './sections';

interface Place {
  label: string;
  href: string;
  icon: ReactNode;
}

type Section = { id: string; label: string; keywords?: string };
const sections: Record<string, Section[]> = {
  '/parents/guide': guideTopics,
  '/parents/reglages': SETTINGS,
  '/parents/journal': JOURNAL,
  '/parents/labo': LAB,
  '/parents/controles': [{ id: 'annoncer', label: 'Annoncer un contrôle', keywords: 'ajouter créer évaluation examen' }],
};
const hints: Record<string, string> = {
  '/parents': 'accueil ce soir travail',
  '/parents/guide': 'aide débuter démarrer tutoriel conseils',
  '/parents/controles': 'modifier changer date révisions préparer évaluation examen calendrier',
  '/parents/devoirs': 'ajouter créer exercices',
  '/parents/copies': 'notes erreurs corrections',
  '/parents/journal': 'progrès suivi bilan',
};

function catalog(pages: Place[]) {
  // Lien de retour au prénom de l’enfant exclu. Ne lire que les destinations
  // publiques de la navigation proposée, même sur un appareil partagé.
  return pages.filter(p => p.href.startsWith('/parents') || p.href === '/famille').flatMap(page => {
    const links = (sections[page.href] ?? []).map(item => ({
      ...page, label: item.label.replace(/^\d+ · /u, ''), group: page.label,
      href: page.href + '#' + item.id, keywords: item.keywords,
    }));
    return [{ ...page, group: '', keywords: hints[page.href] }, ...links];
  });
}

const quick = ['/parents/controles#annoncer', '/parents/devoirs/preparer', '/parents/reglages#code', '/parents/reglages#sauvegarde'];

export function ParentLookup({ pages, close, children }: {
  pages: Place[];
  close: () => void;
  children?: ReactNode;
}) {
  const [query, setQuery] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const single = useRef<HTMLAnchorElement>(null);
  const term = searchable(query);
  const words = term.split(' ').filter(w => !/^(?:a|l|le|la|les|d|de|du|des|un|une|mon|ma|mes|pour|en|sur)$/u.test(w));
  const places = catalog(pages);
  const shortcuts = quick.flatMap(href => places.filter(item => item.href === href));
  const matches = term ? places.filter(item => {
    const text = searchable([item.label, item.keywords, item.group].join(' '));
    return (words.length ? words : [term]).every(word => text.includes(word));
  }).sort((a,b) => Number(searchable(b.label).startsWith(term)) - Number(searchable(a.label).startsWith(term)))
    : shortcuts;
  const exact = matches.filter(item => searchable(item.label) === term);
  const choice = term && (exact.length === 1 ? exact[0] : matches.length === 1 ? matches[0] : null);

  return <div onKeyDown={browseResults} className="finder-content">
    <div className="sheet-search">
      <div className="finder-field">
        <Search aria-hidden size={19} />
        <input ref={input} type="search" autoComplete="off" maxLength={96} autoFocus={!children && focusSearchOnOpen()}
          aria-label="Chercher une rubrique ou un réglage" placeholder="Rubrique, réglage…" value={query}
          onChange={event => setQuery(event.target.value)}
          onKeyDown={event => {
            if (event.key !== 'Enter' || event.nativeEvent.isComposing || event.shiftKey || event.altKey || event.ctrlKey || event.metaKey) return;
            event.preventDefault();
            if (!event.repeat) single.current?.click();
          }} />
        {query && <button className="tap" type="button" aria-label="Effacer la recherche" onClick={() => {
          setQuery('');
          input.current?.focus();
        }}><X aria-hidden size={18}/></button>}
      </div>
    </div>
    {!term && children ? <>
      <div className="parent-shortcuts">
        {shortcuts.slice(0, 2).map(item =>
          <Link className="tap" key={item.href} href={item.href} onNavigate={close} prefetch={false}>
            <span aria-hidden="true">{item.icon}</span>{item.label}
          </Link>
        )}
      </div>
      {children}
    </> : <>
      <p className="mb-1 text-sm text-ink-soft" role="status">{!term ? 'Accès directs' :
        !matches.length ? 'Aucune rubrique trouvée. Essayez « date » ou « sauvegarde ».' :
        matches.length === 1 ? 'Un résultat' : matches.length + ' résultats'}</p>
      <ul className="finder-results">
        {matches.map(item => <li key={item.href}>
          <Link href={item.href} ref={choice === item ? single : undefined} onNavigate={close} prefetch={false}>
            <span className="finder-symbol" aria-hidden>
              <SectionIcon id={item.href.split('#')[1]} />{item.icon}
            </span>
            <span>{item.label}{item.group && <small>{item.group}</small>}</span>
            <ArrowRight size={17} aria-hidden />
          </Link>
        </li>)}
      </ul>
    </>}
  </div>;
}
