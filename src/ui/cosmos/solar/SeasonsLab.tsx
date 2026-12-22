'use client';

import { LocalDatePending } from '../LocalDatePending';
import { PaintedBody, SpaceWash } from '../SkyPainting';
import { landmarks } from '../observationLandmarks';
import { useSceneObservation } from '../useSceneObservation';
import { useObservationFilm } from '../useObservationFilm';
import { SkyPlayback } from '../SkyPlayback';
import { daylightClock, SeasonGlobe } from './SeasonViews';
export { SeasonDiscovery } from './SeasonViews';
import { useId } from 'react';
import { CityPicker } from '../CityPicker';
import { calendarDate, useDeviceClock, useLocalObserver } from '../localObserver';
import { HorizonWindow } from '../HorizonWindow';
import { DEG_TO_RAD, getObserverSiteById, SECONDS_PER_DAY } from '@/engines/cosmos/physics/constants';
import {
  dailySun, EARTH_OBLIQUITY_DEG, EARTH_SEASON_EVENTS_2026, interpolateSolar2026,
  SEASONS_YEAR_END_MS, SEASONS_YEAR_START_MS, solarDeclinationDeg,
} from '@/engines/cosmos/physics/seasons';
import { useToolDraft, useToolDraftStore } from '@/ui/outils/useToolDraft';
import { atCity, formatSolarNumber as fmt, inSolarRange, ofCity, solarDraftKey, SolarPreset, SolarSlider, type SolarLabProps } from './solarControls';

interface SeasonSettings {
  utcMs: number | null;
  latitudeDeg: number;
  obliquityDeg: number;
  distanceAu: number | null;
  solarHour?: number;
  cityId?: string;
}

const dayMs = SECONDS_PER_DAY * 1000;
export const seasonDates = [SEASONS_YEAR_START_MS, ...EARTH_SEASON_EVENTS_2026.map(event => event.utcMs), SEASONS_YEAR_END_MS - dayMs];
const reference: SeasonSettings = {
  utcMs: EARTH_SEASON_EVENTS_2026[1].utcMs, latitudeDeg: 45, obliquityDeg: EARTH_OBLIQUITY_DEG, distanceAu: null, solarHour: 12,
};
const comparison: SeasonSettings = {
  ...reference, utcMs: EARTH_SEASON_EVENTS_2026[3].utcMs, latitudeDeg: 60,
};
const freeReference: SeasonSettings = { ...reference, utcMs: null };
const referenceInstant = EARTH_SEASON_EVENTS_2026[1].utcMs;
const dateFr = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', timeZone: 'UTC' });
const fullDateFr = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long', timeZone: 'UTC' });
const eventDateFr = new Intl.DateTimeFormat('fr-FR', {
  day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: 'UTC',
});
export const inSeasonYear = (value: unknown): value is number =>
  inSolarRange(value, SEASONS_YEAR_START_MS, SEASONS_YEAR_END_MS - dayMs);

const isSettings = (value: unknown): value is SeasonSettings => {
  if (!value || typeof value !== 'object') return false;
  const draft = value as Partial<SeasonSettings>;
  return (draft.cityId === undefined || typeof draft.cityId === 'string')
    && (draft.utcMs === null || inSeasonYear(draft.utcMs))
    && inSolarRange(draft.latitudeDeg, 0, 90) && inSolarRange(draft.obliquityDeg, 0, 90)
    && (draft.distanceAu === null || inSolarRange(draft.distanceAu, 0.75, 1.25))
    && (draft.solarHour === undefined || inSolarRange(draft.solarHour, 0, 24));
};

function localDayAt(now: number | null, timeZone?: string) {
  if (now === null) return null;
  const date = calendarDate(now, timeZone);
  const monthDay = date.slice(5);
  const utcMs = Date.parse('2026-' + (monthDay === '02-29' ? '02-28' : monthDay));
  const note = date.startsWith('2026-') ? null : `Les calculs sont faits pour 2026. Le dessin montre le ${fullDateFr.format(utcMs)}.`;
  return { utcMs, date, label: fullDateFr.format(new Date(date)), note };
}

export function useSeasonLocalDay() {
  const now = useDeviceClock();
  const local = useLocalObserver(true);
  const forZone = (timeZone?: string) => localDayAt(now, timeZone ?? local.clockZone);
  return { day: forZone(), forZone };
}

type SeasonLocalDay = ReturnType<typeof useSeasonLocalDay>;

