'use client';

import { useEffect, useRef, useState } from 'react';
import { ChevronRight, Search } from 'lucide-react';
import { eveningDayKey, frenchDayMonth } from '@/engines/daily-life/day-clock';
import { canReopenEcho, type Echo20sFlashChallenge } from '@/engines/daily-life/echo-scheduler';
import { useFamilyStore } from '@/stores/useFamilyStore';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { useAgeUi } from '@/ui/age';
import { useNow } from '@/ui/hooks';
import { Button, Sheet } from '@/ui/kit';
import { shelfState, useLessonProgress } from '@/ui/lecons/useLessonProgress';
import { matchesStudy, studyTerms } from '@/ui/shell/studySearch';
import { EchoQuestion } from './EchoQuestion';

// Un seul emplacement par rappel, sans créer de carnet supplémentaire. L'identité
// de la présentation empêche un changement de jour ou de version sous la feuille.
function presentation(e: Echo20sFlashChallenge) {
  return JSON.stringify([e.echoId, e.contentRevision, e.promotedOnIso, e.question20sFr]);
}

type Source = { lessonId: string; contentRevision?: number };

export function useExplanations(day: string, lessons?: Source[]) {
  const profile = useFamilyStore((s) => s.activeProfileId);
  const catalog = usePrecepteurStore((s) => s.echo20sCatalog);
  const results = usePrecepteurStore((s) => s.echo20sResultsMap);
  const shelf = useLessonProgress((s) => s.shelf);
  const localLessons = usePrecepteurStore((s) => s.importedLessons);
  if (!day) return null;
  const editions = new Map((lessons ?? localLessons).map((l) => [l.lessonId, l.contentRevision]));
  const items = catalog
    .filter((e) => {
      const id = e.sourceLessonId;
      if (lessons && (!id || !editions.has(id))) return false;
      if (id && shelfState(shelf, id)) return false;
      const revision = id ? editions.get(id) : undefined;
      if (revision !== undefined && (e.contentRevision ?? 0) !== revision) return false;
      return canReopenEcho(e, results[e.echoId], day);
    })
    .sort((a, b) => b.promotedOnIso!.localeCompare(a.promotedOnIso!));
  return items.length ? <ExplanationShelf key={profile} items={items} day={day} /> : null;
}

export function LessonExplanations({ lessons }: { lessons: Source[] }) {
  const now = useNow();
  return useExplanations(now ? eveningDayKey(now) : '', lessons);
}

function ExplanationShelf({ items, day }: { items: Echo20sFlashChallenge[]; day: string }) {
  const { maxChoices } = useAgeUi();
  const [picked, pick] = useState<string>();
  const [query, search] = useState('');
  const [limit, setLimit] = useState(maxChoices);
  const next = useRef<number | null>(null);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (next.current !== null) list.current?.querySelectorAll('button')[next.current]?.focus();
    next.current = null;
  }, [limit]);
  const name = (e: Echo20sFlashChallenge) => e.practice?.notion || e.sourceTitleFr || e.question20sFr;
  const names = new Map<string, number>();
  for (const item of items) names.set(name(item), (names.get(name(item)) ?? 0) + 1);
  const selected = picked && items.find((e) => presentation(e) === picked);
  const hasOlder = items.some((e) => e.promotedOnIso !== day);
  const searchable = items.length > maxChoices;
  const terms = searchable ? studyTerms(query) : [];
  const matches = terms.length
    ? items.filter((e) =>
        matchesStudy(
          [e.subjectLabel ?? e.subject, e.practice?.notion, e.sourceTitleFr, e.question20sFr].join(' '),
          terms
        )
      )
    : items;
  const close = () => pick(undefined);
  return (
    <>
      <details
        className="rounded-card border border-line bg-surface px-3 py-1"
        onToggle={(event) => {
          if (!event.currentTarget.open) {
            search('');
            setLimit(maxChoices);
          }
        }}
      >
        <summary className="tap cursor-pointer py-3 font-semibold text-accent-deep dark:text-ink">
          {hasOlder
            ? 'Revoir mes explications'
            : items.length === 1
              ? 'Revoir l’explication du jour'
              : 'Revoir les explications du jour'}
        </summary>
        {searchable && (
          <label className="mb-2 flex items-center gap-2 rounded-btn border border-line bg-raised px-3">
            <Search className="size-4 shrink-0" aria-hidden />
            <input
              type="search"
              autoComplete="off"
              maxLength={96}
              className="min-h-11 min-w-0 flex-1 bg-transparent"
              aria-label="Chercher une explication"
              value={query}
              placeholder="Matière ou mot-clé"
              onChange={(event) => {
                search(event.target.value);
                setLimit(maxChoices);
              }}
            />
          </label>
        )}
        <div ref={list} className="divide-y divide-line pb-1">
          {matches.slice(0, limit).map((e) => (
            <button
              key={e.echoId}
              type="button"
              aria-haspopup="dialog"
              onClick={() => pick(presentation(e))}
              className="tap flex min-h-11 w-full items-center justify-between gap-2 rounded-btn px-2 py-2 text-start hover:bg-accent-soft [overflow-wrap:anywhere]"
            >
              <span>
                <span className="block text-sm text-ink-soft">
                  {e.subjectLabel ?? e.subject}
                  {hasOlder &&
                    ' · ' + (e.promotedOnIso === day ? 'Aujourd’hui' : frenchDayMonth(e.promotedOnIso))}
                </span>
                <span className="block font-semibold">{name(e)}</span>
                {(names.get(name(e)) ?? 0) > 1 && name(e) !== e.question20sFr && (
                  <span className="block text-sm text-ink-soft">{e.question20sFr}</span>
                )}
              </span>
              <ChevronRight className="size-4 shrink-0" aria-hidden />
            </button>
          ))}
          {!matches.length && (
            <p role="status" className="py-2 text-ink-soft">
              Essaie un autre mot ou une matière.
            </p>
          )}
        </div>
        {matches.length > limit && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              next.current = limit;
              setLimit(limit + maxChoices);
            }}
          >
            Voir la suite
          </Button>
        )}
      </details>
      <Sheet open={!!selected} onClose={close} title="Revoir une explication" size="md">
        {selected && <EchoQuestion key={picked} echoId={selected.echoId} onDone={close} />}
      </Sheet>
    </>
  );
}
