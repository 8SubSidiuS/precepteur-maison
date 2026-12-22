'use client';
import { useState } from 'react';
import { useToolDraftStore } from '@/ui/outils/useToolDraft';
import { citationKey, initial, sketch, sketchPart, sketchModel } from './sketchWork';
import { mapBounds, type StudyMap } from '@/engines/lesson-visual/activities/schema';
import { mapFrame } from '@/engines/lesson-visual/activities/map-reading';
import { studyMapDrawing } from '@/engines/lesson-visual/activities/figures';
import { InlineSvgFigure } from './InlineSvgFigure';
import { useStudyState } from './useStudyState';
import { Button } from '@/ui/kit';

export function MapSketch({
  map,
  workKey,
  insert,
}: {
  map: StudyMap;
  workKey?: string;
  insert?: (s: string) => void;
}) {
  const [value, save] = useStudyState(
    workKey,
    sketchPart(map),
    initial,
    (v): v is typeof initial => sketch.safeParse(v).success
  );
  const [west, south, east, north] = mapBounds[map.base];
  const [lon, Lon] = useState((west + east) / 2),
    [lat, Lat] = useState((north + south) / 2);
  const [message, notify] = useState('');
  const places = map.places;
  function add(x: number, y: number) {
    if (!Number.isFinite(x) || !Number.isFinite(y) || x < west || x > east || y < south || y > north) {
      notify('Touche un endroit à l’intérieur de la carte.');
      return;
    }
    const p: [number, number] = [Math.round(x * 100) / 100, Math.round(y * 100) / 100];
    if (value.boundary.length >= 20 || value.boundary.some((v) => v[0] === p[0] && v[1] === p[1])) {
      notify('Choisis un autre endroit. Le contour peut avoir vingt points au maximum.');
      return;
    }
    save({ ...value, boundary: [...value.boundary, p] });
    notify('Point ajouté au contour.');
  }
  const {hasArea,hasFlow,figure,keyPoints,legend} = sketchModel(map,value);
  const frame = mapFrame(map.base);
  const markerSvg = value.boundary
    .map((p, i) => {
      const x = frame.left + (p[0] - frame.west) * frame.xScale,
        y = frame.top + (frame.north - p[1]) * frame.yScale;
      return (
        '<circle cx="' +
        x +
        '" cy="' +
        y +
        '" r="3.2" fill="#111" stroke="white"/><text x="' +
        (x + 4) +
        '" y="' +
        (y - 3) +
        '" font-size="9">' +
        (i + 1) +
        '</text>'
      );
    })
    .join('');
  const drawing = studyMapDrawing(figure).replace('</svg>', markerSvg + '</svg>');
  return (
    <details>
      <summary className="tap">{map.sketch_output && map.sketch_output !== 'practice' ? 'Construire mon croquis à rendre' : 'Construire mon croquis'}</summary>
      {map.sketch_output && map.sketch_output !== 'practice' &&
        <p className="my-2 rounded-btn bg-kelp-soft p-3 text-sm">Après le défi, choisis « Joindre mon croquis » ou prépare ta feuille.</p>}
      <p>
        Sur cette carte, trace le contour d’une zone ou une flèche entre deux lieux. Garde le document de départ
        pour comparer.
      </p>
      <div
        onClick={(e) => {
          const svg = e.currentTarget.querySelector('svg');
          const matrix = svg?.getScreenCTM();
          if (!svg || !matrix) return;
          const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse());
          add(frame.west + (p.x - frame.left) / frame.xScale, frame.north - (p.y - frame.top) / frame.yScale);
        }}
      >
        <InlineSvgFigure
          svg={drawing}
          description="Ma carte. Les points du contour et la flèche sont décrits ci-dessous."
        />
      </div>
      <fieldset className="space-y-2">
        <legend>Tracer le contour d’une zone</legend>
        <p>
          Touche la carte, point après point, pour faire le tour de la zone. Il faut au moins trois points.
          Tu peux aussi écrire la longitude et la latitude de chaque point, en degrés.
        </p>
        <label className="block">
          Longitude du point{' '}
          <input
            type="number"
            min={west}
            max={east}
            step="any"
            value={Number.isFinite(lon) ? lon : ''}
            onChange={(e) => Lon(e.currentTarget.valueAsNumber)}
          />
        </label>
        <label className="block">
          Latitude du point{' '}
          <input
            type="number"
            min={south}
            max={north}
            step="any"
            value={Number.isFinite(lat) ? lat : ''}
            onChange={(e) => Lat(e.currentTarget.valueAsNumber)}
          />
        </label>
        <Button onClick={() => add(lon, lat)}>Ajouter ce point</Button>
        {!!value.boundary.length && (
          <>
            <p>Points dans l’ordre · {keyPoints}</p>
            <Button onClick={() => save({ ...value, boundary: value.boundary.slice(0, -1) })}>
              Retirer le dernier point
            </Button>
          </>
        )}
        {value.boundary.length >= 3 && !hasArea && (
          <p>Tes points sont alignés : ils n’entourent aucune zone. Ajoute un point à côté de cette ligne.</p>
        )}
        <label className="block">
          Ce que représente ma zone{' '}
          <input
            maxLength={80}
            value={value.region}
            onChange={(e) => save({ ...value, region: e.target.value })}
          />
        </label>
      </fieldset>
      <fieldset className="space-y-2">
        <legend>Tracer une flèche entre deux lieux (un flux)</legend>
        {(['from', 'to'] as const).map((k) => (
          <label key={k} className="block">
            {k === 'from' ? 'Départ de ma flèche' : 'Arrivée de ma flèche'}{' '}
            <select
              value={value[k]}
              onChange={(e) => save({ ...value, [k]: Number(e.target.value), showFlow: false })}
            >
              {places.map((p, i) => (
                <option key={p.label} value={i}>
                  {p.label}
                </option>
              ))}
            </select>
          </label>
        ))}
        <label className="block">
          Ce que représente ma flèche{' '}
          <input
            maxLength={80}
            value={value.flow}
            onChange={(e) => save({ ...value, flow: e.target.value })}
          />
        </label>
        <Button
          disabled={value.from === value.to}
          onClick={() => save({ ...value, showFlow: !value.showFlow })}
        >
          {hasFlow ? 'Retirer ma flèche' : 'Tracer ma flèche'}
        </Button>
      </fieldset>
      {legend && <p>Ma légende · {legend}</p>}
      {insert && legend && <Button onClick={() => {
        if (workKey) useToolDraftStore.getState().setDraft(citationKey(workKey,map),legend);
        insert(legend);
      }}>Citer mon croquis dans ma réponse</Button>}
      <p role="status">{message}</p>
    </details>
  );
}
