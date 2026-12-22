'use client';
import { useStudyState } from './useStudyState';
import { useState } from 'react';
import type { Pt } from '@/engines/geometry/vec';
import { formatLength } from '@/engines/geometry/measure';
import type { PlaneStage, CompassTask } from '@/engines/lesson-visual/recipe';
import {
  angleText,
  circleCentre,
  circleDrag,
  circleExploration,
  circleMeasures,
  circleState,
  describeTriangleKind,
  drawCircle,
  drawTriangle,
  rightTriangleVertex,
  sideText,
  triangleDrag,
  triangleExamples,
  trianglePixel,
  trianglePrompt,
  triangleState,
} from '@/engines/lesson-visual/plane-geometry';
import { useToolDraftStore } from '@/ui/outils/useToolDraft';
import { useFamilyStore } from '@/stores/useFamilyStore';
import { CompassConstruction } from './CompassConstruction';
import { DraggableFigure } from './DraggableFigure';
import { Button } from '@/ui/kit';

function CircleExercise({
  stage,
  construction,
  workKey,
  onAttempt,
}: {
  workKey?:string;
  construction?: CompassTask;
  onAttempt?: () => void;
  stage: 'circle_point' | 'circle_radius';
}) {
  const diameter = stage === 'circle_radius';
  const figure = circleExploration(stage, construction);
  const key = workKey ? workKey + '/exploration' : undefined;
  const owner = useFamilyStore(s=>s.activeProfileId);
  const saved = useToolDraftStore(s=>key ? s.drafts[key] : undefined);
  const initial = diameter ? figure.initial : 45;
  const [local,setValue] = useState(initial);
  const v = typeof saved === 'string' ? Number(saved) : NaN;
  const valid = diameter ? v >= figure.min && v <= figure.max && Number.isInteger(v*10)
    : v >= 0 && v <= 359 && Number.isInteger(v);
  const value = !key ? local : valid ? v : initial;
  function move(next: number) {
    if (next === value) return;
    if (!key) setValue(next);
    else if (owner && owner === useFamilyStore.getState().activeProfileId) {
      useToolDraftStore.getState().setDraft(key,String(next));
    }
    onAttempt?.();
  }
  const s = circleState(diameter ? value : figure.initial, diameter ? 0 : value, figure);
  const measures = circleMeasures(s, figure, diameter);
  const glossary = diameter
    ? `Repère : le rayon (${figure.center}${figure.point}) va du centre au bord. Le diamètre (${figure.point}${figure.opposite}) traverse tout le cercle par le centre : il vaut 2 rayons.`
    : `Repère : le rayon (${figure.center}${figure.point}) est la distance entre le centre ${figure.center} et un point du cercle.`;

  return (
    <div className="grid grid-cols-1 items-start gap-5 @[38rem]/experience:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
      <p className="font-semibold text-ink lg:col-span-2">{figure.question}</p>
      <div className="min-w-0">
        <DraggableFigure
          tapToPlace
          point={s.m}
          drawing={drawCircle(s, diameter, figure)}
          description={`Cercle de centre ${figure.center}. ${measures}`}
          move={(p, dragging) => move(circleDrag(diameter && dragging ? { x: Math.max(circleCentre.x, p.x), y: circleCentre.y } : p, stage, figure))}
        />
      </div>
      <div className="min-w-0 space-y-3">
        <label className="block font-medium text-ink">
          {diameter ? `Rayon du cercle : ${formatLength(value)}` : `Position du point ${figure.point} autour du cercle`}
          <input
            type="range"
            className="block min-h-11 w-full accent-accent"
            min={diameter ? figure.min : 0}
            max={diameter ? figure.max : 359}
            step={diameter ? figure.step : 1}
            value={value}
            aria-label={diameter ? 'Rayon du cercle' : `Position de ${figure.point} sur le cercle`}
            aria-valuetext={diameter ? formatLength(value) : `${value}°`}
            onChange={(e) => move(e.currentTarget.valueAsNumber)}
          />
        </label>
        <p className="font-semibold tabular-nums text-ink">{measures}</p>
        {construction && <Button size="sm" variant="ghost" onClick={()=>move(initial)}>Recommencer mon essai</Button>}
        <p className="rounded-btn bg-raised px-3 py-2 text-sm text-ink-soft">{glossary}</p>
      </div>
    </div>
  );
}

