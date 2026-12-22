'use client';
import { useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import { periodFor, periodLabel, periodShortLabel, timelineDrawing, timelineHeight, timelineLayout, yearText } from '@/engines/lesson-visual/timeline';
import type { HistoricalTimeline } from '@/engines/lesson-visual/recipe';
import { Button } from '@/ui/kit';
import { InlineSvgFigure } from './InlineSvgFigure';

export function TimelineExercise({ recipe, onAttempt }: { recipe: HistoricalTimeline; onAttempt?: () => void }) {
  const [selected, select] = useState<number | null>(null);
  const [date, selectDate] = useState<number | null>(null);
  const [drag, showDrag] = useState<{ year: number; x: number; y: number; over: number | null } | null>(null);
  const pointer = useRef<{ id: number; x: number; y: number; moved: boolean } | null>(null);
  const dragged = useRef(false);
  const followFocus = useRef(false);
  const [placed, place] = useState<number[]>([]);
  const [oldestFound, findOldest] = useState(false);
  const [finished, finish] = useState(false);
  const [feedback, report] = useState('');
  const root = useRef<HTMLDivElement>(null);
  const rows = timelineLayout(recipe);
  const first = rows[0];
  const period = periodFor(first.year, recipe.period);
  const allPlaced = placed.length === rows.length;
  const periodChoices = [0, 1, 2].map((i) => Math.max(1, period.number - 1) + i);
  const unitWord = recipe.period === 'century' ? 'siècle' : 'millénaire';
  const sliceYears = recipe.period === 'century' ? '100 ans' : '1 000 ans';
  const artwork = useMemo(() => timelineDrawing(recipe, placed, false, finished,
    oldestFound ? first.year : drag?.over ?? date), [recipe, placed, finished, oldestFound, first.year, drag?.over, date]);

  useLayoutEffect(() => {
    if (!followFocus.current) return;
    followFocus.current = false;
    root.current?.querySelector<HTMLButtonElement>('[data-next-action]:enabled')?.focus();
  }, [placed, oldestFound, finished]);

  function tryDate(eventYear: number, target: number, keyboard: boolean) {
    if (placed.includes(eventYear) || placed.includes(target)) return;
    onAttempt?.();
    if (target !== eventYear) {
      report(`L’événement date de ${yearText(eventYear)}. La case indique ${yearText(target)}. Compare les deux dates et réessaie.`);
      return;
    }
    followFocus.current = keyboard;
    place(previous => [...previous, eventYear]);
    select(null);
    selectDate(null);
    report(`Bien placé ! ${recipe.events.find(event => event.year === eventYear)!.label} est sur la frise.`);
  }

  function chooseEvent(year: number, keyboard: boolean) {
    if (date !== null) { tryDate(year, date, keyboard); return; }
    select(selected === year ? null : year);
    report('');
  }

  function oldest(year: number, keyboard: boolean) {
    const correct = year === first.year;
    followFocus.current = correct && keyboard;
    findOldest(correct);
    onAttempt?.();
    report(correct ? 'Exact, c’est le plus ancien !' : 'Suis les traits jusqu’à la flèche. Le point le plus à gauche indique l’événement le plus ancien.');
  }

  function underPointer(e: PointerEvent<HTMLButtonElement>) {
    const node = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLButtonElement>('[data-timeline-year]');
    return node && !node.disabled && root.current?.contains(node) ? Number(node.dataset.timelineYear) : null;
  }

  function move(e: PointerEvent<HTMLButtonElement>, year: number) {
    const start = pointer.current;
    if (!start || start.id !== e.pointerId) return;
    if (!start.moved) {
      if (Math.hypot(e.clientX - start.x, e.clientY - start.y) < 6) return;
      start.moved = true;
      select(year);
      selectDate(null);
      report('');
    }
    showDrag({ year, x: e.clientX, y: e.clientY, over: underPointer(e) });
  }

  function end(e: PointerEvent<HTMLButtonElement>, year: number, cancelled: boolean) {
    const start = pointer.current;
    if (!start || start.id !== e.pointerId) return;
    pointer.current = null;
    dragged.current = start.moved;
    showDrag(null);
    if (!cancelled && start.moved) {
      const target = underPointer(e);
      if (target !== null) tryDate(year, target, false);
    }
  }

  return (
    <div ref={root} className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
      <div className="relative min-w-0">
        <InlineSvgFigure
          svg={artwork}
          description="Frise chronologique orientée du plus ancien à gauche vers le plus récent à droite, avec le repère de l’an 1."
        />
        {!oldestFound &&
          rows.map((row) => (
            <button
              key={row.year}
              type="button"
              data-timeline-year={row.year}
              disabled={!allPlaced && placed.includes(row.year)}
              aria-pressed={allPlaced ? undefined : date === row.year}
              aria-label={allPlaced ? `Choisir « ${row.label} » sur la frise` : placed.includes(row.year)
                ? `${row.label} · ${yearText(row.year)} (placé)` : `Placer sur ${yearText(row.year)}`}
              style={{
                left: `${(row.cardX / 360) * 100}%`,
                top: `${((row.y - 2) / timelineHeight(rows.length)) * 100}%`,
                width: '42%',
                height: `${(44 / timelineHeight(rows.length)) * 100}%`,
              }}
              className="tap absolute min-h-11 -translate-x-1/2 -translate-y-1/2 cursor-pointer rounded-btn focus-visible:outline-accent disabled:cursor-default"
              onClick={e => {
                if (allPlaced) oldest(row.year, e.detail === 0);
                else if (selected !== null) tryDate(selected, row.year, e.detail === 0);
                else { selectDate(date === row.year ? null : row.year); report(''); }
              }}
            />
          ))}
      </div>
      {drag && <span aria-hidden="true"
        className="pointer-events-none fixed z-50 max-w-[12rem] -translate-x-1/2 -translate-y-full truncate rounded-btn border border-accent bg-accent-soft px-3 py-1.5 text-sm font-semibold text-ink shadow-md"
        style={{ left: `clamp(6rem, ${drag.x}px, calc(100vw - 6rem))`, top: Math.max(50, drag.y - 12) }}>
        {recipe.events.find(event => event.year === drag.year)?.label}
      </span>}
      <div className="min-w-0 space-y-3">
        {!allPlaced && (
          <>
            <p aria-live="polite" className="font-semibold text-ink">
              {date !== null ? `Quel événement va sur la date ${yearText(date)} ?` : selected === null
                ? 'Touche un événement ci-dessous ou choisis une date sur la frise.'
                : 'Touche maintenant sa date sur la frise.'}
            </p>
            <div className="flex flex-wrap gap-2">
              {recipe.events.map((event) => (
                <button
                  type="button"
                  key={event.year}
                  disabled={placed.includes(event.year)}
                  aria-pressed={selected === event.year}
                  className="tap min-h-11 cursor-pointer touch-none rounded-btn border-2 border-line bg-raised px-3 py-2 text-left text-ink aria-pressed:border-accent aria-pressed:bg-accent-soft aria-pressed:font-bold disabled:cursor-default disabled:opacity-50"
                  data-next-action
                  onPointerDown={e => {
                    if (e.button !== 0 || !e.isPrimary || pointer.current) return;
                    dragged.current = false;
                    pointer.current = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
                    e.currentTarget.setPointerCapture(e.pointerId);
                  }}
                  onPointerMove={e => move(e, event.year)}
                  onPointerUp={e => end(e, event.year, false)}
                  onPointerCancel={e => end(e, event.year, true)}
                  onLostPointerCapture={e => end(e, event.year, true)}
                  onClick={e => {
                    if (e.detail !== 0 && dragged.current) { dragged.current = false; return; }
                    chooseEvent(event.year, e.detail === 0);
                  }}
                >
                  {event.label} · {yearText(event.year)}
                </button>
              ))}
            </div>
          </>
        )}
        {allPlaced && !oldestFound && (
          <fieldset className="space-y-2">
            <legend className="font-semibold text-ink">Quel événement a eu lieu en premier (le plus à gauche sur la frise) ?</legend>
            <div className="flex flex-wrap gap-2">
              {recipe.events.map((event) => (
                <Button
                  size="sm"
                  variant="secondary"
                  key={event.year}
                  data-next-action onClick={e => oldest(event.year, e.detail === 0)}
                >
                  {event.label}
                </Button>
              ))}
            </div>
          </fieldset>
        )}
        {oldestFound && !finished && (
          <div className="space-y-2.5">
            <p className="rounded-btn bg-raised px-3 py-2 text-sm text-ink-soft">
              Chaque {unitWord} dure <strong className="text-ink">{sliceYears}</strong>. Cherche celui qui contient l’année <strong>{yearText(first.year)}</strong>.
            </p>
            <fieldset className="space-y-2">
              <legend className="font-semibold text-ink">
                Dans quel {unitWord} se situe « {first.label} » ({yearText(first.year)}) ?
              </legend>
              <div className="flex flex-wrap gap-2">
                {periodChoices.map((n) => (
                  <Button
                    size="sm"
                    variant="secondary"
                    key={n}
                    data-next-action onClick={e => {
                      onAttempt?.();
                      const correct = n === period.number;
                      followFocus.current = correct && e.detail === 0;
                      finish(correct);
                      report(
                        correct
                          ? `Exact ! Tu as trouvé le bon ${unitWord}.`
                          : `Regarde les dates entre parenthèses sur chaque bouton. Cherche entre quelles dates se trouve ${yearText(first.year)}.`,
                      );
                    }}
                  >
                    {periodLabel(n, first.year, recipe.period)}
                  </Button>
                ))}
              </div>
            </fieldset>
          </div>
        )}
        <p role="status" className="font-medium text-ink">{feedback}</p>
        {finished && (
          <p className="rounded-btn border border-line bg-raised p-3 text-sm font-medium text-ink">
            {periodShortLabel(period.number, first.year, recipe.period)} · de {yearText(period.first)} à {yearText(period.last)}.
          </p>
        )}
        {finished && (
          <Button
            variant="secondary"
            size="sm"
            data-next-action onClick={e => {
              followFocus.current = e.detail === 0;
              selectDate(null);
              place([]);
              select(null);
              findOldest(false);
              finish(false);
              report('');
            }}
          >
            Recommencer la frise
          </Button>
        )}
      </div>
    </div>
  );
}
