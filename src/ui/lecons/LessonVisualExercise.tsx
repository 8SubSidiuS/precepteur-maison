'use client';
import { PaperExercise } from '@/ui/PaperExercise';
import { paperVisualTask } from '@/shared/paper';

import type { LessonQuestion } from '@/shared/correction';
import dynamic from 'next/dynamic';
import { useStudyState } from './useStudyState';
import { visualPart } from './activities/visualWork';
import { useState } from 'react';
import type { CircuitVisual, GeometryVisual, LessonVisual } from '@/engines/lesson-visual/recipe';
import { MAX_OFFSET_CM, isLamp } from '@/engines/lesson-visual/recipe';
import { circuitAction, circuitQuestion, circuitState, componentName, geometryState } from '@/engines/lesson-visual/simulation';
import { circuitDrawing, GEOMETRY_HEIGHT, geometryAxis, geometryDrawing } from '@/engines/lesson-visual/drawing';
import { formatLength } from '@/engines/geometry/measure';
import { TimelineExercise } from './TimelineExercise';
import { CircuitComparison } from './CircuitComparison';
import { ElectricLabExercise } from './ElectricLabExercise';
import { HistoryMapExercise } from './HistoryMapExercise';
import { DraggableFigure } from './DraggableFigure';
import { InlineSvgFigure } from './InlineSvgFigure';
import { PlaneGeometryExercise } from './PlaneGeometryExercise';
import { RobotExercise, type RobotTrackChoice } from './RobotExercise';
import { Button } from '@/ui/kit';

const WorkshopExercise = dynamic(() => import('./activities/WorkshopExercise'));

function CircuitExercise({ recipe, onAttempt }: { recipe: CircuitVisual; onAttempt?: () => void }) {
  const [prediction, predict] = useState<boolean | null>(null);
  const [tested, test] = useState(false);
  const state = circuitState(recipe, tested);
  const status = Object.entries(state.lamps)
    .map(([id, lit]) => `${id}${lit ? ' allumée' : ' éteinte'}`)
    .join(', ');
  const partsLegend = recipe.branches
    .flat()
    .map((id) => `${id} = ${isLamp(id) ? `lampe ${id.slice(1)}` : `interrupteur ${id.slice(1)}`}`)
    .join(' · ');
  const wiring = recipe.branches
    .map((branch, i) => `Chemin ${i + 1} : ${branch.map(componentName).join(' puis ')}.`)
    .join(' ');
  const contacts = recipe.branches
    .flat()
    .map((id) => {
      const open = state.open.includes(id);
      return isLamp(id)
        ? `lampe ${id} ${open ? 'dévissée' : 'vissée'}`
        : `interrupteur ${id} ${open ? 'ouvert' : 'fermé'}`;
    })
    .join(', ');
  const topologyHelp =
    recipe.branches.length === 1
      ? '1 seul chemin (en série) : si le fil est coupé à un endroit, tout s’arrête.'
      : `${recipe.branches.length} chemins séparés (en dérivation) : chaque chemin est relié directement à la pile.`;

  return (
    <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
      <div className="min-w-0">
        <InlineSvgFigure
          svg={circuitDrawing(recipe, state)}
          description={`Pile (générateur). ${wiring} État : ${contacts}.`}
        />
        {tested && <CircuitComparison component={componentName(recipe.observe)}
          before={circuitState(recipe, false).lit ? 'Allumée' : 'Éteinte'}
          after={state.lit ? 'Allumée' : 'Éteinte'} />}
      </div>
      <div className="min-w-0 space-y-3">
        <fieldset disabled={tested} className="space-y-2">
          <legend className="font-semibold text-ink">1. {circuitQuestion(recipe)}</legend>
          <div className="flex flex-wrap gap-2">
            {[true, false].map((lit) => (
              <Button
                key={String(lit)}
                size="sm"
                variant={prediction === lit ? 'primary' : 'secondary'}
                aria-pressed={prediction === lit}
                onClick={() => predict(lit)}
              >
                {lit ? 'Allumée' : 'Éteinte'}
              </Button>
            ))}
          </div>
        </fieldset>
        {!tested && (
          <div className="space-y-1.5">
            <p className="text-sm font-semibold text-ink">2. Teste ta réponse sur le circuit :</p>
            <Button
              disabled={prediction === null}
              onClick={() => {
                test(true);
                onAttempt?.();
              }}
            >
              {circuitAction(recipe)}
            </Button>
          </div>
        )}
        <div role="status" className="space-y-2">
          {tested && (
            <>
              <p className="font-semibold text-ink">
                {prediction === state.lit ? 'Tu avais vu juste !' : 'Observe ce qui a changé sur le schéma.'}
              </p>
              <p className="rounded-btn border border-line bg-raised p-3 text-sm text-ink">{state.explanation}</p>
            </>
          )}
        </div>
        {tested && (
          <div className="space-y-2">
            <p className="text-sm text-ink-soft">
              Suis avec ton doigt le chemin du courant en partant du + de la pile.
            </p>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                test(false);
                predict(null);
              }}
            >
              Recommencer le montage
            </Button>
          </div>
        )}
        <div className="space-y-1.5 rounded-btn bg-raised px-3 py-2 text-sm text-ink-soft">
          <p className="font-medium text-ink">{status}.</p>
          <p>
            Repère : <strong className="text-ink">{partsLegend}</strong>. {topologyHelp}
          </p>
        </div>
      </div>
    </div>
  );
}

