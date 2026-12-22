'use client';

import { ObservationPhoto } from '../ObservationPhoto';
import { LocalDatePending } from '../LocalDatePending';
import { landmarks } from '../observationLandmarks';
import { useSceneObservation } from '../useSceneObservation';
import { useSearchParams } from 'next/navigation';
import { HorizonWindow } from '../HorizonWindow';
import { SkyQuestions } from '../SkyQuestions';
import { resolveObservatoireOrigin } from '../entryOrigin';
import { ExploreEarthLink } from '../ExploreEarthLink';

import { calendarDate, solarDateMin, solarDateMax, validSolarDate, useDeviceClock, useLocalObserver } from '../localObserver';
import { useId, useMemo, useRef, useState } from 'react';
import { localClock, localDateStart } from '@/engines/cosmos/physics/civilTime';
import { getObserverSiteById } from '@/engines/cosmos/physics/constants';
import { subsolarPoint, solarAltitude } from '@/engines/cosmos/physics/daylight';
import { skyLightAtAltitude } from '@/engines/cosmos/physics/sunset';
import { useToolDraft } from '@/ui/outils/useToolDraft';
import { CityPicker } from '../CityPicker';
import { SkyPlayback, useWorkshopPlayback, filmEnd } from '../SkyPlayback';
import { BLUE_MARBLE_SOURCE, BLACK_MARBLE_SOURCE } from '@/engines/cosmos/renderer/earthSurface';
import { DaylightGlobe } from './DaylightGlobe';
import { atCity, ofCity, solarDraftKey, type SolarLabProps } from './solarControls';

interface Settings { first: string; second: string; date: string; startUtc?: number; pinned?: true }
const defaults: Settings = { first: 'montreal', second: 'ville-1850147', date: '2026-05-23' };
const auto: Settings = { first: 'auto', second: 'auto', date: 'auto' };
const comparison: Settings = { first: 'ville-2996944', second: 'ville-2643743', date: defaults.date,
  startUtc: localDateStart(defaults.date, 'Europe/Paris')! };
function valid(value: unknown): value is Settings {
  if (!value || typeof value !== 'object') return false;
  const { first, second, date, startUtc, pinned } = value as Partial<Settings>;
  return typeof first === 'string' && typeof second === 'string' && (first === 'auto' || !!getObserverSiteById(first)) && (second === 'auto' || !!getObserverSiteById(second))
    && (startUtc === undefined || (Number.isSafeInteger(startUtc) && startUtc >= Date.UTC(1999,11,30) && startUtc < Date.UTC(2100,0,2)))
    && (pinned === undefined || pinned === true)
    && typeof date === 'string' && (date === 'auto' || validSolarDate(date));
}

const hourMs = 3_600_000;
const clockStops = [0, 30, 60, 90, filmEnd] as const;
function duration(minutes: number) {
  const h = Math.floor(minutes / 60), m = minutes % 60;
  return [h || !m ? h + ' h' : '', m ? m + ' min' : ''].filter(Boolean).join(' ');
}

function ClockFace({ clock }: { clock: ReturnType<typeof localClock> }) {
  return <div className="sky-clock"><svg width="56" height="56" viewBox="-36 -36 72 72" aria-hidden="true">
    <circle r="33" fill="#e7d8af" stroke="#9b8260" strokeWidth="3"/>
    {Array.from({length:12},(_,n) => <path key={n} transform={`rotate(${n*30})`} d="M0 -28v2.6" stroke="#50495a" strokeWidth="1.4" />)}
    <g fill="#312d34" fontSize="11.5" fontFamily="system-ui" fontWeight="700" textAnchor="middle" dominantBaseline="central">
      <text y="-20">12</text><text x="21">3</text><text y="21">6</text><text x="-21">9</text>
    </g>
    <path transform={`rotate(${30*(clock.hour%12+clock.minute/60)})`} d="M0 0V-13" stroke="#283647" strokeWidth="4.4" strokeLinecap="round" />
    <path transform={`rotate(${6*clock.minute})`} d="M0 3V-24" stroke="#965538" strokeWidth="2.8" strokeLinecap="round" />
  </svg><strong data-cap-detail="">{clock.time}</strong></div>;
}

export function ClockDiscovery({ after }: { after: boolean }) {
  const utc = Date.UTC(2026, 0, 15, after ? 9 : 3);
  const sun = subsolarPoint(utc);
  return <div className="first-look-pair">{[defaults.first, defaults.second].map((id, i) => {
    const city = getObserverSiteById(id)!;
    const clock = localClock(utc, city.timeZone);
    const altitude = solarAltitude(city.latitudeDeg, city.longitudeDeg, sun);
    return <figure key={id}><figcaption>{city.nameFr}<ClockFace clock={clock} /><span>{clock.date}</span></figcaption>
      <HorizonWindow refracted distanceAu={sun.distanceAu} label={city.nameFr} landscape={i ? 'village' : 'toits'} altitude={altitude} />
    </figure>;
  })}</div>;
}

