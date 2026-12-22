'use client';

import { GravityChallenge } from './GravityChallenge';
import { landmarks } from '../observationLandmarks';
import { horizonLight } from '@/ui/mascotte/light';
import { useSceneObservation } from '../useSceneObservation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpRight, ArrowLeft, Minus, Pause, Play, Plus, RotateCcw } from 'lucide-react';
import { moonFilmFrameAt, moonFilmStart, spaceFilmStart, throwFlight, throwFrame, type ThrowStage } from '@/engines/cosmos/physics/throwOrbit';
import { closestZoom } from '@/engines/cosmos/renderer/throwCamera';
import type { CourtLight } from '@/engines/cosmos/renderer/ballCourt';
import { filmEnd, FilmLandmarks, PreviousStep, ReadingPace, useSkyPlayback } from '../SkyPlayback';
import { stationQuestion } from '../modelTopics';
import { flightTime, ThrowOrbitView } from './ThrowOrbitView';

const places = [
  { stage: 'court', label: 'Sur le terrain', frame: 0 },
  { stage: 'space', label: 'Autour de la Terre', frame: spaceFilmStart },
  { stage: 'moon', label: 'Jusqu’à la Lune', frame: moonFilmStart },
] as const;
const choices = {
  court: ['Un petit lancer', 'Un lancer plus fort'],
  space: ['Très vite', 'Moins vite'],
  moon: ['Avec son élan', 'Sans élan au départ'],
} as const;
const stops = [0, 10, 20, 32, spaceFilmStart, 51.5, 60, 77, 85, moonFilmStart, 99.75, 106.5, filmEnd];
const number = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });

function observation(stage: ThrowStage, progress: number, alternate: boolean, range: number, directions: boolean) {
  if (stage === 'court') {
    if (progress === 0) return 'Lance le ballon droit devant toi. Du doigt, montre où tu penses qu’il va toucher le sol.';
    if (progress < 1) return 'Suis les petits points derrière le ballon. Il avance et descend en même temps. La Terre le tire vers son centre.';
    return `Le ballon a touché le sol ${number.format(range)} m plus loin sur le terrain. Essaie l’autre lancer depuis la même hauteur. Lequel va le plus loin ?`;
  }
  if (stage === 'space') {
    if (progress === 0) return alternate
      ? 'Même lanceur, à 1 000 km du sol. Cette fois le ballon part moins vite de côté. Sa trace va-t-elle rejoindre la Terre ?'
      : 'Nouvel essai ! Imagine un lanceur à 1 000 km au-dessus du sol. Il envoie le ballon de côté beaucoup plus vite que ta main. Suis le point orange.';
    if (progress === 1) return alternate
      ? 'À cette vitesse, le ballon retombe sur la Terre. Essaie le même départ avec « Très vite ».'
      : 'Le ballon a fait le tour de la Terre. Il tombe tout le temps, mais le sol se courbe sous lui. On dit qu’il est en orbite.';
    return alternate
      ? 'Regarde l’espace entre le ballon et le sol. Il devient de plus en plus petit pendant que le ballon avance.'
      : 'Suis le trait orange. Le ballon change sans cesse de direction et reste à la même hauteur au-dessus du sol.';
  }
  if (alternate) {
    if (progress === 0) return 'Imaginons que la Lune s’arrête un instant. Si on la laisse partir sans aucune vitesse, par où va-t-elle passer ?';
    if (progress === 1) return 'La Lune touche la Terre. Sans vitesse de côté au départ, son chemin va droit vers la Terre. La vraie Lune, elle, avance de côté.';
    return 'Sa trace est droite. La Terre attire la Lune. Plus elle se rapproche, plus elle tombe vite.';
  }
  if (progress === 0) return 'Voici la Lune. Elle avance déjà de côté. Si la Terre la tire vers elle, par où va passer sa trace ?';
  if (progress === 1) return 'La Lune a fait le tour de la Terre. Elle avance et tombe en même temps. La Terre courbe son chemin à chaque instant, et la Lune passe toujours à côté d’elle.';
  if (progress >= 0.5) return 'La Lune est passée de l’autre côté. Sans attraction, elle continuerait tout droit. La Terre la tire toujours vers elle. Sa route s’arrondit.';
  return directions
    ? 'Suis la flèche bleue. Elle montre où va la Lune à cet instant. La flèche orange pointe vers la Terre. Regarde comment le chemin se courbe.'
    : 'Suis le trait clair. La Lune avance pendant que la Terre la tire vers elle. Sa route se courbe tout autour de la Terre.';
}