export function carrySeasonToLab(utcMs: number | null, upright: boolean) {
  // Opening the controls continues the displayed experiment, including its two latitudes and solar noon.
  useToolDraftStore.getState().setDraft(solarDraftKey('saisons', false, false), {
    ...reference, utcMs, obliquityDeg: upright ? 0 : EARTH_OBLIQUITY_DEG, solarHour: 12,
  });
}

// North ecliptic pole view + side cutaway showing the tilted N–S axis clearly.
const orbitScale = 62;
const orbitCenterX = 108;
const orbitCenterY = 126;
const orbitPoint = (longitude: number, distance: number) => ({
  x: orbitCenterX - orbitScale * distance * Math.cos(longitude * DEG_TO_RAD),
  y: orbitCenterY + orbitScale * distance * Math.sin(longitude * DEG_TO_RAD),
});
const referenceOrbit = Array.from({ length: 366 }, (_, i) => {
  const sun = interpolateSolar2026(SEASONS_YEAR_START_MS + i * dayMs);
  const { x, y } = orbitPoint(sun.apparentLongitudeDeg, sun.distanceAu);
  return x + ',' + y;
}).join(' ');

function axisLeanLabel(tilt: number, declination: number): string {
  if (tilt === 0) return 'Axe droit (0°) : il ne penche d’aucun côté';
  if (declination > 3) return 'Pôle Nord penché vers le Soleil';
  if (declination < -3) return 'Pôle Nord penché à l’opposé du Soleil';
  return 'Axe penché de côté (ni vers le Soleil, ni à l’opposé)';
}

