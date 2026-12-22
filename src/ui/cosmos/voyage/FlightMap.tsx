import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { PLANET_IDS } from '@/engines/cosmos/labs/planets';
import { flightNames, type FlightWorld, type FlightBody } from '@/engines/cosmos/renderer/planetFlight';
import type { Vec3 } from '@/engines/cosmos/types';

const mapBodies = [...PLANET_IDS, 'pluto'] as const;

const articles: Record<string, string> = {
  Soleil: 'le Soleil',
  Terre: 'la Terre',
  Lune: 'la Lune',
  'Voie lactée': 'la Voie lactée',
  'Naine du Sagittaire': 'la naine du Sagittaire',
  'Grand Nuage de Magellan': 'le Grand Nuage de Magellan',
  'Petit Nuage de Magellan': 'le Petit Nuage de Magellan',
  'Galaxie du Triangle': 'la galaxie du Triangle',
  'Nébuleuse du Crabe': 'la nébuleuse du Crabe',
  'Les Pléiades (M45)': 'les Pléiades',
  'Nuage du Taureau': 'le nuage du Taureau',
  'Persée · NGC 1333': 'le nuage de Persée',
  'Ophiuchus · L1688': 'le nuage d’Ophiuchus',
  'Étoile de Barnard': 'l’étoile de Barnard',
  'Étoile de Teegarden': 'l’étoile de Teegarden',
  'Étoile grenat': 'l’étoile grenat',
  S2: 'l’étoile S2',
  'Sagittarius A*': 'le trou noir Sagittarius A*',
  'James-Webb': 'le télescope James-Webb',
  'Voyager 1': 'la sonde Voyager 1',
  'Voyager 2': 'la sonde Voyager 2',
};
/** Le nom d'un astre dans une phrase : « la Lune », « le Soleil », mais « Mars ». À combiner avec `deLabel`. */
export const named = (name: string): string => articles[name] ?? name;

interface MapProps {
  world: FlightWorld;
  target: FlightBody;
  center: Vec3;
  fly: (id: FlightBody) => void;
}

export function FlightMap({ world, target, center, fly }: MapProps) {
  const element = useRef<SVGSVGElement>(null);
  const [compact, setCompact] = useState(false);
  useLayoutEffect(() => {
    const el = element.current;
    if (!el) return;
    const measure = () => setCompact(el.clientWidth < 580);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const width = compact ? 350 : 760;
  const height = compact ? 292 : 380;
  const radius = compact ? 109 : 164;
  const maxDistance = useMemo(() => Math.max(...mapBodies.flatMap((id) =>
    [world[id].position, ...world[id].orbit].map(position => Math.hypot(...position)),
  )), [world]);
  // A distant galactic centre can project outside the map or even onto the Sun
  // if almost all of its displacement lies along the omitted axis.
  const showCursor = Math.hypot(...center) <= maxDistance;
  function point([x, y]: Vec3) {
    const distance = Math.hypot(x, y);
    const fraction = Math.log1p(2.5 * distance) / Math.log1p(2.5 * maxDistance);
    const factor = distance ? (fraction * radius) / distance : 0;
    return { x: width / 2 + x * factor, y: height / 2 - y * factor };
  }
  const cursor = showCursor ? point(center) : null;
  const places = mapBodies.map((id) => ({ id, ...point(world[id].position) })).sort((a, b) => a.x - b.x);
  const labels = [places.slice(0, 4), places.slice(4)].flatMap((side, index) =>
    side
      .sort((a, b) => a.y - b.y)
      .map((p, row) => ({
        ...p,
        left: index === 0,
        labelY: ((row + 0.65) * height) / (side.length + .3),
      })),
  );
  const map = (
    <svg
      ref={element}
      className="flight-map"
      viewBox={`0 0 ${width} ${height}`}
      aria-label="Carte des planètes et de Pluton, vue de dessus"
      role="group"
    >
      {places.map(({ id }) => (
        <polyline
          key={id}
          points={world[id].orbit
            .map((position) => {
              const { x, y } = point(position);
              return x.toFixed(2) + ',' + y.toFixed(2);
            })
            .join(' ')}
          fill="none"
          stroke="#8092a5"
          opacity=".29"
        />
      ))}
      {labels.map(({ id, x, y, left, labelY }) => (
        <path
          key={id}
          d={`M${x} ${y} L${left ? width * 0.2 : width * 0.8} ${labelY} H${left ? 11 : width - 11}`}
          fill="none"
          stroke={id === target ? '#e2b97b' : '#718495'}
          opacity=".7"
          pointerEvents="none"
        />
      ))}
      <g
        role="button"
        tabIndex={0}
        aria-label="Voyager vers le Soleil"
        onClick={() => fly('sun')}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            fly('sun');
          }
        }}
      >
        <rect x={width / 2 - 24} y={height / 2 - 14} width="48" height="44" fill="transparent" />
        <circle cx={width / 2} cy={height / 2} r="5" fill="#ffdb96" />
        <text x={width / 2} y={height / 2 + 18} textAnchor="middle">
          Soleil
        </text>
      </g>
      {places.map(({ id, x, y }) => (
        <g key={id} onClick={() => fly(id)} aria-hidden="true" style={{ cursor: 'pointer' }}>
          <circle cx={x} cy={y} r="8" fill="transparent" />
          <circle cx={x} cy={y} r={id === target ? 4.6 : 3.5} fill={id === target ? '#ffcf87' : '#d3e4f1'} />
        </g>
      ))}
      {labels.map(({ id, left, labelY }) => (
        <g
          key={id}
          role="button"
          tabIndex={0}
          aria-label={'Voyager vers ' + named(flightNames[id])}
          onClick={() => fly(id)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              fly(id);
            }
          }}
        >
          <rect x={left ? 0 : width - 92} y={labelY - 27} width="92" height="44" rx="6" fill="transparent" />
          <text x={left ? 10 : width - 10} y={labelY - 5} textAnchor={left ? 'start' : 'end'}>
            {flightNames[id]}
          </text>
        </g>
      ))}
      {cursor && <circle
        data-view-center=""
        cx={cursor.x}
        cy={cursor.y}
        r="9"
        stroke="#ffc67b"
        strokeDasharray="3 3"
        fill="none"
        pointerEvents="none"
      />}
    </svg>
  );
  return (
    <>
      {map}
      <p>
        {showCursor ? 'Le cercle pointillé suit le centre de ta vue.' : 'Le centre de ta vue est au-delà de la carte du Système solaire.'}
        {' '}Les planètes lointaines sont rapprochées du Soleil pour que les huit planètes et Pluton tiennent sur la carte.
      </p>
    </>
  );
}
