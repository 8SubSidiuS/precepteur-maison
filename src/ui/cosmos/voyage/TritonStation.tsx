import type { InputHTMLAttributes } from 'react';
import { planetariumDays } from '@/engines/cosmos/labs/planetarium';
import type { FlightWorld } from '@/engines/cosmos/renderer/planetFlight';
import { TritonSection } from './TritonSection';
import { isTritonLandmark, tritonNight, tritonSky, type TritonVisit } from '@/engines/cosmos/renderer/triton';
import type { Vec3 } from '@/engines/cosmos/types';

export function TritonStation({
  visit,
  day,
  world,
  eye,
  place,
  scrub,
}: {
  visit: TritonVisit;
  day: number;
  world: FlightWorld;
  eye: Vec3;
  place: (visit: TritonVisit, epoch?: number) => void;
  scrub: Pick<InputHTMLAttributes<HTMLInputElement>, 'onPointerDown' | 'onPointerUp' | 'onPointerCancel'>;
}) {
  const { view } = visit;
  if (isTritonLandmark(view))
    return (
      <>
        <div className="exo-rail" role="group" aria-label="Angle de vue">
          <button
            type="button"
            aria-pressed={!visit.vertical}
            onClick={() => place({ ...visit, vertical: false })}
          >
            Vue de biais
          </button>
          <button
            type="button"
            aria-pressed={!!visit.vertical}
            onClick={() => place({ ...visit, vertical: true })}
          >
            Vue du dessus
          </button>
        </div>
        <TritonSection site={view} visit={visit} place={place} scrub={scrub} />
        <div className="exo-rail">
          <button
            type="button"
            onClick={() => place({ ...visit, nightExposure: true }, tritonNight(day, view))}
          >
            Voir au clair de Neptune
          </button>
          <button
            type="button"
            aria-pressed={!!visit.nightExposure}
            onClick={() => place({ ...visit, nightExposure: !visit.nightExposure })}
          >
            Éclaircir le terrain ×256
          </button>
        </div>
        {visit.nightExposure && (
          <p>
            Le terrain est affiché 256 fois plus lumineux. La nuit, tu peux ainsi voir la faible lumière que
            Neptune renvoie vers la glace de Triton.
          </p>
        )}
        <details>
          <summary>La lumière de Neptune sur Triton</summary>
          <p>
            L’ordinateur estime la lumière renvoyée par Neptune d’après sa distance, ses couleurs et la part
            éclairée de son disque. Dans les creux, le relief peut cacher cette lumière.
          </p>
          <a href="https://doi.org/10.17189/2bp8-k793">Spectres de Neptune</a> ·{' '}
          <a href="https://www.nasa.gov/centers-and-facilities/jpl/proposed-nasa-mission-would-visit-neptunes-curious-moon-triton/">
            La lumière de la nuit sur Triton
          </a>
        </details>
      </>
    );
  if (view !== 'horizon') return null;
  const station = visit.station ?? Math.round(day * 1440);
  const hour = Math.round((day * 1440 - station) / 60);
  const sky = tritonSky(world, day, eye);
  const angle = (value: number) =>
    value.toLocaleString('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  return (
    <>
      <label>
        Heures depuis l’arrivée{' '}
        <input
          {...scrub}
          type="range"
          step="1"
          value={hour}
          min={Math.max(Math.min(-144, hour), Math.ceil(-station / 60))}
          max={Math.min(Math.max(144, hour), Math.floor((planetariumDays * 1440 - station) / 60))}
          onChange={(e) =>
            place({ ...visit, station }, (station + Number(e.currentTarget.value) * 60) / 1440)
          }
        />
        <output>{hour} h</output>
      </label>
      <button
        type="button"
        aria-pressed={!!visit.telescope}
        onClick={() => place({ ...visit, station, telescope: !visit.telescope })}
      >
        Télescope ×4
      </button>
      <p>
        Neptune occupe <strong>{angle(sky.diameter)}°</strong> dans le ciel. La Lune, vue de la Terre, occupe
        0,5°. <strong>{Math.round(100 * sky.litFraction)} %</strong> du disque de Neptune est éclairé.
      </p>
      <p>
        Hauteur au-dessus de l’horizon : {angle(sky.elevation)}° pour le centre de Neptune,{' '}
        {angle(sky.sunlight)}° pour le Soleil. Un nombre négatif veut dire « sous l’horizon ».
      </p>
      <details>
        <summary>Pourquoi Neptune reste-t-elle près de l’horizon ?</summary>
        <p>
          Triton montre toujours la même face à Neptune, comme la Lune à la Terre. Vue d’un même endroit, Neptune
          reste donc presque à la même place dans le ciel. Sa partie éclairée change pourtant avec les heures,
          comme les phases de la Lune. Les angles sont calculés pour l’heure affichée.
        </p>
        <a href="https://science.nasa.gov/neptune/moons/triton/">Triton et sa rotation</a> ·{' '}
        <a href="https://ssd.jpl.nasa.gov/sats/ephem/">Positions calculées par la NASA (JPL)</a>
      </details>
    </>
  );
}
