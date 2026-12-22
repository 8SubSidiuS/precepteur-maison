'use client';
import { tritonStationKeys } from '@/engines/cosmos/renderer/triton';
import {SaturnSpectrum} from './SaturnSpectrum';
import type {SaturnBand} from '@/engines/cosmos/renderer/saturnWeather';
import {NeptuneSpectrum} from './NeptuneSpectrum';
import type {NeptuneBand} from '@/engines/cosmos/renderer/neptuneWeather';
import {innerKeys} from '@/engines/cosmos/renderer/innerIceFlight';
import {dioneKeys} from '@/engines/cosmos/renderer/dioneFlight';
import {iceVisitKeys} from '@/engines/cosmos/renderer/enceladus';
import { titanVisitKeys } from '@/engines/cosmos/renderer/titanFlight';
import { neptuneDaylight, neptuneVisitKeys } from '@/engines/cosmos/renderer/neptuneFlight';
import { venusVisitKeys } from '@/engines/cosmos/renderer/venusFlight';
import { VenusSpectrum } from './VenusSpectrum';
import type { VenusBand } from '@/engines/cosmos/renderer/venusClouds';
import { mercuryVisitKeys,raditladiMorning,hokusaiMorning } from '@/engines/cosmos/renderer/mercuryFlight';
import { isPlutoBody } from '@/engines/cosmos/physics/plutoSystem';
import { horizonsKeys } from '@/engines/cosmos/renderer/horizonsFlight';
import { HorizonsPortrait } from './HorizonsPortrait';
import { RadarSurvey } from './RadarSurvey';
import { radarKeys } from '@/engines/cosmos/renderer/surfaceRadar';
import { EarthTerrainSurvey } from './EarthTerrainSurvey';
import { terrainKeys } from '@/engines/cosmos/renderer/earthTerrainFlight';
import {TvashtarEncounter} from './TvashtarEncounter';
import {CassiniMoons} from './CassiniMoons';
import {UranusEncounter} from './UranusEncounter';
import {isUranianMoon,type UranianMoonId} from '@/engines/cosmos/renderer/uranianSites';
import { isMartianMoon, martianSites, type MartianMoonId } from '@/engines/cosmos/renderer/martianSites';
import {marsVisitKeys,olympusMorning,syrtisMorning} from '@/engines/cosmos/renderer/marsFlight';
import {isSaturnMoon,saturnMoonName,type SaturnMoonId} from '@/engines/cosmos/renderer/saturnSites';

import {jovianDaylight,spotVisit} from '@/engines/cosmos/renderer/jovianAtmosphereFlight';
import {isDustId,type DustId} from '@/engines/cosmos/renderer/localDust';
import { LocalDatePending } from '../LocalDatePending';
import { usePlanetariumToday } from '../usePlanetariumToday';

import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { Navigation, Maximize, Minimize, Aperture, ArrowLeft, ArrowRight, Crosshair, Map, Minus, Orbit, Pause, Play, Plus, Telescope } from 'lucide-react';
import {
  dateAtPlanetariumDay,
  planetariumDayAtDate,
  planetariumEnd,
  planetariumUtcMs,
  planetariumStart,
  planetariumDays,
} from '@/engines/cosmos/labs/planetarium';
import { brightSkyHorizonLy } from '@/engines/cosmos/renderer/flightPhotometry';
import { galilean, isMoon, moonIds, moonSites, type MoonId } from '@/engines/cosmos/physics/galilean';
import { findIoShadow, jovianView, moonStates, siteDaylight } from '@/engines/cosmos/renderer/jovianSystem';
import { binaryFor, binarySystems, type BinaryId } from '@/engines/cosmos/physics/binaryStars';
import { isStar, stellarNeighbours, starStops } from '@/engines/cosmos/physics/stellarNeighbours';
import { atlasStarCatalogueSource } from '@/engines/cosmos/galaxies/atlas-stars';
import { isPlanetId } from '@/engines/cosmos/labs/planets';
import { atlasGalaxies } from '@/engines/cosmos/galaxies/atlas';
import { AU_METERS } from '@/engines/cosmos/physics/constants';
import { add3, scale3, norm3, sub3 } from '@/engines/cosmos/physics/ephemeris';
import {
  arrival,
  plutoHazeCamera,
  bodyFrame,
  flightNames,
  flightIds,
  solarStops,
  galaxyStops,
  isGalaxy,
  isFlightBody,
  auPerLightYear,
  diskOffset,
  diskOrientation,
  diskInclination,
  nearFlightDistance,
  type FlightBody,
  cameraInFlight,
  earthCoordinates,
  flightCamera,
  flightDepartureEnd,
  flightApproachStart,
  flightFarDistance,
  flightWorld,
  orbitCamera,
  type CameraPose,
} from '@/engines/cosmos/renderer/planetFlight';

import { FocusShell } from '@/ui/shell/FocusShell';
import { deLabel } from '@/ui/text';
import { useAgeUi } from '@/ui/age';
import { useCalmMotion } from '@/ui/hooks';
import { useFamilyStore } from '@/stores/useFamilyStore';
import { useToolDraft } from '@/ui/outils/useToolDraft';
import { ObservatoryNavigation } from '../ObservatoryNavigation';
import { resolveObservatoireOrigin } from '../entryOrigin';
import { earthObservationHref, modelHref } from '../modelTopics';
import {isSpacecraft, type SpacecraftId} from '@/engines/cosmos/physics/webb';
import {isProxima,type ProximaId} from '@/engines/cosmos/physics/proxima';
import { isTrappist, type TrappistId } from '@/engines/cosmos/physics/trappist';
import { FlightSky } from './FlightSky';
import { cygnusNursery, dr21OverviewDistance, localArmView } from '@/engines/cosmos/renderer/measuredNurseries';
import { milkyWayArmSource } from '@/engines/cosmos/galaxies/milky-way-arms';
import { southFibres, southFibreOffset, southNeighbourAt, southRadioView } from '@/engines/cosmos/renderer/dr21South';
import {CrabSpectrum} from './CrabSpectrum';
import type {CrabBand} from '@/engines/cosmos/renderer/crabSurvey';
import { crabNebula } from '@/engines/cosmos/renderer/crabNebula';
import { herculesCluster } from '@/engines/cosmos/renderer/herculesCluster';
import { pickFlightRegion } from '@/engines/cosmos/renderer/galaxyDisk';
import {
  nurseryToVisit,
  nurseryFibreOffset,
  nurseryFibreLengthAu,
  nurseryDustView,
  nurseryWallView,
  pickNursery,
  type StellarNursery,
} from '@/engines/cosmos/renderer/galaxyRegions';
import type { Vec3 } from '@/engines/cosmos/types';
import { pointOnFibre, type FibrePath } from '@/engines/cosmos/renderer/dustFibres';
import { flightMinute, flightTimestamp, readFlightTimestamp } from '@/engines/cosmos/labs/flightTime';
import { FlightClock } from './FlightClock';
import dynamic from 'next/dynamic';
import { FlightMap, named } from './FlightMap';

const HorizonsSurvey = dynamic(()=>import('./HorizonsSurvey').then(m=>m.HorizonsSurvey),{ssr:false});
const spriteBodies: readonly FlightBody[] = [...solarStops.filter(id=>!isPlutoBody(id)),...galaxyStops];
const FreePilot = dynamic(() => import('./FreePilot').then(module => module.FreePilot), { ssr:false });
const HalleyFlight = dynamic(() => import('./HalleyFlight').then(module => module.HalleyFlight), { ssr:false });
const BinaryVoyage = dynamic(() => import('./BinaryVoyage').then(module => module.BinaryVoyage), { ssr:false });
const Perseverance = dynamic(() => import('./Perseverance').then(module => module.Perseverance), { ssr: false });
const MarsSurvey = dynamic(() => import('./MarsSurvey').then(module => module.MarsSurvey), { ssr: false });

type Trip = {
  start: CameraPose;
  from: FlightBody | null;
  to: FlightBody;
  progress: number;
  playing: boolean;
  duration: number;
};
type Visit = { manualDay?: boolean; planet: FlightBody; visited: FlightBody[]; day: number };
const initial: Visit = { planet: 'earth', visited: [], day: 0 };
const valid = (v: unknown): v is Visit => {
  const value = v as Visit | null;
  return (
    !!value &&
    isFlightBody(value.planet) &&
    Array.isArray(value.visited) &&
    value.visited.every(isFlightBody) &&
    new Set(value.visited).size === value.visited.length &&
    Number.isFinite(value.day) &&
    value.day >= 0 &&
    value.day <= planetariumDays
  );
};
const clues: Record<FlightBody, string> = {
  'alpha-centauri-a': 'Compare sa teinte à celle du Soleil. La surface de cette voisine est à peu près aussi chaude que la sienne.',
  'sirius-a': 'Observe son éclat blanc bleuté. La surface de Sirius A est bien plus chaude que celle du Soleil.',
  'alpha-centauri-b': 'C’est la plus petite des deux étoiles brillantes d’Alpha Centauri. Sa surface est plus orangée que celle de sa compagne.',
  'sirius-b': 'C’est une naine blanche, le reste d’une étoile éteinte. Elle est plus petite que la Terre, et sa surface dépasse 25 000 °C.',
  arcturus: 'Observe sa lumière orangée. Cette géante est plus froide en surface que le Soleil. Son rayon est environ vingt-cinq fois plus grand.',
  sun: 'Cherche les petites taches sombres et compare le bord du Soleil à son centre. Tu vois la lumière que cette étoile produit.',
  'milky-way':
    'Suis un bras clair vers le centre doré. De petites branches bleues s’en détachent. Cherche aussi le repère du Soleil.',
  'segue-1':
    'Repère les étoiles éparses autour du centre. Parmi les voisines proposées, cette minuscule galaxie est la plus proche du Soleil.',
  sagittarius:
    'Cherche sa forme étirée. L’attraction de la Voie lactée arrache des étoiles à cette petite voisine.',
  m31: 'Repère les bandes de poussière devant son centre brillant. Andromède est la grande spirale la plus proche de la Voie lactée.',
  m33: 'Suis ses deux bras ouverts. Les petits amas bleus représentent des groupes d’étoiles jeunes.',
  lmc: 'Cherche les groupes d’étoiles bleues dispersés autour de sa partie centrale, longue et claire. Cette galaxie accompagne la Voie lactée.',
  smc: 'Repère les taches claires dans ce nuage irrégulier. Chacune rassemble de nombreuses étoiles.',
  pluto: 'Repère la plaine claire de Sputnik et les montagnes qui bordent ses glaces.',
  charon: 'Cherche le pôle sombre de Charon et les longues entailles qui traversent sa surface.',
  mercury: 'Approche-toi du bord éclairé. Peux-tu distinguer les cratères de tailles différentes ?',
  venus:
    'Les nuages clairs cachent le sol de Vénus. Avance la date d’un jour et cherche où leurs rubans sont passés.',
  earth: 'Tourne autour du globe. Retrouve la frontière entre le jour et la nuit sur les océans et les nuages.',
  mars: 'Cherche le blanc près des pôles. Il tranche avec les terres couleur de rouille.',
  jupiter:
    'Suis une bande brune entre deux bandes claires. Jusqu’où peux-tu la suivre en tournant autour de Jupiter ?',
  saturn: 'Tourne autour des anneaux jusqu’à les voir de côté. Où passe l’ombre de Saturne ?',
  uranus: 'Essaie de voir les anneaux par la tranche. Ils entourent une planète presque couchée sur son orbite.',
  neptune:
    'Cherche les fines bandes claires. Compare sa couleur à celle d’Uranus, sa voisine presque aussi bleue.',
};
/** De 6 à 8 ans : une phrase courte, une seule chose à faire ou à chercher. */
const youngClues: Partial<Record<FlightBody, string>> = {
  sun: 'Le Soleil est une étoile : il fabrique sa lumière. Cherche ses petites taches sombres.',
  mercury: 'Mercure est couverte de creux ronds, les cratères. Appuie sur + pour les voir de près.',
  venus: 'Des nuages clairs cachent le sol de Vénus. Glisse ton doigt pour en faire le tour.',
  earth: 'Glisse ton doigt pour tourner autour de la Terre. Un côté est clair : il y fait jour. L’autre est sombre : il y fait nuit.',
  mars: 'Mars a la couleur de la rouille. Cherche ses deux bouts tout blancs : c’est de la glace.',
  jupiter: 'Jupiter a des bandes de nuages, claires et brunes. Choisis une bande et suis-la avec ton doigt.',
  saturn: 'Saturne a de grands anneaux. Glisse ton doigt jusqu’à les voir tout minces, de côté.',
  uranus: 'Uranus a des anneaux très fins. Glisse ton doigt pour tourner autour et les trouver.',
  neptune: 'Neptune est la planète la plus loin du Soleil. Cherche ses fines bandes claires.',
};
const number = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });
function distanceText(au: number) {
  if (au >= auPerLightYear * 0.05) {
    const ly = au / auPerLightYear;
    return ly >= 1e6
      ? number.format(ly / 1e6) + (ly >= 2e6 ? ' millions' : ' million') + ' d’années-lumière'
      : new Intl.NumberFormat('fr-FR', { maximumSignificantDigits: 3 }).format(ly) +
          (ly >= 2 ? ' années-lumière' : ' année-lumière');
  }
  const km = (au * AU_METERS) / 1000;
  const unit = km >= 1e9 ? 'milliard' : km >= 1e6 ? 'million' : null;
  if (!unit) return Math.round(km).toLocaleString('fr-FR') + ' km';
  const value = km / (unit === 'milliard' ? 1e9 : 1e6);
  return number.format(value) + ' ' + unit + (Math.round(value * 10) >= 20 ? 's' : '') + ' de km';
}
type Region =
  | 'nursery'
  | 'point'
  | 'm13'
  | 'crab'
  | 'local-arm'
  | 'dr21'
  | 'wall'
  | 'dr21-wall'
  | 'dust'
  | 'dr21-dust'
  | 'fibre'
  | 'dr21-south'
  | 'dr21-fibre'
  | null;
