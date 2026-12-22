'use client';
import { useEffect, useMemo, useState, type PointerEvent } from 'react';
import { Button } from '@/ui/kit';
import { useCalmMotion } from '@/ui/hooks';
import {
  cruise,
  drive,
  guidedWheels,
  light,
  rideResult,
  robotStart,
  sensorSpacing,
  steps,
  track,
  wheelPresets,
  wheelSpeedLabel,
  type Bend,
} from '@/engines/lesson-visual/line-robot';
import { robotDrawing } from '@/engines/lesson-visual/robot-drawing';
import type { RobotStage } from '@/engines/lesson-visual/recipe';
import { InlineSvgFigure } from './InlineSvgFigure';

export interface RobotTrackChoice {
  bend: Bend;
  change: (bend: Bend) => void;
}

const directionLabels: Record<Bend | 'tout droit', string> = {
  gauche: 'Tourner à gauche',
  'tout droit': 'Aller tout droit',
  droite: 'Tourner à droite',
};

export function RobotExercise({
  stage,
  choice,
  onAttempt,
}: {
  onAttempt?: () => void;
  stage: RobotStage;
  choice?: RobotTrackChoice;
}) {
  const [ownBend, setOwnBend] = useState<Bend>('gauche');
  const bend = choice?.bend ?? ownBend;
  const path = useMemo(() => track(bend), [bend]);
  const [probe, setProbe] = useState(25);
  const [prediction, predict] = useState<Bend | 'tout droit' | null>(null);
  const [left, setLeft] = useState(cruise);
  const [right, setRight] = useState(cruise);
  const [run, setRun] = useState<'manual' | 'auto' | null>(null);
  const [triedWheelsOnce, setTriedWheelsOnce] = useState(false);
  const [frame, setFrame] = useState(0);
  const [playFrom, setPlayFrom] = useState<number | null>(null);
  const calm = useCalmMotion();
  const poses = useMemo(() => drive(path, left, right, run === 'auto'), [path, left, right, run]);
  const trail = poses.slice(0, frame + 1);
  const pose = poses[frame];
  const read = (offset: number) => light(pose, offset, path);
  const reading = read(probe);
  const ended = run !== null && frame === steps;
  const running = playFrom !== null && !calm;
  const wheels = run === 'auto' ? guidedWheels(pose, path) : { left, right };

  useEffect(() => {
    if (playFrom === null) return;
    if (calm) {
      setPlayFrom(null);
      return;
    }
    let id = 0;
    let start: number | undefined;
    const tick = (now: number) => {
      start ??= now;
      const i = Math.min(steps, playFrom + Math.floor(((now - start) * steps) / 3700));
      setFrame(i);
      if (i < steps) id = requestAnimationFrame(tick);
      else setPlayFrom(null);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [playFrom, calm]);

  function reset() {
    setPlayFrom(null);
    setRun(null);
    setFrame(0);
  }
  function changeBend(next: Bend) {
    reset();
    predict(null);
    (choice?.change ?? setOwnBend)(next);
  }
  function moveProbe(value: number) {
    if (probe === value) return;
    setProbe(value);
    onAttempt?.();
  }
  function start(mode: 'manual' | 'auto') {
    setFrame(calm ? steps : 0);
    setPlayFrom(calm ? null : 0);
    setRun(mode);
    if (stage === 'wheels') setTriedWheelsOnce(true);
    onAttempt?.();
  }
  function pointAt(e: PointerEvent<HTMLDivElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - rect.left) * 360) / rect.width - robotStart.x;
    moveProbe(Math.max(-32, Math.min(32, Math.round(x))));
  }

  const action =
    stage === 'sensor'
      ? 'Bouge le curseur pour déplacer la loupe du capteur entre le papier clair et la ligne noire.'
      : stage === 'predict'
        ? 'Regarde les deux capteurs G et D à l’avant : de quel côté le robot doit-il tourner pour suivre la ligne ?'
        : !triedWheelsOnce && !run
          ? 'Choisis un réglage ou touche « Essayer mes vitesses » pour voir où va le robot.'
          : !run
            ? 'Choisis la vitesse de chaque roue pour que le robot suive la ligne.'
            : wheels.left === wheels.right
              ? wheels.left === 0 ? 'Les deux roues sont arrêtées. Le robot reste sur place.' : 'Les deux roues avancent à la même vitesse. Le robot va tout droit.'
              : `La flèche la plus longue est sur la roue ${wheels.left > wheels.right ? 'gauche' : 'droite'}. Cette roue avance plus vite et le robot tourne à ${wheels.left > wheels.right ? 'droite' : 'gauche'}.`;

  const maneuverPresets = [
    { label: 'Tourner à gauche (roue G lente, roue D rapide)', left: 33, right: 48 },
    { label: 'Aller tout droit (même vitesse pour les deux)', left: cruise, right: cruise },
    { label: 'Tourner à droite (roue G rapide, roue D lente)', left: 48, right: 33 },
  ] as const;

  return (
    <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
      <div className="min-w-0 space-y-2">
        <div
          className={stage === 'sensor' ? 'cursor-ew-resize touch-pan-y' : ''}
          onPointerDown={(e) => {
            if (stage !== 'sensor' || e.button !== 0) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            pointAt(e);
          }}
          onPointerMove={(e) => {
            if (stage === 'sensor' && e.currentTarget.hasPointerCapture(e.pointerId)) pointAt(e);
          }}
        >
          <InlineSvgFigure
            svg={robotDrawing(path, trail, stage === 'sensor' ? probe : null, stage === 'sensor' ? undefined : wheels)}
            description={stage === 'sensor'
              ? 'Robot vu de dessus. La loupe montre ce que voit le capteur entre le papier clair et la ligne noire.'
              : 'Robot vu de dessus sur une ligne noire. Une flèche devant chaque roue indique sa vitesse. G désigne la gauche et D la droite.'}
          />
        </div>
        {run && <div className="space-y-1 rounded-btn border border-line bg-raised px-3 py-2">
          <label className="block text-sm font-semibold">Revoir le trajet
            <input type="range" min={0} max={steps} value={frame} className="block min-h-11 w-full accent-accent"
              aria-valuetext={frame === 0 ? 'Au départ' : ended ? 'À l’arrivée' : `Trajet parcouru à ${Math.round(frame / steps * 100)} %`}
              onChange={event => { setPlayFrom(null); setFrame(event.currentTarget.valueAsNumber); }} />
          </label>
          {!calm && <Button variant="ghost" size="sm" onClick={() => {
            if (running) setPlayFrom(null);
            else { const from = ended ? 0 : frame; setFrame(from); setPlayFrom(from); }
          }}>{running ? 'Pause' : ended ? 'Rejouer le trajet' : 'Reprendre'}</Button>}
        </div>}
        {stage !== 'sensor' && (
          <p className="text-xs font-medium tabular-nums text-ink-soft sm:text-sm">
            Capteur G : {read(-sensorSpacing)} % · Capteur D : {read(sensorSpacing)} %
          </p>
        )}
      </div>

      <div className="min-w-0 space-y-3">
        <p className="font-semibold text-ink">{action}</p>

        {stage === 'sensor' ? (
          <>
            <label className="block font-semibold text-ink">
              Position de la loupe du capteur
              <input
                aria-label="Position du capteur"
                type="range"
                min="-32"
                max="32"
                value={probe}
                onChange={(e) => moveProbe(e.currentTarget.valueAsNumber)}
                className="block min-h-11 w-full accent-accent"
              />
            </label>
            <p role="status" className="rounded-btn bg-raised px-3 py-2 text-sm font-medium text-ink">
              Lumière reçue : <strong>{reading} %</strong> ·{' '}
              {reading < 30 ? 'ligne noire (sombre)' : reading > 70 ? 'papier clair (très éclairé)' : 'bord de la ligne'}
            </p>
          </>
        ) : stage === 'predict' ? (
          <>
            <fieldset disabled={run !== null} className="space-y-2">
              <legend className="font-semibold text-ink">Ta prédiction :</legend>
              <div className="flex flex-wrap gap-2">
                {(['gauche', 'tout droit', 'droite'] as const).map((d) => (
                  <Button
                    size="sm"
                    key={d}
                    variant={prediction === d ? 'primary' : 'secondary'}
                    aria-pressed={prediction === d}
                    onClick={() => predict(d)}
                  >
                    {directionLabels[d]}
                  </Button>
                ))}
              </div>
            </fieldset>
            <div className="flex flex-wrap gap-2">
              {!run ? (
                <Button disabled={!prediction} onClick={() => start('auto')}>
                  Vérifier ma prédiction
                </Button>
              ) : (
                <Button variant="secondary" onClick={reset}>
                  Replacer le robot au départ
                </Button>
              )}
              <Button
                size="sm"
                variant="secondary"
                disabled={running}
                onClick={() => changeBend(bend === 'gauche' ? 'droite' : 'gauche')}
              >
                Inverser le virage ({bend === 'gauche' ? 'vers la droite' : 'vers la gauche'})
              </Button>
            </div>
            <div role="status" className="font-medium text-ink">
              {ended && (
                <p>
                  {`${prediction === bend ? 'Bien vu ! Le' : 'Regarde la trace bleue : le'} robot tourne vers la ${bend}, du côté où le capteur voit la ligne noire (moins de lumière).`}
                </p>
              )}
            </div>
          </>
        ) : (
          <>
            <div className="space-y-1.5" role="group" aria-label="Préréglages des deux roues">
              {maneuverPresets.map((preset) => {
                const active = Math.round(wheels.left) === preset.left && Math.round(wheels.right) === preset.right && run !== 'auto';
                return (
                  <Button
                    key={preset.label}
                    size="sm"
                    block
                    variant={active ? 'primary' : 'secondary'}
                    aria-pressed={active}
                    onClick={() => {
                      reset();
                      setLeft(preset.left);
                      setRight(preset.right);
                    }}
                  >
                    {preset.label}
                  </Button>
                );
              })}
            </div>

            {!run ? (
              <div className="flex flex-wrap gap-2">
                <Button onClick={() => start('manual')}>Essayer mes vitesses</Button>
                <Button variant="secondary" onClick={() => start('auto')}>
                  Laisser les capteurs guider
                </Button>
              </div>
            ) : (
              <Button variant="secondary" onClick={reset}>
                Replacer le robot au départ
              </Button>
            )}

            <div role="status" className="font-medium text-ink">
              {ended && (
                <p>
                  {`${run === 'auto' ? 'Le capteur qui voit la ligne noire ralentit la roue de son côté : le robot tourne. ' : ''}${rideResult(poses, path)}`}
                </p>
              )}
            </div>

            <p className="rounded-btn bg-raised px-3 py-2 text-sm text-ink-soft">
              Repère : comme avec les rames d’un canoë, si la <strong className="text-ink">roue droite</strong> pousse plus vite, le robot tourne vers la <strong className="text-ink">gauche</strong> (et inversement).
            </p>

            <details className="rounded-btn border border-line bg-raised px-3 py-1">
              <summary className="tap flex min-h-11 cursor-pointer items-center text-sm font-semibold text-ink-soft">
                Régler finement les vitesses (%)
              </summary>
              <div className="space-y-3 pb-2 pt-1">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {(['gauche', 'droite'] as const).map((side, i) => {
                    const currentSpeed = Math.round(i === 0 ? wheels.left : wheels.right);
                    const pct = Math.round((currentSpeed * 100) / 60);
                    const setSide = i === 0 ? setLeft : setRight;
                    return (
                      <div key={side} className="space-y-2 rounded-btn border border-line bg-surface p-2.5">
                        <label className="block text-sm font-semibold text-ink">
                          Roue {side} ({i === 0 ? 'G' : 'D'}) : {pct} % · {wheelSpeedLabel(currentSpeed)}
                          <input
                            aria-label={`Vitesse de la roue ${side}`}
                            aria-valuetext={`${pct} %, ${wheelSpeedLabel(currentSpeed)}`}
                            type="range"
                            min="0"
                            max="60"
                            step="1"
                            value={currentSpeed}
                            className="mt-1 block min-h-11 w-full accent-accent"
                            onChange={(e) => {
                              reset();
                              setSide(e.currentTarget.valueAsNumber);
                            }}
                          />
                        </label>
                        <div className="flex flex-wrap gap-1.5" role="group" aria-label={`Paliers pour la roue ${side}`}>
                          {wheelPresets.map((preset) => (
                            <Button
                              key={preset.label}
                              size="sm"
                              variant={currentSpeed === preset.value ? 'primary' : 'secondary'}
                              aria-pressed={currentSpeed === preset.value}
                              onClick={() => {
                                reset();
                                setSide(preset.value);
                              }}
                            >
                              {preset.label}
                            </Button>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={running}
                  onClick={() => changeBend(bend === 'gauche' ? 'droite' : 'gauche')}
                >
                  Inverser le virage ({bend === 'gauche' ? 'vers la droite' : 'vers la gauche'})
                </Button>
              </div>
            </details>
          </>
        )}
      </div>
    </div>
  );
}
