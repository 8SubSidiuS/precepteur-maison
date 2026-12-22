'use client';
import { useMemo, useState, type CSSProperties } from 'react';
import { scaleDrawing, scalePosition } from '@/engines/lesson-visual/activities/scale';
import { readScale, scaleAnswer, scaleNumber } from '@/engines/lesson-visual/activities/scale-reading';
import type { ActivityOf } from '@/engines/lesson-visual/activities/schema';
import { Answers } from './Answers';
import { Picture } from './Placement';
import { Button } from '@/ui/kit';

export function GraduatedReading({
  activity: a,
  onAttempt,
  reading,
  inStep,
  stacked = false,
}: {
  activity: ActivityOf<'graduated_reading'>;
  onAttempt?: () => void;
  reading?: ReturnType<typeof scaleAnswer>;
  inStep?: boolean;
  stacked?: boolean;
}) {
  const [tick, setTick] = useState(a.tick);
  const drawing = useMemo(() => scaleDrawing(a, a.tick, true), [a]);
  const meta = {
    number_line: {
      name: 'Droite graduée',
      guide: 'Repère un nombre écrit près de M. Compte les espaces entre ce nombre et le point.',
    },
    balance: {
      name: 'Cadran de balance',
      guide: 'Suis l’aiguille jusqu’à sa pointe. Lis les petits traits à cet endroit.',
    },
    cylinder: {
      name: 'Éprouvette graduée',
      guide: 'Repère le point au fond du creux de l’eau. Suis le pointillé jusqu’au trait à droite.',
    },
  }[a.instrument];

  const answer = scaleAnswer(a, tick, reading);
  const position = tick === 0 ? 'une graduation avant ' + scaleNumber(readScale(a, 1))
    : (tick === 1 ? 'une graduation' : tick + ' graduations') + ' après ' + scaleNumber(a.start);
  const step = scaleNumber(a.step) + (a.unit ? ' ' + a.unit : '');
  const change = (by: number) => {
    setTick(i => Math.max(0, Math.min(a.divisions, i + by)));
    onAttempt?.();
  };
  return (
    <div className={inStep || stacked ? 'space-y-3' : 'grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]'}>
      <div className="min-w-0 space-y-2.5">
        <div className="instrument-lecture" data-instrument={a.instrument}
          style={{ '--position-instrument': scalePosition(a, tick).css, ['--graduation-' + tick]: 'hidden' } as CSSProperties}>
          <Picture drawing={drawing}
            alt={`${meta.name}. La marque se situe ${position}. Un pas vaut ${step}.`} />
        </div>
        <p className="text-sm text-ink">{meta.guide} <strong>Un pas vaut {step}.</strong></p>
        {!inStep && <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" disabled={tick === 0} onClick={() => change(-1)}>
            Reculer d’une graduation
          </Button>
          <Button size="sm" variant="secondary" disabled={tick === a.divisions} onClick={() => change(1)}>
            Avancer d’une graduation
          </Button>
        </div>}
      </div>
      {!inStep && <div className="min-w-0 space-y-3">
        <Answers key={tick} answer={answer} onAttempt={onAttempt} sideBySide={!stacked} />
      </div>}
    </div>
  );
}
