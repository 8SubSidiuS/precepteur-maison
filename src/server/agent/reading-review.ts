import { chartMeasure, readChartPoints, type ChartLookup } from '@/engines/lesson-visual/activities/chart-reading';
import type { StudyChart } from '@/engines/lesson-visual/activities/schema';
import { isTablePlaceholder, readTableCell, type StudyTableData } from '@/shared/agent/study-table';
import type { StudySupport } from '@/shared/agent/study-support';
import { documentsForInstruction } from '@/shared/agent/support-references';

type DocumentKey = 'primary' | 'companion';
type Source = { document?: DocumentKey };
type Lookups = {
  table_lookup?: Source & ({ row: string; column: string } | { row_number: number });
  chart_lookup?: Source & ChartLookup;
};
type Finding = { path: string; medium: 'table' | 'chart'; message: string; suggested_lookup?: Lookups };

export const symbolExerciseAdvice = 'Gardez la légende. Demandez par exemple de trouver la ligne ou la colonne où apparaît le symbole, puis adaptez la réponse attendue.';

export function tableReadingNote(cells: { value: string; meaning?: string }[]) {
  if (cells.some(cell => cell.meaning && isTablePlaceholder(cell.value))) {
    return { reading_note: 'Le lexique explique ce symbole à l’enfant. Pour un devoir, évitez de demander sa définition. ' + symbolExerciseAdvice };
  }
}

const normalize = (s: string) => s.normalize('NFC').replace(/−/gu, '-').replace(/\s+/gu, ' ').replace(/([+\-]) (?=\d)/gu, '$1').trim();
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');

// Never select a cell from several labels, or conflate units such as MW and mW.
function mentionedLabel(prompt: string, labels: string[]) {
  const matches = labels.filter(label => {
    const name = normalize(label);
    if (name.length < 2 && !prompt.includes('« ' + name + ' »')) return false;
    const caseSensitive = labels.some(other => other !== label && normalize(other).toLowerCase() === name.toLowerCase());
    const pattern = escape(name).replace(/(\d) (?=\p{L}|°)/gu, '$1 *');
    return new RegExp('(?<![\\p{L}\\p{N}.,+\\-])' + pattern + '(?![\\p{L}\\p{N}²³/]| *\\d)', caseSensitive ? 'u' : 'iu').test(prompt);
  });
  return matches.length === 1 ? matches[0] : undefined;
}

function tableFindings(path: string, prompt: string, table: StudyTableData, glossary: StudySupport['glossary'],
  document: DocumentKey, lookup: Lookups['table_lookup']): Finding[] {
  if (!table.double_entry) return [];
  const row = mentionedLabel(prompt, table.rows.map(cells => cells[0]));
  const column = mentionedLabel(prompt, table.columns.slice(1));
  if (!row || !column) return [];
  const cell = readTableCell(table, row, column, glossary);
  if (!cell) return [];
  const target = '« ' + row + ' » à la colonne « ' + column + ' »';
  const findings: Finding[] = [];
  if (lookup) {
    const wrongDocument = (lookup.document ?? 'primary') !== document;
    const matches = 'row_number' in lookup ? table.rows[lookup.row_number - 1]?.[0] === row
      : lookup.row.normalize('NFC') === row.normalize('NFC') && lookup.column.normalize('NFC') === column.normalize('NFC');
    if (wrongDocument || !matches) {
      const actual = 'row_number' in lookup ? 'la ligne ' + lookup.row_number
        : '« ' + lookup.row + ' » à la colonne « ' + lookup.column + ' »';
      findings.push({ path, medium: 'table',
        message: 'La consigne vise la ligne ' + target + '. La lecture porte sur ' + actual +
          (wrongDocument ? ' dans un autre document.' : '.') + ' Vérifier la case demandée avant de reprendre cette valeur dans le corrigé.',
        suggested_lookup: { table_lookup: { document, row, column } } });
    }
  }
  if (isTablePlaceholder(cell.value) && asksForValue(prompt)) {
    const meaning = cell.meaning ? ' Le lexique indique « ' + cell.meaning.replace(/\.$/u, '') + ' ».' : '';
    findings.push({ path, medium: 'table',
      message: 'Pour ' + target + ', la case contient « ' + cell.value + ' ».' + meaning +
        ' Vérifier si une valeur est disponible. Ne pas remplacer un symbole par zéro sans indication.' });
  }
  return findings;
}