function SeasonOrbit({ sun, tilt, solarHour, meridian, fixedDistance }: {
  sun: ReturnType<typeof interpolateSolar2026>; tilt: number; solarHour: number; meridian: number; fixedDistance: number | null;
}) {
  const uid = useId();
  const angle = sun.apparentLongitudeDeg * DEG_TO_RAD;
  const { x: earthX, y: earthY } = orbitPoint(sun.apparentLongitudeDeg, fixedDistance ?? sun.distanceAu);
  const declination = solarDeclinationDeg(
    sun.apparentLongitudeDeg,
    tilt,
    tilt === EARTH_OBLIQUITY_DEG ? sun.apparentLatitudeDeg : 0
  );
  const light = {
    latitude: declination,
    longitude: meridian + 15 * (12 - solarHour),
    distanceAu: fixedDistance ?? sun.distanceAu,
  };
  const solarHourAngle = Math.atan2(Math.cos(angle), -Math.cos(tilt * DEG_TO_RAD) * Math.sin(angle)) / DEG_TO_RAD;
  const projectedTilt = Math.sin(tilt * DEG_TO_RAD) * 20;
  const leanText = axisLeanLabel(tilt, declination);

  // Side cutaway ("De côté") showing the N–S axis skewer piercing Earth relative to Sun rays (+X).
  const sideCx = 268;
  const sideCy = 128;
  const sideR = 23;
  const decRad = declination * DEG_TO_RAD;
  const axisHalfLen = 35;
  const northDx = -Math.sin(decRad) * axisHalfLen;
  const northDy = -Math.cos(decRad) * axisHalfLen;
  const eqDx = Math.cos(decRad) * sideR;
  const eqDy = -Math.sin(decRad) * sideR;

  return (
    <svg viewBox="0 0 336 248" role="img" aria-label={`Orbite vue du dessus et axe de la Terre : ${leanText}`}
      className="h-auto w-full rounded-xl bg-slate-950 text-slate-100">
      <SpaceWash width={336} height={248} />
      <defs>
        <radialGradient id={uid + '-sun'}><stop stopColor="#fff4b7" /><stop offset=".77" stopColor="#ffd66f" /><stop offset="1" stopColor="#f59d45" /></radialGradient>
        <radialGradient id={uid + '-glow'}><stop offset=".42" stopColor="#f7b14a" stopOpacity=".3" /><stop offset="1" stopColor="#f7b14a" stopOpacity="0" /></radialGradient>
        <clipPath id={uid + '-side-earth'}><circle cx={sideCx} cy={sideCy} r={sideR} /></clipPath>
      </defs>

      <text x="168" y="19" fill="#fde68a" textAnchor="middle" fontSize="12" fontWeight="700" paintOrder="stroke" stroke="#020617" strokeWidth="3">
        {leanText}
      </text>

      {/* Vue de dessus : orbite autour du Soleil */}
      <text x={orbitCenterX} y="42" fill="#cbd5e1" textAnchor="middle" fontSize="11.5" fontWeight="600">
        Vu de dessus
      </text>
      <g fill="none" stroke="#8799af" strokeDasharray="3 4">
        {fixedDistance === null ? <polygon points={referenceOrbit} /> : <circle cx={orbitCenterX} cy={orbitCenterY} r={fixedDistance * orbitScale} />}
      </g>
      <circle cx={orbitCenterX} cy={orbitCenterY} r="34" fill={`url(#${uid}-glow)`} />
      <circle cx={orbitCenterX} cy={orbitCenterY} r="15" fill={`url(#${uid}-sun)`} />
      <PaintedBody body="sun" x={orbitCenterX} y={orbitCenterY} r={15} />
      <text stroke="#020617" strokeWidth="3" paintOrder="stroke" x={orbitCenterX} y={orbitCenterY + 28} textAnchor="middle" fill="#fde68a" fontSize="12" fontWeight="700">Soleil</text>
      <line x1={orbitCenterX} y1={orbitCenterY} x2={earthX} y2={earthY} stroke="#fbbf24" strokeOpacity=".55" strokeDasharray="4 4" />
      <SeasonGlobe x={earthX} y={earthY} radius={13} resolution={96}
        view={{ latitude: 90 - tilt, longitude: light.longitude - solarHourAngle }}
        sun={light} />
      {tilt > 0 ? (
        <g>
          <line x1={earthX} y1={earthY + Math.max(15, projectedTilt)} x2={earthX} y2={earthY - Math.max(15, projectedTilt)}
            stroke="#fde68a" strokeWidth="2.2" />
          <circle cx={earthX} cy={earthY - Math.max(15, projectedTilt)} r="3.2" fill="#fde68a" stroke="#020617" strokeWidth="1" />
          <text x={earthX + 7} y={earthY - Math.max(15, projectedTilt) + 3} fill="#fde68a" fontSize="11.5" fontWeight="700" paintOrder="stroke" stroke="#020617" strokeWidth="3">N</text>
        </g>
      ) : (
        <circle cx={earthX} cy={earthY} r="3.2" fill="#fde68a" stroke="#020617" strokeWidth="1" />
      )}

      {/* Encart de profil : l’axe traversant N–S face aux rayons du Soleil */}
      <rect x="206" y="30" width="122" height="190" rx="10" fill="#0b1326" fillOpacity="0.9" stroke="#334155" />
      <text x="267" y="47" fill="#cbd5e1" textAnchor="middle" fontSize="11.5" fontWeight="600">
        Axe N–S (de côté)
      </text>
      <g stroke="#fde68a" strokeWidth="1.6" fill="none">
        {[104, 128, 152].map(ry => <path key={ry} d={`M213 ${ry}h22m-5 -3.5 5 3.5-5 3.5`} />)}
      </g>
      <g clipPath={`url(#${uid}-side-earth)`}>
        <rect x={sideCx - sideR} y={sideCy - sideR} width={sideR} height={sideR * 2} fill="#4c90a8" />
        <rect x={sideCx} y={sideCy - sideR} width={sideR} height={sideR * 2} fill="#14243b" />
      </g>
      <circle cx={sideCx} cy={sideCy} r={sideR} fill="none" stroke="#94a3b8" strokeWidth="1.3" />
      {/* Équateur perpendiculaire à l’axe */}
      <line x1={sideCx - eqDx} y1={sideCy - eqDy} x2={sideCx + eqDx} y2={sideCy + eqDy}
        stroke="#e2e8f0" strokeWidth="1.2" strokeDasharray="3 2.5" />
      {/* Ligne traversante N–S */}
      <line x1={sideCx - northDx} y1={sideCy - northDy} x2={sideCx + northDx} y2={sideCy + northDy}
        stroke="#fde68a" strokeWidth="2.6" />
      <circle cx={sideCx + northDx} cy={sideCy + northDy} r="3.8" fill="#fde68a" stroke="#020617" strokeWidth="1.2" />
      <circle cx={sideCx - northDx} cy={sideCy - northDy} r="3" fill="#cbd5e1" stroke="#020617" strokeWidth="1" />
      <text
        x={Math.max(218, Math.min(316, sideCx + northDx * 1.32))}
        y={Math.max(66, Math.min(208, sideCy + northDy * 1.32 + 4))}
        textAnchor="middle"
        fill="#fde68a"
        fontSize="12"
        fontWeight="700"
        paintOrder="stroke"
        stroke="#0b1326"
        strokeWidth="3"
      >
        N
      </text>
      <text
        x={Math.max(218, Math.min(316, sideCx - northDx * 1.32))}
        y={Math.max(66, Math.min(208, sideCy - northDy * 1.32 + 4))}
        textAnchor="middle"
        fill="#cbd5e1"
        fontSize="11.5"
        fontWeight="600"
        paintOrder="stroke"
        stroke="#0b1326"
        strokeWidth="3"
      >
        S
      </text>

      <text x="168" y="238" fill="#cbd5e1" textAnchor="middle" fontSize="11.5">
        N : pôle Nord · S : pôle Sud · Rayons jaunes : Soleil
      </text>
    </svg>
  );
}

