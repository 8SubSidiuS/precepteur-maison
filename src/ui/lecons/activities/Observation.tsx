'use client';
import { useRef, useState, type PointerEvent } from 'react';
import { cellParts, dials, horizonY, lens, observe, sampleDials, trackFrame, type CellPart } from '@/engines/lesson-visual/activities/observation';
import type { ActivityOf } from '@/engines/lesson-visual/activities/schema';
import { Button } from '@/ui/kit';
import { Picture } from './Placement';

type Observed = ActivityOf<'light_mix' | 'perspective' | 'microscope'>;
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

function DragSurface({ activity, values, onChange, onAttempt }: {
  activity: ActivityOf<'microscope' | 'perspective'>;
  values: number[];
  onChange: (next: number[]) => void;
  onAttempt?: () => void;
}) {
  const area = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; left: number; top: number; x: number; y: number; scale: number; moved: boolean } | null>(null);
  const micro = activity.type === 'microscope';

  function start(e: PointerEvent<HTMLDivElement>) {
    if (e.button !== 0 || !e.isPrimary || drag.current) return;
    const width = area.current?.getBoundingClientRect().width;
    if (!width) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = {
      id: e.pointerId, left: e.clientX, top: e.clientY, scale: 360 / width,
      x: values[micro ? 1 : 0], y: values[micro ? 2 : 1], moved: false,
    };
  }

  function move(e: PointerEvent<HTMLDivElement>) {
    const d = drag.current;
    if (!d || e.pointerId !== d.id) return;
    const dx = (e.clientX - d.left) * d.scale, dy = (e.clientY - d.top) * d.scale;
    d.left = e.clientX;
    d.top = e.clientY;
    const x = micro ? clamp(d.x - dx / values[0], 0, 100) : clamp(d.x + dx / 3.6, 10, 90);
    const y = micro ? clamp(d.y - dy / values[0], 0, 100) : clamp(d.y + dy * 100 / trackFrame.height, 10, 80);
    if (x === d.x && y === d.y) return;
    d.x = x;
    d.y = y;
    onChange(micro ? [values[0], x, y] : [x, y]);
    if (!d.moved) { d.moved = true; onAttempt?.(); }
  }

  function finish(e: PointerEvent<HTMLDivElement>) {
    if (drag.current?.id === e.pointerId) drag.current = null;
  }

  return <div ref={area} aria-hidden="true" className="pointer-events-none absolute inset-px">
    <div data-gesture={activity.type} className="pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 touch-none select-none cursor-grab active:cursor-grabbing"
      style={micro ? {
        left: '50%', top: (100 * lens.cy / lens.height) + '%', width: (200 * lens.radius / 360) + '%',
        height: (200 * lens.radius / lens.height) + '%', clipPath: 'circle(50%)',
      } : { left: values[0] + '%', top: (100 * horizonY(values[1]) / trackFrame.viewHeight) + '%', width: 44, height: 44, borderRadius: '50%' }}
      onPointerDown={start} onPointerMove={move}
      onPointerUp={e => { move(e); finish(e); }} onPointerCancel={finish} onLostPointerCapture={finish} />
  </div>;
}

