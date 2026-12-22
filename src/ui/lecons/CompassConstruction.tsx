'use client';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent, type PointerEvent } from 'react';
import { animate } from 'framer-motion';
import { useCalmMotion } from '@/ui/hooks';
import { formatLength } from '@/engines/geometry/measure';
import { useToolDraftStore } from '@/ui/outils/useToolDraft';
import { useFamilyStore } from '@/stores/useFamilyStore';
import { blankCompass, readConstruction, type CompassWork } from './compassWork';
import {
  compassConstruction,
  compassMaxOpening,
  compassSheetHeight,
  compassRuler,
  centerZone,
  constructionPrompt,
  expectedOpening,
  sheetCenter,
} from '@/engines/lesson-visual/compass-construction';
import type { CompassTask } from '@/engines/lesson-visual/recipe';
import { Button } from '@/ui/kit';
import { InlineSvgFigure } from './InlineSvgFigure';

interface CompassProps { task: CompassTask; workKey?: string; onAttempt?: () => void }

export function CompassConstruction(props: CompassProps) {
  const owner = useFamilyStore(s => s.activeProfileId);
  const { task, workKey } = props;
  // Le tracé en cours appartient à un enfant et à cette version de la consigne.
  return <CompassSession key={JSON.stringify([owner, workKey, task.center, task.given, task.length_cm])} {...props} />;
}

