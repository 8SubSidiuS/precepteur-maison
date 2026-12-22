'use client';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ObservatoryRecipe } from '@/engines/cosmos/exerciseRecipe';
import { displayDropSeconds, exerciseFlight, exerciseOrbit, mainCentreSeparation, referenceCourt } from '@/engines/cosmos/exerciseModel';
import { ballTrace, hasReachedBallMark, TRACE_PERIOD_S } from '@/engines/cosmos/physics/ballDrop';
import { M31_MODEL } from '@/engines/cosmos/galaxies/m31';
import { solarAltitude, subsolarPoint } from '@/engines/cosmos/physics/daylight';
import { useFamilyStore } from '@/stores/useFamilyStore';
import { readDraft, writeDraft } from '@/ui/mission/stepDraft';
import { DropCourt } from './solar/BallDropLab';
import { OrbitMap } from './galaxies/M31Lab';
import { displayTime, distanceInLightYears } from './galaxies/GalaxyCentre';
import { filmEnd, quarterStops, SkyPlayback, useSkyPlayback } from './SkyPlayback';

const utc = Date.UTC(2026, 2, 20, 12);
const centimetres = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });
const sun = subsolarPoint(utc);
const light = { site: referenceCourt, utc, sun, altitude: solarAltitude(referenceCourt.latitudeDeg, referenceCourt.longitudeDeg, sun) };

type ExerciseProps = { recipe: ObservatoryRecipe; atEnd?: boolean; preview?: boolean; draftKey?: string };
type View = { frame: number; zoom: boolean; side: boolean };

function readView(key: string | undefined, fallback: View): View {
  const stored = key && readDraft(key);
  if (stored) {
    try {
      const view = JSON.parse(stored);
      if (view && Number.isFinite(view.frame) && view.frame >= 0 && view.frame <= filmEnd &&
          typeof view.zoom === 'boolean' && typeof view.side === 'boolean') return view;
    } catch { /* An unreadable observation starts at the normal opening frame. */ }
  }
  return fallback;
}

export default function ObservatoryExercise({ draftKey, ...props }: ExerciseProps) {
  const { recipe, preview } = props;
  const profile = useFamilyStore(s => draftKey && !preview ? s.activeProfileId : null);
  const settings = recipe.scene === 'ballon' ? [recipe.world, recipe.height_cm] : [recipe.trial, recipe.billions_of_years];
  const sceneKey = [recipe.version, recipe.scene, ...settings].join('/');
  const checkpoint = profile && draftKey ? `${draftKey}/observatoire/${sceneKey}` : undefined;
  return <ExerciseScene key={JSON.stringify([profile, checkpoint, sceneKey, !!props.atEnd])} {...props} checkpoint={checkpoint} profile={profile} />;
}

