'use client';

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Columns3, Flag, Pause, Play, RotateCcw, X } from 'lucide-react';
import type { ObserverSite } from '@/engines/cosmos/types';
import { ballDrop, basketball, ballTrace, type DropFlight } from '@/engines/cosmos/physics/ballDrop';
import {
  ballRelease, cabinSeconds, createStationFlight, stationAltitudeM, stationTangentDrop,
  type StationFlight,
} from '@/engines/cosmos/physics/stationFlight';
import { basketballMaterial } from '@/engines/cosmos/renderer/ballCourt';
import { sceneArt } from '../SkyPainting';
import { useDropClock } from './useDropClock';

const places = ['Terre', 'Lune', 'Station'];
const number = new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const time = (seconds: number) => number.format(seconds) + ' s';
const altitude = (clearance: number) => clearance === 0 ? 'Au sol'
  : clearance < 0.01 ? '< 1 cm' : number.format(clearance) + ' m';

interface Setup {
  site: ObserverSite;
  height?: number;
  ignoreAir?: boolean;
}

/** All panels have the same metres per pixel. The cabin floor is our local
 * reference, so only the ball's drift relative to the cabin changes its height. */
function ThreeCourts({ earth, moon, station, seconds }: {
  earth: DropFlight; moon: DropFlight; station: StationFlight; seconds: number;
}) {
  const balls = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!balls.current || typeof CanvasRenderingContext2D === 'undefined') return;
    const texture = basketballMaterial(0.78, false);
    for (const canvas of balls.current.querySelectorAll('canvas')) {
      canvas.getContext('2d')?.drawImage(texture, 0, 0, canvas.width, canvas.height);
    }
  }, []);
  const tracks = useMemo(() => [ballTrace(earth), ballTrace(moon)], [earth, moon]);
  const position = station.at(seconds).ball;
  const clearances = [
    earth.at(seconds).clearanceM,
    moon.at(seconds).clearanceM,
    earth.heightM + (position.out - ballRelease.out),
  ];
  const scale = 302 / Math.max(1.75, earth.heightM + 2 * basketball.radiusM);
  const radius = basketball.radiusM * scale;
  const floor = 350;
  const y = (height: number) => floor - height * scale - radius;
  const start = y(earth.heightM);
  return (
    <figure className="gravity-courts">
      <div className="gravity-plate" ref={balls} role="img"
        aria-label={clearances.map((height, i) => places[i] + ' · ' + altitude(height)).join('. ')}>
        <svg viewBox="0 0 600 400" aria-hidden="true">
          <rect width="200" height="400" fill="#437393" />
          <rect x="200" width="200" height="400" fill="#141826" />
          <rect x="400" width="200" height="400" fill="#526578" />
          <image href={sceneArt('trois-terrains')} width="600" height="400" />
          <path d="M200 0V400 M400 0V400" stroke="#101c2a" strokeWidth="5" />
          {clearances.map((height, i) => (
            <g key={places[i]} transform={`translate(${100 + i * 200} 0)`}>
              <ellipse cx={height * 8} cy={floor} rx={radius * (1 + height * 0.15)} ry={radius * 0.18}
                fill="#111221" opacity={0.68 / (1 + 4 * height)} />
              <path d={`M-88 ${start}h52 M36 ${start}h52`} stroke="#152232" strokeWidth="6" />
              <path d={`M-88 ${start}h52 M36 ${start}h52`} stroke="#fff" strokeWidth="3" />
              {tracks[i]?.map(mark => mark.seconds < seconds && y(mark.clearanceM) < y(height) - radius &&
                <circle key={mark.seconds} cy={y(mark.clearanceM)} r="3.6" fill="#fff" stroke="#253446" strokeWidth="1.6" />)}
              <path d={`M-70 ${floor}h140`} stroke="#152232" strokeWidth="5" />
              <path d={`M-70 ${floor}h140`} stroke="#ffda91" strokeWidth="2.5" />
            </g>
          ))}
        </svg>
        {clearances.map((height, i) => (
          <canvas key={places[i]} width="144" height="144" aria-hidden="true"
            style={{
              left: ((100 + i * 200 + (i === 2 ? (position.along - ballRelease.along) * scale : 0)) / 6) + '%',
              top: y(height) / 4 + '%', width: radius / 3 + '%',
            }} />
        ))}
      </div>
      <figcaption className="gravity-columns">
        {clearances.map((height, i) => <span key={places[i]}>{altitude(height)}</span>)}
      </figcaption>
    </figure>
  );
}

