'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { createOrbitFlight } from '@/engines/cosmos/labs/orbitFlight';
import { AU_METERS, SECONDS_PER_DAY } from '@/engines/cosmos/physics/constants';
import { keplerArc } from '@/engines/cosmos/physics/kepler';
import type { Vec3 } from '@/engines/cosmos/types';
import { DiagramSun, PaintedBody, SpaceWash } from '../SkyPainting';
import { useReadingPace } from '../SkyPlayback';

const lastDay = 90;
const point = ([x, y]: Vec3) => ({ x: 48 + 135 * y / AU_METERS, y: 37 + 135 * (1 - x / AU_METERS) });

export function OrbitReleaseView({ after }: { after: boolean }) {
  const { calm, pace } = useReadingPace();
  const experiment = useMemo(() => {
    const planet = createOrbitFlight('circular');
    const copy = keplerArc(planet.at(0), 0);
    const trail = Array.from({ length: lastDay + 1 }, (_, day) => point(planet.at(day * SECONDS_PER_DAY).position));
    return { planet, copy, trail };
  }, []);
  // Opening a saved comparison shows the result immediately. A new release plays once.
  const [day, setDay] = useState(after ? lastDay : 0);
  const cursor = useRef(day);
  useEffect(() => {
    if (!after || calm) {
      cursor.current = after ? lastDay : 0;
      setDay(cursor.current);
      return;
    }
    if (cursor.current >= lastDay) return;
    const start = performance.now();
    const duration = pace === 'slow' ? 4800 : 2800;
    const from = cursor.current;
    let frame: number;
    const tick = (now: number) => {
      const next = Math.min(lastDay, from + (now - start) * lastDay / duration);
      cursor.current = next;
      setDay(next);
      if (next < lastDay) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [after, calm, pace]);

  const elapsed = after ? (calm ? lastDay : day) : 0;
  const planet = point(experiment.planet.at(elapsed * SECONDS_PER_DAY).position);
  const copy = point(experiment.copy.at(elapsed * SECONDS_PER_DAY).position);
  const start = experiment.trail[0];
  const trail = [...experiment.trail.slice(0, Math.floor(elapsed) + 1), planet];
  return <svg className="orbit-release-view" viewBox="0 0 315 204" role="img"
    aria-label={after ? 'Depuis le même départ, la planète suit une courbe autour du Soleil et sa copie laisse une ligne droite.' : 'La planète et sa copie partent ensemble vers la droite. Le Soleil, en dessous, attire la planète.'}>
    <SpaceWash width={315} height={204} />
    {after && <text x="298" y="196" textAnchor="end" fill="#c9d6e6">Jour {Math.round(elapsed)}</text>}
    <DiagramSun x={48} y={172} r={16} />
    <text x="48" y="201" textAnchor="middle" fill="#ffda99">Soleil</text>
    <path d={`M${start.x} ${start.y}L${copy.x} ${copy.y}`} fill="none" stroke="#edc7ff" strokeWidth="2.5" strokeDasharray="5 3" />
    <polyline points={trail.map(p => p.x.toFixed(2) + ',' + p.y.toFixed(2)).join(' ')} fill="none" stroke="#81e4de" strokeWidth="3" />
    <text x={start.x} y="16" fill="#f7f0d9" textAnchor="middle">Départ</text>
    <circle cx={start.x} cy={start.y} r="4" fill="#f5e4bd" />
    {elapsed === 0 && <g fontSize="16" strokeLinecap="round" strokeLinejoin="round">
      <path d="M68 37H194m-8 -6 8 6-8 6" fill="none" stroke="#9cf9ec" strokeWidth="2.5" />
      <text x="204" y="42" fill="#adf7ec">Élan</text>
      <path d="M48 56V136m-6 -8 6 8 6-8" fill="none" stroke="#ffce88" strokeWidth="2.5" />
      <text x="61" y="101" fill="#ffe1a7">Attraction du Soleil</text>
    </g>}
    <PaintedBody body="planet" x={planet.x} y={planet.y} r={11} />
    <circle cx={copy.x} cy={copy.y} r="14" fill="none" stroke="#f1ccff" strokeWidth="2.5" />
    {elapsed >= 53 && <>
      <text x={copy.x} y={copy.y - 20} fill="#f1ccff" textAnchor="middle">Copie</text>
      <text x={planet.x + 17} y={planet.y + 6} fill="#adf7ec">Planète</text>
    </>}
  </svg>;
}
