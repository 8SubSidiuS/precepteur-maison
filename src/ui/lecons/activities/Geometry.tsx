'use client';
import dynamic from 'next/dynamic';
import { useMemo, useState } from 'react';
import { french } from '@/engines/lesson-visual/activities/figures';
import type { ActivityOf } from '@/engines/lesson-visual/activities/schema';
import { directTarget } from '@/engines/lesson-visual/activities/geometry-reading';
import { geometryPointCm, geometryPointPixel, geometrySheet, movePoint } from '@/engines/lesson-visual/activities/geometry';
import { Button } from '@/ui/kit';
import { useStudyState } from '../useStudyState';
import { validPosition, visualPart, type Position } from './visualWork';
import { DraggableFigure } from '../DraggableFigure';

const Sheet = dynamic(() => import('@/ui/outils/geometrie/Feuille').then((m) => m.LessonDrawingSheet));

// En cas d’ambiguïté, garder la trousse complète. Un angle à construire
// et un angle à mesurer ne demandent pas le même mode du rapporteur.
export function firstMeasure(instruction: string, a: ActivityOf<'geometry'>) {
  const request = instruction.trim().split(/[.?!;\n]/u)[0];
  if (!/^(?:mesure(?:r|z)?|lis|lire)\s/iu.test(request)) return;
  const target = directTarget(request);
  const angle = target?.length === 3 || /(?:\bangle\b|rapporteur)/iu.test(request);
  const length = target?.length === 2 || /(?:\blongueur\b|\bdistance\b|\brègle\b)/iu.test(request);
  if (angle === length) return;
  const labels = request.match(angle ? /\b(?:[A-Z]\d?){3}\b/gu : /\b(?:[A-Z]\d?){2}\b/gu);
  const points = labels?.length === 1 ? labels[0].match(/[A-Z]\d?/gu) : undefined;
  const valid = points && new Set(points).size === points.length && points.every(name => a.points.some(p => p.name === name));
  return angle
    ? { tool: 'protractor' as const, cue: valid ? `Touche ${points[1]} (le sommet), puis ${points[0]}, puis ${points[2]}.` : 'Touche le sommet, puis un point sur chaque côté.' }
    : { tool: 'rule' as const, cue: valid ? `Touche ${points[0]}, puis ${points[1]}.` : 'Touche les deux extrémités du segment.' };
}