function GeometryExercise({ recipe, workKey, onAttempt }: { workKey?:string; recipe: GeometryVisual; onAttempt?: () => void }) {
  type Work={position:number;moved:boolean;answer:string|null};
  const [{position,moved,answer},save]=useStudyState<Work>(workKey,visualPart(recipe),
    {position:recipe.start_cm,moved:false,answer:null},(v):v is Work=>{
      const w=v as Work;
      return !!w && Number.isFinite(w.position) && Math.abs(w.position)<=MAX_OFFSET_CM && typeof w.moved==='boolean' &&
        (w.answer===null || ['MA = MB','MA > MB','MA < MB'].includes(w.answer));
    });
  const state = geometryState(recipe, position);
  function move(value: number) {
    if (value === position) return;
    onAttempt?.();
    save({position:value,moved:true,answer:null});
  }
  const positionText = position === 0 ? 'au milieu, sur I'
    : formatLength(Math.abs(position)) + (position > 0 ? ' au-dessus de I' : ' en dessous de I');
  const comparisonChoices = [
    { id: 'MA = MB', label: 'MA = MB (égales)' },
    { id: 'MA > MB', label: 'MA > MB (MA plus long)' },
    { id: 'MA < MB', label: 'MA < MB (MA plus court)' },
  ] as const;

  return (
    <div className="grid grid-cols-1 items-start gap-5 @[38rem]/experience:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
      <p className="font-semibold text-ink lg:col-span-2">Fais glisser M sur la droite pour comparer les longueurs MA et MB.</p>
      <DraggableFigure height={GEOMETRY_HEIGHT}
        point={{ x: geometryAxis.x, y: geometryAxis.y - position * geometryAxis.pixelsPerCm }}
        drawing={geometryDrawing(recipe, state)}
        description={`Segment AB de ${formatLength(recipe.length_cm)}. M est ${positionText}. ${state.measurements}.`}
        move={p => {
          const cm = Math.round(2 * (geometryAxis.y - p.y) / geometryAxis.pixelsPerCm) / 2;
          move(Math.min(MAX_OFFSET_CM, Math.max(-MAX_OFFSET_CM, cm)));
        }} />
      <div className="min-w-0 space-y-3">
        <label className="block font-medium text-ink">
          M est {positionText}
          <input
            type="range"
            className="block min-h-11 w-full accent-accent"
            min={-MAX_OFFSET_CM}
            max={MAX_OFFSET_CM}
            step={0.5}
            aria-label="Hauteur du point M sur la médiatrice"
            aria-valuetext={positionText}
            value={position}
            onChange={(e) => move(e.currentTarget.valueAsNumber)}
          />
        </label>
        <p className="font-semibold tabular-nums text-ink">{state.measurements}</p>
        {moved && (
          <fieldset className="space-y-2">
            <legend className="font-semibold text-ink">Compare les distances MA et MB :</legend>
            <div className="flex flex-wrap gap-2">
              {comparisonChoices.map((choice) => (
                <Button
                  size="sm"
                  variant={answer === choice.id ? 'primary' : 'secondary'}
                  key={choice.id}
                  aria-pressed={answer === choice.id}
                  onClick={() => save({position,moved,answer:choice.id})}
                >
                  {choice.label}
                </Button>
              ))}
            </div>
          </fieldset>
        )}
        <div role="status">
          {answer && (
            <p className="font-medium text-ink">
              {answer === (state.equal ? 'MA = MB' : state.ma_cm > state.mb_cm ? 'MA > MB' : 'MA < MB')
                ? 'Exact ! Tous les points de la médiatrice de [AB] sont à la même distance de A et de B.'
                : `Compare à nouveau les deux longueurs affichées : ${state.measurements}.`}
            </p>
          )}
        </div>
        <p className="rounded-btn bg-raised px-3 py-2 text-sm text-ink-soft">
          Repère : la <strong className="text-ink">médiatrice</strong> de [AB] est la droite qui passe <strong className="text-ink">pile au milieu (I)</strong> et <strong className="text-ink">à angle droit</strong>.
        </p>
      </div>
    </div>
  );
}

