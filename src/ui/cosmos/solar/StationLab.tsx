'use client';

import { GravityChallenge } from './GravityChallenge';
import { landmarks } from '../observationLandmarks';
import { useSceneObservation } from '../useSceneObservation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowUpRight, Minus, Pause, Play, Plus, RotateCcw } from 'lucide-react';
import {
  createStationFlight,
  gravityFraction,
  ballRelease,
  stationAltitudeM,
  stationCameraMove,
  stationExteriorZoom,
  stationComparisonZoom,
  stationFrame,
  stationGravity,
  stationPeriod,
} from '@/engines/cosmos/physics/stationFlight';
import type { CourtLight } from '@/engines/cosmos/renderer/ballCourt';
import { useSkyPlayback, FilmLandmarks, PreviousStep, ReadingPace, filmEnd } from '../SkyPlayback';
import { returnQuestion } from '../modelTopics';
import { useOrbitalZoom } from './useOrbitalZoom';
import { stationClock, StationView, wallMarkVisible } from './StationView';

const num = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });
const comparisonFrame = 58;
const stops = [0, 4, 14, stationCameraMove.from, 41, comparisonFrame, stationCameraMove.to, 89, 104, filmEnd];
const fixedStops = stops.filter(frame => frame <= stationCameraMove.from || frame > stationCameraMove.to);
const perspectives = [
  ['Dans la cabine', 0],
  ['Station entière', stationExteriorZoom],
  ['Depuis l’espace', 1],
] as const;
export function StationLab({
  active,
  editingPlace,
  light,
  nextHref,
  onCapsule,
  onReturn,
}: {
  active: boolean;
  editingPlace: boolean;
  light: CourtLight;
  nextHref: string;
  onCapsule: () => void;
  onReturn: () => void;
}) {
  const scene = useRef<HTMLDivElement>(null);
  function cameraMoveToSkip(): typeof stationCameraMove | undefined {
    return manual === null ? undefined : stationCameraMove;
  }
  const film = useSkyPlayback(undefined, 4, true, stops, 6, 0, cameraMoveToSkip);
  const flight = useMemo(createStationFlight, []);
  const { seconds, zoom: auto, clockHeld } = stationFrame(film.frame);
  const state = useMemo(() => flight.at(seconds), [flight, seconds]);
  const [tangent, setTangent] = useState(true);
  const { zoom, manual, setManual, aim, cancel } = useOrbitalZoom(auto, film.pause, film.calm);
  useEffect(() => {
    if (!active || editingPlace) {
      cancel();
      film.pause();
    }
  }, [active, editingPlace, cancel, film.pause]);
  const readingStops = manual === null ? stops : fixedStops;
  const previousFrom = manual !== null && clockHeld ? stationCameraMove.from : film.frame;
  function showScene() {
    scene.current?.scrollIntoView?.({ block: 'nearest', behavior: 'instant' });
  }
  function compareAtSix() {
    cancel();
    setTangent(true);
    setManual(null);
    film.seek(comparisonFrame);
    showScene();
  }
  function seek(frame: number) {
    cancel();
    film.seek(frame);
  }
  function play() {
    cancel();
    if (film.playing) {
      film.pause();
      return;
    }
    if (film.frame === filmEnd) setManual(null);
    if (film.calm) {
      seek(readingStops.find((n) => n > film.frame) ?? 0);
      return;
    }
    film.toggle();
  }
  function reset() {
    cancel();
    film.cancel();
    setManual(null);
  }
  const drift = Math.hypot(state.ball.along - ballRelease.along, state.ball.out - ballRelease.out);
  const action = film.playing
    ? 'Pause'
    : film.frame === 0
      ? 'Lâcher le ballon'
      : film.frame === filmEnd
        ? 'Revoir le lâcher'
        : film.calm
          ? 'Étape suivante'
          : 'Reprendre';
  const Icon = film.playing ? Pause : film.frame === filmEnd ? RotateCcw : Play;
  const landmark = wallMarkVisible(zoom) ? landmarks.station
    : zoom < 0.19 ? landmarks.cabin
    : zoom < 0.475 ? landmarks.stationBody
    : clockHeld && tangent && Math.abs(zoom - stationComparisonZoom) < 0.005 ? landmarks.stationPaths
    : landmarks.stationOrbit;
  const observer = useSceneObservation([film.frame, zoom, tangent].join(), landmark);
  if (!active) return null;
  return (
    <div {...observer.controls} className="throw-lab station-lab">
      <div className="throw-stops" role="group" aria-label="Points de vue sur la station">
        {perspectives.map(([name, z]) => (
          <button
            key={name}
            type="button"
            aria-pressed={Math.abs(zoom - z) < 0.015}
            onClick={() => { aim(z, true); showScene(); }}
          >
            {name}
          </button>
        ))}
      </div>
      <div className="throw-instrument">
        <div ref={scene}>
          <div className="throw-toolbar">
            <button type="button" className="drop-release" data-cap-play={film.playing ? undefined : ''} onClick={play}>
              <Icon size={17} />{action}
            </button>
            <GravityChallenge site={light.site} onOpen={() => { cancel(); film.pause(); }} />
            <PreviousStep current={previousFrom} stops={readingStops} onSeek={seek} />
            <FilmLandmarks current={film.frame} stops={readingStops} />
          </div>
          <StationView
            light={light} flight={flight} state={state} clockHeld={clockHeld}
            zoom={zoom} tangent={tangent} playing={film.playing}
          />
        </div>
        <div className="throw-toolbar">
          <button type="button" className="sky-scene-action" onClick={compareAtSix}>Comparer les chemins à 6 secondes</button>
          <ReadingPace {...film} />
          <label>
            Parcourir l’animation
            <input
              type="range"
              aria-label="Parcourir la chute dans la station"
              aria-valuetext={
                stationClock(seconds) + (clockHeld ? ', arrêt sur image' : '') +
                (zoom < 0.19
                  ? ', dans la cabine'
                  : zoom > 0.86
                    ? ', depuis l’espace'
                    : ', autour de la station')
              }
              min={0}
              max={filmEnd}
              step={0.1}
              value={film.frame}
              onChange={(e) => seek(e.target.valueAsNumber)}
            />
          </label>
          <button
            type="button"
            className="drop-reset"
            aria-label="Remettre le ballon en main"
            onClick={reset}
            disabled={film.frame === 0 && !film.playing && manual === null}
          >
            <RotateCcw size={16} />
          </button>
        </div>
      </div>

      <div className="throw-camera">
        <button
          type="button"
          aria-label="Rapprocher la caméra"
          disabled={zoom <= 0}
          onClick={() => aim(zoom - 0.16, true)}
        >
          <Plus size={16} />
        </button>
        <label>
          Reculer la caméra
          <input
            type="range"
            aria-label="Recul de la caméra de la station"
            min={0}
            max={100}
            step={0.1}
            value={zoom * 100}
            onChange={(e) => aim(e.target.valueAsNumber / 100, false)}
          />
        </label>
        <button
          type="button"
          aria-label="Éloigner la caméra"
          disabled={zoom >= 1}
          onClick={() => aim(zoom + 0.16, true)}
        >
          <Minus size={16} />
        </button>
        {manual !== null && (
          <button
            type="button"
            onClick={() => {
              cancel();
              film.pause();
              setManual(null);
            }}
          >
            Revenir à la caméra automatique
          </button>
        )}
      </div>
      {zoom >= 0.475 && (
        <div className="station-directions">
          <label>
            <input type="checkbox" checked={tangent} onChange={(e) => { film.pause(); setTangent(e.target.checked); }} />{' '}
            Comparer au chemin tout droit sans attraction
          </label>

        </div>
      )}
      {observer.cap}
      <div className="station-measures">
        <div>
          <span>Distance au sol</span>
          <b>{num.format(stationAltitudeM / 1000)} km</b>
        </div>
        <div>
          <span>Attraction, comparée au sol</span>
          <b>{Math.round(gravityFraction * 100)} %</b>
        </div>
        <div>
          <span>Vitesse autour de la Terre</span>
          <b>{num.format(Math.hypot(...state.centre.velocity) / 1000)} km par seconde</b>
        </div>
      </div>
      <p>La station est environ quarante fois plus haut qu’un avion de ligne. À sa vitesse, tu irais de Paris à Marseille en moins d’une minute et demie.</p>
      <div className="drop-next">
        <button type="button" onClick={onReturn}>
          <ArrowLeft size={16} /> Revenir au lancer et à la Lune
        </button>
        <a
          href={nextHref}
          onClick={(e) => {
            if (e.button || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
            e.preventDefault();
            cancel();
            onCapsule();
          }}
        >
          {returnQuestion} <ArrowUpRight size={16} />
        </a>
      </div>
      <details>
        <summary>Pourquoi le ballon flotte-t-il dans la cabine ?</summary>
        <p>
          Sur Terre, le sol appuie sur tes pieds et te soutient. Dans la cabine, tes pieds peuvent quitter le plancher. La station, ton corps et le ballon tombent ensemble autour de la Terre. À 400 km, la Terre attire encore le ballon presque aussi fort qu’au sol. Chaque seconde, elle fait gagner{' '}
          {num.format(stationGravity)} mètres par seconde à un objet qui tombe, contre 9,8 au sol. Quand tout tombe ensemble, on parle de chute libre. C’est elle qui donne l’impression de ne rien peser.
        </p>
        <p>
          À cet instant, le ballon s’est déplacé de{' '}
          {drift < 0.001 ? 'moins de 1 mm' : num.format(drift * 100) + ' cm'} par rapport au point du lâcher
          dans la cabine. Voici pourquoi. Le ballon n’est pas au centre de la station : la Terre ne l’attire pas tout à fait
          comme elle. Et la cabine tourne lentement pour garder son plancher vers la Terre. Le ballon s’écarte donc un tout petit peu du trait sur le mur.
        </p>
        <p>
          Cette station est imaginaire. Elle fait le tour de la Terre sur un cercle parfait, en {num.format(stationPeriod / 60)}{' '}
          minutes environ. La ville et la date règlent la lumière au départ. La main lâche le ballon sans le pousser. L’air
          de la cabine est calme et les moteurs sont éteints. On ne compte pas le freinage du peu d’air qui reste à cette altitude. Quand la caméra recule, le temps s’arrête après six secondes.
          Ensuite, il accélère pour que la courbe soit visible.{' '}
          <a href="https://www.nasa.gov/learning-resources/for-kids-and-students/what-is-microgravity-2/">
            L’apesanteur expliquée par la NASA (en anglais)
          </a>
        </p>
      </details>
    </div>
  );
}
