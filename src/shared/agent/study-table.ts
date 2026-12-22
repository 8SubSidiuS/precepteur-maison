import { z } from 'zod';
import { text } from './plain-text';

export const studyTable = z.object({
  type: z.literal('table'),
  columns: z.array(text(55)).min(2).max(5).describe('En-têtes avec unité pour chaque grandeur mesurée.'),
  rows: z.array(z.array(text(90)).min(2).max(5)).min(1).max(12),
  double_entry: z.object({
    column_axis: text(55).describe('Ce que représentent les colonnes après la première, par exemple « Heure du relevé ».'),
    value_label: text(90).describe('Sens des cases de données, avec l’unité si nécessaire, par exemple « Température en °C ».'),
  }).strict().optional().describe('Pour croiser deux critères. La première colonne nomme les lignes. Les autres en-têtes nomment les colonnes de données.'),
}).strict().superRefine((t, ctx) => {
  if (t.rows.some(row => row.length !== t.columns.length)) {
    ctx.addIssue({ code: 'custom', path: ['rows'], message: 'Chaque ligne doit avoir une case par colonne.' });
  }
  if (!t.double_entry) return;
  const distinct = (labels: string[]) => new Set(labels.map(label => label.normalize('NFC'))).size === labels.length;
  if (!distinct(t.rows.map(row => row[0] ?? ''))) {
    ctx.addIssue({ code: 'custom', path: ['rows'], message: 'Donner un intitulé distinct à chaque ligne du tableau à double entrée.' });
  }
  if (!distinct(t.columns.slice(1))) {
    ctx.addIssue({ code: 'custom', path: ['columns'], message: 'Donner un intitulé distinct à chaque colonne de données.' });
  }
});

export type StudyTableData = z.infer<typeof studyTable>;
type TableGlossary = readonly { term: string; meaning: string }[];

export function isTablePlaceholder(value: string) {
  return /^(?:[-–—…]|\.{3}|N\/?D)$/u.test(value);
}

export function tableSymbolMeaning(value: string, glossary?: TableGlossary) {
  return glossary?.find(entry => entry.term.normalize('NFC') === value.normalize('NFC'))?.meaning;
}

/** Le numéro désigne une ligne de données, même si deux lignes commencent par le même libellé. */
export function readTableRow(table: StudyTableData, rowNumber: number, glossary?: TableGlossary) {
  const row = table.rows[rowNumber - 1];
  if (!row) return undefined;
  return {
    row_number: rowNumber,
    ...(table.double_entry && { value_label: table.double_entry.value_label }),
    cells: row.map((value, index) => {
      const meaning = tableSymbolMeaning(value, glossary);
      return { column: table.columns[index], value, ...(meaning && { meaning }) };
    }),
  };
}

export function tableAxes(table: StudyTableData) {
  if (!table.double_entry) return undefined;
  return {
    ...table.double_entry,
    row_axis: table.columns[0],
    row_labels: table.rows.map(row => row[0]),
    column_labels: table.columns.slice(1),
    reading_method: 'Repère la ligne à gauche et la colonne en haut. Lis la case où elles se croisent.',
  };
}

/** Match school notation exactly, including case and units, while accepting equivalent Unicode accents. */
export function readTableCell(table: StudyTableData, rowLabel: string, columnLabel: string, glossary?: TableGlossary) {
  if (!table.double_entry) return undefined;
  const row = table.rows.find(row => row[0].normalize('NFC') === rowLabel.normalize('NFC'));
  const col = table.columns.findIndex((heading, i) => i > 0 && heading.normalize('NFC') === columnLabel.normalize('NFC'));
  if (!row || col < 0) return undefined;
  const value = row[col];
  const meaning = tableSymbolMeaning(value, glossary);
  return { row: row[0], column: table.columns[col], value_label: table.double_entry.value_label, value, ...(meaning && { meaning }) };
}
