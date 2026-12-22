import { useMemo } from 'react';
import {
  nacSites,
  nacSample,
  nacNormal,
  lunarRadius,
  type NacSite,
} from '@/engines/cosmos/renderer/lunarNac';
import { nacSun, nacDaylight, type LunarVisit } from '@/engines/cosmos/renderer/lunarFlight';
import { radiusAlong, type RadialShape } from '@/engines/cosmos/renderer/radialShape';
import { formatAngleDegFr } from '../formatTime';

type Props = {
  site: NacSite;
  visit: LunarVisit;
  shape?: RadialShape;
  day: number;
  place: (v: LunarVisit, day?: number) => void;
  scrubEvents: React.InputHTMLAttributes<HTMLInputElement>;
  failed: boolean;
  retry: () => void;
  play: () => void;
  running: boolean;
};

function elevation(site: NacSite, track: number, shape: RadialShape) {
  return (radiusAlong(shape, ...nacNormal(site, track)) - 1) * lunarRadius;
}

export function LunarSurvey({
  site,
  shape,
  day,
  visit,
  place,
  scrubEvents,
  failed,
  retry,
  running,
  play,
}: Props) {
  const { from, to, name, source } = nacSites[site];
  const track = visit.track ?? from;
  const sun = useMemo(() => nacSun(site, day).altitude, [site, day]);
  const curve = useMemo(() => {
    if (!shape) return;
    const samples = Array.from({ length: 301 }, (_, i) =>
      elevation(site, from + ((to - from) * i) / 300, shape),
    );
    const low = Math.min(...samples),
      high = Math.max(...samples);
    const y = (h: number) => 51 - (46 * (h - low)) / Math.max(1, high - low);
    return {
      line: samples.map((h, i) => i + ',' + y(h).toFixed(2)).join(' '),
      y,
      trough: Math.round(from + (samples.indexOf(low) * (to - from)) / 300),
    };
  }, [shape, site, from, to]);
  if (!shape || !curve)
    return failed ? (
      <p role="alert">
        Le relief détaillé ne s’est pas chargé. Tu peux quand même survoler le reste de la Lune.{' '}
        <button type="button" onClick={retry}>
          Réessayer
        </button>
      </p>
    ) : (
      <p role="status">Chargement du relief détaillé…</p>
    );
  const h = elevation(site, track, shape),
    x = (300 * (track - from)) / (to - from);
  const label =
    track === 0
      ? site === 'hadley'
        ? 'Apollo 15'
        : 'Sommet'
      : Math.abs(track).toLocaleString('fr-FR') +
        ' m ' +
        (site === 'hadley' || track < 0 ? 'à l’ouest' : 'à l’est');
  const sampling = nacSample(shape, nacNormal(site, track));
  return (
    <>
      <div className="exo-rail">
        <button type="button" onClick={play}>
          {running ? 'Arrêter le survol' : 'Parcourir la coupe'}
        </button>
        {site === 'hadley' ? (
          <>
            <button type="button" onClick={() => place({ ...visit, track: 0, tilt: -19, bearing: 270 })}>
              Site d’Apollo 15
            </button>
            <button
              type="button"
              onClick={() =>
                place({ ...visit, track: curve.trough, tilt: -6, bearing: 175, altitude: 0.16 })
              }
            >
              Fond de la vallée
            </button>
          </>
        ) : (
          <>
            <button type="button" onClick={() => place({ ...visit, track: 0, tilt: -25, bearing: 112 })}>
              Sommet
            </button>
            <button
              type="button"
              onClick={() =>
                place({ ...visit, track: 2600, tilt: 13, bearing: 270 }, nacDaylight(site, day, true))
              }
            >
              Versant est
            </button>
          </>
        )}
      </div>
      <svg
        width="100%"
        height="64"
        viewBox="0 0 300 56"
        role="img"
        aria-label={'Profil du relief de ' + name + ', hauteurs agrandies'}
      >
        <polygon points={'0,56 ' + curve.line + ' 300,56'} fill="currentColor" opacity=".14" />
        <polyline points={curve.line} fill="none" stroke="currentColor" strokeWidth="1.3" />
        <path d={'M ' + x + ' 0 V56'} stroke="#ffc684" strokeDasharray="3 2" />
        <circle cx={x} cy={curve.y(h)} r="3" fill="#ffc684" />
      </svg>
      <label className="exo-rail">
        Position sur la coupe
        <input
          type="range"
          min={from}
          max={to}
          step={1}
          value={track}
          aria-valuetext={label}
          {...scrubEvents}
          onChange={(e) => place({ ...visit, track: Number(e.currentTarget.value) })}
        />
        <output>{label}</output>
      </label>
      <p>
        Altitude du sol : {Math.round(h).toLocaleString('fr-FR')} m. L’altitude 0 correspond au rayon moyen de la
        Lune.{' '}
        {sampling === 'interpolé'
          ? 'Ici, la hauteur est estimée entre deux mesures.'
          : sampling === 'SLDEM2015'
            ? 'Ici, le relief est moins détaillé.'
            : 'Ici, il y a un point tous les ' + sampling + '.'}{' '}
        Hauteur du Soleil : {formatAngleDegFr(sun)}.
      </p>
      <label className="exo-rail">
        Direction du regard (0° : nord)
        <input
          type="range"
          min={0}
          max={360}
          step={1}
          value={visit.bearing}
          {...scrubEvents}
          onChange={(e) => place({ ...visit, bearing: Number(e.currentTarget.value) })}
        />
        <output>{visit.bearing}°</output>
      </label>
      <label className="exo-rail">
        Inclinaison du regard
        <input
          type="range"
          min={-85}
          max={55}
          step={1}
          value={visit.tilt}
          {...scrubEvents}
          onChange={(e) => place({ ...visit, tilt: Number(e.currentTarget.value) })}
        />
        <output>{visit.tilt}°</output>
      </label>
      <div className="exo-rail">
        <button
          type="button"
          aria-pressed={!visit.measuredOnly}
          onClick={() => place({ ...visit, measuredOnly: !visit.measuredOnly })}
        >
          Grain simulé
        </button>
        <button
          type="button"
          onClick={() => place(visit, nacDaylight(site, day, site === 'hadley' || track > 0))}
        >
          Retrouver le jour
        </button>
      </div>
      <p>
        {site === 'hadley'
          ? 'La vallée de Hadley est un long sillon, sans doute creusé par de la lave. La coupe part de l’endroit où Apollo 15 s’est posé et va vers l’ouest, avec un point tous les 2 à 5 m.'
          : 'La coupe va du versant ouest au versant est, avec un point tous les 2 à 8 m.'}{' '}
        Les hauteurs sont agrandies sur le dessin. Le relief vient des photos de la caméra{' '}
        <a
          href={'https://data.lroc.im-ldi.com/lroc/view_rdr/NAC_DTM_' + source}
          target="_blank"
          rel="noreferrer"
        >
          LROC
        </a>
        . Entre les zones mesurées, il est estimé.
      </p>
    </>
  );
}
