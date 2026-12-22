'use client';
import { GeographicMap } from '@/ui/geographie/GeographicMap';
import { annotationGroups } from '@/engines/lesson-visual/activities/text';
import { useId, useMemo, useState } from 'react';
import { ArtworkCredit } from './ArtworkCredit';
import { artworks, artworkPath } from '@/engines/lesson-visual/activities/artworks';
import { markers, placeDrawing } from '@/engines/lesson-visual/activities/figures';
import type { ActivityOf } from '@/engines/lesson-visual/activities/schema';
import { cn } from '@/ui/cn';
import { useStudyState } from '../useStudyState';
import { emptyPins, validPins, placePin, pinHint, visualPart, type Pins } from './visualWork';
import { Button } from '@/ui/kit';

export function Picture({ drawing, alt }: { drawing: string; alt: string }) {
  const rawId = useId();
  const inlineSvg = useMemo(() => {
    const prefix = 'svg-' + rawId.replace(/[^a-zA-Z0-9_-]/g, '');
    return drawing
      .replace(/\bid="([a-zA-Z0-9_-]+)"/g, `id="${prefix}-$1"`)
      .replace(/url\(#([a-zA-Z0-9_-]+)\)/g, `url(#${prefix}-$1)`)
      .replace(
        /^<svg\b([^>]*)>/,
        (_, attrs: string) =>
          `<svg${attrs.replace(/\s+(?:width|height)="[^"]*"/g, '')} aria-hidden="true" focusable="false">`
      );
  }, [drawing, rawId]);

  return (
    <div
      role="img"
      aria-label={alt}
      className="block w-full overflow-hidden rounded-btn border border-line/70 [&>svg]:block [&>svg]:h-auto [&>svg]:w-full [&_text]:font-body"
      dangerouslySetInnerHTML={{ __html: inlineSvg }}
    />
  );
}

export function Placement({
  activity: a, workKey,
  onAttempt,
  stacked = false,
}: {
  activity: ActivityOf<'map' | 'diagram' | 'annotation'>;
  workKey?: string;
  onAttempt?: () => void;
  stacked?: boolean;
}) {
  const items = a.type === 'annotation' ? a.segments.map((s) => s.tag) : markers(a).map((p) => p.label);
  const totalTargets = items.filter(Boolean).length;
  const [pins, setPins] = useStudyState(a.type === 'map' ? workKey : undefined, visualPart(a),
    emptyPins(items.length), (v): v is Pins => validPins(v,items.length));
  const [other, save] = useState<number[]>([]);
  const solved = a.type === 'map' ? pins.current.flatMap((v,i)=>v===i ? [i] : []) : other;
  const lastMiss = pins.current.findIndex((v,i)=>v!==-1 && v!==i);
  const retrying = a.type==='map' && lastMiss>=0;
  const [selected, choose] = useState(retrying ? a.places[lastMiss].label : ''),
    [feedback, report] = useState(retrying ? pinHint(a, lastMiss, pins.current[lastMiss]) : '');
  const choices = [...new Set(items.filter((s): s is string => !!s))].sort((x, y) => x.localeCompare(y, 'fr'));
  const chooseable = (s: string) => items.some((v, i) => v === s && !solved.includes(i));
  const allSolved = solved.length === totalTargets;

  function place(index: number, value = selected) {
    if (!value) {
      report('Choisis d’abord une étiquette au-dessus.');
      return;
    }
    if (!choices.includes(value) || !chooseable(value) || solved.includes(index) || !items[index]) return;
    onAttempt?.();
    const labelIndex=items.indexOf(value);
    if (a.type==='map') setPins(prev=>placePin(prev,labelIndex,index));
    if (items[index] !== value) {
      choose(value);
      report(a.type === 'map' ? pinHint(a,labelIndex,index) : a.type === 'annotation' ? 'Essaie « ' + value + ' » sur un autre groupe de mots.'
        : 'Cherche un autre repère pour « ' + value + ' ».');
      return;
    }
    const next = [...solved, index];
    if (a.type!=='map') save(next);
    choose('');
    report(
      next.length === totalTargets
        ? a.type === 'map' ? 'Tout est bien placé ! Tu peux explorer les lieux.'
          : a.type === 'annotation' ? 'Chaque étiquette est au bon endroit dans la phrase !'
            : 'Tout est bien placé sur le schéma !'
        : 'Bien placé !'
    );
  }

  const drop = (e: React.DragEvent, index: number) => {
    e.preventDefault();
    place(index, e.dataTransfer.getData('text/plain'));
  };

  const stepPrompt = selected
    ? a.type === 'annotation' ? `Touche les mots qui correspondent à « ${selected} ».`
      : `Touche le repère où va « ${selected} ».`
    : 'Choisis une étiquette.';

  const numbered = !allSolved && <details className={cn('child-options', a.type === 'map' && 'map-numbers')}>
        <summary>Placer avec les numéros</summary>
        <div className="flex flex-wrap gap-2">
          {items.map((s, i) => solved.includes(i)
            ? <span key={i} className="inline-flex min-h-11 items-center gap-1 rounded-btn bg-kelp-soft px-3">{i + 1} · {s}</span>
            : <Button key={i} size="sm" variant="secondary" disabled={!selected} onClick={() => place(i)}>
                Placer sur {i + 1}
              </Button>)}
        </div>
      </details>;
  const labels = !allSolved && <>
    <div className="flex flex-wrap items-center justify-between gap-x-2">
      <p className="font-medium text-ink" aria-live="polite">
        {a.type === 'map' && feedback ? feedback : stepPrompt}
      </p>
      {a.type === 'map' && <p className="text-sm text-ink-soft">Repères trouvés · {solved.length} sur {totalTargets}</p>}
    </div>
    <div className="flex flex-wrap gap-2">
      {choices.map(s => (
        <Button size="sm" key={s} variant={selected === s ? 'primary' : 'secondary'}
          disabled={!chooseable(s)} aria-pressed={selected === s} draggable
          onDragStart={e => {
            e.dataTransfer.setData('text/plain', s);
            choose(s);
            report('');
          }}
          onClick={() => {
            choose(selected === s ? '' : s);
            report('');
          }}>
          {s}
        </Button>
      ))}
      {a.type === 'map' && numbered}
    </div>
  </>;
  const result = <>
    {a.type !== 'map' && <p role="status" className="font-medium text-ink empty:hidden">{feedback}</p>}
    {a.type==='map' && lastMiss>=0 && (!selected || selected===items[lastMiss]) && <details key={lastMiss} className="child-options">
      <summary>Voir où placer {items[lastMiss]}</summary>
      <p>{items[lastMiss]} va sur le repère {lastMiss+1}. Le repère {pins.current[lastMiss]+1} correspond à {items[pins.current[lastMiss]]}.</p>
    </details>}
    {(solved.length > 0 || lastMiss>=0) && <Button size="sm" variant="ghost" onClick={() => {
      if (a.type==='map') setPins(emptyPins(items.length));
      else save([]);
      choose('');
      report('');
    }}>Recommencer le placement</Button>}
  </>;
  const controlsBlock = (
    <div className="min-w-0 space-y-2">
      {labels}
      {a.type === 'map' && allSolved && <p role="status" className="font-medium text-ink">Tout est bien placé ! Tu peux explorer les lieux.</p>}
      {a.type !== 'map' && numbered}
      {a.type !== 'map' && result}
    </div>
  );

  if (a.type === 'annotation') {
    return (
      <div className="space-y-3">
        {labels}
        <div className="flex flex-wrap items-center gap-2">
          {annotationGroups(a.segments).map(({ index: i, ...s }) =>
            s.tag ? (
              <button
                type="button"
                key={i}
                className={cn(
                  'tap min-h-11 rounded-btn border-2 px-3 py-2 text-left transition-colors cursor-pointer',
                  solved.includes(i)
                    ? 'border-kelp bg-kelp-soft/60 text-ink cursor-default'
                    : selected
                      ? 'border-accent bg-accent-soft/40 text-ink hover:bg-accent-soft'
                      : 'border-line bg-raised text-ink hover:border-ink-faint'
                )}
                disabled={solved.includes(i)}
                onClick={() => place(i)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => drop(e, i)}
              >
                <span>{s.text}</span>
                {solved.includes(i) && <strong className="ml-1.5 text-kelp">· {s.tag}</strong>}
              </button>
            ) : (
              <span key={i} className="px-1 text-ink">
                {s.text}
              </span>
            )
          )}
        </div>
        {result}
      </div>
    );
  }

  const flat = (
    <div className="min-w-0 space-y-2">
      <div className="relative">
        {a.type === 'diagram' && a.image && (
          <img
            src={artworkPath(a.image)}
            className="absolute inset-0 h-full w-full rounded-btn object-contain"
            alt={artworks[a.image].title}
          />
        )}
        <div className="relative">
          <Picture
            drawing={placeDrawing(a, solved)}
            alt={
              a.type === 'map'
                ? 'Carte avec repères et étiquettes placées directement sur les lieux'
                : 'Schéma avec repères et étiquettes placées directement sur les zones'
            }
          />
        </div>
        {markers(a).map((p, i) => {
          const isSolved = solved.includes(i);
          return (
            <button
              type="button"
              key={i}
              aria-label={
                isSolved
                  ? `Repère ${i + 1} : ${p.label} (placé)`
                  : selected
                    ? `Placer « ${selected} » sur le repère ${i + 1}`
                    : `Repère ${i + 1}`
              }
              disabled={isSolved}
              className={cn(
                'tap absolute min-h-11 min-w-11 -translate-x-1/2 -translate-y-1/2 rounded-full transition-colors focus-visible:outline-accent',
                !isSolved && selected && 'cursor-pointer ring-2 ring-accent bg-accent/15 hover:bg-accent/25'
              )}
              style={{ left: p.x / 3.6 + '%', top: p.y / 2.2 + '%' }}
              onClick={() => place(i)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => drop(e, i)}
            />
          );
        })}
      </div>
      {a.type === 'diagram' && a.image && (
        <ArtworkCredit image={a.image} />
      )}
    </div>
  );
  if (a.type === 'map') return (
    <div className="space-y-3">
      {controlsBlock}
      <GeographicMap key={JSON.stringify(a)} map={a} flat={flat} exercise={{ selected, solved, place, controls: <>{controlsBlock}{result}</> }} />
      {result}
    </div>
  );
  return (
    <div className={stacked ? 'space-y-3' : 'grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]'}>
      {flat}
      {controlsBlock}
    </div>
  );
}
