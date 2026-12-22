'use client';
import { useScenePainting } from '../useScenePainting';
import { landmarks } from '../observationLandmarks';
import { useSceneObservation } from '../useSceneObservation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Pause, Play, RotateCcw } from 'lucide-react';
import { type CapsuleState } from '@/engines/cosmos/physics/capsuleReturn';
import { shieldAir, shockCameraMove, shockFrame, type ShieldAir } from '@/engines/cosmos/physics/shockAir';
import { createShockPainter, shockCamera, shockGap } from '@/engines/cosmos/renderer/shockLayer';
import { AirParcel } from './AirParcel';
import { shieldEdge } from '@/engines/cosmos/renderer/capsule';
import type { CourtLight } from '@/engines/cosmos/renderer/ballCourt';
import { sceneArt } from '../SkyPainting';
import { OrbitalStars } from './OrbitalBackdrop';
import { withMinusSign } from '../formatTime';
import { filmEnd, FilmLandmarks, PreviousStep, ReadingPace, useSkyPlayback } from '../SkyPlayback';
import { useOrbitalZoom } from './useOrbitalZoom';

const number = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });
const kmh = (v: number) => Math.round(v * 3.6).toLocaleString('fr-FR') + ' km/h';
const stops = [0, 12, shockCameraMove.from, 40, shockCameraMove.to, 66, 80, 93, 106, filmEnd];
const fixedStops = stops.filter(f => f <= shockCameraMove.from || f > shockCameraMove.to);
// Seconds of physical flow per unit of presentation time, deliberately slowed.
const flowSecondsPerFrame = 0.045 / 1600;
function thermometer(kelvin: number) {
  const c = kelvin - 273.15,
    step = c > 1000 ? 100 : c > 100 ? 10 : 1;
  return withMinusSign((Math.round(c / step) * step).toLocaleString('fr-FR')) + ' °C';
}
function narration(air: ShieldAir, frame: number, zoom: number, guidedSpeed: boolean, halfTemperature: number) {
  if (air.speed === 0) return [
    'La capsule est immobile',
    'Aucun courant d’air ne vient frapper le bouclier. Même ainsi, les molécules de l’air bougent dans tous les sens. Choisis une vitesse pour voir ce qui change.',
  ];
  if (!air.shock) return [
    'L’air a le temps de s’écarter',
    `Ici, le son se déplace à ${kmh(air.before.soundSpeed)}. La capsule ne dépasse pas cette vitesse. L’air contourne le bouclier progressivement.`,
  ];
  if (frame >= 106 && air.heat > 0.015) return [
    'La chaleur passe au bouclier',
    zoom < 0.32
      ? 'L’air brûlant chauffe le bouclier. Le bouclier ralentit le passage de la chaleur vers la cabine. Les astronautes restent à l’abri.'
      : 'Suis les flèches dorées. La chaleur passe de l’air au bouclier. Le nombre indique la température de l’air.',
  ];
  if (!guidedSpeed) {
    if (air.temperature - air.before.temperature < 20) return [
      'Une onde de choc très faible',
      'La capsule dépasse tout juste la vitesse du son. Compare les deux températures. Les points changent à peine de couleur.',
    ];
    return [
      'Ton essai à la vitesse choisie',
      `L’air passe de ${thermometer(air.before.temperature)} à environ ${thermometer(air.temperature)}. Que se passe-t-il si tu ralentis la capsule ?`,
    ];
  }
  if (frame < shockCameraMove.from) return [
    'Suis le point entouré',
    'Le point entouré représente un peu d’air. Il arrive de la droite. La ligne courbe s’appelle l’onde de choc : l’air, rattrapé par la capsule, y est écrasé d’un coup. De quelle couleur devient le point quand il la traverse ?',
  ];
  if (frame <= shockCameraMove.to) return [
    'L’air chauffe avant de toucher le bouclier',
    'L’air vient de franchir l’onde de choc. Il ralentit et se tasse d’un coup.',
  ];
  if (frame <= 66) return [
    'Pourquoi cet air devient-il chaud ?',
    `L’air ralentit d’un coup. Son énergie de mouvement fait alors bouger ses molécules bien plus vite, et l’air chauffe. À la moitié de la vitesse du retour, il atteint environ ${thermometer(air.temperature)}.`,
  ];
  if (frame < 93) return [
    'On augmente la vitesse de l’essai',
    'La capsule reste à la même altitude, mais elle va de plus en plus vite. Regarde changer la température de l’air après l’onde de choc.',
  ];
  return [
    'Deux fois plus vite',
    `Après l’onde de choc, l’air passe d’environ ${thermometer(halfTemperature)} à ${thermometer(air.temperature)}. C’est la température de l’air devant le bouclier. La surface du Soleil, elle, est à environ 5 500 °C.`,
  ];
}

