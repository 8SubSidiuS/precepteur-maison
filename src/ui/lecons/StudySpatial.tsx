'use client';
import { useState } from 'react';
import { useStudyState } from './useStudyState';
import {
  foldNet,
  netDrawing,
  networkDrawing,
  type CubeNet,
  type StudyNetwork,
} from '@/engines/lesson-visual/activities/spatial-model';
import { InlineSvgFigure } from './InlineSvgFigure';
import { Button } from '@/ui/kit';
export function CubeStudy({ net, workKey }: { net: CubeNet; workKey?: string }) {
  const [choice, set] = useStudyState<number | undefined>(
      workKey,
      'patron/' + JSON.stringify(net),
      undefined,
      (v): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) < net.faces.length
    ),
    [checked, check] = useState(false);
  const face = net.faces[net.face_to_study].label,
    opposite = foldNet(net.faces.map((f) => f.cell)).opposite[net.face_to_study];
  return (
    <div className="space-y-2">
      <InlineSvgFigure
        svg={netDrawing(net, choice)}
        description={'Patron du cube. Les six cases sont décrites au-dessous.'}
      />
      <details>
        <summary className="tap">Lire les positions du patron</summary>
        {net.faces.map((f) => (
          <p key={f.label}>
            {f.label} · colonne {f.cell[0] + 1}, ligne {f.cell[1] + 1} depuis le haut
          </p>
        ))}
      </details>
      <p>
        Imagine que tu replies les carrés le long de leurs côtés communs. Quelle face sera en face de {face} ?
      </p>
      <label>
        Face opposée{' '}
        <select
          value={choice ?? ''}
          onChange={(e) => {
            set(e.target.value === '' ? undefined : Number(e.target.value));
            check(false);
          }}
        >
          <option value="">Choisir</option>
          {net.faces.map(
            (f, i) =>
              i !== net.face_to_study && (
                <option key={i} value={i}>
                  {f.label}
                </option>
              )
          )}
        </select>
      </label>
      <Button disabled={choice === undefined} onClick={() => check(true)}>
        Vérifier le pliage
      </Button>
      {checked && (
        <p role="status">
          {choice === opposite
            ? 'Ces deux faces sont opposées. Elles n’ont aucune arête en commun.'
            : `Une fois le cube replié, cette face touche ${face}. Cherche celle qui sera en face.`}
        </p>
      )}
    </div>
  );
}
export function NetworkStudy({
  network,
  workKey,
  insert,
}: {
  network: StudyNetwork;
  workKey?: string;
  insert?: (s: string) => void;
}) {
  const [route, set] = useStudyState<number[]>(
    workKey,
    'réseau/' + JSON.stringify(network),
    [],
    (v): v is number[] =>
      Array.isArray(v) &&
      v.length <= 24 &&
      v.every(
        (i, n, a) =>
          Number.isInteger(i) && network.links[i]?.from === (n ? network.links[a[n - 1]]?.to : network.start)
      )
  );
  const current = route.length ? network.links[route.at(-1)!].to : network.start;
  const title = (id: string) => network.nodes.find((n) => n.id === id)!.label;
  const trace = [
    title(network.start),
    ...route.map((i) => network.links[i].label + ' → ' + title(network.links[i].to)),
  ].join(' · ');
  return (
    <div className="space-y-2">
      <p>{network.arrow_meaning}</p>
      <InlineSvgFigure
        svg={networkDrawing(network, current)}
        description="Réseau de flèches. Chaque flèche a un numéro dans la liste."
      />
      <ol>
        {network.links.map((l, i) => (
          <li key={i}>
            {i + 1}. {title(l.from)} → {title(l.to)} · {l.label}
          </li>
        ))}
      </ol>
      <p>Tu es à {title(current)}. Choisis la flèche à suivre.</p>
      <div className="flex flex-wrap gap-2">
        {network.links.map(
          (l, i) =>
            l.from === current && (
              <Button disabled={route.length >= 24} key={i} onClick={() => set([...route, i])}>
                {l.label} → {title(l.to)}
              </Button>
            )
        )}
      </div>
      <p aria-live="polite">{trace}</p>
      {route.length > 0 && (
        <div className="flex gap-2">
          <Button onClick={() => set(route.slice(0, -1))}>Revenir d’un pas</Button>
          {insert && <Button onClick={() => insert(trace)}>Utiliser mon trajet</Button>}
        </div>
      )}
    </div>
  );
}
