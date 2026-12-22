'use client';

import { useMemo } from 'react';
import {
  dateAtPlanetariumDay,
  planetariumDayAtDate,
  planetariumDays,
  planetariumEnd,
  planetariumStart,
  planetariumUtcMs,
} from '@/engines/cosmos/labs/planetarium';
import {
  hostId,
  insolation,
  isExoplanet,
  planetIds,
  solution,
  transitLoss,
  trappistName,
  type Exoplanet,
  type TrappistId,
} from '@/engines/cosmos/physics/trappist';

const number = (v: number, digits = 2) => v.toLocaleString('fr-FR', { maximumFractionDigits: digits });
const span = 100;
export function TrappistPanel({
  id,
  day,
  center,
  visit,
  observe,
  seek,
  hideInstruments,
  overview,
  playing,
  changeDay,
  toggleTime,
}: {
  id: TrappistId;
  day: number;
  center: number | null;
  visit: (id: TrappistId, viewpoint?: 'overview' | 'surface') => void;
  overview: boolean;
  playing: boolean;
  changeDay: (day: number) => void;
  toggleTime: () => void;
  hideInstruments: () => void;
  observe: (id: Exoplanet) => void;
  seek: (day: number) => void;
}) {
  const planet = isExoplanet(id) ? id : null;
  const record = planet ? solution(planet) : null;
  const curve = useMemo(
    () =>
      !planet || center === null
        ? null
        : Array.from({ length: 161 }, (_, i) => {
            const minute = span * ((2 * i) / 160 - 1);
            return transitLoss(planet, center + minute / 1440);
          }),
    [planet, center],
  );
  const offset = center === null ? 0 : Math.round((day - center) * 1440);
  const limit = Math.max(0.001, ...(curve ?? [])) * 1.24;
  return (
    <section className="exo-instruments" aria-label="Exploration de TRAPPIST-1">
      <div className="exo-rail">
        <button type="button" onClick={() => visit(hostId)}>
          Vue des sept orbites
        </button>
        {id === hostId && (
          <button type="button" onClick={() => visit(hostId, 'surface')}>
            Voir l’étoile de près
          </button>
        )}
        <label>
          Visiter{' '}
          <select value={id} onChange={(e) => visit(e.target.value as TrappistId)}>
            <option value={hostId}>Système TRAPPIST-1</option>
            {planetIds.map((p) => (
              <option key={p} value={p}>
                {trappistName(p)}
              </option>
            ))}
          </select>
        </label>
        {planet && (
          <button type="button" onClick={() => visit(planet)}>
            Près de la surface
          </button>
        )}
        {center === null && (
          <button type="button" onClick={() => observe(planet ?? 'trappist-1-b')}>
            Observer un transit
          </button>
        )}
        {center !== null && (
          <button type="button" onClick={hideInstruments}>
            Masquer les instruments
          </button>
        )}
      </div>
      {overview && (
        <div className="exo-rail exo-date">
          <button
            type="button"
            aria-pressed={playing}
            disabled={day >= planetariumDays && !playing}
            onClick={toggleTime}
          >
            {playing ? 'Mettre en pause' : 'Animer les orbites'}
          </button>
          <label>
            Date{' '}
            <input
              type="date"
              min={planetariumStart}
              max={planetariumEnd}
              value={dateAtPlanetariumDay(day)}
              onChange={(e) => {
                const epoch = planetariumDayAtDate(e.target.value);
                if (epoch !== null) changeDay(epoch);
              }}
            />
          </label>
          <small>1 jour en 8 secondes</small>
        </div>
      )}
      {curve && center !== null && planet && (
        <div className="exo-transit">
          <div className="exo-lightcurve">
            <svg
              viewBox="0 0 320 48"
              preserveAspectRatio="none"
              role="img"
              aria-label={'Baisse de lumière pendant le transit de ' + trappistName(planet)}
            >
              <path d="M0 4H320" stroke="#52636d" strokeDasharray="3 4" fill="none" />
              <polyline
                points={curve.map((v, i) => 2 * i + ',' + (4 + (40 * v) / limit)).join(' ')}
                fill="none"
                stroke="#f3c08d"
                strokeWidth="2"
              />
              <line
                x1={160 * (1 + offset / span)}
                x2={160 * (1 + offset / span)}
                y1="0"
                y2="48"
                stroke="#cbeef1"
              />
            </svg>
            <output>
              Lumière masquée par {trappistName(planet)} <b>{number(100 * transitLoss(planet, day), 3)} %</b>
            </output>
          </div>
          <label>
            Parcourir le transit{' '}
            <input
              type="range"
              aria-label="Minutes autour du milieu du transit"
              min={Math.max(-span, Math.ceil(-center * 1440))}
              max={Math.min(span, Math.floor((planetariumDays - center) * 1440))}
              step="1"
              value={offset}
              onChange={(e) => seek(center + Number(e.target.value) / 1440)}
            />
            <output>
              {offset > 0 ? '+' : ''}
              {offset} min
            </output>
          </label>
          <small>
            Pendant un transit, la planète passe devant son étoile et cache un peu de sa lumière. Vu de la Terre, le
            milieu de ce transit est prévu le{' '}
            {new Date(planetariumUtcMs(center)).toLocaleString('fr-FR', {
              timeZone: 'UTC',
              dateStyle: 'short',
              timeStyle: 'medium',
            })}{' '}
            (heure UTC).
          </small>
        </div>
      )}
      <details>
        <summary>{record ? 'Ce qui est mesuré, ce qui est imaginé' : 'À propos de ce système'}</summary>
        <p>
          {record
            ? 'Son rayon vaut ' +
              number(record.radius, 3) +
              ' fois celui de la Terre, et sa masse ' +
              number(record.mass, 3) +
              ' fois celle de la Terre. Une orbite dure ' +
              number(record.period, 3) +
              ' jours. Cette planète reçoit ' +
              number(insolation(planet!)) +
              ' fois la lumière que la Terre reçoit du Soleil. Son sol rocheux est imaginé. On suppose qu’elle montre toujours la même face à son étoile.'
            : 'TRAPPIST-1 est une petite étoile rouge, bien moins chaude que le Soleil. Elle est à 40,54 années-lumière de nous. Sept planètes tournent autour d’elle. Dans « Vue des sept orbites », touche un repère pour rejoindre une planète.'}
        </p>
        <p>
          Les tailles et les distances sont à l’échelle. Les orbites sont dessinées rondes, avec leurs
          inclinaisons mesurées. On suppose qu’elles sont toutes tournées du même côté. Les dates des transits
          tiennent compte des petits écarts mesurés avec le télescope Webb. La courbe montre l’effet de la
          seule planète choisie. L’étoile y est un peu plus sombre au bord, comme le Soleil.{' '}
          <a href="https://exoplanetarchive.ipac.caltech.edu/overview/TRAPPIST-1">Archive NASA</a> ·{' '}
          <a href="https://arxiv.org/abs/2409.11620">Dates des transits</a>
        </p>
      </details>
    </section>
  );
}
