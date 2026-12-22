'use client';

import { LocalDatePending } from '../LocalDatePending';
import { landmarks } from '../observationLandmarks';
import { horizonLight } from '@/ui/mascotte/light';
import { useSceneObservation } from '../useSceneObservation';
import { SolarSafety } from '../SolarSafety';
import { useSearchParams } from 'next/navigation';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { getObserverSiteById } from '@/engines/cosmos/physics/constants';
import { calendarDate, solarDateMin, solarDateMax, validSolarDate, useDeviceClock, useLocalObserver } from '../localObserver';
import { subsolarPoint, solarAltitude } from '@/engines/cosmos/physics/daylight';
import { skyLightAtAltitude, solarBearing, solarRadiusDeg, sunsetForDate, visibleElevation } from '@/engines/cosmos/physics/sunset';
import { limbInclination, journeyFocus, type JourneyPosition } from '@/engines/cosmos/renderer/earthJourney';
import { ThrowOrbitLab } from './ThrowOrbitLab';
import { CapsuleReturnLab } from './CapsuleReturnLab';
import { StationLab } from './StationLab';
import { BallDropLab } from './BallDropLab';
import { earthQuestions, earthObservationHref, earthExperiment, type EarthExperiment } from '../modelTopics';
import { resolveObservatoireOrigin } from '../entryOrigin';
import { ObservationPhoto } from '../ObservationPhoto';
import { useAgeUi } from '@/ui/age';
import { CloudLight } from './CloudLight';
import { SkyQuestions } from '../SkyQuestions';
import { EarthExplorer } from './EarthExplorer';
import { createSunsetSky, SKY_FIELD_DEG } from '@/engines/cosmos/renderer/sunsetSky';
import {
  cloudCoverAt,
  nearbyCloudBank,
  sunlitHeightKm,
  cloudFilmTime,
  lastSunFrame,
  eveningWindow,
  frameForInstant,
} from '@/engines/cosmos/renderer/cloudObservation';
import { earthPreview, type EarthMap } from '@/engines/cosmos/renderer/earthSurface';
import { CLOUD_CEILING_KM } from '@/engines/cosmos/physics/earthClouds';
import type { ObserverSite } from '@/engines/cosmos/types';
import { solarClearanceInRadii } from '@/engines/cosmos/physics/earthAtmosphere';
import { useToolDraft } from '@/ui/outils/useToolDraft';
import { CityPicker } from '../CityPicker';
import { loadCloudCoverage } from '../EarthDisc';
import { filmEnd, SkyPlayback, useWorkshopPlayback } from '../SkyPlayback';
import { atCity, formatSolarNumber, ofCity, solarDraftKey, type SolarLabProps } from './solarControls';

interface Settings { city: string; date: string; second: string; manualDate?: true }
const defaults: Settings = { city: 'montreal', date: '2026-09-22', second: 'ville-1850147' };
const auto = { ...defaults, city: 'auto', date: 'auto' };
const dayMs = 86_400_000;
// Les journées civiles situées aux bornes peuvent commencer ou finir à une autre date UTC.
const observationStart = Date.parse(solarDateMin) - dayMs;
const observationEnd = Date.parse(solarDateMax) + 2 * dayMs;
function isObservationInstant(instant: unknown): instant is number {
  return typeof instant === 'number' && instant >= observationStart && instant < observationEnd;
}
function valid(value: unknown): value is Settings {
  const v = value as Partial<Settings> | null;
  return (
    !!v &&
    typeof v.city === 'string' &&
    (v.city === 'auto' || !!getObserverSiteById(v.city)) &&
    (v.second === undefined || (typeof v.second === 'string' && !!getObserverSiteById(v.second))) &&
    (v.manualDate === undefined || v.manualDate === true) &&
    typeof v.date === 'string' &&
    (v.date === 'auto' || validSolarDate(v.date))
  );
}
const horizonWidth = 720;
const horizonHeight = 290;
const horizonTop = SKY_FIELD_DEG * horizonHeight / horizonWidth;
const directions = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];
function compass(deg: number) {
  const norm = ((Math.round(deg) % 360) + 360) % 360;
  return directions[Math.round(norm / 45) % 8] + ' · ' + norm + '°';
}

