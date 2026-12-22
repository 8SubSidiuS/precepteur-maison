'use client';
import { useState } from 'react';
import {
  actionLabel,
  describeLabPartState,
  labChoiceLabel,
  labDrawing,
  labPartName,
  labState,
  lightLevels,
  manipulate,
  motorStates,
  startingSettings,
} from '@/engines/lesson-visual/electric-lab';
import type { Control, LabSetup } from '@/engines/lesson-visual/lab-recipe';
import { Button } from '@/ui/kit';
import { InlineSvgFigure } from './InlineSvgFigure';
import { CircuitComparison } from './CircuitComparison';

function Bench({ setup, onAttempt }: { setup: LabSetup; onAttempt?: () => void }) {
  const [settings, configure] = useState(() => startingSettings(setup));
  const [guess, predict] = useState<string | null>(null);
  const [feedback, report] = useState('');
  const [before, setBefore] = useState('');
  const first = setup.controls[0];
  const result = labState(setup, settings);
  const stateItems = Object.entries(result.states).map(([id, value]) =>
    describeLabPartState(id, value, settings),
  );
  const answers =
    setup.observe === 'M1'
      ? motorStates
      : setup.observe.startsWith('D')
        ? (['Éteinte', 'Allumée'] as const)
        : lightLevels;

  function act(control: Control) {
    setBefore(labChoiceLabel(setup.observe, result.observed));
    const next = manipulate(settings, control);
    if (!feedback) {
      const nextState = labState(setup, next);
      const answer = nextState.observed;
      const readable = describeLabPartState(setup.observe, answer, next);
      report(
        (guess === answer ? 'Bien vu ! ' : 'Regarde ce qui a changé sur le schéma : ') +
          readable +
          '.',
      );
    } else {
      const nextState = labState(setup, next);
      report(`Nouveau réglage : ${describeLabPartState(setup.observe, nextState.observed, next)}.`);
    }
    configure(next);
    onAttempt?.();
  }

  const topologyHelp =
    result.branches.length === 1
      ? '1 seul chemin (en série) : le courant traverse tous les éléments à la suite.'
      : `${result.branches.length} chemins séparés (en dérivation) : chaque chemin est relié directement à la pile.`;
  const legend = result.branches
    .map((ids, i) => `Chemin ${i + 1} : ${ids.map(labPartName).join(' puis ')}.`)
    .join(' ');

  return (
    <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
      <div className="min-w-0">
        <InlineSvgFigure
          svg={labDrawing(setup, settings)}
          description={`Pile (générateur G). ${legend} ${stateItems.join('. ')}.`}
        />
        {feedback && <CircuitComparison component={labPartName(setup.observe)} before={before}
          after={labChoiceLabel(setup.observe, result.observed)} />}
      </div>
      <div className="min-w-0 space-y-3">
        {!feedback && (
          <fieldset className="space-y-2">
            <legend className="font-semibold text-ink">
              1. D’après toi, comment sera {labPartName(setup.observe)} si tu choisis « {actionLabel(settings, first)} » ?
            </legend>
            <div className="flex flex-wrap gap-2">
              {answers.map((a) => (
                <Button
                  key={a}
                  size="sm"
                  variant={a === guess ? 'primary' : 'secondary'}
                  aria-pressed={a === guess}
                  onClick={() => predict(a)}
                >
                  {labChoiceLabel(setup.observe, a)}
                </Button>
              ))}
            </div>
          </fieldset>
        )}
        <div className="space-y-1.5">
          {!feedback && (
            <p className="text-sm font-semibold text-ink">2. Teste ton idée sur le montage :</p>
          )}
          <div className="flex flex-wrap gap-2">
            {(feedback ? setup.controls : [first]).map((control) => (
              <Button key={control} size="sm" disabled={!guess} onClick={() => act(control)}>
                {actionLabel(settings, control)}
              </Button>
            ))}
          </div>
        </div>
        <div role="status" className="font-medium text-ink">{feedback}</div>
        {feedback && (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              configure(startingSettings(setup));
              predict(null);
              report('');
            }}
          >
            Recommencer le montage
          </Button>
        )}
        <div className="space-y-2 rounded-btn bg-raised px-3 py-2.5 text-sm">
          <ul className="space-y-1 font-medium text-ink" aria-label="État des composants">
            {stateItems.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          <p className="text-ink-soft">{topologyHelp}</p>
          {setup.branches.flat().some((id) => id.startsWith('L')) && (
            <p className="text-ink-soft">
              Repère : « Éclat fort » correspond à une lampe branchée toute seule sur la pile. Toutes les lampes sont identiques.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

export function ElectricLabExercise({ setups, onAttempt }: { setups: LabSetup[]; onAttempt?: () => void }) {
  const [index, select] = useState(0);
  return (
    <div className="space-y-3">
      {setups.length > 1 && (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Choisir un montage">
          {setups.map((s, i) => (
            <Button
              key={i}
              variant={i === index ? 'primary' : 'secondary'}
              size="sm"
              aria-pressed={i === index}
              onClick={() => select(i)}
            >
              {s.title}
            </Button>
          ))}
        </div>
      )}
      <p className="font-semibold text-ink">{setups[index].title}</p>
      <Bench key={index} onAttempt={onAttempt} setup={setups[index]} />
    </div>
  );
}