function AirView({
  air,
  zoom,
  distance,
  time,
  light,
  showHeatTransfer,
}: {
  air: ShieldAir;
  zoom: number;
  distance: number;
  time: number;
  light: CourtLight;
  showHeatTransfer: boolean;
}) {
  const frame = useRef<HTMLDivElement>(null),
    canvas = useRef<HTMLCanvasElement>(null);
  const painted = useScenePainting('coque');
  const painter = useRef<ReturnType<typeof createShockPainter> | null>(null);
  useEffect(() => { painter.current = null; }, [painted]);
  const [{ w, h }, resize] = useState({ w: 800, h: 380 });
  useEffect(() => {
    if (!frame.current || typeof ResizeObserver === 'undefined') return;
    const obs = new ResizeObserver(([entry]) => {
      const { width: w, height: h } = entry.contentRect;
      if (w && h) resize({ w, h });
    });
    obs.observe(frame.current);
    return () => obs.disconnect();
  }, []);
  useEffect(() => {
    if (!canvas.current || typeof CanvasRenderingContext2D === 'undefined') return;
    painter.current ??= createShockPainter(painted);
    painter.current(canvas.current, w, h, Math.min(2, devicePixelRatio || 1), zoom, air, distance, time);
  }, [air, w, h, zoom, distance, time, painted]);
  const camera = shockCamera(w, h, zoom),
    project = camera.project,
    near = zoom > 0.48;
  const nose = shieldEdge(0),
    gap = shockGap(air);
  const wall = project(nose, 0),
    front = project(nose + gap, 0);
  const target = project(nose + 0.52 * gap, 0.08);
  function note(
    name: string,
    x: number,
    y: number,
    p: { x: number; y: number },
    color: string,
    align: 'start' | 'end' = 'start',
  ) {
    const endX = x + (align === 'start' ? 2 : -2);
    return (
      <g className="shock-note">
        <path d={`M${p.x} ${p.y} L${endX} ${y + 5}`} fill="none" stroke={color} strokeOpacity=".7" />
        <circle cx={p.x} cy={p.y} r="2.4" fill={color} />
        <text x={x} y={y} textAnchor={align} fill={color}>
          {name}
        </text>
      </g>
    );
  }
  return (
    <div
      className="throw-viewport shock-viewport"
      ref={frame}
      role="img"
      aria-label={
        air.shock
          ? 'Vu de la capsule, l’air arrive de la droite. Il traverse l’onde de choc avant le bouclier, ralentit et se comprime.' + (showHeatTransfer && air.heat > 0.015 ? ' Les flèches vont de l’air chaud vers le bouclier.' : '')
          : air.speed
            ? 'L’air se dévie devant la capsule.'
            : 'La capsule est immobile au milieu de l’air.'
      }
    >
      <svg aria-hidden="true" width="100%" height="100%" viewBox={`0 0 ${w} ${h}`}>
        {zoom < 0.5 && <image href={sceneArt('retour-air')} width={w} height={h}
          preserveAspectRatio="xMidYMid slice" opacity={0.31 * (1 - 2 * zoom)} />}
        <g opacity={0.24 * (1 - zoom)}>
          <OrbitalStars w={w} h={h} light={light} />
        </g>
      </svg>
      <canvas ref={canvas} aria-hidden="true" />
      <svg className="shock-labels" aria-hidden="true" viewBox={`0 0 ${w} ${h}`}>
        {showHeatTransfer && zoom < 0.32 && note('Cabine', 12, h * 0.31, project(-0.50, -0.40), '#dce8ec')}
        {note('Bouclier', near ? 14 : w * 0.24, near ? h * 0.79 : h * 0.89, wall, '#f1e4cf')}
        {air.shock && note('Onde de choc', near ? w - 13 : w * 0.83, h * 0.23, front, '#ffe0a0', 'end')}
        {near && air.shock && note('Air comprimé', w * 0.59, h * 0.88, target, '#ffc176')}
        {showHeatTransfer && air.shock && air.heat > 0.015 && (
          <g aria-hidden="true" fill="none" stroke="#ffdc96" strokeWidth="2.1" strokeLinecap="round">
            {(zoom < 0.42 ? [0.18] : [-0.2, 0.18]).map((y, i) => {
              const end = project(shieldEdge(y) + 0.025, y),
                start = project(shieldEdge(y) + 0.72 * gap, y);
              return (
                <g key={y} opacity={0.82 + 0.16 * Math.sin(time * 2.4 - i)}>
                  <path d={`M${start.x} ${start.y}H${end.x}l5 -3m-5 3l5 3`} />
                </g>
              );
            })}
          </g>
        )}
        {air.speed > 0 && (
          <g className="incoming-arrow" stroke="#9ad8e0" fill="none" strokeWidth="1.6">
            <path d={`M${w - 14} ${h * 0.145}h-${Math.min(w * 0.14, 95)}l7 -4m-7 4l7 4`} />
            <text x={w - 14} y={h * 0.145 - 10} textAnchor="end" fill="#b3e8ec" stroke="none">
              Air qui arrive
            </text>
          </g>
        )}
      </svg>
    </div>
  );
}

