import { shepherdIds, shepherdNames } from '@/engines/cosmos/renderer/shepherdLight';
import {
  shepherdPassMinute,
  type EncounterVisit,
  type encounterFrame,
} from '@/engines/cosmos/renderer/uranusEncounter';

export function EpsilonSurvey({
  visit,
  ring,
  shepherdInfo,
  separationKm,
  change,
}: {
  visit: EncounterVisit;
  ring: NonNullable<ReturnType<typeof encounterFrame>['ring']>;
  separationKm?: number;
  shepherdInfo: ReturnType<typeof encounterFrame>['shepherdInfo'];
  change: (visit: EncounterVisit, moving?: boolean) => void;
}) {
  const moon = visit.shepherd;
  return (
    <section aria-label="Exploration d’Épsilon">
      <div className="exo-rail" role="group" aria-label="Lunes bergères">
        <button
          type="button"
          aria-pressed={!!visit.pair}
          onClick={() =>
            change({
              ...visit,
              pair: true,
              shepherd: undefined,
              bearing: 180,
              minute: shepherdPassMinute,
              zoom: 1,
            })
          }
        >
          Observer les deux lunes
        </button>
        {shepherdIds.map((id) => (
          <button
            key={id}
            type="button"
            aria-pressed={moon?.id === id}
            onClick={() =>
              change({
                ...visit,
                zoom: 1,
                pair: false,
                shepherd: { id, azimuth: id === 'cordelia' ? 20 : 326, elevation: 8, range: 108 },
              })
            }
          >
            Rejoindre {shepherdNames[id]}
          </button>
        ))}
      </div>
      {visit.pair && separationKm !== undefined ? (
        <>
          <p>
            Les centres des deux lunes sont distants de{' '}
            <strong>{Math.round(separationKm).toLocaleString('fr-FR')} km</strong>.
          </p>
          <div className="exo-rail" role="group" aria-label="Passage des lunes">
            <button
              type="button"
              disabled={visit.minute === 0}
              onClick={() => change({ ...visit, minute: Math.max(0, visit.minute - 60) })}
            >
              Une heure avant
            </button>
            <button type="button" onClick={() => change({ ...visit, minute: shepherdPassMinute })}>
              Au plus près · 11 h 31 UTC
            </button>
            <button
              type="button"
              disabled={visit.minute === 1439}
              onClick={() => change({ ...visit, minute: Math.min(1439, visit.minute + 60) })}
            >
              Une heure après
            </button>
          </div>
          <p id="epsilon-flight-help">
            Glisse de côté pour tourner autour des deux lunes et verticalement pour avancer ou reculer dans
            la journée. Les flèches permettent les mêmes mouvements au clavier.
          </p>
        </>
      ) : moon && shepherdInfo ? (
        <>
          <p>
            {shepherdNames[moon.id]} passe à{' '}
            <strong>{Math.round(shepherdInfo.edgeKm).toLocaleString('fr-FR')} km</strong> du bord{' '}
            {moon.id === 'cordelia' ? 'intérieur' : 'extérieur'} d’Épsilon, à cet endroit de l’anneau.
          </p>
          <label>
            Tourner autour de la lune{' '}
            <input
              type="range"
              min="0"
              max="359"
              value={moon.azimuth}
              onChange={(e) =>
                change({ ...visit, shepherd: { ...moon, azimuth: Number(e.currentTarget.value) } }, true)
              }
            />
            <output>{moon.azimuth}°</output>
          </label>
          <label>
            Inclinaison de la caméra{' '}
            <input
              type="range"
              min="-80"
              max="80"
              value={moon.elevation}
              onChange={(e) =>
                change({ ...visit, shepherd: { ...moon, elevation: Number(e.currentTarget.value) } }, true)
              }
            />
            <output>{moon.elevation}°</output>
          </label>
          <label>
            Distance au centre de la lune{' '}
            <input
              type="range"
              min="65"
              max="900"
              value={moon.range}
              onChange={(e) =>
                change({ ...visit, shepherd: { ...moon, range: Number(e.currentTarget.value) } }, true)
              }
            />
            <output>{moon.range} km</output>
          </label>
          <p id="epsilon-flight-help">
            Glisse pour tourner autour de la lune et pince pour t’en approcher. Au clavier, les flèches
            orientent la caméra et Page haut ou bas règle la distance.
          </p>
          <button
            type="button"
            onClick={() =>
              change({
                ...visit,
                shepherd: undefined,
                bearing: shepherdInfo.bearing,
                crossRing: 0,
                zoom: 1,
              })
            }
          >
            Revenir à l’anneau Épsilon
          </button>
        </>
      ) : (
        <>
          <div className="exo-rail">
            {(
              [
                [0, 'Au plus près d’Uranus'],
                [180, 'Au plus loin d’Uranus'],
              ] as const
            ).map(([angle, name]) => (
              <button
                type="button"
                key={name}
                aria-pressed={visit.bearing === angle}
                onClick={() => change({ ...visit, bearing: angle })}
              >
                {name}
              </button>
            ))}
            <button
              type="button"
              aria-pressed={!!visit.unlit}
              onClick={() => change({ ...visit, unlit: !visit.unlit })}
            >
              Voir la face sombre
            </button>
          </div>
          <div className="exo-rail" role="group" aria-label="Direction de la caméra">
            <button
              type="button"
              aria-pressed={!visit.alongRing}
              onClick={() => change({ ...visit, alongRing: false })}
            >
              Vers Uranus
            </button>
            <button
              type="button"
              aria-pressed={!!visit.alongRing}
              onClick={() => change({ ...visit, alongRing: true })}
            >
              Longer l’anneau de biais
            </button>
          </div>
          <p id="epsilon-flight-help">
            Glisse horizontalement pour longer l’anneau ou verticalement pour le traverser. Pince pour
            grossir la vue. Au clavier, utilise les flèches et Page haut ou bas.
          </p>
          <label>
            Avancer le long de l’anneau{' '}
            <input
              type="range"
              min="0"
              max="360"
              value={visit.bearing}
              onChange={(e) => change({ ...visit, bearing: Number(e.currentTarget.value) }, true)}
            />
            <output>{visit.bearing}°</output>
          </label>
          <p>
            Largeur de l’anneau ·{' '}
            <strong>{ring.width.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} km</strong>
          </p>
          <label>
            Traverser la largeur de l’anneau{' '}
            <input
              type="range"
              min="-60"
              max="60"
              value={visit.crossRing ?? 0}
              onChange={(e) => change({ ...visit, crossRing: Number(e.currentTarget.value) }, true)}
            />
            <output>{Math.round(ring.radius).toLocaleString('fr-FR')} km du centre d’Uranus</output>
          </label>
          <figure className="impact-profile">
            <svg
              viewBox="0 0 320 46"
              role="img"
              aria-label="Part de la lumière qui traverse l’anneau, du bord intérieur au bord extérieur"
            >
              <polyline
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                points={ring.profile.map((t, i) => `${32 + i * 4},${42 - 38 * t}`).join(' ')}
              />
              <circle
                cx={160 + (visit.crossRing ?? 0) * 2.56}
                cy={42 - 38 * ring.transmission}
                r="3"
                fill="currentColor"
              />
            </svg>
            <figcaption>
              Au point visé, {Math.round(ring.transmission * 100)} % de la lumière d’une étoile traverse
              l’anneau à la verticale.
            </figcaption>
          </figure>
        </>
      )}
    </section>
  );
}
