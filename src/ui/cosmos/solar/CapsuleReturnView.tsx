'use client';
import { ReturnScenery, SeaContact } from './ReturnScenery';
import { useScenePainting } from '../useScenePainting';
import { useEffect, useMemo, useRef, useState } from 'react';
import { EARTH_MEAN_RADIUS_M } from '@/engines/cosmos/physics/constants';
import type { Vec3 } from '@/engines/cosmos/types';
import type { CourtLight } from '@/engines/cosmos/renderer/ballCourt';
import { orbitalTrackingCamera } from '@/engines/cosmos/renderer/stationCamera';
import { createCapsulePainter, shieldEdge } from '@/engines/cosmos/renderer/capsule';
import {
  returnStart,
  type CapsuleReturn,
  type CapsuleState,
  type ReturnMode,
} from '@/engines/cosmos/physics/capsuleReturn';
import { smoothStep } from '@/engines/cosmos/physics/stationFlight';
import { projectOnGlobe } from '@/engines/cosmos/renderer/earthDisc';
import { OrbitalStars, OrbitalEarth, orbitalEarthCamera } from './OrbitalBackdrop';
import { formatCapsuleAltitude } from './solarControls';

type Point = { x: number; y: number };
const shieldNose = shieldEdge(0);
const metric = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });
function useViewport() {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 800, h: 340 });
  useEffect(() => {
    if (!ref.current || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => {
      const { width: w, height: h } = entry.contentRect;
      if (w && h) setSize({ w, h });
    });
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  return { ref, ...size };
}
function path(points: Vec3[], project: (p: Vec3) => Point) {
  return points
    .map((p, i) => {
      const q = project(p);
      return (i ? 'L' : 'M') + q.x.toFixed(2) + ' ' + q.y.toFixed(2);
    })
    .join(' ');
}
function Arrow({
  x,
  y,
  dx,
  color,
  label,
}: {
  x: number;
  y: number;
  dx: number;
  color: string;
  label: string;
}) {
  const d = Math.sign(dx);
  return (
    <g fill={color} stroke={color}>
      <path fill="none" strokeWidth="2" d={`M${x} ${y}h${dx}m${-7 * d} -4l${7 * d} 4l${-7 * d} 4`} />
      <text className="return-vector-label" stroke="none" x={x + dx / 2} y={y - 8} textAnchor="middle">
        {label}
      </text>
    </g>
  );
}
function CapsuleArt({
  state,
  w,
  h,
  center,
  rotation,
  mpp,
}: {
  state: CapsuleState;
  w: number;
  h: number;
  center: Point;
  rotation: number;
  mpp: number;
}) {
  const painted = useScenePainting('coque');
  const silk = useScenePainting('voile');
  const ref = useRef<HTMLCanvasElement>(null),
    painter = useRef<ReturnType<typeof createCapsulePainter> | null>(null);
  useEffect(() => { painter.current = null; }, [painted, silk]);
  useEffect(() => {
    if (!ref.current || typeof CanvasRenderingContext2D === 'undefined') return;
    const c = ref.current,
      g = c.getContext('2d');
    if (!g) return;
    const dpr = Math.min(2, devicePixelRatio || 1);
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
      c.width = Math.round(w * dpr);
      c.height = Math.round(h * dpr);
    }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    if ((state.canopy > 0 ? 50 : 4) / mpp < 2) return;
    painter.current ??= createCapsulePainter(162, painted, silk);
    g.translate(center.x, center.y);
    g.rotate(rotation);
    painter.current(g, state, 1 / mpp);
  }, [w, h, center.x, center.y, rotation, state, mpp, painted, silk]);
  return <canvas className="return-craft" ref={ref} aria-hidden="true" />;
}

function capsuleDaylight(light: CourtLight, state: CapsuleState) {
  // The orbit lies in the plane of the globe as seen by the camera. Use the same
  // sun direction for the local sky as for the surface in the wide shot.
  const globe = orbitalEarthCamera(light, 0);
  const sun = projectOnGlobe(globe.sun, globe.view);
  const [px, py] = state.capsule.position;
  const sunElevation = (globe.south ? -1 : 1) * (px * sun.x + py * sun.y) / Math.hypot(px, py);
  return smoothStep((sunElevation + 0.12) / 0.24);
}

