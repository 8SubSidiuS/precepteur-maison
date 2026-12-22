import { useEffect, useMemo, useState } from 'react';
import { planetariumDays, planetariumUtcMs } from '@/engines/cosmos/labs/planetarium';
import {
  ioBlock,
  ioBlocks,
  ioElevation,
  ioRange,
  ioSite,
  ioSites,
  type IoVisit,
} from '@/engines/cosmos/renderer/ioFlight';
import { jovianDaylight, jovianSiteSky } from '@/engines/cosmos/renderer/jovianSurfaceFlight';
import { getSolarSlopes, observeSolarSlopes } from '@/engines/cosmos/renderer/solarTerrain';

const formats = [0, 1, 2].map(
  (maximumFractionDigits) => new Intl.NumberFormat('fr-FR', { maximumFractionDigits }),
);
const number = (n: number, digits = 0) => formats[digits].format(n);
const clock = new Intl.DateTimeFormat('fr-FR', {
  timeZone: 'UTC',
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
});
export function IoSurvey({
  visit,
  day,
  place,
  scrubEvents,
  tour,
  setTour,
}: {
  tour: 'orbit' | 'profile' | null;
  setTour: (path: 'orbit' | 'profile' | null) => void;
  visit: IoVisit;
  day: number;
  place: (visit: IoVisit, epoch?: number) => void;
  scrubEvents: React.InputHTMLAttributes<HTMLInputElement>;
}) {
  const [survey, setSurvey] = useState(() => getSolarSlopes('io'));
  useEffect(() => {
    setSurvey(getSolarSlopes('io'));
    return observeSolarSlopes('io', setSurvey);
  }, []);
  const site = ioSite(visit),
    block = ioBlock(visit),
    point = block ?? site;
  const sky = useMemo(() => jovianSiteSky('io', day, point), [day, point, survey]);
  const elevation = useMemo(() => (survey ? ioElevation(point) : null), [survey, point]);
  const instant = useMemo(() => new Date(planetariumUtcMs(day)), [day]);
  const heightKm = visit.altitude + Math.max(0, elevation ?? 0) / 1000;
  const horizonDip = (Math.acos(1821.49 / (1821.49 + heightKm)) * 180) / Math.PI;
  const select = (id: string, view: 'region' | 'ground') => {
    const next = ioSites.find((s) => s.id === id)!;
    const date = visit.view === 'globe' || site.id !== id ? jovianDaylight('io', day, next) : day;
    place(
      {
        ...visit,
        site: id,
        view,
        bearing: site.id !== id ? next.bearing : visit.bearing,
        block: undefined,
        rangeKm: undefined,
      },
      date,
    );
  };
  return (
    <section className="exo-instruments" aria-label="Exploration d’Io">
      <h3>Io</h3>
      <button
        type="button"
        onClick={() => {
          // An automatic tour only syncs its URL at rest. Save the current
          // position before opening the historical plume observation.
          if (tour) place(visit);
          const url = new URL(location.href);
          url.searchParams.set('pilotage', 'tvashtar');
          url.searchParams.set('retour-tvashtar', 'io');
          history.replaceState(null, '', url);
        }}
      >
        Voir l’éruption de Tvashtar
      </button>
      <label className="exo-rail">
        Lieu à explorer{' '}
        <select value={site.id} onChange={(e) => select(e.currentTarget.value, 'region')}>
          {ioSites.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </label>
      <div className="exo-rail">
        <button
          aria-pressed={visit.view === 'globe'}
          onClick={() =>
            place({
              ...visit,
              view: 'globe',
              block: undefined,
              rangeKm: undefined,
            })
          }
        >
          Globe
        </button>
        <button aria-pressed={visit.view === 'region'} onClick={() => select(site.id, 'region')}>
          Voir la région
        </button>
        <button aria-pressed={visit.view === 'ground'} onClick={() => select(site.id, 'ground')}>
          Survoler le terrain
        </button>
        <button
          aria-pressed={visit.view === 'jupiter'}
          disabled={sky.jupiter + sky.diameter / 2 < -horizonDip}
          onClick={() =>
            place(
              {
                ...visit,
                view: 'jupiter',
                block: undefined,
                rangeKm: undefined,
              },
              jovianDaylight('io', day, site, true),
            )
          }
        >
          Observer Jupiter
        </button>
      </div>
      {visit.view !== 'globe' && (
        <>
          <p>{site.text}</p>
          {visit.view === 'ground' && (
            <div className="exo-rail">
              {tour ? (
                <button type="button" onClick={() => setTour(null)}>
                  Arrêter le survol
                </button>
              ) : (
                <>
                  <button type="button" onClick={() => setTour('orbit')}>
                    Faire le tour du site
                  </button>
                  {!block && (
                    <button type="button" onClick={() => setTour('profile')}>
                      Approcher du relief
                    </button>
                  )}
                </>
              )}
            </div>
          )}
          {site.id === 'tvashtar' && (
            <p>
              Galileo a mesuré des différences de hauteur entre les reliefs. L’altitude exacte n’est pas connue.
              Pour revoir l’éruption de 2007, appuie sur « Voir l’éruption de Tvashtar ».
            </p>
          )}
          {site.id === 'cocytus' && (
            <>
              <label className="exo-rail">
                Blocs mesurés par Juno{' '}
                <select
                  value={visit.block ?? ''}
                  onChange={(e) => {
                    const id = Number(e.currentTarget.value);
                    if (!id) {
                      select('cocytus', 'region');
                      return;
                    }
                    place({
                      ...visit,
                      view: 'ground',
                      block: id,
                      altitude: 0.4,
                      rangeKm: undefined,
                    });
                  }}
                >
                  <option value="">Plateau entier</option>
                  {ioBlocks.map((b) => (
                    <option key={b.id} value={b.id}>
                      Bloc {b.id} · {number(b.height)} m
                    </option>
                  ))}
                </select>
              </label>
              {block && (
                <p>
                  Le bloc {block.id} mesure environ {number(block.length, 1)} km de long et{' '}
                  {number(block.width, 1)} km de large. Son ombre indique une hauteur de{' '}
                  {number(block.height)} m.
                  {block.uncertain && ' Cette mesure est incertaine.'}
                  {!block.matched &&
                    ' Sa forme exacte est incertaine. Le repère montre l’endroit où il a été vu.'}
                </p>
              )}
            </>
          )}
          {(visit.view === 'ground' || visit.view === 'jupiter') && (
            <label className="exo-rail">
              Altitude au-dessus du relief{' '}
              <input
                type="range"
                min=".2"
                max="40"
                step=".1"
                value={visit.altitude}
                {...scrubEvents}
                onChange={(e) => place({ ...visit, altitude: e.currentTarget.valueAsNumber })}
              />
              <output>{number(visit.altitude, 1)} km</output>
            </label>
          )}
          {visit.view === 'ground' && (
            <label className="exo-rail">
              Distance au repère{' '}
              <input
                type="range"
                min=".4"
                max="420"
                step=".01"
                value={ioRange(visit)}
                {...scrubEvents}
                onChange={(e) => place({ ...visit, rangeKm: e.currentTarget.valueAsNumber })}
              />
              <output>{number(ioRange(visit), 2)} km</output>
            </label>
          )}
          {visit.view !== 'jupiter' && (
            <label className="exo-rail">
              Direction (0° : nord){' '}
              <input
                type="range"
                min="0"
                max="360"
                step=".1"
                value={visit.bearing}
                {...scrubEvents}
                onChange={(e) => place({ ...visit, bearing: e.currentTarget.valueAsNumber })}
              />
              <output>{number(visit.bearing, 1)}°</output>
            </label>
          )}
          {visit.view === 'ground' && (
            <button
              onClick={() =>
                place({
                  ...visit,
                  bearing: Math.round((sky.azimuth + 180) % 360),
                })
              }
            >
              Voir le versant éclairé
            </button>
          )}
          {visit.view === 'jupiter' && (
            <p>
              Depuis {site.name}, Jupiter occupe {number(sky.diameter, 1)}° dans le ciel. La Lune, vue de la
              Terre, occupe 0,5°. Le sol d’Io cache la partie de Jupiter située sous l’horizon.
            </p>
          )}
          {visit.view !== 'jupiter' && (
            <div className="exo-rail">
              {(['est', 'ouest'] as const).map((side) => (
                <button
                  type="button"
                  key={side}
                  onClick={() => place(visit, jovianDaylight('io', day, point, false, side))}
                >
                  Soleil à l’{side}
                </button>
              ))}
            </div>
          )}
          <div className="exo-rail">
            <button disabled={day < 1 / 24} onClick={() => place(visit, day - 1 / 24)}>
              −1 h
            </button>
            <time dateTime={instant.toISOString()}>{clock.format(instant)} UTC</time>
            <button disabled={day > planetariumDays - 1 / 24} onClick={() => place(visit, day + 1 / 24)}>
              +1 h
            </button>
          </div>
          <p>
            Hauteur du Soleil au-dessus de l’horizon : {number(sky.sun, 1)}°.{' '}
            {sky.eclipse
              ? 'Jupiter cache le Soleil : c’est une éclipse.'
              : sky.jupiter > 0
                ? 'Jupiter apparaît à ' + number(sky.jupiter, 1) + '° au-dessus de l’horizon.'
                : ''}
          </p>
          {survey && site.id !== 'tvashtar' && (
            <p>
              {elevation === null
                ? 'La hauteur n’a pas été mesurée à cet endroit.'
                : 'Altitude du point visé : ' +
                  number(elevation) +
                  ' m. L’altitude 0 correspond à la forme générale d’Io.'}
            </p>
          )}
        </>
      )}
      <details>
        <summary>Origine du relief et des couleurs</summary>
        <p>
          Les sondes Voyager et Galileo ont photographié Io sous plusieurs angles. Oliver White et ses collègues
          en ont tiré les hauteurs. Là où elles manquent, le sol suit la forme générale d’Io, un peu allongée.
        </p>
        <p>
          Les couleurs sont approximatives. Elles viennent de photos prises à travers trois filtres : violet,
          vert et infrarouge. Sur le plateau de Cocytus, la taille des blocs vient des contours et des ombres
          vus par la sonde Juno. La pente de leurs côtés et l’altitude exacte du plateau sont approximatives.
        </p>
        <a href="https://doi.org/10.1002/2013JE004591">Relief d’Io mesuré sur les photos</a>
        {' · '}
        <a href="https://data.caltech.edu/records/ceafe-f5g91">Mesures de Juno à Cocytus</a>
        <p>
          À Tohil, Culann, Chaac et Camaxtli, les zones claires et sombres viennent des photos de Galileo. À
          Tvashtar, chaque point des photos représente 185 m, et le relief a un point tous les 900 m. Le grain
          plus fin est simulé.
        </p>
        <a href="https://rgcps.asu.edu/gis_data/">Atlas géologique d’Io</a>
        {' · '}
        <a href="https://astrogeology.usgs.gov/search/map/io_galileo_ssi_tvashtar_paterae_dem_and_orthoimages_900m">
          Relevé de Tvashtar
        </a>
      </details>
    </section>
  );
}
