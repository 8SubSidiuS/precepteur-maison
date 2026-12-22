'use client';

import { sceneArt } from '../SkyPainting';
import { ObservationMark } from '../ObservationMark';
import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import {
  ballRelease,
  stationSpeed,
  observationSeconds,
  stationAltitudeM,
  cabinSeconds,
  type StationFlight,
  type StationState,
} from '@/engines/cosmos/physics/stationFlight';
import { basketball } from '@/engines/cosmos/physics/ballDrop';
import { stationCamera } from '@/engines/cosmos/renderer/stationCamera';
import { createStationPainter } from '@/engines/cosmos/renderer/stationCabin';
import type { CourtLight } from '@/engines/cosmos/renderer/ballCourt';
import { OrbitalStars, OrbitalEarth } from './OrbitalBackdrop';

const measured = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });
export function wallMarkVisible(zoom: number) {
  return zoom < 0.12;
}

export function stationClock(t: number) {
  if (t < 60) return measured.format(t) + ' s';
  const seconds = Math.round(t);
  return Math.floor(seconds / 60) + ' min ' + String(seconds % 60).padStart(2, '0') + ' s';
}
interface Props {
  flight: StationFlight;
  state: StationState;
  zoom: number;
  light: CourtLight;
  playing: boolean;
  tangent: boolean;
  clockHeld: boolean;
}
export function StationView({ flight, state, zoom, light, playing, tangent, clockHeld }: Props) {
  const viewport = useRef<HTMLDivElement>(null),
    surface = useRef<HTMLCanvasElement>(null);
  const [{ w, h }, size] = useState({ w: 820, h: 360 });
  useEffect(() => {
    if (!viewport.current || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (width && height) size({ w: width, h: height });
    });
    observer.observe(viewport.current);
    return () => observer.disconnect();
  }, []);
  const wall = useRef<HTMLImageElement>(null);
  const hull = useRef<HTMLImageElement>(null);
  const astronaut = useRef<HTMLImageElement>(null);
  const [artRevision, refreshPainting] = useReducer((revision: number) => revision + 1, 0);
  const camera = useMemo(() => stationCamera(w, h, zoom, state), [w, h, zoom, state]);
  const paint = useRef<ReturnType<typeof createStationPainter> | null>(null);
  useEffect(() => {
    if (!surface.current || typeof CanvasRenderingContext2D === 'undefined') return;
    paint.current ??= createStationPainter();
    paint.current(surface.current, w, h, Math.min(2, window.devicePixelRatio || 1), state, camera, zoom, wall.current, astronaut.current, hull.current);
  }, [w, h, state, camera, zoom, artRevision]);
  const { x: cx, y: cy } = camera.earth;
  const project = camera.project;
  const position = camera.station,
    global = zoom > 0.86,
    symbol = 72 / camera.mpp < 14;
  const showTrail = zoom >= 0.475;
  const initial = flight.trace[0].position;
  const start = project(initial);
  const path = showTrail
    ? flight.trace
        .filter((p) => p.time < state.t)
        .map((p) => p.position)
        .concat([state.centre.position])
        .map((p, i) => {
          const q = project(p);
          return (i ? 'L' : 'M') + q.x.toFixed(2) + ' ' + q.y.toFixed(2);
        })
        .join(' ')
    : '';
  const ghost = showTrail && tangent ? project(state.straight) : null;
  const inFrame = (p: { x: number; y: number }, padding: number) =>
    p.x > padding && p.x < w - padding && p.y > padding && p.y < h - padding;
  const dotInside = ghost && inFrame(ghost, 10);
  const separation = ghost ? Math.hypot(position.x - ghost.x, position.y - ghost.y) : 0;
  const showGap = ghost && inFrame(ghost, 27) && state.t <= cabinSeconds && position.y - ghost.y > 20;
  const showStart =
    showTrail && inFrame(start, 15) && Math.hypot(start.x - position.x, start.y - position.y) > 55;
  const scaleTarget = camera.mpp * w * 0.11,
    power = 10 ** Math.floor(Math.log10(scaleTarget));
  const bar = ([5, 2, 1].find((n) => n * power <= scaleTarget) ?? 1) * power;
  const scaleText =
    bar < 1
      ? measured.format(bar * 100) + ' cm'
      : bar < 1000
        ? measured.format(bar) + ' m'
        : measured.format(bar / 1000) + ' km';
  // The stripe is painted on the wall beside the release point, in cabin metres.
  const cos = Math.cos(camera.angle), sin = Math.sin(camera.angle);
  const markAlong = ballRelease.along + basketball.radiusM + 0.045;
  const refX = position.x + (markAlong * cos + ballRelease.out * sin) / camera.mpp;
  const refY = position.y + (markAlong * sin - ballRelease.out * cos) / camera.mpp;
  const guideWidth = Math.max(26, Math.min(94, w - refX - 18));
  const towards = { x: cx - position.x, y: cy - position.y };
  const d = Math.hypot(towards.x, towards.y);
  const nx = towards.x / d,
    ny = towards.y / d;
  const vx = ny,
    vy = -nx;
  const arrow = (dx: number, dy: number, length: number, color: string, dashed = false) => {
    const x = position.x + dx * 10,
      y = position.y + dy * 10;
    const ex = x + dx * length,
      ey = y + dy * length;
    return (
      <g stroke={color} strokeWidth="2" fill={color} strokeLinecap="round" strokeLinejoin="round">
        <path d={`M${x} ${y}L${ex} ${ey}`} strokeDasharray={dashed ? '4 2' : undefined} />
        <path d={`M${ex} ${ey}l${-7 * dx + 3 * dy} ${-7 * dy - 3 * dx}l${-6 * dy} ${6 * dx}z`} />
      </g>
    );
  };
  const atRelease = state.t === 0;
  let caption: string;
  if (wallMarkVisible(zoom)) {
    if (atRelease) caption = 'Regarde le trait à côté du ballon. Si tu ouvres la main sans pousser, le ballon va-t-il descendre vers tes pieds ?';
    else if (state.t < 1.25) caption = 'Regarde la main qui s’écarte. Le ballon reste à la hauteur du petit trait sur le mur.';
    else if (state.t <= cabinSeconds) caption = 'Ta main s’est écartée et le ballon flotte près du trait. Le plancher tombe avec le ballon et avec toi. Recule pour voir leur chemin depuis l’espace.';
    else caption = 'Le ballon s’est un peu déplacé. Il flotte encore près du trait sur le mur. Tes pieds aussi peuvent rester loin du plancher, car la cabine tombe avec toi.';
  } else if (zoom < 0.19) {
    caption = 'Repère le ballon près de l’astronaute. Les deux voyagent avec la cabine.';
  } else if (!showTrail) {
    caption = 'Regarde la cabine au milieu des panneaux solaires. Le ballon et l’astronaute sont dedans. Recule encore pour voir le chemin de toute la station.';
  } else if (atRelease) {
    caption = 'Le ballon est encore dans la main. Il voyage déjà avec la station. Lâche-le pour suivre leur chemin.';
  } else if (showGap) {
    caption = `Le cercle vide montre où serait la station sans l’attraction de la Terre. Au même instant, la vraie station est environ ${Math.round(state.belowTangent)} m plus bas. Elle reste à ${stationAltitudeM / 1000} km du sol.`;
  } else if (global && state.t === observationSeconds) {
    caption = 'La station a fait un quart de tour. La Terre attire la station, le ballon et ton corps. Tu flottes parce que le plancher tombe avec toi. Reviens dans la cabine pour retrouver le ballon.';
  } else if (global && state.t <= cabinSeconds) {
    caption = `En ${stationClock(state.t)}, la station a parcouru environ ${measured.format(stationSpeed * state.t / 1000)} km. Vu d’aussi loin, ce trajet est trop petit pour se voir. Avance dans le temps pour voir la courbe.`;
  } else if (global && state.t < observationSeconds / 2) {
    caption = 'Maintenant, les minutes défilent plus vite. La station garde sa vitesse. Suis la trace turquoise pour voir dans quel sens la Terre courbe son chemin.';
  } else if (global) {
    caption = 'Le point doré marque la station. Elle avance de côté et la Terre la tire vers son centre. Suis la trace qui tourne autour de la Terre avec le ballon et l’astronaute à bord.';
  } else if (tangent && dotInside && separation > 12) {
    caption = 'Le cercle vide est l’endroit où arriverait la station sans attraction. Cherche la station au même instant sur la trace turquoise.';
  } else {
    caption = 'Suis la trace turquoise de la station. Pour voir où elle serait sans attraction, choisis « Comparer les chemins à 6 secondes ».';
  }
  if (ghost && !inFrame(ghost, 0) && state.t > 0) caption += ' Le cercle du chemin tout droit est hors du cadre.';
  const description = wallMarkVisible(zoom)
    ? (atRelease ? 'Dans la cabine, la main tient le ballon à hauteur du repère sur le mur.' : 'Dans la cabine, le ballon flotte près du repère du lâcher.')
    : !showTrail ? 'La cabine et les panneaux solaires de la station.' : showGap
      ? `La station est à ${Math.round(state.belowTangent)} mètres sous le chemin tout droit sans attraction.`
      : global ? 'Depuis l’espace, la station, le ballon et l’astronaute avancent ensemble autour de la Terre.'
      : 'La caméra suit la station le long de sa trajectoire.';
  return (
    <>
    <div
      ref={viewport}
      className="throw-viewport station-viewport"
      role="img"
      aria-label={description}
    >
      <svg width="100%" height="100%" viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
        <OrbitalStars w={w} h={h} light={light} roll={camera.roll} />
        <OrbitalEarth w={w} h={h} camera={camera} light={light} seconds={state.t} playing={playing} />
        {showTrail && (
          <>
            {ghost && (
              <>
                <path
                  d={`M${start.x} ${start.y}L${ghost.x} ${ghost.y}`}
                  stroke="#d9e4ed"
                  fill="none"
                  strokeDasharray="5 5"
                />
                {dotInside && <circle data-straight-position="" cx={ghost.x} cy={ghost.y} r="4.5" stroke="#d9e4ed" fill="none" />}
              </>
            )}
            <path d={path} stroke="#9ce4df" strokeWidth="2.4" fill="none" strokeLinecap="round" />
          </>
        )}
      </svg>
      {zoom > 0.08 && <img hidden alt="" ref={hull} src={sceneArt('station-exterieure')} onLoad={refreshPainting} />}
      <img hidden alt="" ref={wall} src="/illustrations/observatoire-v1/ciel-cabine.webp" onLoad={refreshPainting} />
      <img hidden alt="" ref={astronaut} src="/illustrations/observatoire-v1/ciel-astronaute.webp" onLoad={refreshPainting} />
      <canvas ref={surface} className="station-hardware" aria-hidden="true" />
      <svg className="station-annotations" viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
        <ObservationMark x={wallMarkVisible(zoom) ? refX + 5 : position.x}
          y={wallMarkVisible(zoom) ? refY : position.y} radius={wallMarkVisible(zoom) ? 10 : 16} />
        {wallMarkVisible(zoom) && (
          <g className="station-wall-mark">
            <g transform={`translate(${refX} ${refY})`}>
              <rect x="-3" y="-4" width={guideWidth + 6} height="8" rx="4" fill="#071423" />
              <path d={`M0 0h${guideWidth}`} stroke="white" strokeWidth="3" strokeLinecap="round" />
              <rect x="0" y="9" width="79" height="24" rx="6" fill="#071423" />
              <text x="39.5" y="26" textAnchor="middle" fill="white" fontSize="13" fontWeight="650">Au lâcher</text>
            </g>
          </g>
        )}
        {global && ghost && dotInside && Math.hypot(ghost.x - position.x, ghost.y - position.y) > 55 && (
          <text
            className="station-note"
            x={Math.max(47, Math.min(w - 47, ghost.x))}
            y={ghost.y - 10}
            textAnchor="middle"
          >
            Sans attraction
          </text>
        )}
        {showStart && (
          <g className="station-note">
            <circle cx={start.x} cy={start.y} r="3.5" fill="#9ce4df" stroke="none" />
            <text x={Math.max(30, start.x)} y={start.y - 9} textAnchor="middle">
              Lâcher
            </text>
          </g>
        )}
        {showGap && ghost && (
          <g className="station-note" data-station-gap="">
            <line
              x1={ghost.x}
              y1={ghost.y + 5}
              x2={position.x}
              y2={position.y - 7}
              stroke="#ffbd85"
              strokeWidth="1.4"
              strokeDasharray="2 3"
            />
            <text x={ghost.x} y={ghost.y - 9} textAnchor="middle">
              Sans attraction
            </text>
            <text x={position.x - 9} y={(position.y + ghost.y) / 2 + 4} textAnchor="end">
              {Math.round(state.belowTangent)} m
            </text>
          </g>
        )}
        {symbol && (
          <g fill="#ffe1a7" stroke="#ffd296">
            <circle cx={position.x} cy={position.y} r="3.4" />
            <circle cx={position.x} cy={position.y} r="7.2" fill="none" strokeWidth="1.2" />
          </g>
        )}
        {zoom >= 0.34 && zoom < 0.88 && (
          <text
            x={symbol || showGap ? position.x + Math.max(12, 36 / camera.mpp + 5) : position.x}
            y={
              symbol || showGap
                ? position.y + 5
                : Math.max(23, position.y - Math.min(h * 0.36, 12 / camera.mpp + 19))
            }
            textAnchor={symbol || showGap ? 'start' : 'middle'}
            fill="#e2eef1"
            fontSize="13"
            style={{ paintOrder: 'stroke', stroke: '#111c2b', strokeWidth: 3 }}
          >
            Station
          </text>
        )}
        {global && (
          <>
            {arrow(nx, ny, Math.min(37, w * 0.085), '#ffb878', true)}
            {arrow(vx, vy, Math.min(55, w * 0.12), '#83e5df')}
          </>
        )}
      </svg>
    </div>
    <div className="orbit-readouts">
      <div className="throw-ruler">
        <span style={{ width: bar / camera.mpp }} />
        {scaleText}
      </div>
      <time className="throw-time" aria-label={'Temps depuis le lâcher ' + stationClock(state.t) + (clockHeld ? ', arrêt sur image' : '')}>
        {stationClock(state.t)}{clockHeld && ' · Arrêt sur image'}
      </time>
    </div>
      {global && (
        <div className="station-vector-key orbit-vector-key">
          <span>La station avance</span>
          <span className="earth-pull-key">La Terre l’attire</span>
        </div>
      )}
      <p className="throw-caption orbit-caption" aria-live={playing ? 'off' : 'polite'}>{caption}</p>
    </>
  );
}
