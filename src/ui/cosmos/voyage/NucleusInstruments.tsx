'use client';
import { useMemo } from 'react';
import {
  flareArrivals,
  flareOmega,
  flarePeakSeconds,
  horizonAu,
  horizonSeconds,
  nuclearClockLimit,
} from '@/engines/cosmos/physics/schwarzschild';
import { AU_METERS } from '@/engines/cosmos/physics/constants';
type Location = { radius: number; elevation: number; bearing: number };
export function NucleusInstruments({
  place,
  visit,
  aim,
  zoom,
  plasma,
  togglePlasma,
  bending,
  flare,
  setFlare,
  toggleBending,
  seconds,
  playing,
  seek,
  play,
  scrub,
}: {
  place: Location;
  visit: (r?: number, e?: number, a?: number) => void;
  aim: (angle: number, secondary: boolean) => void;
  zoom: number;
  plasma: boolean;
  togglePlasma: () => void;
  bending: boolean;
  flare: boolean;
  setFlare: (on: boolean) => void;
  toggleBending: () => void;
  seconds: number;
  playing: boolean;
  seek: (minutes: number) => void;
  play: () => void;
  scrub: (down: boolean) => void;
}) {
  const { radius: r, elevation: e, bearing: b } = place;
  const arrivals = useMemo(
    () => (flare && r <= 160 ? flareArrivals(r, e, b, bending) : null),
    [flare, r, e, b, bending],
  );
  function toggleFlare() {
    if (!flare) {
      const first = flareArrivals(r, e, b, bending).direct;
      seek((first ?? flarePeakSeconds) / 60);
    }
    setFlare(!flare);
  }
  const minutes = (s: number) => (s / 60).toLocaleString('fr-FR', { maximumFractionDigits: 1 });
  if (place.radius > 160)
    return (
      <button type="button" onClick={() => visit()}>
        Visiter le trou noir
      </button>
    );
  const radius = Math.round(place.radius * 10) / 10,
    elevation = Math.round(place.elevation),
    azimuth = Math.round(place.bearing);
  const drag = {
    onPointerDown: () => scrub(true),
    onPointerUp: () => scrub(false),
    onPointerCancel: () => scrub(false),
    onLostPointerCapture: () => scrub(false),
    onBlur: () => scrub(false),
  };
  return (
    <section className="exo-instruments galactic-crossing" aria-label="Sagittarius A*">
      <label>
        Distance au centre{' '}
        <input
          {...drag}
          type="range"
          min="4"
          max="90"
          step=".5"
          value={radius}
          onChange={(e) => visit(Number(e.currentTarget.value), elevation, azimuth)}
        />
        <output>{radius.toLocaleString('fr-FR')} fois le rayon du trou noir</output>
      </label>
      <div className="exo-rail">
        <label>
          Hauteur du regard{' '}
          <input
            {...drag}
            type="range"
            min="3"
            max="85"
            step="1"
            value={elevation}
            onChange={(e) => visit(radius, Number(e.currentTarget.value), azimuth)}
          />
          <output>{elevation}°</output>
        </label>
        <label>
          Tourner autour du centre{' '}
          <input
            {...drag}
            type="range"
            min="-180"
            max="180"
            step="1"
            value={azimuth}
            onChange={(e) => visit(radius, elevation, Number(e.currentTarget.value))}
          />
          <output>{azimuth}°</output>
        </label>
        <button type="button" aria-pressed={bending} onClick={toggleBending}>
          Déviation de la lumière
        </button>
        <button type="button" aria-pressed={plasma} onClick={togglePlasma}>
          Gaz lumineux
        </button>
      </div>
      <div className="exo-rail">
        <label>
          Temps écoulé{' '}
          <input
            disabled={!plasma}
            {...drag}
            type="range"
            min="0"
            max={nuclearClockLimit / 60}
            step="0.1"
            value={seconds / 60}
            onChange={(e) => seek(Number(e.currentTarget.value))}
          />
          <output>{minutes(seconds)} min</output>
        </label>
        <button disabled={!plasma} type="button" aria-pressed={playing} onClick={play}>
          {playing ? 'Arrêter le temps' : 'Animer le gaz (× 30)'}
        </button>
      </div>
      <div className="exo-rail">
        <button type="button" disabled={!plasma} aria-pressed={flare} onClick={toggleFlare}>
          Observer un éclat soudain
        </button>
      </div>
      {flare && plasma && arrivals && (
        <div className="nuclear-echo" role="group" aria-label="Arrivée de la lumière de l’éclat">
          <p>
            Une zone de gaz tourne autour du trou noir. Elle brille le plus fort à la 25ᵉ minute. Le reste du
            disque est assombri pour que tu la voies mieux.
          </p>
          <div className="exo-rail">
            {arrivals.direct === null ? (
              <span>Le trou noir cache l’image directe.</span>
            ) : (
              <button
                type="button"
                onClick={() => {
                  seek(arrivals.direct! / 60);
                  aim(arrivals.directAngle, false);
                }}
              >
                Image directe · {minutes(arrivals.direct)} min
              </button>
            )}
            {arrivals.echo !== null && (
              <button
                type="button"
                onClick={() => {
                  seek(arrivals.echo! / 60);
                  aim(arrivals.echoAngle!, true);
                }}
              >
                Écho lumineux · {minutes(arrivals.echo)} min
              </button>
            )}
            {zoom > 1 && (
              <button type="button" onClick={() => visit(r, e, b)}>
                Revoir le disque en entier
              </button>
            )}
          </div>
          {arrivals.direct !== null && arrivals.echo !== null && (
            <p>
              L’image directe vient presque tout droit vers toi. L’écho lumineux fait un détour par l’autre côté du trou
              noir : il arrive {minutes(arrivals.echo - arrivals.direct)} min plus tard.
            </p>
          )}
        </div>
      )}
      <details>
        <summary>D’où vient la lumière au-dessus du trou noir ?</summary>
        <p>
          Baisse « Hauteur du regard » pour regarder le disque de gaz par le côté. Une partie de la lumière partie
          de derrière le trou noir le contourne. Elle arrive au-dessus ou en dessous de son ombre. Appuie sur
          « Gaz lumineux » pour cacher le gaz. Appuie ensuite sur « Déviation de la lumière » pour la couper,
          puis la remettre. Quand les rayons se courbent, les étoiles derrière le trou noir changent de place
          et son ombre grandit.
        </p>
        <p>
          Le rayon de ce trou noir vaut{' '}
          {((horizonAu * AU_METERS) / 1e9).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} millions de
          kilomètres, pour une masse de 4,30 millions de Soleils. Les savants l’appellent le rayon de
          Schwarzschild.
        </p>
        <p>
          Le calcul suppose que le trou noir ne tourne pas et que ta caméra est immobile. Le
          disque de gaz, son orientation et les étoiles voisines sont simulés. L’horloge donne le temps qui
          passe loin du trou noir.
        </p>
        <p>
          Ce gaz très chaud, chargé d’électricité, s’appelle un plasma. Plus il brille, plus sa couleur est chaude. Il paraît plus
          brillant du côté où il vient vers toi. Pour chaque rayon de lumière, l’ordinateur remonte le temps
          jusqu’à son départ.
        </p>
        <p>
          L’instrument GRAVITY a observé de vrais éclats soudains, en infrarouge. Ils peuvent venir d’une zone
          lumineuse en orbite. Ici, cette zone tourne à quatre fois le rayon du trou noir, compté depuis son
          centre. Elle fait un tour en {Math.round((2 * Math.PI * horizonSeconds) / flareOmega / 60)} minutes.
          Sa forme, sa couleur et la durée de son éclat sont simulées.
        </p>
        <p>
          <a href="https://www.eso.org/public/news/eso2119/" target="_blank" rel="noreferrer">
            Masse mesurée par GRAVITY
          </a>{' '}
          ·{' '}
          <a href="https://arxiv.org/abs/2010.08735" target="_blank" rel="noreferrer">
            Calcul des trajets de la lumière
          </a>{' '}
          ·{' '}
          <a href="https://doi.org/10.1051/0004-6361/201834294" target="_blank" rel="noreferrer">
            Éclats mesurés par GRAVITY
          </a>
        </p>
      </details>
    </section>
  );
}