export function ThrowOrbitLab({
  active,
  editingPlace,
  light,
  nextHref,
  onStation,
  onReturn,
}: {
  active: boolean;
  editingPlace: boolean;
  light: CourtLight;
  nextHref: string;
  onStation: () => void;
  onReturn: () => void;
}) {
  const [compareMoon, setCompareMoon] = useState(false);
  const [strong, setStrong] = useState(false), [slow, setSlow] = useState(false), [rest, setRest] = useState(false);
  const [zoomOverride, setZoom] = useState<number | null>(null), [directions, setDirections] = useState(true);
  const scene = useRef<HTMLDivElement>(null);
  const longThrow = useMemo(() => throwFlight('court', true), []);
  const shortThrow = useMemo(() => throwFlight('court'), []);
  const hand = strong ? longThrow : shortThrow;
  const space = useMemo(() => throwFlight('space', slow), [slow]);
  const orbit = useMemo(() => throwFlight('moon'), []);
  const fall = useMemo(() => throwFlight('moon', true), []);
  const contactFrame = moonFilmFrameAt(fall.end / orbit.end);
  const checkpoints = useMemo(() => compareMoon
    ? [...stops, moonFilmFrameAt(0.5 * fall.end / orbit.end), contactFrame].sort((a, b) => a - b)
    : stops, [compareMoon, contactFrame, fall, orbit]);
  const film = useSkyPlayback(undefined, 10, true, checkpoints, 8);
  useEffect(() => {
    if ((!active || editingPlace) && film.playing) film.pause();
  }, [active, editingPlace, film.playing, film.pause]);
  const { stage, progress, zoom: auto } = throwFrame(film.frame);
  useEffect(() => setZoom(null), [stage]);
  const comparing = stage === 'moon' && compareMoon;
  const moon = rest && !compareMoon ? fall : orbit;
  const flight = { court: hand, space, moon }[stage];
  const alt = { court: strong, space: slow, moon: moon === fall }[stage];
  const zoom = Math.max(closestZoom[stage], zoomOverride ?? auto);
  const range = hand.trail[hand.trail.length - 1][0];
  const elapsedSeconds = comparing && film.frame === contactFrame ? fall.end : progress * flight.end;
  const atContact = film.frame >= contactFrame;
  const radius = Math.hypot(...flight.at(elapsedSeconds).position);
  const pullingBack = stage !== 'moon' && progress === 1;
  function seek(frame: number) {
    setZoom(null);
    film.seek(frame);
  }
  function showScene() {
    scene.current?.scrollIntoView?.({ block: 'nearest', behavior: 'instant' });
  }
  function toggleComparison() {
    // The solid Moon always has its sideways speed. Preserve the instant when
    // switching clocks, clamping only if the single radial experiment has ended.
    const duration = comparing && rest ? fall.end : orbit.end;
    setCompareMoon(!comparing);
    seek(stage === 'moon' ? moonFilmFrameAt(elapsedSeconds / duration) : moonFilmStart);
    showScene();
  }
  function play() {
    if (film.playing) {
      film.pause();
      return;
    }
    if (film.calm) {
      film.seek(checkpoints.find((f) => f > film.frame) ?? 0);
      return;
    }
    film.toggle();
  }
  function camera(next: number) {
    film.pause();
    setZoom(Math.max(closestZoom[stage], Math.min(1, next)));
  }
  const place = places.find((p) => p.stage === stage)!;
  function choose(alternate: boolean) {
    ({ court: setStrong, space: setSlow, moon: setRest })[stage](alternate);
    if (stage === 'moon') setCompareMoon(false);
    seek(place.frame);
    showScene();
  }
  const action = film.playing
    ? 'Pause'
    : film.frame === 0
      ? 'Lancer le ballon de côté'
      : film.frame === filmEnd
        ? 'Revoir depuis le terrain'
        : film.calm
          ? 'Étape suivante'
          : film.frame === spaceFilmStart
            ? 'Lancer depuis l’espace'
            : film.frame === moonFilmStart
              ? 'Suivre la Lune'
              : 'Reprendre';
  const Icon = film.playing ? Pause : film.frame === filmEnd ? RotateCcw : Play;
  let caption = observation(stage, progress, alt, range, directions);
  if (comparing) {
    const contactHours = Math.round(fall.end / 3600);
    if (progress === 0) caption = 'Les deux Lunes partent du même endroit. Le cercle vide est une copie imaginaire qui démarre sans vitesse. Où sera chacune dans quelques jours ?';
    else if (progress === 1) caption = 'La Lune a fait le tour de la Terre. Le cercle vide est resté là où la copie a touché la Terre. La Lune, elle, avance de côté pendant que la Terre la tire. Elle tombe sans cesse, mais passe toujours à côté de la Terre.';
    else if (atContact) caption = `Après environ ${Math.floor(contactHours / 24)} jours et ${contactHours % 24} heures, la copie touche la Terre. Le cercle vide est resté là où la copie a touché la Terre. Suis la Lune : elle continue son tour.`;
    else caption = 'Le trait clair tourne avec la Lune. Le cercle vide laisse un pointillé droit vers la Terre. La Terre attire les deux Lunes, mais une seule avançait de côté au départ.';
  } else if (stage === 'court' && zoom > 0.12) {
    caption = progress === 1
      ? 'Le ballon est au sol. Son petit cercle marque sa place. De loin, tu peux voir que le terrain fait partie d’une Terre ronde.'
      : 'Le ballon est minuscule à cette distance. Son cercle marque sa place. Rapproche la caméra pour retrouver le terrain.';
  } else if (stage === 'space' && zoom < 0.68) {
    caption = 'La caméra suit le ballon de près. Pour retrouver la Terre entière et la forme de son chemin, choisis « Revenir à la caméra automatique ».';
  } else if (stage === 'space' && film.frame > 77 && zoom > 0.8) {
    caption = 'L’image du lancer est arrêtée. Cherche la Terre, puis regarde jusqu’où il faut reculer pour voir aussi la Lune.';
  }
  const observer = useSceneObservation([film.frame, zoom, alt, compareMoon, directions].join(), stage === 'moon' ? landmarks.moonOrbit : stage === 'space' ? landmarks.orbitalBall : landmarks.throw, stage === 'court' ? horizonLight(light.altitude) : 'espace');
  if (!active) return null;
  return (
    <div {...observer.controls} className="throw-lab">
      <div className="throw-stops" role="group" aria-label="Étapes du voyage">
        {places.map((p) => (
          <button key={p.stage} type="button" aria-pressed={p.stage === stage} onClick={() => { seek(p.frame); showScene(); }}>
            {p.label}
          </button>
        ))}
      </div>
      <div className="throw-camera">
        <button
          type="button"
          aria-label="Rapprocher la caméra"
          disabled={zoom <= closestZoom[stage]}
          onClick={() => camera(zoom - 0.1)}
        >
          <Plus size={16} />
        </button>
        <label>
          Reculer la caméra
          <input
            type="range"
            min={closestZoom[stage] * 100}
            max={100}
            step={0.1}
            value={zoom * 100}
            onChange={(e) => camera(e.target.valueAsNumber / 100)}
            aria-label="Recul de la caméra"
          />
        </label>
        <button type="button" aria-label="Éloigner la caméra" disabled={zoom >= 1} onClick={() => camera(zoom + 0.12)}>
          <Minus size={16} />
        </button>
        {zoomOverride !== null && (
          <button type="button" onClick={() => setZoom(null)}>
            Revenir à la caméra automatique
          </button>
        )}
        {zoomOverride !== null && stage !== 'moon' && zoom > 0.95 ? (
          <button type="button" onClick={() => { seek(moonFilmStart); showScene(); }}>
            Observer l’orbite de la Lune
          </button>
        ) : (
          zoomOverride !== null &&
          stage === 'court' &&
          zoom > 0.65 && (
            <button type="button" onClick={() => { seek(spaceFilmStart); showScene(); }}>
              Essayer le lancer depuis l’espace
            </button>
          )
        )}
      </div>
      <div className="throw-instrument">
        <div ref={scene}>
          <div className="throw-toolbar orbit-transport">
            <button type="button" className="drop-release" data-cap-play={film.playing ? undefined : ''} onClick={play}>
              <Icon size={17} />
              {action}
            </button>
            <GravityChallenge site={light.site} onOpen={film.pause} />
            <PreviousStep current={film.frame} stops={checkpoints} onSeek={film.seek} />
            <FilmLandmarks current={film.frame} stops={checkpoints} />
          </div>
          <ThrowOrbitView
            flight={flight}
            hand={hand}
            framingRangeM={longThrow.trail[longThrow.trail.length - 1][0]}
            moonStart={orbit.trail[0]}
            moonPeriod={orbit.end}
            otherMoon={comparing ? fall : undefined}
            light={light}
            zoom={zoom}
            seconds={elapsedSeconds}
            pullingBack={pullingBack}
            moving={film.playing}
            directions={directions}
          />
        </div>
        <p className="throw-caption orbit-caption" aria-live={film.playing ? 'off' : 'polite'}>{caption}</p>
        <div className="throw-toolbar">
          <ReadingPace {...film} />
          <label>
            Parcourir l’animation
            <input
              aria-label="Parcourir le lancer et l’orbite"
              type="range"
              min={0}
              max={filmEnd}
              step={0.1}
              value={film.frame}
              onChange={(e) => film.seek(e.target.valueAsNumber)}
              aria-valuetext={place.label + ', ' + flightTime(elapsedSeconds) + ' depuis le départ' + (pullingBack ? ', arrêt sur image' : '')}
            />
          </label>
        </div>
      </div>
      <div className="throw-settings">
        <div
          role="group"
          aria-label={stage === 'moon' ? 'Élan de la Lune' : 'Vitesse du lancer'}
          className="throw-choices"
        >
          {choices[stage].map((label, i) => (
            <button
              key={label}
              type="button"
              onClick={() => choose(Boolean(i))}
              aria-pressed={!comparing && alt === Boolean(i)}
            >
              {label}
            </button>
          ))}
        </div>
        <small className="throw-measure">
          {stage === 'court'
            ? 'Lancer à ' + flight.speed + ' mètres par seconde'
            : stage === 'space'
              ? 'Départ à ' + number.format(flight.speed / 1000) + ' kilomètres par seconde'
              : (comparing ? 'Lune avec élan à ' : 'Lune à ') + Math.round(radius / 1000).toLocaleString('fr-FR') + ' km du centre de la Terre'}
        </small>
      </div>
      <div className="throw-choices">
        <button type="button" aria-pressed={comparing} onClick={toggleComparison}>Comparer avec une Lune sans élan</button>
        {comparing && <button type="button" onClick={() => { seek(contactFrame); showScene(); }}>Voir la copie toucher la Terre</button>}
      </div>
      <label className="throw-key">
        <input type="checkbox" checked={directions} onChange={(e) => setDirections(e.target.checked)} />
        Montrer les flèches du mouvement et de l’attraction
      </label>
      {observer.cap}
      <div className="drop-next">
        <button type="button" onClick={onReturn}>
          <ArrowLeft size={16} /> Revenir à la chute du ballon
        </button>
        <a
          href={nextHref}
          onClick={(e) => {
            if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
            e.preventDefault();
            onStation();
          }}
        >
          {stationQuestion} <ArrowUpRight size={16} />
        </a>
      </div>
      <details>
        <summary>Comment cette expérience est-elle calculée ?</summary>
        <p>
          On lance le ballon à l’horizontale. Au départ, le dessous du ballon est à 1,5 m du sol.
          Plus le ballon est loin du centre de la Terre, moins elle le tire. Deux fois plus loin du
          centre, elle le tire quatre fois moins fort. Dans ce calcul, la Terre est une boule parfaite, sans air.
          On ne compte pas non plus la vitesse que donne la Terre en tournant sur elle-même.
        </p>
        <p>
          Chaque nouvel essai remet l’horloge à zéro. Le lancer sur le terrain dure un peu plus d’une
          demi-seconde : tu le vois au ralenti. Dans l’espace, au contraire, le temps défile plus vite.
          Un cercle entoure les objets trop petits pour être vus à leur vraie taille. Les flèches montrent
          seulement des directions. La ville et l’heure règlent la lumière de départ.
        </p>
        <p>
          La Terre attire la Lune et la Lune attire la Terre. Sur le dessin, la Terre reste au centre.
          On voit l’orbite de dessus. Elle est légèrement ovale : c’est une ellipse. L’expérience commence
          toujours quand la Lune est au plus près de la Terre. Un tour dure environ 27,3 jours.
          Le calcul utilise la masse des deux astres et la taille moyenne de l’orbite.
          On ne compte pas l’attraction du Soleil, et sa lumière vient toujours du même côté.
          Pour la copie imaginaire, le calcul s’arrête quand les deux boules se touchent.{' '}
          <a href="https://science.nasa.gov/moon/moon-phases/">
            L’orbite de la Lune expliquée par la NASA (en anglais)
          </a>
        </p>
      </details>
    </div>
  );
}
