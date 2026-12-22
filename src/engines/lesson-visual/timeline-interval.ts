import { circle, line, noteLabel, svg } from './drawing';
import { continuousYear, yearInWords } from './historical-date';
import type { HistoricalTimeline } from './recipe';

export function readTimelineInterval({ events }: Pick<HistoricalTimeline, 'events'>, first: number, second: number) {
  const endpoint = (year: number) => ({
    year, date: yearInWords(year), labels: events.filter(event => event.year === year).map(event => event.label),
  });
  const earlier = endpoint(Math.min(first, second));
  const later = endpoint(Math.max(first, second));
  if (!earlier.labels.length || !later.labels.length) return;
  const start = continuousYear(earlier.year);
  const year_gap = continuousYear(later.year) - start;
  // Only draw equally spaced, legible ticks. An incomplete last division could suggest a false scale.
  const maxSpaces = Math.max(Math.abs(earlier.year), Math.abs(later.year)) >= 1000 ? 7 : 8;
  const steps = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000];
  const step = year_gap > 0 ? steps.find(size => year_gap % size === 0 && year_gap / size <= maxSpaces) : undefined;
  const ticks = step ? Array.from({ length: year_gap / step + 1 }, (_, i) => {
    const coordinate = start + i * step;
    return coordinate < 1 ? coordinate - 1 : coordinate;
  }) : year_gap ? [earlier.year, later.year] : [earlier.year];
  const scale = !year_gap ? 'Les deux choix désignent la même année. Pour connaître l’ordre des événements, cherche une date plus précise dans le document.'
    : step === 1 ? 'Chaque espace entre deux traits vaut un an. Compte les espaces en partant du premier trait.'
    : step ? 'Au premier trait, l’écart est de zéro an. Ajoute ' + step + ' ans à chaque espace.'
    : 'Les deux traits marquent les années choisies. Pour trouver leur écart, utilise les nombres écrits sous les traits.';
  let method = '';
  if (earlier.year < 0 && later.year > 0) {
    method = 'L’an 1 avant Jésus-Christ est suivi directement de l’an 1 après Jésus-Christ. Ce passage compte pour un an.';
    if (!step) method += ' Compte ' + Math.abs(earlier.year) + ' moins 1 avant ce passage, puis ' + later.year + ' moins 1 après. Additionne les trois durées.';
  } else if (year_gap && !step) {
    method = 'Soustrais ' + Math.min(Math.abs(earlier.year), Math.abs(later.year)) + ' de ' + Math.max(Math.abs(earlier.year), Math.abs(later.year)) + '.';
  }
  return { earlier, later, year_gap, step_years: step ?? null, ticks, scale, method };
}

export type TimelineInterval = NonNullable<ReturnType<typeof readTimelineInterval>>;

export function timelineIntervalDrawing({ earlier, later, ticks, year_gap }: TimelineInterval) {
  const shapes: string[] = [];
  if (year_gap) shapes.push(line(42, 23, 318, 23, '#136f70'));
  for (const [index, year] of ticks.entries()) {
    const x = year_gap ? 42 + (276 * index) / (ticks.length - 1) : 180;
    shapes.push(line(x, 16, x, 30, '#136f70'), noteLabel(x, 47, String(Math.abs(year)), '#21394a', 13));
    if (year === earlier.year || year === later.year) shapes.push(circle(x, 23, 4.5, '#ffd553'));
    if (earlier.year < 0) shapes.push(noteLabel(x, 63, year < 0 ? 'av.' : 'apr.', '#425b6d', 11));
  }
  return svg(earlier.year < 0 ? 75 : 58, shapes);
}
