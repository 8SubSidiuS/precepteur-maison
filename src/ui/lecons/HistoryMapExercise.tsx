'use client';
import { useLayoutEffect, useRef, useState } from 'react';
import { displayedMapPlaces, mapDrawing, mapLabels, mapShortNames, marker, pinNumber } from '@/engines/lesson-visual/orient-map';
import type { Place } from '@/engines/lesson-visual/lab-recipe';
import { useStudyState } from './useStudyState';
import { visualPart } from './activities/visualWork';
import { Button } from '@/ui/kit';
import { InlineSvgFigure } from './InlineSvgFigure';

const placeHints: Record<Place, string> = {
  mediterranee: 'Cette mer occupe la grande étendue bleue en haut à gauche.',
  mer_rouge: 'Cette mer est longue et étroite. Elle se trouve en bas, à droite de l’Égypte.',
  egypte: 'La bande verte suit le Nil, dans la partie gauche de la carte.',
  nil: 'Ce fleuve traverse l’Égypte et se divise près de la Méditerranée.',
  mesopotamie: 'Cette région fertile se trouve entre les deux fleuves, à droite.',
  tigre: 'Des deux fleuves à droite, c’est celui qui passe le plus au nord-est (en haut à droite).',
  euphrate: 'Des deux fleuves à droite, c’est celui qui passe le plus au sud-ouest (en bas à gauche).',
};

// Describe the same landmarks that a sighted child can use before guessing.
const pinDescriptions: Record<Place, string> = {
  mediterranee: 'Une grande étendue d’eau en haut à gauche.',
  mer_rouge: 'Une mer étroite entre deux bandes de terre, en bas de la carte.',
  egypte: 'Une bande de terre fertile au bord d’un fleuve, à gauche.',
  nil: 'Le fleuve de gauche. Il se divise en plusieurs bras avant la mer.',
  mesopotamie: 'Une région de terre fertile entre deux fleuves, à droite.',
  tigre: 'Le fleuve au nord-est des deux fleuves voisins.',
  euphrate: 'Le fleuve au sud-ouest des deux fleuves voisins.',
};

export function HistoryMapExercise({ places, workKey, onAttempt }: { workKey?: string; places: Place[]; onAttempt?: () => void }) {
  type Work={index:number;choice:Place|null};
  const [{index,choice},save]=useStudyState<Work>(workKey,visualPart(places),{index:0,choice:null},(v):v is Work=>{
    const w=v as Work;
    return !!w && Number.isInteger(w.index) && w.index>=0 && w.index<=places.length &&
      (w.choice===null || (w.index<places.length && displayedMapPlaces(places).includes(w.choice)));
  });
  const [hint, showHint] = useState(false);
  const [review, setReview] = useState<Place | null>(null);
  const target = places[index];
  const complete = index === places.length;
  const correct = !complete && choice === target;
  const solved = places.slice(0, index + (correct ? 1 : 0));
  const candidatePins = [...displayedMapPlaces(places)].sort((a, b) => pinNumber(a) - pinNumber(b));
  const observed = complete ? review : correct ? target : null;
  const root = useRef<HTMLDivElement>(null);
  const keyboard = useRef(false);

  useLayoutEffect(() => {
    if (!keyboard.current) return;
    keyboard.current = false;
    const selector = complete ? '[data-review][aria-pressed="true"]' : correct ? '[data-next]' : '[data-pin]:enabled';
    root.current?.querySelector<HTMLButtonElement>(selector)?.focus();
  }, [correct, complete, index]);

  function pick(id: Place, fromKeyboard: boolean) {
    keyboard.current = fromKeyboard && id === target;
    save({index,choice:id});
    showHint(id !== target);
    onAttempt?.();
  }

  return <div ref={root} className="min-w-0 space-y-3">
    <p className="font-semibold text-ink">
      {complete ? 'Bravo, tous les noms sont écrits directement sur la carte !'
        : `Lieu ${index + 1} sur ${places.length} · Trouve ${mapLabels[target]}.`}
    </p>
    <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
      <div className="min-w-0 space-y-2">
        <div className="relative isolate">
          <InlineSvgFigure svg={mapDrawing(solved, candidatePins, !complete && !correct ? choice : null, observed)}
            description={'Carte de l’Orient ancien. Le nord est en haut.' + (observed ? ' Lieu mis en évidence : ' + mapShortNames[observed] + '.' : '')} />
          {candidatePins.map(id => {
            const [x, y] = marker(id);
            const done = solved.includes(id);
            return <button key={id} type="button" data-pin aria-label={done ? `Repère trouvé : ${mapShortNames[id]}` : `Repère ${pinNumber(id)}`}
              aria-description={pinDescriptions[id]} disabled={complete || correct || done} onClick={e => pick(id, e.detail === 0)}
              style={{ left: `${x / 5}%`, top: `${y / 3.84}%` }}
              className="tap absolute size-11 -translate-x-1/2 -translate-y-1/2 cursor-pointer rounded-full active:bg-ink/10 focus-visible:z-10 focus-visible:outline-4 disabled:pointer-events-none" />;
          })}
        </div>
        <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs font-medium text-ink-soft" aria-label="Légende de la carte">
          <span className="inline-flex items-center gap-1"><i aria-hidden="true" className="size-3 rounded-sm bg-[#b0c68b]" />Régions fertiles</span>
          <span className="inline-flex items-center gap-1"><i aria-hidden="true" className="h-0.5 w-4 bg-[#1f638d]" />Fleuves</span>
          <span className="inline-flex items-center gap-1"><i aria-hidden="true" className="size-3 rounded-sm bg-[#b9dded]" />Mers</span>
        </div>
      </div>
      <div className="min-w-0 space-y-2">
        {!complete && !correct && <Button variant="secondary" size="sm" aria-expanded={hint} onClick={() => showHint(!hint)}>{hint ? 'Masquer l’indice' : 'Voir un indice'}</Button>}
        <p role="status" className="text-sm font-medium text-ink empty:hidden">
          {correct ? `Bien placé ! ${placeHints[target]}`
            : !complete && hint ? `${choice ? 'Essaie un autre numéro. ' : ''}Indice · ${placeHints[target]}`
            : !complete && choice ? 'Essaie un autre numéro.' : observed ? placeHints[observed] : ''}
        </p>
        {correct && <Button data-next variant="primary" onClick={e => {
          keyboard.current = e.detail === 0;
          save({index:index+1,choice:null});
          showHint(false);
          setReview(target);
        }}>{index === places.length - 1 ? 'Terminer la carte' : 'Lieu suivant'}</Button>}
        {complete && <>
          <div role="group" aria-label="Revoir un lieu sur la carte" className="flex flex-wrap gap-2">
            {places.map(id => <Button key={id} data-review size="sm" variant={review === id ? 'soft' : 'secondary'}
              aria-pressed={review === id} onClick={() => setReview(id)}>{mapShortNames[id]}</Button>)}
          </div>
          <Button size="sm" variant="ghost" onClick={e => {
            keyboard.current = e.detail === 0; save({index:0,choice:null}); setReview(null); showHint(false);
          }}>Recommencer la carte</Button>
        </>}
      </div>
    </div>
  </div>;
}