export function CapsulePortrait({ state, light, chuteFraming }: { state: CapsuleState; light: CourtLight; chuteFraming: number }) {
  const { ref, w, h } = useViewport();
  const localAngle = Math.atan2(state.capsule.position[0], state.capsule.position[1]);
  const heading = Math.atan2(-state.capsule.velocity[1], state.capsule.velocity[0]) - localAngle;
  const mpp = Math.max((9 + 44 * chuteFraming) / w, (6 + 35 * chuteFraming) / h);
  const center = { x: w / 2, y: h * (0.5 + 0.28 * chuteFraming) };
  const contact = center.y + shieldNose / mpp;
  return (
    <div ref={ref} aria-hidden="true" className="return-portrait">
      <svg width="100%" height="100%" viewBox={`0 0 ${w} ${h}`}>
        <ReturnScenery w={w} h={h} altitude={state.height} daylight={capsuleDaylight(light, state)} surfaceY={contact + state.height / mpp} />
        {state.landed && <SeaContact x={center.x} y={contact} radius={1.85 / mpp} />}
      </svg>
      <CapsuleArt
        state={state}
        w={w}
        h={h}
        center={center}
        rotation={heading}
        mpp={mpp}
      />
    </div>
  );
}
/** The kilometre axis enlarges the radial separation visible on the globe. */
export function CapsuleAltitude({
  flight,
  state,
  mode,
  compare,
}: {
  flight: CapsuleReturn;
  state: CapsuleState;
  mode: ReturnMode;
  compare: boolean;
}) {
  const x = (t: number) => 4 + (300 * t) / flight.landed;
  const y = (height: number) => 5 + 45 * (1 - height / 400000);
  const curve = useMemo(
    () =>
      flight.trace
        .map(
          (p, i) =>
            (i ? 'L' : 'M') +
            (4 + (300 * p.t) / flight.landed).toFixed(2) +
            ' ' +
            y(Math.hypot(...p.position) - EARTH_MEAN_RADIUS_M).toFixed(2),
        )
        .join(' '),
    [flight],
  );
  const cursor = x(state.t);
  return (
    <div className="return-profile">
      <span>Altitude au fil du vol</span>
      <div>
        <div className="return-alt-axis">
          <small>400 km</small>
          <small>Surface</small>
        </div>
        <svg
          viewBox="0 0 308 55"
          preserveAspectRatio="none"
          role="img"
          aria-label={
            'Altitude de la capsule à cet instant, ' + formatCapsuleAltitude(state.height) + '.'
          }
        >
          <path d="M4 50h300" stroke="#657782" />
          {(compare || mode === 'coast') && <path d="M4 5h300" stroke="#8cddd8" strokeDasharray="5 4" />}
          {mode === 'brake' && state.t >= flight.burnSeconds && (
            <path d={curve} fill="none" stroke="#e3ad74" strokeDasharray="2 4" />
          )}
          <svg x="0" y="0" width={cursor} height="55" overflow="hidden">
            <path
              d={mode === 'brake' ? curve : 'M4 5h300'}
              fill="none"
              stroke={mode === 'brake' ? '#ffbd75' : '#9befdf'}
              strokeWidth="2.1"
            />
          </svg>
          <circle cx={cursor} cy={y(state.height)} r="3" fill={mode === 'brake' ? '#ffbd75' : '#9befdf'} />
        </svg>
      </div>
      <small>Le point marque la capsule. De gauche à droite, le temps passe. {mode === 'coast' ? 'Sans freinage, le point reste sur la ligne des 400 km.' : compare ? 'Le trait orange suit la capsule freinée. Le pointillé turquoise reste en haut : c’est l’orbite sans freinage.' : 'Quand le trait orange descend vers la ligne « Surface », la capsule se rapproche de la Terre.'}</small>
    </div>
  );
}
interface Props {
  light: CourtLight;
  flight: CapsuleReturn;
  state: CapsuleState;
  zoom: number;
  mode: ReturnMode;
  playing: boolean;
  chuteFraming: number;
  compare: boolean;
}
export function CapsuleReturnView({ light, flight, state, zoom, mode, playing, compare, chuteFraming }: Props) {
  const { ref, w, h } = useViewport();
  const camera = useMemo(() => {
    const c = orbitalTrackingCamera(
      w,
      h,
      zoom,
      state.capsule.position,
      Math.max((8 + 44 * chuteFraming) / w, (5.8 + 34 * chuteFraming) / h),
      Math.max(3600 / w, 1600 / h),
    );
    const offset = h * 0.28 * chuteFraming * (1 - smoothStep(zoom / 0.38));
    const project = (p: Vec3) => {
      const q = c.project(p);
      return { ...q, y: q.y + offset };
    };
    return { ...c, project, station: project(state.capsule.position), earth: project([0, 0, 0]) };
  }, [w, h, zoom, state, chuteFraming]);
  const { project, station: ship, earth, mpp } = camera;
  const closeUp = 1 - smoothStep((zoom - 0.09) / 0.14);
  const contact = ship.y + shieldNose / mpp;
  const global = zoom >= 0.84,
    localAir = zoom < 0.68 && state.height < 30000;
  const daylight = capsuleDaylight(light, state);
  const past = zoom >= 0.23 && state.t > 0 && mode === 'brake';
  const capsulePath = past
    ? path(
        [...flight.trace.filter((p) => p.t < state.t).map((p) => p.position), state.capsule.position],
        project,
      )
    : '';
  const predicted =
    global && mode === 'brake' && state.t >= flight.burnSeconds
      ? path(
          flight.trace.map((p) => p.position),
          project,
        )
      : '';
  const ghost = project(state.reference.position);
  const visible = (p: Point, pad: number) => p.x > pad && p.x < w - pad && p.y > pad && p.y < h - pad;
  const landing = project(flight.trace[flight.trace.length - 1].position);
  const separation = Math.hypot(ship.x - ghost.x, ship.y - ghost.y);
  const circle = Math.hypot(...returnStart) / mpp;
  const showGhost = compare && mode === 'brake' && state.t > 0 && visible(ghost, 7) && separation > 18;
  const rotation = Math.atan2(-state.capsule.velocity[1], state.capsule.velocity[0]) - camera.roll;
  const target = mpp * Math.min(88, w * 0.15),
    pow = 10 ** Math.floor(Math.log10(target));
  const scale = ([5, 2, 1].find((n) => n * pow <= target) ?? 1) * pow;
  const marker = Math.max(4, 42 * Math.sqrt(state.canopy)) / mpp < 9;
  const landingRight = landing.x < w / 2;
  const landingLabelY = landing.y + (landing.y > h - 30 ? -16 : 17);
  const timeOfBurnEnd = state.t === flight.burnSeconds && mode === 'brake';
  const accessible = global ? 'Vue de la trajectoire autour de la Terre.' : 'Vue de la capsule.';
  const moment = mode === 'coast' ? 'Moteur éteint, la capsule reste en orbite à 400 km.' :
    state.landed ? 'La capsule a atteint la surface sous ses parachutes.' :
    state.canopy === 1 ? 'Les parachutes sont grands ouverts.' :
    state.canopy > 0 ? 'Les parachutes se gonflent.' :
    state.firing ? 'Les jets partent vers l’avant et la poussée ralentit la capsule.' :
    state.heat > 0.015 ? 'Une lueur entoure le bouclier.' :
    'Le moteur est éteint.';
  return (
    <div
      className={'throw-viewport return-viewport' + (localAir ? ' in-air' : '')}
      ref={ref}
      role="img"
      aria-label={accessible + ' ' + moment}
    >
      <svg viewBox={`0 0 ${w} ${h}`} width="100%" height="100%" aria-hidden="true">
        {!localAir && (
          <g
            opacity={
              1 - 0.9 * smoothStep((105000 - state.height) / 82000) * (1 - smoothStep((zoom - 0.4) / 0.4))
            }
          >
            <OrbitalStars w={w} h={h} light={light} roll={camera.roll} />
          </g>
        )}
        {!localAir && state.height < 105000 && zoom < 0.8 && (
          <rect
            width={w}
            height={h}
            fill="#527e9f"
            opacity={
              0.36 * smoothStep((105000 - state.height) / 82000) * (1 - smoothStep((zoom - 0.4) / 0.4))
            }
          />
        )}
        {localAir && <rect width={w} height={h} fill="#030b1d" opacity={0.91 * (1 - daylight)} />}
        {(!localAir || zoom > 0.55) && (
          <OrbitalEarth w={w} h={h} camera={camera} light={light} seconds={0} playing={playing} />
        )}
        {localAir && zoom <= 0.55 && (
          <path d={`M0 ${ship.y + state.height / mpp + shieldNose / mpp}h${w}v${h}H0z`} fill={`hsl(184 17% ${13 + 28 * daylight}%)`} />
        )}
        {closeUp > 0 && <ReturnScenery w={w} h={h} altitude={state.height} daylight={daylight}
          surfaceY={contact + state.height / mpp} opacity={closeUp} />}
        {(compare || mode === 'coast') && zoom >= 0.23 && (
          <circle
            cx={earth.x}
            cy={earth.y}
            r={circle}
            fill="none"
            stroke="#8cddd8"
            strokeWidth={mode === 'coast' ? 2 : 1.6}
            strokeDasharray={mode === 'coast' ? undefined : '6 5'}
          />
        )}
        {predicted && (
          <path
            d={predicted}
            fill="none"
            stroke="#f9be76"
            strokeWidth="2"
            strokeDasharray="2 5"
            opacity=".8"
          />
        )}
        {past && (
          <path d={capsulePath} fill="none" stroke="#ffbd75" strokeWidth="2.8" strokeLinecap="round" />
        )}
      </svg>
      <CapsuleArt state={state} w={w} h={h} center={ship} rotation={rotation} mpp={mpp} />
      <svg className="return-notes" viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
        {state.landed && closeUp > 0 && <SeaContact x={ship.x} y={contact} radius={1.85 / mpp} />}
        {zoom < 0.17 && state.t <= flight.burnSeconds && (
          <>
            <Arrow
              x={w * 0.33}
              y={Math.max(33, h * 0.125)}
              dx={w * 0.26}
              color="#a6e8e6"
              label="Sens du vol"
            />
            {state.firing && (
              <Arrow x={w * 0.66} y={h * 0.925} dx={-w * 0.22} color="#ffda91" label="Poussée" />
            )}
          </>
        )}
        {predicted && Math.hypot(ship.x - landing.x, ship.y - landing.y) > 30 && visible(landing, 8) && (
          <g>
            <circle cx={landing.x} cy={landing.y} r="3.8" fill="#ffe1a8" />
            <path d={`M${landing.x} ${landing.y}l${landingRight ? 12 : -12} ${landingLabelY - landing.y - 4}`} fill="none" stroke="#ffe1a8" />
            <text x={landing.x + (landingRight ? 15 : -15)} y={landingLabelY} textAnchor={landingRight ? 'start' : 'end'}>
              Arrivée
            </text>
          </g>
        )}
        {showGhost && (
          <g>
            <circle cx={ghost.x} cy={ghost.y} r="4.5" stroke="#9befdf" fill="#102738" strokeWidth="1.9" />
            {timeOfBurnEnd && separation > 42 && !global && (
              <path d={`M${ship.x} ${ship.y}L${ghost.x} ${ghost.y}`} stroke="#c9dadb" strokeDasharray="2 3" />
            )}
            {!global && (
              <text x={Math.max(47, Math.min(w - 47, ghost.x))} y={ghost.y - 12} textAnchor="middle">
                Sans freinage
              </text>
            )}
          </g>
        )}
        {marker && (
          <g>
            <circle
              cx={ship.x}
              cy={ship.y}
              r="7"
              fill="#182839"
              stroke={mode === 'brake' ? '#ffc27b' : '#9befdf'}
              strokeWidth="1.8"
            />
            <circle cx={ship.x} cy={ship.y} r="3" fill={mode === 'brake' ? '#ffc27b' : '#9befdf'} />
            {!global && (
              <text x={ship.x} y={ship.y + 23} textAnchor="middle">
                Ta capsule
              </text>
            )}
          </g>
        )}
      </svg>
      <div className="throw-ruler">
        <span style={{ width: scale / mpp }} />
        {metric.format(scale >= 1000 ? scale / 1000 : scale) + (scale >= 1000 ? ' km' : ' m')}
      </div>
    </div>
  );
}