function regionMinimum(region: Region, galaxyNear: number, siteRadius: number) {
  if (region === 'dr21-south') return southRadioView.near;
  if (region === 'fibre' || region === 'dr21-fibre' || region === 'dust' || region === 'dr21-dust')
    return 0.011 * siteRadius;
  if (region === 'wall' || region === 'dr21-wall') return 0.2 * siteRadius;
  if (region === 'nursery' || region === 'dr21') return 0.4 * siteRadius;
  if (region === 'crab') return crabNebula.nearLy * auPerLightYear;
  if (region === 'm13') return 18 * auPerLightYear;
  return galaxyNear;
}
type FibreRide = { fraction: number; direction: 1 | -1; playing: boolean };
const noopView = {
  isolatedSouth: false,
  ride: null as FibreRide | null,
  yaw: 0,
  pitch: 0,
  zoom: 0,
  offset: [0, 0, 0] as Vec3,
  region: null as Region,
  site: null as StellarNursery | null,
};
function southLook(start: typeof noopView, home: CameraPose, fibre: (typeof southFibres)[number]): typeof noopView {
  const turn = southRadioView.yaw - home.yaw - start.yaw;
  return {
    ...start,
    region: 'dr21-south',
    isolatedSouth: start.region === 'dr21-south' && start.isolatedSouth,
    site: cygnusNursery,
    offset: southFibreOffset(pointOnFibre(fibre.path, fibre.path.entry)),
    zoom: Math.log(fibre.distance / home.distance),
    yaw: start.yaw + Math.atan2(Math.sin(turn), Math.cos(turn)),
    pitch: southRadioView.pitch - home.pitch,
    ride: { fraction: fibre.path.entry, direction: 1, playing: false },
  };
}

function crabLook(start:CameraPose):typeof noopView{
  return {...noopView,region:'crab',offset:crabNebula.offset,yaw:crabNebula.yaw-start.yaw,
    pitch:crabNebula.pitch-start.pitch,zoom:Math.log(crabNebula.arrivalLy*auPerLightYear/start.distance)};
}
const southAnchor = /^#dr21-sud-([1-9][0-9]*)$/;
function setRegionAnchor(id?: number|'crabe') {
  const url = new URL(window.location.href);
  if (!id && !southAnchor.test(url.hash) && url.hash!=='#crabe') return;
  url.hash = id==='crabe'?'crabe':id ? 'dr21-sud-' + id : '';
  if (url.href !== window.location.href) window.history.replaceState(null, '', url);
}
const durationMs = 8500;