export function LessonVisualExercise({
  visual,
  robotTrack,
  compassKey,
  forSubmission,
  stepPrompt,
  checkInStep,
  workKey,
  question,
  onReviewPending,
  onAttempt,
}: {
  onAttempt?: () => void;
  visual: LessonVisual;
  compassKey?: string;
  forSubmission?: boolean;
  stepPrompt?: string;
  /** Le devoir recueille déjà la construction ou la lecture de la graduation. */
  checkInStep?: boolean;
  workKey?: string;
  question?: LessonQuestion;
  onReviewPending?: (pending: boolean) => void;
  robotTrack?: RobotTrackChoice;
}) {
  const visualKey=workKey ?? (question ? 'lecon/'+question.lessonId+'/'+question.revision+'/'+JSON.stringify(question.question) : undefined);
  return (
    <section aria-label="Expérience de l’escale" className="@container/experience my-1 space-y-3 rounded-card border border-line bg-surface p-3 sm:p-4">
      {visual.kind === 'learning_activity' ? (
        <WorkshopExercise stepPrompt={stepPrompt} checkInStep={checkInStep} question={question} onReviewPending={onReviewPending} key={JSON.stringify([visual, question])} visual={visual} onAttempt={onAttempt} workKey={visualKey} />
      ) : visual.kind === 'historical_timeline' ? (
        <TimelineExercise key={JSON.stringify(visual)} recipe={visual} onAttempt={onAttempt} />
      ) : visual.kind === 'electric_lab' ? (
        <ElectricLabExercise onAttempt={onAttempt} key={JSON.stringify(visual)} setups={visual.setups} />
      ) : visual.kind === 'ancient_orient_map' ? (
        <HistoryMapExercise workKey={visualKey} onAttempt={onAttempt} key={visual.places.join(',')} places={visual.places} />
      ) : visual.kind === 'plane_geometry' ? (
        <PlaneGeometryExercise
          workKey={compassKey ?? (visualKey && visualKey+'/'+visualPart(visual))}
          forSubmission={forSubmission}
          onAttempt={onAttempt}
          key={JSON.stringify(visual)}
          stage={visual.stage}
          rightAngleAt={visual.right_angle_at}
          construction={visual.construction}
        />
      ) : visual.kind === 'line_robot' ? (
        <RobotExercise onAttempt={onAttempt} key={visual.stage} stage={visual.stage} choice={robotTrack} />
      ) : visual.kind === 'circuit' ? (
        <CircuitExercise onAttempt={onAttempt} key={JSON.stringify(visual)} recipe={visual} />
      ) : (
        <GeometryExercise workKey={visualKey} onAttempt={onAttempt} key={JSON.stringify(visual)} recipe={visual} />
      )}
      {question && question.lessonId.startsWith('lecon-agent-') && paperVisualTask(visual) &&
        <PaperExercise target={question} onReviewed={onAttempt} onOpen={onReviewPending}/>}
    </section>
  );
}
