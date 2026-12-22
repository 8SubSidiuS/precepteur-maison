'use client';
import { useId, useState } from 'react';
import { chartDrawing } from '@/engines/lesson-visual/activities/figures';
import { spokenChart, chartNumber, chartReadingMethod, chartReadings, inverseChartReadingMethod, readChartPoints, withUnit, type ChartLookup } from '@/engines/lesson-visual/activities/chart-reading';
import type { StudyChart as ChartData } from '@/engines/lesson-visual/activities/schema';
import { Button, ReadAloudButton } from '@/ui/kit';
import { InlineSvgFigure } from './InlineSvgFigure';
import { StudyTable } from './StudyTable';
import { decimalInput, fieldStyle } from './activities/Answers';

export function StudyChart({ chart, title, context }: { chart: ChartData; title: string; context: string }) {
  const valuesId = useId();
  const [axis, setAxis] = useState<ChartLookup['axis']>('x');
  const [entry, setEntry] = useState('');
  const [checked, setChecked] = useState(false);
  const number = decimalInput(entry);
  const reading = checked && Number.isFinite(number) ? readChartPoints(chart, { axis, value: number }) : undefined;
  const x = withUnit(chart.x_label, chart.x_unit), y = withUnit(chart.y_label, chart.unit);
  const given = axis === 'x' ? x : y;
  const values = Array.from(new Set(chart.data.map(point => point[axis]))).sort((a, b) => a - b);
  const table = chartReadings(chart);
  function reset() { setEntry(''); setChecked(false); }

  return <>
    <InlineSvgFigure svg={chartDrawing(chart, true, reading)}
      description={title + '. En bas, ' + x + '. À gauche, ' + y + '.' + (reading ? ' ' + reading.readout : '')} />
    <p className="reading text-sm text-ink-soft">{axis === 'x' ? chartReadingMethod : inverseChartReadingMethod}</p>
    <details onToggle={event => { if (!event.currentTarget.open) { setAxis('x'); reset(); } }}>
      <summary className="tap cursor-pointer py-2 font-medium">Suivre les points mesurés</summary>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="min-w-0 text-sm font-medium">Je pars de l’axe
          <select className={fieldStyle + ' mt-1'} value={axis} onChange={event => {
            setAxis(event.target.value === 'y' ? 'y' : 'x'); reset();
          }}>
            <option value="x">Du bas · {x}</option>
            <option value="y">De gauche · {y}</option>
          </select>
        </label>
        <label className="min-w-0 text-sm font-medium">Valeur · {given}
          <input className={fieldStyle + ' mt-1'} list={valuesId} type="text"
            inputMode={values.some(value => value < 0) ? 'text' : 'decimal'} autoComplete="off" value={entry}
            onChange={event => { setEntry(event.target.value); setChecked(false); }}
            onKeyDown={event => {
              if (event.key === 'Enter' && !event.nativeEvent.isComposing) { event.preventDefault(); setChecked(true); }
            }} />
        </label>
        <datalist id={valuesId}>{values.map(v => <option key={v} value={chartNumber(v)} />)}</datalist>
      </div>
      <Button className="mt-2" size="sm" onClick={() => setChecked(true)}>Repérer sur le graphique</Button>
      <output aria-live="polite" aria-atomic="true" className="reading mt-2 block empty:mt-0">
        {checked && (reading?.readout ?? 'Écris un nombre dans l’unité indiquée, par exemple 1,5.')}
        {reading?.matches.length === 0 && chart.style === 'line' && <span className="block text-sm">Les traits relient les relevés. Seuls les points marquent une mesure.</span>}
      </output>
    </details>
    <details>
      <summary className="tap cursor-pointer font-medium">Lire les mesures en tableau</summary>
      <StudyTable title={'Mesures · ' + title} table={{ type: 'table', ...table }} />
      <ReadAloudButton text={spokenChart(chart, context)} label="Écouter les mesures" about={title} />
    </details>
  </>;
}