export function PlanetVoyage(props: {
  origin: string | null;
  requestedPlanet: string | null;
  requestedMoon?: string | null;
  requestedSite?: string | null;
  saturnBand?: SaturnBand;
  neptuneBand?: NeptuneBand;
  venusBand?: VenusBand;
  halleyEntry?: {day:number; earth:boolean};
  requestedPilot?: boolean | UranianMoonId | 'io' | 'ganymede' | 'callisto' | 'europa' | 'moon' | 'voyager-uranus' | 'cassini-lunes' | 'tvashtar' | 'relief-terre' | 'relief-pluton' | 'relief-charon' | 'radar-titan' | 'radar-venus' | MartianMoonId | SaturnMoonId | 'triton' | 'nuages-saturne' | 'nuages-neptune' | 'nuages-venus' | 'raditladi' | 'olympus' | 'tempete' | 'halley' | 'pleiades' | 's2' | 'sgr-a' | 'himalaya' | 'disque-galactique' | 'gaia' | 'orbite' | 'anneaux' | TrappistId | ProximaId | SpacecraftId | DustId;
  date: string | null;
}) {
  const child = useFamilyStore((s) => s.activeProfileId);
  const today = usePlanetariumToday();
  if (!today) return <LocalDatePending />;
  return <Voyage key={child ?? ''} {...props} today={today} />;
}
function Voyage({
  origin,
  requestedPlanet,
  requestedMoon,
  requestedSite,
  saturnBand='visible',
  neptuneBand='visible',
  venusBand = 'visible',
  requestedPilot,
  halleyEntry,
  date,
  today,
}: {
  origin: string | null;
  requestedPlanet: string | null;
  requestedMoon?: string | null;
  requestedSite?: string | null;
  saturnBand?: SaturnBand;
  neptuneBand?: NeptuneBand;
  venusBand?: VenusBand;
  halleyEntry?: {day:number; earth:boolean};
  requestedPilot?: boolean | UranianMoonId | 'io' | 'ganymede' | 'callisto' | 'europa' | 'moon' | 'voyager-uranus' | 'cassini-lunes' | 'tvashtar' | 'relief-terre' | 'relief-pluton' | 'relief-charon' | 'radar-titan' | 'radar-venus' | MartianMoonId | SaturnMoonId | 'triton' | 'nuages-saturne' | 'nuages-neptune' | 'nuages-venus' | 'raditladi' | 'olympus' | 'tempete' | 'halley' | 'pleiades' | 's2' | 'sgr-a' | 'himalaya' | 'disque-galactique' | 'gaia' | 'orbite' | 'anneaux' | TrappistId | ProximaId | SpacecraftId | DustId;
  date: string | null;
  today: NonNullable<ReturnType<typeof usePlanetariumToday>>;
}) {
  const nav = resolveObservatoireOrigin(origin),
    calm = useCalmMotion();
  const young = useAgeUi().band === 'explorateur';
  const [visit, save] = useToolDraft('cosmos/vol-planetaire/v1', initial, valid);
  const urlDate = readFlightTimestamp(date);
  const manualDay = urlDate !== null || (date !== 'auto' && !!visit.manualDay);
  const day = urlDate ?? (manualDay ? visit.day : today.day);
  const current = isFlightBody(requestedPlanet) ? requestedPlanet : visit.planet;
  const binary = binaryFor(current);
  const visitingPair = requestedSite==='binaire' ? binary : null;
  const [preview, setPreview] = useState<number | null>(null);
  const instant = preview ?? day;
  const world = useMemo(() => flightWorld(instant), [instant]);
  const [look, setLook] = useState(()=>current==='milky-way' && typeof window!=='undefined' && window.location.hash==='#crabe'?
    crabLook(arrival(world,current)):noopView);
  const [crabBand,setCrabBand]=useState<CrabBand>('optical');
  const [genericPath, setPath] = useState<FibrePath | null>(null);
  const [southId, setSouthId] = useState(7);
  const south = southFibres.find(f => f.id === southId)!;
  const atSouth = current === 'milky-way' && look.region === 'dr21-south';
  const path = atSouth ? south.path : genericPath;
  const approach = useRef(0);
  const [approaching, setApproaching] = useState(false);
  const tap = useRef<{ id: number; x: number; y: number } | null>(null);
  function stopApproach() {
    if (!approach.current) return;
    cancelAnimationFrame(approach.current);
    approach.current = 0;
    setApproaching(false);
  }
  useEffect(() => {
    function openView() {
      stopApproach();
      const id = Number(southAnchor.exec(window.location.hash)?.[1]);
      const fibre = current === 'milky-way' && southFibres.find(f => f.id === id);
      if (fibre) {
        setSouthId(fibre.id);
        setLook(southLook(noopView, arrival(world, current), fibre));
      } else if(current==='milky-way' && window.location.hash==='#crabe') {
        setLook(crabLook(arrival(world,current)));
      } else {
        setLook(noopView);
      }
    }
    openView();
    window.addEventListener('hashchange', openView);
    setApproaching(false);
    return () => {
      window.removeEventListener('hashchange', openView);
      cancelAnimationFrame(approach.current);
      approach.current = 0;
    };
    // Galaxy frames are independent of the planetarium date.
  }, [current]);
  const [trip, setTrip] = useState<Trip | null>(null);
  const [map, setMap] = useState(false),
    [dragging, setDragging] = useState(false);
  const [longExposure, setLongExposure] = useState(false);
  const [survey, setSurvey] = useState(false);
  const pilot = !!requestedPilot;
  const [expanded, setExpanded] = useState(false);
  const cockpit = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const changed = () => setExpanded(document.fullscreenElement === cockpit.current);
    const escape = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape' && !document.fullscreenElement) setExpanded(false);
    };
    document.addEventListener('fullscreenchange', changed);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('fullscreenchange', changed);
      document.removeEventListener('keydown', escape);
    };
  }, []);
  async function expand() {
    freezeClock();
    if (document.fullscreenElement === cockpit.current) { await document.exitFullscreen(); return; }
    if (expanded) { setExpanded(false); return; }
    if (cockpit.current?.requestFullscreen) {
      try { await cockpit.current.requestFullscreen(); return; } catch { /* Use the in-page view. */ }
    }
    setExpanded(true);
    cockpit.current?.scrollIntoView({ block: 'start' });
  }
  const target = trip?.to ?? current;
  const [sectionChoice, setSectionChoice] = useState<'solar' | 'stars' | 'galaxies' | null>(null);
  const section = sectionChoice ?? (isGalaxy(target) ? 'galaxies' : isStar(target) ? 'stars' : 'solar');
  const destinations = section === 'galaxies' ? galaxyStops : section === 'stars' ? starStops : solarStops;
  const moons = useMemo(() => target === 'jupiter' || current === 'jupiter' ? moonStates(instant) : [], [current, target, instant]);
  const jovian = !trip && current === 'jupiter' && requestedMoon &&
    (isMoon(requestedMoon) || requestedMoon === 'system' || requestedMoon === 'shadow') ? requestedMoon : null;
  const focusedMoon = moons.find(m => m.id === jovian);
  const site = focusedMoon && moonSites[focusedMoon.id].slug === requestedSite ? moonSites[focusedMoon.id] : null;
  const orbitRadius = focusedMoon?.radius ?? world[current].radius;
  const observingHaze = !trip && current==='pluto' && requestedSite==='brume-pluton';
  const end = useMemo(() => observingHaze ? plutoHazeCamera(world) : jovian ? jovianView(jovian, moons, world.jupiter.position, world.jupiter.radius, !!site) :
    arrival(world, target), [world, target, jovian, moons, site, observingHaze]);
  const cosmic = isGalaxy(current);
  const nursery = cosmic ? (look.site ?? nurseryToVisit(world[current].galaxy)) : null;
  const siteRadius = (region: Region, site = nursery) =>
    world[current].radius *
    ((region === 'dr21-wall' || region === 'dr21-dust' || region === 'dr21-fibre' || region === 'dr21'
      ? cygnusNursery
      : site
    )?.radius ?? 1);
  const fibreSite = atSouth || look.region === 'dr21-fibre' ? cygnusNursery : look.region === 'fibre' ? nursery : null;
  const farDistance = atSouth ? southRadioView.far : cosmic && fibreSite ? nurseryDustView(current, fibreSite).distance : flightFarDistance;
  const galaxyNear = site ? 1.07*orbitRadius : nearFlightDistance(orbitRadius);
  const nearDistance = regionMinimum(look.region, galaxyNear, siteRadius(look.region));
  const pose = useMemo(
    () =>
      trip
        ? cameraInFlight(trip.start, end, trip.progress)
        : orbitCamera(
            { ...end, center: add3(end.center, look.offset), roll: atSouth ? southRadioView.roll : undefined },
            orbitRadius,
            look.yaw,
            look.pitch,
            look.zoom,
            nearDistance,
          ),
    [trip, end, look, orbitRadius, nearDistance, atSouth],
  );
  const stage = useRef<HTMLDivElement>(null),
    points = useRef(new globalThis.Map<number, { x: number; y: number }>());
  const offsetAlongRide = useMemo(() => {
    if (!path || !fibreSite || !isGalaxy(current)) return null;
    return (fraction: number) => {
      const point = pointOnFibre(path, fraction);
      return atSouth ? southFibreOffset(point) : nurseryFibreOffset(current, fibreSite, point);
    };
  }, [atSouth, current, fibreSite, path]);
  const rideDirection = look.ride?.playing ? look.ride.direction : 0;
  useEffect(() => {
    if (!rideDirection || !offsetAlongRide || map || trip) return;
    let handle = 0,
      last = performance.now();
    const started = last;
    const tick = (now: number) => {
      const dt = Math.max(0, Math.min(50, now - last)) / 1000;
      last = now;
      const speed = Math.min(1, Math.max(0, now - started) / 220) / 16;
      setLook((v) => {
        if (!v.ride?.playing || v.ride.direction !== rideDirection) return v;
        const remaining = rideDirection > 0 ? 1 - v.ride.fraction : v.ride.fraction;
        const step = Math.min(remaining, dt * Math.min(speed, Math.sqrt(0.6 * remaining)));
        const fraction = step === remaining ? (rideDirection > 0 ? 1 : 0) : v.ride.fraction + rideDirection * step;
        return {
          ...v,
          offset: offsetAlongRide(fraction),
          ride: { ...v.ride, fraction, playing: step < remaining },
        };
      });
      handle = requestAnimationFrame(tick);
    };
    function hide() {
      if (document.hidden) setLook((v) => (v.ride ? { ...v, ride: { ...v.ride, playing: false } } : v));
    }
    if (document.hidden) hide();
    else handle = requestAnimationFrame(tick);
    document.addEventListener('visibilitychange', hide);
    return () => {
      cancelAnimationFrame(handle);
      document.removeEventListener('visibilitychange', hide);
    };
  }, [map, offsetAlongRide, rideDirection, trip]);
  function seekFibre(fraction: number) {
    if (!offsetAlongRide) return;
    stopApproach();
    const offset = offsetAlongRide(fraction);
    setLook((v) => (v.ride ? { ...v, offset, ride: { ...v.ride, fraction, playing: false } } : v));
  }
  function toggleRide(direction?: 1 | -1) {
    if (!offsetAlongRide) return;
    stopApproach();
    setLook((v) => {
      if (!v.ride) return v;
      const { fraction, playing } = v.ride;
      const next = direction ?? (fraction >= 1 ? -1 : fraction <= 0 ? 1 : v.ride.direction);
      const offset = offsetAlongRide(fraction);
      return {
        ...v,
        offset,
        ride: { fraction, direction: next, playing: !(playing && (!direction || direction === v.ride.direction)) },
      };
    });
  }
  function savePlace(id: FlightBody, nextDay: number, fixed = manualDay) {
    save((v) => ({ planet: id, day: nextDay, manualDay: fixed, visited: v.visited.includes(id) ? v.visited : [...v.visited, id] }));
  }
  useEffect(() => {
    // replaceState updates the address before Next propagates the date prop.
    // An outdated render must not overwrite the date the child just saved.
    if (date !== new URLSearchParams(window.location.search).get('date')) return;
    if (current !== visit.planet || !visit.visited.includes(current) || day !== visit.day || manualDay !== !!visit.manualDay) savePlace(current, day);
    // A shared address chooses the opening planet and date.
  }, [current, date, day, visit.planet, visit.day, visit.visited, visit.manualDay, manualDay, save]);
  function changeSaturnBand(band: SaturnBand) {
    const url = new URL(window.location.href);
    if (band!=='visible') url.searchParams.set('filtre-saturne',band);
    else url.searchParams.delete('filtre-saturne');
    window.history.replaceState(null,'',url);
  }
  function changeNeptuneBand(band:NeptuneBand) {
    const url=new URL(window.location.href);
    if(band==='889')url.searchParams.set('filtre-neptune','889');
    else url.searchParams.delete('filtre-neptune');
    window.history.replaceState(null,'',url);
  }
  function changeVenusBand(band: VenusBand) {
    const url = new URL(window.location.href);
    if (band === 'uv365') url.searchParams.set('filtre-venus', '365');
    else url.searchParams.delete('filtre-venus');
    window.history.replaceState(null, '', url);
  }
  function address(id: FlightBody, nextDay: number, fixed = manualDay) {
    const url = new URL(window.location.href);
    if(id!=='saturn')url.searchParams.delete('filtre-saturne');
    if(id!=='neptune')url.searchParams.delete('filtre-neptune');
    if (id !== 'venus') url.searchParams.delete('filtre-venus');
    if (id !== 'jupiter') { url.searchParams.delete('satellite'); if(id!=='pluto' || url.searchParams.get('site')!=='brume-pluton')url.searchParams.delete('site'); }
    url.searchParams.delete(isPlanetId(id) ? 'astre' : 'planete');
    url.searchParams.set(isPlanetId(id) ? 'planete' : 'astre', id);
    if (fixed) url.searchParams.set('date', flightTimestamp(nextDay));
    else url.searchParams.delete('date');
    window.history.replaceState(null, '', url);
  }
  function observeJupiter(view: MoonId | 'system' | 'shadow' | null, visitSite = false) {
    stopApproach();
    const next = view === 'shadow' ? findIoShadow(instant, world.jupiter.radius) : visitSite && view && isMoon(view) ? siteDaylight(instant,view,world.jupiter.radius) : null;
    if (next !== null) {
      setPreview(null);
      address('jupiter', next, true);
      savePlace('jupiter', next, true);
    } else freezeClock();
    const url = new URL(window.location.href);
    if(visitSite && view && isMoon(view)) url.searchParams.set('site', moonSites[view].slug);
    else url.searchParams.delete('site');
    if (view) url.searchParams.set('satellite', view);
    else url.searchParams.delete('satellite');
    window.history.replaceState(null, '', url);
    setLook(noopView);
  }
  function visitBinary(id: BinaryId | null) {
    freezeClock();
    stopApproach();
    setTrip(null);
    setMap(false);
    setExpanded(false);
    const url = new URL(location.href);
    url.searchParams.delete('vue');
    url.searchParams.delete('annee');
    url.searchParams.delete('vol');
    if (id) {
      url.searchParams.delete('planete');
      url.searchParams.delete('satellite');
      url.searchParams.delete('pilotage');
      url.searchParams.set('astre', binary === id ? current : binarySystems[id].a);
      url.searchParams.set('site', 'binaire');
    } else url.searchParams.delete('site');
    history.replaceState(null, '', url);
  }
  function jezero(open: boolean) {
    freezeClock();setSurvey(false);setTrip(null);setMap(false);setExpanded(false);
    const url=new URL(window.location.href); url.searchParams.set('astre','mars');
    if(open) url.searchParams.set('site','perseverance'); else url.searchParams.delete('site');
    url.searchParams.delete('pilotage');url.searchParams.delete('satellite');url.searchParams.delete('rmc');url.searchParams.delete('vue');window.history.replaceState(null,'',url);
  }
  function togglePilot(open:boolean | UranianMoonId | 'io' | 'ganymede' | 'callisto' | 'europa' | 'moon' | 'voyager-uranus' | 'cassini-lunes' | 'tvashtar' | 'relief-terre' | 'relief-pluton' | 'relief-charon' | 'radar-titan' | 'radar-venus' | MartianMoonId | SaturnMoonId | 'triton' | 'nuages-saturne' | 'nuages-neptune' | 'nuages-venus' | 'raditladi' | 'olympus' | 'tempete' | 'halley' | 'pleiades' | 's2' | 'sgr-a' | 'himalaya' | 'disque-galactique' | 'gaia' | 'anneaux' | TrappistId | ProximaId | SpacecraftId | DustId, site?: 'syrtis' | 'hokusai' | 'vortex' | 'anneaux' | 'epsilon') {
    if(open){
      freezeClock();stopApproach();
      setTrip(t=>t?{...t,playing:false}:t);
      setLook(v=>v.ride?.playing?{...v,ride:{...v.ride,playing:false}}:v);
    }
    const url=new URL(window.location.href);
    const returningToVenus=open==='nuages-venus' && url.searchParams.get('retour-radar')==='venus';
    const returningToTitan=open==='titan' && url.searchParams.get('retour-radar')==='titan';
    const returningToIo=open==='io' && url.searchParams.get('retour-tvashtar')==='io';
    if(open) url.searchParams.set('pilotage',open===true?'1':open);else url.searchParams.delete('pilotage');
    // Entering through the atlas starts a new visit. A shared URL is restored
    // directly by FreePilot and does not take this button path.
    for (const key of ['grain-cassini','lune-cassini','prise-cassini','vue-cassini','vue-saturne','site-io','vue-io','alt-io','cap-io','bloc-io','distance-io','grain-glace','profil-impact','cratere','vue-impact','alt-impact','cap-impact','vue-europe','alt-europe','cap-europe','distance-europe','vue-moon','alt-moon','route-moon','cap-moon','pente-moon','grain-moon','lune-uranus','minute-uranus','vue-uranus','alt-uranus','angle-uranus','zoom-uranus','coupe-uranus','face-epsilon','traversee-epsilon','cap-epsilon','lune-epsilon','angle-berger','inclinaison-berger','distance-berger','profil-inverness','profil-messina','givre-uranus','lieu-uranus','ciel-uranus','inclinaison-uranus','canyon-ariel','pose-ariel','modele-wunda','vue-triton','alt-triton',...tritonStationKeys,'minute-panache','cadre-panache','panache',...innerKeys,...dioneKeys,...iceVisitKeys,...titanVisitKeys,...venusVisitKeys,...neptuneVisitKeys,...mercuryVisitKeys,...marsVisitKeys,'vue-lune','arc-lune','hauteur-lune','impact-phobos','grain-lune','crete-japet','traversee-japet','alt-japet','site-rhea','vue-rhea','angle-rhea','bande-rhea','piste-rhea','alt-rhea']) {
      if (!(returningToIo && key.endsWith('-io')) && !(returningToTitan && key.endsWith('-titan')) && !(returningToVenus && key.endsWith('-venus'))) url.searchParams.delete(key);
    }
    if(open!=='tempete'){url.searchParams.delete('suivi-jupiter');url.searchParams.delete('vue-jupiter');url.searchParams.delete('lat-jupiter');}
    if((open==='nuages-venus' && !returningToVenus) || open==='nuages-saturne')url.searchParams.set('date',flightTimestamp(instant));
    if(open==='nuages-neptune'){
      if(site==='vortex' || site==='anneaux')url.searchParams.set('vue-neptune',site);
      url.searchParams.set('date',flightTimestamp(neptuneDaylight(instant,site==='vortex' || site==='anneaux'?site:'survol')));
    }
    if(open==='voyager-uranus' && site==='epsilon'){
      url.searchParams.set('lune-uranus','uranus');url.searchParams.set('vue-uranus','epsilon');url.searchParams.set('cap-epsilon','oblique');
    }
    if(open==='raditladi'){
      if(site==='hokusai')url.searchParams.set('vue-mercure',site);
      url.searchParams.set('date',flightTimestamp(site==='hokusai'?hokusaiMorning(instant):raditladiMorning(instant)));
    }
    if(open==='olympus'){
      if(site==='syrtis')url.searchParams.set('vue-mars',site);
      url.searchParams.set('date',flightTimestamp(site==='syrtis' ? syrtisMorning(instant) : olympusMorning(instant)));
    }
    for(const key of [...horizonsKeys,...radarKeys,'retour-radar',...terrainKeys,'vue-tvashtar','temps-tvashtar','cap-tvashtar','angle-tvashtar','zoom-tvashtar','poussiere-tvashtar','exposition-tvashtar','filament-tvashtar','retour-tvashtar'])url.searchParams.delete(key);
    if(open==='relief-pluton' || open==='relief-charon')url.searchParams.set('date',flightTimestamp(instant));
    if(open==='tempete')url.searchParams.set('date',flightTimestamp(jovianDaylight(instant,spotVisit.latitude)));
    if (open!=='halley') {url.searchParams.delete('jour-halley');url.searchParams.delete('poste');}
    window.history.replaceState(null,'',url);
  }
  function observeFromPilot(id:FlightBody | MoonId,epoch:number) {
    const parent=isMoon(id)?'jupiter':id;
    togglePilot(false);setTrip(null);stopApproach();setMap(false);setLook(noopView);setRegionAnchor();
    setPreview(null);address(parent,epoch,true);savePlace(parent,epoch,true);setSectionChoice(null);
    const url=new URL(window.location.href);
    url.searchParams.delete('site');
    if(isMoon(id)) url.searchParams.set('satellite',id);else url.searchParams.delete('satellite');
    window.history.replaceState(null,'',url);
  }
  function freezeClock() {
    if (preview === null) return;
    address(current, preview, true);
    savePlace(current, preview, true);
    setPreview(null);
  }
  function arrive(id: FlightBody) {
    setRegionAnchor();
    stopApproach();
    setTrip(null);
    setLook(noopView);
    address(id, instant, preview !== null || manualDay);
    savePlace(id, instant, preview !== null || manualDay);
  }
  function fly(id: FlightBody) {
    stopApproach();
    setLook((v) => (v.ride?.playing ? { ...v, ride: { ...v.ride, playing: false } } : v));
    freezeClock();
    setMap(false);
    // On small screens the picker can be a full screen below the scene.
    requestAnimationFrame(() => {
      stage.current?.focus({ preventScroll: true });
      stage.current?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    });
    setSectionChoice(null);
    if (trip?.to === id) return;
    if (!trip && current === id) {
      if (jovian) observeJupiter(null);
      else resetLook();
      return;
    }
    if (calm) {
      arrive(id);
      return;
    }
    const distance = norm3(sub3(pose.center, world[id].position));
    setTrip({
      from: trip ? null : current,
      to: id,
      start: pose,
      progress: 0,
      playing: true,
      duration: distance > auPerLightYear ? 13200 : durationMs,
    });
  }
  useEffect(() => {
    if (!trip?.playing) return;
    if (calm || document.hidden) {
      setTrip((t) => t && { ...t, playing: false });
      return;
    }
    let handle = 0,
      last = performance.now();
    function frame(now: number) {
      const elapsed = Math.min(120, now - last);
      setTrip((t) => (t && t.playing ? { ...t, progress: Math.min(1, t.progress + elapsed / t.duration) } : t));
      last = now;
      handle = requestAnimationFrame(frame);
    }
    handle = requestAnimationFrame(frame);
    const hide = () => {
      if (document.hidden) setTrip((t) => t && { ...t, playing: false });
    };
    document.addEventListener('visibilitychange', hide);
    return () => {
      cancelAnimationFrame(handle);
      document.removeEventListener('visibilitychange', hide);
    };
  }, [trip?.playing, calm]);
  useEffect(() => {
    if (trip && trip.progress >= 1) arrive(trip.to);
  }, [trip?.progress, trip?.to]);
  const boundZoom = (z: number, minimum = nearDistance, maximum = farDistance) =>
    Math.max(Math.log(minimum / end.distance), Math.min(Math.log(maximum / end.distance), z));
  function resetLook() {
    setRegionAnchor();
    stopApproach();
    setLook(noopView);
  }
  function recenterView() {
    if (!look.ride || !path || !fibreSite || !isGalaxy(current)) {
      resetLook();
      return;
    }
    const point = pointOnFibre(path, look.ride.fraction);
    const face = atSouth ? { ...southRadioView, offset: southFibreOffset(point) } : nurseryDustView(current, fibreSite, true, point);
    const turn = face.yaw - pose.yaw;
    moveLook(
      {
        ...look,
        offset: face.offset,
        yaw: look.yaw + Math.atan2(Math.sin(turn), Math.cos(turn)),
        pitch: face.pitch - end.pitch,
        ride: { ...look.ride, playing: false },
      },
      600,
    );
  }
  function inspect(
    offset: Vec3,
    distance: number,
    region: Exclude<Region, null> = 'point',
    orientation?: Pick<CameraPose, 'yaw' | 'pitch'>,
    site = region === 'nursery' || region === 'wall' || region === 'dust' || region === 'fibre' ? nursery : null,
  ) {
    const zoom = boundZoom(
      Math.log(distance / end.distance),
      regionMinimum(region, galaxyNear, siteRadius(region, site)),
      flightFarDistance,
    );
    const ride: FibreRide | null =
      path && (region === 'fibre' || region === 'dr21-fibre')
        ? { fraction: path.entry, direction: 1, playing: false }
        : null;
    const goal = { ...look, region, offset, zoom, site, ride };
    const preset =
      orientation ??
      (region === 'local-arm'
        ? diskOrientation('milky-way', 0)
        : region === 'dr21'
          ? {
              yaw: Math.atan2(-cygnusNursery.position[1], -cygnusNursery.position[0]),
              pitch: Math.asin(-cygnusNursery.position[2] / norm3(cygnusNursery.position)),
            }
          : region === 'crab'
            ? crabNebula
            : null);
    if (preset) {
      const turn = preset.yaw - pose.yaw;
      goal.yaw += Math.atan2(Math.sin(turn), Math.cos(turn));
      goal.pitch = preset.pitch - end.pitch;
    }
    moveLook(goal, region === 'dr21' || region === 'crab' || region === 'm13' ? 2800 : 1100);
  }
  function visitSouth(id: number, fraction?: number) {
    const fibre = southFibres.find(f => f.id === id);
    if (!fibre) return;
    setSouthId(id);
    setRegionAnchor(id);
    if (!atSouth) {
      moveLook(southLook(look, end, fibre), 1050);
      return;
    }
    stopApproach();
    if (fraction === undefined) {
      setLook(southLook(look, end, fibre));
    } else {
      setLook(v => ({
        ...v, offset: southFibreOffset(pointOnFibre(fibre.path, fraction)),
        ride: { fraction, direction: v.ride?.direction ?? 1, playing: false },
      }));
    }
  }
  function tiltDisk(inclination: number) {
    if (!isGalaxy(current)) return;
    const { yaw, pitch } = diskOrientation(current, inclination);
    const turn = yaw - pose.yaw;
    moveLook(
      { ...look, yaw: look.yaw + Math.atan2(Math.sin(turn), Math.cos(turn)), pitch: pitch - end.pitch },
      1550,
    );
  }
  function moveLook(goal: typeof look, duration: number) {
    if (goal.region !== 'dr21-south') setRegionAnchor(goal.region==='crab'?'crabe':undefined);
    stopApproach();
    stage.current?.focus({ preventScroll: true });
    stage.current?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    if (calm) {
      setLook(goal);
      return;
    }
    const start = performance.now();
    setApproaching(true);
    const frame = (now: number) => {
      const t = Math.min(1, (now - start) / duration),
        mix = t * t * (3 - 2 * t);
      // Finish the long lateral pan before closing in on a small target.
      const pan =
        goal.region === 'dr21' || goal.region === 'm13' || goal.region === 'crab' ? Math.min(1, t / 0.55) : t;
      const panMix = pan * pan * (3 - 2 * pan);
      setLook(v => ({
        ...goal,
        isolatedSouth: goal.region === 'dr21-south' && v.region === goal.region ? v.isolatedSouth : goal.isolatedSouth,
        offset: goal.ride ? goal.offset : add3(scale3(look.offset, 1 - panMix), scale3(goal.offset, panMix)),
        yaw: look.yaw + (goal.yaw - look.yaw) * mix,
        pitch: look.pitch + (goal.pitch - look.pitch) * mix,
        zoom: look.zoom + (goal.zoom - look.zoom) * mix,
      }));
      if (t < 1) approach.current = requestAnimationFrame(frame);
      else stopApproach();
    };
    approach.current = requestAnimationFrame(frame);
  }
  function steer(yaw: number, pitch: number, zoom = 0) {
    if (trip || map) return;
    stopApproach();
    setLook((v) => ({
      ...v,
      yaw: v.yaw + yaw,
      pitch: Math.max(-1.48 - end.pitch, Math.min(1.48 - end.pitch, v.pitch + pitch)),
      zoom: boundZoom(v.zoom + zoom),
    }));
  }
  const onFibre = !!fibreSite;
  const zoomOnHover = useRef(false);
  zoomOnHover.current = onFibre;
  const wheel = useRef<(delta: number) => boolean>(() => false);
  wheel.current = (delta) => {
    if (trip || map) return false;
    steer(0, 0, delta * 0.0018);
    return true;
  };
  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    function scroll(e: WheelEvent) {
      if (document.activeElement !== el && !zoomOnHover.current) return;
      const delta = Math.sign(e.deltaY) * Math.min(Math.abs(e.deltaY) * (e.deltaMode === 1 ? 16 : 1), 150);
      if (wheel.current(delta)) e.preventDefault();
    }
    el.addEventListener('wheel', scroll, { passive: false });
    return () => el.removeEventListener('wheel', scroll);
  }, []);
  function key(e: KeyboardEvent<HTMLDivElement>) {
    if (e.target !== e.currentTarget || trip || map) return;
    if (e.key === ' ' && look.ride) {
      if (!e.repeat) toggleRide();
    } else if (e.key === 'Home') {
      recenterView();
    } else if (e.key === 'ArrowLeft') steer(-0.19, 0);
    else if (e.key === 'ArrowRight') steer(0.19, 0);
    else if (e.key === 'ArrowUp') steer(0, 0.16);
    else if (e.key === 'ArrowDown') steer(0, -0.16);
    else if (e.key === '+' || e.key === '=') steer(0, 0, -0.25);
    else if (e.key === '-') steer(0, 0, 0.25);
    else return;
    e.preventDefault();
  }
  // Compose both contacts once per display frame. A symmetric pinch must not
  // rotate the camera or hit a zoom limit halfway through two touch events.
  const pinch = useRef<{ x: number; y: number; span: number } | null>(null);
  const pinchFrame = useRef(0);
  function touchPair() {
    const [a, b] = points.current.values();
    return a && b ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, span: Math.hypot(a.x - b.x, a.y - b.y) } : null;
  }
  function applyPinch() {
    cancelAnimationFrame(pinchFrame.current);
    pinchFrame.current = 0;
    const from = pinch.current,
      to = touchPair();
    pinch.current = to;
    if (!from || !to || from.span < 2 || to.span < 2) return;
    if (from.x !== to.x || from.y !== to.y || from.span !== to.span)
      steer(
        onFibre ? (from.x - to.x) * 0.009 : 0,
        onFibre ? (to.y - from.y) * 0.008 : 0,
        Math.log(from.span / to.span),
      );
  }
  useEffect(() => {
    const contacts = points.current;
    setDragging(false);
    return () => {
      cancelAnimationFrame(pinchFrame.current);
      pinchFrame.current = 0;
      pinch.current = null;
      tap.current = null;
      contacts.clear();
    };
  }, [current, map, look.region]);
  function pointerDown(e: PointerEvent<HTMLDivElement>) {
    if (trip || map || e.button !== 0 || points.current.size >= 2) return;
    e.currentTarget.focus({ preventScroll: true });
    e.currentTarget.setPointerCapture(e.pointerId);
    tap.current = points.current.size === 0 ? { id: e.pointerId, x: e.clientX, y: e.clientY } : null;
    stopApproach();
    points.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    pinch.current = touchPair();
    setDragging(true);
  }
  function pointerMove(e: PointerEvent<HTMLDivElement>) {
    const old = points.current.get(e.pointerId);
    if (!old) return;
    if (tap.current && Math.hypot(tap.current.x - e.clientX, tap.current.y - e.clientY) > 6) tap.current = null;
    points.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch.current) {
      if (!pinchFrame.current) pinchFrame.current = requestAnimationFrame(applyPinch);
    } else steer((old.x - e.clientX) * 0.009, (e.clientY - old.y) * 0.008);
  }
  function pointerUp(e: PointerEvent<HTMLDivElement>) {
    if (!points.current.has(e.pointerId)) return;
    if (pinch.current) applyPinch();
    pinch.current = null;
    const pick = tap.current;
    tap.current = null;
    points.current.delete(e.pointerId);
    if (
      e.type === 'pointerup' &&
      pick?.id === e.pointerId &&
      Math.hypot(e.clientX - pick.x, e.clientY - pick.y) <= 6 &&
      !trip &&
      isGalaxy(current) &&
      look.region !== 'm13' &&
      look.region !== 'crab' &&
      look.region !== 'dr21' &&
      look.region !== 'wall' &&
      look.region !== 'dr21-wall' &&
      look.region !== 'dr21-dust' &&
      look.region !== 'dust' &&
      look.region !== 'fibre' &&
      !atSouth &&
      look.region !== 'dr21-fibre' &&
      pose.distance < 6 * world[current].radius
    ) {
      const bounds = e.currentTarget.getBoundingClientRect();
      const camera = flightCamera(pose, bounds.width, bounds.height);
      const x = e.clientX - bounds.left,
        y = e.clientY - bounds.top;
      const cloud = pose.distance < 0.75 * world[current].radius ? pickNursery(current, camera, x, y) : null;
      if (cloud) {
        inspect(
          diskOffset(current, cloud.center),
          cloud.radius * world[current].radius * 3,
          cloud === cygnusNursery ? 'dr21' : 'nursery',
          undefined,
          cloud,
        );
      } else {
        const offset = pickFlightRegion(current, camera, x, y);
        if (offset) inspect(offset, Math.min(pose.distance * 0.48, world[current].radius * 0.23));
      }
    }
    setDragging(points.current.size > 0);
  }
  const scaleSpan = Math.log(farDistance / nearDistance);
  const closeDisk = cosmic && pose.distance < world[current].radius * 0.75;
  const showOrientation =
    !map &&
    !trip &&
    !look.region &&
    cosmic &&
    (world[current].galaxy.kind === 'spiral' || world[current].galaxy.kind === 'barred') &&
    pose.distance >= 0.62 * world[current].radius &&
    pose.distance < 8 * world[current].radius;
  const inclination = showOrientation ? diskInclination(current, pose) : null;
  const faceOn = inclination !== null && inclination < 0.075,
    edgeOn = inclination !== null && inclination > Math.PI / 2 - 0.08;
  const atHercules = current === 'milky-way' && look.region === 'm13' && closeDisk && !trip;
  const visitingCrab = current === 'milky-way' && look.region === 'crab' && !trip;
  const atCrab = visitingCrab && pose.distance < 65 * auPerLightYear;
  const atPulsar = atCrab && pose.distance < 7 * auPerLightYear;
  const atLocalArm = current === 'milky-way' && look.region === 'local-arm' && closeDisk && !trip;
  const atDR21 =
    current === 'milky-way' && look.region === 'dr21' && pose.distance < 200 * auPerLightYear && !trip;
  const atWall = (look.region === 'wall' || look.region === 'dr21-wall') && closeDisk && !trip;
  const atDust = (look.region === 'dust' || look.region === 'dr21-dust') && closeDisk && !trip;
  const atFibre = (atSouth || look.region === 'fibre' || look.region === 'dr21-fibre') && closeDisk && !trip;
  const closeFilament = atFibre || (atDust && pose.distance < 0.13 * siteRadius(look.region));
  const lightDays = atFibre && !atSouth && cosmic && fibreSite && path
    ? Math.round(nurseryFibreLengthAu(current, fibreSite, path.length) / auPerLightYear * 365.25)
    : null;
  const southTurned =
    Math.cos(pose.pitch) * Math.cos(southRadioView.pitch) * Math.cos(pose.yaw - southRadioView.yaw) +
    Math.sin(pose.pitch) * Math.sin(southRadioView.pitch) < Math.cos(8 * Math.PI / 180);
  const rideFraction = look.ride?.fraction;
  const neighbour = useMemo(() => atSouth && rideFraction !== undefined
    ? southNeighbourAt(south, rideFraction) : null, [atSouth, south, rideFraction]);
  function radioClue() {
    if (neighbour) {
      const follow = look.isolatedSouth ? 'Tu vois seulement le brin ' + south.id + '.' : 'Suis le brin ' + south.id + ', en doré.';
      return `Sur la carte, les brins ${south.id} et ${neighbour.id} semblent se toucher ici. ${follow} Leur distance en profondeur reste inconnue.`;
    }
    if (look.isolatedSouth) return `Le brin ${south.id} est affiché seul. Avance ou tourne pour suivre sa courbe. Sa profondeur est simulée.`;
    if (southTurned) return 'Le brin reste entre les repères. Ici, l’ordinateur te le montre de côté. Depuis la Terre, le radiotélescope NOEMA capte les ondes radio du gaz froid, mais sa profondeur reste inconnue.';
    if (pose.distance < southRadioView.near * 1.6) return 'Regarde les bords flous du brin. À cette échelle, deux détails proches se confondent dans la mesure radio de NOEMA. Zoome en arrière pour retrouver les brins voisins.';
    if (south.id === 19) return 'Sur la carte, le tracé du brin 19 apparaît par petits morceaux. Avance le long du gaz doré pour suivre la courbe calculée qui les relie.';
    return 'Avance le long du gaz doré : sa courbe reprend la carte radio du télescope NOEMA. Les brins voisins sont en bleu pour les distinguer.';
  }
  const armClue = atSouth
    ? radioClue()
    : atFibre
    ? lightDays === null
      ? 'Suis le brin entre les deux traits dorés.'
      : `Suis le brin entre les deux traits dorés. D’après le calcul, la lumière met ${lightDays} jours à le parcourir !`
    : closeFilament
      ? 'Rapproche-toi de la bande sombre pour distinguer les fins brins de poussière qui s’en séparent.'
      : atDust
        ? 'Pourquoi cette tache est-elle sombre ? Sa poussière bloque la lumière des étoiles situées derrière elle. Tourne autour pour voir son bord éclairé.'
        : atWall
          ? 'Tourne autour du pli lumineux. Les jeunes étoiles éclairent le gaz au bord du nuage. La poussière cache les étoiles derrière.'
          : atLocalArm
            ? 'Repère le Soleil et le nuage DR21 dans le même bras de galaxie. Dans les traînées bleues, de jeunes étoiles font briller le gaz.'
            : atDR21
              ? 'Cherche la longue crête sombre rejointe par plusieurs filaments. La poussière froide émet de la lumière infrarouge, que nos yeux ne voient pas. Le télescope spatial Herschel, lui, l’a vue.'
              : null;
  const objectName = site ? site.name : focusedMoon ? galilean[focusedMoon.id].name : jovian === 'system' ? 'Les lunes de Jupiter' : atSouth ? 'Brin ' + south.id + ' de DR21 Sud' : closeFilament
    ? 'Le filament de poussière'
    : atDust
      ? 'Le nuage sombre'
      : atWall
        ? 'La paroi du nuage'
        : atLocalArm
          ? 'Le bras d’Orion'
          : atDR21
            ? 'DR21'
            : atCrab
              ? 'Nébuleuse du Crabe'
              : atHercules
                ? 'M13'
                : null;
  const wide = cosmic || isStar(current) ? pose.distance > world[current].radius * 10 : pose.distance > 0.08;
  const galacticScale = pose.distance > 1000 * auPerLightYear;
  const outInSpace = pose.distance > 700;
  const longTrip =
    !!trip &&
    norm3(sub3(trip.start.center, end.center)) > auPerLightYear;
  const groupPicker = (label: string) => (
    <div className="flight-group-picker" role="group" aria-label={label}>
      <button type="button" aria-pressed={section === 'solar'} onClick={() => setSectionChoice('solar')}>
        Soleil et planètes
      </button>
      <button type="button" aria-pressed={section === 'stars'} onClick={() => setSectionChoice('stars')}>
        Étoiles proches
      </button>
      <button type="button" aria-pressed={section === 'galaxies'} onClick={() => setSectionChoice('galaxies')}>
        Galaxies
      </button>
    </div>
  );
  const aboveEarth = current === 'earth' && !trip ? earthCoordinates(flightCamera(pose, 1, 1).front, instant, 'surface') : null;
  const name = flightNames[target];
  const portraitLabel =
    site && focusedMoon ? galilean[focusedMoon.id].name+' · '+number.format(site.diameter)+' km de diamètre' : focusedMoon ? 'Lune de Jupiter' : current === 'sun'
      ? 'Notre étoile'
      : isStar(current)
        ? distanceText(norm3(world[current].position)) + ' du Soleil'
      : current === 'milky-way'
        ? 'Notre galaxie'
        : current === 'm31'
          ? 'Grande spirale voisine'
          : cosmic
            ? 'Galaxie voisine'
            : isPlutoBody(current) ? (current==='charon'?'Lune de Pluton':observingHaze?'Brume de Pluton · à contre-jour':'Planète naine') : current==='neptune' ? (neptuneBand==='889'?'Filtre du méthane':'Lumière visible') : 'En vue';
  const departing = trip && trip.progress < flightDepartureEnd;
  const crossing = trip && !departing && trip.progress < flightApproachStart;
  const betweenStars = trip && !isGalaxy(target) && (isStar(target) || (trip.from && isStar(trip.from))) && !(trip.from && isGalaxy(trip.from));
  const phase = departing
    ? trip.from
      ? 'Au départ'
      : 'Nouvelle destination'
    : crossing
      ? longTrip
        ? betweenStars
          ? 'Entre les étoiles'
          : trip?.to === 'milky-way' && trip.from && !isGalaxy(trip.from)
          ? 'Dans la Voie lactée'
          : !isGalaxy(target)
            ? 'Vers le Système solaire'
            : 'Entre les galaxies voisines'
        : trip?.from && isPlanetId(trip.from) && isPlanetId(target)
          ? 'Entre les planètes'
          : 'Dans le Système solaire'
      : 'À l’approche';
  const inView = departing && trip.from ? flightNames[trip.from] : name;
  const flightCue = departing
    ? longTrip && outInSpace
      ? galacticScale
        ? 'Les étoiles se rassemblent en une galaxie.'
        : 'Les orbites des planètes sont devenues trop petites pour les distinguer.'
      : 'Regarde le ciel s’élargir autour de toi.'
    : crossing
      ? longTrip
        ? target === 'milky-way'
          ? 'Le point du Soleil se trouve dans le disque de notre galaxie.'
          : 'Suis les repères pour retrouver ton point de départ et ta destination.'
        : target === 'sun'
          ? 'Suis la lumière au centre des orbites.'
          : 'Le trait doré suit l’orbite de ta destination.'
      : isGalaxy(target)
        ? 'Sa lumière se sépare en un centre et des groupes d’étoiles.'
        : target === 'sun'
          ? 'Le point lumineux devient un disque. Observe son bord.'
          : 'Regarde le point grandir et devenir un monde.';
  return (
    <FocusShell
      exitHref={nav.exitHref}
      exitLabel={nav.exitLabel}
      showRemote={false}
      className="flight-shell max-w-6xl pt-3"
      title={<ObservatoryNavigation origin={nav.origin} here="vol-planetaire" guided={false} />}
    >
      <div ref={cockpit} className={'planet-voyage' + (expanded ? ' expanded' : '')}>
        <header className="flight-header">
          <h1>
            <Orbit size={20} aria-hidden="true" /> Voyage dans le cosmos
          </h1>
          {showOrientation && (
            <div className="flight-orientation" role="group" aria-label="Angle de vue du disque">
              <button type="button" aria-pressed={faceOn} onClick={() => tiltDisk(0)}>
                De face
              </button>
              <button type="button" aria-pressed={edgeOn} onClick={() => tiltDisk(Math.PI / 2)}>
                De profil
              </button>
            </div>
          )}
          <div className="flight-tools">
            {!map && <button type="button" aria-label="Piloter le vaisseau" title="Piloter le vaisseau" onClick={()=>togglePilot(true)}>
              <Navigation size={17}/><span>Piloter</span></button>}
            {!map && norm3(pose.center) + pose.distance < brightSkyHorizonLy * auPerLightYear && (
              <button type="button" aria-label="Pose longue" title="Pose longue"
                aria-pressed={longExposure} onClick={() => setLongExposure(v => !v)}>
                <Aperture size={17} /><span>Pose longue</span>
              </button>
            )}
            <button type="button" aria-pressed={expanded} onClick={expand}
              aria-label={expanded ? 'Réduire la vue' : 'Agrandir la vue'} title={expanded ? 'Réduire la vue' : 'Agrandir la vue'}>
              {expanded ? <Minimize size={17} /> : <Maximize size={17} />}
            </button>
          <button
            type="button"
            aria-pressed={map}
            onClick={() => {
              stopApproach();
              if (!map) {
                freezeClock();
                setTrip((t) => t && { ...t, playing: false });
                setLook((v) => (v.ride?.playing ? { ...v, ride: { ...v.ride, playing: false } } : v));
              }
              setMap((v) => !v);
            }}
          >
            {map ? <Telescope size={17} /> : <Map size={17} />} {map ? 'Vue depuis l’espace' : 'Carte du cosmos'}
          </button>
          </div>
        </header>
        <section
          className={'flight-window' + (map ? ' mapping' : atFibre ? ' following-fibre' : '')}
          aria-label="Fenêtre sur le cosmos"
        >
          <div
            ref={stage}
            inert={map}
            className="flight-viewport"
            tabIndex={map ? -1 : 0}
            aria-label={
              trip
                ? phase + ' · ' + inView
                : 'Vue spatiale ' + deLabel(named(objectName ?? name)) + '. Flèches pour tourner, plus et moins pour zoomer.'
            }
            onKeyDown={key}
            onPointerDown={pointerDown}
            onPointerMove={pointerMove}
            onPointerUp={pointerUp}
            onLostPointerCapture={pointerUp}
            onPointerCancel={pointerUp}
          >
            {!pilot && !visitingPair && <FlightSky immersive={expanded} saturnBand={saturnBand} neptuneBand={neptuneBand} venusBand={venusBand}
              world={world}
              pose={pose}
              day={instant}
              moons={moons}
              showMoonTracks={jovian === 'system'}
              onMoon={observeJupiter}
              target={target}
              depart={trip?.from ?? (trip ? target : null)}
              moving={preview !== null || !!trip || dragging || approaching || !!rideDirection}
              fly={fly}
              visitCygnus={
                atLocalArm && !approaching
                  ? () => inspect(cygnusNursery.offset, dr21OverviewDistance, 'dr21')
                  : undefined
              }
              southFibre={atSouth && !trip ? southId : undefined}
              isolatedSouth={atSouth && look.isolatedSouth}
              inspectingDust={atDust || atFibre}
              trackingFibre={atFibre && !approaching}
              onFibrePath={!path && (atWall || atDust || atFibre) ? setPath : undefined}
              longExposure={longExposure}
              crabBand={atCrab ? crabBand : undefined}
              markPulsar={atPulsar && !approaching}
            />}
          </div>
          {map ? (
            <div className="flight-map-layer">
              {groupPicker('Région de la carte')}
              {section !== 'solar' ? (
                <div className="flight-galaxy-map">
                  <h2>Depuis le Soleil</h2>
                  {section==='galaxies' && <button type="button" className="voyager-entry" onClick={()=>togglePilot('disque-galactique')}>Traverser la Voie lactée <ArrowRight size={15}/></button>}
          {section==='galaxies' && <button type="button" className="voyager-entry" onClick={()=>togglePilot('sgr-a')}>Visiter le trou noir <ArrowRight size={15}/></button>}
          {section==='galaxies' && <button type="button" className="voyager-entry" onClick={()=>togglePilot('s2')}>Suivre l’étoile S2 <ArrowRight size={15}/></button>}
                  {section==='stars' && <button type="button" onClick={()=>togglePilot('pleiades')}>Visiter les Pléiades <ArrowRight size={16}/></button>}
                  {section==='stars' && <button type="button" onClick={()=>togglePilot('gaia')}>Voir les étoiles en 3D <ArrowRight size={16}/></button>}
                  {(section === 'stars' ? starStops : [...atlasGalaxies].sort((a, b) => a.distanceLy - b.distanceLy).map(g => g.id))
                    .map(id => (
                      <button type="button" key={id} aria-label={'Voyager vers ' + named(flightNames[id])} onClick={() => fly(id)}>
                        <span>{id === 'milky-way' ? 'Centre de la Voie lactée' : flightNames[id]}</span>
                        <small>{distanceText(norm3(world[id].position))}</small>
                      </button>
                    ))}
                </div>
              ) : (
                <FlightMap world={world} target={target} center={pose.center} fly={fly} />
              )}
            </div>
          ) : (
            <>
              <div
                className={'flight-title' + ((objectName ?? inView).length > 12 ? ' long-title' : '')}
                role="status"
              >
                <span>
                  {trip
                    ? phase
                    : wide
                      ? 'Centré sur'
                      : atSouth
                        ? 'Carte radio · profondeur simulée'
                      : atWall || atDust || atFibre
                        ? look.region === 'dr21-wall' ||
                          look.region === 'dr21-dust' ||
                          look.region === 'dr21-fibre'
                          ? 'Dans DR21 · vue simulée'
                          : 'Nuage simulé'
                        : atLocalArm
                          ? 'Notre quartier dans la Voie lactée'
                          : atDR21
                            ? 'Un nuage où naissent des étoiles'
                            : atCrab
                              ? 'Après une explosion d’étoile'
                              : atHercules
                                ? 'Amas d’Hercule · Voie lactée'
                                : closeDisk && look.region === 'nursery'
                                  ? 'Dans un amas d’étoiles'
                                  : closeDisk && look.region
                                    ? 'Dans la galaxie'
                                    : portraitLabel}
                </span>
                <h2>{objectName ?? inView}</h2>
              </div>
              {!trip && (
                <div className="flight-zoom">
                  <button
                    aria-label="Se rapprocher"
                    disabled={pose.distance <= nearDistance * 1.001}
                    onClick={() => steer(0, 0, -0.3)}
                  >
                    <Plus />
                  </button>
                  <button
                    aria-label="S’éloigner"
                    disabled={pose.distance >= farDistance * 0.999}
                    onClick={() => steer(0, 0, 0.3)}
                  >
                    <Minus />
                  </button>
                  <button
                    aria-label={atFibre ? 'Revoir ce point du brin de face' : 'Recentrer la vue'}
                    title={atFibre ? 'Revoir ce point du brin de face' : 'Recentrer la vue'}
                    onClick={recenterView}
                  >
                    <Crosshair />
                  </button>
                </div>
              )}
              <div className="flight-caption">
                {trip ? (
                  <>
                    <strong>
                      {trip.from ? flightNames[trip.from] + ' → ' + name : 'Vers ' + named(name)}
                    </strong>
                    <span>
                      {distanceText(norm3(sub3(world[target].position, trip.start.center)))}{' '}
                      {trip.from &&
                      norm3(sub3(trip.start.center, world[trip.from].position)) < world[trip.from].radius * 0.00001
                        ? 'entre les deux centres'
                        : 'depuis le point de départ'}
                    </span>
                    <p>{flightCue}</p>
                  </>
                ) : (
                  <>
                    <span>{wide ? 'Dans le ciel' : 'À observer'}</span>
                    <p>
                      {!wide && observingHaze ? 'Suis le liseré bleu autour de Pluton. Le Soleil est derrière la planète naine. Sa lumière traverse la brume, qui la dévie vers toi. Tourne autour du globe pour voir l’éclat de la brume changer.' : !wide && current==='neptune' && neptuneBand==='889' ? 'Repère les nuages clairs au-dessus de l’atmosphère sombre. Avance l’heure pour suivre leur déplacement.' : site ? site.clue : focusedMoon ? galilean[focusedMoon.id].clue : jovian === 'system' ? 'Touche le nom d’une lune pour l’approcher. Avance l’heure pour la suivre autour de Jupiter.' : jovian === 'shadow' ? 'Pendant le passage, l’ombre d’Io dessine une petite tache sombre sur les nuages. Avance l’heure pour suivre sa course.' : armClue ??
                        (wide && isStar(current) && !galacticScale
                          ? 'Observe les étoiles autour de toi. Leur position apparente change quand tu voyages de l’une à l’autre.'
                          : wide
                          ? galacticScale
                            ? 'Retrouve la Voie lactée. Les autres lueurs sont ses galaxies voisines.'
                            : outInSpace
                              ? 'Tu quittes le Système solaire. Éloigne-toi encore pour voir le disque de la Voie lactée.'
                              : young
                                ? 'Les planètes tournent autour du Soleil. Touche un nom pour partir là-bas.'
                                : 'Suis les orbites autour du Soleil. Touche le nom d’une destination pour la rejoindre.'
                          : edgeOn
                            ? current === 'm33'
                              ? 'Le disque forme un ruban très mince. Regarde les nuages de poussière qui cachent une partie de ses étoiles.'
                              : 'Suis la bande sombre au milieu du disque. La poussière y cache des étoiles. Le centre doré dépasse de chaque côté de la bande.'
                            : faceOn
                              ? 'Suis un bras depuis le centre vers le bord. Passe de profil pour découvrir son épaisseur.'
                              : closeDisk
                                ? atCrab
                                  ? crabBand !== 'optical'
                                    ? 'Tourne autour des filaments. Le bleu montre le gaz qui se rapproche de la Terre, le rouge celui qui s’en éloigne.'
                                    : atPulsar
                                      ? 'Au centre, tu vois le pulsar. C’est le cœur minuscule de l’étoile explosée, et il tourne très vite sur lui-même. Il projette un fin jet bleu. Son énergie fait briller le nuage.'
                                      : 'Suis un filament orange en tournant. Ce gaz a été projeté quand l’étoile a explosé.'
                                  : atHercules
                                    ? pose.distance < 70 * auPerLightYear
                                      ? 'Tourne autour du cœur. Les étoiles proches défilent devant les plus lointaines. Les plus orangées représentent des géantes rouges.'
                                      : 'Repère la boule d’étoiles, plus serrées au centre. Leur gravité les garde ensemble. Rapproche-toi pour les distinguer.'
                                    : isGalaxy(current) && world[current].galaxy.kind === 'dwarf'
                                      ? 'Tourne autour des étoiles éparses. Celles qui sont proches semblent se déplacer davantage.'
                                      : look.region === 'nursery'
                                        ? 'Repère une étoile bleue dans le nuage. Sa lumière bleuit la poussière voisine. Le gaz brille en rose autour des filaments sombres.'
                                        : look.region
                                          ? 'Suis une traînée sombre dans le bras. Sa poussière cache des étoiles. Touche un nuage lumineux pour t’en approcher.'
                                          : 'Regarde les étoiles dorées près du centre. Les traînées sombres sont de la poussière qui absorbe leur lumière.'
                                : (young && youngClues[current]) || clues[current])}
                    </p>
                    {isPlutoBody(current) && !wide && <dl className="flight-star-readings"><div><dt>Distance entre Pluton et Charon</dt><dd>{Math.round(norm3(sub3(world.charon.position,world.pluto.position))*AU_METERS/1000).toLocaleString('fr-FR')} km</dd></div></dl>}
                    {focusedMoon && !site && <dl className="flight-star-readings">
                      <div><dt>Distance au centre de Jupiter</dt><dd>{distanceText(norm3(focusedMoon.offset))}</dd></div>
                      <div><dt>Rayon moyen</dt><dd>{number.format(galilean[focusedMoon.id].radiusKm)} km</dd></div>
                    </dl>}
                    {isStar(current) && !wide && <dl className="flight-star-readings">
                      <div><dt>Température</dt><dd>{(Math.round((stellarNeighbours[current].temperatureK - 273) / 10) * 10).toLocaleString('fr-FR')} °C</dd></div>
                      <div><dt>Rayon</dt><dd>{stellarNeighbours[current].radiusSolar.toLocaleString('fr-FR',{ maximumSignificantDigits:3 })} fois celui du Soleil</dd></div>
                    </dl>}
                  </>
                )}
              </div>
            </>
          )}
        </section>
        {map ? null : trip ? (
          <div className="flight-controls en-route">
            <button type="button" className="min-h-11" onClick={() => setTrip((t) => t && { ...t, playing: !t.playing })}>
              {trip.playing ? <Pause /> : <Play />}
              {trip.playing ? 'Pause' : 'Reprendre'}
            </button>
            <input
              type="range"
              className="min-h-11"
              aria-label="Parcourir le trajet"
              aria-valuetext={Math.round(trip.progress * 100) + ' % du trajet vers ' + named(name)}
              min={0}
              max={1000}
              value={Math.round(trip.progress * 1000)}
              onChange={(e) => {
                const progress = e.target.valueAsNumber / 1000;
                setTrip((t) => t && { ...t, progress, playing: false });
              }}
            />
            <button type="button" className="min-h-11" onClick={() => arrive(trip.to)}>
              Arriver <ArrowRight />
            </button>
          </div>
        ) : (
          <div className="flight-controls">
            {binary && <button type="button" className="flight-inspect" onClick={()=>visitBinary(binary)}>Explorer les deux étoiles</button>}
            {current==='uranus' && !trip && <><button type="button" className="flight-inspect" onClick={()=>togglePilot('miranda')}>Explorer les lunes d’Uranus</button><button type="button" className="flight-inspect" onClick={()=>togglePilot('voyager-uranus')}>Voir le passage de Voyager 2</button><button type="button" className="flight-inspect" onClick={()=>togglePilot('voyager-uranus','epsilon')}>Survoler l’anneau Épsilon</button></>}
            {current==='jupiter' && (['io','ganymede','callisto'] as const).map(id=>(!focusedMoon || focusedMoon.id===id) && <button key={id} type="button" className="flight-inspect" onClick={()=>togglePilot(id)}>Explorer {galilean[id].name}</button>)}
            {current==='jupiter' && (!focusedMoon || focusedMoon.id==='europa') && <button type="button" className="flight-inspect" onClick={()=>togglePilot('europa')}>Explorer la lune Europe</button>}
            {current==='pluto' && !trip && <button type="button" className="flight-inspect" aria-pressed={observingHaze} onClick={()=>{
              const url=new URL(location.href);if(observingHaze)url.searchParams.delete('site');else url.searchParams.set('site','brume-pluton');resetLook();history.replaceState(null,'',url);
            }}>{observingHaze?'Retrouver la face éclairée':'Voir la brume à contre-jour'}</button>}
            {isPlutoBody(current) && !trip && <button type="button" className="flight-inspect" onClick={()=>togglePilot(current==='pluto'?'relief-pluton':'relief-charon')}>Survoler les reliefs</button>}
            {current==='earth' && !trip && <button type="button" className="flight-inspect" onClick={()=>togglePilot('relief-terre')}>Survoler les reliefs</button>}
            {current==='earth' && !trip && <button type="button" className="flight-inspect" onClick={()=>togglePilot('moon')}>Explorer la Lune</button>}
            {current==='neptune' && !trip && <button type="button" className="flight-inspect" onClick={()=>togglePilot('nuages-neptune','anneaux')}>Explorer les anneaux</button>}
            {current==='neptune' && !trip && <button type="button" className="flight-inspect" onClick={()=>togglePilot('triton')}>Explorer Triton</button>}
            {current==='saturn' && !trip && <button type="button" className="flight-inspect" onClick={()=>togglePilot('radar-titan')}>Survoler Titan au radar</button>}
            {current==='saturn' && !trip && <button type="button" className="flight-inspect" onClick={()=>togglePilot('cassini-lunes')}>Explorer les petites lunes</button>}
            {current==='saturn' && !trip && (['mimas','enceladus','tethys','dione','rhea','titan','iapetus'] as const).map(id=><button key={id} type="button" className="flight-inspect" onClick={()=>togglePilot(id)}>Explorer {saturnMoonName(id)}</button>)}
            {current==='mars' && !trip && (['phobos','deimos'] as const).map(id=><button key={id} type="button" className="flight-inspect" onClick={()=>togglePilot(id)}>Explorer {martianSites[id].name}</button>)}
            {current==='saturn' && !trip && <button type="button" className="flight-inspect" onClick={()=>togglePilot('anneaux')}>Survoler les anneaux</button>}
            {atSouth && (
              <div className="flight-radio-tools">
                <label className="flight-radio-select">
                  Brin à suivre
                  <select className="min-h-11" value={southId} onChange={e => visitSouth(Number(e.target.value))}>
                    {southFibres.map(f => <option key={f.id} value={f.id}>Brin {f.id}</option>)}
                  </select>
                </label>
                <button type="button" className="min-h-11" aria-pressed={look.isolatedSouth}
                  onClick={() => setLook(v => ({ ...v, isolatedSouth: !v.isolatedSouth }))}>
                  Montrer seulement ce brin
                </button>
                {neighbour && !look.ride?.playing && (
                  <button type="button" className="min-h-11" onClick={() => visitSouth(neighbour.id, neighbour.fraction)}>
                    Suivre le brin {neighbour.id} ici
                  </button>
                )}
              </div>
            )}
            {atFibre && look.ride && (
              <div className="flight-fibre-controls" role="group" aria-label="Parcours du brin">
                {([-1, 1] as const).map((direction) => {
                  const playing = look.ride!.playing && look.ride!.direction === direction;
                  const label = direction === 1 ? 'Avancer' : 'Reculer';
                  return (
                    <button
                      type="button"
                      key={direction}
                      className="flight-fibre-play min-h-11"
                      aria-label={playing ? 'Mettre le parcours en pause' : label + ' le long du brin'}
                      disabled={direction === 1 ? look.ride!.fraction === 1 : look.ride!.fraction === 0}
                      onClick={() => toggleRide(direction)}
                    >
                      {playing ? <Pause /> : direction === 1 ? <ArrowRight /> : <ArrowLeft />}
                      {playing ? 'Pause' : label}
                    </button>
                  );
                })}
                <label>
                  <span>Position sur le brin</span>
                  <input
                    type="range"
                    className="min-h-11"
                    min={0}
                    max={1000}
                    value={Math.round(look.ride.fraction * 1000)}
                    aria-valuetext={Math.round(look.ride.fraction * 100) + ' % du parcours'}
                    onChange={(e) => seekFibre(e.target.valueAsNumber / 1000)}
                  />
                </label>
                <output aria-hidden="true">{Math.round(look.ride.fraction * 100)} %</output>
              </div>
            )}
            <label className="flight-scale">
              <span>{atFibre ? 'Brin' : cosmic ? 'Étoiles' : current === 'sun' || isStar(current) ? 'Étoile' : 'Globe'}</span>
              <input
                type="range"
                className="min-h-11"
                aria-label="Éloignement de la caméra"
                aria-valuetext={
                  distanceText(pose.distance) + (look.region ? ' de la région observée' : ' du point observé')
                }
                min={0}
                max={1000}
                value={Math.round((1000 * Math.log(pose.distance / nearDistance)) / scaleSpan)}
                onChange={(e) => {
                  stopApproach();
                  const zoom = Math.log(nearDistance / end.distance) + (scaleSpan * e.target.valueAsNumber) / 1000;
                  setLook((v) => ({ ...v, zoom }));
                }}
              />
              <span>{atFibre ? 'Nuage' : 'Galaxies voisines'}</span>
            </label>
            {current === 'jupiter' && <>
              {focusedMoon?.id==='io' && <button type="button" className="flight-inspect" onClick={()=>togglePilot('tvashtar')}>Voir l’éruption de Tvashtar</button>}
              {!focusedMoon && <button type="button" className="flight-inspect" onClick={()=>togglePilot('tempete')}>Voir la Grande Tache rouge</button>}
              <select aria-label="Point de vue dans le système de Jupiter" value={jovian ?? 'jupiter'}
                onChange={e => { const v=e.target.value; observeJupiter(isMoon(v) || v==='system' ? v : null); }}>
                <option value="jupiter">Jupiter</option>
                <option value="system">Les quatre plus grandes lunes</option>
                {moonIds.map(id => <option key={id} value={id}>{galilean[id].name}</option>)}
                {jovian === 'shadow' && <option value="shadow">Ombre d’Io</option>}
              </select>
              {focusedMoon ? <button type="button" className="flight-inspect" onClick={()=>observeJupiter(focusedMoon.id,!site)}>
                {site ? 'Revoir '+galilean[focusedMoon.id].name+' en entier' : 'Voir '+moonSites[focusedMoon.id].name+' au soleil'}
              </button> : <button type="button" className="flight-inspect" onClick={()=>observeJupiter('shadow')}>Voir un passage d’ombre</button>}
            </>}
            {current==='saturn' && <SaturnSpectrum band={saturnBand} change={changeSaturnBand} enter={()=>togglePilot('nuages-saturne')}/>}
            {current==='neptune' && <NeptuneSpectrum band={neptuneBand} change={changeNeptuneBand} enter={()=>togglePilot('nuages-neptune')} vortex={()=>togglePilot('nuages-neptune','vortex')}/>}
            {current==='venus' && <VenusSpectrum band={venusBand} change={changeVenusBand} enter={()=>togglePilot('nuages-venus')} radar={()=>togglePilot('radar-venus')}/>}
            {current==='mercury' && <><button type="button" onClick={()=>togglePilot('raditladi')}>Voir le cratère Raditladi</button><button type="button" onClick={()=>togglePilot('raditladi','hokusai')}>Explorer le cratère Hokusai</button></>}
            {current === 'mars' && <><button type="button" onClick={()=>togglePilot('olympus')}>Voir le volcan Olympus Mons</button><button type="button" onClick={()=>togglePilot('olympus','syrtis')}>Survoler Syrtis Major</button><button type="button" onClick={()=>{ freezeClock(); setSurvey(true); }}>Survoler le relief</button><button type="button" onClick={()=>jezero(true)}>Explorer le cratère Jezero</button></>}
            {current === 'milky-way' && (!look.region || look.region === 'dr21') && (
              <button
                className="flight-inspect"
                onClick={() => inspect(localArmView.offset, localArmView.distance, 'local-arm')}
              >
                {look.region === 'dr21' ? 'Revenir au bras d’Orion' : 'Situer le Soleil'}
              </button>
            )}
            {atLocalArm && (
              <button
                className="flight-inspect"
                onClick={() => inspect(cygnusNursery.offset, dr21OverviewDistance, 'dr21')}
              >
                Approcher le nuage DR21
              </button>
            )}
            {(atDR21 || look.region === 'dr21-wall' || look.region === 'dr21-dust' || look.region === 'dr21-fibre') && (
              <button className="flight-inspect" onClick={() => visitSouth(southId)}>Explorer le filament sud</button>
            )}
            {atSouth && (
              <button className="flight-inspect" onClick={() => inspect(cygnusNursery.offset, dr21OverviewDistance, 'dr21')}>Revoir DR21 en entier</button>
            )}
            {cosmic && (atDR21 || look.region === 'nursery') && nursery && (
              <button
                className="flight-inspect"
                onClick={() => {
                  const wall = nurseryWallView(current, atDR21 ? cygnusNursery : nursery);
                  inspect(wall.offset, wall.distance, atDR21 ? 'dr21-wall' : 'wall', wall);
                }}
              >
                Approcher la paroi éclairée
              </button>
            )}
            {cosmic && !atSouth && (atDust || atFibre) && nursery && (
              <button
                className="flight-inspect"
                disabled={atDust && !path}
                onClick={() => {
                  const measured = look.region === 'dr21-dust' || look.region === 'dr21-fibre',
                    site = measured ? cygnusNursery : nursery;
                  const view = nurseryDustView(
                    current,
                    site,
                    atDust,
                    path ? pointOnFibre(path, path.entry) : undefined,
                  );
                  inspect(
                    view.offset,
                    atDust ? Math.min(view.distance, pose.distance) : view.distance,
                    atDust ? (measured ? 'dr21-fibre' : 'fibre') : measured ? 'dr21-dust' : 'dust',
                    view,
                    site,
                  );
                }}
              >
                {atDust ? 'Suivre un filament' : 'Revoir le nuage sombre'}
              </button>
            )}
            {cosmic && (atWall || atDust) && nursery && (
              <button
                className="flight-inspect"
                onClick={() => {
                  const measured = look.region === 'dr21-wall' || look.region === 'dr21-dust';
                  const site = measured ? cygnusNursery : nursery;
                  const view = atWall
                    ? nurseryDustView(current, site, false, path ? pointOnFibre(path, path.entry) : undefined)
                    : nurseryWallView(current, site);
                  inspect(
                    view.offset,
                    view.distance,
                    atWall ? (measured ? 'dr21-dust' : 'dust') : measured ? 'dr21-wall' : 'wall',
                    view,
                    site,
                  );
                }}
              >
                {atWall ? 'Explorer la poussière sombre' : 'Revenir à la paroi'}
              </button>
            )}
            {cosmic && atWall && nursery && (
              <button
                className="flight-inspect"
                onClick={() =>
                  look.region === 'dr21-wall'
                    ? inspect(cygnusNursery.offset, dr21OverviewDistance, 'dr21')
                    : inspect(
                        diskOffset(current, nursery.center),
                        world[current].radius * nursery.radius * 4,
                        'nursery',
                        end,
                      )
                }
              >
                Revoir le nuage entier
              </button>
            )}
            {cosmic && !look.region && nursery && (
              <button
                className="flight-inspect"
                onClick={() =>
                  inspect(diskOffset(current, nursery.center), world[current].radius * 0.075, 'nursery')
                }
              >
                {world[current].galaxy.kind === 'irregular' ? 'Approcher un amas' : 'Explorer un bras'}
              </button>
            )}
            {current === 'milky-way' && !look.region && (
              <button
                className="flight-inspect"
                onClick={() => inspect(herculesCluster.offset, 230 * auPerLightYear, 'm13')}
              >
                Visiter l’amas d’Hercule
              </button>
            )}
            {current === 'milky-way' && (!look.region || look.region === 'nursery') && (
              <button
                className="flight-inspect"
                onClick={() => inspect(crabNebula.offset, crabNebula.arrivalLy * auPerLightYear, 'crab')}
              >
                Voir la nébuleuse du Crabe
              </button>
            )}
            {atCrab && <div className="crab-spectrum" role="group" aria-label="Observation du Crabe">
              <CrabSpectrum band={crabBand} change={setCrabBand}/>
              <button className="flight-inspect" onClick={()=>inspect(crabNebula.offset,pose.distance,'crab',
                {yaw:crabNebula.yaw+Math.PI/2,pitch:0})}>Vue de profil</button>
              <button className="flight-inspect" onClick={()=>inspect(crabNebula.offset,crabNebula.arrivalLy*auPerLightYear,'crab')}>Vue de face</button>
              <button className="flight-inspect" onClick={()=>togglePilot(true)}>Voler dans les filaments</button>
              {crabBand!=='optical' && <small>Bleu : le gaz vient vers la Terre. Rouge : il s’en éloigne.</small>}
            </div>}
            {atCrab && (
              <button
                className="flight-inspect"
                onClick={() =>
                  moveLook(
                    {
                      ...look,
                      zoom: Math.log(
                        ((atPulsar ? crabNebula.arrivalLy : crabNebula.nearLy) * auPerLightYear) / end.distance,
                      ),
                    },
                    1550,
                  )
                }
              >
                {atPulsar ? 'Revoir les filaments' : 'Voir le pulsar'}
              </button>
            )}
            {cosmic && look.region && (
              <button
                className="flight-inspect"
                onClick={() => {
                  resetLook();
                  stage.current?.focus({ preventScroll: true });
                }}
              >
                Revoir la galaxie
              </button>
            )}
            <span className="flight-gesture">
              {atFibre
                ? 'Glisse pour tourner. Pince ou utilise la molette pour zoomer.'
                : atDR21 || atWall || atDust
                  ? 'Glisse pour tourner autour du nuage.'
                  : atCrab
                    ? 'Glisse pour tourner autour des filaments.'
                    : atHercules
                      ? 'Glisse pour tourner autour de l’amas.'
                      : cosmic
                        ? 'Touche la galaxie pour t’approcher. Glisse pour tourner.'
                        : 'Fais glisser le ciel pour tourner.'}
            </span>
            <div className="flight-arrows">
              <button aria-label="Tourner à gauche" onClick={() => steer(-0.36, 0)}>
                <ArrowLeft />
              </button>
              <button aria-label="Tourner à droite" onClick={() => steer(0.36, 0)}>
                <ArrowRight />
              </button>
            </div>
          </div>
        )}
        {requestedPilot==='halley' && <HalleyFlight initialDay={halleyEntry?.day} initialEarth={halleyEntry?.earth} onExit={()=>togglePilot(false)}/>}
        {(requestedPilot==='relief-pluton' || requestedPilot==='relief-charon') && <HorizonsSurvey key={requestedPilot} body={requestedPilot==='relief-pluton'?'pluto':'charon'} world={world} day={instant} onExit={()=>togglePilot(false)}/>}
        {requestedPilot==='radar-venus' && <RadarSurvey body="venus" onExit={()=>togglePilot(new URLSearchParams(location.search).get('retour-radar')==='venus'?'nuages-venus':false)}/>}
        {requestedPilot==='radar-titan' && <RadarSurvey body="titan" onExit={()=>togglePilot(new URLSearchParams(location.search).get('retour-radar')==='titan'?'titan':false)}/>}
        {requestedPilot==='relief-terre' && <EarthTerrainSurvey onExit={()=>togglePilot(false)}/>}
        {requestedPilot==='tvashtar' && <TvashtarEncounter onExit={()=>togglePilot(new URLSearchParams(location.search).get('retour-tvashtar')==='io'?'io':false)}/>}
        {requestedPilot==='cassini-lunes' && <CassiniMoons onExit={()=>togglePilot(false)}/>}
        {requestedPilot==='voyager-uranus' && <UranusEncounter onExit={()=>togglePilot(false)}/>}
        {pilot && requestedPilot!=='relief-pluton' && requestedPilot!=='relief-charon' && requestedPilot!=='radar-venus' && requestedPilot!=='radar-titan' && requestedPilot!=='relief-terre' && requestedPilot!=='halley' && requestedPilot!=='cassini-lunes' && requestedPilot!=='voyager-uranus' && requestedPilot!=='tvashtar' && <FreePilot initialSaturn={requestedPilot==='nuages-saturne'} saturnBand={saturnBand} changeSaturnBand={changeSaturnBand} neptuneBand={neptuneBand} changeNeptuneBand={changeNeptuneBand} initialNeptune={requestedPilot==='nuages-neptune'} initialVenus={requestedPilot==='nuages-venus'} venusBand={venusBand} changeVenusBand={changeVenusBand} initialRaditladi={requestedPilot==='raditladi'} initialOlympus={requestedPilot==='olympus'} initialWeather={requestedPilot==='tempete'} initialHimalaya={requestedPilot==='himalaya'} initialDiskCrossing={requestedPilot==='disque-galactique'} initialGaiaMap={requestedPilot==='gaia'} initialRings={requestedPilot==='anneaux'} initialOrbit={requestedPilot==='orbite'} start={pose} initialDay={instant} initialCrabBand={crabBand} initialTarget={requestedPilot==='nuages-neptune'?'neptune':requestedPilot==='nuages-venus' ? 'venus' : requestedPilot==='raditladi' ? 'mercury' : requestedPilot==='olympus' ? 'mars' : requestedPilot==='tempete' ? 'jupiter' : requestedPilot==='io' || requestedPilot==='ganymede' || requestedPilot==='callisto' || requestedPilot==='europa' || requestedPilot==='moon' || isUranianMoon(requestedPilot) || requestedPilot==='triton' || isMartianMoon(requestedPilot) || isSaturnMoon(requestedPilot) ? requestedPilot : requestedPilot==='pleiades' ? 'pleiades' : requestedPilot==='s2' ? 's2' : requestedPilot==='sgr-a' ? 'sgr-a' : requestedPilot==='himalaya' ? 'earth' : requestedPilot==='disque-galactique' ? 'milky-way' : (requestedPilot==='anneaux' || requestedPilot==='nuages-saturne') ? 'saturn' : isDustId(requestedPilot) || isSpacecraft(requestedPilot) || isTrappist(requestedPilot) || isProxima(requestedPilot) ? requestedPilot : (atCrab?'crab':(focusedMoon?.id ?? target))} exposure={longExposure}
          onExit={()=>togglePilot(false)} onObserve={observeFromPilot}/>}
        {visitingPair && <BinaryVoyage key={visitingPair} id={visitingPair} base={world} day={instant} onExit={()=>visitBinary(null)} />}
        {requestedSite==='perseverance' && current==='mars' && <Perseverance onExit={()=>jezero(false)}/>}
        {survey && current === 'mars' && <MarsSurvey onExit={()=>setSurvey(false)}
          sunlight={bodyFrame('mars', [1,0,0],flightCamera(pose,1,1),instant).local(scale3(world.mars.position,-1/norm3(world.mars.position)))} />}
        <section className="flight-dock" aria-label="Destinations du cosmos">
          <div>
            <h2>Où veux-tu aller ?</h2>
            <span>
              {visit.visited.length} / {flightIds.length} destinations explorées
            </span>
          </div>
          {groupPicker('Choisir une région')}
          {section==='galaxies' && <button type="button" className="voyager-entry" onClick={()=>togglePilot('disque-galactique')}>Traverser la Voie lactée <ArrowRight size={15}/></button>}
          {section==='galaxies' && <button type="button" className="voyager-entry" onClick={()=>togglePilot('sgr-a')}>Visiter le trou noir <ArrowRight size={15}/></button>}
          {section==='galaxies' && <button type="button" className="voyager-entry" onClick={()=>togglePilot('s2')}>Suivre l’étoile S2 <ArrowRight size={15}/></button>}
          {section==='stars' && <button type="button" className="voyager-entry" onClick={()=>togglePilot('pleiades')}>Visiter les Pléiades <ArrowRight size={15}/></button>}
          {section==='stars' && <button type="button" className="voyager-entry" onClick={()=>togglePilot('gaia')}>Voir les étoiles en 3D <ArrowRight size={15}/></button>}
          {section==='stars' && <button type="button" className="voyager-entry" onClick={()=>togglePilot('proxima-centauri')}>Visiter Proxima Centauri <ArrowRight size={15}/></button>}
          {section==='stars' && <button type="button" className="voyager-entry" onClick={()=>visitBinary(binary??'centauri')}>Visiter une étoile double <ArrowRight size={15}/></button>}
          {section==='stars' && <button type="button" className="voyager-entry" onClick={()=>togglePilot('taureau')}>Traverser un nuage sombre <ArrowRight size={15}/></button>}
          {section==='solar' && <button type="button" className="voyager-entry" onClick={()=>togglePilot('halley')}>Survoler la comète de Halley <ArrowRight size={15}/></button>}
          {section==='solar' && <button type="button" className="voyager-entry" onClick={()=>togglePilot('himalaya')}>Survoler l’Himalaya <ArrowRight size={15}/></button>}
          {section==='solar' && <button type="button" className="voyager-entry" onClick={()=>jezero(true)}>Voir Perseverance sur Mars <ArrowRight size={15}/></button>}
          {section==='solar' && <button type="button" className="voyager-entry" onClick={()=>togglePilot('webb')}>Visiter le télescope Webb <ArrowRight size={15}/></button>}
          {section==='solar' && <button type="button" className="voyager-entry" onClick={()=>togglePilot('voyager-1')}>Suivre les sondes Voyager <ArrowRight size={15}/></button>}
          <div className={'flight-destinations ' + section}>
            {destinations.map((id) => (
              <button
                type="button"
                key={id}
                data-destination={id}
                aria-label={'Aller vers ' + named(flightNames[id])}
                aria-pressed={id === target}
                onClick={() => fly(id)}
              >
                {isPlutoBody(id) ? <HorizonsPortrait body={id}/> : <span
                  className={'flight-mini' + (isStar(id) ? ' stellar-mini ' + id : '')}
                  aria-hidden="true"
                  style={isStar(id) ? undefined : {
                    backgroundImage: 'radial-gradient(circle at 30% 25%, #c1e0f6, #344f76 65%, #101b32)',
                    backgroundPositionX: (100 * spriteBodies.indexOf(id)) / (spriteBodies.length - 1) + '%',
                    backgroundSize: spriteBodies.length * 100 + '% 100%',
                  }}
                />}
                <span>{flightNames[id]}</span>
                {visit.visited.includes(id) && <i aria-label="déjà explorée" />}
              </button>
            ))}
            {section === 'stars' && <button type="button" aria-label="Explorer les sept planètes de TRAPPIST-1"
              onClick={()=>togglePilot('trappist-1')}>
              <span className="flight-mini stellar-mini trappist" aria-hidden="true"/>
              <span>TRAPPIST-1 · 7 planètes</span>
            </button>}
          </div>
        </section>
        <footer className="flight-foot">
          <label>
            Date du ciel{' '}
            <input
              type="date"
              className="min-h-11"
              min={planetariumStart}
              max={planetariumEnd}
              value={dateAtPlanetariumDay(day)}
              disabled={!!trip}
              onChange={(e) => {
                const value = planetariumDayAtDate(e.target.value);
                if (value !== null) {
                  const next = Math.min(planetariumDays, value + flightMinute(day)/1440);
                  setPreview(null);
                  address(current, next, true);
                  savePlace(current, next, true);
                }
              }}
            />
          </label>
          {!cosmic && !isStar(current) && <FlightClock day={day} preview={preview} onPreview={setPreview}
            disabled={!!trip || map || expanded || survey || pilot}
            onSet={value => { address(current, value, true); savePlace(current, value, true); }} />}
          {manualDay ? <button type="button" className="min-h-11" disabled={!!trip} onClick={() => {
            address(current, today.day, false);
            savePlace(current, today.day, false);
          }}>Revenir à aujourd’hui</button> : today.notice && <small>{today.notice}</small>}
          {isPlanetId(current) && (
            <a className="min-h-11 inline-flex items-center" href={modelHref(nav.origin, 'systeme-solaire') + '&planete=' + current + '#fiche-astre'}>
              Ouvrir la fiche {deLabel(current === 'earth' ? 'la Terre' : flightNames[current])}{' '}
              <ArrowRight size={14} />
            </a>
          )}
          {aboveEarth && (
            <a
              className="min-h-11 inline-flex items-center"
              href={earthObservationHref(
                nav.origin,
                planetariumUtcMs(instant),
                undefined,
                aboveEarth,
                { zoom: 1, limb: 0, sky: false, view: null },
              )}
            >
              Descendre vers les nuages <ArrowRight size={14} />
            </a>
          )}
          {(wide || cosmic) && !trip && (
            <a className="min-h-11 inline-flex items-center" href={modelHref(nav.origin, 'galaxies')}>
              Explorer les galaxies <ArrowRight size={14} />
            </a>
          )}
        </footer>
        <details className="flight-notes">
          <summary className="min-h-11 inline-flex items-center">Comment fonctionne le voyage ?</summary>
          <p>
            Les planètes sont à leur vraie place, à la date choisie. Les étoiles viennent d’un vrai catalogue.
            Beaucoup de détails, comme les nuages et la surface des étoiles, sont inventés par l’ordinateur.
          </p>
          <p>
            La date et l’heure choisies donnent la place des planètes et le côté qu’elles tournent vers le Soleil.
            L’heure est en UTC, l’heure commune à toute la planète. En France, ajoute 1 heure en hiver et 2 heures en
            été. Quand tu animes le temps, une heure passe en deux secondes. Pendant un trajet, ta caméra va bien plus
            vite qu’une vraie fusée.
          </p>
          <details>
          <summary className="min-h-11 inline-flex items-center">Pour les curieux : sources et calculs</summary>
          <p>
            Les étoiles viennent du catalogue Hipparcos, qui donne leur direction et leur distance. Quand tu voyages,
            l’ordinateur recalcule la place et l’éclat de celles dont la distance est bien connue. Les autres ne
            bougent pas dans le ciel. Les deux étoiles de Sirius et celles d’Alpha Centauri suivent leurs vraies
            orbites. « Pose longue » montre des étoiles plus faibles, comme un appareil photo qui reste ouvert plus
            longtemps. La taille et la température des étoiles à visiter ont été mesurées. Les motifs de leur surface
            sont simulés.
            {' '}<a href={atlasStarCatalogueSource}>Catalogue Hipparcos (ESA et CDS)</a>
            {starStops.map(id => <span key={id}> · <a href={stellarNeighbours[id].source}>{flightNames[id]}</a></span>)}.
          </p>
          <p>
            L’ordinateur dessine Mercure, Vénus, Mars et les quatre planètes géantes d’après leur forme et la direction
            du Soleil. Sur les géantes, les bandes de nuages suivent des vents plus ou moins rapides selon la distance
            à l’équateur. Leurs tourbillons montrent une météo possible. L’air des planètes brille près du bord
            éclairé. Les anneaux font de l’ombre sur leur planète, et la planète en fait sur eux.
          </p>
          <p>
            Sur Mercure, les pentes sont exagérées pour que les ombres se voient. Sur Mars, la hauteur du sol a été
            mesurée au laser par l’instrument MOLA. Au sommet du volcan Olympus Mons, un grand creux
            s’appelle la caldeira. La sonde Mars Express a photographié ses falaises : elles sont dessinées à leur
            vraie taille. Tu peux aussi suivre le
            passage entre la plaine sombre de Syrtis Major et le bassin plus clair d’Isidis.
            {' '}<a href="https://astrogeology.usgs.gov/search/map/mercury_messenger_global_dem_665m">Relief de Mercure (MESSENGER)</a> ·{' '}
            <a href="https://pds-geosciences.wustl.edu/missions/mgs/megdr.html">Relief de Mars (MOLA)</a> ·{' '}
            <a href="https://pds-geosciences.wustl.edu/missions/mars_express/hrsc.htm">Relief vu par Mars Express (HRSC)</a>.
            {' '}<a href="https://science.nasa.gov/photojournal/jets-at-jupiter/">Les courants de Jupiter observés par Cassini</a>.
          </p>
          <p>
            Io, Europe, Ganymède et Callisto suivent leurs orbites à l’heure choisie, d’après les calculs de la NASA
            (JPL Horizons). L’ordinateur reconstruit leurs surfaces. Il calcule aussi l’ombre d’une lune ou de
            Jupiter. Tu vois la scène comme si tu étais sur place à cette heure-là.
          </p>
          <p>
            Sur chaque lune, le lieu à voir
            existe vraiment. Son nom, sa place et son diamètre viennent d’un catalogue officiel, celui de l’Union
            astronomique internationale. Ses reliefs et ses couleurs sont simulés. Le bouton « Voir … au soleil » choisit une heure
            où ce lieu est éclairé.
            {' '}<a href="https://ssd.jpl.nasa.gov/sats/phys_par/">Rayons mesurés (JPL)</a> ·{' '}
            <a href="https://ssd.jpl.nasa.gov/horizons/">Horizons</a> ·{' '}
            <a href={focusedMoon ? 'https://planetarynames.wr.usgs.gov/Feature/'+moonSites[focusedMoon.id].featureId : 'https://planetarynames.wr.usgs.gov/'}>Catalogue des noms de lieux</a> ·{' '}
            <a href="https://science.nasa.gov/image-detail/jupiter-moon-transits/">Passages observés par Hubble</a>.
          </p>
          <p>
            Une année-lumière est la distance que la lumière parcourt en un an. Notre Soleil fait partie d’une galaxie,
            la Voie lactée. Segue 1, une minuscule galaxie voisine, est à environ 75 000 années-lumière du Soleil. D’autres groupes d’étoiles plus proches sont encore
            étudiés pour savoir s’il s’agit de galaxies. Andromède se trouve à environ 2,5 millions
            d’années-lumière de nous.
          </p>
          <p>
            L’ordinateur reconstruit les surfaces, les nuages et la lumière des grands groupes d’étoiles. M13, l’amas
            d’Hercule, est une boule d’étoiles à environ 25 000 années-lumière de la Terre. Sa direction a été mesurée.
            Les étoiles à l’intérieur de l’amas et les nuages dans les bras de la galaxie sont simulés. Le rose montre
            le gaz qui brille autour des jeunes étoiles. La couronne du Soleil est le gaz léger qui l’entoure.
            Elle est éclaircie pour que tu la voies, comme la faible lumière des galaxies.
          </p>
          <p>
            Des astronomes ont mesuré la distance de régions où naissent des étoiles. Ces mesures servent à dessiner
            les bras de la Voie lactée. Les parties lointaines sont estimées. Le nuage DR21 est à environ 4 900
            années-lumière du Soleil. Sa grande crête et ses sept filaments sont dessinés d’après une carte du
            télescope spatial Herschel. Sur cette carte, deux détails séparés de moins d’une demi-année-lumière environ
            se confondent.
          </p>
          <p>
            Les radiotélescopes captent les ondes radio du gaz et distinguent des brins plus fins. Dans le filament
            sud, tu peux en suivre vingt-deux, repérés grâce à une molécule notée H¹³CO⁺. Leur dessin de face reprend
            la carte du radiotélescope NOEMA. Là où deux brins se croisent, les astronomes s’aident de la vitesse du
            gaz pour les distinguer. La profondeur est simulée. Sur cette carte, le plus petit détail visible mesure
            environ 5 700 fois la distance de la Terre au Soleil.
          </p>
          <p>
            Les parois éclairées montrent comment les jeunes étoiles creusent le gaz qui les entoure. Les petits nuages
            sombres et leurs brins de poussière sont des exemples calculés. On en voit de semblables dans d’autres
            nébuleuses.{' '}
            <a href="https://esahubble.org/images/opo0201a/">Voir de vrais petits nuages sombres, les globules de Thackeray, avec Hubble</a>{' '}
            · <a href={milkyWayArmSource}>Lire les mesures de Reid et de ses collègues</a> ·{' '}
            <a href="https://doi.org/10.1051/0004-6361/201219429">Voir la crête de DR21 observée par Herschel</a>{' '}
            · <a href="https://arxiv.org/html/2601.01974v1#S3.F4">Comparer les brins à la carte de NOEMA (figure 4, à droite)</a>.
          </p>
          <p>
            L’ordinateur suit la lumière des étoiles et calcule la part que la poussière absorbe en chemin. La forme
            allongée du centre de la Voie lactée s’inspire d’une carte des étoiles faite depuis la Terre.{' '}
            <a href="https://www.eso.org/public/france/news/eso1339/">Voir les observations de l’ESO</a>.
          </p>
          <p>
            <a href="https://esawebb.org/images/weic2205a/">
              Observer avec Webb le bord d’une cavité dans la nébuleuse de la Carène (en anglais)
            </a>
            .
          </p>
          <p>
            En 1054, on a vu depuis la Terre l’explosion d’étoile qui a formé la nébuleuse du Crabe. Elle est placée ici
            à environ 6 500 années-lumière. En 2016, l’instrument SITELLE a mesuré la lumière et la vitesse de son gaz.
            La profondeur des filaments est calculée comme si le gaz s’éloignait du centre de façon régulière. La
            couleur chaude représente la lumière rouge de l’hydrogène, de l’azote et du soufre. La lumière bleutée
            autour du pulsar est simulée.{' '}
            <a href="https://arxiv.org/abs/2101.02709">Étude de Martin, Milisavljevic et Drissen</a> ·{' '}
            <a href="https://github.com/thomasorb/M1_paper">Données SITELLE</a> ·{' '}
            <a href="/licenses/crab-sitelle-GPL-3.0.txt">Licence des données</a>.{' '}
            <a href="https://science.nasa.gov/mission/hubble/science/explore-the-night-sky/hubble-messier-catalog/messier-1/">
              Voir la nébuleuse avec Hubble (NASA, en anglais)
            </a>
            . Les jets bleus représentent les jets de particules détectés en rayons X.{' '}
            <a href="https://chandra.harvard.edu/press/crabfact.html">
              Voir les observations de Chandra (en anglais)
            </a>
            .
          </p>
          <p>
            <a href="https://science.nasa.gov/mission/hubble/science/explore-the-night-sky/hubble-messier-catalog/messier-13/">
              Observer M13 avec Hubble (NASA, en anglais)
            </a>
          </p>
          </details>
        </details>
      </div>
    </FocusShell>
  );
}
