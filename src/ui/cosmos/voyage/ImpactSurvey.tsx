import { useEffect, useMemo, useState } from 'react';
import { SurveyTime, surveyTenths } from './SurveyTime';
import { planetariumDays } from '@/engines/cosmos/labs/planetarium';
import {
  impactLookout,
  impactName,
  impactSites,
  type ImpactMoon,
  type ImpactVisit,
} from '@/engines/cosmos/renderer/impactSites';
import { impactTransect, selectedImpact, impactLookoutEpoch } from '@/engines/cosmos/renderer/impactFlight';
import { jovianDaylight, jovianSiteSky } from '@/engines/cosmos/renderer/jovianSurfaceFlight';
import { getSolarSlopes, observeSolarSlopes } from '@/engines/cosmos/renderer/solarTerrain';

export function ImpactSurvey({
  body,
  visit,
  day,
  place,
  tour,
  setTour,
  toggleIceDetail,
  scrubEvents,
}: {
  tour: 'orbit' | 'profile' | null;
  setTour: (path: 'orbit' | 'profile' | null) => void;
  toggleIceDetail: () => void;
  body: ImpactMoon;
  visit: ImpactVisit;
  day: number;
  place: (visit: ImpactVisit, epoch?: number) => void;
  scrubEvents: React.InputHTMLAttributes<HTMLInputElement>;
}) {
  const lookout = impactLookout(body);
  const panorama = visit.view === 'jupiter';
  const site = selectedImpact(body, visit),
    name = impactName(body);
  const [survey, setSurvey] = useState(() => getSolarSlopes(body));
  useEffect(() => {
    setSurvey(getSolarSlopes(body));
    return observeSolarSlopes(body, setSurvey);
  }, [body]);
  // A collapsed transect used to resample 193 heights and rebuild
  // its SVG path for every pointer event, even with no visible chart.
  const [profileOpen, setProfileOpen] = useState(false);
  const canProfile = survey?.id === body && !!survey.shape && visit.view !== 'globe' && !panorama;
  const profile = useMemo(
    () => (profileOpen && canProfile ? impactTransect(body, site, visit.bearing) : []),
    [body, site, visit.bearing, canProfile, profileOpen, survey],
  );
  const { heights, lo, hi, path } = useMemo(() => {
    const heights = profile.flatMap((p) => (p.height === null ? [] : [p.height])),
      lo = Math.min(...heights),
      hi = Math.max(...heights);
    let pen = false;
    const path = profile
      .map((p, i) => {
        if (p.height === null) {
          pen = false;
          return '';
        }
        const op = pen ? 'L' : 'M';
        pen = true;
        return (
          op +
          (8 + (384 * i) / (profile.length - 1)).toFixed(1) +
          ' ' +
          (84 - (76 * (p.height - lo)) / Math.max(1, hi - lo)).toFixed(1)
        );
      })
      .join(' ');
    return { heights, lo, hi, path };
  }, [profile]);
  const km = ((visit.offset ?? 0) * site.diameter) / 100;
  const cursor = profile[Math.round((km / (site.diameter * 1.06) + 0.5) * (profile.length - 1))];
  const x = 8 + 384 * (km / (site.diameter * 1.06) + 0.5);
  const sky = useMemo(
    () => (visit.view === 'globe' ? null : jovianSiteSky(body, day, site)),
    [body, day, site, visit.view],
  );
  const locate = (id: string, view: 'basin' | 'ground') => {
    const next = impactSites(body).find((s) => s.id === id)!;
    const now =
      panorama || visit.view === 'globe' || visit.site !== id ? jovianDaylight(body, day, next) : day;
    place(
      {
        ...visit,
        view,
        site: id,
        offset: visit.site === id ? visit.offset : 0,
      },
      now,
    );
  };
  const integer = (n: number) => Math.round(n).toLocaleString('fr-FR');
  return (
    <section className="exo-instruments" aria-label={'Exploration de ' + name}>
      <h3>{name}</h3>
      <label className="exo-rail">
        Site d’impact{' '}
        <select value={site.id} onChange={(e) => locate(e.currentTarget.value, 'basin')}>
          {impactSites(body).map((s) => (
            <option key={s.id} value={s.id}>
              {s.name} · {s.diameter} km
            </option>
          ))}
        </select>
      </label>
      <div className="exo-rail">
        <button
          type="button"
          aria-pressed={visit.view === 'globe'}
          onClick={() => place({ ...visit, view: 'globe' })}
        >
          Globe
        </button>
        <button
          type="button"
          aria-pressed={visit.view === 'basin'}
          onClick={() => locate(site.id, 'basin')}
        >
          Voir tout le site
        </button>
        <button
          type="button"
          aria-pressed={visit.view === 'ground'}
          onClick={() => locate(site.id, 'ground')}
        >
          Descendre vers le centre
        </button>
        <button
          type="button"
          aria-pressed={panorama}
          onClick={() =>
            place(
              {
                measuredOnly: visit.measuredOnly,
                site: lookout.id,
                view: 'jupiter',
                altitude: 2,
                bearing: 90,
                offset: 0,
              },
              impactLookoutEpoch(body, day),
            )
          }
        >
          Jupiter depuis {lookout.name}
        </button>
      </div>
      {visit.view !== 'globe' && (
        <>
          {panorama && sky ? (
            <p>
              {body === 'ganymede' ? 'Près de l’horizon' : 'Presque au-dessus de ta tête'}, Jupiter occupe{' '}
              {surveyTenths(sky.diameter)}° dans le ciel. La Lune, vue de la Terre, occupe 0,5°. Le centre de
              Jupiter est à {surveyTenths(sky.jupiter)}° au-dessus de l’horizon.
            </p>
          ) : (
            <>
              <p>
                {site.name} s’étend sur {site.diameter} km.{' '}
                {site.form === 'fosse'
                  ? 'Une fosse occupe son centre.'
                  : site.form === 'dôme'
                    ? 'Un dôme se dresse au centre de cet impact.'
                    : 'La glace a conservé des traces de cet impact ancien.'}
              </p>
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
                    <button type="button" onClick={() => setTour('profile')}>
                      Survoler la coupe
                    </button>
                  </>
                )}
              </div>
              {visit.view === 'ground' && (
                <label className="exo-rail">
                  Altitude au-dessus du relief
                  <input
                    type="range"
                    min=".2"
                    max="30"
                    step=".1"
                    value={visit.altitude}
                    {...scrubEvents}
                    onChange={(e) => place({ ...visit, altitude: e.currentTarget.valueAsNumber })}
                  />
                  <output>{visit.altitude.toLocaleString('fr-FR')} km</output>
                </label>
              )}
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
                <output>{Math.round(visit.bearing)}°</output>
              </label>
              <div className="exo-rail">
                <button
                  type="button"
                  onClick={() => place(visit, jovianDaylight(body, day, site, false, 'est'))}
                >
                  Soleil à l’est
                </button>
                <button
                  type="button"
                  onClick={() => place(visit, jovianDaylight(body, day, site, false, 'ouest'))}
                >
                  Soleil à l’ouest
                </button>
              </div>
            </>
          )}
          <div className="exo-rail">
            <button type="button" aria-pressed={!visit.measuredOnly} onClick={toggleIceDetail}>
              Détails fins simulés
            </button>
          </div>
          <div className="exo-rail">
            <button disabled={day < 0.25} onClick={() => place(visit, day - 0.25)}>
              −6 h
            </button>
            <SurveyTime day={day} />
            <button disabled={day > planetariumDays - 0.25} onClick={() => place(visit, day + 0.25)}>
              +6 h
            </button>
          </div>
          {sky && (
            <p>
              Le Soleil est à {integer(Math.abs(sky.sun))}° {sky.sun >= 0 ? 'au-dessus de' : 'sous'} l’horizon.
              {sky.eclipse ? ' Jupiter le cache : c’est une éclipse.' : ''}
            </p>
          )}
          {canProfile && (
            <details open={profileOpen} onToggle={(event) => setProfileOpen(event.currentTarget.open)}>
              <summary>Coupe du cratère</summary>
              {profileOpen &&
                (heights.length > 1 ? (
                  <>
                    <figure className="impact-profile">
                      <svg
                        viewBox="0 0 400 92"
                        role="img"
                        aria-label={'Coupe de ' + site.name + ' dans la direction ' + visit.bearing + ' degrés'}
                      >
                        <path d={path} fill="none" stroke="currentColor" strokeWidth="2" />
                        {visit.view === 'ground' && (
                          <line x1={x} x2={x} y1="4" y2="88" stroke="currentColor" strokeDasharray="3 3" />
                        )}
                      </svg>
                      <figcaption>
                        Cette coupe mesure {integer(site.diameter * 1.06)} km de long. Il y a {integer(hi - lo)} m
                        entre son point le plus bas et son point le plus haut. Là où la ligne s’arrête, il
                        n’y a pas de mesure.
                      </figcaption>
                    </figure>
                    <label className="exo-rail">
                      Position sur la coupe{' '}
                      <input
                        type="range"
                        min="-50"
                        max="50"
                        step="1"
                        value={visit.offset ?? 0}
                        {...scrubEvents}
                        onChange={(e) =>
                          place({
                            ...visit,
                            view: 'ground',
                            offset: e.currentTarget.valueAsNumber,
                          })
                        }
                      />
                      <output>{surveyTenths(km)} km du centre</output>
                    </label>
                    {visit.view === 'ground' && (
                      <p>
                        {cursor?.height != null
                          ? 'Hauteur du terrain visé dans cette région : ' + integer(cursor.height) + ' m.'
                          : 'La hauteur n’a pas été mesurée à cet endroit.'}
                      </p>
                    )}
                  </>
                ) : (
                  <p>Il n’y a pas assez de mesures pour dessiner cette coupe. Essaie une autre direction.</p>
                ))}
            </details>
          )}
        </>
      )}
      <details>
        <summary>Origine des mesures</summary>
        <p>
          Oliver White et Paul Schenk ont calculé le relief à partir des ombres et de photos prises sous
          plusieurs angles. Pour {site.name}, chaque point des photos détaillées représente {site.pixel} m.
          L’ordinateur comble les petits trous entre les mesures. Plus loin, le sol suit la forme générale de
          la lune.
        </p>
        <p>
          L’éclat du sol dépend de sa pente, de la place du Soleil et de la tienne. L’ordinateur utilise pour
          cela des valeurs moyennes. Désactive « Détails fins simulés » pour retirer le grain et les
          {body === 'ganymede' ? ' petits sillons ajoutés' : ' petites bosses ajoutés'} par l’ordinateur. Les
          altitudes et la coupe du cratère ne changent pas.
        </p>
        <p>
          {body === 'ganymede'
            ? 'Les zones claires et sombres du globe viennent des sondes Voyager, Galileo et Juno. Ses couleurs viennent de Voyager et de Galileo.'
            : 'Les zones claires et sombres viennent des sondes Voyager et Galileo. La couleur du globe est approximative.'}
        </p>
        <a href="https://doi.org/10.6084/m9.figshare.25199435">Voir les mesures de White et Schenk</a>{' '}
        · <a href="https://ntrs.nasa.gov/citations/19980019869">Diffusion de la lumière</a>
      </details>
    </section>
  );
}