function Horizon({
  site,
  utc,
  bearing,
  sun,
  altitude,
}: {
  site: ObserverSite;
  utc: number;
  bearing: number;
  sun: ReturnType<typeof subsolarPoint>;
  altitude: number;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const paint = useRef<{ frame: ImageData; render: ReturnType<typeof createSunsetSky> } | null>(null);
  useEffect(() => {
    if (!canvas.current || !('CanvasRenderingContext2D' in window)) return;
    const ctx = canvas.current.getContext('2d', { alpha: false });
    if (!ctx) return;
    if (!paint.current) {
      const frame = ctx.createImageData(canvas.current.width, canvas.current.height);
      paint.current = { frame, render: createSunsetSky(frame) };
    }
    const { frame, render } = paint.current;
    render(
      altitude,
      solarBearing(site, sun),
      bearing,
      solarRadiusDeg(sun.distanceAu),
      sun.distanceAu,
      site,
      utc,
    );
    ctx.putImageData(frame, 0, 0);
  }, [altitude, bearing, site, sun, utc]);
  const upperLimb = visibleElevation(altitude + solarRadiusDeg(sun.distanceAu));
  return (
    <figure className="sunset-horizon">
      <figcaption data-cap-detail="">Depuis {site.nameFr}</figcaption>
      <div className="sunset-sky-frame">
        <canvas
          ref={canvas}
          width={horizonWidth}
          height={horizonHeight}
          role="img"
          aria-label={`Ciel vers ${compass(bearing)}, Soleil à ${formatSolarNumber(altitude)} degrés de hauteur.`}
        />
        {upperLimb !== null && (upperLimb < horizonTop
          ? <span className="sunset-sun-label" style={{ bottom: `min(calc(100% - 1.7rem), calc(${100 * upperLimb / horizonTop}% + 3px))` }}>Soleil</span>
          : <span className="sunset-high-sun">Le Soleil est plus haut dans le ciel.</span>)}
      </div>
      <div className="sunset-horizon-line">Horizon</div>
      <div className="sunset-bearings" aria-label="Directions sur l’horizon">
        {[bearing - SKY_FIELD_DEG / 2, bearing, bearing + SKY_FIELD_DEG / 2].map((d) => (
          <span key={d}>{compass(d)}</span>
        ))}
      </div>
    </figure>
  );
}

function observation(altitude: number, hasSet: boolean, fromGround: boolean) {
  if (altitude > 3)
    return [
      'Le Soleil descend',
      fromGround ? 'Regarde le disque au-dessus du trait de l’horizon. En avançant le temps, tu le verras descendre pendant que la Terre tourne.'
        : 'Cherche le point qui marque ta ville. La caméra le suit. Avance le temps pour voir la limite entre le jour et la nuit se rapprocher du point.',
    ];
  if (!hasSet)
    return [
      'Les couleurs du soir',
      'Les rayons du Soleil traversent de plus en plus d’air. Une grande partie du bleu se disperse en chemin. Près du Soleil, l’orange et le rouge ressortent.',
    ];
  if (altitude > -3)
    return [
      'Le Soleil vient de disparaître',
      fromGround ? 'Le dernier bord du Soleil a disparu derrière l’horizon. Pourtant, tu vois encore le ciel. Plus haut, l’air reçoit toujours de la lumière et en renvoie vers toi.'
        : 'Le point de ta ville arrive du côté sombre de la Terre. Au sol, le dernier bord du Soleil vient de disparaître. Plus haut, l’air reçoit encore ses rayons.',
    ];
  if (altitude > -10)
    return [
      'La lumière reste dans le ciel',
      'L’ombre de la Terre monte dans l’air au-dessus de toi. Du côté où le Soleil vient de se coucher, cherche la dernière lueur près de l’horizon. Ce passage entre le jour et la nuit s’appelle le crépuscule.',
    ];
  return [
    'Le ciel s’assombrit',
    'Le Soleil est loin sous ton horizon. Le ciel devient assez sombre pour voir des étoiles de ce côté.',
  ];
}

// Other workshops can open this film at dawn, at noon or during the previous night.
function visitObservation(altitude: number, distanceAu: number, rising: boolean, city: string, fromGround: boolean) {
  const light = skyLightAtAltitude(altitude, distanceAu);
  if (light === 'nuit') return [`La nuit ${atCity(city)}`,
    'Ta ville se trouve dans l’ombre de la Terre. Sur le globe, cherche une ville où le Soleil est déjà levé.'];
  if (light === 'crépuscule') return rising
    ? ['Le jour se prépare', 'Le Soleil est encore sous l’horizon. Il éclaire déjà de l’air au-dessus de ta ville. Le ciel s’éclaircit.']
    : ['Le jour s’efface', 'Le Soleil a disparu derrière l’horizon. Il éclaire encore une partie de l’air au-dessus de ta ville.'];
  if (rising) return ['Le Soleil monte',
    'Ta ville tourne vers la lumière. Depuis le sol, tu vois le Soleil monter. Regarde la hauteur qu’il gagne au fil de la matinée.'];
  return observation(altitude, false, fromGround);
}

function cloudObservation(altitude: number, solarRadius: number, rising: boolean) {
  if (rising && altitude > solarRadius) return ['Les ombres raccourcissent',
    'Plus le Soleil monte, plus l’ombre d’un nuage tombe près de lui. Décoche puis recoche « Afficher les ombres des nuages au sol » pour comparer.'];
  if (rising && altitude >= -solarRadius) return ['Le Soleil se lève au sol',
    'Les sommets des nuages ont reçu les premiers rayons. Maintenant le disque solaire apparaît aussi au niveau du sol.'];
  if (rising && sunlitHeightKm(altitude + solarRadius) <= CLOUD_CEILING_KM) return ['Les premiers sommets éclairés',
    'Le sol est encore dans l’ombre. En hauteur, les premiers rayons du Soleil passent déjà au-dessus de l’arrondi de la Terre.'];
  if (altitude > solarRadius)
    return [
      'Où tombe l’ombre du nuage ?',
      'Repère une éclaircie entre deux nuages. Décoche puis recoche « Afficher les ombres des nuages au sol ». Avance le temps pour voir les ombres s’allonger dans l’éclaircie.',
    ];
  if (altitude >= -solarRadius)
    return [
      'Le Soleil touche l’horizon',
      'Au centre de la vue, une partie du disque solaire passe sous l’horizon du sol. Vu du haut d’un nuage, il est encore entier au-dessus de l’horizon.',
    ];
  const height = sunlitHeightKm(altitude);
  if (height < CLOUD_CEILING_KM)
    return [
      'Le sol est dans l’ombre. Et là-haut ?',
      `Au centre de la vue, la Terre cache le Soleil au sol. Vers ${formatSolarNumber(height)} km de haut, la moitié du disque solaire dépasse de l’horizon. Les nuages les plus hauts gardent la lumière le plus longtemps.`,
    ];
  if (sunlitHeightKm(altitude + solarRadius) <= CLOUD_CEILING_KM)
    return ['Un dernier rayon', 'Le bord du Soleil peut encore dépasser l’horizon des plus hauts nuages.'];
  return [
    'La nuit a rattrapé les sommets',
    'Même au sommet du plus haut nuage du dessin, la Terre cache maintenant le Soleil. Le ciel envoie encore une faible lumière vers les nuages.',
  ];
}

export function SunsetLab({ guided = false, exercise = false, onManipulate }: SolarLabProps) {
  const young = useAgeUi().band === 'explorateur';
  const id = useId();
  const draftKey = solarDraftKey('crepuscule', guided, exercise);
  const [saved, setSettings] = useToolDraft(draftKey, exercise ? defaults : auto, valid);
  const routeQuery = useSearchParams();
  const query = exercise ? null : routeQuery;
  const now = useDeviceClock();
  const [entrySite, setEntrySite] = useState<ObserverSite | null>(null);
  const sharedCity = getObserverSiteById(query?.get('ville') ?? '');
  const oldDefaults = !exercise && !saved.manualDate && saved.city === defaults.city
    && saved.date === defaults.date && (saved.second ?? defaults.second) === defaults.second;
  const [locateHere, setLocateHere] = useState(false);
  const [editingOrbitPlace, setEditingOrbitPlace] = useState(false);
  const local = useLocalObserver(!exercise && (!sharedCity || locateHere), !oldDefaults ? saved.city : undefined);
  const workshopSite = guided && !oldDefaults && saved.city !== 'auto' ? getObserverSiteById(saved.city) : null;
  const site = entrySite ?? workshopSite ?? (exercise ? getObserverSiteById(defaults.city)! : local.site);
  const autoDate = !exercise && (saved.date === 'auto' || oldDefaults);
  const [entryDate, setEntryDate] = useState<string | null>(null);
  const [savedArrival, saveArrival] = useToolDraft<number | null>(draftKey + '/arrivee', null, (v): v is number | null =>
    v === null || isObservationInstant(v));
  const [arrival, setArrival] = useState<number | null>(guided && !exercise ? savedArrival : null);
  const arrivalDate = guided && arrival !== null ? calendarDate(arrival, site.timeZone) : null;
  const settings = { ...saved, city: site.id, date: entryDate ?? arrivalDate ?? (autoDate && now !== null ? calendarDate(now, site.timeZone)
    : saved.date === 'auto' ? defaults.date : saved.date) };
  const [position, setPosition] = useState<JourneyPosition>(() => {
    const bounded = (value?: string | null) => Math.max(0, Math.min(1, Number(value) / 100 || 0));
    return {
      zoom: query?.get('vue') === 'nuages' ? 1 : bounded(query?.get('zoom')),
      limb: bounded(query?.get('inclinaison')),
      point: null,
    };
  });
  const view = query?.get('vue');
  const [experiment, setExperiment] = useState<EarthExperiment>(guided ? null : earthExperiment(view));
  const ball = experiment !== null;
  const orbitalDeparture = experiment === 'orbite-lune' || experiment === 'station' || experiment === 'retour' || experiment === 'bouclier';
  // Keep the timeline when walking between the evening and the ground experiments.
  const [openingSunAltitude] = useState(() => !guided && earthExperiment(view) ? 32 : 8);
  const heading = useRef<HTMLHeadingElement>(null);
  const origin = resolveObservatoireOrigin(routeQuery?.get('depuis')).origin;
  useEffect(() => {
    setExperiment(guided ? null : earthExperiment(view));
  }, [view, guided]);
  const [sky, setSky] = useState(query?.get('ciel') === '1');
  const [showGroundShadows, setShowGroundShadows] = useState(true);
  const clouds = !sky && position.zoom >= 0.73 && limbInclination(position) < 0.5;
  const event = useMemo(() => sunsetForDate(site, settings.date, openingSunAltitude, true), [site, settings.date, openingSunAltitude]);
  const [cloudHeight, saveCloudHeight] = useToolDraft(draftKey + '/nuage', 6, (v): v is number =>
    typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 12);
  const stops = useMemo(
    () => (event.kind === 'sunset' ? eveningWindow(event.stops, arrival) : null),
    [event, arrival],
  );
  const city = useMemo(() => ({ latitude: site.latitudeDeg, longitude: site.longitudeDeg }), [site]);
  const [coverage, setCoverage] = useState<EarthMap | null>(null);
  useEffect(() => {
    if (!('CanvasRenderingContext2D' in window)) return;
    let active = true;
    function load() {
      void loadCloudCoverage()
        .then((map) => {
          if (active && map) setCoverage(map);
        })
        .catch(() => {});
    }
    load();
    window.addEventListener('online', load);
    return () => {
      active = false;
      window.removeEventListener('online', load);
    };
  }, []);
  const material = useMemo(() => coverage ?? earthPreview().material, [coverage]);
  const bank = useMemo(() => nearbyCloudBank(city, material), [city, material]);
  const focus = useMemo(() => journeyFocus(position, city, bank), [position, city, bank]);
  const [accelerated, setAccelerated] = useState(false);
  const cloudLocation = clouds || (position.point && !sky) ? focus : city;
  const summitFrame = useMemo(
    () => event.kind === 'sunset' ? lastSunFrame(event.stops, cloudLocation) : null,
    [event, cloudLocation],
  );
  const eveningSteps = useMemo(() => {
    if (!stops || event.kind !== 'sunset') return undefined;
    const frames = stops.map((_, i) => i * filmEnd / (stops.length - 1));
    if (summitFrame !== null) {
      const summit = frameForInstant(stops, cloudFilmTime(event.stops, summitFrame));
      if (!frames.some(f => Math.abs(f - summit) < 0.001)) frames.push(summit);
    }
    return frames.sort((a, b) => a - b);
  }, [stops, event, summitFrame]);
  function compareCloudAt(target: number) {
    if (!onManipulate || !stops) return;
    const sunlight = subsolarPoint(cloudFilmTime(stops, target));
    const h = solarAltitude(cloudLocation.latitude, cloudLocation.longitude, sunlight);
    const r = solarRadiusDeg(sunlight.distanceAu);
    if (solarClearanceInRadii(h, 1, r) <= -1 && solarClearanceInRadii(h, 12, r) >= 1) onManipulate();
  }
  const film = useWorkshopPlayback(draftKey, guided, compareCloudAt,
    eveningSteps?.[1] ?? 30, accelerated, eveningSteps, 7);
  useEffect(() => {
    if (ball && film.playing) film.pause();
  }, [ball, film.playing]);
  const clock = useMemo(
    () => new Intl.DateTimeFormat('fr-FR', { timeZone: site.timeZone, hour: '2-digit', minute: '2-digit' }),
    [site.timeZone],
  );
  const localDate = useMemo(
    () => new Intl.DateTimeFormat('fr-FR', { timeZone: site.timeZone, day: 'numeric', month: 'long' }),
    [site.timeZone],
  );
  const utc = stops
    ? cloudFilmTime(stops, film.frame)
    : (arrival ?? (event.kind !== 'sunset' ? event.instant : event.stops[0]));
  const sun = useMemo(() => subsolarPoint(utc), [utc]);
  const altitude = solarAltitude(site.latitudeDeg, site.longitudeDeg, sun);
  const light = useMemo(() => ({ site, utc, altitude, sun }), [site, utc, altitude, sun]);
  const inEvening = event.kind === 'sunset' && utc >= event.stops[0] && utc <= event.stops[4];
  const bearing = inEvening ? event.bearing : solarBearing(site, sun);
  const laterSun = useMemo(() => subsolarPoint(utc + 60000), [utc]);
  const rising = solarAltitude(site.latitudeDeg, site.longitudeDeg, laterSun) > altitude;
  const cloudAltitude = solarAltitude(focus.latitude, focus.longitude, sun);
  const clearCenter = clouds && position.point && cloudCoverAt(material, focus) < 0.08;
  const lightAllNight = event.kind === 'sunset' && Math.abs(utc - event.stops[4]) < 1000 && altitude > -17.99;
  const [title, explanation] = clearCenter
    ? [
        'Une éclaircie',
        `Au centre de cette vue, il n’y a pas de nuage. Choisis « Les nuages de près » pour aller voir des nuages près ${ofCity(site.nameFr)}.`,
      ]
    : !sky && limbInclination(position) > 0.5 && !position.point
      ? (altitude >= 3
        ? ['Le bord de la Terre', 'Suis le bord courbe du globe. Le mince ruban lumineux est de l’air éclairé par le Soleil. Au-dessus, tu vois le noir de l’espace.']
        : altitude > -5
          ? (rising ? ['L’aube vue de profil', 'Du côté où le jour arrive, l’air est déjà éclairé au-dessus du sol. Suis ce ruban de lumière au bord de la Terre.']
            : ['Le coucher vu de profil', 'Suis le bord arrondi de la Terre vers le côté sombre. Le sol passe dans l’ombre. Juste au-dessus, un mince ruban d’air reste éclairé. Le noir au-dessus du ruban, c’est l’espace.'])
          : ['Du côté de la nuit', 'Ta ville est passée du côté de la nuit. Le bord de la Terre s’assombrit aussi. Reviens au coucher pour retrouver le ruban de lumière.'])
    : clouds
      ? cloudObservation(cloudAltitude, solarRadiusDeg(sun.distanceAu), solarAltitude(focus.latitude, focus.longitude, laterSun) > cloudAltitude)
      : position.point && !sky
        ? [
            'Le Soleil vu de cet endroit',
            `Au centre de la vue, le Soleil se trouve à ${formatSolarNumber(Math.abs(cloudAltitude))}° ${cloudAltitude >= 0 ? 'au-dessus de' : 'sous'} l’horizon. L’horloge indique toujours l’heure ${ofCity(site.nameFr)}.`,
          ]
        : lightAllNight ? ['Une nuit de crépuscule', 'C’est le moment le plus sombre de cette nuit dans ta ville. Le Soleil reste assez près de l’horizon pour éclairer une partie du ciel. Puis le matin arrive.']
        : inEvening ? observation(altitude, utc >= event.stops[2], sky)
        : visitObservation(altitude, sun.distanceAu, rising, site.nameFr, sky);
  const second = getObserverSiteById(settings.second ?? defaults.second)!;
  const comparisonClock = useMemo(
    () =>
      new Intl.DateTimeFormat('fr-FR', {
        timeZone: second.timeZone,
        hour: '2-digit',
        minute: '2-digit',
        day: 'numeric',
        month: 'long',
      }),
    [second.timeZone],
  );
  const absence =
    event.kind === 'partial'
      ? [
          'Choisis une autre date',
          'Nous ne connaissons pas la place du Soleil pour toute cette journée.',
        ]
      : event.kind === 'no-sunset' && event.state === 'above'
        ? ['Le Soleil de minuit', `${atCity(site.nameFr, true)}, le Soleil reste au-dessus de l’horizon, même à minuit.`]
        : event.kind === 'no-sunset' && event.state === 'below'
          ? [
              'La nuit polaire',
              `${atCity(site.nameFr, true)}, le Soleil reste sous l’horizon, même au milieu de la journée. Le ciel peut quand même s’éclaircir vers midi.`,
            ]
          : ['Aucun coucher ce jour-là', `${atCity(site.nameFr, true)}, le Soleil ne se couche pas à cette date.`];
  function arrive(next: ObserverSite, instant: number, point: JourneyPosition['point'] = null) {
    const date = calendarDate(instant, next.timeZone);
    const evening = sunsetForDate(next, date, openingSunAltitude, true);
    setArrival(instant);
    if (guided) saveArrival(instant);
    setPosition((p) => ({ ...p, point }));
    if (guided) setSettings((s) => ({ ...(oldDefaults ? auto : s), city: next.id }));
    setEntrySite(next);
    setEntryDate(date);
    film.cue(
      evening.kind === 'sunset' ? frameForInstant(eveningWindow(evening.stops, instant), instant) : 0,
    );
  }
  const entry = query?.get('instant'),
    entryCity = query?.get('ville'),
    entryLat = query?.get('lat'),
    entryLon = query?.get('lon');
  const previousEntry = useRef<string | null>(null);
  useEffect(() => {
    const key = [entry, entryCity, entryLat, entryLon].join('|');
    if (!entry) {
      if (!entryCity && previousEntry.current !== null && previousEntry.current !== key) {
        previousEntry.current = null;
        setEntrySite(null); setEntryDate(null); setArrival(null); film.cancel();
      }
      if (entryCity && previousEntry.current !== key && getObserverSiteById(entryCity)) {
        previousEntry.current = key;
        setEntrySite(getObserverSiteById(entryCity)!);
      }
      return;
    }
    const instant = Date.parse(entry);
    if (
      previousEntry.current === key ||
      !isObservationInstant(instant)
    )
      return;
    previousEntry.current = key;
    const lat = Number(entryLat),
      lon = Number(entryLon);
    const point =
      entryLat &&
      entryLon &&
      Number.isFinite(lat) &&
      Number.isFinite(lon) &&
      Math.abs(lat) <= 90 &&
      Math.abs(lon) <= 180
        ? { latitude: lat, longitude: lon }
        : null;
    arrive(sharedCity ?? local.site, instant, point);
  }, [entry, entryCity, entryLat, entryLon, local.site]);
  function viewHref(destination: EarthExperiment) {
    return earthObservationHref(origin, utc, site.id, position.point ?? undefined, {
      ...position,
      sky,
      view: destination,
    });
  }
  const observer = useSceneObservation([utc, site.id, position.zoom, position.limb, position.point?.longitude, position.point?.latitude, sky, showGroundShadows].join(), landmarks.sunset, horizonLight(clouds || (position.point && !sky) ? cloudAltitude : altitude));
  function changeView(destination: EarthExperiment) {
    film.pause();
    setExperiment(destination);
    const url = new URL(viewHref(destination), window.location.href);
    previousEntry.current = ['instant', 'ville', 'lat', 'lon'].map((k) => url.searchParams.get(k)).join('|');
    if (window.location.href !== url.href) window.history.pushState(null, '', url);
    requestAnimationFrame(() => heading.current?.focus({ preventScroll: false }));
  }
  function releaseSharedInstant(city?: string | null) {
    film.cancel();
    setEntryDate(null);
    setArrival(null);
    if (guided) saveArrival(null);
    const url = new URL(window.location.href);
    const params = url.searchParams;
    for (const parameter of ['instant', 'lat', 'lon']) params.delete(parameter);
    if (city !== undefined) {
      if (city === null) params.delete('ville');
      else if (params.has('ville')) params.set('ville', city);
    }
    previousEntry.current = ['instant', 'ville', 'lat', 'lon'].map(key => params.get(key)).join('|');
    if (url.href !== window.location.href) window.history.replaceState(null, '', url);
  }
  function chooseCity(next: ObserverSite) {
    if (next.id === site.id) return;
    if (!exercise) local.choose(next);
    setEntrySite(next);
    setPosition(p => ({ ...p, point: null }));
    releaseSharedInstant(next.id);
    setSettings(s => ({ ...(oldDefaults ? auto : s), city: guided || exercise ? next.id : 'auto' }));
  }
  function chooseDate(date: string) {
    releaseSharedInstant();
    setSettings(s => ({
      ...(oldDefaults ? auto : s),
      date,
      manualDate: date === 'auto' ? undefined : true,
    }));
  }
  const placeSettings = (
        <div>
          <p className="mb-2 text-sm">{experiment
            ? 'Choisis une ville ou un autre jour pour changer le ciel de départ. Tu peux refaire la même expérience sous un autre éclairage.'
            : 'Tu peux changer de ville ou de date. Essaie juin, puis décembre : à quelle heure le Soleil se couche-t-il ?'}</p>
          <div className="sunset-place"
            onFocusCapture={() => { if (orbitalDeparture) setEditingOrbitPlace(true); }}
            onBlurCapture={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setEditingOrbitPlace(false); }}>
          <CityPicker label="Ma ville" site={site} locationNote={!exercise && !entrySite ? local.note : undefined}
            onDetect={!exercise ? () => {
              setLocateHere(true); setEntrySite(null); releaseSharedInstant(null);
              setSettings(s => ({ ...(oldDefaults ? auto : s), city: 'auto' })); local.detect();
            } : undefined} onOpen={film.pause} onSelect={chooseCity} />
          <label>
            Le{' '}
            <input
              aria-label={ball ? 'Date de l’observation' : 'Date du coucher de soleil'}
              type="date"
              min={settings.date < solarDateMin ? settings.date : solarDateMin}
              max={settings.date > solarDateMax ? settings.date : solarDateMax}
              value={settings.date}
              onChange={(e) => {
                if (validSolarDate(e.target.value)) chooseDate(e.target.value);
              }}
            />
          </label>
          {!exercise && (!autoDate || entryDate || arrival !== null) && <button className="underline" type="button" onClick={() => chooseDate('auto')}>Aujourd’hui</button>}
          </div>
        </div>
  );
  if (autoDate && now === null && entryDate === null && arrivalDate === null) {
    return <LocalDatePending />;
  }
  return (
    <>
      <section {...(experiment ? {} : observer.controls)} className="sky-story sunset-story" aria-labelledby={id}>
        <header className="observation-intro">
          <ObservationPhoto subject={experiment ?? 'crepuscule'} />
          <h2 id={id} ref={heading} tabIndex={-1}>
            {experiment ? earthQuestions[experiment] : 'À quoi ressemble le coucher du Soleil vu de l’espace ?'}
          </h2>
          <p>
            {experiment === 'bouclier' ? (
              'Ta capsule traverse de l’air plus froid que 0 °C, pourtant son bouclier devient brûlant ! Appuie sur « Suivre l’air » pour regarder où le point entouré change de couleur.'
            ) : experiment === 'retour' ? (
              'Ta capsule tourne vite autour de la Terre. Appuie sur « Ralentir ma capsule » pour voir comment un petit freinage abaisse sa route vers le sol.'
            ) : experiment === 'station' ? (
              'Appuie sur « Lâcher le ballon ». Le ballon descend-il sous le trait blanc du mur ?'
            ) : experiment === 'orbite-lune' ? (
              'La Terre attire la Lune, comme elle attire ton ballon. Alors pourquoi la Lune ne tombe-t-elle pas sur nous ? Appuie sur « Lancer le ballon de côté » et regarde le chemin du ballon se courber.'
            ) : ball ? (
              'Appuie sur « Lâcher le ballon ». Suis le bas du ballon sur la règle à droite.'
            ) : (
              <>
                {event.kind === 'sunset'
                  ? young
                    ? 'La Terre tourne, et le soir arrive dans ta ville. Appuie sur « Voir le coucher depuis l’espace ». Cherche le petit ruban de lumière au bord de la Terre : c’est de l’air éclairé par le Soleil.'
                    : 'Appuie sur « Voir le coucher depuis l’espace » pour repérer le fin ruban d’air éclairé au bord de la Terre.'
                  : young
                    ? 'Cherche ta ville sur le globe. Le Soleil s’y couche-t-il tous les soirs ?'
                    : 'Repère ta ville sur le globe : le Soleil s’y couche-t-il tous les jours de l’année ?'}
              </>
            )}
          </p>
        </header>
        {young || experiment ? <details className="text-sm"><summary className="tap cursor-pointer font-semibold">Changer de ville ou de date</summary>{placeSettings}</details> : placeSettings}
        {ball && (
          <div className="drop-city-time">
            {orbitalDeparture ? 'Heure au départ ' : 'Heure '}{atCity(site.nameFr)} · <time dateTime={new Date(utc).toISOString()}>{clock.format(utc)}</time>
          </div>
        )}
        {ball ? (
          <>
            <BallDropLab
              active={experiment === 'ballon'}
              light={light}
              nextHref={viewHref('orbite-lune')}
              onOrbit={() => changeView('orbite-lune')}
              onReturn={() => changeView(null)}
            />
            {experiment !== 'ballon' && (
              <ThrowOrbitLab
                editingPlace={editingOrbitPlace}
                active={experiment === 'orbite-lune'}
                light={light}
                nextHref={viewHref('station')}
                onStation={() => changeView('station')}
                onReturn={() => changeView('ballon')}
              />
            )}
            {(experiment === 'station' || experiment === 'retour' || experiment === 'bouclier') && (
              <StationLab
                editingPlace={editingOrbitPlace}
                active={experiment === 'station'}
                nextHref={viewHref('retour')}
                onCapsule={() => changeView('retour')}
                light={light}
                onReturn={() => changeView('orbite-lune')}
              />
            )}
            {(experiment === 'retour' || experiment === 'bouclier') && (
              <CapsuleReturnLab
                editingPlace={editingOrbitPlace}
                light={light}
                onReturn={() => changeView('station')}
                heating={experiment === 'bouclier'}
                nextHref={viewHref('bouclier')}
                onHeat={() => changeView('bouclier')}
                onFlight={() => changeView('retour')}
              />
            )}
          </>
        ) : (
          <>
            <EarthExplorer
              city={city}
              cityName={site.nameFr}
              bank={bank}
              bankDistance={bank.distanceKm}
              position={position}
              onPosition={setPosition}
              sky={sky}
              onSky={setSky}
              moving={film.playing}
              sun={sun}
              bearing={bearing}
              shadows={showGroundShadows}
              onAccelerationChange={setAccelerated}
              onPause={film.pause}
              onSunset={event.kind === 'sunset' && stops ? () => film.seek(frameForInstant(stops, event.stops[2])) : undefined}
              observation={event.kind === 'sunset' && <div className="sunset-caption" aria-live={film.playing ? 'off' : 'polite'}>
                <h3>{title}</h3><p>{explanation}</p>
              </div>}
              clock={
                <div className="sunset-clock">
                  <time dateTime={new Date(utc).toISOString()}>{clock.format(utc)}</time>
                  <span>
                    {localDate.format(utc)} · {site.nameFr}
                  </span>
                </div>
              }
              horizon={<Horizon site={site} utc={utc} bearing={solarBearing(site, sun)} sun={sun} altitude={altitude} />}
            />
            {sky && <SolarSafety scene="coucher" />}
            {observer.cap}
            {clouds && (
              <label className="sunset-shadow-control">
                <input
                  type="checkbox"
                  checked={showGroundShadows}
                  onChange={(e) => setShowGroundShadows(e.target.checked)}
                />
                Afficher les ombres des nuages au sol
              </label>
            )}
            {event.kind === 'sunset' && (
              <div className="sunset-controls">
                <SkyPlayback film={film} />
                <label>
                  Parcourir le soir
                  <input
                    type="range"
                    min="0"
                    max={filmEnd}
                    step="1"
                    value={film.frame}
                    aria-valuetext={clock.format(utc)}
                    onChange={(e) => {
                      film.seek(e.target.valueAsNumber);
                    }}
                  />
                </label>
              </div>
            )}
            {event.kind === 'sunset' ? (
              <>
                <div className="sunset-stops" aria-label="Instants à observer">
                  {[
                    ['Avant le coucher', 0],
                    ['Soleil bas', 30],
                    ['Au coucher', 60],
                    ...(summitFrame !== null ? [[!guided && clouds ? 'Ombre au sol, lumière en hauteur' : 'Juste après le coucher', summitFrame]] : []),
                    ['Après le coucher', 90],
                    ['Fin du soir', 120],
                  ].sort((a, b) => Number(a[1]) - Number(b[1])).map(([label, f]) => (
                    <button
                      key={label}
                      type="button"
                      aria-pressed={
                        Math.abs(
                          film.frame - frameForInstant(stops!, cloudFilmTime(event.stops, Number(f))),
                        ) < 0.001
                      }
                      onClick={() => {
                        const next = frameForInstant(stops!, cloudFilmTime(event.stops, Number(f)));
                        if (next === film.frame) return;
                        film.seek(next);
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <div className="sunset-caption" role="status">
                <h3>{absence[0]}</h3>
                <p>{absence[1]}</p>
                <button
                  type="button"
                  onClick={() =>
                    chooseDate(settings.date === '2026-03-20' ? '2026-09-22' : '2026-03-20')
                  }
                >
                  Essayer un équinoxe
                </button>
              </div>
            )}
            {guided && summitFrame === null && <div className="sunset-caption">
              <p>Pour comparer le nuage bas et le nuage haut, il faut un soir où l’ombre passe entre les deux. Tu peux essayer un autre jour ou observer ce moment à Montréal.</p>
              <button type="button" onClick={() => arrive(getObserverSiteById('montreal')!, Date.UTC(2026, 8, 22, 22, 56))}>
                Observer le soir à Montréal
              </button>
            </div>}
            <CloudLight
              altitude={clouds || (position.point && !sky) ? cloudAltitude : altitude}
              place={clouds || (position.point && !sky) ? 'au centre de la vue' : 'au-dessus ' + ofCity(site.nameFr)}
              solarRadius={solarRadiusDeg(sun.distanceAu)}
              playing={film.playing}
              initialHeight={guided ? cloudHeight : undefined}
              onChangeHeight={height => {
                film.pause();
                if (guided) saveCloudHeight(height);
                compareCloudAt(film.frame);
              }}
            />
            {!guided && (
              <button className="earth-ground-link" type="button" onClick={() => changeView('ballon')}>
                Descendre sur le terrain {ofCity(site.nameFr)} pour lâcher un ballon
              </button>
            )}
            <details className="earth-compare">
              <summary>Quelle heure est-il ailleurs au même instant&nbsp;?</summary>
              <div>
                <CityPicker
                  label="Ville à comparer"
                  onOpen={film.pause}
                  site={second}
                  onSelect={(s) => setSettings((old) => ({ ...old, second: s.id }))}
                />
                <time dateTime={new Date(utc).toISOString()}>{comparisonClock.format(utc)}</time>
                <span>
                  {skyLightAtAltitude(solarAltitude(second.latitudeDeg, second.longitudeDeg, sun), sun.distanceAu) === 'jour'
                    ? 'Là-bas, il fait jour : le Soleil est au-dessus de l’horizon.'
                    : 'Là-bas, le Soleil est sous l’horizon.'}
                </span>
              </div>
            </details>
            <details>
              <summary>D’où viennent les couleurs du soir&nbsp;?</summary>
              <p>
                Quand le Soleil est bas, sa lumière traverse plus d’air pour arriver jusqu’à toi. L’air disperse beaucoup de lumière bleue sur le côté. Il reste surtout du rouge et de l’orange dans la lumière qui vient du Soleil.
              </p>
              <details><summary>Comment ce dessin est-il calculé ?</summary><p>
                La place du Soleil vient de la NASA pour 2026, et d’un calcul d’astronomie pour les autres années. L’ordinateur calcule
                ensuite comment l’air et ses poussières renvoient la lumière dans tous les sens. Il compte aussi la lumière que
                le ciel renvoie vers le sol et les nuages. Le dessin vu du sol montre un ciel sans nuage, au bord de la mer.
                L’air courbe un peu les rayons du Soleil : le calcul en tient compte. Les nuages sont placés d’après une carte de
                la Terre, mais leur forme et leur hauteur, entre 1 et 14 km, sont inventées. La vue de près montre des nuages
                proches de la ville choisie. Les étoiles viennent d’un vrai catalogue, celui du satellite Hipparcos.
              </p></details>
            </details>
          </>
        )}
      </section>
      {!guided && (
        <SkyQuestions
          origin={origin}
          current={experiment ?? 'crepuscule'}
          earthHref={viewHref}
          onEarthView={changeView}
        />
      )}
    </>
  );
}
