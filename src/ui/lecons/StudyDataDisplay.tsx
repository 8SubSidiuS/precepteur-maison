'use client';
import { useState } from 'react';
import {
  dataDrawing,
  dataTable,
  type DataDisplay,
  type Plotted,
} from '@/engines/lesson-visual/activities/data-display';
import { InlineSvgFigure } from './InlineSvgFigure';
import { StudyTable } from './StudyTable';
import { chartNumber } from '@/engines/lesson-visual/activities/chart-reading';
import { decimalInput, fieldStyle } from './activities/Answers';
import { Button } from '@/ui/kit';
import { useToolDraft } from '@/ui/outils/useToolDraft';

const empty: Plotted[] = [];
function valid(value: unknown): value is Plotted[] {
  return (
    Array.isArray(value) &&
    value.length <= 48 &&
    value.every(
      (p) =>
        p &&
        Number.isInteger(p.series) &&
        Number.isInteger(p.index) &&
        Number.isFinite(p.value) &&
        Math.abs(p.value) <= 1e8
    )
  );
}
export function StudyDataDisplay({
  data,
  title,
  workKey,
}: {
  data: DataDisplay;
  title: string;
  workKey?: string;
}) {
  const [local, setLocal] = useState(empty);
  const [saved, store] = useToolDraft('graphique/' + workKey + '/' + JSON.stringify(data), empty, valid);
  const points = workKey ? saved : local,
    set = workKey ? store : setLocal;
  const [series, S] = useState(0),
    [index, I] = useState(0),
    [input, V] = useState(''),
    [feedback, F] = useState('');
  const [style, changeStyle] = useState(data.representation);
  const graph = { ...data, representation: style };
  return (
    <div className="space-y-3">
      <StudyTable title={title} table={{ type: 'table', ...dataTable(data) }} />
      {data.task === 'plot' && (data.tolerance ?? 0) > 0 && (
        <p>
          Ton point peut s’écarter de la mesure de {chartNumber(data.tolerance ?? 0)} {data.unit} au maximum.
        </p>
      )}
      <label>
        Type de graphique{' '}
        <select value={style} onChange={(e) => changeStyle(e.target.value as typeof style)}>
          <option value="bars">Barres</option>
          {data.x.every((x, i) => typeof x === 'number' && (!i || x > Number(data.x[i - 1]))) && (
            <>
              <option value="line">Courbes</option>
              <option value="scatter">Nuage de points</option>
            </>
          )}
          {data.representation === 'pie' && <option value="pie">Diagramme circulaire</option>}
        </select>
      </label>
      <InlineSvgFigure
        svg={dataDrawing(graph, data.task === 'plot' ? points : undefined)}
        description={
          title + '. ' + data.x_label + ' et ' + data.y_label + '. Les valeurs figurent dans le tableau.'
        }
      />
      {data.task === 'plot' && (
        <fieldset className="space-y-2">
          <legend>Construire mon graphique</legend>
          <p>
            Choisis une série (une colonne du tableau), puis une ligne. Lis le nombre écrit à leur croisement et
            écris-le ici.
          </p>
          <label>
            Série{' '}
            <select
              value={series}
              onChange={(e) => {
                S(Number(e.target.value));
                F('');
              }}
            >
              {data.series.map((s, i) => (
                <option key={i} value={i}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            {data.x_label} {data.x_unit}{' '}
            <select
              value={index}
              onChange={(e) => {
                I(Number(e.target.value));
                F('');
              }}
            >
              {data.x.map((x, i) => (
                <option key={i} value={i}>
                  {typeof x === 'number' ? chartNumber(x) : x}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            {data.y_label} {data.unit}{' '}
            <input
              className={fieldStyle}
              value={input}
              inputMode="decimal"
              onChange={(e) => {
                V(e.target.value);
                F('');
              }}
            />
          </label>
          <Button
            onClick={() => {
              const n = decimalInput(input);
              if (!Number.isFinite(n) || Math.abs(n) > 1e8) {
                F('Écris la valeur de ta mesure en chiffres.');
                return;
              }
              set((prev) => [
                ...prev.filter((p) => p.series !== series || p.index !== index),
                { series, index, value: n },
              ]);
              F(
                Math.abs(n - data.series[series].values[index]) <= (data.tolerance ?? 0)
                  ? 'Le point correspond à la mesure.'
                  : 'Relis le tableau. Cherche la case où se croisent cette série et cette ligne, puis replace le point.'
              );
            }}
          >
            Placer le point
          </Button>
          <p role="status">{feedback}</p>
          <p>
            {points.length} sur {data.series.length * data.x.length} points placés.
          </p>
        </fieldset>
      )}
    </div>
  );
}