function TriangleExercise({
  stage,workKey,
  onAttempt,
  rightAngleAt,
}: {
  rightAngleAt?: 'A' | 'C';
  onAttempt?: () => void;
  stage: 'triangle_sides' | 'triangle_angles';
  workKey?:string;
}) {
  const [focus, setFocus] = useState(2);
  const angles = stage === 'triangle_angles';
  const [vertex, setVertex] = useStudyState<Pt>(workKey,'sommet',angles ? triangleExamples.Isocèle : triangleExamples.Quelconque,(value):value is Pt=>{
    const p=value as Pt;
    return !!p && Number.isFinite(p.x) && Math.abs(p.x)<=3 && (!angles || p.x===0) && Number.isFinite(p.y) && p.y>=0.5 && p.y<=4.5;
  });
  function move(next: Pt) {
    if (next.x === vertex.x && next.y === vertex.y) return;
    setVertex(next);
    onAttempt?.();
  }
  const s = triangleState(vertex);
  const rightIndex = Object.values(s.angles).findIndex(value => Math.abs(value - 90) < 1e-7);
  const measures = angles ? angleText(s.angles) : sideText(s.sides);
  return (
    <div className="grid grid-cols-1 items-start gap-5 @[38rem]/experience:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
      <p className="font-semibold text-ink lg:col-span-2">{trianglePrompt(stage, rightAngleAt)}</p>
      <div className="min-w-0">
        <DraggableFigure
          tapToPlace
          point={trianglePixel(vertex)}
          drawing={drawTriangle(s, angles, focus)}
          description={`Triangle ABC ${s.name}. ${measures}`}
          move={(p) => move(triangleDrag(p, angles))}
        />
        <div role="group" aria-label={angles ? 'Angle à observer' : 'Côté à observer'} className="mt-2 flex flex-wrap items-center gap-1">
          <span className="me-1 text-sm font-medium">{angles ? 'Observer l’angle' : 'Observer le côté'}</span>
          {(angles ? ['A', 'B', 'C'] : ['AB', 'BC', 'CA']).map((name, i) => <Button key={name}
            size="sm" className="min-w-11 px-2.5" variant={focus === i ? 'soft' : 'ghost'} aria-pressed={focus === i}
            onClick={() => { setFocus(i); onAttempt?.(); }}>{name}</Button>)}
        </div>
      </div>
      <div className="min-w-0 space-y-3">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Exemples de triangles">
          {Object.entries(triangleExamples)
            .filter(([name, p]) => !angles || p.x === 0 || name === 'Rectangle')
            .map(([name, example]) => {
              const p = name === 'Rectangle' ? (angles ? { x: 0, y: 2 } : rightTriangleVertex(rightAngleAt)) : example;
              const active = p.x === vertex.x && p.y === vertex.y;
              return <Button key={name} size="sm" variant={active ? 'soft' : 'secondary'} aria-pressed={active}
                onClick={() => {
                  if (name === 'Rectangle') setFocus(angles ? 2 : rightAngleAt === 'C' ? 0 : 1);
                  move(p);
                }}>{name}</Button>;
            })}
        </div>
        {!angles && <label className="block font-medium text-ink">Déplacer C de gauche à droite
          <input type="range" min={-3} max={3} step={0.25} className="block min-h-11 w-full accent-accent"
            aria-label="Position horizontale du sommet C" value={vertex.x} onChange={e => move({ ...vertex, x: e.currentTarget.valueAsNumber })} />
        </label>}
        <label className="block font-medium text-ink">
          Hauteur du sommet C : {formatLength(vertex.y)}
          <input
            type="range"
            className="block min-h-11 w-full accent-accent"
            min={0.5}
            max={4.5}
            step={0.25}
            aria-label="Hauteur du sommet C"
            value={vertex.y}
            aria-valuetext={formatLength(vertex.y)}
            onChange={(e) => move({ ...vertex, y: e.currentTarget.valueAsNumber })}
          />
        </label>
        <p className="font-semibold tabular-nums text-ink">{measures}</p>
        <p className="rounded-btn bg-raised px-3 py-2 text-sm text-ink">{describeTriangleKind(s.name)}
          {!angles && rightIndex >= 0 && ` Le petit carré marque l’angle droit en ${['A', 'B', 'C'][rightIndex]}. Le côté ${['BC', 'CA', 'AB'][rightIndex]}, juste en face, est l’hypoténuse.`}</p>
      </div>
    </div>
  );
}

export function PlaneGeometryExercise({
  forSubmission,
  workKey,
  stage,
  onAttempt,
  construction,
  rightAngleAt,
}: {
  onAttempt?: () => void;
  workKey?: string;
  stage: PlaneStage;
  construction?: CompassTask;
  forSubmission?:boolean;
  rightAngleAt?: 'A' | 'C';
}) {
  if (stage === 'circle_point' || stage === 'circle_radius') {
    return (
      <div className="space-y-4">
        {construction && <h4 className="font-semibold">J’essaie · règle la figure</h4>}
        <CircleExercise workKey={workKey} stage={stage} construction={construction} onAttempt={onAttempt} />
        {construction && <h4 className="font-semibold">{forSubmission ? 'Mon tracé à rendre' : 'Mon tracé au compas'}</h4>}
        {construction && <CompassConstruction key={workKey} workKey={workKey} task={construction} onAttempt={onAttempt} />}
      </div>
    );
  }
  return <TriangleExercise workKey={workKey} stage={stage} rightAngleAt={rightAngleAt} onAttempt={onAttempt} />;
}