// A local diagram, magnifying the small vertical departure from the tangent.
// Both endpoints use elapsed time, not the station's changing distance to the ground.
function OrbitDetail({ station }: { station: StationFlight }) {
  const [seconds, setSeconds] = useState(cabinSeconds);
  const state = station.at(seconds);
  const maxDrop = stationTangentDrop(cabinSeconds);
  const x = (t: number) => 41 + t / cabinSeconds * 247;
  const y = (t: number) => 46 + 79 * stationTangentDrop(t) / maxDrop;
  const curve = Array.from({ length: 31 }, (_, i) => {
    const t = seconds * i / 30;
    return (i ? 'L' : 'M') + x(t) + ' ' + y(t);
  }).join(' ');
  const drop = Math.round(state.belowTangent);
  return (
    <div className="gravity-orbit">
      <p>La Terre attire le ballon et la station. Le ballon flotte car le plancher tombe avec lui.</p>
      <svg viewBox="0 0 330 200" role="img"
        aria-label={`En ${seconds} secondes, la station passe ${drop} m sous la ligne droite.`}>
        <image href={sceneArt('nuit-fine')} width="330" height="200" preserveAspectRatio="xMidYMid slice" />
        <path d="M41 46H288" stroke="#edf4ff" strokeDasharray="4 4" strokeWidth="1.5" />
        <text x="165" y="24" fill="#eef5ff" textAnchor="middle">Sans gravité</text>
        <circle cx={x(seconds)} cy="46" r="6" fill="#091525" stroke="white" strokeWidth="1.7" />
        <path d={curve} stroke="#87f4e3" strokeWidth="3" fill="none" />
        {seconds > 0 && <path d={`M${x(seconds)} 53V${y(seconds)}`} stroke="#ffe0a2" strokeDasharray="3 3" />}
        <circle cx={x(seconds)} cy={y(seconds)} fill="#87f4e3" r="4" />
        <image href={sceneArt('station-exterieure')} x={x(seconds) - 39} y={y(seconds) - 13} width="78" height="26" />
        <text x="165" y="161" fill="#87f4e3" textAnchor="middle">Avec la gravité</text>
        <path d="M165 170v19m-5 -6 5 6 5 -6" fill="none" stroke="#ffda91" strokeWidth="2" />
        <text x="155" y="188" textAnchor="end" fill="#ffda91">Vers la Terre</text>
      </svg>
      <div className="gravity-columns" role="group" aria-label="Temps depuis le lâcher">
        {[0, cabinSeconds / 2, cabinSeconds].map(t => (
          <button type="button" key={t} aria-pressed={t === seconds} onClick={() => setSeconds(t)}>
            {t === 0 ? 'Départ' : t + ' s'}
          </button>
        ))}
      </div>
      <div className="gravity-explanation">
        <p aria-live="polite">
          {seconds === 0
            ? 'Le cercle blanc suit la route sans gravité. Il part à la même vitesse que la station. Choisis 3 s.'
            : <>En {seconds} s, la station passe <strong>{drop} m sous la ligne droite</strong>. Sa route suit la courbe de la Terre. Elle reste à {stationAltitudeM / 1000} km du sol.</>}
        </p>
        <small>Écart agrandi pour mieux voir les deux chemins.</small>
      </div>
    </div>
  );
}