function asksForValue(prompt: string) {
  return /\b(?:quel(?:le)?|combien|donne|relève|lis|indique|trouve)\b/iu.test(prompt)
    && !/signifi|symbole|tiret|absence|manqu|expliqu|peut-on|possible|estime|estimer|environ|approxim|interpol/iu.test(prompt);
}

// Only infer an axis from a single number followed by its exact unit. A point
// used for a comparison, a range, or a time like 8 h 30 is not a unique target.
function chartTarget(prompt: string, chart: StudyChart): ChartLookup | undefined {
  if (chart.x_unit === chart.unit || prompt.match(/\d+(?:[.,]\d+)?/gu)?.length !== 1) return;
  for (const axis of ['x', 'y'] as const) {
    const unit = normalize(axis === 'x' ? chart.x_unit : chart.unit);
    if (!unit) continue;
    const ref = new RegExp('(?<![\\p{L}\\p{N}.,+\\-])([+\\-]?\\d+(?:[.,]\\d+)?) *' + escape(unit) + '(?![\\p{L}\\p{N}²³/])', 'u');
    const match = ref.exec(prompt.replace(/\bmoins (?=\d)/giu, '-'));
    if (match) {
      const value = Number(match[1].replace(',', '.'));
      if (Number.isFinite(value)) return { axis, value };
    }
  }
}

function chartFindings(path: string, prompt: string, chart: StudyChart, document: DocumentKey, lookup: Lookups['chart_lookup']): Finding[] {
  const target = chartTarget(prompt, chart);
  if (!target) return [];
  const display = (point: ChartLookup) => chartMeasure(point.value, point.axis === 'x' ? chart.x_unit : chart.unit);
  const findings: Finding[] = [];
  const wrongDocument = (lookup?.document ?? 'primary') !== document;
  if (lookup && (wrongDocument || lookup.axis !== target.axis || lookup.value !== target.value)) {
    findings.push({ path, medium: 'chart', message: 'La consigne indique ' + display(target) +
      (wrongDocument ? '. La lecture porte sur un autre document.' : '. La lecture part de ' + display(lookup) + '.') +
      ' Vérifier le bon repère avant de préparer le corrigé.',
      suggested_lookup: { chart_lookup: { document, ...target } } });
  }
  const reading = readChartPoints(chart, target);
  if (!reading.matches.length && asksForValue(prompt)) {
    findings.push({ path, medium: 'chart', message: reading.readout +
      (chart.style === 'line' ? ' Le trait entre les points ne représente pas une mesure.' : '') +
      ' Choisir une valeur relevée ou préciser que la question porte sur une estimation ou une absence de mesure.' });
  } else if (reading.matches.length > 1 && /\b(?:quelle heure|quel (?:jour|moment|instant|temps)|quelle date)\b/iu.test(prompt)
    && !/premi(?:ère|er)|derni(?:ère|er)|une seule|au moins|exemple/iu.test(prompt)) {
    findings.push({ path, medium: 'chart', message: reading.readout +
      ' Plusieurs relevés conviennent. Poser la question au pluriel ou préciser lequel chercher.' });
  }
  return findings;
}

// These are editorial warnings, not a proof of correctness. A missing reading
// can be the subject of an exercise. Never rewrite a question or its answer.
export function reviewReadings(path: string, instruction: string, support?: StudySupport, lookups: Lookups = {}): Finding[] {
  if (!support) return [];
  const prompt = normalize(instruction);
  if (/(?<!\p{L})(?:compare[rz]?|entre|écart|variation|avant|après|différence|évolution|plus de|moins de|au moins|au plus|au-dessus|au-dessous|supérieure?|inférieure?)(?!\p{L})/iu.test(prompt)) return [];
  const sources = documentsForInstruction(prompt, support).filter(doc => doc.content.type === 'table' || doc.content.type === 'chart');
  if (sources.length !== 1) return [];
  const { content, glossary } = sources[0];
  const document = sources[0] === support.companion ? 'companion' : 'primary';
  if (content.type === 'table') return tableFindings(path, prompt, content, glossary, document, lookups.table_lookup);
  if (content.type === 'chart') return chartFindings(path, prompt, content, document, lookups.chart_lookup);
  return [];
}
