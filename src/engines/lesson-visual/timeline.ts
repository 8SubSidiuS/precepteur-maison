import { continuousYear, yearText, yearInWords } from './historical-date';
import type { HistoricalTimeline } from './recipe';
import { circle, escapeSvg, label, line, noteLabel, pillBadge, svg } from './drawing';

export { yearText } from './historical-date';
const roman = (value: number) => {
  let result = '';
  for (const [n, glyph] of [[100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']] as const) {
    while (value >= n) {
      result += glyph;
      value -= n;
    }
  }
  return result;
};

export function periodFor(year: number, unit: HistoricalTimeline['period']) {
  const size = unit === 'century' ? 100 : 1000;
  const number = Math.ceil(Math.abs(year) / size);
  const first = year < 0 ? -number * size : (number - 1) * size + 1;
  const last = first + size - 1;
  return { number, first, last };
}

export function periodShortLabel(n: number, year: number, unit: HistoricalTimeline['period']) {
  const suffix = n === 1 ? 'er' : 'e';
  const unitWord = unit === 'century' ? 'siècle' : 'millénaire';
  const era = year < 0 ? 'av. J.-C.' : 'apr. J.-C.';
  return `${n}${suffix} ${unitWord} ${era} (${roman(n)}${suffix})`;
}

export function periodLabel(n: number, year: number, unit: HistoricalTimeline['period']) {
  const size = unit === 'century' ? 100 : 1000;
  const first = year < 0 ? -n * size : (n - 1) * size + 1;
  const last = first + size - 1;
  const suffix = n === 1 ? 'er' : 'e';
  const unitWord = unit === 'century' ? 'siècle' : 'millénaire';
  const era = year < 0 ? 'av. J.-C.' : 'apr. J.-C.';
  return `${n}${suffix} ${unitWord} ${era} (${roman(n)}${suffix} : de ${Math.abs(first)} à ${Math.abs(last)})`;
}

type TimelineEvents = Pick<HistoricalTimeline, 'events'>;

export function timelineLayout({ events }: TimelineEvents) {
  const sorted = [...events].sort((a, b) => a.year - b.year);
  const first = continuousYear(sorted[0].year);
  const duration = continuousYear(sorted[sorted.length - 1].year) - first || 1;
  return sorted.map((event, i) => {
    const x = 64 + (232 * (continuousYear(event.year) - first)) / duration;
    const cardX = Math.max(84, Math.min(276, x));
    return {
      ...event,
      x,
      cardX,
      y: 86 + i * 54,
    };
  });
}

export function timelineReadings(timeline: TimelineEvents) {
  const events = timelineLayout(timeline).map(({ year, label }) => ({
    year, label,
    date: yearInWords(year),
  }));
  const first = events[0].year;
  const last = events[events.length - 1].year;
  const directions = ['Lis la frise de gauche à droite, du plus ancien au plus récent. La distance entre deux points représente le temps écoulé.'];
  if (first < 0) directions.push('Avant Jésus-Christ, les nombres diminuent quand le temps avance.');
  if (first < 0 && last > 0) directions.push('Après l’an 1 avant Jésus-Christ vient l’an 1 après Jésus-Christ.');
  if (new Set(events.map(e => e.year)).size < events.length) directions.push('Deux événements de la même année partagent un point. Pour connaître leur ordre, cherche une date plus précise dans le document.');
  return { events, reading_method: directions.join(' ') };
}

export const timelineHeight = (count: number) => 66 + count * 54;

function shortLabel(text: string, max = 20): string {
  return text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`;
}

export function timelineDrawing(
  recipe: HistoricalTimeline | TimelineEvents,
  placed: readonly number[],
  legend = false,
  showPeriod = false,
  focusYear: number | null = null,
) {
  const rows = timelineLayout(recipe);
  const firstCont = continuousYear(rows[0].year);
  const lastCont = continuousYear(rows[rows.length - 1].year);
  const shapes = [
    noteLabel(56, 15, '← Plus ancien', '#425b6d', 11),
    noteLabel(302, 15, 'Plus récent →', '#425b6d', 11),
    line(14, 34, 347, 34),
    line(340, 29, 347, 34),
    line(340, 39, 347, 34),
  ];

  const era: string[] = [];
  // Repère visuel concret de l’an 1 (avant / après J.-C.).
  if (rows[0].year <= 1 && rows[rows.length - 1].year >= 1) {
    const an1X = rows[0].year === 1 ? rows[0].x : 64 + (232 * (1 - firstCont)) / (lastCont - firstCont);
    era.push(
      `<line x1="${an1X}" y1="22" x2="${an1X}" y2="52" stroke="#b36b19" stroke-width="2" stroke-dasharray="3 2"/>`,
      pillBadge(an1X, 54, 'An 1', '#fff4d6', '#d69e3a', '#6e4009'),
    );
  } else if (rows[rows.length - 1].year < 0) {
    era.push(pillBadge(324, 54, 'An 1 →', '#fff4d6', '#d69e3a', '#6e4009'));
  } else {
    era.push(pillBadge(38, 54, '← An 1', '#fff4d6', '#d69e3a', '#6e4009'));
  }

  const focus = rows.find(row => row.year === focusYear);
  const links = focus ? [...rows.filter(row => row !== focus), focus] : rows;
  for (const row of links) {
    const active = row === focus;
    shapes.push(
      `<path d="M ${row.x} 36 V${row.y - 24} L ${row.cardX} ${row.y - 20}" fill="none" stroke="${active ? '#915115' : '#69838a'}" stroke-width="${active ? 3 : 1.8}"/>`,
      circle(row.x, 34, active ? 6.5 : 4.5, active ? '#f3c367' : placed.includes(row.year) ? '#267163' : '#fffbf2'),
    );
  }
  shapes.push(...era);
  for (const row of rows) {
    const done = placed.includes(row.year);
    const active = row === focus;
    const fill = active ? '#fff1cb' : done ? '#cfe8d9' : '#f6eedc';
    const border = active ? '#915115' : done ? '#267163' : '#cbbba0';
    shapes.push(
      `<rect x="${row.cardX - 76}" y="${row.y - 21}" width="152" height="38" rx="9" fill="${fill}" stroke="${border}" stroke-width="${active ? 2.8 : 1.5}"/>`
    );
    if (done) {
      shapes.push(
        noteLabel(row.cardX, row.y - 5, yearText(row.year), '#1a5247', 11),
        `<text x="${row.cardX}" y="${row.y + 11}" text-anchor="middle" fill="#163a2c" font-family="sans-serif" font-size="12.5" font-weight="700">${escapeSvg(shortLabel(row.label))}</text>`,
      );
    } else {
      shapes.push(label(row.cardX, row.y + 3, `? · ${yearText(row.year)}`));
    }
  }

  let height = timelineHeight(rows.length);
  if (showPeriod && 'period' in recipe) {
    const first = rows[0].year;
    const period = periodFor(first, recipe.period);
    shapes.push(
      pillBadge(180, height + 16, periodShortLabel(period.number, first, recipe.period)),
      line(54, height + 46, 306, height + 46, '#136f70'),
      line(54, height + 40, 54, height + 52, '#136f70'),
      line(306, height + 40, 306, height + 52, '#136f70'),
      noteLabel(68, height + 68, yearText(period.first), '#21394a', 11.5),
      noteLabel(292, height + 68, yearText(period.last), '#21394a', 11.5),
    );
    for (const row of rows.filter((r) => r.year >= period.first && r.year <= period.last)) {
      const x = 54 + (252 * (row.year - period.first)) / (period.last - period.first);
      shapes.push(circle(x, height + 46, 4.5, '#ffd553'));
    }
    height += 84;
  }
  if (legend) {
    // The author sees the same event labels that the child sees beside the axis.
    for (const event of placed.length ? rows : recipe.events) {
      const caption = `${yearText(event.year)} · ${event.label}`;
      for (const part of caption.match(/.{1,32}(?:\s+|$)|.{1,32}/gu) ?? []) {
        shapes.push(label(180, height + 14, part.trim()));
        height += 21;
      }
    }
  }
  return svg(height + (legend ? 6 : 0), shapes);
}

export type TimelinePeriod={start:number;end:number;label:string};
export function periodDrawing(periods:TimelinePeriod[]) {
  const lo=Math.min(...periods.map(p=>continuousYear(p.start))),hi=Math.max(...periods.map(p=>continuousYear(p.end)));
  const x=(year:number)=>12+336*(continuousYear(year)-lo)/(hi-lo);
  const shapes=periods.flatMap((p,i)=>{
    const top=20+i*50;
    return [noteLabel(180,top,p.label),`<rect x="${x(p.start)}" y="${top+7}" width="${x(p.end)-x(p.start)}" height="7" fill="#266572"/>`,
      noteLabel(180,top+30,yearText(p.start)+' — '+yearText(p.end))];
  });
  return svg(12+50*periods.length,shapes);
}
