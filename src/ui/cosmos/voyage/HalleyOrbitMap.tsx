import { useMemo, useRef, useState } from 'react';
import { COMET_CONTROLS, HALLEY_PERIHELION_JD_TDB, halleyState } from '@/engines/cosmos/labs/comet';
import { AU_METERS } from '@/engines/cosmos/physics/constants';
import { add3, cross3, norm3, scale3, sub3 } from '@/engines/cosmos/physics/ephemeris';
import { earthState1986, earthEpochs } from '@/engines/cosmos/renderer/halleyEarth';
import { flightCamera, flightRuler } from '@/engines/cosmos/renderer/planetFlight';
import type { Vec3 } from '@/engines/cosmos/types';

const w = 390,
  h = 225,
  zero: Vec3 = [0, 0, 0];
const au = (v: Vec3) => scale3(v, 1 / AU_METERS);
function paths(day: number) {
  const jd = HALLEY_PERIHELION_JD_TDB + day,
    earth = au(earthState1986(jd).posM),
    comet = au(halleyState(jd).posM);
  // All these samples fall within the downloaded ephemeris, even at either timeline limit.
  const earthStart = Math.min(earthEpochs.end - 366, Math.max(earthEpochs.start, jd - 183));
  const planet = Array.from({ length: 123 }, (_, i) => au(earthState1986(earthStart + i * 3).posM));
  const lo = Math.max(COMET_CONTROLS.days.min, day - 65),
    hi = Math.min(COMET_CONTROLS.days.max, day + 65);
  const arc = Array.from({ length: 75 }, (_, i) =>
    au(halleyState(HALLEY_PERIHELION_JD_TDB + lo + ((hi - lo) * i) / 74).posM),
  );
  const centre = scale3(comet, 0.42),
    radius = Math.max(...[zero, ...planet, ...arc].map((p) => norm3(sub3(p, centre))));
  return { earth, comet, planet, arc, centre, distance: radius * 2.8 };
}
export function HalleyOrbitMap({
  day,
  onEarth,
  onComet,
}: {
  day: number;
  onEarth: () => void;
  onComet: () => void;
}) {
  const bodies = useMemo(() => paths(day), [day]);
  const [angles, setAngles] = useState({ yaw: -1.5, pitch: 0.65 });
  const drag = useRef<{ id: number; x: number; y: number } | null>(null);
  const rotate = (x: number, y: number) =>
    setAngles((a) => ({ yaw: a.yaw + x, pitch: Math.max(-1.54, Math.min(1.54, a.pitch + y)) }));
  const { yaw, pitch } = angles;
  const front: Vec3 = [Math.cos(yaw) * Math.cos(pitch), Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch)];
  const right: Vec3 = [-Math.sin(yaw), Math.cos(yaw), 0],
    up = cross3(front, right);
  const eye = add3(bodies.centre, scale3(front, bodies.distance));
  const camera = flightCamera({ eye, front, right, up, distance: bodies.distance }, w, h);
  const screen = [zero, bodies.earth, bodies.comet, ...bodies.planet, ...bodies.arc].map(
    (v) => camera.body(v)!,
  );
  const xs = screen.map((p) => p.x),
    ys = screen.map((p) => p.y);
  const left = Math.min(...xs),
    rightEdge = Math.max(...xs),
    top = Math.min(...ys),
    bottom = Math.max(...ys);
  const fit = Math.min((w - 60) / Math.max(1, rightEdge - left), (h - 54) / Math.max(1, bottom - top));
  const project = (v: Vec3) => {
    const p = camera.body(v)!;
    return {
      x: w * 0.5 + (p.x - (left + rightEdge) * 0.5) * fit,
      y: (h - 16) * 0.5 + (p.y - (top + bottom) * 0.5) * fit,
    };
  };
  const line = (points: Vec3[]) =>
    points
      .map((p, i) => {
        const { x, y } = project(p);
        return (i ? 'L' : 'M') + x.toFixed(2) + ' ' + y.toFixed(2);
      })
      .join(' ');
  const sun = project(zero),
    earth = project(bodies.earth),
    nucleus = project(bodies.comet);
  const ruler = flightRuler(bodies.distance, camera.focal * fit, 65);
  const markers = [
    { label: 'Soleil', p: sun, color: '#f4c67d' },
    { label: 'Terre', p: earth, color: '#96c4ef' },
    { label: 'Halley', p: nucleus, color: '#baf0d8' },
  ];
  const used = markers.map(({ p }) => ({ left: p.x - 5, right: p.x + 5, top: p.y - 5, bottom: p.y + 5 }));
  const labels = markers.map(({ p, label }) => {
    const width = label.length * 7.5;
    const choices = [
      [7, -6],
      [-width - 7, -6],
      [7, 15],
      [-width - 7, 15],
      [-width * 0.5, -20],
      [-width * 0.5, 29],
    ];
    const candidates = choices.map(([dx, dy]) => {
      const x = Math.max(2, Math.min(w - width - 2, p.x + dx)),
        y = Math.max(13, Math.min(h - 17, p.y + dy));
      const rect = { left: x - 1, right: x + width + 1, top: y - 12, bottom: y + 2 };
      const overlap = used.reduce(
        (sum, r) =>
          sum +
          Math.max(0, Math.min(rect.right, r.right) - Math.max(rect.left, r.left)) *
            Math.max(0, Math.min(rect.bottom, r.bottom) - Math.max(rect.top, r.top)),
        0,
      );
      return { x, y, rect, overlap };
    });
    const best = candidates.reduce((a, b) => (b.overlap < a.overlap ? b : a));
    used.push(best.rect);
    return best;
  });
  return (
    <div
      className="halley-orbit-map"
      onPointerDown={(e) => e.stopPropagation()}
      role="region"
      aria-label="Carte des orbites de 1986"
    >
      <svg
        viewBox={'0 0 ' + w + ' ' + h}
        tabIndex={0}
        role="img"
        aria-label="Orbites de la Terre et de Halley autour du Soleil, en trois dimensions. Utilise les flèches pour tourner."
        onKeyDown={(e) => {
          const keys: Record<string, number[]> = {
            ArrowRight: [0.18, 0],
            ArrowLeft: [-0.18, 0],
            ArrowUp: [0, 0.14],
            ArrowDown: [0, -0.14],
          };
          const step = keys[e.key];
          if (step) {
            e.preventDefault();
            e.stopPropagation();
            rotate(step[0], step[1]);
          }
        }}
        onPointerDown={(e) => {
          if (e.button !== 0 || drag.current) return;
          e.stopPropagation();
          e.currentTarget.setPointerCapture(e.pointerId);
          e.currentTarget.focus();
          drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d || d.id !== e.pointerId) return;
          e.stopPropagation();
          rotate((d.x - e.clientX) * 0.012, (e.clientY - d.y) * 0.012);
          d.x = e.clientX;
          d.y = e.clientY;
        }}
        onLostPointerCapture={() => {
          drag.current = null;
        }}
      >
        <title>Le passage de Halley et l’orbite de la Terre autour du Soleil</title>
        <path d={line(bodies.planet)} fill="none" stroke="#688da7" />
        <path d={line(bodies.arc)} fill="none" stroke="#a1cbbd" />
        <path d={line([bodies.earth, bodies.comet])} fill="none" stroke="#a2afb9" strokeDasharray="2 4" />
        {markers.map(({ p, color, label }, i) => (
          <g key={label}>
            <circle cx={p.x} cy={p.y} r={i === 0 ? 4 : 3.4} fill={color} />
            <text x={labels[i].x} y={labels[i].y}>
              {label}
            </text>
          </g>
        ))}
        <path d={'M12 208h' + ruler.pixels} stroke="#99a7b4" />
        <text x="12" y="203">
          {ruler.label}
        </text>
      </svg>
      <div className="exo-rail">
        <button type="button" onClick={onEarth}>
          Observer depuis la Terre
        </button>
        <button type="button" onClick={onComet}>
          Rejoindre la comète
        </button>
      </div>
    </div>
  );
}
