'use client';
import { landmarks } from '../observationLandmarks';
import { useSceneObservation } from '../useSceneObservation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowUpRight, Pause, Play, RotateCcw } from 'lucide-react';
import {
  createCapsuleReturn,
  returnFrame,
  returnCameraMoves,
  type CapsuleReturn,
  type CapsuleState,
  type ReturnMode,
} from '@/engines/cosmos/physics/capsuleReturn';
import type { CourtLight } from '@/engines/cosmos/renderer/ballCourt';
import { filmEnd, FilmLandmarks, PreviousStep, ReadingPace, useSkyPlayback } from '../SkyPlayback';
import { stationClock } from './StationView';
import { CapsuleAltitude, CapsulePortrait, CapsuleReturnView } from './CapsuleReturnView';
import { heatQuestion } from '../modelTopics';
import { ReturnComparison } from './ReturnComparison';
import { ShieldHeatLab } from './ShieldHeatLab';
import { useOrbitalZoom } from './useOrbitalZoom';
import { formatCapsuleAltitude } from './solarControls';

const { orbit, shield } = returnCameraMoves;
const brakeStops = [0, 7, orbit.from, 28, orbit.to, 61, 76, 82, shield.from, shield.to, 99, 101, 106, 110, 114, 120];
const highlights = [['Freinage', 7], ['Air brûlant', shield.to], ['Parachutes', 114], ['Arrivée', filmEnd]] as const;
const coastStops = [0, orbit.from, orbit.to, 70, 95, 120];
const speedKmh = (v: number) => Math.round(v * 3.6).toLocaleString('fr-FR') + ' km/h';
function observation(
  mode: ReturnMode,
  s: CapsuleState,
  flight: CapsuleReturn,
  zoom: number,
  compare: boolean,
  heldAt: ReturnType<typeof returnFrame>['heldAt'],
) {
  if (mode === 'coast') {
    if (s.t === 0) return ['Moteur éteint', 'Pars du même endroit. Cette fois, tu gardes toute ta vitesse de côté. À quelle hauteur seras-tu à la fin ?'];
    return ['Toujours en orbite', zoom >= 0.84
      ? 'Suis le point turquoise sur le cercle. La Terre attire la capsule et courbe son chemin. Son altitude reste de 400 km pendant tout cet essai.'
      : 'Regarde l’altitude. Tu avances toujours à 400 km du sol. Choisis « Voir la trajectoire » pour suivre ton tour de la Terre.'];
  }
  if (s.landed) return ['De retour sur Terre',
    'La capsule touche l’eau. Le moteur a changé son chemin. L’air et les parachutes ont freiné sa chute.'];
  if (heldAt === 'peak-heating') return ['L’air brûlant chauffe le bouclier',
    zoom >= 0.17 ? 'Retrouve la capsule dans la petite vue. Devant son bouclier, l’air est poussé et comprimé si vite qu’il devient brûlant.'
      : 'Regarde la lueur devant le bouclier noir. L’air se comprime et chauffe. Le bouclier protège les astronautes.'];
  if (s.t >= flight.deploy && s.t < flight.fullyOpen) return ['Ouverture des parachutes',
    zoom >= 0.17 ? 'Regarde la petite vue de la capsule, ou choisis « Près de la capsule » pour voir les parachutes.'
      : s.canopy === 0 ? 'L’air a déjà beaucoup freiné la capsule. Regarde juste au-dessus d’elle. Les parachutes vont sortir.'
        : 'Les parachutes se gonflent et la vitesse baisse. Avance encore pour les voir grands ouverts.'];
  if (s.canopy > 0) return ['Sous les parachutes',
    'Les trois parachutes s’appuient sur l’air et freinent la capsule. Regarde sa vitesse.'];
  if (s.t === 0) return ['Encore en orbite', 'Lis la vitesse de départ : environ trente fois celle d’un avion de ligne. Quand tu freineras, regarde de combien ce nombre diminue.'];
  if (s.firing) return ['Tu ralentis la capsule', zoom < 0.17
    ? 'Le moteur projette du gaz vers l’avant. Ce gaz pousse la capsule vers l’arrière : c’est la flèche orange. Ta vitesse baisse.'
    : 'Le moteur freine pendant que la capsule continue d’avancer. Regarde le nombre de kilomètres par heure diminuer.'];
  if (s.t <= flight.burnSeconds) {
    if (zoom >= 0.84) return [compare ? 'Deux chemins possibles' : 'Ta nouvelle trajectoire', compare
      ? 'Suis les petits points orange depuis ta capsule. Ils descendent vers la Terre. Le cercle turquoise montre le chemin que tu aurais suivi sans freiner.'
      : 'Suis les petits points orange. Ils montrent où ta capsule va passer, de plus en plus près de la Terre.'];
    if (zoom >= 0.37 && zoom <= 0.39 && compare) return ['Après douze secondes de freinage', 'Ta capsule est le point orange. Le cercle vide montre où tu serais sans freiner. Tu as déjà pris du retard, presque à la même hauteur.'];
    if (zoom > 0.39) return ['Ta capsule vue de loin', 'Le point orange marque ta capsule. Recule encore la caméra pour découvrir son chemin autour de la Terre.'];
    const lost = Math.round((Math.hypot(...s.reference.velocity) - s.speed) * 3.6);
    return ['Le freinage est terminé', `Tu as perdu ${lost} km/h. Tu files encore de côté à ${speedKmh(s.speed)}. Que verras-tu en reculant la caméra ?`];
  }
  if (s.t < flight.entry) return ['Le moteur est éteint',
    'Regarde l’altitude baisser. La Terre attire toujours la capsule. Elle prend même de la vitesse en descendant vers les couches d’air plus épaisses.'];
  if (s.t === flight.entry) return ['À 120 km du sol', 'Ici, l’air est encore très rare. Plus bas, la capsule va rencontrer beaucoup plus d’air. Surveille sa vitesse.'];
  if (s.speed > 2000 && s.t < flight.peakHeating) return ['De plus en plus d’air', 'Suis la hauteur et la vitesse. Plus bas, la capsule rencontre assez d’air pour perdre de la vitesse, même en descendant.'];
  if (s.speed > 2000) return ['L’air prend le relais', 'Regarde la vitesse baisser. La capsule rencontre de plus en plus d’air. Devant elle, le bouclier protège les astronautes de la chaleur.'];
  return ['Bientôt les parachutes', 'À très grande vitesse, l’air pourrait déchirer les parachutes. Regarde la vitesse baisser avant leur ouverture.'];
}
export function CapsuleReturnLab({
  light,
  onReturn,
  heating,
  editingPlace,
  nextHref,
  onHeat,
  onFlight,
}: {
  light: CourtLight;
  onReturn: () => void;
  heating: boolean;
  editingPlace: boolean;
  nextHref: string;
  onHeat: () => void;
  onFlight: () => void;
}) {
  const flight = useMemo(createCapsuleReturn, []);
  const [mode, setMode] = useState<ReturnMode>('brake'),
    [compare, setCompare] = useState(true);
  const scene = useRef<HTMLDivElement>(null);
  const [paired, setPaired] = useState(false);
  const stops = mode === 'brake' ? brakeStops : coastStops;
  function skipCameraMove(frame: number): { from: number; to: number } | undefined {
    if (!paired && manual === null) return;
    if (frame >= orbit.from && frame < orbit.to) return orbit;
    if (mode === 'brake' && frame >= shield.from && frame < shield.to) return shield;
  }
  const film = useSkyPlayback(undefined, 7, true, stops, 12, 0, skipCameraMove);
  const { seconds, zoom: auto, heldAt, chuteFraming } = returnFrame(film.frame, flight, mode);
  const state = useMemo(() => flight.at(seconds, mode), [seconds, mode, flight]);
  const { zoom, manual, aim, cancel, setManual } = useOrbitalZoom(auto, film.pause, film.calm);
  const peak = useMemo(() => flight.at(flight.peakHeating, 'brake'), [flight]);
  useEffect(() => {
    if (heating || editingPlace) { cancel(); film.pause(); }
  }, [heating, editingPlace, cancel, film.pause]);
  const activeMove = heldAt === 'burn-end' ? orbit : heldAt === 'peak-heating' ? shield : null;
  const readingStops = !paired && manual === null ? stops : stops.filter(f =>
    !(f > orbit.from && f <= orbit.to) && !(mode === 'brake' && f > shield.from && f <= shield.to));
  const previousFrom = (paired || manual !== null) && activeMove ? activeMove.from : film.frame;
  function showScene() { scene.current?.scrollIntoView?.({ block: 'nearest', behavior: 'instant' }); }
  function seek(frame: number) { cancel(); film.seek(frame); }

  const coast = paired ? flight.at(seconds, 'coast') : null;
  const [title, caption] = observation(mode, state, flight, zoom, compare, heldAt);
  function visit(frame: number) {
    setManual(null);
    seek(frame);
    showScene();
  }
  function reset(next = mode) {
    setPaired(false);
    cancel();
    setManual(null);
    film.cancel();
    setMode(next);
  }
  function play() {
    cancel();
    if (film.playing) {
      film.pause();
      return;
    }
    showScene();
    if (film.frame === filmEnd) setManual(null);
    if (film.calm) {
      film.seek(readingStops.find((f) => f > film.frame) ?? 0);
      return;
    }
    film.toggle();
  }
  const action = film.playing
    ? 'Pause'
    : film.frame === 0
      ? mode === 'brake'
        ? 'Ralentir ma capsule'
        : 'Partir sans freiner'
      : film.frame === filmEnd
        ? 'Rejouer le vol'
        : film.calm
          ? 'Étape suivante'
          : 'Reprendre';
  const observer = useSceneObservation([film.frame, zoom, mode, compare, paired].join(), paired || (compare && mode === 'brake' && zoom >= 0.23) ? landmarks.capsulePair : landmarks.capsule);
  if (heating) return <ShieldHeatLab sample={peak} light={light} editingPlace={editingPlace} onReturn={onFlight} />;
  return (
    <div {...observer.controls} className="throw-lab return-lab">
      <div className="throw-instrument">
        <div ref={scene}>
          <div className="throw-toolbar">
            <button type="button" className="drop-release" data-cap-play={film.playing ? undefined : ''} onClick={play}>
              {film.playing ? <Pause size={16} /> : <Play size={16} />} {action}
            </button>
            <PreviousStep current={previousFrom} stops={readingStops} onSeek={seek} />
            <FilmLandmarks current={film.frame} stops={readingStops} />
            <ReadingPace {...film} />
          </div>
          {coast ? <ReturnComparison light={light} descent={state} coast={coast} chuteFraming={chuteFraming} />
          : <div className="return-flight-window">
            <CapsuleReturnView
              flight={flight}
              state={state}
              light={light}
              zoom={zoom}
              chuteFraming={chuteFraming}
              mode={mode}
              playing={film.playing}
              compare={compare}
            />
            <div className="return-instruments">
              <div className="return-measures">
                <div>
                  <span>Altitude</span>
                  <b>
                    {formatCapsuleAltitude(state.height)}
                  </b>
                </div>
                <div>
                  <span>{state.landed ? 'Vitesse au contact' : 'Vitesse'}</span>
                  <b>{speedKmh(state.speed)}</b>
                </div>
              </div>
              <time className="throw-time" aria-label={'Temps de vol ' + stationClock(seconds) + (heldAt ? ', arrêt sur image' : '')}>
                <small>Temps de vol</small>{stationClock(seconds)}{heldAt && ' · Arrêt sur image'}
              </time>
              {zoom >= 0.84 && <div className="return-key">
                {mode === 'brake' && <span>Ta capsule</span>}
                {(compare || mode === 'coast') && <span className={mode === 'coast' ? 'coast solid' : 'coast'}>Orbite sans freinage</span>}
              </div>}
            </div>
          </div>}
          {mode === 'brake' && <div className="return-stops" role="group" aria-label="Moments du retour">
            {highlights.map(([name, frame]) => <button key={frame} type="button"
              aria-current={film.frame === frame ? 'step' : undefined}
              onClick={() => visit(frame)}>{name}</button>)}
            <button type="button" className="return-swap" onClick={() => {
              if (paired) {
                film.pause();
                setPaired(false);
              } else {
                setPaired(true);
                visit(filmEnd);
              }
            }}>{paired ? 'Revenir à ma capsule' : 'Comparer à l’arrivée'}</button>
          </div>}
        </div>
        {!paired && <div className="return-observation" aria-live={film.playing ? 'off' : 'polite'}>
          {(zoom > 0.67 || (zoom >= 0.17 && (heldAt === 'peak-heating' || chuteFraming > 0))) && (
            <CapsulePortrait light={light} state={state} chuteFraming={chuteFraming} />
          )}
          <div>
            <strong>{title}</strong>
            <p>{caption}</p>
          </div>
        </div>}
        <div className="throw-toolbar">
          <label>
            Parcourir le vol
            <input
              type="range"
              min={0}
              max={filmEnd}
              step=".1"
              value={film.frame}
              aria-label="Parcourir le retour sur Terre"
              aria-valuetext={stationClock(seconds) + (coast
                ? ` · Avec freinage, ${formatCapsuleAltitude(state.height)}. Sans freinage, ${formatCapsuleAltitude(coast.height)}.`
                : (heldAt ? ' · arrêt sur image · ' : ' · ') + title)}
              onChange={(e) => {
                cancel();
                film.seek(e.target.valueAsNumber);
              }}
            />
          </label>
          <button
            type="button"
            className="drop-reset"
            aria-label="Revenir au départ de la capsule"
            disabled={!film.frame && !film.playing && manual === null}
            onClick={() => reset()}
          >
            <RotateCcw size={16} />
          </button>
        </div>
      </div>
      {!paired && <div className="throw-camera return-camera">
        <button type="button" aria-pressed={zoom === 0} onClick={() => { aim(0, true); showScene(); }}>
          Près de la capsule
        </button>
        <label>
          Reculer la caméra
          <input
            type="range"
            min={0}
            max={100}
            step=".1"
            value={zoom * 100}
            aria-label="Recul de la caméra de la capsule"
            onChange={(e) => aim(e.target.valueAsNumber / 100, false)}
          />
        </label>
        <button type="button" aria-pressed={zoom === 1} onClick={() => { aim(1, true); showScene(); }}>
          Voir la trajectoire
        </button>
        {manual !== null && (
          <button
            type="button"
            onClick={() => {
              cancel();
              film.pause();
              setManual(null);
              showScene();
            }}
          >
            Revenir à la caméra automatique
          </button>
        )}
      </div>}
      {observer.cap}
      <CapsuleAltitude flight={flight} state={state} mode={mode} compare={paired || compare} />
      <p>Tu veux essayer l’autre vol ? Tu repartiras du même endroit.</p>
      <div className="return-options">
        <button type="button" onClick={() => { reset(mode === 'brake' ? 'coast' : 'brake'); showScene(); }}>
          {mode === 'brake' ? 'Essayer sans freiner' : 'Essayer avec le freinage'}
        </button>
        {mode === 'brake' && !paired && (
          <label>
            <input type="checkbox" checked={compare} onChange={(e) => { film.pause(); setCompare(e.target.checked); }} /> Montrer
            l’orbite sans freinage
          </label>
        )}
      </div>
      <div className="drop-next">
        <button type="button" onClick={onReturn}>
          <ArrowLeft size={16} /> Revenir au ballon dans la station
        </button>
        <a
          href={nextHref}
          onClick={(e) => {
            if (e.button || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
            e.preventDefault();
            cancel();
            onHeat();
          }}
        >
          {heatQuestion} {mode === 'coast' && '(vol avec freinage)'} <ArrowUpRight size={16} />
        </a>
      </div>
      <details>
        <summary>Pourquoi un petit freinage suffit-il pour rentrer ?</summary>
        <p>
          À 400 km du sol, la capsule a assez de vitesse de côté pour faire le tour de la Terre.
          Dans notre essai, son moteur la freine pendant douze secondes. Cela abaisse la partie de son orbite
          située de l’autre côté de la Terre. Quand elle y descend, l’air finit par la freiner bien plus que le moteur.
        </p>
        <p>
          Plus on monte, plus l’air est rare. Dans notre calcul, il commence à freiner la capsule à 120 km du sol.
          Tout là-haut, il est trop rare pour gonfler un parachute. Le halo montre où l’air chauffe le bouclier. Vers 3 km du sol, les parachutes se gonflent en huit secondes.
          Un vrai équipage suit les étapes prévues pour son vaisseau. Par exemple, le vaisseau Dragon ouvre de petits parachutes avant
          les grands et termine sa descente en mer.
        </p>
        <p>
          Notre capsule est imaginaire. L’ordinateur calcule son vol autour d’une Terre ronde et immobile, dans de l’air sans vent,
          jusqu’au premier contact avec la surface. La ville et l’heure choisies règlent le ciel au départ. En gros plan, le paysage et l’arrivée en mer sont imaginés. Le calcul ne prévoit pas un lieu précis.
          {' '}
          <a href="https://www.nasa.gov/humans-in-space/top-10-things-to-know-for-nasas-spacex-demo-2-return/">
            Découvrir le retour d’un équipage avec la NASA
          </a>
        </p>
      </details>
    </div>
  );
}