function Experiment({ site, height = 1.5, ignoreAir = false, close, title }: Setup & {
  close: () => void; title: string;
}) {
  const earth = useMemo(() => ballDrop('earth', site, height, ignoreAir ? 'vacuum' : 'still'), [site, height, ignoreAir]);
  const moon = useMemo(() => ballDrop('moon', site, height), [site, height]);
  const station = useMemo(createStationFlight, []);
  const [prediction, choose] = useState<number | null>(null);
  const [outside, setOutside] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const clock = useDropClock(earth, moon, true, !outside);
  const { seconds, playing, held, finished, calm } = clock;
  const landed = seconds >= earth.impactS;
  const canGuess = held && !playing;
  const action = playing ? 'Pause' : finished ? 'Recommencer' : held ? 'Lâcher les trois'
    : calm ? 'Étape suivante' : 'Continuer';
  const Icon = playing ? Pause : finished ? RotateCcw : Play;
  // Integer ticks keep the End key on the exact lunar contact, even for
  // a contact between milliseconds. Clamp back to simulation time on input.
  const maxMs = Math.ceil(clock.end * 1000);
  const hint = canGuess ? 'Choisis le lieu où tu penses que le ballon arrivera en premier, puis lâche les trois.'
    : !landed ? 'Quel ballon s’éloigne le plus vite du trait blanc ?'
    : finished ? <>Sur Terre, <strong>{time(earth.impactS)}</strong>. Sur la Lune, <strong>{time(moon.impactS)}</strong>. Le ballon y tombe plus lentement car la Lune l’attire moins fort.</>
    : seconds === earth.impactS ? 'Sur Terre, le ballon touche déjà le sol. Sur la Lune, il descend encore !'
    : 'On a arrêté l’image sur Terre au premier contact. Suis le ballon sur la Lune.';
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    heading.current?.closest('dialog')?.scrollTo?.(0, 0);
  }, [outside]);
  return (
    <>
      <div className="gravity-top">
        <h3 id={title} ref={heading} tabIndex={-1}>{outside
          ? 'Pourquoi ça flotte dans la station ?' : 'Quel ballon arrive au sol en premier ?'}</h3>
        <button type="button" onClick={close} aria-label="Fermer"><X size={21} aria-hidden /></button>
      </div>
      {outside ? (
        <>
          <OrbitDetail station={station} />
          <button type="button" onClick={() => setOutside(false)}>
            <ArrowLeft size={18} aria-hidden /> Retour aux ballons
          </button>
        </>
      ) : (
        <>
          <p className="gravity-start">Même départ à {altitude(height)} du sol.
            {ignoreAir && ' Sur Terre, on ignore l’effet de l’air.'}</p>
          <div className="gravity-columns" role="group" aria-label={landed ? 'Premier ballon au sol' : 'Mon idée avant le lâcher'}>
            {places.map((place, i) => <button type="button" key={place}
              aria-pressed={landed ? i === 0 : prediction === i} aria-disabled={!canGuess}
              onClick={() => { if (canGuess) choose(prediction === i ? null : i); }}>
              {landed && i === 0 && <Flag size={14} aria-hidden fill="currentColor" />} {place}
            </button>)}
          </div>
          <ThreeCourts earth={earth} moon={moon} station={station} seconds={seconds} />
          <div className="gravity-controls">
            <button type="button" className="gravity-play" onClick={() => {
              if (finished) { choose(null); clock.resetDrop(); }
              else clock.toggle();
            }}>
              <Icon size={17} aria-hidden /> {action}
            </button>
            <output aria-live="off">{time(seconds)}</output>
            <input type="range" min="0" max={maxMs} step="1"
              value={finished ? maxMs : Math.floor(seconds * 1000)}
              aria-label="Temps des trois lâchers" aria-valuetext={time(seconds)}
              onChange={event => {
                clock.setPlaying(false);
                clock.seek(Math.min(clock.end, event.target.valueAsNumber / 1000));
              }} />
          </div>
          <div className="gravity-answer">
            <p className="gravity-hint" aria-live={playing ? 'off' : 'polite'}>
              {seconds === earth.impactS && prediction === 0 && <strong>Bien vu ! </strong>}{hint}
            </p>
            {landed && (
              <button type="button" className="gravity-why" onClick={() => { clock.setPlaying(false); setOutside(true); }}>
                Pourquoi ça flotte ? <ArrowRight size={17} aria-hidden />
              </button>
            )}
          </div>
        </>
      )}
    </>
  );
}

/** Mount the extra orbit and artwork only for a deliberate comparison.
 * Closing the dialog leaves the original experiment at its paused instant. */
export function GravityChallenge({ onOpen, ...setup }: Setup & { onOpen: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const title = useId();
  return (
    <>
      <button type="button" className="gravity-open" aria-haspopup="dialog" onClick={() => {
        onOpen();
        setOpen(true);
        dialog.current?.showModal();
      }}>
        <Columns3 size={17} aria-hidden /> Défi des trois ballons
      </button>
      <dialog className="gravity-lab" ref={dialog} aria-labelledby={title}
        onClose={() => setOpen(false)}>
        {open && <Experiment {...setup} title={title} close={() => dialog.current?.close()} />}
      </dialog>
    </>
  );
}
