'use client';

import { useMemo } from 'react';
import { AU_METERS, SOLAR_NOMINAL_LUMINOSITY_W } from '@/engines/cosmos/physics/constants';
import { norm3, sub3 } from '@/engines/cosmos/physics/ephemeris';
import {
  downlinkSeconds,
  voyagerIds,
  voyagerName,
  type VoyagerBody,
  type VoyagerId,
} from '@/engines/cosmos/physics/voyager';
import {
  dateAtPlanetariumDay,
  planetariumDays,
  planetariumDayAtDate,
  planetariumEnd,
  planetariumStart,
  planetariumUtcMs,
} from '@/engines/cosmos/labs/planetarium';
import type { ProbeView } from '@/engines/cosmos/renderer/voyagerView';
import type { Vec3 } from '@/engines/cosmos/types';

export function VoyagerPanel({
  inspection,
  probe,
  earth,
  day,
  live,
  visit,
  date,
  now,
}: {
  inspection: boolean;
  probe: VoyagerBody;
  earth: Vec3;
  day: number;
  live: boolean;
  visit: (id: VoyagerId, preset: ProbeView) => void;
  date: (d: number) => void;
  now: () => void;
}) {
  const seconds = useMemo(() => downlinkSeconds(probe, earth), [probe, earth]);
  const minutes = Math.round(seconds / 60);
  const df = (n: number, places = 2) => n.toLocaleString('fr-FR', { maximumFractionDigits: places });
  const flux = SOLAR_NOMINAL_LUMINOSITY_W / (4 * Math.PI * (norm3(probe.position) * AU_METERS) ** 2);
  const today = (Date.now() - planetariumUtcMs(0)) / 86400000;
  return (
    <section className="exo-instruments voyager-panel" aria-label="Suivi des sondes Voyager">
      <div className="exo-rail">
        <label>
          Sonde{' '}
          <select value={probe.id} onChange={(e) => visit(e.target.value as VoyagerId, 'ensemble')}>
            {voyagerIds.map((id) => (
              <option key={id} value={id}>
                {voyagerName(id)}
              </option>
            ))}
          </select>
        </label>
        <button type="button" onClick={() => visit(probe.id, 'ensemble')}>
          Vue d’ensemble de la sonde
        </button>
        <button type="button" onClick={() => visit(probe.id, 'antenne')}>
          Antenne
        </button>
        <button type="button" onClick={() => visit(probe.id, 'bras')}>
          Grand bras de mesure
        </button>
      </div>
      {inspection && <small>Glisse sur la vue ou utilise les flèches pour tourner autour de la sonde.</small>}
      <div className="exo-rail exo-date">
        <label>
          Date sur Terre{' '}
          <input
            type="date"
            min={planetariumStart}
            max={planetariumEnd}
            value={dateAtPlanetariumDay(day)}
            onChange={(e) => {
              const d = planetariumDayAtDate(e.target.value);
              if (d !== null) date(d);
            }}
          />
        </label>
        <button
          type="button"
          aria-pressed={live}
          disabled={today < 0 || today > planetariumDays}
          onClick={now}
        >
          {live ? 'Arrêter le suivi' : 'Suivre à l’heure actuelle'}
        </button>
      </div>
      <dl className="voyager-readings">
        <div>
          <dt>Distance de la Terre</dt>
          <dd data-range-au={norm3(sub3(probe.position, earth))}>
            {df(norm3(sub3(probe.position, earth)) * 0.1495978707, 2)} milliards de km
          </dd>
        </div>
        <div>
          <dt>Temps mis par son signal</dt>
          <dd data-light-seconds={seconds}>
            {Math.floor(minutes / 60)} h {String(minutes % 60).padStart(2, '0')} min
          </dd>
        </div>
        <div>
          <dt>Vitesse autour du Soleil</dt>
          <dd>{df(norm3(probe.velocity) / 1000)} km/s</dd>
        </div>
      </dl>
      <details>
        <summary>Comment suit-on cette sonde ?</summary>
        <p>
          La position vient des prévisions du JPL, un centre de la NASA. La sonde est à{' '}
          {df(norm3(sub3(probe.position, earth)), 3)} UA de la Terre. 1 UA est la distance moyenne entre la
          Terre et le Soleil, environ 150 millions de km. Le temps du signal tient compte du chemin que fait la
          sonde pendant que son message voyage jusqu’à nous.
        </p>
        <p>
          L’antenne, large de 3,7 m, vise la Terre. Le grand bras éloigne du reste de la sonde les appareils qui
          mesurent le magnétisme. L’angle de la sonde autour de son antenne est choisi pour l’image.
        </p>
        <p>
          Si loin du Soleil, un carré de 1 m de côté reçoit seulement {df(flux, 3)} watt de lumière. Près de la
          Terre, il en reçoit environ 1 361. L’image est éclaircie pour que tu voies la sonde. <a href="https://ssd.jpl.nasa.gov/horizons/">JPL Horizons</a> ·{' '}
          <a href="https://science.nasa.gov/resource/voyager-3d-model/">Modèle 3D de la NASA</a>
        </p>
      </details>
    </section>
  );
}