export function Observation({ activity: a, onAttempt, stacked = false }: {
  activity: Observed;
  onAttempt?: () => void;
  stacked?: boolean;
}) {
  const [values, setValues] = useState(() => sampleDials(a, false));
  const [part, setPart] = useState<CellPart>('wall');
  const view = observe(a, values, part);
  const controls = dials(a);
  function change(index: number, next: number) {
    setValues(previous => previous.map((v, i) => i === index ? next : v));
    onAttempt?.();
  }
  function slider(i: number) {
    const d = controls[i];
    const value = Math.round(values[i]);
    const spatial = a.type !== 'light_mix';
    const name = a.type === 'perspective' ? ['Position du point F', 'Hauteur de l’horizon'][i] : d.label;
    const ends = i === (a.type === 'microscope' ? 1 : 0) ? ['Gauche', 'Droite'] : ['Haut', 'Bas'];
    return <label className="block space-y-1" key={d.label}>
      <span className="flex flex-wrap items-baseline justify-between gap-x-2">
        <span className="font-medium text-ink">{name}</span>
        <span className="text-sm tabular-nums text-ink-soft">{value} {d.unit}</span>
      </span>
      <input className="block min-h-11 w-full accent-accent" type="range" aria-label={name}
        min={d.min} max={d.max} step={d.step} value={value} aria-valuetext={value + ' ' + d.unit}
        style={a.type === 'light_mix' ? { accentColor: ['#b54735', '#357649', '#406fa8'][i] } : undefined}
        onChange={e => change(i, e.currentTarget.valueAsNumber)} />
      {spatial && <span aria-hidden="true" className="flex justify-between text-xs text-ink-soft"><span>{ends[0]}</span><span>{ends[1]}</span></span>}
    </label>;
  }
  return <div className={stacked ? 'space-y-3' : 'grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]'}>
    <div className="min-w-0 space-y-2">
      <div className="relative">
        <Picture drawing={view.drawing} alt={view.alt} />
        {a.type !== 'light_mix' && <DragSurface activity={a} values={values} onChange={setValues} onAttempt={onAttempt} />}
      </div>
      {a.type === 'perspective' && <p className="text-sm text-ink-soft">Fais glisser le point doré. Les deux rails semblent se rejoindre à cet endroit.</p>}
      {a.type === 'microscope' && <div role="group" aria-label="Zoom du microscope" className="flex flex-wrap items-center gap-1">
        <span className="me-1 text-sm font-medium">Zoom</span>
        {[1, 2, 3, 4].map(zoom => <Button key={zoom} size="sm" sound={null}
          className="min-w-11 px-2" variant={values[0] === zoom ? 'soft' : 'ghost'} aria-pressed={values[0] === zoom}
          aria-label={'Zoom × ' + zoom} onClick={() => change(0, zoom)}>×{zoom}</Button>)}
      </div>}
    </div>
    <div className="min-w-0 space-y-3">
      {a.type === 'microscope' ? <>
        <p className="font-medium">Que veux-tu repérer dans la cellule dorée ?</p>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Partie de la cellule">
          {(Object.keys(cellParts) as CellPart[]).map(key => <Button key={key} size="sm"
            variant={part === key ? 'primary' : 'secondary'} aria-pressed={part === key}
            onClick={() => { setPart(key); onAttempt?.(); }}>{cellParts[key].label}</Button>)}
        </div>
        <p role="status" className="rounded-btn bg-wax-soft px-3 py-2 text-sm text-ink">
          {'landmarkVisible' in view && view.landmarkVisible ? cellParts[part].hint : 'La partie choisie est sortie du cercle. Recentre la cellule pour la retrouver.'}
        </p>
        <p className="text-sm text-ink-soft">Fais glisser la peau d’oignon dans le cercle pour explorer les cellules voisines.</p>
        <Button size="sm" variant="secondary" disabled={values[1] === 50 && values[2] === 50}
          onClick={() => { setValues([values[0], 50, 50]); onAttempt?.(); }}>Recentrer la cellule</Button>
        <details>
          <summary className="tap min-h-11 cursor-pointer content-center text-sm font-medium text-ink-soft">Explorer avec les curseurs</summary>
          {slider(1)}{slider(2)}
        </details>
      </> : <>
        {a.type === 'light_mix' && <p className="text-[0.94rem] text-ink">Change une seule lumière. Regarde le petit cercle au milieu, là où les trois projecteurs éclairent le même endroit.</p>}
        {controls.map((_, i) => slider(i))}
        <Button variant="ghost" size="sm" onClick={() => { setValues(sampleDials(a, false)); onAttempt?.(); }}>
          {a.type === 'light_mix' ? 'Reprendre les lumières du début' : 'Revenir au paysage de départ'}
        </Button>
      </>}
    </div>
  </div>;
}
