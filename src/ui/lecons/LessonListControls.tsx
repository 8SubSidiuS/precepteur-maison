'use client';

import { Check } from 'lucide-react';
import { cn } from '@/ui/cn';
import { orderLessonChapters, type LessonChapter } from '@/shared/lesson-order';
export type { LessonChapter } from '@/shared/lesson-order';

export type LessonOrder = 'default' | 'created' | 'title' | 'subject';
export type LessonListOptions = { showDone: boolean; order: LessonOrder };
export const defaultLessonList: LessonListOptions = { showDone: false, order: 'default' };
const french = new Intl.Collator('fr', { sensitivity: 'base', numeric: true });

export { timeOf } from '@/ui/AddedDate';
export const recentFirst: LessonListOptions = { showDone: false, order: 'created' };

/**
 * The input order is the recommendation order. Sorting must not mutate the underlying catalogue.
 * `created` puts the most recent first; items without a known date keep their recommended order after the dated ones.
 * Parts of one chapter stay together in part order: by date, the chapter sits where its most recent part would.
 * `subject` must be the subject name the card shows, so two lessons of the same subject always sit together.
 */
export function orderLessons<T>(items: T[], order: LessonOrder, title: (item: T) => string, subject: (item: T) => string,
  created: (item: T) => number | undefined = () => undefined, chapter: (item: T) => LessonChapter | undefined = () => undefined): T[] {
  if (order === 'default') return items;
  if (order === 'created') return orderLessonChapters(items, created, chapter);
  const part = (a: T, b: T) => {
    const ca = chapter(a), cb = chapter(b);
    return ca && cb && ca.key === cb.key ? ca.part - cb.part : 0;
  };
  return [...items].sort((a, b) => {
    const bySubject = order === 'subject' ? french.compare(subject(a), subject(b)) : 0;
    return bySubject || french.compare(title(a), title(b)) || part(a, b);
  });
}

export function LessonListControls({ options, onChange, defaultOrder = 'Ordre conseillé', doneToggle = true, bySubject = true }: {
  options: LessonListOptions;
  onChange: (next: LessonListOptions) => void;
  defaultOrder?: string;
  /** La case « Afficher les leçons terminées » : une liste qui range ailleurs ce qui est fini s'en passe. */
  doneToggle?: boolean;
  /** Le tri par matière : seulement pour une liste dont chaque carte connaît sa matière. */
  bySubject?: boolean;
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
      {doneToggle && <CompletedLessonsToggle checked={options.showDone} onChange={showDone => onChange({ ...options, showDone })} />}
      <label className="inline-flex min-h-11 max-w-full flex-wrap items-center gap-2 text-sm font-medium text-ink-soft">
        <span>Trier par</span>
        <select
          className="tap min-h-11 max-w-full rounded-btn border border-line bg-raised px-3 text-sm font-semibold text-ink"
          value={options.order}
          onChange={(event) => onChange({ ...options, order: event.target.value as LessonOrder })}
        >
          <option value="default">{defaultOrder}</option>
          <option value="created">Derniers ajouts</option>
          <option value="title">Titre (A–Z)</option>
          {bySubject && <option value="subject">Matière</option>}
        </select>
      </label>
    </div>
  );
}

export function CompletedLessonsToggle({ checked, onChange, count }: { checked: boolean; count?: number; onChange: (value: boolean) => void }) {
  return <label className="tap inline-flex min-h-11 cursor-pointer items-center gap-1 rounded-btn pr-2 text-sm font-medium text-ink-soft hover:text-ink">
    <span className="relative grid size-11 shrink-0 place-items-center">
      <input
        type="checkbox"
        className="tap peer absolute inset-0 size-full cursor-pointer opacity-0"
        aria-label="Afficher les leçons terminées"
        aria-description={count === undefined ? undefined : count === 1 ? '1 leçon terminée' : `${count} leçons terminées`}
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span
        aria-hidden="true"
        className={cn(
          'grid size-5 place-items-center rounded border-2 transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-accent peer-focus-visible:ring-offset-1',
          checked ? 'border-accent bg-accent text-on-accent' : 'border-line bg-surface text-transparent'
        )}
      >
        <Check className="size-3.5" strokeWidth={3} />
      </span>
    </span>
    <span>Afficher les leçons terminées{count !== undefined && ` (${count})`}</span>
  </label>;
}