export function Geometry({ activity: a, workKey, instruction = '', onAttempt, stacked = false, checkInStep }: {
  checkInStep?: boolean;
  instruction?: string;
  workKey?: string;
  activity: ActivityOf<'geometry'>;
  onAttempt?: () => void;
  stacked?: boolean;
}) {
  const names = [...a.lengths, ...a.angles];
  const initialMeasure = Math.max(0, names.findIndex(group => group.some(name => name === a.move?.name)));
  const initialSheet = useMemo(() => geometrySheet(a, initialMeasure), [a, initialMeasure]);
  const part=visualPart(a);
  const origin=a.points.find(p=>p.name===a.move?.name) ?? a.points[0];
  const [position,setPosition]=useStudyState(workKey,part+'/mobile',{x:origin.x,y:origin.y,observed:initialMeasure},
    (v): v is Position=>validPosition(v,a));
  const { figure, sheet, observed }=useMemo(()=>{
    if (a.move) {
      try {
        const candidate=movePoint(a,{name:a.move.name,x:position.x,y:position.y});
        return {figure:candidate, sheet:geometrySheet(candidate,position.observed), observed:position.observed};
      } catch { /* ancienne position invalide */ }
    }
    return {figure:a,sheet:initialSheet,observed:initialMeasure};
  },[a,position,initialSheet,initialMeasure]);
  const [hint, setHint] = useState('');
  const [openedTools, setOpenedTools] = useState(false);
  if (!a.move) return <Sheet workKey={workKey} part={part} goal={checkInStep ? undefined : a.construction} measure={firstMeasure(instruction, a)} baseOps={sheet.ops} onAttempt={onAttempt} />;
  const pointName = a.move.name;
  const point = figure.points.find(p => p.name === pointName)!;
  const start = a.points.find(p => p.name === pointName)!;
  const atStart = point.x === start.x && point.y === start.y;
  const measureName = (index: number) => {
    const points = names[index];
    return points.length === 2 ? 'Longueur ' + points.join('') : `Angle ${points.join('')} (sommet ${points[1]})`;
  };

  function move(x: number, y: number) {
    const round = (n: number, max: number) => Math.max(0.5, Math.min(max, Math.round(n * 10) / 10));
    const next = { name: pointName, x: round(x, 19.5), y: round(y, 13.5) };
    if (next.x === point.x && next.y === point.y) {
      setHint('');
      return;
    }
    const candidate = movePoint(figure, next);
    try {
      geometrySheet(candidate, observed);
      setPosition({x:next.x,y:next.y,observed});
    } catch {
      setHint('Décale un peu le point ' + pointName + ' pour le séparer des autres points.');
      return;
    }
    setHint('');
    onAttempt?.();
  }

  return (
    <div className="min-w-0 space-y-3">
      <p className="font-medium text-ink">Fais glisser le point jaune <strong>{pointName}</strong> ou utilise les deux curseurs.</p>
      <div className={stacked ? 'space-y-3' : 'grid grid-cols-1 items-start gap-4 @[38rem]/experience:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]'}>
        <div className="min-w-0 space-y-2">
          <DraggableFigure drawing={sheet.drawing} height={sheet.height} point={geometryPointPixel(point)}
            description={`Figure géométrique avec le point mobile ${pointName}. ${sheet.measures[observed] ?? ''}`}
            move={p => {
              const cm = geometryPointCm(p);
              move(cm.x, cm.y);
            }} />
          {names.length > 0 && <div className="space-y-2 rounded-btn border border-line bg-raised p-3">
            {names.length > 1 ? <label className="flex flex-wrap items-center gap-2 text-sm font-medium">
              Mesure à observer
              <select className="tap max-w-full rounded-btn border border-line bg-surface px-2 font-semibold text-ink"
                value={observed} onChange={event => {
                  const index = Number(event.currentTarget.value);
                  setPosition({x:point.x,y:point.y,observed:index});
                }}>
                {names.map((_, i) => <option key={i} value={i}>{measureName(i)}</option>)}
              </select>
            </label> : <p className="font-semibold">{measureName(observed)}</p>}
            <dl className="grid grid-cols-2 gap-3 text-sm tabular-nums">
              <div><dt className="text-ink-soft">Au départ</dt><dd className="text-base font-medium">{initialSheet.readings[observed].value}</dd></div>
              <div className="border-s-2 border-[#b77734] ps-3"><dt className="text-ink-soft">Maintenant</dt>
                <dd aria-live="polite" aria-atomic="true" className="text-base font-semibold text-ink">{sheet.readings[observed].value}</dd></div>
            </dl>
          </div>}
        </div>
        <div className="min-w-0 space-y-2">
          {(['x', 'y'] as const).map(axis => {
            const direction = axis === 'x' ? 'Gauche ← → Droite' : 'Bas ↓ ↑ Haut';
            const coordinate = axis === 'x' ? 'abscisse' : 'ordonnée';
            return <label key={axis} className="block">
              <span className="flex flex-wrap items-baseline justify-between gap-x-2">
                <span className="font-medium">{direction}</span><span className="text-sm tabular-nums">{french(point[axis])} cm</span>
              </span>
              <input type="range" className="block min-h-11 w-full accent-accent" min={0.5} max={axis === 'x' ? 19.5 : 13.5}
                step=".1" value={point[axis]} aria-label={`${direction} (${coordinate} de ${pointName})`} aria-valuetext={french(point[axis]) + ' cm'}
                onChange={e => move(axis === 'x' ? e.target.valueAsNumber : point.x, axis === 'y' ? e.target.valueAsNumber : point.y)} />
            </label>;
          })}
          <p role="status" className="text-sm font-medium text-ink empty:hidden">{hint}</p>
          <Button size="sm" variant="secondary" aria-disabled={atStart} className="aria-disabled:opacity-60"
            onClick={() => {
              setHint('');
              if (!atStart) setPosition({x:start.x,y:start.y,observed});
            }}>Replacer {pointName} au départ</Button>
        </div>
      </div>
      <details onToggle={e => { if (e.currentTarget.open) setOpenedTools(true); }}>
        <summary className="tap min-h-11 cursor-pointer content-center font-medium text-ink-soft">Utiliser la règle ou le rapporteur sur cette figure</summary>
        {openedTools && <Sheet key={point.x + ',' + point.y} baseOps={sheet.ops} onAttempt={onAttempt} />}
      </details>
    </div>
  );
}