function CompassSession({ task, onAttempt, workKey }: CompassProps) {
  const maxOpening = compassMaxOpening(task);
  const owner = useFamilyStore(s=>s.activeProfileId);
  const raw = useToolDraftStore(s=>workKey ? s.drafts[workKey] : undefined);
  const [local, setLocal] = useState(blankCompass);
  const work = useMemo(() => workKey ? readConstruction(raw, task) ?? blankCompass : local, [workKey, raw, task, local]);
  const { center, opening, traced, stepChecked } = work;
  function change(patch: Partial<CompassWork>) {
    if (!workKey) return setLocal(prev=>({...prev,...patch}));
    if (useFamilyStore.getState().activeProfileId !== owner) return;
    const store = useToolDraftStore.getState();
    if (store.drafts[workKey] !== raw) return;
    if (patch.center === null) store.clearDraft(workKey);
    else store.setDraft(workKey, JSON.stringify({...work,...patch}));
  }
  const [feedback, report] = useState('');
  const [turn, setTurn] = useState(1);
  const [playing, setPlaying] = useState(false);
  const calm = useCalmMotion();
  const playback = useRef<ReturnType<typeof animate> | null>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const followFocus = useRef(false);
  const figure = useMemo(() => compassConstruction(task, center, opening, traced), [task, center, opening, traced]);
  useEffect(() => {
    if (calm && playback.current) {
      playback.current.stop();
      playback.current = null;
      setPlaying(false);
      setTurn(1);
    }
    return () => playback.current?.stop();
  }, [calm]);
  useLayoutEffect(() => {
    if (!followFocus.current) return;
    followFocus.current = false;
    const target = center ? panel.current?.querySelector<HTMLElement>('[data-step-control]') : sheet.current?.querySelector('button');
    target?.focus();
  }, [center, traced]);

  function stop() {
    playback.current?.stop();
    playback.current = null;
    setPlaying(false);
  }
  function showTurn(from: number) {
    stop();
    if (calm) { setTurn(1); return; }
    setTurn(from);
    setPlaying(true);
    playback.current = animate(from, 1, {
      duration: 2.4 * (1 - from), ease: 'linear', onUpdate: setTurn,
      onComplete: () => { setTurn(1); playback.current = null; setPlaying(false); },
    });
  }
  const currentStep = !center ? 1 : !traced ? 2 : 3;

  function adjustOpening(next: number) {
    const clamped = Math.min(maxOpening, Math.max(0.5, Math.round(next * 10) / 10));
    change({opening:clamped});
    report('');
    onAttempt?.();
  }

  function placeCenter(event: MouseEvent<HTMLButtonElement>) {
    const box = (event.currentTarget.querySelector('svg') ?? event.currentTarget).getBoundingClientRect();
    const point = event.detail === 0 || !box.width || !box.height ? sheetCenter : {
      x: 360 * (event.clientX - box.left) / box.width,
      y: compassSheetHeight * (event.clientY - box.top) / box.height,
    };
    if (point.x < centerZone.left || point.x > centerZone.right || point.y < centerZone.top || point.y > centerZone.bottom) {
      report('Pose la pointe dans la zone dorée.');
      return;
    }
    followFocus.current = event.detail === 0;
    change({center:point});
    report('');
    onAttempt?.();
  }

  function readRuler(e: PointerEvent<HTMLDivElement>) {
    const box = e.currentTarget.getBoundingClientRect();
    if (box.width) adjustOpening((e.clientX - box.left) / box.width * maxOpening);
  }

  function draw(event: MouseEvent<HTMLButtonElement>) {
    onAttempt?.();
    const target = expectedOpening(task);
    if (Math.abs(opening - target) > 1e-6) {
      report(
        task.given === 'diameter'
          ? `Le diamètre traverse tout le cercle. Écarte les pointes de la moitié de ${formatLength(task.length_cm)}.`
          : `Regarde la règle en bas : règle l’écartement sur ${formatLength(target)} avant de tracer.`,
      );
      return;
    }
    followFocus.current = event.detail === 0;
    change({traced:true, stepChecked:1});
    showTurn(0);
    const paper = sheet.current;
    if (paper && paper.getBoundingClientRect().top < 0) {
      paper.scrollIntoView?.({ block: 'start', behavior: 'instant' });
    }
    report('');
  }

  const guidedSteps = [
    `Je place le centre ${task.center} sur la feuille.`,
    `J’écarte le compas de ${formatLength(opening)} sur la règle graduée${task.given === 'diameter' ? ` (la moitié du diamètre de ${formatLength(task.length_cm)})` : ''}.`,
    `Je pique la pointe en ${task.center} et je trace le cercle.`,
  ];

  const drawingDescription = center
    ? `${traced ? 'Tracé du cercle' : 'Ouverture du compas'} au point ${task.center}, écartement ${formatLength(opening)}`
    : `Feuille de construction avec règle graduée, prête à placer le centre ${task.center}`;

  return (
    <div ref={panel} role="region" aria-label="Construire au compas" className="grid grid-cols-1 items-start gap-5 border-t border-line pt-4 @[38rem]/experience:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
      <div className="space-y-1 @[38rem]/experience:col-span-2">
        <p className="font-semibold text-ink">{constructionPrompt(task)}</p>
        <p className="text-sm text-ink-soft">Geste {currentStep} sur 3 · {!center ? `Place le centre ${task.center} dans la zone dorée.`
          : !traced ? 'Touche la règle ou déplace le curseur pour écarter les pointes.' : 'Suis le tracé avec le curseur.'}</p>
      </div>
      <div className="min-w-0 space-y-2">
        <div ref={sheet} className="relative min-w-0 scroll-mt-24" style={{ '--angle-compas': (traced ? 360 * turn : 0) + 'deg', '--reste-compas': 1 - turn, '--diametre-compas': turn === 1 ? 1 : 0 } as CSSProperties}>
          {!center ? (
            <button
              type="button"
              className="tap block w-full cursor-pointer rounded-btn focus-visible:outline-accent"
              onClick={placeCenter}
              aria-label={`Placer le centre ${task.center}`}
            >
              <InlineSvgFigure svg={figure.drawing} description={drawingDescription} />
            </button>
          ) : (
            <InlineSvgFigure svg={figure.drawing} description={drawingDescription} />
          )}
          {center && !traced && <div aria-hidden="true" className="absolute min-h-11 -translate-y-1/2 cursor-ew-resize touch-none"
            style={{ left: (100 * compassRuler.left / 360) + '%', width: (100 * compassRuler.width / 360) + '%', top: (100 * compassRuler.y / compassSheetHeight) + '%' }}
            onPointerDown={e => { if (e.isPrimary && e.button === 0) { e.currentTarget.setPointerCapture(e.pointerId); readRuler(e); } }}
            onPointerMove={e => { if (e.currentTarget.hasPointerCapture(e.pointerId)) readRuler(e); }} />}
        </div>

        {traced && <div className="space-y-2">
          {!calm && <Button size="sm" variant="secondary" onClick={() => playing ? stop() : showTurn(turn === 1 ? 0 : turn)}>
            {playing ? 'Mettre le tracé en pause' : turn === 1 ? 'Revoir le tracé' : 'Continuer le tracé'}
          </Button>}
          <label className="block font-medium text-ink">Suivre le crayon
            <input data-step-control className="block min-h-11 w-full accent-accent" type="range" min="0" max="360"
              value={Math.round(turn * 360)} aria-valuetext={Math.round(turn * 360) + ' degrés sur 360'}
              onChange={e => { stop(); setTurn(e.currentTarget.valueAsNumber / 360); }} />
          </label>
        </div>}
      </div>
      <div className="min-w-0 space-y-3">
        {center && !traced && (
          <div className="space-y-3">
            <label className="block font-medium text-ink">
              Écartement des pointes · <strong>{formatLength(opening)}</strong>
              <input
                data-step-control
                aria-label="Ouverture du compas (cm)"
                type="range"
                min={0.5}
                max={maxOpening}
                step={0.1}
                value={opening}
                aria-valuetext={formatLength(opening)}
                className="block min-h-11 w-full accent-accent"
                onChange={(e) => adjustOpening(e.currentTarget.valueAsNumber)}
              />
            </label>
            <div className="flex flex-wrap gap-2">
              <Button variant="primary" onClick={draw}>Tracer le cercle</Button>
              <Button size="sm" variant="ghost" onClick={e => {
                followFocus.current = e.detail === 0; change(blankCompass); report('');
              }}>Déplacer le centre</Button>
            </div>
            <details>
              <summary className="tap flex min-h-11 cursor-pointer items-center text-sm font-medium text-ink-soft">Ajuster avec les boutons</summary>
              <div className="flex flex-wrap gap-2" role="group" aria-label="Régler l’écartement du compas">
                {[
                  { delta: -0.5, label: '− 0,5 cm' },
                  { delta: -0.1, label: '− 0,1 cm' },
                  { delta: 0.1, label: '+ 0,1 cm' },
                  { delta: 0.5, label: '+ 0,5 cm' },
                ].map(({ delta, label }) => (
                  <Button
                    key={label}
                    size="sm"
                    variant="secondary"
                    disabled={opening + delta < 0.49 || opening + delta > maxOpening + 0.01}
                    onClick={() => adjustOpening(opening + delta)}
                  >
                    {label}
                  </Button>
                ))}
              </div>
            </details>
          </div>
        )}

        <p role="status" className="font-medium text-ink">
          {traced ? (turn === 1 ? 'Bravo, ton cercle est tracé !' : `Bravo, ton cercle est tracé ! La pointe reste en ${task.center}.`) : feedback}
        </p>

        {traced && (
          <div className="space-y-3 rounded-card border border-line bg-raised p-3">
            <p className="font-semibold text-ink">
              Rayon = {formatLength(opening)} · Diamètre = {formatLength(2 * opening)}
            </p>
            <p className="text-sm text-ink-soft">
              Voici les 3 gestes de ton programme de construction, dans l’ordre :
            </p>
            <ol className="space-y-2">
              {guidedSteps.slice(0, Math.max(stepChecked, 1)).map((sentence, idx) => (
                <li key={sentence} className="flex items-start gap-2 rounded-btn bg-surface px-3 py-2 text-sm text-ink">
                  <span className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-kelp-soft font-bold text-ink">
                    {idx + 1}
                  </span>
                  <span>{sentence}</span>
                </li>
              ))}
            </ol>
            {stepChecked < guidedSteps.length && (
              <Button size="sm" variant="primary" onClick={() => change({stepChecked:stepChecked + 1})}>
                Voir le geste {stepChecked + 1} sur 3
              </Button>
            )}
            <div className="pt-1">
              <Button
                size="sm"
                variant="secondary"
                onClick={e => {
                  stop();
                  setTurn(1);
                  followFocus.current = e.detail === 0;
                  change(blankCompass);
                  report('');
                }}
              >
                Recommencer la construction
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
