'use client';
import {
  s2AdvanceArcmin,
  s2At,
  s2Epoch,
  s2Orbit,
  s2DayLimit,
  s2SpinDays,
  type S2View,
  type S2Observation,
} from '@/engines/cosmos/physics/s2';
const number = (value: number, digits = 0) =>
  value.toLocaleString('fr-FR', { maximumFractionDigits: digits });
const date = new Intl.DateTimeFormat('fr-FR', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});
export function formatS2Date(days: number) {
  return date.format(s2Epoch + days * 86400000);
}
export function S2Instruments({
  observation,
  place,
  seek,
  track,
  playing,
  play,
  visitNucleus,
}: {
  observation: S2Observation;
  place: (v: S2View) => void;
  seek: (days: number) => void;
  track: () => void;
  playing: boolean;
  play: () => void;
  visitNucleus: () => void;
}) {
  const { days, view } = observation,
    body = s2At(days);
  return (
    <section className="exo-instruments galactic-crossing s2-instruments" aria-label="Orbite de S2">
      <p>S2 est une étoile. Elle tourne autour du trou noir géant, au centre de notre galaxie.</p>
      <div className="exo-rail" role="group" aria-label="Point de vue sur S2">
        {(
          [
            ['orbit', 'Orbite entière'],
            ['plane', 'Au-dessus de l’orbite'],
            ['passage', 'Étoile et trou noir'],
            ['star', 'Près de la surface'],
          ] as const
        ).map(([preset, name]) => (
          <button type="button" key={preset} aria-pressed={view === preset} onClick={() => place(preset)}>
            {name}
          </button>
        ))}
      </div>
      <label>
        Date sur l’orbite de S2{' '}
        <input
          type="range"
          min={-s2DayLimit}
          max={s2DayLimit}
          step="any"
          value={days}
          aria-valuetext={formatS2Date(days)}
          onKeyDown={(ev) => {
            if (
              ev.key === 'ArrowRight' ||
              ev.key === 'ArrowLeft' ||
              ev.key === 'ArrowUp' ||
              ev.key === 'ArrowDown'
            ) {
              ev.preventDefault();
              const direction = ev.key === 'ArrowRight' || ev.key === 'ArrowUp' ? 1 : -1;
              seek(Math.max(-s2DayLimit, Math.min(s2DayLimit, days + direction * (ev.shiftKey ? 30 : 1))));
            }
          }}
          onChange={(ev) => seek(Number(ev.currentTarget.value))}
        />
        <output>{formatS2Date(days)}</output>
      </label>
      <div className="exo-rail">
        <button type="button" onClick={() => seek(0)}>
          Au plus près, en 2018
        </button>
        <button type="button" onClick={() => seek(s2Orbit.periodDays / 2)}>
          Au plus loin, en 2026
        </button>
        <button type="button" aria-pressed={playing} onClick={play}>
          {playing
            ? 'Arrêter S2'
            : 'Animer S2 · ' + (view === 'passage' || view === 'star' ? '2' : '120') + ' jours par seconde'}
        </button>
        <button type="button" aria-pressed={observation.track} onClick={track}>
          Trajet de S2
        </button>
      </div>
      <p className="s2-reading">
        <span>À {number(body.r, 1)} UA du trou noir</span>
        <span>{number(body.speed)} km/s</span>
        {view === 'star' && <span>Surface à environ 28 200 °C</span>}
      </p>
      <details>
        <summary>Que révèle le passage de S2 ?</summary>
        <p>
          Compare la vitesse de S2 « Au plus près, en 2018 » et « Au plus loin, en 2026 ». L’étoile va beaucoup
          plus vite près du trou noir. Son orbite est ovale. À chaque tour, cet ovale pivote d’environ{' '}
          {number(s2AdvanceArcmin, 1)} minutes d’arc. Il faut 60 minutes d’arc pour faire un degré. 1 UA est la
          distance moyenne entre la Terre et le Soleil, environ 150 millions de km.
        </p>
        <p>
          La gravité du trou noir et la vitesse de S2 rendent sa lumière un peu plus rouge. À cette date, c’est
          comme si l’étoile s’éloignait de nous à {number(body.einstein)} km/s. Son vrai mouvement, vers nous
          ou loin de nous, change aussi sa couleur.
        </p>
        <p>
          L’ordinateur calcule l’orbite avec la théorie de la gravité d’Einstein et les mesures de l’instrument
          GRAVITY, publiées en 2020. S2 fait un tour en 16,0455 ans. La lumière de l’étoile met environ
          27 000 ans à nous parvenir. La date affichée ne compte pas ce temps.
        </p>
        <p>
          Son rayon vaut 5,53 fois celui du Soleil. Sa température est estimée à 28 500 K, soit environ 28 200 °C. Les motifs de sa
          surface et les étoiles du fond sont simulés.
        </p>
        <p>
          S2 tourne aussi sur elle-même. Vue de la Terre, sa surface avance à 110 km/s. Si nous la voyons juste
          par le côté, elle fait un tour en {number(s2SpinDays, 1)} jours. C’est ce que montre l’image. La
          vraie inclinaison de l’étoile est incertaine.
        </p>
        <p>
          Près de S2, la caméra assombrit l’image pour que tu distingues sa surface très brillante. Regarde
          ailleurs : les étoiles plus faibles réapparaissent.
        </p>
        <a
          href="https://elt.eso.org/public/archives/releases/sciencepapers/eso2006/eso2006a.pdf"
          target="_blank"
          rel="noreferrer"
        >
          Orbite mesurée par GRAVITY (tableau E.1)
        </a>
        {' · '}
        <a href="https://arxiv.org/abs/1708.06353" target="_blank" rel="noreferrer">
          Spectre de S2
        </a>
      </details>
      <button type="button" onClick={visitNucleus}>
        Visiter le trou noir
      </button>
    </section>
  );
}
