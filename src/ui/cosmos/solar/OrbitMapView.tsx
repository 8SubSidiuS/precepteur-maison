'use client';

import { SpaceWash, PaintedBody } from '../SkyPainting';
import { ObservationMark } from '../ObservationMark';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { AU_METERS, SECONDS_PER_DAY } from '@/engines/cosmos/physics/constants';
import type { FlightState } from '@/engines/cosmos/physics/kepler';
import { mapHeight, mapWidth, orbitBounds, orbitCamera } from '@/engines/cosmos/renderer/orbitMap';
import type { createOrbitFlight } from '@/engines/cosmos/labs/orbitFlight';
import { SolarDiscGradient } from './SolarWindow';
import { norm3 } from '@/engines/cosmos/physics/ephemeris';

export function OrbitMapView({
  flight,
  seconds,
  state,
  release,
  copy,
  copyEnd,
}: {
  flight: ReturnType<typeof createOrbitFlight>;
  seconds: number;
  state: FlightState;
  release?: FlightState;
  copy?: FlightState;
  copyEnd?: FlightState['position'];
}) {
  const id = useId();
  const viewport = useRef<SVGSVGElement>(null);
  const [width, setWidth] = useState(mapWidth);
  useEffect(() => {
    const svg = viewport.current;
    if (!svg) return;
    const measure = () => {
      const actual = svg.getBoundingClientRect().width;
      if (actual > 0) setWidth(Math.min(mapWidth, Math.max(180, Math.round(actual))));
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(svg);
    return () => observer.disconnect();
  }, []);
  const height = mapHeight;
  // Both bound launches use the circular orbit as their common reference.
  const bounds = useMemo(() => orbitBounds(flight.path, flight.initial.orbitalPeriodSec !== null ? AU_METERS : 0), [flight]);
  const closest = useMemo(() => Math.min(...flight.path.map(norm3)), [flight]);
  // A released copy follows a straight segment. Fitting its end once keeps
  // the Sun, scale and curved reference path stationary while scrubbing.
  const { cx, cy, scale, point } = orbitCamera(bounds, copyEnd, width, height);
  // Enlarge the bodies only while their symbols remain distinguishable, even
  // at perihelion. Keep their sizes constant throughout this comparison.
  const glyphScale = Math.min(1, closest * scale / 21);
  const toPath = (p: FlightState['position']) => point(p).x.toFixed(2) + ',' + point(p).y.toFixed(2);
  const p = point(state.position),
    start = point(flight.path[0]);
  const flown = Math.min(240, Math.floor((240 * seconds) / flight.end));
  const a = release && point(release.position),
    b = copy && point(copy.position);
  const gap = b ? Math.hypot(b.x - p.x, b.y - p.y) : 0;
  const velocity = norm3(state.velocity),
    radius = norm3(state.position);
  const arrow = (dx: number, dy: number, length: number, color: string, marker: string, start = 5) => (
    <line
      x1={p.x + start * dx}
      y1={p.y + start * dy}
      x2={p.x + dx * length}
      y2={p.y + dy * length}
      stroke={color}
      strokeWidth="2"
      strokeDasharray={marker === 'pull' ? '4 2' : undefined}
      markerEnd={`url(#${id + marker})`}
    />
  );
  const marks = useMemo(() => {
    const positions = [];
    for (let t = 30 * SECONDS_PER_DAY; t < flight.end - SECONDS_PER_DAY; t += 30 * SECONDS_PER_DAY)
      positions.push(flight.at(t).position);
    return positions;
  }, [flight]);
  const barM = [25, 50, 100, 200, 500].map((n) => n * 1e9).find((d) => d * scale >= 40) ?? 500e9;
  return (
    <svg
      className="orbit-map"
      ref={viewport}
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={`Trajectoire vue du dessus, au jour ${Math.round(seconds / SECONDS_PER_DAY)}. Les points sont espacés de trente jours.`}
    >
      <defs>
        <SolarDiscGradient id={id + 'disc'} />
        <radialGradient id={id + 'light'}>
          <stop stopColor="#e7bd79" stopOpacity=".18" />
          <stop offset=".3" stopColor="#917252" stopOpacity=".09" />
          <stop offset="1" stopColor="#917252" stopOpacity="0" />
        </radialGradient>
        {[
          ['speed', '#82e2db'],
          ['pull', '#f9be78'],
        ].map(([key, color]) => (
          <marker
            key={key}
            id={id + key}
            viewBox="0 0 8 8"
            markerWidth="5"
            markerHeight="5"
            refX="6"
            refY="4"
            orient="auto"
          >
            <path d="M1 1L7 4L1 7" fill="none" stroke={color} strokeWidth="1.5" />
          </marker>
        ))}
      </defs>
      <SpaceWash width={width} height={height} />
      <g stroke="#38506b" fill="none">
        {[0.5, 1, 2, 3, 4, 5].map((r) => (
          <circle key={r} cx={cx} cy={cy} r={r * AU_METERS * scale} strokeDasharray="1 5" />
        ))}
      </g>
      <circle cx={cx} cy={cy} r="56" fill={`url(#${id}light)`} />
      <polyline
        points={flight.path.map(toPath).join(' ')}
        stroke="#70848e"
        opacity=".7"
        strokeWidth="1.15"
        fill="none"
      />
      <polyline
        points={(flown === 240 ? flight.path : [...flight.path.slice(0, flown + 1), state.position])
          .map(toPath)
          .join(' ')}
        stroke="#83ded5"
        strokeWidth="2"
        fill="none"
      />
      {marks.map((mark, i) => {
        const at = point(mark);
        return <circle key={i} cx={at.x} cy={at.y} r="2" fill="#a2b3bb" />;
      })}
      <circle cx={start.x} cy={start.y} r="4" fill="#142330" stroke="#f3eee0" />
      <text x={start.x + (start.x > width - 42 ? -10 : 10)} y={start.y + 16} textAnchor={start.x > width - 42 ? 'end' : 'start'} fill="#d7e3e6">
        Départ
      </text>
      <circle cx={cx} cy={cy} r={7.5 * glyphScale} fill={`url(#${id}disc)`} />
      <PaintedBody body="sun" x={cx} y={cy} r={7.5 * glyphScale} />
      <text x={cx} y={cy + 20} textAnchor="middle" fill="#f2d1a1">
        Soleil
      </text>
      {a && b && (
        <g>
          <line
            x1={a.x}
            y1={a.y}
            x2={b.x}
            y2={b.y}
            stroke="#e8d1f4"
            strokeWidth="1.7"
            strokeDasharray="4 3"
          />
          <circle cx={a.x} cy={a.y} r="3" fill="#101f2c" stroke="#e8d1f4" />
        </g>
      )}
      {/* In a tight view, draw the pull arrow pointing into the planet from
          behind, so its head cannot cross the Sun while still aiming at it. */}
      {arrow(
        -state.position[0] / radius,
        state.position[1] / radius,
        radius * scale < 26 ? -9 : Math.min(39, radius * scale - 12),
        '#f9be78',
        'pull',
        radius * scale < 26 ? -29 : 5,
      )}
      {arrow(state.velocity[0] / velocity, -state.velocity[1] / velocity, 32, '#82e2db', 'speed')}
      <circle cx={p.x} cy={p.y} r={6.5 * glyphScale} fill="#a7e8e0" stroke="#192e38" strokeWidth="1.8" />
      <PaintedBody body="planet" x={p.x} y={p.y} r={5.8 * glyphScale} />
      <ObservationMark x={p.x} y={p.y} radius={10 * glyphScale} />
      {b && <>
        <circle cx={b.x} cy={b.y} r={(gap < 9 ? 9 : 6) * glyphScale} fill="none" stroke="#f4d9ff" strokeWidth="2" />
        {gap > 24 && <text x={b.x} y={b.y - 13} textAnchor="middle" fill="#f4d9ff">Copie</text>}
      </>}
      <text x="12" y="18" fill="#cbd5e1" fontSize="12" fontWeight="600" paintOrder="stroke" stroke="#091525" strokeWidth="3">Vu de l’espace (de dessus)</text>
      <g transform={`translate(14,${height - 13})`} stroke="#8796a2" fill="none">
        <path d={`M0 -3v3h${barM * scale}v-3`} />
        <text x="0" y="-7" stroke="none" fill="#cbd5e1" fontSize="12" fontWeight="600">
          {barM / 1e9} millions de km
        </text>
      </g>
    </svg>
  );
}