const northColor = '#5eead4';
const southColor = '#fbbf24';

function IrradianceChart({ north, south, solarHour }: { solarHour: number; north: ReturnType<typeof dailySun>; south: ReturnType<typeof dailySun> }) {
  // Fixed y scale to keep curves comparable after changing the solar distance.
  const x = (hour: number) => 46 + 272 * hour / 24;
  const y = (irradiance: number) => 148 - 102 * irradiance / 2500;
  const points = (daily: typeof north) => Array.from({ length: 97 }, (_, index) => {
    const hour = index / 4;
    return `${x(hour)},${y(daily.irradianceAtHour(hour))}`;
  }).join(' ');
  const landmarksX = [
    { hour: 0, label: 'Minuit', anchor: 'start' as const, highlight: false },
    { hour: 6, label: 'Matin', anchor: 'middle' as const, highlight: false },
    { hour: 12, label: 'Midi au Soleil', anchor: 'middle' as const, highlight: true },
    { hour: 18, label: 'Soir', anchor: 'middle' as const, highlight: false },
    { hour: 24, label: 'Minuit', anchor: 'end' as const, highlight: false },
  ];
  return (
    <svg viewBox="0 0 340 198" role="img" aria-label="Chaleur du Soleil reçue au fil de la journée. Le jardin du nord est en trait continu, le jardin du sud en pointillés."
      className="h-auto w-full rounded-xl bg-slate-950 text-slate-100">
      <text x="10" y="17" fill="#f1f5f9" fontSize="11.5" fontWeight="600">Chaleur du Soleil sur 1 m² (en watts)</text>
      <text x="46" y="35" fill={northColor} fontSize="11.5" fontWeight="700">━ Jardin du nord</text>
      <text x="168" y="35" fill={southColor} fontSize="11.5" fontWeight="700">┄ Jardin du sud</text>
      {[0, 1000, 2000].map((value) => (
        <g key={value}>
          <line x1={x(0)} x2={x(24)} y1={y(value)} y2={y(value)} stroke="#475569" />
          <text x="40" y={y(value) + 4} fill="#cbd5e1" textAnchor="end" fontSize="11.5">{value}</text>
        </g>
      ))}
      {landmarksX.map(({ hour, label, anchor, highlight }) => (
        <text
          key={hour}
          x={x(hour)}
          y="168"
          textAnchor={anchor}
          fill={highlight ? '#fde68a' : '#cbd5e1'}
          fontSize="11.5"
          fontWeight={highlight ? '700' : '500'}
        >
          {label}
        </text>
      ))}
      <line x1={x(solarHour)} x2={x(solarHour)} y1="42" y2="149" stroke="#f8fafc" strokeDasharray="2 3" />
      <polyline points={points(north)} fill="none" stroke={northColor} strokeWidth="2.5" />
      <polyline points={points(south)} fill="none" stroke={southColor} strokeWidth="2" strokeDasharray="5 3" />
      <text x={x(12)} y="188" textAnchor="middle" fill="#94a3b8" fontSize="11.5">Repères de la journée (0 h → 12 h → 24 h)</text>
    </svg>
  );
}

function SunReadout({ daily, hemisphere, latitude }: {
  daily: ReturnType<typeof dailySun>; hemisphere: string; latitude: number;
}) {
  return (
    <div className="space-y-0.5">
      <p className="font-semibold">{hemisphere} · {fmt(latitude)}°</p>
      <p>{daily.onHorizon ? 'Soleil sur l’horizon toute la journée' : `Jour : ${daylightClock(daily.daylightHours)}`}</p>
    </div>
  );
}

