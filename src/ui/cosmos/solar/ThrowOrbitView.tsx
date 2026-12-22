'use client';

import { ObservationMark } from '../ObservationMark';
import { useCourtPainting } from './useCourtPainting';

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { WGS84_ECCENTRICITY_SQ, MOON_MEAN_RADIUS_M } from '@/engines/cosmos/physics/constants';
import type { Vec3 } from '@/engines/cosmos/types';
import { clearance, handHeightM, launchAltitudeM, type ThrowFlight } from '@/engines/cosmos/physics/throwOrbit';
import { createBallCourt, type CourtLight, type CourtFlight } from '@/engines/cosmos/renderer/ballCourt';
import { EARTH_DISC_RADIUS, projectOnGlobe } from '@/engines/cosmos/renderer/earthDisc';
import { LunarSurfacePortrait } from '../LunarSurface2D';
import { orbitalMoonView, throwCamera } from '@/engines/cosmos/renderer/throwCamera';
import { OrbitalStars, orbitalEarthCamera } from './OrbitalBackdrop';
import { EarthDisc } from '../EarthDisc';

const clockFormat = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });
const shortClock = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 });
const wholeFormat = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 });
export function flightTime(t: number) {
  if (t < 1) return shortClock.format(t) + ' s';
  if (t < 60) return clockFormat.format(t) + ' s';
  if (t < 3600) return wholeFormat.format(t / 60) + ' min';
  if (t < 86400) {
    const minutes = Math.round(t / 60);
    return Math.floor(minutes / 60) + ' h ' + String(minutes % 60).padStart(2, '0') + ' min';
  }
  return clockFormat.format(t / 86400) + ' j';
}
function makeCourt(flight: ThrowFlight, framingRangeM: number): CourtFlight {
  return {
    heightM: handHeightM,
    world: 'earth',
    impactS: flight.end,
    rangeM: framingRangeM,
    at(t) {
      const s = flight.at(t);
      return { sideM: s.position[0], clearanceM: clearance(s, flight) };
    },
  };
}
function Ground({
  flight,
  light,
  w,
  h,
  t,
  camera,
}: {
  flight: CourtFlight;
  light: CourtLight;
  w: number;
  h: number;
  t: number;
  camera: { x: number; floor: number; scale: number };
}) {
  const { painting, figure, arm } = useCourtPainting(false, flight.heightM);
  const canvas = useRef<HTMLCanvasElement>(null);
  const draw = useRef<ReturnType<typeof createBallCourt>>(undefined);
  const cursor = useRef({ t, camera });
  cursor.current = { t, camera };
  useEffect(() => {
    if (!canvas.current || typeof CanvasRenderingContext2D === 'undefined') return;
    draw.current = createBallCourt(
      canvas.current,
      w,
      h,
      Math.min(2, window.devicePixelRatio || 1),
      flight,
      light, painting, figure, arm,
    );
    draw.current?.(cursor.current.t, cursor.current.camera);
    return () => {
      draw.current = undefined;
    };
  }, [w, h, flight, light, painting, figure, arm]);
  useEffect(() => {
    draw.current?.(t, camera);
  }, [t, camera]);
  return (
    <canvas ref={canvas} aria-hidden="true" style={{ width: '100%', height: '100%', display: 'block' }} />
  );
}

