'use client';

import { useMemo, useState } from 'react';
import { norm3 } from '@/engines/cosmos/physics/ephemeris';
import { webbOrbitPoint, type WebbBody } from '@/engines/cosmos/physics/webb';
import {
  dateAtPlanetariumDay,
  planetariumDayAtDate,
  planetariumDays,
  planetariumEnd,
  planetariumStart,
  planetariumUtcMs,
} from '@/engines/cosmos/labs/planetarium';

const km = (num: number) => Math.round(num).toLocaleString('fr-FR') + ' km';
type WebbPreset = 'ensemble' | 'miroir' | 'bouclier' | 'membranes';

const projectOrbit = (p: ReturnType<typeof webbOrbitPoint>, side: boolean) => [
  160 + (side ? p.radialKm : -p.alongKm) / 6500,
  82 - p.northKm / 6500,
];

function HaloOrbit({ day, change }: { day: number; change: (day: number) => void }) {
  const [side, setSide] = useState(false);
  const track = useMemo(() => Array.from({ length: planetariumDays + 1 }, (_, d) => webbOrbitPoint(d)), []);
  const pos = webbOrbitPoint(day);
  const path = useMemo(
    () =>
      track
        .map(
          (p, i) =>
            (i ? 'L' : 'M') +
            projectOrbit(p, side)
              .map((n) => n.toFixed(2))
              .join(' '),
        )
        .join(' '),
    [track, side],
  );
  const [x, y] = projectOrbit(pos, side);
  return (
    <div className="webb-orbit">
      <svg
        viewBox="0 0 320 164"
        role="img"
        aria-label={'Trajectoire de Webb en 2026, ' + (side ? 'vue de côté' : 'vue depuis la Terre')}
      >
        <path d="M12 82H308M160 10V154" stroke="#31434e" strokeDasharray="2 5" />
        <path d={path} fill="none" stroke="#9dbdbd" strokeWidth="1.2" />
        <circle cx="160" cy="82" r="2.5" fill="#d7dde4" />
        <text x="165" y="96">
          L₂
        </text>
        <circle cx={x} cy={y} r="4" fill="#ffd783" stroke="#201b17" data-webb-orbit-day={day} />
        <text x={x + 7} y={y - 5}>
          Webb
        </text>
        <path d="M12 143v3h30.77v-3" stroke="#aebccc" fill="none" />
        <text x="12" y="158">
          200 000 km
        </text>
      </svg>
      <div className="exo-rail">
        <button type="button" aria-pressed={!side} onClick={() => setSide(false)}>
          Depuis la Terre
        </button>
        <button type="button" aria-pressed={side} onClick={() => setSide(true)}>
          Vue de côté
        </button>
      </div>
      <label>
        Parcourir l’orbite{' '}
        <input
          type="range"
          min={0}
          max={planetariumDays}
          step={1}
          value={Math.round(day)}
          aria-valuetext={dateAtPlanetariumDay(day)}
          onChange={(e) => change(Number(e.target.value))}
        />
      </label>
      <p>
        Le point L₂ est à environ 1,5 million de km de la Terre, du côté opposé au Soleil. Là, Webb accompagne
        la Terre autour du Soleil en dépensant très peu de carburant. Le point doré montre où il se trouve
        autour de L₂. La place de L₂ est estimée, comme si l’orbite de la Terre était parfaitement ronde.
      </p>
    </div>
  );
}
export function WebbPanel({
  probe,
  day,
  inspection,
  light,
  onLight,
  visit,
  live,
  now,
  date,
}: {
  probe: WebbBody;
  day: number;
  inspection: boolean;
  light: boolean;
  onLight: (v: boolean) => void;
  visit: (preset: WebbPreset) => void;
  live: boolean;
  now: () => void;
  date: (d: number) => void;
}) {
  const [mapOpen, setMapOpen] = useState(false);
  const today = (Date.now() - planetariumUtcMs(0)) / 86400000;
  const distanceKm = norm3(probe.geocentricM) / 1000;
  return (
    <section className="exo-instruments voyager-panel" aria-label="Télescope James-Webb">
      <div className="exo-rail">
        <button type="button" onClick={() => visit('ensemble')}>
          Tout le télescope
        </button>
        <button type="button" onClick={() => visit('miroir')}>
          Grand miroir
        </button>
        <button type="button" onClick={() => visit('membranes')}>
          Couches du pare-soleil
        </button>
        <button type="button" onClick={() => visit('bouclier')}>
          Côté chaud du pare-soleil
        </button>
        <label>
          <input type="checkbox" checked={light} onChange={(e) => onLight(e.target.checked)} /> Éclairer
          le télescope
        </label>
      </div>
      {inspection && (
        <small>
          Glisse pour tourner autour de Webb. Décoche « Éclairer le télescope » pour voir l’ombre du pare-soleil.
        </small>
      )}
      <div className="exo-rail exo-date">
        <label>
          Date{' '}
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
          <dd data-webb-earth-km={distanceKm}>{km(distanceKm)}</dd>
        </div>
        <div>
          <dt>Distance du point L₂</dt>
          <dd>{km(webbOrbitPoint(day).distanceL2Km)}</dd>
        </div>
      </dl>
      <details onToggle={(e) => setMapOpen(e.currentTarget.open)}>
        <summary>Où est Webb ? Voir son orbite autour du point L₂</summary>
        {mapOpen && <HaloOrbit day={day} change={date} />}
      </details>
      <details>
        <summary>Miroirs, lumière et trajectoire</summary>
        <p>
          Les 18 morceaux dorés forment un miroir de 6,5 m de large. Le pare-soleil a cinq couches. Il garde au
          froid les instruments, qui captent la lumière infrarouge. Pour la visite, le miroir est tourné à 90°
          du Soleil. « Éclairer le télescope » ajoute deux lampes imaginaires du côté froid.
        </p>
        <p>
          La position vient des calculs du JPL, un centre de la NASA, pour toute l’année 2026. En vrai, Webb
          change souvent de direction pour observer des astres différents.{' '}
          <a href="https://ssd.jpl.nasa.gov/horizons/">JPL Horizons</a> ·{' '}
          <a href="https://science.nasa.gov/mission/webb/webbs-sunshield/">Pare-soleil</a> ·{' '}
          <a href="https://science.nasa.gov/3d-resources/james-webb-space-telescope-a/">Modèle 3D de la NASA (Goddard)</a>
        </p>
      </details>
    </section>
  );
}