function SunMeasures({ daily, hemisphere }: { daily: ReturnType<typeof dailySun>; hemisphere: string }) {
  return (
    <div className="space-y-0.5">
      <p className="font-semibold">{hemisphere}</p>
      <p>Hauteur du Soleil à midi · {fmt(daily.noonAltitudeDeg)}°</p>
      <p>Chaleur reçue à midi sur un carré de 1 mètre de côté · <strong>{fmt(daily.irradianceAtHour(12), 0)} {Math.round(daily.irradianceAtHour(12)) > 1 ? 'watts' : 'watt'}</strong></p>
      <p>Chaleur reçue sur ce carré en une journée · <strong>{fmt(daily.dailyEnergyKwhM2, 2)} kWh</strong></p>
    </div>
  );
}

export function SeasonsLab(props: SolarLabProps & { today?: SeasonLocalDay }) {
  if (props.today || props.guided || props.exercise) return <SeasonLabControls {...props} />;
  return <LocalSeasonLab {...props} />;
}

function LocalSeasonLab(props: SolarLabProps) {
  const today = useSeasonLocalDay();
  return <SeasonLabControls {...props} today={today} />;
}

function SeasonLabControls({ guided = false, exercise = false, onManipulate, today }: SolarLabProps & { today?: SeasonLocalDay }) {
  const title = useId();
  const initial = exercise ? comparison : guided ? reference : freeReference;
  const [settings, setSettings, reset] = useToolDraft(solarDraftKey('saisons', guided, exercise), initial, isSettings);
  const { latitudeDeg, obliquityDeg } = settings;
  const selectedCity = settings.cityId ? getObserverSiteById(settings.cityId) : undefined;
  const city = selectedCity && Math.abs(Math.abs(selectedCity.latitudeDeg) - latitudeDeg) < 0.006 ? selectedCity : undefined;
  const localDay = today?.forZone(city?.timeZone);
  const settledDate = settings.utcMs ?? localDay?.utcMs ?? referenceInstant;
  const timeline = useObservationFilm(settledDate, seasonDates, utcMs => {
    setSettings(current => ({ ...current, utcMs }));
    onManipulate?.();
  });
  const utcMs = timeline.value;
  const sun = interpolateSolar2026(utcMs);
  const distance = settings.distanceAu ?? sun.distanceAu;
  const earthAxis = obliquityDeg === EARTH_OBLIQUITY_DEG;
  // The alternate axis is held fixed and the classroom orbit is planar.
  const declination = solarDeclinationDeg(sun.apparentLongitudeDeg, obliquityDeg, earthAxis ? sun.apparentLatitudeDeg : 0);
  const solarHour = settings.solarHour ?? 18; // Earlier drafts without an hour showed 18 h.
  const north = dailySun(latitudeDeg, declination, distance);
  const south = dailySun(-latitudeDeg, declination, distance);
  const heights = [north.altitudeAtHour(solarHour), south.altitudeAtHour(solarHour)];
  const hourLabel = daylightClock(solarHour);
  const observer = useSceneObservation([utcMs, latitudeDeg, obliquityDeg, solarHour, distance].join(), landmarks.seasons);
  function describeSkies() {
    if (north.onHorizon && south.onHorizon) return 'Le centre du Soleil reste sur les deux horizons, même quand tu changes l’heure.';
    if (heights.every(height => height < -0.05)) return 'Le Soleil est sous les deux horizons. Déplace l’heure vers midi pour le chercher dans le ciel.';
    if (Math.abs(heights[0] - heights[1]) < 0.1) return heights.every(height => Math.abs(height) < 0.05)
      ? 'Le centre du Soleil est à la même hauteur dans les deux paysages, tout près de l’horizon.'
      : 'Le Soleil est à la même hauteur dans les deux paysages, à un dixième de degré près.';
    const higher = heights[0] > heights[1] ? 'nord' : 'sud';
    if (Math.min(...heights) < 0 && Math.max(...heights) > 0)
      return `Au ${higher}, le Soleil est au-dessus de l’horizon. De l’autre côté de l’équateur, il est sous l’horizon.`;
    return `À cette heure, le Soleil est plus haut dans le paysage du ${higher}.`;
  }
  const places = latitudeDeg === 0 ? ['À l’équateur', 'À l’équateur'] : ['Au nord', 'Au sud'];
  if (city) {
    places[city.latitudeDeg < 0 ? 1 : 0] = atCity(city.nameFr, true);
  }
  const northMinutes = Math.round(north.daylightHours * 60);
  const southMinutes = Math.round(south.daylightHours * 60);
  const comparisonText = latitudeDeg === 0
    ? 'À l’équateur, les deux courbes sont l’une sur l’autre : c’est la même journée.'
    : north.onHorizon && south.onHorizon
    ? 'Aux deux endroits, le centre du Soleil reste sur l’horizon.'
    : northMinutes === southMinutes
      ? 'Aux deux endroits, le jour dure aussi longtemps, à une minute près.'
      : 'Le Soleil reste plus longtemps au-dessus de l’horizon au ' + (northMinutes > southMinutes ? 'nord' : 'sud') + '. Sa courbe reste plus longtemps au-dessus de zéro.';
  function change(patch: Partial<SeasonSettings>) {
    timeline.interrupt();
    if (utcMs !== settledDate && patch.utcMs === undefined) patch = { utcMs, ...patch };
    if (Object.entries(patch).every(([key, value]) => Object.is(settings[key as keyof SeasonSettings], value))) return;
    onManipulate?.();
    setSettings((current) => ({ ...current, ...patch }));
  }
  if (today && settings.utcMs === null && !localDay) return <LocalDatePending />;
  return (
    <section aria-labelledby={title} {...observer.controls} className="grid gap-4 rounded-2xl bg-slate-900 p-4 text-slate-100">
      <div>
        <h3 id={title} className="text-xl font-semibold">Pourquoi est-ce l’été au nord quand c’est l’hiver au sud&nbsp;?</h3>
        <p className="text-sm text-slate-300">Imagine deux jardins, l’un au nord et l’autre au sud de l’équateur. Choisis juin ou décembre : dans quel jardin fait-il jour le plus longtemps ?</p>
      </div>
      {localDay?.note && settings.utcMs === null && utcMs === settledDate && (
        <p className="text-sm"><strong>Aujourd’hui, le <time dateTime={localDay.date}>{localDay.label}</time>.</strong>{' '}{localDay.note}</p>
      )}
      {/* Paire 1 : L’orbite autour du Soleil et l’axe N–S en face de leurs réglages */}
      <div className="grid grid-cols-1 items-start gap-4 rounded-xl border border-slate-700/80 bg-slate-950/50 p-3.5 lg:grid-cols-2">
        <figure className="space-y-2">
          <SeasonOrbit fixedDistance={settings.distanceAu} sun={sun} tilt={obliquityDeg} solarHour={solarHour} meridian={city?.longitudeDeg ?? 0} />
          <figcaption className="text-sm text-slate-300">Dans le cadre de droite, le trait jaune qui traverse la Terre est son axe. Le pôle Nord (N) penche-t-il vers le Soleil ou à l’opposé ?</figcaption>
          <p className="text-sm">Distance au Soleil : <strong>{fmt(distance, 3)} UA</strong> (1 UA vaut environ 150 millions de kilomètres).</p>
        </figure>
        <div className="grid gap-3">
          <SkyPlayback film={timeline.film} />
          <label className="grid gap-1 text-sm">
            <span className="flex justify-between gap-2">Position dans l’année <span>{dateFr.format(utcMs)}</span></span>
            <input type="range" className="min-h-11 w-full cursor-pointer accent-cyan-400" aria-label="Position dans l’année"
              aria-valuetext={dateFr.format(utcMs)} min={0} max={364}
              value={Math.floor((utcMs - SEASONS_YEAR_START_MS) / dayMs)}
              onChange={(event) => change({ utcMs: SEASONS_YEAR_START_MS + event.currentTarget.valueAsNumber * dayMs })} />
          </label>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Raccourcis du calendrier terrestre">
            {today && <SolarPreset pressed={settings.utcMs === null && utcMs === settledDate}
              onClick={() => change({ utcMs: null })}>Aujourd’hui</SolarPreset>}
            {EARTH_SEASON_EVENTS_2026.map((event) => (
              <SolarPreset key={event.longitudeDeg} pressed={event.utcMs === utcMs}
                onClick={() => change({ utcMs: event.utcMs })}>{event.label}</SolarPreset>
            ))}
          </div>
          <SolarSlider label="Inclinaison de l’axe de la Terre" hint="Appuie sur « Axe à 0° » pour redresser la Terre : la durée du jour change-t-elle encore entre juin et décembre ?" value={obliquityDeg} min={0} max={90} step={0.01} unit="°" digits={2}
            onChange={(tilt) => change({ obliquityDeg: tilt })} />
          <div className="flex flex-wrap items-center gap-2">
            <SolarPreset pressed={obliquityDeg === 0} onClick={() => change({ obliquityDeg: 0 })}>Axe à 0°</SolarPreset>
            <SolarPreset pressed={obliquityDeg === 90} onClick={() => change({ obliquityDeg: 90 })}>Axe à 90°</SolarPreset>
            <SolarPreset pressed={earthAxis} onClick={() => change({ obliquityDeg: EARTH_OBLIQUITY_DEG })}>Axe réel (23,4°)</SolarPreset>
            <SolarPreset pressed={settings.distanceAu !== null} onClick={() => change({ distanceAu: settings.distanceAu === null ? 1 : null })}>
              {settings.distanceAu === null ? 'Fixer la distance au Soleil' : 'Rétablir la distance réelle'}
            </SolarPreset>
          </div>
          {!earthAxis && <p className="text-sm text-slate-300">Tu essaies une Terre imaginaire. Les dates du calendrier restent celles des solstices et des équinoxes de la vraie Terre.</p>}
          {settings.distanceAu !== null && (
            <>
              <SolarSlider label="Distance Terre–Soleil choisie" hint="Rapproche la Terre du Soleil : la chaleur reçue augmente dans les deux jardins, mais les heures du lever et du coucher bougent-elles ?" value={settings.distanceAu} min={0.75} max={1.25} step={0.001}
                unit="UA" digits={3} onChange={(value) => change({ distanceAu: value })} />
              <p className="text-sm text-slate-300">Dans cet essai, tu changes seulement la distance. Les dates restent celles de la vraie Terre, en 2026.</p>
            </>
          )}
        </div>
      </div>

      {/* Paire 2 : Les deux jardins (horizons + heure + latitude) en face de la courbe de chaleur sur 24 h */}
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
        <div className="sky-manipulation">
          <p className="text-sm">Sur chaque bande de 24 h : {north.onHorizon && south.onHorizon ? 'les pointillés dorés montrent que le Soleil longe l’horizon,' : 'le doré montre le jour, le bleu sombre la nuit,'} et le trait blanc repère le moment choisi.</p>
          <div className="sky-window-pair">{[north, south].map((model, i) => <figure key={i}>
            <HorizonWindow distanceAu={distance} landscape="prairie" altitude={heights[i]} label={places[i]} />
            <div className="season-day-strip" aria-hidden="true">
              {model.onHorizon ? <span className="season-horizon-line" /> : <span style={{ width: model.daylightHours / 24 * 100 + '%' }} />}
              <i style={{ left: solarHour / 24 * 100 + '%' }} />
            </div>
            <div className="flex justify-between text-xs text-slate-300" aria-hidden="true"><span>Minuit</span><span>Midi au Soleil</span><span>Minuit</span></div>
            <figcaption data-cap-detail="">{places[i]} · {model.onHorizon ? 'Soleil sur l’horizon' : daylightClock(model.daylightHours) + ' de jour'}</figcaption>
          </figure>)}</div>
          {observer.cap}
          <label className="grid gap-1 text-sm">Moment de la journée ({solarHour === 12 ? 'Midi au Soleil' : solarHour % 24 === 0 ? 'Minuit' : solarHour < 12 ? 'Matin' : solarHour < 18 ? 'Après-midi' : 'Soir'}) · {hourLabel}
            <input className="min-h-11 w-full cursor-pointer" aria-label="Heure solaire des deux paysages" type="range" min={0} max={24} step={0.5} value={solarHour}
              aria-valuetext={hourLabel} onChange={e => change({ solarHour: e.currentTarget.valueAsNumber })} />
          </label>
          <SolarSlider label="Latitude des deux jardins" hint="À 0°, les deux jardins sont à l’équateur. À 90°, chacun est à un pôle. Regarde combien d’heures dure le jour dans chaque jardin." value={latitudeDeg} min={0} max={90} step={0.01} digits={2} unit="°"
            onChange={(latitude) => change({ latitudeDeg: latitude, cityId: undefined })} />
          <div className="flex flex-wrap items-center gap-2">
            <SolarPreset pressed={latitudeDeg === 0} onClick={() => change({ latitudeDeg: 0, cityId: undefined })}>À l’équateur</SolarPreset>
            <SolarPreset pressed={latitudeDeg === 90} onClick={() => change({ latitudeDeg: 90, cityId: undefined })}>Aux pôles</SolarPreset>
            {!guided && <CityPicker label="Essayer la latitude de ma ville" site={city} onOpen={timeline.film.pause}
              onSelect={site => change({ latitudeDeg: Math.round(Math.abs(site.latitudeDeg) * 100) / 100, cityId: site.id })}/>}
          </div>
          {!guided && city && <p className="text-sm">Un jardin est à la latitude {ofCity(city.nameFr)}. L’autre est à la même distance de l’équateur, de l’autre côté.</p>}
          <p className="text-sm">{describeSkies()} {latitudeDeg === 0
            ? 'À 0° de latitude, tu vois deux fois le même endroit. Augmente la latitude pour séparer les paysages.'
            : obliquityDeg === 0
            ? 'Avec l’axe droit, compare les deux durées du jour en juin et en décembre.'
            : ''}</p>
        </div>

        <div className="grid gap-3 rounded-xl border border-slate-700/80 bg-slate-950/50 p-3.5">
          <figure><IrradianceChart north={north} south={south} solarHour={solarHour} />
            <figcaption className="mt-2 text-sm text-slate-300">Plus la courbe est haute et large, plus le jardin reçoit de chaleur dans la journée.</figcaption></figure>
          <div className="grid gap-3 text-sm sm:grid-cols-2" aria-label="Mesures des deux hémisphères">
            <div className="border-l-4 border-teal-300 pl-3"><SunReadout daily={north} hemisphere={latitudeDeg === 0 ? 'Équateur' : 'Nord'} latitude={latitudeDeg} /></div>
            <div className="border-l-4 border-dashed border-amber-400 pl-3"><SunReadout daily={south} hemisphere={latitudeDeg === 0 ? 'Équateur' : 'Sud'} latitude={latitudeDeg} /></div>
          </div>
          <p className="text-sm text-slate-300">{comparisonText}</p>
          <details className="text-sm">
            <summary className="tap inline-flex min-h-11 cursor-pointer items-center font-medium">Quel est le rôle de l’axe de la Terre ?</summary>
            <p>{obliquityDeg === 0 ? 'Avec l’axe droit, le Soleil passe chaque jour à midi juste au-dessus de l’équateur, toute l’année.'
              : earthAxis ? 'Le pôle Nord penche vers le Soleil au solstice de juin. Six mois plus tard, c’est le tour du pôle Sud. Au fil des saisons, chaque jardin reçoit donc plus ou moins de chaleur.'
              : 'L’axe garde la même direction pendant tout le tour. Un pôle, puis l’autre, se retrouve penché vers le Soleil.'}</p>
          </details>
          <details className="text-sm">
            <summary className="tap inline-flex min-h-11 cursor-pointer items-center font-medium">Hauteur du Soleil et chaleur reçue</summary>
            <div className="grid gap-3 sm:grid-cols-2">
              <SunMeasures daily={north} hemisphere={latitudeDeg === 0 ? 'Équateur' : 'Nord'} />
              <SunMeasures daily={south} hemisphere={latitudeDeg === 0 ? 'Équateur' : 'Sud'} />
            </div>
            <p className="mt-2">Un radiateur de 1 000 watts allumé pendant une heure utilise 1 kWh (kilowattheure). Ici, on imagine un sol plat et une Terre sans air. Le jour commence quand le centre du Soleil passe au-dessus de l’horizon.</p>
          </details>
        </div>
      </div>
      <details className="text-sm">
        <summary className="tap inline-flex min-h-11 cursor-pointer items-center font-medium">Les dates des saisons en 2026</summary>
        <p>Un solstice marque le jour le plus long ou le plus court de l’année. À un équinoxe, le jour et la nuit durent presque aussi longtemps. Les heures sont données en heure mondiale (UTC). En France, ajoute 1 heure en mars et en décembre, et 2 heures en juin et en septembre.</p>
        <ul className="mt-2 space-y-1">
          {EARTH_SEASON_EVENTS_2026.map((event) => (
            <li key={event.longitudeDeg}>{event.label} · {eventDateFr.format(Math.round(event.utcMs / 1000) * 1000)} UTC</li>
          ))}
        </ul>
        <p className="mt-2 text-slate-300">Avec tes réglages, le Soleil passe à midi juste au-dessus des lieux situés à {fmt(Math.abs(declination))}° de latitude{Math.abs(declination) < 0.05 ? '' : declination > 0 ? ' nord' : ' sud'}. Les astronomes appellent cet angle la déclinaison du Soleil.</p>
        <a className="underline" href="https://ssd.jpl.nasa.gov/horizons/manual.html">Positions calculées par la NASA (Horizons)</a>
        {' · '}
        <a className="underline" href="https://www.imcce.fr/newsletter/medias/2026/01/docs/perihelie_2026.pdf">Observatoire de Paris</a>
      </details>
      <div><SolarPreset onClick={() => { timeline.interrupt(); reset(); }}>Rétablir les réglages</SolarPreset></div>
    </section>
  );
}
