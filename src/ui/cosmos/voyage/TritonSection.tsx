import { useMemo, useSyncExternalStore, type InputHTMLAttributes } from 'react';
import { getSolarSlopes, observeSolarSlopes } from '@/engines/cosmos/renderer/solarTerrain';
import { radiusAlong } from '@/engines/cosmos/renderer/radialShape';
import {
  tritonRadius,
  tritonSection,
  type TritonLandmark,
  type TritonVisit,
} from '@/engines/cosmos/renderer/triton';

const subscribe = (changed: () => void) => observeSolarSlopes('triton', changed);
const current = () => getSolarSlopes('triton')?.shape;
const server = () => undefined;
type Scrub = Pick<InputHTMLAttributes<HTMLInputElement>, 'onPointerDown' | 'onPointerUp' | 'onPointerCancel'>;

export function TritonSection({
  site,
  visit,
  place,
  scrub,
}: {
  site: TritonLandmark;
  visit: TritonVisit;
  place: (visit: TritonVisit) => void;
  scrub: Scrub;
}) {
  const shape = useSyncExternalStore(subscribe, current, server);
  const line = visit.section?.line,
    progress = visit.section?.progress ?? 50;
  const samples = useMemo(() => {
    if (!line || !shape?.regions?.length) return;
    return Array.from({ length: 101 }, (_, i) => {
      const { east, north } = tritonSection(site, line, i);
      const lon = (east * Math.PI) / 180,
        lat = (north * Math.PI) / 180;
      return (
        tritonRadius *
        (radiusAlong(shape, Math.cos(lon) * Math.cos(lat), Math.sin(lon) * Math.cos(lat), Math.sin(lat)) - 1)
      );
    });
  }, [shape, line, site]);
  const length = line ? tritonSection(site, line, 100).lengthKm : 0;
  const floor = samples ? Math.floor(Math.min(...samples) / 100) * 100 : 0;
  const ceiling = samples ? Math.max(floor + 100, Math.ceil(Math.max(...samples) / 100) * 100) : 100;
  const ordinate = (z: number) => 52 - (48 * (z - floor)) / (ceiling - floor);
  return (
    <div className="impact-profile">
      <div className="exo-rail">
        {(['a', 'b'] as const).map((key) => (
          <button
            type="button"
            key={key}
            aria-pressed={line === key}
            onClick={() => place({ ...visit, section: line === key ? undefined : { line: key, progress } })}
          >
            Coupe {key.toUpperCase()}
          </button>
        ))}
      </div>
      {line && (
        <>
          <label>
            Parcourir la coupe {line.toUpperCase()}{' '}
            <input
              type="range"
              min={0}
              max={100}
              value={progress}
              {...scrub}
              onChange={(e) =>
                place({ ...visit, section: { line, progress: Number(e.currentTarget.value) } })
              }
            />
            <output>
              {Math.round((length * progress) / 100)} km sur {Math.round(length)} km
            </output>
          </label>
          {samples && (
            <figure>
              <svg
                viewBox="0 0 320 56"
                role="img"
                aria-label={`Coupe du relief, entre ${floor} et ${ceiling} mètres d’altitude`}
              >
                <polyline
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  points={samples.map((z, i) => `${3.2 * i},${ordinate(z).toFixed(1)}`).join(' ')}
                />
                <circle cx={3.2 * progress} cy={ordinate(samples[progress])} r={3} fill="currentColor" />
              </svg>
              <figcaption>
                Altitude du point visé : {Math.round(samples[progress])} m. L’altitude 0 correspond au rayon moyen de
                Triton.
              </figcaption>
            </figure>
          )}
        </>
      )}
    </div>
  );
}
