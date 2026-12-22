'use client';
import { useStudyState } from './useStudyState';
import { modelMax, modelView, type ScienceModel } from '@/engines/lesson-visual/activities/science-model';
import { InlineSvgFigure } from './InlineSvgFigure';
export function StudyModel({
  recipe,
  workKey,
  insert,
}: {
  recipe: ScienceModel;
  workKey?: string;
  insert?: (s: string) => void;
}) {
  const [n, set] = useStudyState<number>(
    workKey,
    'modèle/' + JSON.stringify(recipe),
    recipe.model === 'mirror' ? recipe.angle : 0,
    (v): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= modelMax(recipe)
  );
  const v = modelView(recipe, n);
  return (
    <div className="space-y-2">
      <label>
        {v.control} · {n}
        <input
          className="block w-full"
          type="range"
          min={0}
          max={modelMax(recipe)}
          value={n}
          onChange={(e) => set(Number(e.target.value))}
        />
      </label>
      <InlineSvgFigure
        svg={v.drawing}
        description={v.control + ' · ' + n + '. Les observations sont décrites sous la figure.'}
      />
      <ul>
        {v.observations.map((o, i) => (
          <li key={i}>{o}</li>
        ))}
      </ul>
      {insert && (
        <button type="button" className="tap underline" onClick={() => insert(v.observations.at(-1)!)}>
          Citer la dernière observation
        </button>
      )}
    </div>
  );
}