interface Props {
  flight: ThrowFlight;
  hand: ThrowFlight;
  moonStart: Vec3;
  moonPeriod: number;
  otherMoon?: ThrowFlight;
  light: CourtLight;
  seconds: number;
  framingRangeM: number;
  pullingBack: boolean;
  zoom: number;
  directions: boolean;
  moving: boolean;
}
export function ThrowOrbitView({
  flight,
  hand,
  moonStart,
  moonPeriod,
  otherMoon,
  light,
  seconds,
  framingRangeM,
  pullingBack,
  zoom,
  directions,
  moving,
}: Props) {
  const viewport = useRef<HTMLDivElement>(null);
  const [{ w, h }, setSize] = useState({ w: 760, h: 340 });
  useEffect(() => {
    if (!viewport.current || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(([e]) => {
      const w = e.contentRect.width,
        h = e.contentRect.height;
      if (w && h) setSize({ w, h });
    });
    ro.observe(viewport.current);
    return () => ro.disconnect();
  }, []);
  const id = useId().replace(/:/g, '');
  const ground = useMemo(() => makeCourt(hand, framingRangeM), [hand, framingRangeM]);
  const stage = flight.stage,
    moon = stage === 'moon',
    progress = Math.min(1, seconds / flight.end);
  const state = flight.at(seconds),
    camera = throwCamera(w, h, framingRangeM, zoom, stage, state.position);
  const { cx, cy, r, mpp, top, project } = camera,
    dot = project(state.position);
  const atCourt = stage === 'court',
    local = atCourt && zoom < 0.12;
  const localScale = 1 / (camera.court.metres * mpp);
  const terrainOpacity = Math.min(1, Math.max(0, (localScale - 0.08) / 0.42));
  const hasGlobe = r < Math.min(w, h) * 0.65 && cx + r > 0 && cx - r < w && cy + r > 0 && cy - r < h;
  const largeSurface = r >= Math.min(w, h) * 0.65;
  const shape = largeSurface
    ? Array.from({ length: 49 }, (_, i) => {
        const x = (w * i) / 48,
          dx = x - cx;
        // Rationalised circle sagitta avoids subtracting two Earth-sized radii near the ground.
        const y = Math.abs(dx) < r ? top + (dx * dx) / (r + Math.sqrt((r - dx) * (r + dx))) : h + 10;
        return (i ? 'L' : 'M') + x.toFixed(1) + ' ' + Math.max(-2 * h, Math.min(2 * h, y)).toFixed(1);
      }).join(' ')
    : '';
  const trailed = Math.floor(progress * (flight.trail.length - 1));
  const path = useMemo(() => {
    const line = flight.trail.slice(0, trailed + 1).map(project);
    line.push(dot);
    return line.map((p, i) => (i ? 'L' : 'M') + p.x.toFixed(2) + ' ' + p.y.toFixed(2)).join(' ');
  }, [flight, trailed, cx, cy, mpp, dot.x, dot.y]);
  // The diagram faces the orbital plane of an eastward launch. At t=0 the
  // selected city is at the top limb. Rotate the surface under the inertial camera.
  const { south, bearing, view, sun } = orbitalEarthCamera(light, seconds);
  const lightDir = useMemo(() => {
    const n = projectOnGlobe(light.sun, { latitude: view.latitude, longitude: bearing });
    return [south ? -n.x : n.x, south ? -n.y : n.y, n.z] as const;
  }, [light.sun, view.latitude, bearing, south]);
  const lunarPosition = moon ? state.position : moonStart;
  const lunarDot = project(lunarPosition);
  const witness = otherMoon && project(otherMoon.at(seconds).position);
  const witnessPath = otherMoon && otherMoon.trail.slice(0, 1 + Math.floor(Math.min(1, seconds / otherMoon.end) * (otherMoon.trail.length - 1))).map(p => {
    const projected = project(p);
    return projected.x.toFixed(1) + ',' + projected.y.toFixed(1);
  });
  const copyOutside = witness && (witness.x < 0 || witness.x > w || witness.y < 0 || witness.y > h);
  const showMoon = lunarDot.x >= 0 && lunarDot.x <= w && lunarDot.y >= 0 && lunarDot.y <= h;
  const moonAngle = Math.atan2(lunarPosition[1], lunarPosition[0]);
  const moonSpin = moon ? 2 * Math.PI * seconds / moonPeriod : 0;
  const moonDistance = Math.round(Math.hypot(...lunarPosition) / 100000) * 100000;
  const lunarView = useMemo(
    () => (showMoon ? orbitalMoonView(moonSpin, moonAngle, moonDistance, lightDir, light.sun.distanceAu) : null),
    [showMoon, moonSpin, moonAngle, moonDistance, lightDir, light.sun.distanceAu],
  );
  const lensR = Math.min(26, w * 0.067);
  const lensX = Math.max(49, Math.min(w - 49, lunarDot.x + (lunarDot.x > cx ? 68 : -68)));
  const lensY = Math.max(lensR + 23, Math.min(h - lensR - 27, lunarDot.y + (lunarDot.y > cy ? 38 : -42)));
  const cropped = largeSurface && w / r > 0.0028;
  const crop = useMemo(
    () => ({
      span: w / r,
      aspect: w / h,
      centerX: (w / 2 - cx) / r,
      centerY:
        (cy - h / 2) / r +
        Math.sqrt(1 - WGS84_ECCENTRICITY_SQ * Math.cos((view.latitude * Math.PI) / 180) ** 2) -
        1,
      exposure: 2.4,
    }),
    [w, h, r, cx, cy, view.latitude],
  );
  const flightMark = stage !== 'court' || zoom > 0.025;
  const marker = moon ? Math.max(0.8, MOON_MEAN_RADIUS_M / mpp) : 5;
  const resolvedMoon = moon && lunarView && marker >= 6;
  const radialFall = moon && flight.impact;
  const showDirections =
    directions && (stage !== 'court' || zoom < 0.06) && !(flight.impact && progress === 1);
  const vector = (dx: number, dy: number, color: string, key: string, length: number) => {
    const size = Math.hypot(dx, dy);
    if (size < 0.00001) return null;
    const nx = dx / size,
      ny = dy / size;
    const gap = flightMark ? Math.min(marker + 4, 25) : 0.12 / mpp + 2;
    // In a radial fall velocity and gravity point the same way. Give each
    // arrow its own lane so the solid shaft cannot hide the dashed one.
    const offset = radialFall && seconds > 0 ? (key === 'g' ? -4 : 4) : 0;
    const ax = dot.x + nx * gap - ny * offset,
      ay = dot.y + ny * gap + nx * offset,
      bx = ax + nx * length,
      by = ay + ny * length;
    return (
      <g key={key} data-direction={key} stroke={color} strokeWidth={2} fill={color} strokeLinejoin="round">
        <path d={`M${ax} ${ay}L${bx} ${by}`} strokeDasharray={key === 'g' ? '4 2' : undefined} />
        <path d={`M${bx} ${by}l${-7 * nx + 3.5 * ny} ${-7 * ny - 3.5 * nx}l${-7 * ny} ${7 * nx}Z`} />
      </g>
    );
  };
  const barTarget = w * 0.13 * mpp,
    unit = 10 ** Math.floor(Math.log10(barTarget));
  const bar = ([5, 2, 1].find((n) => n * unit <= barTarget) ?? 1) * unit;
  const scale = bar < 1000 ? clockFormat.format(bar) + ' m' : wholeFormat.format(bar / 1000) + ' km';
  return (
    <>
    <div
      className="throw-viewport"
      ref={viewport}
      role="img"
      aria-label={
        otherMoon ? 'Deux Lunes vues de dessus au même instant. Le trait clair suit la Lune en orbite, le pointillé suit la copie sans vitesse de départ.' : atCourt
          ? 'Trajectoire du ballon lancé de côté au-dessus du terrain.'
          : moon
            ? (radialFall ? 'Chute de la Lune vers la Terre sans vitesse de côté au départ.' : 'Trajectoire de la Lune autour de la Terre, vue de dessus.')
            : (flight.impact ? 'Trajectoire du ballon lancé moins vite depuis l’espace, jusqu’au sol.' : 'Trajectoire circulaire du ballon autour de la Terre, vue de dessus.')
      }
    >
      <svg width="100%" height="100%" viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
        <defs>
          <linearGradient id={id + 'land'} x2="0%" y2="100%">
            <stop stopColor="#446e79" />
            <stop offset=".16" stopColor="#244c58" />
            <stop offset="1" stopColor="#152e3f" />
          </linearGradient>
          <linearGradient id={id + 'air'} x2="0%" y2="100%">
            <stop stopColor="#173456" stopOpacity=".03" />
            <stop offset="1" stopColor="#91cbdd" stopOpacity=".94" />
          </linearGradient>
        </defs>
        <OrbitalStars w={w} h={h} light={light} />
        {largeSurface && !cropped && (
          <>
            <rect
              x="0"
              y={top - Math.min(h * 1.8, 80000 / mpp)}
              width={w}
              height={Math.min(h * 1.8, 80000 / mpp) + 1}
              fill={`url(#${id}air)`}
            />
            <path d={shape + ` L${w} ${h}H0Z`} fill={`url(#${id}land)`} />
            <path d={shape} stroke="#b0e1ee" opacity=".8" strokeWidth="1.5" fill="none" />
          </>
        )}
        {(cropped || hasGlobe) && (
          <foreignObject
            x={cropped ? 0 : cx - r / EARTH_DISC_RADIUS}
            y={cropped ? 0 : cy - r / EARTH_DISC_RADIUS}
            width={cropped ? w : (2 * r) / EARTH_DISC_RADIUS}
            height={cropped ? h : (2 * r) / EARTH_DISC_RADIUS}
            pointerEvents="none"
          >
            <EarthDisc
              resolution={cropped ? Math.min(980, Math.max(512, Math.round(w))) : 400}
              view={view}
              sun={sun}
              roll={south ? 180 : 0}
              framing={cropped ? crop : undefined}
              moving={moving}
            />
          </foreignObject>
        )}
        {local && (
          <foreignObject x={0} y={0} width={w} height={h} opacity={terrainOpacity}>
            <Ground
              w={w}
              h={h}
              t={seconds}
              flight={ground}
              light={light}
              camera={{ x: cx, floor: top, scale: localScale }}
            />
          </foreignObject>
        )}
        {(!local || localScale < 0.94) && (
          <path
            d={path}
            fill="none"
            stroke={moon ? '#d6e2ef' : '#ffbd76'}
            strokeWidth="2.3"
            strokeLinecap="round"
          />
        )}
        {witness && <g data-orbit-copy="" fill="none" stroke="#e4adea">
          <polyline points={[...(witnessPath ?? []), witness.x+','+witness.y].join(' ')} strokeWidth="2" strokeDasharray="4 3" />
          <circle cx={witness.x} cy={witness.y} r="7" strokeWidth="2" />
        </g>}
        {hasGlobe && (
          <g fill="#d9e5ee" fontSize="12">
            {r < 12 && (
              <circle cx={cx} cy={cy} r={Math.max(8, r + 3)} fill="none" stroke="#92b9d8" strokeWidth="1" />
            )}
            <text x={cx} y={cy + Math.max(r, 8) + 17} textAnchor="middle">
              Terre
            </text>
          </g>
        )}
        {flightMark && (
          <g>
            {resolvedMoon ? (
              <g transform={`translate(${dot.x} ${dot.y})`}>
                <LunarSurfacePortrait view={lunarView} radius={marker} moving={moving} resolution={76} />
              </g>
            ) : <circle
              cx={dot.x}
              cy={dot.y}
              r={marker}
              fill={moon ? '#dedbd0' : '#ffb16a'}
              stroke={moon ? '#e5e2d9' : '#482b1d'}
              strokeWidth={moon ? 0.55 : 1}
            />}
            <circle
              cx={dot.x}
              cy={dot.y}
              r={marker + 4}
              fill="none"
              stroke={moon ? '#b7cadb' : '#ffca96'}
              opacity=".76"
            />
          </g>
        )}
        <ObservationMark x={dot.x} y={dot.y} radius={Math.max(9, marker + 5)} />
        {stage === 'court' && zoom > 0.12 && zoom < 0.79 && (
          <text
            x={Math.min(w - 110, dot.x + 13)}
            y={Math.max(20, dot.y - 9)}
            fontSize="12"
            fill="#fff1d9"
            style={{ paintOrder: 'stroke', stroke: '#152635', strokeWidth: 3 }}
          >
            {light.site.nameFr}
          </text>
        )}
        {stage === 'space' && progress < 0.14 && (
          <g fill="#f7e1bf" fontSize="12" strokeLinejoin="round">
            <path
              d={`M${cx} ${cy - r}V${cy - r - launchAltitudeM / mpp}`}
              fill="none"
              stroke="#f7dbb1"
              strokeDasharray="2 3"
            />
            <text
              x={Math.min(w - 96, cx + 12)}
              y={Math.max(18, cy - r - launchAltitudeM / mpp - 9)}
              style={{ paintOrder: 'stroke', stroke: '#111c2b', strokeWidth: 3 }}
            >
              Lanceur · 1 000 km
            </text>
          </g>
        )}
        {lunarView && !resolvedMoon && (
          <g>
            {!moon && (
              <circle
                cx={lunarDot.x}
                cy={lunarDot.y}
                r={Math.max(2, MOON_MEAN_RADIUS_M / mpp)}
                fill="#dedbd0"
              />
            )}
            <path
              d={`M${lunarDot.x} ${lunarDot.y}L${lensX} ${lensY}`}
              stroke="#aebfcf"
              strokeDasharray="2.5 3"
              fill="none"
            />
            <g transform={`translate(${lensX} ${lensY})`}>
              <circle r={lensR + 3} fill="#081323" stroke="#64798b" />
              <LunarSurfacePortrait view={lunarView} radius={lensR} moving={moving} resolution={76} />
              <text
                textAnchor="middle"
                y={lensY < lunarDot.y ? -lensR - 8 : lensR + 18}
                fill="#ebf2f6"
                fontSize="12"
                style={{ paintOrder: 'stroke', stroke: '#101b2b', strokeWidth: 3 }}
              >
                Lune agrandie
              </text>
            </g>
          </g>
        )}
        {showDirections && (
          <>
            {vector(-state.position[0], state.position[1], '#ffb878', 'g', Math.min(39, w * 0.09))}
            {vector(state.velocity[0], -state.velocity[1], '#83e5df', 'v', Math.min(53, w * 0.115))}
          </>
        )}
      </svg>
    </div>
    <div className="orbit-readouts">
      <div className="throw-ruler">
        <span style={{ width: bar / mpp }} />
        {scale}
      </div>
      <div className="throw-time orbit-clock">
        <span>{pullingBack ? 'Arrêt sur image' : 'Depuis le départ'}</span>
        <time>{flightTime(seconds)}</time>
      </div>
    </div>
      {otherMoon && <div className="orbit-traces">
        <span>Lune avec élan</span>
        <span>Copie sans élan{copyOutside ? ' · hors du cadre' : ''}</span>
      </div>}
      {showDirections && <div className="station-vector-key orbit-vector-key">
        {Math.hypot(...state.velocity) > .00001 && <span>Mouvement</span>}
        <span className="earth-pull-key">Attraction</span>
      </div>}
    </>
  );
}