export function ShieldHeatLab({
  sample,
  light,
  editingPlace,
  onReturn,
}: {
  sample: CapsuleState;
  light: CourtLight;
  onReturn: () => void;
  editingPlace: boolean;
}) {
  const scene = useRef<HTMLDivElement>(null);
  function skipCameraMove(): typeof shockCameraMove | undefined {
    return manual === null ? undefined : shockCameraMove;
  }
  const film = useSkyPlayback(undefined, 12, true, stops, 12, 0, skipCameraMove);
  const auto = shockFrame(film.frame);
  const { zoom, manual, aim, cancel, setManual } = useOrbitalZoom(auto.zoom, film.pause, film.calm);
  const [chosen, choose] = useState<{ fraction: number; elapsed: number; distance: number } | null>(null);
  const fraction = chosen?.fraction ?? auto.fraction;
  const metresPerFrame = sample.speed * flowSecondsPerFrame;
  const distance = chosen
    ? chosen.distance + (auto.elapsed - chosen.elapsed) * chosen.fraction * metresPerFrame
    : auto.travel * metresPerFrame;
  const frozen = film.frame >= shockCameraMove.from && film.frame <= shockCameraMove.to;
  const readingStops = manual === null ? stops : fixedStops;
  const previousFrom = manual !== null && frozen ? shockCameraMove.from : film.frame;
  useEffect(() => {
    if (editingPlace) { cancel(); film.pause(); }
  }, [editingPlace, cancel, film.pause]);
  const air = useMemo(
    () => shieldAir(sample.height, sample.speed * fraction),
    [sample.height, sample.speed, fraction],
  );
  const halfSpeedTemperature = useMemo(() => shieldAir(sample.height, sample.speed / 2).temperature, [sample.height, sample.speed]);
  const fullTemperature = useMemo(() => shieldAir(sample.height, sample.speed).temperature, [sample.height, sample.speed]);
  const [title, caption] = narration(air, film.frame, zoom, chosen === null, halfSpeedTemperature);
  const observer = useSceneObservation([film.frame, zoom, fraction].join(), landmarks.air);
  function pick(v: number) {
    cancel();
    film.pause();
    choose({ fraction: v, elapsed: auto.elapsed, distance });
  }
  function showScene() { scene.current?.scrollIntoView?.({ block: 'nearest', behavior: 'instant' }); }
  function reset() {
    cancel();
    choose(null);
    setManual(null);
    film.cancel();
  }
  function play() {
    cancel();
    if (film.playing) {
      film.pause();
      return;
    }
    showScene();
    if (film.frame === filmEnd) {
      choose(null);
      setManual(null);
    }
    if (film.calm) film.seek(readingStops.find((f) => f > film.frame) ?? 0);
    else film.toggle();
  }
  const label = film.playing
    ? 'Pause'
    : film.frame === 0
      ? 'Suivre l’air'
      : film.frame === filmEnd
        ? 'Rejouer l’animation'
        : film.calm
          ? 'Étape suivante'
          : 'Reprendre';
  return (
    <div {...observer.controls} className="throw-lab shock-lab">
      <div className="throw-instrument">
        <div ref={scene}>
          <div className="throw-toolbar">
            <button type="button" className="drop-release" data-cap-play={film.playing ? undefined : ''} onClick={play}>
              {film.playing ? <Pause size={16} /> : <Play size={16} />} {label}
            </button>
            <PreviousStep current={previousFrom} stops={readingStops} onSeek={frame => { cancel(); film.seek(frame); }} />
            <ReadingPace {...film} />
            <FilmLandmarks current={film.frame} stops={readingStops} />
          </div>
          <AirView
            air={air}
            zoom={zoom}
            distance={distance}
            time={auto.elapsed * 0.15}
            light={light}
            showHeatTransfer={chosen === null ? film.frame >= 106 : air.heat > 0.015}
          />

          <div className="shock-altitude"><span>Altitude fixe · {number.format(sample.height / 1000)} km</span>
            <span>{kmh(air.speed)} · {frozen ? 'Arrêt sur image' : 'Air au ralenti'}</span>
          </div>
        </div>
        <div className="station-measures shock-measures">
          <div>
            <span>{air.shock ? 'Air après l’onde de choc' : 'Onde de choc'}</span>
            <b>{air.shock ? '≈ ' + thermometer(air.temperature) : 'Aucune'}</b>
          </div>
          <div>
            <span>Air qui arrive</span>
            <b>{thermometer(air.before.temperature)}</b>
          </div>
        </div>
        <div className="shock-presets" role="group" aria-label="Comparer deux vitesses">
          <span>Température estimée de l’air après l’onde de choc</span>
          {[halfSpeedTemperature, fullTemperature].map((temperature, i) => {
            const ratio = i ? 1 : 0.5;
            const label = i ? 'Vitesse du retour' : 'Demi-vitesse';
            return <button key={label} type="button" aria-pressed={fraction === ratio} aria-label={label}
              aria-description={kmh(sample.speed * ratio) + ', environ ' + thermometer(temperature) + ' après l’onde de choc.'}
              onClick={() => pick(ratio)}>
              <span>{label}</span>
              <strong>≈ {thermometer(temperature)}</strong>
              <span aria-hidden="true"><i style={{ width: `${100 * (temperature - 273.15) / (fullTemperature - 273.15)}%` }} /></span>
            </button>;
          })}
        </div>
        <div className="return-observation shock-observation" aria-live={film.playing ? 'off' : 'polite'}>
          <div>
            <strong>{title}</strong>
            <p>{caption}</p>
          </div>
        </div>
        <div className="shock-speed">
          <label>
            <span>
              Vitesse de l’essai <b>{kmh(air.speed)}</b>
            </span>
            <input
              aria-label="Vitesse de la capsule dans l’air"
              type="range"
              min={0}
              max={100}
              step=".1"
              value={fraction * 100}
              aria-valuetext={kmh(air.speed)}
              onChange={(e) => pick(e.target.valueAsNumber / 100)}
            />
          </label>
        </div>
        <div className="throw-toolbar">
          <label>
            Parcourir l’expérience
            <input
              type="range"
              min={0}
              max={filmEnd}
              step=".1"
              value={film.frame}
              aria-label="Parcourir l’expérience du bouclier"
              aria-valuetext={(frozen ? 'Arrêt sur image · ' : '') + title}
              onChange={(e) => {
                cancel();
                film.seek(e.target.valueAsNumber);
              }}
            />
          </label>
          <button
            className="drop-reset"
            type="button"
            aria-label="Recommencer l’expérience guidée"
            onClick={reset}
          >
            <RotateCcw size={16} />
          </button>
        </div>
      </div>
      <div className="throw-camera return-camera">
        <button type="button" aria-pressed={zoom === 0} onClick={() => { aim(0, true); showScene(); }}>
          Capsule entière
        </button>
        <label>
          Grossir la couche d’air
          <input
            aria-label="Zoom sur l’air comprimé"
            type="range"
            min={0}
            max={100}
            step=".1"
            value={zoom * 100}
            onChange={(e) => aim(e.target.valueAsNumber / 100, false)}
          />
        </label>
        <button type="button" aria-pressed={zoom === 1} onClick={() => { aim(1, true); showScene(); }}>
          Devant le bouclier
        </button>
      </div>
      {(chosen !== null || manual !== null) && (
        <button type="button" className="earth-ground-link" onClick={() => { cancel(); film.pause(); choose(null); setManual(null); showScene(); }}>
          Reprendre l’expérience guidée
        </button>
      )}
      <AirParcel air={air} elapsed={auto.elapsed} />
      {observer.cap}
      <button type="button" className="earth-ground-link" onClick={onReturn}>
        <ArrowLeft size={16} /> Revoir le vol de retour
      </button>
      <details>
        <summary>Que représentent les points devant le bouclier ?</summary>
        <p>Les points représentent de petites portions d’air. Leur couleur montre l’air qui a chauffé. Les flèches dorées montrent la chaleur qui passe de l’air au bouclier.</p>
        <p>Dans cet essai, doubler la vitesse donne à la même masse d’air quatre fois plus d’énergie de mouvement. Toute cette énergie ne devient pas de la chaleur : une partie casse les molécules de l’air et sépare leurs atomes.</p>
        <details><summary>Comment cette température est-elle estimée ?</summary>
          <p>On part du moment du retour où le bouclier reçoit le plus de chaleur par seconde. On garde cette altitude et on change seulement la vitesse, pour comparer. Pendant une vraie descente, l’altitude change aussi.</p>
          <p>La température affichée est celle de l’air comprimé, juste après l’onde de choc, en face du milieu du bouclier. Le calcul suit l’azote et l’oxygène, les deux gaz principaux de l’air. Il compte les molécules cassées par la chaleur, mais laisse de côté d’autres réactions plus compliquées. Le chemin des points et la forme de la courbe sont simplifiés. Le bouclier, lui, n’a pas la même température que l’air. Elle dépend de sa matière et du temps passé dans l’air chaud.</p>
        </details>
        <p>
          <a href="https://www.nasa.gov/ames/entry-systems-and-technology-division/thermophysics-facilities-faq/">
            La NASA explique pourquoi une capsule chauffe en revenant sur Terre (en anglais)
          </a>
          .
        </p>
      </details>
    </div>
  );
}
