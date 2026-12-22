import { useId, useMemo } from 'react';
import {
  proximaAngularDiameter,
  proximaFlux,
  proximaHost,
  proximaIds,
  proximaName,
  proximaPlanets,
  proximaRV,
  type ProximaId,
} from '@/engines/cosmos/physics/proxima';
import { dateAtPlanetariumDay, planetariumDays } from '@/engines/cosmos/labs/planetarium';
import type { ProximaView } from '@/engines/cosmos/renderer/proximaSystem';
const format = (n: number, d = 2) => n.toLocaleString('fr-FR', { maximumFractionDigits: d });
export function ProximaPanel({
  id,
  day,
  view,
  playing,
  limbElevation,
  changeElevation,
  visit,
  seek,
  play,
}: {
  id: ProximaId;
  day: number;
  view: ProximaView | null;
  playing: boolean;
  limbElevation: number;
  changeElevation: (elevation: number) => void;
  visit: (id: ProximaId, view: ProximaView) => void;
  seek: (day: number) => void;
  play: () => void;
}) {
  const title = useId(),
    planet = id === proximaHost ? null : proximaPlanets[id];
  const curve = useMemo(
    () =>
      Array.from(
        { length: 121 },
        (_, j) => j * 2 + ',' + (24 - 12 * proximaRV(day + 12 * (j / 120 - 0.5))),
      ).join(' '),
    [day],
  );
  return (
    <section className="exo-instruments proxima-panel" aria-label="Exploration de Proxima Centauri">
      <div className="exo-rail">
        <button
          type="button"
          aria-pressed={view === 'overview'}
          onClick={() => visit(proximaHost, 'overview')}
        >
          Les deux orbites
        </button>
        <button
          type="button"
          aria-pressed={id === proximaHost && view === 'globe'}
          onClick={() => visit(proximaHost, 'globe')}
        >
          Surface de Proxima
        </button>
        {proximaIds.map((p) => (
          <button type="button" key={p} aria-pressed={id === p} onClick={() => visit(p, 'globe')}>
            {proximaName(p)}
          </button>
        ))}
        {id !== proximaHost && (
          <button type="button" aria-pressed={view === 'horizon'} onClick={() => visit(id, 'horizon')}>
            Voir l’étoile à l’horizon
          </button>
        )}
      </div>
      {view === 'horizon' && (
        <label className="proxima-sunrise">
          Hauteur de l’étoile sur l’horizon
          <input
            type="range"
            min="3"
            max="25"
            step="1"
            value={limbElevation}
            onChange={(e) => changeElevation(Number(e.currentTarget.value))}
            aria-valuetext={limbElevation + ' degrés'}
          />
          <output>{limbElevation}°</output>
        </label>
      )}
      {planet && id !== proximaHost && (
        <p>
          Cette planète fait le tour de son étoile en {format(planet.period, 3)} jours. Elle reçoit{' '}
          {format(proximaFlux(id))} fois la lumière que la Terre reçoit du Soleil. Dans son ciel, l’étoile
          occupe {format(proximaAngularDiameter(id))}°. Le Soleil, vu de la Terre, occupe 0,5°.
        </p>
      )}
      <div className="exo-rail">
        <button type="button" aria-pressed={playing} onClick={play}>
          {playing ? 'Mettre en pause' : 'Animer les orbites'}
        </button>
        <button type="button" disabled={day < 1} onClick={() => seek(day - 1)}>
          − 1 jour
        </button>
        <output>{dateAtPlanetariumDay(day)}</output>
        <button type="button" disabled={day + 1 > planetariumDays} onClick={() => seek(day + 1)}>
          + 1 jour
        </button>
      </div>
      <small>
        {view === 'horizon' ? 'Tu survoles la limite entre le jour et la nuit. ' : ''}Personne n’a encore vu ces
        planètes : leurs paysages et leurs tailles sont imaginés.
      </small>
      <details>
        <summary>Comment a-t-on détecté ces planètes ?</summary>
        <p>
          Les deux planètes attirent leur étoile et la font bouger un peu. Quand l’étoile s’éloigne de nous, sa
          lumière devient à peine plus rouge. Quand elle s’approche, à peine plus bleue. C’est ainsi qu’on
          mesure son va-et-vient. La courbe montre ce mouvement calculé sur douze jours, autour de la date
          choisie.
        </p>
        <svg viewBox="0 0 240 48" role="img" aria-labelledby={title}>
          <title id={title}>Vitesse à laquelle Proxima s’éloigne ou s’approche de nous, en mètres par seconde</title>
          <path d="M0 24h240 M120 0v48" stroke="#546676" fill="none" strokeDasharray="3 4" />
          <polyline points={curve} fill="none" stroke="#e2b37f" strokeWidth="1.6" />
          <circle cx="120" cy={24 - 12 * proximaRV(day)} r="3" fill="#ffe2ae" />
        </svg>
        <p>
          Vitesse à la date affichée : {format(proximaRV(day))} mètre par seconde. Si le nombre est négatif,
          l’étoile s’approche de nous. Sinon, elle s’éloigne.
        </p>
        <p>
          Ces mesures donnent la durée des orbites, leur taille et la masse minimale des planètes. Le reste est
          supposé. Les orbites sont dessinées rondes et inclinées de 47°. Les planètes sont aussi denses que la
          Terre et montrent toujours la même face à leur étoile. Leur relief est imaginé.{' '}
          <a href="https://arxiv.org/abs/2507.21751" target="_blank" rel="noreferrer">
            Mesures NIRPS et ESPRESSO
          </a>
        </p>
        <p>
          Selon une mesure récente, le rayon de l’étoile vaut 0,162 fois celui du Soleil. Sa surface est à
          2 833 K, soit environ 2 560 °C. Ses taches sont imaginées : elles rappellent que cette étoile est
          très agitée.{' '}
          <a href="https://arxiv.org/abs/2610.33373" target="_blank" rel="noreferrer">
            Mesure du diamètre de l’étoile
          </a>
        </p>
      </details>
    </section>
  );
}