export function TimeZonesLab({ guided = false, exercise = false, onManipulate }: SolarLabProps) {
  const uid = useId();
  const origin = resolveObservatoireOrigin(useSearchParams()?.get('depuis')).origin;
  const draftKey = solarDraftKey('fuseaux-horaires', guided, exercise);
  const [saved, setSettings] = useToolDraft<Settings>(draftKey, exercise ? comparison : auto, valid);
  const [savedFrame] = useToolDraft<number>(draftKey + '/film', 0, (value): value is number =>
    typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= filmEnd);
  const now = useDeviceClock();
  const oldDefaults = saved.first === defaults.first && saved.date === defaults.date && saved.second === defaults.second && saved.startUtc === undefined;
  const local = useLocalObserver(!exercise, oldDefaults ? undefined : saved.first);
  const savedSite = (exercise || (guided && !oldDefaults)) ? getObserverSiteById(saved.first) : undefined;
  const firstCity = savedSite ?? local.site;
  const secondId = (oldDefaults || saved.second === 'auto') ? (firstCity.id === defaults.second ? defaults.first : defaults.second) : saved.second;
  const cities = [firstCity, getObserverSiteById(secondId)!];
  const [liveStart, setLiveStart] = useState<number | null>(null);
  const [dateNotice, setDateNotice] = useState('');
  const automaticDate = !exercise && (saved.date === 'auto' || oldDefaults);
  // Older saved dates were anchored at 00:00 UTC. Keep the family's original observation.
  const fixedStart = saved.startUtc ?? Date.parse((saved.date === 'auto' ? defaults.date : saved.date) + 'T00:00:00Z');
  // Older guided drafts could freeze the clock merely by opening the city picker.
  const pinned = guided ? (saved.pinned || savedFrame > 0 ? saved.startUtc : undefined) : liveStart;
  const startUtc = automaticDate ? (pinned ?? now ?? fixedStart) : fixedStart;
  const date = useMemo(() => calendarDate(startUtc, firstCity.timeZone), [startUtc, firstCity.timeZone]);
  const [focusCityIndex, setFocusCityIndex] = useState(0);
  const [accelerated, setAccelerated] = useState(false);
  function holdInstant() {
    if (!automaticDate || now === null) return;
    if (guided && (!saved.pinned || pinned == null)) {
      setSettings(s => ({ ...s, date: 'auto', startUtc, pinned: true, second: secondId,
        first: getObserverSiteById(firstCity.id) ? firstCity.id : 'auto' }));
    } else if (!guided && pinned == null) setLiveStart(startUtc);
  }
  const film = useWorkshopPlayback(draftKey, guided, frame => {
    holdInstant();
    if (frame > 0 && Number.isInteger(frame / 30)) onManipulate?.();
  }, 30, accelerated, clockStops, 8);
  const elapsedMinutes = Math.floor(film.frame / filmEnd * 1440);
  const utc = Math.trunc(startUtc + film.frame / filmEnd * 24 * hourMs);
  const sun = subsolarPoint(utc);
  const clocks = cities.map(city => localClock(utc, city.timeZone));
  const secondZone = cities[1].timeZone;
  const departure = useMemo(() => [localClock(startUtc, firstCity.timeZone), localClock(startUtc, secondZone)],
    [startUtc, firstCity.timeZone, secondZone]);
  const nextFrame = Math.min(filmEnd, film.frame + 30);
  const offsetChange = clocks.map((clock, i) => clock.minutes - departure[i].minutes);
  const crossesClockChange = cities.some((city, i) =>
    localClock(startUtc + nextFrame / filmEnd * 24 * hourMs, city.timeZone).minutes !== clocks[i].minutes);
  const advanceLabel = film.frame >= filmEnd ? 'Revenir aux heures de départ'
    : film.frame > filmEnd - 30 ? 'Aller à la fin des 24 heures'
    : crossesClockChange ? 'Laisser passer 6 h' : 'Avancer les deux horloges de 6 h';
  const altitudes = cities.map(city => solarAltitude(city.latitudeDeg, city.longitudeDeg, sun));
  const states = altitudes.map(altitude => skyLightAtAltitude(altitude, sun.distanceAu));
  const difference = clocks[1].minutes - clocks[0].minutes;
  const ahead = difference > 0 ? 1 : 0;
  let clockReading: string;
  if (firstCity.id === cities[1].id) {
    clockReading = 'Tu as choisi deux fois la même ville. Les deux horloges sont d’accord.';
  } else if (difference === 0) {
    clockReading = 'Les deux villes ont la même heure.';
  } else if (Math.abs(difference) === 1440) {
    clockReading = 'Les deux cadrans indiquent la même heure. Regarde les calendriers. Il y a un jour entier de décalage.';
  } else {
    clockReading = `L’horloge ${ofCity(cities[1].nameFr)} a ${duration(Math.abs(difference))} ${difference > 0 ? 'd’avance' : 'de retard'} sur celle ${ofCity(firstCity.nameFr)}.`;
  }
  const observer = useSceneObservation([utc, firstCity.id, secondId, focusCityIndex].join(), landmarks.clocks);
  const callPanel = useRef<HTMLDivElement>(null);
  function revealClocks() {
    requestAnimationFrame(() => {
      const panel = callPanel.current;
      const faces = panel?.querySelectorAll('.sky-clock');
      if (!faces?.length) return;
      if (Array.from(faces).some(face => {
        const rect = face.getBoundingClientRect();
        return rect.top < 0 || rect.bottom > window.innerHeight;
      })) panel?.scrollIntoView?.({ block: 'start', behavior: 'instant' });
    });
  }
  function chooseCity(index: number, cityId: string) {
    film.pause();
    setFocusCityIndex(index);
    setDateNotice('');
    revealClocks();
    if (!guided && index === 0) local.choose(getObserverSiteById(cityId)!);
    if (cities[index].id === cityId) return;
    setSettings(s => ({ ...s, first: index === 0 ? (guided ? cityId : 'auto') : oldDefaults && !guided ? 'auto' : s.first,
      second: index === 1 ? cityId : secondId, date: automaticDate ? 'auto' : s.date }));
    onManipulate?.();
  }
  function chooseDate(value: string) {
    if (value !== 'auto' && !validSolarDate(value)) return;
    const start = value === 'auto' ? undefined : localDateStart(value, firstCity.timeZone);
    if (start === null) {
      film.pause();
      setDateNotice('Cette date n’a pas existé dans cette ville : son calendrier a sauté un jour. Choisis la veille ou le lendemain.');
      return;
    }
    setDateNotice('');
    film.cancel();
    setLiveStart(null);
    setSettings(s => ({ ...(oldDefaults ? auto : s), date: value, startUtc: start, pinned: undefined }));
    onManipulate?.();
  }
  if (automaticDate && now === null && pinned == null) {
    return <LocalDatePending />;
  }
  return <>
    <section {...observer.controls} className="sky-story zone-lab" aria-labelledby={uid}>
    <div className="observation-intro">
      <ObservationPhoto subject="fuseaux-horaires" />
      <h2 id={uid}>Quelle heure est-il chez toi ?</h2>
      <p>Imagine que tu appelles un ami. Vous regardez chacun votre horloge au même instant. Lis les deux heures et les dates. Puis avance de six heures. Les deux horloges changent-elles ? Et l’écart entre elles, change-t-il ?</p>
    </div>
    <div className="zone-observation grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
      <div className="zone-call cosmos-anchor" ref={callPanel}>
        <div className="zone-call-action">
          <button type="button" className="tap sky-scene-action" onClick={() => {
            film.seek(film.frame >= filmEnd ? 0 : nextFrame);
            revealClocks();
          }}>{advanceLabel}</button>
          <span>{film.frame === 0 ? 'Premier appel' : duration(elapsedMinutes) + ' depuis le premier appel'}</span>
        </div>
        <div className="zone-clocks" data-same-city={firstCity.id === secondId || undefined}>{cities.map((city,i) => <div key={i}>
          <p className="zone-city-key"><span aria-hidden="true" className={i === 1 && firstCity.id !== city.id ? 'zone-diamond' : 'zone-ring'} />{city.nameFr}</p>
          <ClockFace clock={clocks[i]} />
          <div className="zone-calendar"><time dateTime={new Date(utc).toISOString()}>{clocks[i].date}{clocks[0].year !== clocks[1].year && ' ' + clocks[i].year}</time>
            {film.frame > 0 && <small>Au départ · {departure[i].time}</small>}
          </div>
          <HorizonWindow refracted distanceAu={sun.distanceAu} landscape={i ? 'village' : 'toits'} altitude={altitudes[i]} label={'Horizon illustré · ' + city.nameFr} />
          <span>{states[i] === 'crépuscule'
            ? 'Lueur à l’horizon'
            : 'Il fait ' + states[i]}</span>
          <CityPicker label={i === 0 ? 'Ma ville' : 'Ville à comparer'} site={city}
            onDetect={i === 0 && !exercise ? () => {
              setSettings(s => ({ ...s, first: 'auto', second: secondId }));
              setFocusCityIndex(0);
              local.detect();
            } : undefined} onOpen={film.pause} onSelect={site => chooseCity(i, site.id)} />
        </div>)}</div>
        {!exercise && local.note && <small role="status">{local.note}</small>}
        <p className="sky-story-readout" aria-live={film.playing ? 'off' : 'polite'}>{clockReading}
          {clocks[0].date !== clocks[1].date && ` Les calendriers affichent deux dates différentes. ${atCity(cities[ahead].nameFr, true)}, on est déjà le ${clocks[ahead].date}.`}</p>
        {cities.map((city, i) => offsetChange[i] !== 0 && (i === 0 || city.id !== firstCity.id) && <p key={city.id}>
          {atCity(city.nameFr, true)}, l’heure officielle a changé. L’horloge a {offsetChange[i] > 0 ? 'avancé' : 'reculé'} de {Math.abs(offsetChange[i])} minutes au changement d’heure. Le même temps s’est écoulé pour les deux amis.
        </p>)}
        <SkyPlayback film={film} />
        <label className="zone-slider">Parcourir la journée <input className="min-h-11 w-full cursor-pointer" type="range" min="0" max={filmEnd} value={film.frame}
          aria-valuetext={clocks.map((c,i) => cities[i].nameFr+', le '+c.date+' à '+c.time).join(', ')} onChange={e => {
            const next = e.target.valueAsNumber;
            if (next !== film.frame) { film.seek(next); onManipulate?.(); }
          }}/></label>
        <div className="zone-time"><label>Jour de départ <input className="min-h-11" type="date" min={solarDateMin} max={solarDateMax} value={date} aria-describedby={uid + '-start'}
          onChange={e => chooseDate(e.target.value)}/></label>
          {!exercise && (!automaticDate || pinned != null) && <button type="button" className="tap inline-flex min-h-11 items-center underline" onClick={() => chooseDate('auto')}>Aujourd’hui</button>}
        </div>
        {dateNotice && <p role="status">{dateNotice}</p>}
        <small id={uid + '-start'}>Premier appel {atCity(firstCity.nameFr)} le {departure[0].date} {departure[0].year} à {departure[0].time}. Choisis une date pour commencer au début de cette journée dans ta ville.</small>
      </div>
      <div className="grid gap-3">
        <DaylightGlobe onFlip={film.pause} moving={film.playing} sun={sun} cities={cities} focusCity={cities[focusCityIndex]} onAccelerationChange={setAccelerated} />
        <p className="text-sm text-slate-200">{states.includes('crépuscule')
          ? 'Dans une fenêtre où tu vois une lueur, le Soleil est sous l’horizon. Sa lumière atteint encore l’air au-dessus de la ville.'
          : states[0] === states[1] ? `En ce moment, il fait ${states[0]} dans les deux fenêtres.` : `Sur le globe, ${cities[states[0] === 'jour' ? 0 : 1].nameFr} est du côté éclairé. L’autre ville est du côté de la nuit.`}
          {' '}La Terre tourne sur elle-même. Au lever du Soleil, ta ville entre dans la partie éclairée. Au même instant, une ville de l’autre côté de la Terre peut encore être dans la nuit.</p>
        <p className="text-sm text-slate-200">Chaque région choisit l’heure de ses horloges. Une région où tout le monde suit la même heure s’appelle un fuseau horaire.</p>
      </div>
    </div>
    {observer.cap}
    {guided && <ExploreEarthLink instant={utc} city={cities[focusCityIndex].id} />}
    <details><summary className="tap inline-flex min-h-11 cursor-pointer items-center font-semibold">Comment sont calculés le ciel et les heures ?</summary>
      <p>Les deux horloges montrent le même instant. Chacune part de l’heure mondiale, appelée UTC, puis ajoute ou enlève des heures. En ce moment, {firstCity.nameFr} est à {clocks[0].offset} et {cities[1].nameFr} à {clocks[1].offset}. Le signe + veut dire qu’on ajoute des heures, le signe − qu’on en enlève. Dans certaines régions, on ajoute aussi une demi-heure ou trois quarts d’heure. Les changements d’heure dépendent du lieu et de la date.</p>
      <p>L’ordinateur calcule la hauteur du Soleil dans chaque ville. Les fenêtres montrent un horizon bien dégagé, sans montagne. Il fait jour tant qu’un bout du Soleil dépasse de l’horizon. Ensuite vient le crépuscule. Il dure jusqu’à ce que le Soleil soit à 18° sous l’horizon. Le matin aussi, le ciel s’éclaircit avant le lever du Soleil.</p>
      <p>La place du Soleil vient de la NASA pour 2026, et d’un calcul d’astronomie pour les autres années. Les images de la Terre et des lumières des villes viennent aussi de la NASA · <a className="underline" href={BLUE_MARBLE_SOURCE}>Blue Marble</a> et <a className="underline" href={BLACK_MARBLE_SOURCE}>Black Marble</a>.</p>
    </details>
  </section>{!guided && <SkyQuestions origin={origin} current="fuseaux-horaires" earth={{instant:utc,city:cities[focusCityIndex].id}}/>}</>;
}
