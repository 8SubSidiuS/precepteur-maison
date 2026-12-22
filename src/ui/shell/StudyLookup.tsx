'use client';

import Link from 'next/link';
import { ArrowRight, BookOpen, ClipboardList } from 'lucide-react';
import type { RefObject } from 'react';
import { FinderResults } from './FinderResults';
import { matchesStudy, studyTerms } from './studySearch';
import { SubjectDot, subjectNameOf } from '@/ui/kit/Subject';
import { useEveningPlan } from '@/ui/piko/plan';

/** Monté à la demande. Même ordre et mêmes liens que l’accueil, y compris les contrôles.
 * La recherche porte uniquement sur les titres, matières, références et échéances du plan. */
export function StudyLookup({ query, single, close, clear }: {
  query: string;
  clear: () => void;
  single: RefObject<HTMLAnchorElement | null>;
  close: () => void;
}) {
  const { tasks, loaded, stale } = useEveningPlan();
  const terms = studyTerms(query);
  const matches = terms.length ? tasks.filter(task => {
    const color = task.subjectBridgeColor;
    return matchesStudy([
      task.title, task.kind, task.hint?.label, task.reference, task.subjectLabel,
      color && subjectNameOf(color), color && subjectNameOf(color, task.subjectLabel, true),
    ].join(' '), terms);
  }) : tasks;

  if (!loaded && !matches.length) return <p role="status">Je cherche ton travail…</p>;
  return <div className="study-lookup">
    {stale && <p className="mb-2 text-sm text-ink-soft" role="status">
      Je n’arrive pas à voir ce que ta famille a envoyé. Réessaie plus tard.
    </p>}
    {matches.length ? <>
      <p className="mb-1 text-sm text-ink-soft" role="status">
        {terms.length ? (matches.length === 1 ? 'Un résultat' : matches.length + ' résultats') : 'À commencer ou à reprendre'}
      </p>
      <FinderResults key={query} items={matches} single={loaded ? single : undefined}>
        {(task, ref, index) => {
          const Icon = task.kind === 'leçon' ? BookOpen : ClipboardList;
          const detail = [
            task.kind === 'leçon' ? 'Leçon' : 'Devoir',
            task.subjectBridgeColor && subjectNameOf(task.subjectBridgeColor, task.subjectLabel, true),
            task.reference,
            task.started && 'À reprendre',
            task.hint?.label,
            task.minutes && 'Environ ' + task.minutes + ' min',
          ].filter(Boolean).join(' · ');
          return <li key={task.href + '-' + index}>
            <Link ref={ref} href={task.href} prefetch={false} onNavigate={close}>
              {task.subjectBridgeColor
                ? <SubjectDot size={34} subject={task.subjectBridgeColor} />
                : <Icon size={20} aria-hidden="true" />}
              <span>{task.title}<small>{detail}</small></span>
              <ArrowRight size={17} aria-hidden="true" />
            </Link>
          </li>;
        }}
      </FinderResults>
    </> : <div className="finder-rest">
      <p role="status">{tasks.length ? 'Aucun titre ne correspond. Essaie un autre mot.' :
        stale ? 'Aucun travail disponible sur cet appareil.' : 'Rien à faire pour le moment.'}</p>
      {tasks.length > 0 && <button className="finder-transfer tap" type="button" onClick={clear} data-finder-choice>Voir tout mon travail</button>}
      <Link href="/lecons" prefetch={false} onNavigate={close}>Voir toutes mes leçons</Link>
      <Link href="/missions" prefetch={false} onNavigate={close}>Voir mes devoirs</Link>
    </div>}
  </div>;
}
