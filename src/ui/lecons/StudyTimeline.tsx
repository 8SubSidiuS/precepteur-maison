'use client';
import { useState } from 'react';
import { yearInWords, yearText } from '@/engines/lesson-visual/historical-date';
import { periodDrawing, timelineDrawing, timelineReadings } from '@/engines/lesson-visual/timeline';
import { readTimelineInterval, timelineIntervalDrawing } from '@/engines/lesson-visual/timeline-interval';
import type { StudyDocumentData } from '@/shared/agent/study-support';
import { fieldStyle } from './activities/Answers';
import { InlineSvgFigure } from './InlineSvgFigure';

type Timeline = Extract<StudyDocumentData['content'], { type: 'timeline' }>;

export function StudyTimeline({ timeline, title }: { timeline: Timeline; title: string }) {
  const [first, setFirst] = useState('');
  const [second, setSecond] = useState('');
  const { events, reading_method } = timelineReadings(timeline);
  const years = [...new Set(events.map(event => event.year))];
  const interval = first && second ? readTimelineInterval(timeline, Number(first), Number(second)) : undefined;
  const options = years.map(year => <option key={year} value={year}>
    {years[0] < 0 ? yearText(year) : year} · {events.filter(event => event.year === year).map(event => event.label).join(' / ')}
  </option>);
  return <>
    <p className="reading text-sm text-ink-soft">{reading_method}</p>
    <InlineSvgFigure svg={timelineDrawing(timeline, years)}
      description={'Frise · ' + title + '. Les dates et les événements sont indiqués juste après.'} />
    {timeline.periods && <><InlineSvgFigure svg={periodDrawing(timeline.periods)} description="Périodes sur une échelle commune. Deux bandes au même emplacement horizontal couvrent les mêmes années." />
      <ul>{timeline.periods.map((p,i)=><li key={i}>{p.label} · de {yearText(p.start)} à {yearText(p.end)}</li>)}</ul></>}
    <ol aria-label="Dates et événements" className="reading list-disc space-y-1 ps-5">
      {events.map(({ date, label }, i) => <li key={i}><strong>{date}</strong> · {label}</li>)}
    </ol>
    <details onToggle={event => { if (!event.currentTarget.open) { setFirst(''); setSecond(''); } }}>
      <summary className="tap cursor-pointer py-2 font-medium">Compter les années entre deux repères</summary>
      <div className="mt-1 grid gap-2 sm:grid-cols-2">
        <label className="min-w-0 text-sm font-medium">Premier repère
          <select className={fieldStyle + ' mt-1 min-w-0'} value={first} onChange={event => setFirst(event.target.value)}>
            <option value="">Choisir un repère</option>{options}
          </select>
        </label>
        <label className="min-w-0 text-sm font-medium">Second repère
          <select className={fieldStyle + ' mt-1 min-w-0'} value={second} onChange={event => setSecond(event.target.value)}>
            <option value="">Choisir un repère</option>{options}
          </select>
        </label>
      </div>
      <div aria-live="polite" aria-atomic="true" className="reading mt-3 space-y-2 empty:mt-0">
        {interval && <>
          {(interval.year_gap ? [interval.earlier, interval.later] : [interval.earlier]).map(point =>
            <p key={point.year}><strong>{point.date}</strong> · {point.labels.join(' · ')}</p>)}
          <InlineSvgFigure svg={timelineIntervalDrawing(interval)}
            description={'Repères dans l’ordre. ' + interval.ticks.map(yearInWords).join(', ') + '.'} />
          {interval.earlier.year < 0 && <p className="text-sm text-ink-soft">« av. » signifie avant Jésus-Christ.{interval.later.year > 0 && ' « apr. » signifie après Jésus-Christ.'}</p>}
          <p>{interval.scale}</p>
          {interval.method && <p>{interval.method}</p>}
        </>}
      </div>
    </details>
  </>;
}
