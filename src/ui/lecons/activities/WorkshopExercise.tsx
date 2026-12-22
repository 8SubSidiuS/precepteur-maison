'use client';
import { typeset } from '@/engines/lesson-visual/activities/text';
import { useMemo, useState } from 'react';
import type { LessonQuestion } from '@/shared/correction';
import dynamic from 'next/dynamic';
import { createExecution, evaluateGoal, stepExecution } from '@/engines/programming/interpreter';
import { programmingLesson } from '@/engines/lesson-visual/activities/program';
import { gearPrompt, gearQuestion, gearReading, gearResponse } from '@/engines/lesson-visual/activities/gears';
import { flatNetHint, solidResponse } from '@/engines/lesson-visual/activities/solid-reading';
import { isScaleAnswer } from '@/engines/lesson-visual/activities/scale-reading';
import { studentActivity } from '@/engines/lesson-visual/activities/geometry-reading';
import { Geometry } from './Geometry';
import type { ActivityOf, Workshop } from '@/engines/lesson-visual/activities/schema';
import { Button } from '@/ui/kit';
import { CardPractice } from './VisualCards';
import { Answers } from './Answers';
import { Placement } from './Placement';
import { Observation } from './Observation';
import { GraduatedReading } from './GraduatedReading';
import { Meter } from './Meter';
import { Chart, Simulation, Solid } from './Quantities';
import { RecordedListening } from './RecordedListening';
import { Listening } from './Listening';
import { Rhythm } from './Rhythm';

const BlockEditor = dynamic(() => import('@/ui/programming/BlockEditor').then((m) => m.BlockEditor));
const SimulationBoard = dynamic(() =>
  import('@/ui/programming/SimulationBoard').then((m) => m.SimulationBoard)
);

function Blocks({ activity, onAttempt, stacked = false }: { activity: ActivityOf<'blocks'>; onAttempt?: () => void; stacked?: boolean }) {
  const spec = useMemo(() => programmingLesson(activity), [activity]);
  const [program, edit] = useState(spec.program);
  const [exec, update] = useState(() => createExecution(program, spec.scene));
  const done = exec.status === 'completed' || exec.status === 'error';
  return (
    <div className={stacked ? 'space-y-3' : 'grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]'}>
      <div className="min-w-0">
        <SimulationBoard execution={exec} />
      </div>
      <div className="min-w-0 space-y-3">
        <BlockEditor
          program={program}
          allowedOps={spec.allowedOps}
          currentBlockId={exec.currentBlockId}
          disabled={false}
          onChange={(next) => {
            edit(next);
            update(createExecution(next, spec.scene));
            onAttempt?.();
          }}
        />
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="primary"
            disabled={done}
            onClick={() => {
              update(stepExecution(exec));
              onAttempt?.();
            }}
          >
            Avancer d’un bloc
          </Button>
          <Button size="sm" variant="secondary" onClick={() => update(createExecution(program, spec.scene))}>
            Revenir au départ
          </Button>
        </div>
        {done && (
          <p role="status" className="font-medium text-ink">
            {exec.error?.message ?? evaluateGoal(exec).observed}
          </p>
        )}
      </div>
    </div>
  );
}

export default function WorkshopExercise({ visual, onAttempt, workKey, question, onReviewPending, checkInStep, stepPrompt }: {
  checkInStep?: boolean;
  stepPrompt?: string;
  question?: LessonQuestion;
  onReviewPending?: (pending: boolean) => void;
  visual: Workshop;
  onAttempt?: () => void;
  workKey?: string;
}) {
  const a = useMemo(() => studentActivity(visual), [visual]);
  const reading = a.type === 'graduated_reading' && isScaleAnswer(visual.response) ? visual.response : undefined;
  const gears = a.type === 'simulation' && a.model === 'gears' ? a : undefined;
  const stepTurns = gears && stepPrompt !== undefined ? gearQuestion(stepPrompt) : undefined;
  const prompt = gearPrompt(visual.instruction, visual.response);
  const turns = gears && (stepTurns ?? gearQuestion(prompt));
  const answer = reading || stepTurns !== undefined ? undefined
    : a.type === 'solid_net' ? solidResponse(a, visual.response)
    : gears ? gearResponse(gears, prompt, visual.response) : visual.response;
  const calculation = gears && turns !== undefined && answer?.type === 'number' ? gearReading(gears, turns).calculation : undefined;
  const splitWithAnswer = !!answer && a.type !== 'practice';
  const isDictation =
    a.type === 'listening' &&
    visual.response?.type === 'short_text' &&
    visual.response.match !== 'keywords';

  function body() {
    switch (a.type) {
      case 'visual_cards':
        return <CardPractice key={JSON.stringify(a)} activity={a} instruction={visual.instruction} workKey={workKey} onAttempt={onAttempt} />;
      case 'geometry':
        return <Geometry checkInStep={checkInStep} workKey={workKey} activity={a} instruction={visual.instruction} onAttempt={onAttempt} stacked={splitWithAnswer} />;
      case 'diagram':
      case 'map':
      case 'annotation':
        return <Placement workKey={workKey} activity={a} onAttempt={onAttempt} stacked={splitWithAnswer} />;
      case 'light_mix':
      case 'perspective':
      case 'microscope':
        return <Observation activity={a} onAttempt={onAttempt} stacked={splitWithAnswer} />;
      case 'graduated_reading':
        return <GraduatedReading activity={a} onAttempt={onAttempt} reading={reading} inStep={checkInStep} stacked={splitWithAnswer} />;
      case 'electric_meter':
        return <Meter activity={a} onAttempt={onAttempt} stacked={splitWithAnswer} />;
      case 'chart':
        return <Chart activity={a} onAttempt={onAttempt} stacked={splitWithAnswer} />;
      case 'simulation':
        return <Simulation activity={a} targetTurns={turns} onAttempt={onAttempt} stacked={splitWithAnswer} />;
      case 'solid_net':
        return <Solid activity={a} onAttempt={onAttempt} stacked={splitWithAnswer}
          flatHint={flatNetHint(answer?.type === 'number' ? answer.prompt : visual.instruction)} />;
      case 'recorded_listening':
        return <RecordedListening activity={a} onAttempt={onAttempt} />;
      case 'listening':
        return <Listening activity={a} dictation={isDictation} onAttempt={onAttempt} />;
      case 'rhythm':
        return <Rhythm activity={a} onAttempt={onAttempt} />;
      case 'blocks':
        return <Blocks activity={a} onAttempt={onAttempt} stacked={splitWithAnswer} />;
      case 'practice':
        return null;
    }
  }
  if (splitWithAnswer && answer) {
    return (
      <div className="space-y-3">
        <p className="font-semibold text-ink">{typeset(visual.instruction)}</p>
        <div className="grid grid-cols-1 items-start gap-5 @[38rem]/experience:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
          <div className="min-w-0">{body()}</div>
          <div className="min-w-0">
            <Answers successDetail={calculation} question={question} onReviewPending={onReviewPending} dictation={isDictation} answer={answer} onAttempt={onAttempt} sideBySide />
          </div>
        </div>
      </div>
    );
  }
  return (
    <div className="space-y-3">
      <p className="font-semibold text-ink">{typeset(visual.instruction)}</p>
      {body()}
      {answer && <Answers question={question} onReviewPending={onReviewPending} dictation={isDictation} answer={answer} onAttempt={onAttempt} />}
    </div>
  );
}
