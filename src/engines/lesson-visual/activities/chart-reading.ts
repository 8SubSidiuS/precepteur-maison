import type { StudyChart } from './schema';

const numberFormat = new Intl.NumberFormat('fr-FR', { maximumSignificantDigits: 21, useGrouping: false });
export const chartNumber = (value: number) => numberFormat.format(value);

export function withUnit(label: string, unit: string) {
  return unit ? label + ' (' + unit + ')' : label;
}

export const chartMeasure = (value: number, unit: string) => [chartNumber(value), unit].filter(Boolean).join(' ');

/** The preview, accessible table and source checks all read the same pairs. */
export function chartReadings(chart: StudyChart) {
  return {
    columns: [chart.x_label, chart.y_label],
    rows: chart.data.map(({ x, y }) => [chartMeasure(x, chart.x_unit), chartMeasure(y, chart.unit)]),
  };
}

export const chartReadingMethod = 'Choisis un repère en bas. Suis sa ligne verticale jusqu’au point, puis va vers la gauche pour lire la mesure.';

export type ChartLookup = { axis: 'x' | 'y'; value: number };

export function readChartPoints(chart: StudyChart, lookup: ChartLookup) {
  const horizontal = lookup.axis === 'x';
  const matches = chart.data.filter(point => point[lookup.axis] === lookup.value);
  const given = horizontal ? chart.x_label : chart.y_label;
  const givenValue = chartMeasure(lookup.value, horizontal ? chart.x_unit : chart.unit);
  const result = horizontal ? chart.y_label : chart.x_label;
  const values = matches.map(point => horizontal ? chartMeasure(point.y, chart.unit) : chartMeasure(point.x, chart.x_unit));
  const readout = matches.length
    ? given + ' · ' + givenValue + '. ' + result + ' · ' + values.join(' et ') + '.'
    : 'Aucun point mesuré pour ' + given + ' = ' + givenValue + '.';
  return { axis: lookup.axis, value: lookup.value, x_label: chart.x_label, x_unit: chart.x_unit,
    y_label: chart.y_label, y_unit: chart.unit, matches, readout };
}

export const inverseChartReadingMethod = 'Pars de la valeur à gauche. Suis cette hauteur jusqu’à chaque point mesuré, puis descends pour lire les repères en bas.';

export type ChartReading = ReturnType<typeof readChartPoints>;

export function spokenChart(chart: StudyChart, context: string) {
  const measures = chartReadings(chart).rows.map(([left, right]) =>
    chart.x_label + ', ' + left.replace(/^-/, 'moins ') + '. ' + chart.y_label + ', ' + right.replace(/^-/, 'moins ') + '.');
  return [context, ...measures].join(' ');
}
