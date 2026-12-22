'use client';
import { useId } from 'react';
import { useStudyPosition } from './StudyPosition';
import { readTableCell, readTableRow, tableAxes, type StudyTableData } from '@/shared/agent/study-table';
import { cn } from '@/ui/cn';

export function StudyTable({ title, table, glossary, positionKey }: { positionKey?: string; title: string; table: StudyTableData; glossary?: { term: string; meaning: string }[] }) {
  const [rowLabel, setRow] = useStudyPosition(positionKey && positionKey + '/row', '');
  const [columnLabel, setColumn] = useStudyPosition(positionKey && positionKey + '/column', '');
  const [rowNumber, setRowNumber] = useStudyPosition(positionKey && positionKey + '/number', 0);
  const guideId = useId();
  const axes = tableAxes(table);
  const cell = axes && readTableCell(table, rowLabel, columnLabel, glossary);
  const reading = readTableRow(table, rowNumber, glossary);
  const selectStyle = 'tap mt-1 block min-h-11 w-full min-w-0 rounded-btn border border-line bg-surface px-2 text-ink';
  const headerStyle = 'border-b border-line bg-surface p-2 text-start';
  return <>
    {axes && <div id={guideId} className="reading space-y-1">
      <p className="font-medium">{axes.value_label}</p>
      <p className="text-sm text-ink-soft">{axes.reading_method}</p>
    </div>}
    <div className="max-w-full overflow-x-auto" role="region" aria-label={'Tableau · ' + title} tabIndex={0}>
      <table className="w-full border-collapse text-start text-sm tabular-nums" aria-describedby={axes && guideId}>
        <caption className="sr-only">{title}</caption>
        {axes && <><colgroup span={1} /><colgroup span={axes.column_labels.length} /></>}
        <thead>
          {axes && <tr>
            <th scope="col" rowSpan={2} className={headerStyle}>{axes.row_axis}</th>
            <th scope="colgroup" colSpan={axes.column_labels.length} className={headerStyle}>{axes.column_axis}</th>
          </tr>}
          <tr>{(axes?.column_labels ?? table.columns).map((col, i) => <th key={i} scope="col"
            className={cn(headerStyle, axes && col.length <= 6 && 'whitespace-nowrap')}>{col}</th>)}</tr>
        </thead>
        <tbody>{table.rows.map((row, i) => <tr key={i}>{row.map((value, j) => axes && j === 0
          ? <th key={j} scope="row" className="border-b border-line/60 bg-surface p-2 text-start align-top">{value}</th>
          : <td key={j} className={cn('border-b border-line/60 p-2 align-top', cell && cell.row === row[0] && cell.column === table.columns[j] && 'bg-accent-soft font-bold ring-2 ring-inset ring-accent')}>{value}</td>
        )}</tr>)}</tbody>
      </table>
    </div>
    <details>
      <summary className="tap cursor-pointer font-medium">Lire une ligne à la fois</summary>
      <label className="mt-2 block text-sm font-medium">Ligne du tableau
        <select className={selectStyle} value={rowNumber} onChange={event => setRowNumber(Number(event.target.value))}>
          <option value={0}>Choisir une ligne</option>
          {table.rows.map((row, i) => <option key={i} value={i + 1}>{i + 1} · {row[0]}</option>)}
        </select>
      </label>
      <div aria-live="polite" aria-atomic="true">
        {reading && <div className="reading mt-2 space-y-2 rounded-btn bg-surface p-3">
          {reading.value_label && <p className="font-medium">{reading.value_label}</p>}
          <dl className="space-y-2">{reading.cells.map(({ column, value, meaning }, i) => <div key={i}>
            <dt className="text-sm text-ink-soft">{column}</dt>
            <dd className="break-words whitespace-pre-wrap">{value}{meaning && <span className="block text-sm">{meaning}</span>}</dd>
          </div>)}</dl>
        </div>}
      </div>
    </details>
    {axes && <details>
      <summary className="tap cursor-pointer font-medium">Croiser une ligne et une colonne</summary>
      <div className="mt-2 grid gap-2 sm:grid-cols-2">
        <label className="min-w-0 text-sm font-medium">Ligne · {axes.row_axis}
          <select className={selectStyle} value={rowLabel} onChange={event => setRow(event.target.value)}>
            <option value="">Choisir une ligne</option>
            {axes.row_labels.map(label => <option key={label} value={label}>{label}</option>)}
          </select>
        </label>
        <label className="min-w-0 text-sm font-medium">Colonne · {axes.column_axis}
          <select className={selectStyle} value={columnLabel} onChange={event => setColumn(event.target.value)}>
            <option value="">Choisir une colonne</option>
            {axes.column_labels.map(label => <option key={label} value={label}>{label}</option>)}
          </select>
        </label>
      </div>
      <output aria-live="polite" aria-atomic="true" className="reading mt-2 block empty:mt-0">
        {cell && <><span>{cell.row} · {cell.column}</span><br />{cell.value_label} · <strong>{cell.value}</strong>
          {cell.meaning && <span className="block text-sm">{cell.meaning}</span>}</>}
      </output>
    </details>}
  </>;
}