function ExerciseScene({ recipe, atEnd = false, preview = false, checkpoint, profile }:
  ExerciseProps & { checkpoint?: string; profile: string | null }) {
  const scene = useRef<HTMLElement>(null);
  const openingFrame = atEnd ? filmEnd : 0;
  const [initial] = useState(() => readView(checkpoint, { frame: openingFrame, zoom: false, side: false }));
  const [zoomOnPair, setZoomOnPair] = useState(initial.zoom);
  const [sideView, setSideView] = useState(initial.side);
  const lastSaved = useRef(initial);
  const visible = useRef(initial);
  const experiment = useMemo(() => {
    if (recipe.scene === 'ballon') {
      const flight = exerciseFlight(recipe);
      const marks = ballTrace(flight);
      const stops = [...marks.map(mark => mark.seconds / flight.impactS * filmEnd), filmEnd];
      return { scene: 'ballon' as const, flight, marks, stops, height: recipe.height_cm,
        world: recipe.world, durationMs: flight.impactS * 6000 };
    }
    const orbit = exerciseOrbit(recipe);
    const frameAtStep = (step: number) => step * M31_MODEL.timeStepGyr / recipe.billions_of_years * filmEnd;
    const firstPass = frameAtStep(orbit.fine.firstPericentre.step);
    const encounters = orbit.fusion ? [firstPass, frameAtStep(orbit.fusion.step)] : [firstPass];
    const stops = [...new Set([...quarterStops, ...encounters.filter(frame => frame < filmEnd)])].sort((a, b) => a - b);
    return { scene: 'andromede' as const, recipe, orbit, stops, firstPass, durationMs: recipe.billions_of_years * 1500 };
  }, [recipe]);
  const film = useSkyPlayback(undefined, experiment.stops[1], true, experiment.stops,
    0, initial.frame, undefined, experiment.durationMs / filmEnd);
  const { playing, pause } = film;
  const saveView = useCallback(() => {
    if (!checkpoint || profile !== useFamilyStore.getState().activeProfileId) return;
    const view = visible.current;
    if (view.frame === lastSaved.current.frame && view.zoom === lastSaved.current.zoom && view.side === lastSaved.current.side) return;
    writeDraft(checkpoint, view.frame === openingFrame && !view.zoom && !view.side ? '' : JSON.stringify(view));
    lastSaved.current = view;
  }, [checkpoint, profile, openingFrame]);
  useLayoutEffect(() => {
    visible.current = { frame: film.frame, zoom: zoomOnPair, side: sideView };
    if (!playing) saveView();
  }, [film.frame, zoomOnPair, sideView, playing, saveView]);
  useEffect(() => {
    if (!checkpoint) return;
    function leavePage() { saveView(); pause(); }
    window.addEventListener('pagehide', leavePage);
    return () => { window.removeEventListener('pagehide', leavePage); saveView(); };
  }, [checkpoint, saveView, pause]);
  useEffect(() => {
    if (!playing) return;
    function pauseBehindSheet() {
      const dialog = document.activeElement?.closest('[role="dialog"][aria-modal="true"]');
      if (dialog && !dialog.contains(scene.current)) pause();
    }
    pauseBehindSheet();
    document.addEventListener('focusin', pauseBehindSheet);
    return () => document.removeEventListener('focusin', pauseBehindSheet);
  }, [playing, pause]);
  const fraction = film.frame / filmEnd;
  const time = fraction * (experiment.scene === 'ballon' ? experiment.flight.impactS : experiment.recipe.billions_of_years);
  const clock = experiment.scene === 'ballon'
    ? displayDropSeconds(time) + ' s'
    : displayTime(time);
  const separation = experiment.scene === 'andromede' ? mainCentreSeparation(experiment.recipe, time) : null;
  return <section ref={scene} className="sky-manipulation" aria-label="Expérience de l’Observatoire">
    {experiment.scene === 'ballon' ? <>
      <p>Le bas du ballon part à {experiment.height} cm du sol, {experiment.world === 'earth' ? 'sur Terre' : 'sur la Lune'}. Le calcul ignore l’effet de l’air.</p>
      <DropCourt flight={experiment.flight} light={light} seconds={time} ignoreAir />
      <p>Temps depuis le lâcher · {clock}. Le film est ralenti. Un point marque la hauteur du bas du ballon toutes les {TRACE_PERIOD_S.toLocaleString('fr-FR')} s.</p>
      <details>
        <summary>Lire les marques du ballon</summary>
        <table>
          <caption>Hauteur du bas du ballon au passage de chaque marque</caption>
          <thead><tr><th scope="col">Temps depuis le lâcher (s)</th><th scope="col">Hauteur (cm)</th></tr></thead>
          <tbody>{experiment.marks.filter(mark => hasReachedBallMark(time, mark.seconds)).map(mark => <tr key={mark.seconds}>
            <td>{displayDropSeconds(mark.seconds)}</td><td>{centimetres.format(100 * mark.clearanceM)}</td>
          </tr>)}</tbody>
        </table>
      </details>
    </> : <>
      <p>Essai {experiment.recipe.trial} · {clock}. Suis les centres de la Voie lactée et d’Andromède.</p>
      <OrbitMap orbit={experiment.orbit} time={time} projection={sideView ? 'xz' : 'xy'} pointCount={0} mainPairOnly zoomOnPair={zoomOnPair} />
      <button type="button" aria-pressed={zoomOnPair} onClick={() => setZoomOnPair(value => !value)}>Gros plan sur les centres</button>
      <button type="button" aria-pressed={sideView} onClick={() => setSideView(value => !value)}>Voir la carte de côté</button>
      {film.frame >= experiment.firstPass && <p>
        Premier passage au plus près à {displayTime(experiment.orbit.fine.firstPericentre.step * M31_MODEL.timeStepGyr)} dans cet essai.
        À cet instant, environ {distanceInLightYears(experiment.orbit.fine.firstPericentre.distanceKpc)} années-lumière séparaient les deux centres.
      </p>}
      <p>{separation === null
        ? 'Un centre commun. Le modèle suit un seul centre dès que les deux sont assez proches. Dans le ciel, les galaxies mettent du temps à se mélanger.'
        : <>Le cercle repère la Voie lactée et le losange Andromède. Leurs centres sont à environ {distanceInLightYears(separation)} années-lumière l’un de l’autre dans l’espace. S’ils semblent se toucher sur la carte, change de vue pour voir la profondeur.</>}</p>
    </>}
    <SkyPlayback film={film} showPace={!preview} />
    <label>Parcourir la scène
      <input type="range" min="0" max={filmEnd} step="1" aria-valuetext={clock} value={Math.round(film.frame)} onChange={e => film.seek(e.currentTarget.valueAsNumber)} />
    </label>
    <button type="button" disabled={film.frame === filmEnd} onClick={() => film.seek(filmEnd)}>Observer la fin</button>
  </section>;
}
