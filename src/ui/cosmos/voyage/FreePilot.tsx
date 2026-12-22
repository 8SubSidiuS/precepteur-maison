'use client';
import {sampleMaterial} from '@/engines/cosmos/renderer/planetMaterial';
import {InnerIceSurvey} from './InnerIceSurvey';
import {isInnerIce} from '@/engines/cosmos/renderer/innerIceHeat';
import {readInnerVisit,innerIceGlobe,innerIceView,innerKeys,landmarkDay,landmarkBearing,type InnerIceVisit} from '@/engines/cosmos/renderer/innerIceFlight';
import {SaturnSpectrum} from './SaturnSpectrum';
import type {SaturnBand} from '@/engines/cosmos/renderer/saturnWeather';
import { isPlumeSite, plumeLength } from '@/engines/cosmos/renderer/tritonPlumes';
import { TritonStation } from './TritonStation';
import {NeptuneSpectrum, VortexReading} from './NeptuneSpectrum';
import type {NeptuneBand} from '@/engines/cosmos/renderer/neptuneWeather';
import {isUranianMoon,uranianNames,uranianViewpoint,type UranianMoonId} from '@/engines/cosmos/renderer/uranianSites';
import {uranianGlobe} from '@/engines/cosmos/renderer/uranianMoons';
import {IoSurvey} from './IoSurvey';
import {ioApproach,ioView,ioGlobe,ioSite,ioBlock,readIoVisit,type IoVisit} from '@/engines/cosmos/renderer/ioFlight';
import {ImpactSurvey} from './ImpactSurvey';
import {isImpactMoon,impactName,impactGlobe,readImpactVisit,type ImpactMoon,type ImpactVisit} from '@/engines/cosmos/renderer/impactSites';
import {impactView,selectedImpact} from '@/engines/cosmos/renderer/impactFlight';
import {europaGlobe,europaView,europaDaylight,europaSky,europaSites,readEuropaVisit,type EuropaVisit,type EuropaSite} from '@/engines/cosmos/renderer/europaFlight';
import {LunarSurvey} from './LunarSurvey';
import {isNacSite, loadNac, nacSites, withNac, type NacSite} from '@/engines/cosmos/renderer/lunarNac';
import {nacVisit,nacDaylight,isLunarCrater,lunarCraters,lunarCraterDaylight,lunarGlobe,lunarView,malapertDaylight,malapertSky,readLunarVisit,type LunarVisit} from '@/engines/cosmos/renderer/lunarFlight';
import {readTritonVisit,tritonDaylight,tritonGlobe,tritonSites,tritonStationKeys,tritonView,type TritonVisit} from '@/engines/cosmos/renderer/triton';
import {initialTitan,readTitanVisit,titanVisitKeys,titanView,type TitanVisit} from '@/engines/cosmos/renderer/titanFlight';
import {titanState} from '@/engines/cosmos/renderer/saturnMoons';
import { NeptuneRingSurvey } from './NeptuneRingSurvey';
import { defaultNeptuneVisit, isNeptuneRingView, isVortexView, neptuneViews, neptuneLimits, neptuneCloudView, neptuneDaylight, neptuneHeights, neptuneReferenceRadius, neptuneVisitKeys, readNeptuneVisit, type NeptuneVisit, type NeptuneView } from '@/engines/cosmos/renderer/neptuneFlight';
import { defaultVenusVisit, readVenusVisit, venusCloudView, venusVisitKeys, type VenusVisit } from '@/engines/cosmos/renderer/venusFlight';
import { venusCloudHeightKm, venusWindSpeed } from '@/engines/cosmos/renderer/venusClouds';
import { AU_METERS } from '@/engines/cosmos/physics/constants';
import { VenusSpectrum } from './VenusSpectrum';
import type { VenusBand } from '@/engines/cosmos/renderer/venusClouds';
import { mercuryFootprint,hokusaiOverview,hokusaiRangeKm,hokusaiMorning, mercuryFlightView,mercuryVisitKeys,raditladiMorning,raditladiOverview,readMercuryVisit,type MercuryVisit } from '@/engines/cosmos/renderer/mercuryFlight';
import { isMartianMoon, martianSites, type MartianMoonId } from '@/engines/cosmos/renderer/martianSites';
import { MartianRelief } from './MartianRelief';
import { nearMoonGround, martianDaylight,martianGlobe,martianHeight,martianMoonView,readMartianVisit,type MartianVisit } from '@/engines/cosmos/renderer/martianMoonFlight';
import {mdisFilters,mdisReading} from '@/engines/cosmos/renderer/mercuryPhotometry';
import {marsFlightView,marsVisitKeys,olympusTwilight,olympusEvening,olympusSun,olympusMorning,olympusOverview,marsAlbedo,syrtisLengthKm,syrtisMorning,syrtisOverview,readMarsVisit,type MarsVisit} from '@/engines/cosmos/renderer/marsFlight';
import {isTerrainBody,observeSolarSlopes,type TerrainBody} from '@/engines/cosmos/renderer/solarTerrain';
import {getSolarSlopes,loadSolarSlopes,installSolarSlopes,type SolarSlopes} from '@/engines/cosmos/renderer/solarTerrain';
import {isSaturnMoon, isShapedMoon, saturnSites, inktomi, inktomiFlight, readIapetusRoute, iapetusCrossingLength, iapetusCrossingHeight, type IapetusRoute, readRheaVisit, rheaGlobe, type RheaVisit, type SaturnMoonId} from '@/engines/cosmos/renderer/saturnSites';
import {shapedMoonState} from '@/engines/cosmos/renderer/saturnMoons';
import { inktomiTrack, rheaAbsorption } from '@/engines/cosmos/renderer/rheaOptics';
import {rheaView,iapetusDichotomyDay, iapetusRouteView, iapetusCrossing, sunlitSiteDay, sunlitRidgeDay, saturnCraterView,sunlitCraterDay,type CraterView} from '@/engines/cosmos/renderer/saturnCraterFlight';

import {diskCrossing,diskHeightPc,type DiskBearing} from '@/engines/cosmos/renderer/milkyWayFlight';
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  Bookmark,
  Crosshair,
  MoveDown,
  MoveUp,
  Navigation,
  Pause,
  RotateCcw,
  RotateCw,
  X,
} from 'lucide-react';
import {ProximaPanel} from './ProximaPanel';
import {isProxima,proximaHost,proximaHip,proximaSource,type ProximaId} from '@/engines/cosmos/physics/proxima';
import {defaultLimbElevation,proximaBodies,proximaView,type ProximaView} from '@/engines/cosmos/renderer/proximaSystem';
import { GaiaChart } from './GaiaChart';
import { gaiaFlightSky, gaiaLight, gaiaModel, gaiaWaypoint, isGaiaId, loadGaiaNeighbours, lyPerPc, type GaiaSelection } from '@/engines/cosmos/renderer/gaiaNeighbours';
import { CrabSpectrum } from './CrabSpectrum';
import { named } from './FlightMap';
import { deLabel } from '@/ui/text';
import type { CrabBand } from '@/engines/cosmos/renderer/crabSurvey';
import { useToolDraft } from '@/ui/outils/useToolDraft';
import { dateAtPlanetariumDay, planetariumDays, planetariumUtcMs } from '@/engines/cosmos/labs/planetarium';
import { flightTimestamp, utcDial } from '@/engines/cosmos/labs/flightTime';
import { loadFaintSky } from '@/engines/cosmos/renderer/flightPhotometry';
import {
  hipTarget,
  indexedStar,
  searchStars,
  stellarWaypoint,
  starLabel,
  type FlightStar,
} from '@/engines/cosmos/renderer/flightStarIndex';
import { isMoon, type MoonId } from '@/engines/cosmos/physics/galilean';
import { isStar, starStops, stellarNeighbours, starForHip, type StarStop } from '@/engines/cosmos/physics/stellarNeighbours';
import { add3, dot3, norm3, normalize3, scale3, sub3 } from '@/engines/cosmos/physics/ephemeris';
import {
  auPerLightYear,
  flightCamera,
  flightWorld,
  isGalaxy,
  observerFromOrbit,
  planetAxes,
  type CameraPose,
  type ObserverPose,
  type FlightBody,
} from '@/engines/cosmos/renderer/planetFlight';
import { moonStates } from '@/engines/cosmos/renderer/jovianSystem';
import {
  approachWaypoint,
  brakePilot,
  faceTarget,
  guideReached,
  isPilotMark,
  launchPilot,
  markPilot,
  pilotDistance,
  pilotScale,
  readPilot,
  speedRanges,
  stepPilot,
  still,
  turnPilot,
  waypoints,
  type Motion,
  type PilotMark,
  type PilotState,
  type PilotTarget,
  type SpeedRange,
  type Waypoint,
} from '@/engines/cosmos/renderer/freeFlight';
import {
  lowOrbitPlane,
  lowOrbitView,
  orbitPeriod,
  orbitSpeed,
  orbitPhaseTime,
  type OrbitLook,
} from '@/engines/cosmos/renderer/lowEarthOrbit';
import {
  hostId,
  isTrappist,
  isExoplanet,
  nearestTransit,
  type TrappistId,
  type Exoplanet,
} from '@/engines/cosmos/physics/trappist';
import { trappistBodies, trappistView } from '@/engines/cosmos/renderer/trappistSystem';
import { voyagerBodies } from '@/engines/cosmos/physics/voyager';
import { isSpacecraft, webbBody, type SpacecraftId } from '@/engines/cosmos/physics/webb';
import {
  orbitVoyager,
  voyagerAxes,
  voyagerView,
  type ProbeView,
} from '@/engines/cosmos/renderer/voyagerView';
import type { Vec3 } from '@/engines/cosmos/types';
import { WebbPanel } from './WebbPanel';
import { VoyagerPanel } from './VoyagerPanel';
import { TrappistPanel } from './TrappistPanel';
import {
  acquireDust,
  auPerPc,
  cloudView,
  dustEye,
  galacticVector,
  isDustId,
  traceDust,
  type DustMap,
  type DustMode,
  type DustView,
} from '@/engines/cosmos/renderer/localDust';
import {
  enckeOrbit,
  enckeView,
  ringOrbitPlane,
  ringCoordinates,
  saturnCloudStops, saturnCloudView, isSaturnCloudStop, type SaturnCloudStop,
  ringVisit,
  ringSight,
  ringStops,
  type RingStop,
} from '@/engines/cosmos/renderer/saturnFlight';
import { saturnRingSource } from '@/engines/cosmos/physics/saturnRings';
import {himalayaPose,himalayaHour,himalayaDay,type HimalayaSide} from '@/engines/cosmos/renderer/himalayaFlight';
import { nuclearClockLimit } from '@/engines/cosmos/physics/schwarzschild';
import {
  s2DayLimit,
  s2Epoch,
  s2Target,
  type S2Observation,
  type S2View,
} from '@/engines/cosmos/physics/s2';
import {jovianDaylight,jovianSite,jovianWeatherView,readJovianVisit,spotVisit,parcelVisit,parcelDeparture,stormParcel,stormMeridian,trackDuration,type JovianVisit} from '@/engines/cosmos/renderer/jovianAtmosphereFlight';
import {spotWest,zonalWind,lastSpotDay} from '@/engines/cosmos/renderer/jovianWeather';
import {DioneSurvey} from './DioneSurvey';
import {readDioneVisit,dioneDaylight,dioneKeys,dioneView,dioneTracks,type DioneVisit} from '@/engines/cosmos/renderer/dioneFlight';
import {polarSources} from '@/engines/cosmos/renderer/enceladusPlumes';
import enceladusSpacing from '@/engines/cosmos/renderer/enceladus-spacing.json';
import { iceDescent, iceBearing, craterDaylight, enceladusState, enceladusView, iceSunlight, iceGlobe, iceVisitKeys, readIceVisit, type IceVisit, type IceView } from '@/engines/cosmos/renderer/enceladus';
import {clusterPose,clusterEye,type ClusterView} from '@/engines/cosmos/renderer/pleiadesFlight';
import {pleiadesMembers,pleiadesLamps} from '@/engines/cosmos/renderer/pleiadesStars';
import { s2Waypoint, s2Pose, s2RegionAu } from '@/engines/cosmos/renderer/s2Flight';
import { S2Instruments, formatS2Date } from './S2Instruments';
import { aimFlareImage,nuclearPose,nuclearLocation,sgrTarget,sgrWaypoint } from '@/engines/cosmos/renderer/sgrFlight';
import { NucleusInstruments } from './NucleusInstruments';
import { FlightSky } from './FlightSky';
import { SurveyTime, surveyTenths } from './SurveyTime';

function pilotWorld(day: number) {
  const world = flightWorld(day),
    moons = moonStates(day);
  const exos = trappistBodies(day), proxima=proximaBodies(day);
  const probes = [...voyagerBodies(day), webbBody(day, world.earth.position)];
  return { day, world, moons, exos,proxima, probes, bodies: [...waypoints(world, moons, day), ...exos,...proxima, ...probes] };
}
function atS2Date(bodies: Waypoint[], days?: number) {
  return days === undefined ? bodies : bodies.map(body => body.id === s2Target ? s2Waypoint(days) : body);
}
function orbitalPass(day: number, world: ReturnType<typeof flightWorld>) {
  const epoch = Math.min(day, planetariumDays - orbitPeriod / 86400);
  return { day: epoch, seconds: 0, plane: lowOrbitPlane(epoch === day ? world : flightWorld(epoch), epoch) };
}
function coordinate(value: number, positive: string, negative: string) {
  return (
    Math.abs(value).toLocaleString('fr-FR', { maximumFractionDigits: 1 }) +
    '° ' +
    (value < 0 ? negative : positive)
  );
}
function ClusterLabels({ camera,w,h }: {camera:ReturnType<typeof flightCamera>;w:number;h:number}) {
  const used:{x:number;y:number}[]=[];
  return <>{[...pleiadesLamps].sort((a,b)=>a.v-b.v).map(star=>{
    const p=camera.body(scale3(star.position,auPerPc));
    if(!p || p.x<6 || p.x>w-72 || p.y<16 || p.y>h-22 || used.some(q=>Math.abs(q.x-p.x)<65 && Math.abs(q.y-p.y)<17))return null;
    used.push(p);
    return <span key={star.hip} className="cluster-label" style={{left:p.x+7,top:p.y-13}}>{star.name}</span>;
  })}</>;
}
function pilotAddress(mode: 'anneaux' | 'io' | ImpactMoon | UranianMoonId | 'europa' | 'moon' | 'triton' | 'nuages-saturne' | 'nuages-neptune' | 'nuages-venus' | 'raditladi' | MartianMoonId | SaturnMoonId | 'olympus' | 'tempete' | 'pleiades' | 's2' | 'sgr-a' | 'orbite' | 'himalaya' | '1', day?:number,
  {saturn,io,impact,europa,lunar,triton,titan,ice,inner,dione,neptune,venus,mercury,moon,weather,rhea,ridgeLongitude,iapetusCrossingKm,iapetusHeightKm,mars}: {saturn?:SaturnCloudStop;io?:IoVisit;impact?:ImpactVisit;europa?:EuropaVisit;lunar?:LunarVisit;triton?:TritonVisit;titan?:TitanVisit;ice?:IceVisit;inner?:InnerIceVisit;dione?:DioneVisit;neptune?:NeptuneVisit;venus?: VenusVisit;mercury?:MercuryVisit;moon?:MartianVisit;weather?:JovianVisit;rhea?:RheaVisit;ridgeLongitude?:number;iapetusCrossingKm?:number;iapetusHeightKm?:number;mars?:MarsVisit} = {}) {
  const url = new URL(location.href);
  url.searchParams.set('pilotage', mode);
  if (mode==='nuages-saturne' && saturn) url.searchParams.set('vue-saturne',saturn);
  else url.searchParams.delete('vue-saturne');
  if(mode==='io' && io){
    url.searchParams.set('site-io',io.site);url.searchParams.set('vue-io',io.view);
    url.searchParams.set('alt-io',String(io.altitude));url.searchParams.set('cap-io',String(io.bearing));
    if(io.rangeKm!==undefined)url.searchParams.set('distance-io',String(io.rangeKm));else url.searchParams.delete('distance-io');
    if(io.block!==undefined)url.searchParams.set('bloc-io',String(io.block));else url.searchParams.delete('bloc-io');
  } else for(const key of ['site-io','vue-io','alt-io','cap-io','bloc-io','distance-io'])url.searchParams.delete(key);
  if ((mode === 'europa' && europa?.measuredOnly) || (isImpactMoon(mode) && impact?.measuredOnly))
    url.searchParams.set('grain-glace','non');
  else url.searchParams.delete('grain-glace');
  if(isImpactMoon(mode) && impact){
    url.searchParams.set('cratere',impact.site);url.searchParams.set('vue-impact',impact.view);
    url.searchParams.set('cap-impact',String(impact.bearing));url.searchParams.set('alt-impact',String(impact.altitude));
    if(impact.offset)url.searchParams.set('profil-impact',String(impact.offset));else url.searchParams.delete('profil-impact');
  }else for(const k of ['cratere','vue-impact','cap-impact','alt-impact','profil-impact'])url.searchParams.delete(k);
  url.searchParams.delete('cap-europe');
  url.searchParams.delete('distance-europe');
  if(mode==='europa' && europa && europa.view!=='globe'){
    if(europa.bearing!==undefined)url.searchParams.set('cap-europe',String(europa.bearing));
    if(europa.rangeKm!==undefined)url.searchParams.set('distance-europe',String(europa.rangeKm));
    url.searchParams.set('vue-europe',europa.view);
    url.searchParams.set('alt-europe',String(europa.altitude));
  }else{
    url.searchParams.delete('vue-europe');url.searchParams.delete('alt-europe');
  }
  for(const key of ['route-moon','cap-moon','pente-moon','grain-moon'])url.searchParams.delete(key);
  if(mode==='moon'&&lunar&&isNacSite(lunar.view)){
    url.searchParams.set('route-moon',String(lunar.track));
    url.searchParams.set('cap-moon',String(lunar.bearing));
    url.searchParams.set('pente-moon',String(lunar.tilt));
    if(lunar.measuredOnly)url.searchParams.set('grain-moon','non');
  }
  if(mode==='moon' && lunar && lunar.view!=='globe'){
    url.searchParams.set('vue-moon',lunar.view);
    url.searchParams.set('alt-moon',String(lunar.altitude));
  } else {
    url.searchParams.delete('vue-moon');url.searchParams.delete('alt-moon');
  }
  if(mode==='triton' && triton && triton.view!=='globe'){
    url.searchParams.set('vue-triton',triton.view);
    url.searchParams.set('alt-triton',String(triton.altitude));
  } else {
    url.searchParams.delete('vue-triton');url.searchParams.delete('alt-triton');
  }
  for(const key of tritonStationKeys)url.searchParams.delete(key);
  if(mode==='triton' && triton){
    if(triton.station!==undefined)url.searchParams.set('station-triton',String(triton.station));
    if(triton.telescope)url.searchParams.set('objectif-triton','4');
    if(triton.nightExposure)url.searchParams.set('pose-triton','nuit');
    if(triton.vertical)url.searchParams.set('visee-triton','verticale');
    if(triton.section){
      url.searchParams.set('coupe-triton',triton.section.line);
      url.searchParams.set('parcours-triton',String(triton.section.progress));
    }
  }
  for(const key of ['minute-panache','cadre-panache','panache'])url.searchParams.delete(key);
  if(mode==='triton' && triton && isPlumeSite(triton.view)){
    url.searchParams.set('minute-panache',String(triton.minutes??0));
    if(triton.wide)url.searchParams.set('cadre-panache','ensemble');
    if(triton.hidden)url.searchParams.set('panache','masque');
  }
  if(isInnerIce(mode) && inner){
    const values=[inner.view,inner.band,inner.angle,inner.altitude];
    innerKeys.forEach((key,i)=>{if(values[i]===undefined)url.searchParams.delete(key);else url.searchParams.set(key,String(values[i]));});
  }else for(const key of innerKeys)url.searchParams.delete(key);
  if(mode==='dione' && dione){
    const values=[dione.track,dione.distance,dione.altitude,dione.offset,dione.view];
    dioneKeys.forEach((key,i)=>url.searchParams.set(key,String(values[i])));
  } else for(const key of dioneKeys)url.searchParams.delete(key);
  if (mode==='enceladus' && ice) {
    url.searchParams.set(iceVisitKeys[0],ice.view);
    url.searchParams.set(iceVisitKeys[1],String(ice.source));
    url.searchParams.set(iceVisitKeys[2],String(ice.altitude));
    if(ice.bearing!==undefined)url.searchParams.set(iceVisitKeys[3],String(ice.bearing));
    else url.searchParams.delete(iceVisitKeys[3]);
    if(ice.grazing)url.searchParams.set(iceVisitKeys[4],'1');
    else url.searchParams.delete(iceVisitKeys[4]);
  } else for(const key of iceVisitKeys) url.searchParams.delete(key);
  if (mode==='titan' && titan) {
    url.searchParams.set('vue-titan',titan.view);
    url.searchParams.set('brume-titan',titan.band);
    if(titan.aimKm!==undefined)url.searchParams.set('alt-titan',String(titan.aimKm));
    else url.searchParams.delete('alt-titan');
  } else for (const key of titanVisitKeys) url.searchParams.delete(key);
  if(mode==='nuages-neptune' && neptune){
    url.searchParams.set('vue-neptune',neptune.view);
    url.searchParams.set('alt-neptune',String(neptune.altitude));
    url.searchParams.set('trajet-neptune',String(neptune.track));
    if(isNeptuneRingView(neptune.view) && neptune.survey===1989)url.searchParams.set('arcs-neptune','1989');
    else url.searchParams.delete('arcs-neptune');
    if(isNeptuneRingView(neptune.view) && neptune.natural)url.searchParams.set('gain-anneaux','1');
    else url.searchParams.delete('gain-anneaux');
    if(neptune.contrast===3 && isVortexView(neptune.view))url.searchParams.set('contraste-neptune','3');
    else url.searchParams.delete('contraste-neptune');
  }else for(const key of neptuneVisitKeys)url.searchParams.delete(key);
  if (mode === 'nuages-venus' && venus) {
    url.searchParams.set('depart-venus', String(venus.baseDay));
    url.searchParams.set('lat-venus', String(venus.latitude));
    url.searchParams.set('hauteur-venus', String(venus.heightKm));
    if (venus.nadir) url.searchParams.set('vue-venus','verticale');
    else url.searchParams.delete('vue-venus');
  } else for (const key of venusVisitKeys) url.searchParams.delete(key);
  if(mode==='raditladi' && mercury){
    url.searchParams.set('vue-mercure',mercury.view);url.searchParams.set('trajet-mercure',String(mercury.trackKm));
    url.searchParams.set('hauteur-mercure',String(mercury.heightM));
    if (mercury.bearingDeg === undefined) url.searchParams.delete('azimut-mercure');
    else url.searchParams.set('azimut-mercure', String(mercury.bearingDeg));
  }else for(const key of mercuryVisitKeys)url.searchParams.delete(key);
  if(isMartianMoon(mode)&&moon?.view==='impact'&&moon.impact!==undefined)url.searchParams.set('impact-phobos',String(moon.impact));
  else url.searchParams.delete('impact-phobos');
  if(isMartianMoon(mode)&&moon?.measuredOnly)url.searchParams.set('grain-lune','non');
  else url.searchParams.delete('grain-lune');
  if(isMartianMoon(mode) && moon && moon.view!=='globe'){
    url.searchParams.set('vue-lune',moon.view);url.searchParams.set('arc-lune',String(moon.arc));
    if(moon.heightM!==undefined)url.searchParams.set('hauteur-lune',String(moon.heightM));
    else url.searchParams.delete('hauteur-lune');
  }else{url.searchParams.delete('vue-lune');url.searchParams.delete('arc-lune');url.searchParams.delete('hauteur-lune');}
  if (mode==='olympus' && mars) {
    url.searchParams.set('vue-mars',mars.view);
    url.searchParams.set('trajet-mars',String(mars.trackKm));
    url.searchParams.set('hauteur-mars',String(mars.heightM));
  } else for(const key of marsVisitKeys)url.searchParams.delete(key);
  if(weather?.trackMinutes!==undefined)url.searchParams.set('suivi-jupiter',String(weather.trackMinutes));
  else url.searchParams.delete('suivi-jupiter');
  if(weather){
    url.searchParams.set('vue-jupiter',weather.view);
    if(weather.trackMinutes===undefined)url.searchParams.set('lat-jupiter',String(weather.latitude));
    else url.searchParams.delete('lat-jupiter');
  }
  else {url.searchParams.delete('vue-jupiter');url.searchParams.delete('lat-jupiter');}
  if(mode==='rhea' && rhea && rhea.view!=='globe'){
    url.searchParams.set('site-rhea',rhea.site);url.searchParams.set('vue-rhea',rhea.view);
    if(rhea.view==='rim')url.searchParams.set('angle-rhea',String(rhea.angle));else url.searchParams.delete('angle-rhea');
  }else for(const key of ['site-rhea','vue-rhea','angle-rhea'])url.searchParams.delete(key);
  if(mode==='rhea' && rhea?.band)url.searchParams.set('bande-rhea',rhea.band);
  else url.searchParams.delete('bande-rhea');
  if(mode==='rhea' && rhea?.view==='rayons'){
    url.searchParams.set('piste-rhea',String(rhea.trackKm ?? 0));
    url.searchParams.set('alt-rhea',String(rhea.heightKm ?? inktomiFlight.defaultHeight));
  } else {
    url.searchParams.delete('piste-rhea');
    url.searchParams.delete('alt-rhea');
  }
  if (mode === 'iapetus' && ridgeLongitude !== undefined) url.searchParams.set('crete-japet', String(ridgeLongitude));
  else url.searchParams.delete('crete-japet');
  if(mode==='iapetus' && iapetusCrossingKm!==undefined)url.searchParams.set('traversee-japet',String(iapetusCrossingKm));
  else url.searchParams.delete('traversee-japet');
  if(mode==='iapetus' && iapetusCrossingKm!==undefined && iapetusHeightKm!==undefined)url.searchParams.set('alt-japet',String(iapetusHeightKm));
  else url.searchParams.delete('alt-japet');
  if (day !== undefined) url.searchParams.set('date', flightTimestamp(day));
  window.history.replaceState(null, '', url);
}
const validMark = (v: unknown): v is PilotMark | null => v === null || isPilotMark(v);
const bindings: Record<string, [keyof Motion, number]> = {
  w: ['forward', 1],
  z: ['forward', 1],
  s: ['forward', -1],
  a: ['strafe', -1],
  q: ['strafe', -1],
  d: ['strafe', 1],
  r: ['lift', 1],
  f: ['lift', -1],
  arrowleft: ['yaw', -1],
  arrowright: ['yaw', 1],
  arrowup: ['pitch', 1],
  arrowdown: ['pitch', -1],
  x: ['roll', 1],
  c: ['roll', -1],
};
const pad = [
  { key: 'x', title: 'Incliner à gauche', icon: RotateCcw },
  { key: 'z', title: 'Avancer', icon: ArrowUp },
  { key: 'c', title: 'Incliner à droite', icon: RotateCw },
  { key: 'q', title: 'Glisser à gauche', icon: ArrowLeft },
  { key: ' ', title: 'Freiner', icon: Pause },
  { key: 'd', title: 'Glisser à droite', icon: ArrowRight },
  { key: 'r', title: 'Monter', icon: MoveUp },
  { key: 's', title: 'Reculer', icon: ArrowDown },
  { key: 'f', title: 'Descendre', icon: MoveDown },
];
type Mode = 'manual' | 'cruise' | 'guide';
export function FreePilot({
  start,
  initialDay,
  initialTarget,
  initialGaiaMap = false,
  initialDiskCrossing = false,
  initialHimalaya = false,
  initialOrbit = false,
  initialRaditladi = false,
  initialNeptune = false,
  initialVenus = false,
  initialOlympus = false,
  initialWeather = false,
  initialSaturn = false, saturnBand, changeSaturnBand,
  initialRings = false,
  initialCrabBand = 'optical',
  neptuneBand,changeNeptuneBand,venusBand, changeVenusBand,
  exposure,
  onExit,
  onObserve,
}: {
  start: CameraPose;
  initialDay: number;
  initialTarget: PilotTarget;
  initialOrbit?: boolean;
  initialGaiaMap?: boolean;
  initialDiskCrossing?: boolean;
  initialHimalaya?: boolean;
  initialSaturn?: boolean; saturnBand: SaturnBand; changeSaturnBand:(band:SaturnBand)=>void;
  initialRings?: boolean;
  initialRaditladi?:boolean;
  initialNeptune?:boolean;
  initialVenus?:boolean;
  neptuneBand:NeptuneBand;
  changeNeptuneBand:(band:NeptuneBand)=>void;
  venusBand: VenusBand;
  changeVenusBand: (band: VenusBand) => void;
  initialOlympus?:boolean;
  initialWeather?:boolean;
  initialCrabBand?: CrabBand;
  exposure: boolean;
  onExit: () => void;
  onObserve: (id: FlightBody | MoonId, day: number) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null),
    view = useRef<HTMLDivElement>(null);
  const [manualSystem, setSystem] = useState(() => pilotWorld(initialHimalaya?himalayaDay(initialDay,8):initialDay));
  const [orbit, setOrbit] = useState<ReturnType<typeof orbitalPass> | null>(() =>
    initialOrbit ? orbitalPass(initialDay, manualSystem.world) : null,
  );
  const [look, setLook] = useState<OrbitLook>('forward'),
    [rate, setRate] = useState(60),
    [playing, setPlaying] = useState(false);
  const orbitDay = orbit ? orbit.day + orbit.seconds / 86400 : null;
  const system = useMemo(
    () => (orbitDay === null ? manualSystem : pilotWorld(orbitDay)),
    [orbitDay, manualSystem],
  );
  const { day, world, moons } = system;
  const orbitalView = useMemo(
    () => (orbit ? lowOrbitView(orbit.plane, world, day, orbit.seconds, look) : null),
    [orbit, world, day, look],
  );
  useEffect(() => {
    if (!playing) return;
    let id = 0,
      last = performance.now();
    const interval = 1000 / (navigator.gpu ? 60 : 24);
    const tick = (now: number) => {
      if (now - last >= interval - 0.8) {
        const delta = ((now - last) / 1000) * rate;
        last = now;
        setOrbit((o) => (o ? { ...o, seconds: Math.min(orbitPeriod, o.seconds + delta) } : null));
      }
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    const pause = () => setPlaying(false);
    window.addEventListener('blur', pause);
    document.addEventListener('visibilitychange', pause);
    return () => {
      cancelAnimationFrame(id);
      window.removeEventListener('blur', pause);
      document.removeEventListener('visibilitychange', pause);
    };
  }, [playing, rate]);
  useEffect(() => {
    if (orbit && orbit.seconds >= orbitPeriod) setPlaying(false);
  }, [orbit]);
  const [catalogue, setCatalogue] = useState<DataView | null>(null),
    [query, setQuery] = useState('');
  const [catalogueState, setCatalogueState] = useState<'idle' | 'loading' | 'ready' | 'unavailable'>('idle');
  const [selectedStar, setSelectedStar] = useState<FlightStar | null>(null),
    searchPanel = useRef<HTMLDetailsElement>(null);
  const [gaiaMap, setGaiaMap] = useState(false);
  const [gaiaStar, setGaiaStar] = useState<GaiaSelection | null>(null);
  const lastGaia = useRef<GaiaSelection | null>(null);
  const [hipBytes, setHipBytes] = useState<ArrayBuffer | null>();
  const [gaia,setGaiaField]=useState<GaiaSelection['catalogue']>();
  const fieldDay=Math.floor(day);
  useEffect(() => {
    if (!gaia || hipBytes !== undefined) return;
    let live = true;
    void loadFaintSky()
      .then((data) => {
        if (live) setHipBytes(data);
      })
      .catch(() => {
        if (live) setHipBytes(null);
      });
    return () => {
      live = false;
    };
  }, [gaia, hipBytes]);
  const combinedSky = useMemo(
    () => (gaia && hipBytes !== undefined ? gaiaFlightSky(gaia, hipBytes, fieldDay) : undefined),
    [gaia, hipBytes, fieldDay],
  );
  const selectedGaiaLight = useMemo(
    () => (gaiaStar && combinedSky ? gaiaLight(gaiaStar, day, combinedSky.hipRows) : undefined),
    [gaiaStar, day, combinedSky],
  );
  const selectionVersion = useRef(0);
  const starPoint = useMemo(
    () => (gaiaStar ? gaiaWaypoint(gaiaStar, day) : selectedStar ? stellarWaypoint(selectedStar) : null),
    [gaiaStar, day, selectedStar],
  );
  const [s2Trip, setS2Trip] = useState<S2Observation | null>(
    initialTarget === s2Target ? { days: 0, view: 'orbit', track: true } : null,
  );
  const [s2Playing, setS2Playing] = useState(false);
  const localS2Day = s2Trip?.days;
  const s2Days = localS2Day ?? (planetariumUtcMs(day) - s2Epoch) / 86400000;
  const bodies = useMemo(() => {
    const base = atS2Date(system.bodies, localS2Day);
    return starPoint ? [...base, starPoint] : base;
  }, [system, starPoint, localS2Day]);
  const catalogueResults = useMemo(() => searchStars(query, catalogue), [query, catalogue]);
  const normalizedQuery = query.trim().toLowerCase().replace(/[\s-]/g, '');
  const modelQuery=normalizedQuery.replace('α','alpha');
  const namedStops=modelQuery.length<2?[]:starStops.filter(id=>id.replaceAll('-','').startsWith(modelQuery));
  const results=catalogueResults.filter(star=>!namedStops.some(id=>stellarNeighbours[id].hip===star.hip));
  const matchProxima=normalizedQuery.length>=2 && ('proximacentauri'.startsWith(normalizedQuery)||normalizedQuery==='alphacentauric'||normalizedQuery===proximaSource);
  const matchTrappist =
    normalizedQuery.length >= 2 &&
    ['trappist1', '2massj230629280502285'].some((s) => s.startsWith(normalizedQuery));
  const [clearView, setClearView] = useState(false);
  async function acquireCatalogue() {
    if (catalogue) return catalogue;
    setCatalogueState('loading');
    try {
      const d = new DataView(await loadFaintSky());
      setCatalogue(d);
      setCatalogueState('ready');
      return d;
    } catch {
      setCatalogueState('unavailable');
      return null;
    }
  }
  const [target, setTarget] = useState<PilotTarget>(initialOrbit ? 'earth' : initialTarget);
  const body = bodies.find((b) => b.id === target)!;
  const approach = useMemo(() => approachWaypoint(body, world), [body, world]);
  const [crabBand, setCrabBand] = useState<CrabBand>(initialCrabBand);
  const [speed, setSpeed] = useState<SpeedRange>('auto');
  const [inspectionLight, setInspectionLight] = useState(true);
  const [liveProbe, setLiveProbe] = useState(false);
  const [inspection, setInspection] = useState<ProbeView | null>(
    isSpacecraft(initialTarget) ? 'ensemble' : null,
  );
  const [mountainClouds, setMountainClouds] = useState(!initialHimalaya);
  const [himalaya,setHimalaya]=useState<{height:number;side:HimalayaSide}|null>(initialHimalaya?{height:14,side:'sud'}:null);
  const [crossing, setCrossing] = useState(initialDiskCrossing);
  const [plasma,setPlasma]=useState(true);
  const [bending,setBending]=useState(true);
  const [flare,setFlare]=useState(false);
  const [nuclearTime,setNuclearTime]=useState(0);
  const [flowPlaying,setFlowPlaying]=useState(false);
  useEffect(()=>{
    if(!flowPlaying || target!==sgrTarget)return;
    let last=performance.now();
    const timer=window.setInterval(()=>{
      const now=performance.now(), seconds=(now-last)/1000;
      last=now;
      if(!document.hidden)setNuclearTime(t=>Math.min(nuclearClockLimit,t+Math.min(seconds,.3)*30));
    },95);
    return ()=>window.clearInterval(timer);
  },[target,flowPlaying]);
  useEffect(()=>{if(nuclearTime>=nuclearClockLimit)setFlowPlaying(false);},[nuclearTime]);
  const [scrubbing, setScrubbing] = useState(false);
  // A range control can emit multiple input events in one frame. Do not
  // force a Next navigation on every movement over a terrain survey.
  const pendingSurvey = useRef<Parameters<typeof pilotAddress> | null>(null);
  function surveyAddress(...args:Parameters<typeof pilotAddress>){
    if(scrubbing) pendingSurvey.current=args;
    else {
      pendingSurvey.current=null;
      pilotAddress(...args);
    }
  }
  useLayoutEffect(()=>{
    function flush(){
      const address=pendingSurvey.current;
      if(!address)return;
      pendingSurvey.current=null;
      pilotAddress(...address);
    }
    if(!scrubbing)flush();
    else{
      window.addEventListener('pagehide',flush);
      return ()=>window.removeEventListener('pagehide',flush);
    }
  },[scrubbing]);
  const scrubEvents = {
    onPointerDown: () => setScrubbing(true),
    onPointerUp: () => setScrubbing(false),
    onPointerCancel: () => setScrubbing(false),
    onLostPointerCapture: () => setScrubbing(false),
    onBlur: () => setScrubbing(false),
    onKeyDown: (e: KeyboardEvent<HTMLInputElement>) => { if (e.repeat) setScrubbing(true); },
    onKeyUp: () => setScrubbing(false),
  };
  const [bearing, setBearing] = useState<DiskBearing | null>(initialDiskCrossing ? 'centre' : null);
  const [proximaMode, setProximaMode] = useState<ProximaView | null>(
    initialTarget === proximaHost ? 'overview' : isProxima(initialTarget) ? 'globe' : null,
  );
  const [limbElevation, setLimbElevation] = useState(defaultLimbElevation);
  const [exoPlaying, setExoPlaying] = useState(false);
  const advanceExos=useRef<(delta:number)=>void>(()=>{});
  useEffect(() => {
    if (!exoPlaying) return;
    let last = performance.now();
    const timer = window.setInterval(() => {
      const now = performance.now(),
        elapsed = Math.min(250, now - last);
      last = now;
      if (!document.hidden)
        advanceExos.current(elapsed/8000);
    }, 100);
    return () => window.clearInterval(timer);
  }, [exoPlaying]);
  useEffect(() => {
    if (day >= planetariumDays) setExoPlaying(false);
  }, [day]);
  const [transitCenter, setTransitCenter] = useState<number | null>(null);
  const [saturnStop,setSaturnStop] = useState<SaturnCloudStop | null>(() => {
    if (!initialSaturn) return null;
    const value = typeof window==='undefined' ? null : new URLSearchParams(location.search).get('vue-saturne');
    return isSaturnCloudStop(value) ? value : 'bandes';
  });
  const [moonVisit,setMoonVisit]=useState<MartianVisit>(()=>isMartianMoon(initialTarget) && typeof window!=='undefined'
    ? readMartianVisit(new URLSearchParams(window.location.search),initialTarget) : martianGlobe);
  const [ioVisit,setIoVisit]=useState<IoVisit>(()=>initialTarget==='io' && typeof window!=='undefined'
    ? readIoVisit(new URLSearchParams(location.search)) : ioGlobe);
  const [impactVisit,setImpactVisit]=useState<ImpactVisit>(()=>isImpactMoon(initialTarget) && typeof window!=='undefined'
    ? readImpactVisit(initialTarget,new URLSearchParams(location.search)) : impactGlobe('ganymede'));
  type IceTour={body:'moon';site:NacSite;visit:LunarVisit;path:'profile'|'prepare'} | {body:'enceladus';visit:IceVisit;path:'orbit'|'profile'|'prepare'} | {body:'io';visit:IoVisit;path:'orbit'|'profile'|'prepare'} | {body:'europa';visit:EuropaVisit;path:'orbit'} | {body:ImpactMoon;visit:ImpactVisit;path:'orbit'|'profile'|'prepare'};
  const [iceTour,setIceTour]=useState<IceTour|null>(null);
  const tourPoint=useRef<LunarVisit|EuropaVisit|ImpactVisit|IoVisit|IceVisit|null>(null);
  const [europaVisit,setEuropaVisit]=useState<EuropaVisit>(()=>initialTarget==='europa' && typeof window!=='undefined'
    ? readEuropaVisit(new URLSearchParams(location.search)) : europaGlobe);
  const [lunarVisit,setLunarVisit]=useState<LunarVisit>(()=>initialTarget==='moon' && typeof window!=='undefined'
    ? readLunarVisit(new URLSearchParams(location.search)) : lunarGlobe);
  const [tritonVisit,setTritonVisit]=useState<TritonVisit>(()=>initialTarget==='triton' && typeof window!=='undefined'
    ? readTritonVisit(new URLSearchParams(location.search)) : tritonGlobe);
  const [innerVisit,setInnerVisit]=useState<InnerIceVisit>(()=>isInnerIce(initialTarget) && typeof window!=='undefined'
    ? readInnerVisit(initialTarget,new URLSearchParams(location.search)) : innerIceGlobe);
  const [dioneVisit,setDioneVisit]=useState<DioneVisit|null>(()=>initialTarget==='dione' && typeof window!=='undefined'
    ? readDioneVisit(new URLSearchParams(window.location.search)) : null);
  const [iceVisit,setIceVisit]=useState<IceVisit>(()=>initialTarget==='enceladus' && typeof window!=='undefined'
    ? readIceVisit(new URLSearchParams(window.location.search)) : iceGlobe);
  const iceSite=polarSources[iceVisit.source-1];
  const iceHeading=iceVisit.view==='fracture' ? iceBearing(world,day,iceVisit) : 0;
  const iceGrid=(enceladusSpacing as Record<string,number>)[iceSite.id];
  const [titanVisit,setTitanVisit] = useState<TitanVisit>(()=>initialTarget==='titan' && typeof window!=='undefined'
    ? readTitanVisit(new URLSearchParams(window.location.search)) : initialTitan);
  const [neptuneVisit,setNeptuneVisit]=useState<NeptuneVisit|null>(()=>initialNeptune
    ? readNeptuneVisit(new URLSearchParams(typeof window==='undefined'?'':location.search)) : null);
  const [venusVisit,setVenusVisit] = useState<VenusVisit|null>(() => initialVenus
    ? readVenusVisit(new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search), initialDay) : null);
  const [mercuryVisit,setMercuryVisit]=useState<MercuryVisit|null>(()=>initialRaditladi && typeof window!=='undefined'
    ? readMercuryVisit(new URLSearchParams(window.location.search)) : null);
  const [marsVisit,setMarsVisit] = useState<MarsVisit|null>(()=>initialOlympus && typeof window!=='undefined'
    ? readMarsVisit(new URLSearchParams(window.location.search)) : null);
  const [stormPlaying,setStormPlaying] = useState(false);
  const [weather,setWeather]=useState<JovianVisit|null>(()=>initialWeather
    ? readJovianVisit(new URLSearchParams(typeof window==='undefined'?'':window.location.search)) : null);
  const [rheaVisit,setRheaVisit]=useState<RheaVisit>(()=>initialTarget==='rhea' && typeof window!=='undefined' ? readRheaVisit(new URLSearchParams(window.location.search)) : rheaGlobe);
  const [iapetusRoute, setIapetusRoute] = useState<IapetusRoute | null>(() =>
    initialTarget === 'iapetus' && typeof window !== 'undefined'
      ? readIapetusRoute(new URLSearchParams(window.location.search)) : null);
  const ridgeLongitude=iapetusRoute?.view==='ridge' ? iapetusRoute.position : null;
  const [rimAngle,setRimAngle] = useState<number|null>(innerVisit.view==='rim'?innerVisit.angle:rheaVisit.view==='rim'?rheaVisit.angle:null);
  const [clusterDust, setClusterDust] = useState(true);
  const [clusterLabels,setClusterLabels] = useState(false);
  const [overview, setOverview] = useState(initialTarget === hostId);
  const [manualPose, show] = useState(() => {
      if(isUranianMoon(initialTarget))return launchPilot(uranianGlobe(initialTarget,world,day),bodies);
      if(isInnerIce(initialTarget))return launchPilot(innerIceView(initialTarget,world,day,innerVisit),bodies);
      if(initialTarget==='dione' && dioneVisit)return launchPilot(dioneView(world,day,dioneVisit),bodies);
      if(initialTarget==='io')return launchPilot(ioView(world,day,ioVisit),bodies);
      if(isImpactMoon(initialTarget))return launchPilot(impactView(initialTarget,world,day,impactVisit),bodies);
      if(initialTarget==='europa')return launchPilot(europaView(world,day,europaVisit),bodies);
      if(initialTarget==='moon')return launchPilot(lunarView(world,day,lunarVisit),bodies);
      if(initialTarget==='triton')return launchPilot(tritonView(world,day,tritonVisit),bodies);
      if(initialTarget==='titan')return launchPilot(titanView(world,day,titanVisit),bodies);
      if(isMartianMoon(initialTarget))return launchPilot(martianMoonView(initialTarget,world,day,moonVisit),bodies);
      if(neptuneVisit && initialTarget==='neptune')return launchPilot(neptuneCloudView(world,day,neptuneVisit),bodies);
      if(venusVisit && initialTarget==='venus')return launchPilot(venusCloudView(world,day,venusVisit),bodies);
      if(mercuryVisit && initialTarget==='mercury')return launchPilot(mercuryFlightView(world,day,mercuryVisit),bodies);
      if(marsVisit && initialTarget==='mars')return launchPilot(marsFlightView(world,day,marsVisit),bodies);
      if(weather && initialTarget==='jupiter')return launchPilot(jovianWeatherView(world,day,weather),bodies);
      if (initialTarget === 'iapetus' && iapetusRoute) return launchPilot(iapetusRouteView(world,day,iapetusRoute),bodies);
      if(initialTarget==='rhea')return launchPilot(rheaView(world,day,rheaVisit),bodies);
      if(isShapedMoon(initialTarget))return launchPilot(saturnCraterView(initialTarget,world,day,'globe'),bodies);
      if(initialTarget==='enceladus')return launchPilot(enceladusView(world,day,iceVisit.view,iceVisit),bodies);
      if(initialTarget==='pleiades')return launchPilot(clusterPose('front'),bodies);
      if(initialTarget===s2Target)return launchPilot(s2Pose(0,'orbit'),bodies);
      if(initialTarget===sgrTarget)return launchPilot(nuclearPose(),bodies);
      if(himalaya)return launchPilot(himalayaPose(manualSystem.world,manualSystem.day,himalaya.height,himalaya.side),bodies);
      if(initialDiskCrossing)return launchPilot(diskCrossing(0,'centre'),bodies);
      if (saturnStop && initialTarget==='saturn') return launchPilot(saturnCloudView(manualSystem.world,saturnStop),bodies);
      if (initialRings) return launchPilot(ringVisit(manualSystem.world, 'horizon'), bodies);
      if (isDustId(initialTarget)) return launchPilot(cloudView(initialTarget, 'face'), bodies);
      const neighbour = manualSystem.proxima.find((b) => b.id === initialTarget);
      if (neighbour)
        return launchPilot(
          proximaView(
            neighbour,
            manualSystem.proxima[0].position,
            neighbour.id === proximaHost ? 'overview' : 'globe',
          ),
          bodies,
        );
      const probe = manualSystem.probes.find((b) => b.id === initialTarget);
      if (probe)
        return launchPilot(voyagerView(probe, manualSystem.world.earth.position, 'ensemble'), bodies);
      const exo = manualSystem.exos.find((b) => b.id === initialTarget);
      return launchPilot(
        exo ? trappistView(exo, exo.id === hostId ? 'overview' : 'surface') : observerFromOrbit(start),
        bodies,
      );
    }),
    ship = useRef(manualPose);
  // Terrain can arrive after a direct visit, a bookmark, or a quick site change.
  // Only refine the exact pose that requested it, never a pilot who has moved on.
  const pendingTerrain = useRef<{ id: TerrainBody; pose: PilotState; build: () => PilotState } | null>(
    isInnerIce(initialTarget) && innerVisit.view!=='globe' && !getSolarSlopes(initialTarget) ?
      {id:initialTarget,pose:manualPose,build:()=>launchPilot(innerIceView(initialTarget,world,day,innerVisit),bodies)} :
    initialTarget==='dione' && dioneVisit && !getSolarSlopes('dione') ?
      {id:'dione',pose:manualPose,build:()=>launchPilot(dioneView(world,day,dioneVisit),bodies)} :
    initialTarget==='enceladus' && !getSolarSlopes('enceladus') ?
      {id:'enceladus',pose:manualPose,build:()=>launchPilot(enceladusView(world,day,iceVisit.view,iceVisit),bodies)} :
    initialTarget==='io' && !getSolarSlopes('io') ?
      {id:'io',pose:manualPose,build:()=>launchPilot(ioView(world,day,ioVisit),bodies)} :
    isImpactMoon(initialTarget) && !getSolarSlopes(initialTarget) ?
      {id:initialTarget,pose:manualPose,build:()=>launchPilot(impactView(initialTarget,world,day,impactVisit),bodies)} :
    initialTarget==='europa' && !getSolarSlopes('europa') ?
      {id:'europa',pose:manualPose,build:()=>launchPilot(europaView(world,day,europaVisit),bodies)} :
    initialTarget==='moon' && !getSolarSlopes('moon') ?
      {id:'moon',pose:manualPose,build:()=>launchPilot(lunarView(world,day,lunarVisit),bodies)} :
    initialTarget==='triton' && !getSolarSlopes('triton') ?
      {id:'triton',pose:manualPose,build:()=>launchPilot(tritonView(world,day,tritonVisit),bodies)} :
    isMartianMoon(initialTarget) && !getSolarSlopes(initialTarget) ?
      {id:initialTarget,pose:manualPose,build:()=>launchPilot(martianMoonView(initialTarget,world,day,moonVisit),bodies)} :
    initialTarget==='mercury' && mercuryVisit && !getSolarSlopes('mercury') ?
      {id:'mercury',pose:manualPose,build:()=>launchPilot(mercuryFlightView(world,day,mercuryVisit),bodies)} :
    initialTarget === 'mars' && marsVisit && !getSolarSlopes('mars') ?
      {id:'mars',pose:manualPose,build:()=>launchPilot(marsFlightView(world,day,marsVisit),bodies)} :
    initialTarget === 'iapetus' && iapetusRoute && !getSolarSlopes('iapetus')
      ? { id: 'iapetus', pose: manualPose, build: () => launchPilot(iapetusRouteView(world,day,iapetusRoute),bodies) }
      : initialTarget === 'rhea' && (rheaVisit.view === 'rim' || rheaVisit.view === 'rayons') && !getSolarSlopes('rhea')
        ? { id: 'rhea', pose: manualPose, build: () => launchPilot(rheaView(world,day,rheaVisit),bodies) } : null,
  );
  const [terrainFailed,setTerrainFailed] = useState(false);
  const [terrainAttempt,retryTerrain] = useState(0);
  useEffect(() => {
    const start = pendingTerrain.current;
    if (!start || start.pose !== manualPose) return;
    let open = true;
    const refine = () => {
      if (!open || ship.current !== start.pose || pendingTerrain.current!==start) return;
      pendingTerrain.current = null;
      const pose = start.build();
      if(start.id==='moon'&&anchored.current===start.pose)anchored.current=pose;
      ship.current = pose;
      show(pose);
    };
    const load = () => {
      setTerrainFailed(false);
      void loadSolarSlopes(start.id).then(refine).catch(()=>{
        if(open && ship.current===start.pose)setTerrainFailed(true);
      });
    };
    const unsubscribe=observeSolarSlopes(start.id,refine);
    window.addEventListener('online',load);
    load();
    return () => { open=false;unsubscribe();window.removeEventListener('online',load); };
  }, [manualPose,terrainAttempt]);

  const [ringRun, setRingRun] = useState<{
    epoch: number;
    plane: ReturnType<typeof ringOrbitPlane>;
    seconds: number;
  } | null>(null);
  const [ringPlaying, setRingPlaying] = useState(false);
  const snapshot = orbitalView?.pose ?? manualPose;
  const nearRingSystem =
    target === 'saturn' && norm3(sub3(snapshot.eye, world.saturn.position)) < 9 * world.saturn.radius;
  const ringLocation = nearRingSystem ? ringCoordinates(sub3(snapshot.eye, world.saturn.position)) : null;
  const sight = nearRingSystem ? ringSight(snapshot.eye, snapshot.front, world) : null;
  const kmFormat = (n: number) => Math.round(n).toLocaleString('fr-FR');
  const [dust, setDust] = useState<DustMap>();
  const catalogueDust = useMemo(() => {
    if (!dust || !gaia || !combinedSky) return dust;
    const columns = new Uint16Array(combinedSky.hipRows + gaia.count);
    if (combinedSky.hipRows) columns.set(dust.solarTau);
    columns.set(gaia.solarTau, combinedSky.hipRows);
    return { ...dust, solarTau: columns };
  }, [dust, gaia, combinedSky]);
  const [dustError, setDustError] = useState(false),
    [dustTry, retryDust] = useState(0);
  const [dustMode, setDustMode] = useState<DustMode>('optical'),
    [depth, setDepth] = useState(400);
  const eyePc = norm3(snapshot.eye) / auPerPc,
    cloud = isDustId(target);
  const [longExposure, setLongExposure] = useState(exposure || isDustId(initialTarget));
  const localDust = crossing || (eyePc < 1550 && (longExposure || cloud || eyePc > 3));
  useEffect(() => {
    if (!localDust || (dust && (dust.outer || !dustTry))) return;
    let mounted = true;
    setDustError(false);
    acquireDust()
      .then((m) => {
        if (mounted) setDust(m);
      })
      .catch(() => {
        if (mounted) setDustError(true);
      });
    return () => {
      mounted = false;
    };
  }, [localDust, dust, dustTry]);
  const column = cloud && dustMode === 'column';
  const transmission = useMemo(() => {
    if (!dust || !cloud || !localDust) return null;
    const front = galacticVector(snapshot.front);
    return Math.exp(
      -traceDust(dust, dustEye(snapshot.eye), [-front[0], -front[1], -front[2]], column ? depth : 1500).tau,
    );
  }, [dust, cloud, localDust, snapshot, column, depth]);
  const [mode, setMode] = useState<Mode>('manual'),
    [active, setActive] = useState(false);
  const [turning, setTurning] = useState(false);
  const [message, announce] = useState('');
  const [mark, saveMark] = useToolDraft<PilotMark | null>('cosmos/pilotage/repere/v1', null, validMark);
  const held = useRef(new Map<string, string>()),
    drag = useRef<{ id: number; x: number; y: number } | null>(null);
  const [size, setSize] = useState({ w: 900, h: 520 });
  function publish(s: PilotState) {
    ship.current = s;
    show(s);
  }
  function publishTerrain(id: TerrainBody, build: () => PilotState) {
    const pose = build();
    pendingTerrain.current = getSolarSlopes(id) ? null : { id, build, pose };
    publish(pose);
  }
  function stop(text = '') {
    setIceTour(null);
    setStormPlaying(false);
    setS2Playing(false);
    setFlowPlaying(false);
    setRingPlaying(false);
    setRingRun(null);
    held.current.clear();
    setLiveProbe(false);
    setExoPlaying(false);
    setMode('manual');
    setActive(false);
    publish(brakePilot(ship.current));
    announce(text);
  }
  useLayoutEffect(() => {
    const el = dialog.current!,
      opener = document.activeElement;
    el.showModal();
    if(initialGaiaMap)setGaiaMap(true);
    view.current?.focus({ preventScroll: true });
    return () => {
      el.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);
  useLayoutEffect(() => {
    const el = view.current!;
    const measure = () => setSize({ w: Math.max(1, el.clientWidth), h: Math.max(1, el.clientHeight) });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    const blur = () => stop(),
      hide = () => {
        if (document.hidden) stop();
      };
    const release = (e: globalThis.KeyboardEvent) => held.current.delete('key:' + e.code);
    window.addEventListener('keyup', release);
    window.addEventListener('blur', blur);
    document.addEventListener('visibilitychange', hide);
    return () => {
      window.removeEventListener('keyup', release);
      window.removeEventListener('blur', blur);
      document.removeEventListener('visibilitychange', hide);
    };
  }, []);
  useEffect(() => {
    if (!active) return;
    let task = 0,
      last = performance.now();
    const tick = (now: number) => {
      const pivot = body.id === 'saturn' && mode === 'manual' &&
        Array.from(held.current.values()).some(k => bindings[k]?.[0]==='yaw'||bindings[k]?.[0]==='pitch');
      if (now - last < (pivot ? 14 : 1000 / 32)) {
        task = requestAnimationFrame(tick);
        return;
      }
      const input = { ...still };
      if (mode === 'cruise') input.forward = 1;
      for (const key of new Set(held.current.values())) {
        const [axis, value] = bindings[key];
        input[axis] = Math.max(-1, Math.min(1, input[axis] + value));
      }
      const next = stepPilot(
        ship.current,
        input,
        speed,
        (now - last) / 1000,
        bodies,
        mode === 'guide' ? approach : undefined,
      );
      last = now;
      publish(next);
      if (next.contact) {
        const hit = bodies.find((b) => b.id === next.contact);
        stop(hit ? 'Vol arrêté près ' + deLabel(named(hit.name)) + '.' : 'Tu as atteint le bord de la zone à explorer. Fais demi-tour pour continuer.');
        return;
      }
      if (mode === 'guide' && guideReached(next, approach)) {
        stop('Te voilà près ' + deLabel(named(body.name)) + '.');
        publish(faceTarget(brakePilot(next), body));
        return;
      }
      if (mode === 'manual' && !held.current.size && !norm3(next.velocity)) {
        setActive(false);
        return;
      }
      task = requestAnimationFrame(tick);
    };
    task = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(task);
  }, [active, mode, speed, bodies, body, approach]);
  const camera = useMemo(() => flightCamera(snapshot, size.w, size.h), [snapshot, size]);
  const delta = sub3(body.position, snapshot.eye),
    range = norm3(delta),
    markAt = camera.body(body.position);
  const inFrame =
    !!markAt && markAt.x >= 28 && markAt.x <= size.w - 28 && markAt.y >= 50 && markAt.y <= size.h - 48;
  let bx = dot3(delta, camera.right),
    by = -dot3(delta, camera.up);
  if (Math.hypot(bx, by) < range * 1e-9) {
    bx = 0;
    by = 1;
  }
  const edge = Math.min(
    (camera.cx - 25) / Math.max(1e-20, Math.abs(bx)),
    (camera.cy - 49) / Math.max(1e-20, Math.abs(by)),
  );
  const beacon = inFrame ? markAt! : { x: camera.cx + bx * edge, y: camera.cy + by * edge };
  const environment = pilotScale(snapshot.eye, bodies);
  const close = environment.nearest;
  const nearTerrain = close.terrainAxes && norm3(sub3(snapshot.eye,close.position)) < close.radius*1.5 ? close.id : null;
  const [,refreshAltimeter] = useState(0);
  useEffect(() => {
    if (!isTerrainBody(nearTerrain) || getSolarSlopes(nearTerrain)) return;
    let open = true;
    void loadSolarSlopes(nearTerrain).then(() => { if (open) refreshAltimeter(n => n+1); }).catch(() => {});
    return () => { open = false; };
  }, [nearTerrain]);
  const galactic = norm3(snapshot.eye) > 5000 * auPerLightYear;
  const scene: FlightBody = galactic
    ? (system.bodies
        .filter((b) => isGalaxy(b.id))
        .reduce((a, b) =>
          norm3(sub3(snapshot.eye, b.position)) / b.radius < norm3(sub3(snapshot.eye, a.position)) / a.radius
            ? b
            : a,
        ).id as FlightBody)
    : isSpacecraft(close.id) || isTrappist(close.id) || isProxima(close.id) || isDustId(close.id) || close.id === s2Target || close.id === sgrTarget || close.id === 'crab' || close.id === 'pleiades'
      ? 'sun'
      : close.id==='moon' ? 'earth' : isUranianMoon(close.id) ? 'uranus' : close.id==='triton' ? 'neptune' : isMartianMoon(close.id) ? 'mars' : isSaturnMoon(close.id) ? 'saturn' : isMoon(close.id) || hipTarget(close.id) || isGaiaId(close.id)
        ? 'jupiter'
        : close.id;
  function placeOnRingOrbit(run: NonNullable<typeof ringRun>, seconds: number) {
    const t = Math.min(enckeOrbit.period, Math.max(0, seconds)),
      next = pilotWorld(run.epoch + t / 86400);
    setSystem(next);
    setRingRun({ ...run, seconds: t });
    publish(
      launchPilot(
        { ...enckeView(next.world, run.plane, t), focalScale: ship.current.focalScale },
        next.bodies,
      ),
    );
    if (t >= enckeOrbit.period) setRingPlaying(false);
  }
  function startRingOrbit() {
    if(saturnStop){setSaturnStop(null);pilotAddress('anneaux',day);}
    stop();
    const epoch = Math.min(day, planetariumDays - enckeOrbit.period / 86400);
    placeOnRingOrbit(
      { epoch, plane: ringOrbitPlane(epoch === day ? world : flightWorld(epoch)), seconds: 0 },
      0,
    );
    setRingPlaying(true);
  }
  const ringTick = useRef((dt: number) => {});
  ringTick.current = (dt) => {
    if (ringRun) placeOnRingOrbit(ringRun, ringRun.seconds + dt * 900);
  };
  useEffect(() => {
    if (!ringPlaying) return;
    let last = performance.now();
    const timer = window.setInterval(() => {
      const now = performance.now();
      ringTick.current(Math.min(0.25, (now - last) / 1000));
      last = now;
    }, 100);
    return () => window.clearInterval(timer);
  }, [ringPlaying]);
  function visitHimalaya(height:number,side:HimalayaSide,hour?:number) {
    const next=hour===undefined?system:pilotWorld(himalayaDay(day,hour));
    if (!himalaya) {
      select('earth');
      setMountainClouds(false);
      pilotAddress('himalaya');
    }
    setPlaying(false);
    setOrbit(null);
    setSystem(next);
    setHimalaya({height,side});
    publish(launchPilot(himalayaPose(next.world,next.day,height,side),next.bodies));
  }
  function placeS2(view: S2View, days = s2Trip?.days ?? 0) {
    if (target !== s2Target) select(s2Target);
    stop();
    setPlaying(false);
    setOrbit(null);
    pilotAddress('s2');
    setS2Trip({ view, days, track: s2Trip?.track ?? true });
    const nextBodies = atS2Date(bodies, days);
    publish(launchPilot(s2Pose(days, view), nextBodies));
  }
  function moveS2(days: number) {
    if (!s2Trip) return;
    const star = s2Waypoint(days),
      nextBodies = bodies.map((b) => (b.id === s2Target ? star : b));
    const previous = ship.current;
    let pose: ObserverPose = previous;
    if (s2Trip.view === 'star')
      pose = {
        ...previous,
        eye: add3(previous.eye, sub3(star.position, s2Waypoint(s2Trip.days).position)),
      };
    if (s2Trip.view === 'passage') pose = s2Pose(days, 'passage');
    setS2Trip({ ...s2Trip, days });
    publish(launchPilot(pose, nextBodies));
  }
  const s2Tick = useRef<(seconds: number) => void>(() => {});
  s2Tick.current = (dt) => {
    if (!s2Trip) return;
    const next = Math.min(
      s2DayLimit,
      s2Trip.days + dt * (s2Trip.view === 'star' || s2Trip.view === 'passage' ? 2 : 120),
    );
    moveS2(next);
    if (next >= s2DayLimit) setS2Playing(false);
  };
  useEffect(() => {
    if (!s2Playing) return;
    let last = performance.now();
    const timer = window.setInterval(() => {
      const now = performance.now();
      if (!document.hidden) s2Tick.current(Math.min(0.25, (now - last) / 1000));
      last = now;
    }, 90);
    return () => window.clearInterval(timer);
  }, [s2Playing]);
  function visitNucleus(radius?:number,elevation?:number,azimuth?:number) {
    if(target!==sgrTarget)select(sgrTarget);
    stop();
    setOrbit(null);
    if(new URL(location.href).searchParams.get('pilotage')!==sgrTarget)pilotAddress(sgrTarget);
    publish(launchPilot(nuclearPose(radius,elevation,azimuth),bodies));
  }
  const exploringS2 = target===s2Target && norm3(sub3(snapshot.eye,sgrWaypoint.position)) < s2RegionAu;
  const nuclearView = target===sgrTarget ? nuclearLocation(snapshot.eye) : null;
  function enterOrbit() {
    setMountainClouds(true);
    setHimalaya(null);
    stop();
    setPlaying(false);
    setLook('forward');
    setOrbit(orbitalPass(day, world));
    pilotAddress('orbite');
    selectionVersion.current++;
    setTarget('earth');
    setSelectedStar(null);
    setGaiaStar(null);setGaiaField(undefined);setProximaMode(null);
    view.current?.focus({ preventScroll: true });
  }
  function releaseOrbit() {
    if (!orbitalView) return;
    setPlaying(false);
    setSystem(system);
    publish(launchPilot(orbitalView.pose, system.bodies));
    setOrbit(null);
    pilotAddress('1');
    announce('Tu reprends les commandes ici.');
    view.current?.focus({ preventScroll: true });
  }
  function seek(seconds: number) {
    setPlaying(false);
    setOrbit((o) => (o ? { ...o, seconds: Math.max(0, Math.min(orbitPeriod, seconds)) } : null));
  }
  const probe = system.probes.find((b) => b.id === target);
  function visitProbe(id: SpacecraftId, preset: ProbeView) {
    select(id);
    setInspection(preset);
    publish(
      launchPilot(
        voyagerView(system.probes.find((b) => b.id === id)!, world.earth.position, preset),
        system.bodies,
      ),
    );
    view.current?.focus({ preventScroll: true });
  }
  function turnAroundProbe(yaw: number, pitch: number) {
    if (!probe || !inspection) return false;
    publish(
      launchPilot(
        orbitVoyager(probe, world.earth.position, inspection, ship.current.front, yaw, pitch),
        bodies,
      ),
    );
    return true;
  }
  function followProbe(epoch: number) {
    if (!probe || epoch < 0 || epoch > planetariumDays || !Number.isFinite(epoch)) return;
    const next = pilotWorld(epoch),
      dest = next.probes.find((b) => b.id === probe.id)!;
    const previous = ship.current,
      offset = sub3(previous.eye, probe.position);
    const oldAxes = voyagerAxes(probe, world.earth.position),
      newAxes = voyagerAxes(dest, next.world.earth.position);
    const rotate = (v: Vec3) => newAxes.world(oldAxes.local(v));
    const pose =
      norm3(offset) < probe.radius * 1000
        ? {
            ...previous,
            eye: add3(dest.position, rotate(offset)),
            front: rotate(previous.front),
            up: rotate(previous.up),
            right: rotate(previous.right),
          }
        : voyagerView(dest, next.world.earth.position, 'ensemble');
    setSystem(next);
    publish(launchPilot(pose, next.bodies));
  }
  const liveTick = useRef(followProbe);
  liveTick.current = followProbe;
  useEffect(() => {
    if (!liveProbe) return;
    const update = () => {
      const epoch = (Date.now() - planetariumUtcMs(0)) / 86400000;
      if (epoch < 0 || epoch > planetariumDays) {
        setLiveProbe(false);
        return;
      }
      if (!document.hidden) liveTick.current(epoch);
    };
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [liveProbe]);
  function visitExo(
    id: TrappistId,
    viewpoint: 'overview' | 'surface' = id === hostId ? 'overview' : 'surface',
  ) {
    const dest = system.exos.find((b) => b.id === id)!;
    select(id);
    setOverview(viewpoint === 'overview');
    publish(launchPilot(trappistView(dest, viewpoint), system.bodies));
    view.current?.focus({ preventScroll: true });
  }
  function visitProxima(
    id: ProximaId,
    viewpoint: ProximaView = id === proximaHost ? 'overview' : 'globe',
    elevation = limbElevation,
  ) {
    const dest = system.proxima.find((b) => b.id === id)!;
    select(id);
    setProximaMode(viewpoint);
    publish(launchPilot(proximaView(dest, system.proxima[0].position, viewpoint, elevation), bodies));
    if (viewpoint !== 'horizon' || proximaMode !== 'horizon') view.current?.focus({ preventScroll: true });
  }
  function proximaDate(epoch: number, id: ProximaId, viewpoint: ProximaView) {
    const next = pilotWorld(Math.max(0, Math.min(planetariumDays, epoch)));
    const dest = next.proxima.find((b) => b.id === id)!;
    setSystem(next);
    setProximaMode(viewpoint);
    publish(launchPilot(proximaView(dest, next.proxima[0].position, viewpoint, limbElevation), next.bodies));
  }
  useLayoutEffect(() => {
    advanceExos.current = (delta) => {
      if (isProxima(target))
        proximaDate(day + delta, target, proximaMode ?? (target === proximaHost ? 'overview' : 'globe'));
      else setSystem((current) => pilotWorld(Math.min(planetariumDays, current.day + delta)));
    };
  });
  function changeOverviewDay(epoch: number) {
    stop();
    setSystem(pilotWorld(Math.max(0, Math.min(planetariumDays, epoch))));
  }
  function placeTransit(id: Exoplanet, epoch: number) {
    const next = pilotWorld(epoch);
    setSystem(next);
    publish(launchPilot(trappistView(next.exos[0], 'transit'), next.bodies));
    setTarget(id);
  }
  function observeTransit(id: Exoplanet) {
    select(id);
    const center = nearestTransit(id, day, planetariumDays);
    setTransitCenter(center);
    placeTransit(id, center);
  }
  const inSaturnShadow = useMemo(() => isSaturnMoon(target) && iceSunlight(target==='titan' ? titanState(day) : target==='enceladus' ? enceladusState(day) : shapedMoonState(target,day),world.saturn.position,
    world.saturn.radius,world.saturn.flattening,world.sun.radius).visibility < .1, [target,day,world]);
  function placeTitan(visit:TitanVisit) {
    stop();setInspection(null);setTitanVisit(visit);
    pilotAddress('titan',day,{titan:visit});
    publish(launchPilot(titanView(world,day,visit),bodies));
  }
  function changeTitanBand(band:TitanVisit['band']) {
    const visit={...titanVisit,band};
    setTitanVisit(visit);
    pilotAddress('titan',day,{titan:visit});
  }
  function placeIce(view:IceView, epoch=day, source=iceVisit.source, altitude=iceVisit.altitude,
    bearing=view==='fracture' && iceVisit.source===source ? iceVisit.bearing : undefined, grazing=view==='fracture' && iceVisit.grazing) {
    tourPoint.current=null;
    stop();
    setInspection(null);
    const next = epoch === day ? system : pilotWorld(epoch);
    if (next !== system) setSystem(next);
    const visit:IceVisit={view,source,altitude:view==='fracture'?altitude:Math.max(1,altitude),...(bearing!==undefined?{bearing}:{}),...(grazing?{grazing:true}:{})};
    setIceVisit(visit);
    surveyAddress('enceladus',next.day,{ice:visit});
    publishTerrain('enceladus',()=>launchPilot(enceladusView(next.world,next.day,view,visit),next.bodies));
  }
  function placeSaturn(stopAt: SaturnCloudStop, epoch = day) {
    stop(); setInspection(null);
    const instant = Math.min(planetariumDays, Math.max(0, Math.round(epoch*1440)/1440));
    const next = instant===day ? system : pilotWorld(instant);
    if (next!==system) setSystem(next);
    setSaturnStop(stopAt);
    pilotAddress('nuages-saturne',next.day,{saturn:stopAt});
    publish(launchPilot(saturnCloudView(next.world,stopAt),next.bodies));
  }
  function placeWeather(visit:JovianVisit,epoch=day, playback=false) {
    if(!playback)stop();
    setInspection(null);
    const instant=Math.min(planetariumDays,Math.max(0,Math.round(epoch*1440)/1440));
    const next=instant===day?system:pilotWorld(instant);
    if(next!==system)setSystem(next);
    setWeather(visit);
    pilotAddress('tempete',next.day,{weather:visit});
    publish(launchPilot(jovianWeatherView(next.world,next.day,visit),next.bodies));
  }
  const parcel = weather?.trackMinutes === undefined ? null : stormParcel(weather.trackMinutes);
  function startCloudTrack() {
    const visit = parcelVisit(0);
    placeWeather(visit, parcelDeparture(day));
  }
  function moveCloudTrack(minutes: number, playback=false) {
    if (weather?.trackMinutes === undefined) return;
    const available = Math.min(trackDuration, weather.trackMinutes + Math.round((planetariumDays - day) * 1440));
    const elapsed = Math.max(0, weather.trackMinutes-Math.round(day*1440), Math.min(available,minutes));
    placeWeather(parcelVisit(elapsed,weather.view), day + (elapsed - weather.trackMinutes) / 1440,playback);
  }
  useEffect(() => {
    if (!stormPlaying) return;
    const minute = weather?.trackMinutes;
    if (target !== 'jupiter' || orbit || active || minute === undefined || minute >= trackDuration || day >= planetariumDays) {
      setStormPlaying(false);
      return;
    }
    let timer = 0;
    const advance = () => {
      const canvas = view.current?.querySelector<HTMLCanvasElement>('[data-world="jupiter"] canvas');
      if (canvas?.dataset.frame && canvas.dataset.frame === canvas.dataset.requested) {
        moveCloudTrack(minute+1,true);
      } else {
        timer = window.setTimeout(advance,40);
      }
    };
    timer = window.setTimeout(advance,65);
    return () => clearTimeout(timer);
  },[stormPlaying,weather,day,target,orbit,active]);
  function placeIo(visit:IoVisit,epoch=day){
    tourPoint.current=null;
    stop();setInspection(null);
    const next=epoch===day?system:pilotWorld(epoch);
    if(next!==system)setSystem(next);
    setIoVisit(visit);surveyAddress('io',next.day,{io:visit});
    publishTerrain('io',()=>launchPilot(ioView(next.world,next.day,visit),next.bodies));
  }
  // A material comparison keeps the current eye, even after the pilot
  // has turned away from the default direction of a recorded site.
  function toggleIceDetail() {
    tourPoint.current = null;
    stop();
    if (target === 'europa') {
      const visit = { ...europaVisit, measuredOnly: !europaVisit.measuredOnly };
      setEuropaVisit(visit);
      surveyAddress(target, day, { europa: visit });
    } else if (isImpactMoon(target)) {
      const visit = { ...impactVisit, measuredOnly: !impactVisit.measuredOnly };
      setImpactVisit(visit);
      surveyAddress(target, day, { impact: visit });
    }
  }
  function placeImpact(body:ImpactMoon,visit:ImpactVisit,epoch=day){
    tourPoint.current=null;
    stop();setInspection(null);
    const next=epoch===day?system:pilotWorld(epoch);
    if(next!==system)setSystem(next);
    setImpactVisit(visit);
    surveyAddress(body,next.day,{impact:visit});
    publishTerrain(body,()=>launchPilot(impactView(body,next.world,next.day,visit),next.bodies));
  }
  const iceSky=useMemo(()=>target==='europa' && europaVisit.view!=='globe' ? europaSky(day,europaVisit.view) : null,[target,day,europaVisit.view]);
  const europaSite=europaVisit.view!=='globe' && europaVisit.view!=='jupiter' ? europaVisit.view : null;
  const iceRange=europaSite ? europaVisit.rangeKm ?? europaSites[europaSite].distance/1000 : 0;
  function placeEuropa(visit:EuropaVisit,epoch=day) {
    tourPoint.current=null;
    stop();setInspection(null);
    const next=epoch===day?system:pilotWorld(epoch);
    if(next!==system)setSystem(next);
    setEuropaVisit(visit);
    surveyAddress('europa',next.day,{europa:visit});
    publishTerrain('europa',()=>launchPilot(europaView(next.world,next.day,visit),next.bodies));
  }
  // One circuit in 30 s. Keep solar time fixed and integrate elapsed time
  // so that a slower display does not change the path or queue old poses.
  useEffect(()=>{
    if(!iceTour || orbit || target!==iceTour.body)return;
    if(iceTour.path==='prepare'){
      // A software canvas builds its terrain on a stationary frame. At
      // the far rim this covers the whole traverse, unlike the fine cache
      // for an orbit around the centre. Start as soon as its preview lands.
      const start=performance.now();
      let frame=0;
      const ready=()=>{
        const canvas=dialog.current?.querySelector<HTMLCanvasElement>('[data-world="'+target+'"] canvas');
        const key=canvas?.dataset.requested, painted=canvas?.dataset.frame;
        if((key && canvas?.dataset.solarTerrain && (painted===key || painted===key+'/preview')) || performance.now()-start>5000){
          setIceTour(current=>current===iceTour?{...iceTour,path:'profile'}:current);
        }else frame=requestAnimationFrame(ready);
      };
      frame=requestAnimationFrame(ready);
      return ()=>cancelAnimationFrame(frame);
    }
    let frame=0, angle=0, last=performance.now();
    const tick=(now:number)=>{
      if(now-last>=16){
        angle=Math.min(360,angle+Math.min(now-last,100)*.012);
        last=now;
        const bearing=Math.round(((iceTour.visit.bearing??90)+angle)*10)%3600/10;
        if(iceTour.body==='moon'){
          const {from,to}=nacSites[iceTour.site];
          const cursor=iceTour.visit.track??from;
          const start=cursor===to?from:cursor;
          const visit={...iceTour.visit,track:Math.round(start+(to-start)*angle/360)};
          tourPoint.current=visit;
          setLunarVisit(visit);
          publishTerrain('moon',()=>launchPilot(lunarView(world,day,visit),bodies));
        }else if(iceTour.body==='europa'){
          const visit={...iceTour.visit,bearing};
          tourPoint.current=visit;
          setEuropaVisit(visit);
          publishTerrain('europa',()=>launchPilot(europaView(world,day,visit),bodies));
        }else if(iceTour.body==='enceladus'){
          const visit=iceTour.path==='profile'?iceDescent(iceTour.visit,angle/360):{...iceTour.visit,bearing};
          tourPoint.current=visit;
          setIceVisit(visit);
          publishTerrain('enceladus',()=>launchPilot(enceladusView(world,day,'fracture',visit),bodies));
        }else if(iceTour.body==='io'){
          const visit=iceTour.path==='profile'?ioApproach(iceTour.visit,angle/360):{...iceTour.visit,bearing};
          tourPoint.current=visit;
          setIoVisit(visit);
          publishTerrain('io',()=>launchPilot(ioView(world,day,visit),bodies));
        }else{
          const body=iceTour.body;
          const visit:ImpactVisit=iceTour.path==='profile'
            ? {...iceTour.visit,view:'ground',offset:Math.round((angle/360-.5)*10000)/100}
            : {...iceTour.visit,bearing};
          tourPoint.current=visit;
          setImpactVisit(visit);
          publishTerrain(body,()=>launchPilot(impactView(body,world,day,visit),bodies));
        }
        if(angle>=360){setIceTour(null);return;}
      }
      frame=requestAnimationFrame(tick);
    };
    frame=requestAnimationFrame(tick);
    return ()=>cancelAnimationFrame(frame);
  },[iceTour,target,orbit,world,day,bodies]);
  useLayoutEffect(()=>{
    if(iceTour || !tourPoint.current)return;
    const point=tourPoint.current;
    tourPoint.current=null;
    if(target==='moon' && !orbit && point===lunarVisit)pilotAddress('moon',day,{lunar:lunarVisit});
    if(target==='europa' && !orbit && point===europaVisit)pilotAddress('europa',day,{europa:europaVisit});
    if(target==='enceladus' && !orbit && point===iceVisit)pilotAddress('enceladus',day,{ice:iceVisit});
    if(target==='io' && !orbit && point===ioVisit)pilotAddress('io',day,{io:ioVisit});
    if(isImpactMoon(target) && !orbit && point===impactVisit)pilotAddress(target,day,{impact:impactVisit});
  },[iceTour,lunarVisit,europaVisit,ioVisit,iceVisit,impactVisit,target,orbit,day]);
  const lunarSite=target==='moon' && !orbit && isNacSite(lunarVisit.view)?lunarVisit.view:undefined;
  const [detail,setDetail]=useState<SolarSlopes>();
  const [nacError,setNacError]=useState(false);
  const [attempt,retryNac]=useState(0);
  const lunarBase=useRef<SolarSlopes|undefined>(undefined);
  const anchored=useRef<PilotState|null>(manualPose);
  const lunarBookmark=useRef<(() => PilotState)|null>(null);
  const currentLuna=useRef({world,day,bodies,lunarVisit});
  useLayoutEffect(()=>{currentLuna.current={world,day,bodies,lunarVisit};},[world,day,bodies,lunarVisit]);
  useEffect(()=>{
    setDetail(undefined);
    setNacError(false);
    if(!lunarSite)return;
    let open=true, installed:SolarSlopes|undefined;
    const load=()=>{
      if(installed)return;
      setNacError(false);
      void Promise.all([loadSolarSlopes('moon'),loadNac(lunarSite)]).then(([base,layer])=>{
        if(!open || installed)return;
        lunarBase.current=base;
        installed=withNac(base,layer);
        installSolarSlopes(installed);
        setDetail(installed);
        // Keep a bookmark or a manually flown pose intact during a slow download.
        const now=currentLuna.current;
        if(anchored.current===ship.current){
          pendingTerrain.current=null;
          publish(lunarBookmark.current?.() ?? launchPilot(lunarView(now.world,now.day,now.lunarVisit),now.bodies));
          anchored.current=ship.current;
        }else{
          // A moving pilot can enter a ridge that was missing at globe resolution.
          const safe=launchPilot(ship.current,now.bodies);
          if(safe.eye!==ship.current.eye)publish(safe);
        }
        lunarBookmark.current=null;
      }).catch(()=>{if(open&&!installed)setNacError(true);});
    };
    load();
    window.addEventListener('online',load);
    return ()=>{
      open=false;
      window.removeEventListener('online',load);
      if(lunarBase.current && installed && getSolarSlopes('moon')===installed)installSolarSlopes(lunarBase.current);
    };
  },[lunarSite,attempt]);
  const lunarCrater = isLunarCrater(lunarVisit.view) ? lunarCraters[lunarVisit.view] : null;
  const polarSky=useMemo(()=>target==='moon' && (lunarVisit.view==='ridge' || lunarVisit.view==='earthrise') ? malapertSky(day) : null,[target,day,lunarVisit.view]);
  function placeLuna(visit:LunarVisit,epoch=day) {
    stop();setInspection(null);
    const next=epoch===day?system:pilotWorld(epoch);
    if(next!==system)setSystem(next);
    lunarBookmark.current=null;
    if(lunarSite!==visit.view && lunarBase.current)installSolarSlopes(lunarBase.current);
    tourPoint.current=null;
    setLunarVisit(visit);
    surveyAddress('moon',next.day,{lunar:visit});
    publishTerrain('moon',()=>launchPilot(lunarView(next.world,next.day,visit),next.bodies));
    anchored.current=ship.current;
  }
  function placeTriton(visit:TritonVisit,epoch=day) {
    stop();setInspection(null);
    const next=epoch===day?system:pilotWorld(epoch);
    if(next!==system)setSystem(next);
    if(visit.view==='horizon' && visit.station===undefined)visit={...visit,station:Math.round(next.day*1440)};
    setTritonVisit(visit);
    pilotAddress('triton',next.day,{triton:visit});
    publishTerrain('triton',()=>launchPilot(tritonView(next.world,next.day,visit),next.bodies));
  }
  function placeMartian(id:MartianMoonId,visit:MartianVisit,epoch=day,keepCamera=false) {
    if(moonVisit.measuredOnly&&visit.measuredOnly===undefined)visit={...visit,measuredOnly:true};
    stop();setInspection(null);
    const next=epoch===day ? system : pilotWorld(epoch);
    if(next!==system)setSystem(next);
    setMoonVisit(visit);
    surveyAddress(id,next.day,{moon:visit});
    if(!keepCamera)publishTerrain(id,()=>launchPilot(martianMoonView(id,next.world,next.day,visit),next.bodies));
  }
  function openUranianEncounter(id: UranianMoonId, view: 'sonde' | 'limbe' | 'wunda' | 'terrain' = 'sonde') {
    const url = new URL(location.href);
    url.searchParams.set('pilotage','voyager-uranus');
    url.searchParams.set('lune-uranus',id);
    url.searchParams.set('vue-uranus',view);
    if (view !== 'sonde') url.searchParams.delete('minute-uranus');
    if (view === 'terrain') {
      url.searchParams.set('lieu-uranus',String(uranianViewpoint[id]));
      url.searchParams.set('ciel-uranus','uranus');
      url.searchParams.set('alt-uranus','3');
      url.searchParams.set('coupe-uranus','0');
    }
    window.history.replaceState(null,'',url);
  }
  function placeNeptune(visit:NeptuneVisit,epoch=day){
    stop();setInspection(null);
    const next=epoch===day?system:pilotWorld(epoch);
    if(next!==system)setSystem(next);
    setNeptuneVisit(visit);
    pilotAddress('nuages-neptune',next.day,{neptune:visit});
    publish(launchPilot(neptuneCloudView(next.world,next.day,visit),next.bodies));
  }
  function placeVenus(visit: VenusVisit, epoch=day) {
    stop();setInspection(null);
    const next = epoch === day ? system : pilotWorld(epoch);
    if (next !== system) setSystem(next);
    setVenusVisit(visit);
    pilotAddress('nuages-venus',next.day,{venus:visit});
    publish(launchPilot(venusCloudView(next.world,next.day,visit),next.bodies));
  }
  function placeMercury(visit:MercuryVisit,epoch=day){
    stop();setInspection(null);
    const next=epoch===day?system:pilotWorld(epoch);
    if(next!==system)setSystem(next);
    setMercuryVisit(visit);
    pilotAddress('raditladi',next.day,{mercury:visit});
    publishTerrain('mercury',()=>launchPilot(mercuryFlightView(next.world,next.day,visit),next.bodies));
  }
  function placeMars(visit: MarsVisit, epoch = day) {
    stop();
    setInspection(null);
    const next = epoch === day ? system : pilotWorld(epoch);
    if(next!==system)setSystem(next);
    setMarsVisit(visit);
    surveyAddress('olympus',next.day,{mars:visit});
    publishTerrain('mars',()=>launchPilot(marsFlightView(next.world,next.day,visit),next.bodies));
  }
  function placeIapetus(route:IapetusRoute, epoch:number) {
    stop();
    setInspection(null);
    const next = epoch === day ? system : pilotWorld(epoch);
    if (next !== system) setSystem(next);
    setRimAngle(null);
    setIapetusRoute(route);
    pilotAddress('iapetus', next.day, route.view==='ridge' ? {ridgeLongitude:route.position} : {iapetusCrossingKm:route.position,iapetusHeightKm:route.heightKm});
    publishTerrain('iapetus', () => launchPilot(iapetusRouteView(next.world,next.day,route), next.bodies));
  }
  function placeDione(visit:DioneVisit,epoch=day) {
    stop();
    setInspection(null);
    const next=epoch===day?system:pilotWorld(epoch);
    if(next!==system)setSystem(next);
    setDioneVisit(visit);
    setRimAngle(null);
    pilotAddress('dione',next.day,{dione:visit});
    publishTerrain('dione',()=>launchPilot(dioneView(next.world,next.day,visit),next.bodies));
  }
  function placeInner(visit:InnerIceVisit,epoch=day,keepCamera=false){
    if(!isInnerIce(target))return;
    stop();setInspection(null);
    const next=epoch===day?system:pilotWorld(epoch);
    if(next!==system)setSystem(next);
    setInnerVisit(visit);setRimAngle(visit.view==='rim'?visit.angle:null);
    pilotAddress(target,next.day,{inner:visit});
    if(!keepCamera)publishTerrain(target,()=>launchPilot(innerIceView(target,next.world,next.day,visit),next.bodies));
  }
  function changeRhea(visit:RheaVisit,epoch=day,keepPose=false) {
    stop();
    setInspection(null);
    const next=epoch===day?system:pilotWorld(epoch);
    if(next!==system)setSystem(next);
    setRheaVisit(visit);
    setRimAngle(visit.view==='rim'?visit.angle:null);
    pilotAddress('rhea',next.day,{rhea:visit});
    if(!keepPose)publishTerrain('rhea',()=>launchPilot(rheaView(next.world,next.day,visit),next.bodies));
  }
  function placeCrater(view:CraterView,epoch=day,angle=0,site:RheaVisit['site']=rheaVisit.site) {
    if(isInnerIce(target)){placeInner({...innerVisit,view,angle},epoch);return;}
    if(target==='rhea'){changeRhea({...(view==='globe'?rheaGlobe:{site,view,angle}),band:rheaVisit.band},epoch);return;}
    if(!isShapedMoon(target))return;
    setDioneVisit(null);
    setIapetusRoute(null);
    stop();
    setInspection(null);
    const next=epoch===day ? system : pilotWorld(epoch);
    if(next!==system)setSystem(next);
    setRimAngle(view==='rim' ? angle : null);
    if(view!=='rim' || rimAngle===null || next.day!==day)pilotAddress(target,next.day);
    publishTerrain(target, () => launchPilot(saturnCraterView(target,next.world,next.day,view,angle,site==='inktomi'),next.bodies));
  }
  const atCluster=target==='pleiades' && norm3(clusterEye(snapshot.eye))<45;
  function placeCluster(view:ClusterView) {
    stop();
    setInspection(null);
    pilotAddress('pleiades');
    publish(launchPilot(clusterPose(view),bodies));
  }
  function select(id: PilotTarget) {
    setIceTour(null);
    setInnerVisit(innerIceGlobe);
    setIapetusRoute(null);
    setDioneVisit(null);
    setRheaVisit(rheaGlobe);
    setRimAngle(null);
    if(id!==target){setSaturnStop(null);setMoonVisit(martianGlobe);setWeather(null);setMarsVisit(null);setMercuryVisit(null);setVenusVisit(null);setNeptuneVisit(null);}
    if ((saturnStop || neptuneVisit || venusVisit || mercuryVisit || marsVisit || weather || target==='io' || isImpactMoon(target) || target==='europa' || target==='moon' || isUranianMoon(target) || target==='triton' || isMartianMoon(target) || isSaturnMoon(target) || target==='pleiades' || target===s2Target || target===sgrTarget) && id!==target) pilotAddress('1');
    setMountainClouds(true);
    setHimalaya(null);
    setCrossing(false);
    setScrubbing(false);
    setBearing(null);
    setInspection(null);
    selectionVersion.current++;
    if (!hipTarget(id)) setSelectedStar(null);
    if (!isGaiaId(id)) setGaiaStar(null);
    if(!isProxima(id) && !isGaiaId(id))setGaiaField(undefined);
    setProximaMode(null);
    stop();
    if (transitCenter !== null && isTrappist(target)) {
      const current = system.exos.find((b) => b.id === target)!;
      publish(launchPilot(trappistView(current, 'surface'), system.bodies));
    }
    setTransitCenter(null);
    setOverview(false);
    setTarget(id);
    if(isUranianMoon(id)){pilotAddress(id,day);publish(launchPilot(uranianGlobe(id,world,day),bodies));}
    if(id==='io')placeIo(ioGlobe);
    if(isImpactMoon(id))placeImpact(id,impactGlobe(id));
    if(id==='europa')placeEuropa(europaGlobe);
    if(id==='moon')placeLuna(lunarGlobe);
    if(id==='triton')placeTriton(tritonGlobe);
    if(id==='titan')placeTitan(initialTitan);
    if(isMartianMoon(id))placeMartian(id,martianGlobe);
  }
  const altitude = diskHeightPc(snapshot.eye);
  function crossDisk(pc: number, direction: DiskBearing) {
    if (target !== 'milky-way') select('milky-way');
    stop();
    setCrossing(true);
    setBearing(direction);
    publish(launchPilot(diskCrossing(pc, direction), bodies));
  }
  function aim() {
    setHimalaya(null);
    setBearing(null);
    setProximaMode(null);
    setInspection(null);
    stop();
    publish(faceTarget(ship.current, body));
    view.current?.focus({ preventScroll: true });
  }
  function drive(next: Mode) {
    setHimalaya(null);
    if (mode === next) {
      stop();
      return;
    }
    stop();
    if (next === 'guide' && guideReached(ship.current, approach)) {
      announce('Tu es déjà près ' + deLabel(named(body.name)) + '.');
      return;
    }
    setInspection(null);
    setProximaMode(null);
    setMode(next);
    setActive(true);
    view.current?.focus({ preventScroll: true });
  }
  const padStart = useRef(new Map<number, number>());
  function press(token: string, key: string) {
    if (key === ' ') {
      stop('Vol arrêté.');
      return;
    }
    if (!bindings[key]) return;
    setIceTour(null);
    setBearing(null);
    setHimalaya(null);
    setProximaMode(null);
    setRingPlaying(false);
    setRingRun(null);
    setInspection(null);
    setLiveProbe(false);
    setExoPlaying(false);
    if (mode === 'guide') setMode('manual');
    announce('');
    setS2Playing(false);
    held.current.set(token, key);
    setActive(true);
  }
  function onKey(e: KeyboardEvent<HTMLDivElement>) {
    if (orbit || transitCenter !== null || e.target !== e.currentTarget || e.ctrlKey || e.metaKey || e.altKey)
      return;
    const key = e.key.toLowerCase();
    if (key !== ' ' && !bindings[key]) return;
    e.preventDefault();
    const [axis, sign] = bindings[key] ?? [];
    if (
      (axis === 'yaw' || axis === 'pitch') &&
      turnAroundProbe(axis === 'yaw' ? sign * 0.09 : 0, axis === 'pitch' ? sign * 0.09 : 0)
    )
      return;
    if (!e.repeat) press('key:' + e.code, key);
  }
  function pointerDown(e: PointerEvent<HTMLDivElement>) {
    if (orbit || transitCenter !== null || e.button !== 0 || drag.current) return;
    view.current?.focus({ preventScroll: true });
    e.currentTarget.setPointerCapture(e.pointerId);
    setIceTour(null);
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
  }
  function pointerMove(e: PointerEvent<HTMLDivElement>) {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.x,
      dy = e.clientY - d.y;
    d.x = e.clientX;
    d.y = e.clientY;
    if (dx || dy) {
      setStormPlaying(false);
      setS2Playing(false);
      setBearing(null);
      setHimalaya(null);
      setProximaMode(null);
      setExoPlaying(false);
      setRingPlaying(false);
      setRingRun(null);
      if (turnAroundProbe(-dx * 0.008, dy * 0.008)) return;
      if (mode === 'guide') stop();
      setTurning(true);
      publish(turnPilot(ship.current, -dx * 0.004, dy * 0.004));
    }
  }
  function selectStar(star: FlightStar | StarStop) {
    const resolved = typeof star === 'string' ? star : star.hip===proximaHip?proximaHost:starForHip(star.hip);
    const catalogueStar = typeof star !== 'string' && !resolved ? star : null;
    const point = resolved
      ? system.bodies.find((body) => body.id === resolved)
      : catalogueStar?.inverseDistanceLy
        ? stellarWaypoint(catalogueStar)
        : null;
    if (!point) return;
    select(point.id);
    setSelectedStar(catalogueStar);
    publish(faceTarget(brakePilot(ship.current), point));
    if (searchPanel.current) searchPanel.current.open = false;
    view.current?.focus({ preventScroll: true });
  }
  function departGaia(choice: GaiaSelection) {
    const { catalogue: source, row } = choice;
    const model = gaiaModel(source.id(row), source.hip(row));
    const point = model ? system.bodies.find((b) => b.id === model)! : gaiaWaypoint(choice, day);
    if (orbitalView) releaseOrbit();
    lastGaia.current = choice;
    select(point.id);
    setGaiaStar(model ? null : choice);setGaiaField(source);
    setGaiaMap(false);
    publish(faceTarget(brakePilot(ship.current), point));
    if (!guideReached(ship.current, approachWaypoint(point, world))) {
      setMode('guide');
      setActive(true);
    }
    view.current?.focus({ preventScroll: true });
  }
  async function recall() {
    if (!mark) return;
    setInspection(null);
    stop();
    const version = ++selectionVersion.current;
    const legacyProxima = mark.target === 'gaia-' + proximaSource || mark.target === 'hip-' + proximaHip;
    let star: FlightStar | null = null;
    if (!legacyProxima && hipTarget(mark.target)) {
      const hip = Number(mark.target.slice(4));
      star = indexedStar(hip, catalogue) ?? indexedStar(hip, await acquireCatalogue());
      if (version !== selectionVersion.current) return;
      if (!star?.inverseDistanceLy) {
        announce('La liste des étoiles ne s’est pas chargée. Ton point est toujours enregistré. Vérifie ta connexion, puis réessaie.');
        return;
      }
    }
    let restoredGaia: GaiaSelection | null = null;
    if (!legacyProxima && isGaiaId(mark.target)) {
      try {
        const data = await loadGaiaNeighbours(),
          row = data.row(mark.target.slice(5));
        if (version !== selectionVersion.current) return;
        if (row === undefined) throw Error();
        restoredGaia = { catalogue: data, row };
      } catch {
        if (version === selectionVersion.current) announce('La liste des étoiles ne s’est pas chargée. Ton point est toujours enregistré. Vérifie ta connexion, puis réessaie.');
        return;
      }
    }
    const gaiaModelId = restoredGaia
      ? gaiaModel(restoredGaia.catalogue.id(restoredGaia.row), restoredGaia.catalogue.hip(restoredGaia.row))
      : undefined;
    setGaiaStar(gaiaModelId ? null : restoredGaia);
    const restoreField = mark.proxima?.gaia || (legacyProxima && isGaiaId(mark.target));
    const field =
      restoredGaia?.catalogue ?? (restoreField ? (gaia ?? lastGaia.current?.catalogue) : undefined);
    setGaiaField(field);
    if (restoreField && !field) {
      void loadGaiaNeighbours()
        .then((data) => {
          if (version === selectionVersion.current) setGaiaField(data);
        })
        .catch(() => {}); // The embedded model remains flyable without the surrounding Gaia catalogue.
    }
    setProximaMode(mark.proxima?.view ?? null);
    setLimbElevation(mark.proxima?.limbElevation ?? defaultLimbElevation);
    if (restoredGaia) lastGaia.current = restoredGaia;
    const resolved =
      gaiaModelId ??
      (legacyProxima || star?.hip === proximaHip ? proximaHost : star ? starForHip(star.hip) : undefined);
    setSelectedStar(resolved ? null : star);
    const restored = system.day === mark.day ? system : pilotWorld(mark.day);
    setTransitCenter(null);
    setOverview(
      mark.target === hostId &&
        norm3(sub3(mark.eye, restored.exos[0].position)) > 0.07 &&
        norm3(sub3(mark.eye, restored.exos[0].position)) < 0.28,
    );
    const restoredBodies = atS2Date(restored.bodies, mark.s2?.days);
    setSystem(restored);
    setS2Trip(mark.s2 ?? null);
    setClusterDust(mark.clusterDust ?? true);
    setClusterLabels(false);
    setIapetusRoute(mark.iapetusCrossingKm!==undefined ? {view:'boundary',position:mark.iapetusCrossingKm,heightKm:mark.iapetusHeightKm} : mark.ridgeLongitude!==undefined ? {view:'ridge',position:mark.ridgeLongitude} : null);
    setRheaVisit(mark.rhea??rheaGlobe);
    setRimAngle(mark.rhea?.view==='rim' ? mark.rhea.angle : null);
    setSaturnStop(mark.saturnView??null);
    if(mark.target==='saturn')changeSaturnBand(mark.saturnBand??'visible');
    setWeather(mark.weather??null);
    setMoonVisit(mark.moon??martianGlobe);
    setMercuryVisit(mark.mercury??null);
    setIoVisit(mark.io??ioGlobe);
    if(isImpactMoon(mark.target))setImpactVisit(mark.impact??impactGlobe(mark.target));
    setEuropaVisit(mark.europa??europaGlobe);
    anchored.current=null;
    lunarBookmark.current=null;
    if(lunarBase.current && lunarSite!==mark.lunar?.view && lunarSite) installSolarSlopes(lunarBase.current);
    setLunarVisit(mark.lunar??lunarGlobe);
    setTritonVisit(mark.triton??tritonGlobe);
    setInnerVisit(mark.innerIce??innerIceGlobe);
    if(isInnerIce(mark.target))setRimAngle(mark.innerIce?.view==='rim'?mark.innerIce.angle:null);
    setDioneVisit(mark.dione??null);
    setIceVisit(mark.ice??iceGlobe);
    setTitanVisit(mark.titan??initialTitan);
    setNeptuneVisit(mark.neptune??null);
    setVenusVisit(mark.venus??null);
    if(mark.target==='triton' || mark.target==='neptune')changeNeptuneBand(mark.neptuneBand??'visible');
    if (mark.target === 'venus') changeVenusBand(mark.venusBand ?? 'visible');
    setMarsVisit(mark.mars??null);
    if(mark.target==='saturn' && mark.saturnView)pilotAddress('nuages-saturne',mark.day,{saturn:mark.saturnView});
    else if(mark.neptune)pilotAddress('nuages-neptune',mark.day,{neptune:mark.neptune});
    else if(mark.venus)pilotAddress('nuages-venus',mark.day,{venus:mark.venus});
    else if(mark.mercury)pilotAddress('raditladi',mark.day,{mercury:mark.mercury});
    else if(mark.mars)pilotAddress('olympus',mark.day,{mars:mark.mars});
    else if(mark.weather)pilotAddress('tempete',mark.day,{weather:mark.weather});
    else if(mark.target==='enceladus')pilotAddress('enceladus',mark.day,{ice:mark.ice??iceGlobe});
    else if (isUranianMoon(mark.target)) pilotAddress(mark.target,mark.day);
    else if (isMartianMoon(mark.target)) pilotAddress(mark.target,mark.day,{moon:mark.moon});
    else if (mark.target==='io') pilotAddress('io',mark.day,{io:mark.io??ioGlobe});
    else if (isImpactMoon(mark.target)) pilotAddress(mark.target,mark.day,{impact:mark.impact??impactGlobe(mark.target)});
    else if (mark.target==='europa') pilotAddress('europa',mark.day,{europa:mark.europa??europaGlobe});
    else if (mark.target==='moon') pilotAddress('moon',mark.day,{lunar:mark.lunar??lunarGlobe});
    else if (mark.target==='triton') pilotAddress('triton',mark.day,{triton:mark.triton??tritonGlobe});
    else if (mark.target==='titan') pilotAddress('titan',mark.day,{titan:mark.titan??initialTitan});
    else if (isSaturnMoon(mark.target)) pilotAddress(mark.target,mark.day,{inner:mark.innerIce,dione:mark.dione,rhea:mark.rhea,ridgeLongitude:mark.ridgeLongitude,iapetusCrossingKm:mark.iapetusCrossingKm,iapetusHeightKm:mark.iapetusHeightKm});
    else if (mark.target === 'pleiades') pilotAddress('pleiades');
    else if (mark.target === s2Target) pilotAddress('s2');
    else if (saturnStop || neptuneVisit || venusVisit || mercuryVisit || marsVisit || weather || target==='io' || isImpactMoon(target) || target==='europa' || target==='moon' || isUranianMoon(target) || target==='triton' || isMartianMoon(target) || isSaturnMoon(target) || target === 'pleiades' || target === s2Target || target === sgrTarget) pilotAddress('1');
    setPlasma(mark.nucleus?.plasma ?? true);
    setFlare(mark.nucleus?.flare ?? false);
    setBending(mark.nucleus?.bending ?? true);
    setNuclearTime(mark.nucleus?.seconds ?? 0);
    if(mark.target===sgrTarget)pilotAddress(sgrTarget);
    setHimalaya(mark.himalaya??null);
    setMountainClouds(mark.himalaya ? (mark.himalaya.clouds ?? false) : true);
    if(mark.himalaya)pilotAddress('himalaya');
    setCrossing(mark.diskBearing !== undefined);
    setBearing(mark.diskBearing ?? null);
    setTarget(resolved ?? mark.target);
    setSpeed(mark.speed);
    const bookmarkBodies: Waypoint[] = restoredGaia && !resolved
      ? [...restoredBodies, gaiaWaypoint(restoredGaia, mark.day)]
      : star && !resolved ? [...restoredBodies, stellarWaypoint(star)] : restoredBodies;
    const ground = bookmarkBodies.find(b => b.terrainAxes && norm3(sub3(mark.eye,b.position)) < 1.5*b.radius);
    const build = () => readPilot(mark, bookmarkBodies);
    if (ground && isTerrainBody(ground.id)) publishTerrain(ground.id, build);
    else publish(build());
    if(mark.target==='moon'&&isNacSite(mark.lunar?.view)&&getSolarSlopes('moon')?.shape?.nac?.site!==mark.lunar.view){
      // A bookmark stores the actual camera, which can differ from the
      // profile cursor. Recheck clearance once the correct DTM is installed.
      lunarBookmark.current=build;
      anchored.current=ship.current;
    }
    announce('Te voilà de retour au point enregistré.');
  }
  const group = (name: string, filter: (id: PilotTarget) => boolean) => (
    <optgroup label={name}>
      {bodies
        .filter((b) => filter(b.id))
        .map((b) => (
          <option key={b.id} value={b.id}>
            {b.name}
          </option>
        ))}
    </optgroup>
  );
  return (
    <dialog
      ref={dialog}
      className={
        'free-pilot' +
        (clearView ? ' clear-view' : '') +
        (saturnStop || neptuneVisit || venusVisit || mercuryVisit || marsVisit || weather || target==='io' || isImpactMoon(target) || target==='europa' || target==='moon' || isUranianMoon(target) || target==='triton' || isMartianMoon(target) || isSaturnMoon(target) || atCluster || crossing || exploringS2 || (nuclearView && nuclearView.radius <= 160) ? ' fixed-framing' : '') +
        (overview ? ' exo-overview' : '') +
        (orbit ? ' in-orbit' : '') +
        (transitCenter !== null ? ' in-transit' : '')
      }
      aria-labelledby="pilot-title"
      onCancel={(e) => {
        e.preventDefault();
        if (clearView) setClearView(false);
        else if (orbit) onObserve('earth', day);
        else onExit();
      }}
    >
      <header className="pilot-header">
        <h2 id="pilot-title">
          <Navigation size={18} /> Pilotage libre
        </h2>
        <span>
          {exploringS2 && s2Trip ? 'S2 · ' + formatS2Date(s2Trip.days) : (
            <>{dateAtPlanetariumDay(day)} · {orbit || liveProbe
              ? new Date(planetariumUtcMs(day)).toISOString().slice(11, 19)
              : utcDial(day)} UTC</>
          )}
        </span>
        <button
          type="button"
          onClick={() => (orbit ? onObserve('earth', day) : onExit())}
          aria-label="Quitter le pilotage"
          title="Quitter le pilotage"
        >
          <X size={19} />
        </button>
      </header>
      <div
        className="pilot-field"
        ref={view}
        tabIndex={0}
        aria-label={
          orbit
            ? 'Vue depuis l’orbite terrestre'
            : inspection
              ? 'Tourner autour de la sonde avec les flèches ou en faisant glisser'
              : 'Vue de pilotage, flèches pour regarder, Z pour avancer'
        }
        onKeyDown={onKey}
        onPointerDown={pointerDown}
        onPointerMove={pointerMove}
        onLostPointerCapture={(e) => {
          if (drag.current?.id === e.pointerId) { drag.current = null; setTurning(false); }
        }}
        onPointerUp={(e) => {
          if (drag.current?.id === e.pointerId) { drag.current = null; setTurning(false); }
        }}
        onBlur={() => {
          if (held.current.size) stop();
        }}
        data-pilot-mode={orbit ? 'orbite' : mode}
      >
        <FlightSky
          surveyOnlyIce={target==='europa' && europaVisit.measuredOnly ? target :
            isImpactMoon(target) && impactVisit.measuredOnly ? target : undefined}
          measuredMoonOnly={target==='moon'?!!lunarVisit.measuredOnly:isMartianMoon(target)&&moonVisit.measuredOnly} immersive={clearView} tritonNightExposure={target==='triton' && tritonVisit.nightExposure} rheaAbsorption={target==='rhea' && rheaVisit.band==='absorption'} tritonMinutes={target==='triton' && isPlumeSite(tritonVisit.view) && !tritonVisit.hidden?tritonVisit.minutes??0:undefined} iceBand={isInnerIce(target)?innerVisit.band:'visible'} saturnBand={saturnBand} neptuneBand={isNeptuneRingView(neptuneVisit?.view)?'visible':neptuneBand} ringDetector={target==='neptune' && neptuneVisit && isNeptuneRingView(neptuneVisit.view) ? {survey:neptuneVisit.survey??2022,gain:neptuneVisit.natural?1:256} : undefined} neptuneVortex={target==='neptune' && isVortexView(neptuneVisit?.view)?neptuneVisit?.contrast??1:undefined} titanBand={titanVisit.band} venusBand={venusBand}
          clusterDust={target!=='pleiades' || clusterDust}
          dustMap={localDust ? catalogueDust : undefined}
          dustMode={localDust && dust ? (column ? 'column' : 'optical') : undefined}
          dustDepth={column ? depth : undefined}
          pose={snapshot}
          world={world}
          day={day}
          target={crossing ? 'milky-way' : scene}
          depart={null}
          moving={active || turning || playing || (!!iceTour && iceTour.path!=='prepare') || stormPlaying || ringPlaying || exoPlaying || flowPlaying || s2Playing || ((target==='io' || isImpactMoon(target) || target==='europa' || target==='moon' || isUranianMoon(target) || target==='triton' || isMartianMoon(target) || target==='titan' || target==='enceladus' || !!dioneVisit || !!neptuneVisit || !!venusVisit || !!mercuryVisit || !!marsVisit || !!weather || rimAngle!==null || crossing || !!himalaya || !!nuclearView) && scrubbing)}
          moons={moons}
          showMoonTracks={false}
          onMoon={select}
          fly={select}
          markPulsar={false}
          longExposure={longExposure}
          crabBand={target === 'crab' ? crabBand : undefined}
          inspectingDust={galactic && !crossing}
          trackingFibre={false}
          guides={!clearView && !orbit && !crossing && !himalaya && !exploringS2}
          gaiaSky={combinedSky}
          selectedStar={selectedGaiaLight ?? selectedStar ?? undefined}
          probes={system.probes}
          nucleus={{plasma,bending,flare,seconds:nuclearTime}}
          s2={{days:s2Days,track:!clearView && target===s2Target && !!s2Trip?.track}}
          clearEarthSky={target==='earth' && !orbit && !mountainClouds}
          inspectionLight={inspectionLight}
          proxima={{
            bodies: system.proxima,
            day,
            tracks: proximaMode === 'overview' && isProxima(target) && !clearView,
            visit: visitProxima,
          }}
          trappist={{ bodies: system.exos, tracks: overview && !clearView, visit: visitExo }}
          ruler={
            orbit || clearView ? null : inFrame && markAt ? { distance: markAt.depth, name: body.name, id:body.id }
              : nearTerrain===target ? {distance:range,name:body.name,id:body.id,surfaceOnly:true} : null
          }
        />
        {clearView && (
          <button
            type="button"
            className="pilot-instruments"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => setClearView(false)}
          >
            Afficher les instruments
          </button>
        )}
        {atCluster && clusterLabels && !clearView && <ClusterLabels camera={camera} w={size.w} h={size.h}/>}
        <span className="pilot-crosshair" aria-hidden="true" />
        {!atCluster && !himalaya && !(exploringS2 && s2Trip) && !(nuclearView && nuclearView.radius<160) && <button
          type="button"
          className={'pilot-beacon' + (inFrame ? ' in-frame' : '')}
          style={{ left: beacon.x, top: beacon.y }}
          aria-label={'Centrer la vue sur ' + named(body.name)}
          title={body.name}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={aim}
        >
          {inFrame ? (
            <span />
          ) : (
            <ArrowUpRight
              style={{ transform: 'rotate(' + (Math.atan2(by, bx) + Math.PI / 4) + 'rad)' }}
              size={18}
            />
          )}
        </button>}
        <div className="pilot-readout" aria-label="Instruments de vol">
          <span>
            {liveProbe
              ? 'Suivi à l’heure actuelle'
              : transitCenter !== null
                ? 'Passage devant l’étoile'
                : overview
                  ? 'Système planétaire'
                  : isExoplanet(target) && range < body.radius * 12
                    ? 'Surface simulée'
                    : target==='io' ? (ioVisit.view==='globe'?'Orbite d’Io':ioVisit.view==='jupiter'?'Jupiter depuis '+ioSite(ioVisit).name:ioBlock(ioVisit)?'Cocytus · bloc '+ioVisit.block:ioSite(ioVisit).name)
                    : isImpactMoon(target) ? (impactVisit.view==='globe'?'Orbite de '+impactName(target):selectedImpact(target,impactVisit).name)
                    : target==='europa' ? (europaVisit.view==='globe'?'Orbite d’Europe':europaVisit.view==='jupiter'?'Jupiter depuis Pwyll':europaSites[europaVisit.view].name)
                    : target === 'moon' ? (lunarSite?nacSites[lunarSite].name:lunarCrater?.name ?? (lunarVisit.view==='globe'?'Orbite lunaire':'Massif de Malapert'))
                    : target === 'triton' ? (tritonVisit.view==='globe'?'Lumière visible':tritonVisit.view==='horizon'?'Neptune à l’horizon':tritonSites[tritonVisit.view].name)
                    : isInnerIce(target) ? innerVisit.view==='ithaca'?'Canyon Ithaca':innerVisit.view==='pic'?'Pic d’Herschel':innerVisit.view==='bande'?'Bande équatoriale':innerVisit.view==='rim'||innerVisit.view==='crater'?saturnSites[target].crater:'Globe'
                    : target==='dione' && dioneVisit ? dioneTracks.find(t=>t.id===dioneVisit.track)?.name
                    : target === 'enceladus' && iceVisit.view==='fracture' ? 'Fissure '+iceSite.sulcus+' · source '+iceSite.id
                    : target === 'titan' ? (titanVisit.band==='visible'?'Lumière visible':'Ultraviolet · '+titanVisit.band)
                    : target==='saturn' && saturnStop ? saturnCloudStops[saturnStop]
                    : target==='neptune' && neptuneVisit ? (isNeptuneRingView(neptuneVisit.view) ? neptuneViews[neptuneVisit.view] : isVortexView(neptuneVisit.view) ? 'Grande Tache sombre · 1989' : 'Nuages vus par Voyager 2')
                    : target === 'venus' && venusVisit
                      ? (venusBand === 'uv365' ? 'Ultraviolet' : 'Lumière visible')
                    : orbit
                      ? 'En orbite autour de la Terre'
                      : mode === 'guide'
                        ? 'Approche guidée'
                        : mode === 'cruise'
                          ? 'Le vaisseau avance tout seul'
                          : 'Pilotage manuel'}
          </span>
          <strong>{himalaya ? 'Massif de l’Everest' : body.name}</strong>
          <small data-pilot-range={range}>
            {orbitalView
              ? Math.round(orbitalView.altitudeKm) + ' km d’altitude'
              : target === 'titan' ? pilotDistance(range-body.radius)+' d’altitude'
              : target==='saturn' && saturnStop && close.id==='saturn' ? pilotDistance(environment.clearance)+' au-dessus des nuages'
              : target==='neptune' && neptuneVisit ? pilotDistance(range-world.neptune.radius*neptuneReferenceRadius(normalize3(sub3(snapshot.eye,world.neptune.position)),planetAxes('neptune',day).north,world.neptune.flattening))+' d’altitude'
              : target === 'venus' && range < 1.5 * world.venus.radius ? pilotDistance(range-world.venus.radius-venusCloudHeightKm*1000/AU_METERS) + ' au-dessus des nuages'
              : environment.terrainAltitude !== undefined && close.id === target ? pilotDistance(environment.terrainAltitude) + ' au-dessus du relief'
              : exploringS2 ? (range >= 1 ? range.toLocaleString('fr-FR',{ maximumFractionDigits: 1 }) + ' UA' : pilotDistance(range)) + ' du centre de S2'
              : nuclearView && nuclearView.radius<512 ? nuclearView.radius.toLocaleString('fr-FR',{maximumFractionDigits:1})+' fois le rayon du trou noir' : himalaya ? himalaya.height + ' km d’altitude' : pilotDistance(range) + ' du centre'}
          </small>
        </div>
        {orbitalView && (
          <span className="orbit-location" aria-label="Point au sol">
            {coordinate(orbitalView.latitude, 'N', 'S')} · {coordinate(orbitalView.longitude, 'E', 'O')}
          </span>
        )}
        <div className="pilot-pad" role="group" aria-label="Commandes de déplacement">
          {pad.map(({ key, title, icon: Icon }) => (
            <button
              type="button"
              key={key}
              aria-label={title}
              title={title}
              onPointerDown={(e) => {
                if (e.button !== 0) return;
                e.stopPropagation();
                e.preventDefault();
                e.currentTarget.setPointerCapture(e.pointerId);
                padStart.current.set(e.pointerId, performance.now());
                press('pad:' + e.pointerId, key);
              }}
              onLostPointerCapture={(e) => {
                held.current.delete('pad:' + e.pointerId);
                padStart.current.delete(e.pointerId);
              }}
              onPointerUp={(e) => {
                e.stopPropagation();
                held.current.delete('pad:' + e.pointerId);
                const elapsed = (performance.now() - (padStart.current.get(e.pointerId) ?? 0)) / 1000;
                padStart.current.delete(e.pointerId);
                if (key !== ' ' && elapsed < 0.14) {
                  const [axis, value] = bindings[key];
                  publish(
                    stepPilot(ship.current, { ...still, [axis]: value }, speed, 0.14 - elapsed, bodies),
                  );
                  setActive(true);
                }
              }}
              onClick={(e) => {
                if (e.detail !== 0) return;
                if (key === ' ') {
                  stop();
                  return;
                }
                stop();
                setInspection(null);
                const [axis, value] = bindings[key];
                publish(stepPilot(ship.current, { ...still, [axis]: value }, speed, 0.18, bodies));
                setActive(true);
              }}
            >
              <Icon size={18} />
            </button>
          ))}
        </div>
      </div>
      {orbit && (
        <section className="orbit-instruments" aria-label="Commandes de l’orbite terrestre">
          <div className="orbit-timeline">
            <label>
              Position sur l’orbite{' '}
              <input
                type="range"
                min={0}
                max={orbitPeriod}
                step="any"
                value={orbit.seconds}
                aria-valuetext={Math.round(orbit.seconds / 60) + ' minutes'}
                onChange={(e) => seek(Number(e.target.value))}
              />
            </label>
            <output>
              {Math.floor(orbit.seconds / 60)} / {Math.round(orbitPeriod / 60)} min
            </output>
          </div>
          <div className="orbit-rail">
            <button
              type="button"
              onClick={() => {
                if (!playing && orbit.seconds >= orbitPeriod) seek(0);
                setPlaying(!playing);
              }}
            >
              {playing ? 'Mettre en pause' : 'Parcourir l’orbite'}
            </button>
            <label>
              Vitesse du temps{' '}
              <select value={rate} onChange={(e) => setRate(Number(e.target.value))}>
                {[1, 10, 60, 120].map((r) => (
                  <option key={r} value={r}>
                    {r} ×
                  </option>
                ))}
              </select>
            </label>
            <label>
              Regard{' '}
              <select value={look} onChange={(e) => setLook(e.target.value as OrbitLook)}>
                <option value="forward">Vers l’avant</option>
                <option value="ground">Vers le sol</option>
                <option value="aft">Vers l’arrière</option>
              </select>
            </label>
            {(
              [
                ['dawn', 'Aube'],
                ['day', 'Jour'],
                ['dusk', 'Crépuscule'],
                ['night', 'Nuit'],
              ] as const
            ).map(([phase, name]) => (
              <button
                key={phase}
                type="button"
                onClick={() => {
                  seek(orbitPhaseTime(phase));
                  setLook(phase === 'dusk' ? 'aft' : 'forward');
                }}
              >
                {name}
              </button>
            ))}
            <button type="button" aria-pressed={longExposure} onClick={() => setLongExposure((v) => !v)}>
              Pose longue
            </button>
            <button type="button" onClick={()=>visitHimalaya(14,'sud',8)}>Survoler l’Himalaya</button>
            <button type="button" onClick={releaseOrbit}>
              Reprendre le pilotage libre
            </button>
            <button type="button" onClick={() => setClearView(true)}>
              Masquer les instruments
            </button>
          </div>
          <small>
            Orbite simulée, en forme de cercle, inclinée de 51,6° par rapport à l’équateur. Tu avances à{' '}
            {(orbitSpeed / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 2 })} km par seconde.
          </small>
        </section>
      )}
      {probe?.id === 'webb' && !orbit && (
        <WebbPanel
          probe={probe}
          day={day}
          inspection={!!inspection}
          light={inspectionLight}
          onLight={setInspectionLight}
          visit={(preset) => visitProbe('webb', preset)}
          live={liveProbe}
          now={() => {
            stop();
            setLiveProbe(!liveProbe);
          }}
          date={(epoch) => {
            stop();
            followProbe(epoch);
          }}
        />
      )}
      {probe && probe.id !== 'webb' && !orbit && (
        <VoyagerPanel
          inspection={!!inspection}
          probe={probe}
          earth={world.earth.position}
          day={day}
          live={liveProbe}
          visit={visitProbe}
          date={(epoch) => {
            stop();
            followProbe(epoch);
          }}
          now={() => {
            stop();
            setLiveProbe(!liveProbe);
          }}
        />
      )}
      {!orbit && himalaya && target==='earth' && (
        <section className="exo-instruments galactic-crossing" aria-label="Survol de l’Himalaya">
          <label>Altitude du survol
            <input {...scrubEvents} type="range" min="12" max="400" step="1" value={himalaya.height} onChange={e=>visitHimalaya(Number(e.currentTarget.value),himalaya.side)}/>
            <output>{himalaya.height} km</output>
          </label>
          <div className="exo-rail">
            <label>Observer depuis le <select aria-label="Versant de l’Everest" value={himalaya.side} onChange={e=>visitHimalaya(himalaya.height,e.target.value as HimalayaSide)}>
              <option value="sud">sud</option><option value="nord">nord</option><option value="ouest">côté ouest</option>
            </select></label>
            <label>Heure sur place <input {...scrubEvents} type="range" min="5" max="19" step=".25" value={Math.min(19,Math.max(5,himalayaHour(day,world)))} onChange={e=>visitHimalaya(himalaya.height,himalaya.side,Number(e.currentTarget.value))}/></label>
            <button type="button" aria-pressed={mountainClouds} onClick={()=>setMountainClouds(v=>!v)}>Nuages simulés</button>
            <output>{Math.floor((Math.round(himalayaHour(day,world)*60)%1440)/60)} h {String(Math.round(himalayaHour(day,world)*60)%60).padStart(2,'0')}</output>
          </div>
          <details><summary>Comment se forment les ombres des crêtes ?</summary>
            <p>Regarde une vallée le matin, puis avance l’heure. L’ordinateur suit les rayons du Soleil. Il trouve ainsi les pentes qu’une montagne met à l’ombre. Change de côté pour observer le même sommet sous un autre angle.</p>
            <p>Le relief couvre 230 km autour de l’Everest, avec un point tous les 150 m. Les pics les plus fins paraissent donc un peu arrondis. La neige, la végétation et les nuages sont simulés. <a href="https://www.ncei.noaa.gov/products/etopo-global-relief-model" target="_blank" rel="noreferrer">Relief ETOPO 2022 · NOAA</a></p>
            <p><a href="https://dataspace.copernicus.eu/explore-data/data-collections/copernicus-contributing-missions/collections-description/COP-DEM" target="_blank" rel="noreferrer">Relief du massif · Copernicus GLO-90</a><br/><small lang="en">produced using Copernicus WorldDEM-90 &copy; DLR e.V. 2010-2014 and &copy; Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved</small></p>
          </details>
        </section>
      )}
      {!orbit && target==='jupiter' && <section className="exo-instruments" aria-label="Atmosphère de Jupiter">
        <h3>Atmosphère de Jupiter</h3>
        <div className="exo-rail">
          <button type="button" onClick={()=>placeWeather(spotVisit,jovianDaylight(day,spotVisit.latitude))}>Grande Tache rouge au soleil</button>
          {weather && <>
            <button type="button" onClick={startCloudTrack}>Suivre un nuage</button>
            <button type="button" onClick={()=>placeWeather({...weather,view:'globe'})}>Voir le globe</button>
            <button type="button" onClick={()=>placeWeather({...weather,view:'horizon'})}>Raser les nuages</button>
            <button type="button" onClick={()=>placeWeather({latitude:24,view:'clouds'},jovianDaylight(day,24))}>Aller dans le vent rapide</button>
            {weather.trackMinutes===undefined && <button type="button" disabled={day>=planetariumDays} onClick={()=>placeWeather(weather,day+360/870.536)}>Avancer d’un tour de Jupiter</button>}
          </>}
        </div>
        {weather && <>{parcel && weather.trackMinutes !== undefined ? <>
          <button type="button" aria-pressed={stormPlaying} onClick={()=>{
            if (!stormPlaying && weather.trackMinutes === trackDuration) moveCloudTrack(0);
            setStormPlaying(!stormPlaying);
          }}>{stormPlaying?'Mettre le suivi en pause':weather.trackMinutes===trackDuration?'Rejouer le trajet du nuage':'Animer le trajet du nuage'}</button>
          <label className="exo-rail">Temps de suivi du nuage
            <input type="range" min={Math.max(0,weather.trackMinutes-Math.round(day*1440))} max={Math.min(trackDuration,weather.trackMinutes+Math.round((planetariumDays-day)*1440))}
              step="1" value={weather.trackMinutes} {...scrubEvents} onChange={e=>moveCloudTrack(Number(e.currentTarget.value))}/>
            <output>{weather.trackMinutes} min</output>
          </label>
          <p>Le nuage a parcouru {Math.round(parcel.distanceKm).toLocaleString('fr-FR')} km depuis le bord sud de la tempête. Ici, le vent souffle à {Math.round(parcel.speed)} mètres par seconde, dans la direction {Math.round(parcel.bearing)%360}° (0° : nord, 90° : est).</p>
        </> : <><label className="exo-rail">Latitude survolée
          <input type="range" min="-67" max="67" step=".1" value={weather.latitude} {...scrubEvents}
             onChange={e=>placeWeather({...weather,latitude:Number(e.currentTarget.value)})}/>
          <output>{Math.abs(weather.latitude).toLocaleString('fr-FR',{maximumFractionDigits:1})}° {weather.latitude<0?'S':'N'}</output>
        </label>
        <p>À cette latitude, le vent souffle en moyenne à {Math.round(Math.abs(zonalWind(weather.latitude)))} mètres par seconde vers l’{zonalWind(weather.latitude)<0?'ouest':'est'}.</p></>}
        {dot3(jovianSite(day,weather.latitude,stormMeridian(weather)).vertical,scale3(world.jupiter.position,-1))<0 && <p role="status">Cette région est du côté nuit. <button type="button" onClick={()=>placeWeather(weather,jovianDaylight(day,weather.latitude,stormMeridian(weather)))}>Retrouver le jour</button></p>}
        <details><summary>Comment les nuages se déplacent-ils ?</summary>
          <p>Les vents mesurés par Hubble à différentes latitudes entraînent les bandes vers l’est ou l’ouest. Au sud, la Grande Tache rouge est une tempête géante d’environ 13 400 km de large. Les météorologues appellent ce genre de tempête un anticyclone. Le 20 septembre 2020, Hubble a mesuré la vitesse et la direction de ses vents. L’ordinateur utilise ces mesures pour déplacer les nuages. Il calcule aussi le trajet du nuage que tu suis. Au bord sud, le vent dépasse 150 mètres par seconde.</p>
          <p>À cette date, la tempête est à {Math.round(spotWest(day))%360}° de longitude ouest. Sa position est {day>lastSpotDay?'calculée à partir de la dernière carte, celle du 24 avril 2026':'estimée entre deux cartes dessinées par des observateurs'}. Les zones claires et sombres viennent d’une image de Hubble en lumière rouge (631 nanomètres). Les couleurs et les plus petits tourbillons sont simulés. Le relief des nuages est simulé aussi : il atteint 15 km. Une brume très haute projette son ombre sur les nuages.</p>
          <p><a href="https://archive.stsci.edu/hlsp/grs-wfc3" target="_blank" rel="noreferrer">Vents de la tempête · Hubble, Wong et coll.</a> · <a href="https://stdatu.stsci.edu/hlsp/wfcj" target="_blank" rel="noreferrer">Profil de vents Hubble · Wong et Tollefson</a> · <a href="https://britastro.org/section_information_/jupiter-section-overview/jupiter-in-2025-26/report-no-6-apparition-overview" target="_blank" rel="noreferrer">Cartes de Shinji Mizumoto · ALPO-Japan et BAA</a> · <a href="https://science.nasa.gov/missions/hubble/nasas-hubble-watches-jupiters-great-red-spot-behave-like-a-stress-ball/" target="_blank" rel="noreferrer">Dimensions et circulation · Hubble</a> · <a href="https://meetingorganizer.copernicus.org/EGU23/EGU23-17178.html" target="_blank" rel="noreferrer">Hauteur des nuages · JunoCam</a></p>
        </details></>}
      </section>}
      {!orbit && pendingTerrain.current?.pose===manualPose && <p role="status" className="exo-rail">
        {terrainFailed ? <>Le relief détaillé ne s’est pas chargé. <button type="button" onClick={()=>retryTerrain(n=>n+1)}>Recharger le relief</button></>
          : 'Chargement du relief détaillé…'}
      </p>}
      {!orbit && target==='saturn' && <>
        <SaturnSpectrum band={saturnBand} change={changeSaturnBand}/>
        <div className="exo-instruments" role="group" aria-label="Survol des nuages">
          <label>Survol des nuages{' '}
            <select aria-label="Point de vue sur les nuages" value={saturnStop??''}
              onChange={e=>{
                const next=e.target.value;
                if(!isSaturnCloudStop(next))return;
                placeSaturn(next);
                if(next==='oeil')changeSaturnBand('indice');
                if(next==='cyclone'||next==='mur')changeSaturnBand('visible');
              }}>
              <option value="" disabled>Se placer…</option>
              {Object.entries(saturnCloudStops).map(([key,name])=><option key={key} value={key}>{name}</option>)}
            </select>
          </label>
          {saturnStop && <>
            <div className="exo-rail">
              <button type="button" disabled={day<1/96} onClick={()=>placeSaturn(saturnStop,day-1/96)}>−15 min</button>
              <SurveyTime day={day} />
              <button type="button" disabled={day>planetariumDays-1/96} onClick={()=>placeSaturn(saturnStop,day+1/96)}>+15 min</button>
            </div>
            <button type="button" disabled={day>=planetariumDays} onClick={()=>placeSaturn(saturnStop,day+360/810.7939024)}>Avancer d’un tour de Saturne</button>
          </>}
          {(saturnStop==='hexagone'||saturnStop==='oeil') && <>
            <small>{saturnStop==='hexagone'?'Un vent rapide dessine une forme à six côtés autour du pôle Nord.':'Au centre de l’hexagone, l’œil du cyclone mesure environ 2 000 km de diamètre.'}{' '}
              {saturnBand==='indice'?'La carte reconstitue les nuages même dans la nuit polaire.':'Le pôle Nord est dans la nuit en 2026.'}</small>
            {saturnBand!=='indice' && <button type="button" onClick={()=>changeSaturnBand('indice')}>Explorer la nuit polaire</button>}
          </>}
          {(saturnStop==='cyclone'||saturnStop==='mur') && <>
            <small>Deux parois de nuages entourent l’œil du cyclone. Avance de 15 minutes pour suivre les filaments.</small>
            <button type="button" onClick={()=>placeSaturn(saturnStop==='mur'?'cyclone':'mur')}>
              {saturnStop==='mur'?'Revoir le cyclone entier':'Approcher des parois'}
            </button>
          </>}
        </div>
      </>}
      {!orbit && target==='neptune' && neptuneVisit && <section className="exo-instruments" aria-label="Survol de Neptune">
        <h3>{isNeptuneRingView(neptuneVisit.view) ? 'Anneaux de Neptune' : isVortexView(neptuneVisit.view) ? 'Grande Tache sombre de 1989' : 'Nuages vus par Voyager 2'}</h3>
        <div className="exo-rail">{(Object.keys(neptuneViews) as NeptuneView[]).map(view=>
          <button type="button" key={view} aria-pressed={view===neptuneVisit.view}
            onClick={()=>{
              const rings=isNeptuneRingView(view), fromRings=isNeptuneRingView(neptuneVisit.view);
              const track=(rings || fromRings) && view!==neptuneVisit.view ? 0 : neptuneVisit.track;
              placeNeptune({view,altitude:neptuneHeights[view],track,
                ...(isVortexView(view) && {contrast:neptuneVisit.contrast}),
                ...(rings && {survey:neptuneVisit.survey,natural:neptuneVisit.natural})},
                !rings && (fromRings || isVortexView(view)!==isVortexView(neptuneVisit.view))?neptuneDaylight(day,view,track):day);
            }}>
            {neptuneViews[view]}</button>)}</div>
        {isNeptuneRingView(neptuneVisit.view) ? <NeptuneRingSurvey visit={neptuneVisit} place={placeNeptune}
          advance={day<planetariumDays ? ()=>placeNeptune(neptuneVisit,Math.min(planetariumDays,day+1/24)) : undefined}/> : <>
        {isVortexView(neptuneVisit.view) && neptuneBand==='visible' && <button type="button" aria-pressed={neptuneVisit.contrast===3} onClick={()=>{
          const next={...neptuneVisit,contrast:neptuneVisit.contrast===3?undefined:3 as const};
          setNeptuneVisit(next);pilotAddress('nuages-neptune',day,{neptune:next});
        }}>Renforcer le contraste ×3</button>}
        <label>Altitude <input type="range" min={neptuneLimits(neptuneVisit.view)[0]} max={neptuneLimits(neptuneVisit.view)[1]} step={neptuneVisit.view==='vortex'?100:5} {...scrubEvents} value={neptuneVisit.altitude}
          onChange={e=>placeNeptune({...neptuneVisit,altitude:Number(e.currentTarget.value)})}/><output>{neptuneVisit.altitude} km</output></label>
        <label>{neptuneVisit.view==='vortex' ? 'Déplacement vers l’est' : 'Parcours le long des nuages'} <input type="range" min="-1800" max="1800" step="50" {...scrubEvents} value={neptuneVisit.track}
          onChange={e=>placeNeptune({...neptuneVisit,track:Number(e.currentTarget.value)})}/><output>{neptuneVisit.track} km</output></label>
        <VortexReading {...neptuneVisit} />
        <div className="exo-rail"><button type="button" disabled={day>=planetariumDays} onClick={()=>placeNeptune(neptuneVisit,Math.min(planetariumDays,day+1/24))}>Avancer d’une heure</button>
          <button type="button" onClick={()=>placeNeptune(neptuneVisit,neptuneDaylight(day,neptuneVisit.view,neptuneVisit.track))}>Éclairer les nuages de côté</button></div></>}
      </section>}
      {!orbit && ((target==='neptune' && !isNeptuneRingView(neptuneVisit?.view)) || (target==='triton' && tritonVisit.view==='horizon')) && <NeptuneSpectrum band={neptuneBand} change={changeNeptuneBand} vortex={target==='neptune' && !neptuneVisit ? ()=>placeNeptune({view:'vortex',altitude:neptuneHeights.vortex,track:0},neptuneDaylight(day,'vortex')) : undefined} enter={target==='neptune' && !neptuneVisit ? ()=>placeNeptune(defaultNeptuneVisit,neptuneDaylight(day)):undefined}/>}
      {!orbit && isUranianMoon(target) && <section className="exo-instruments" aria-label={'Exploration de '+uranianNames[target]}>
        <h3>{uranianNames[target]}</h3><p>En 1986, la sonde Voyager 2 a photographié le sud de cette lune. Ici, le Soleil l’éclaire comme à la date de ton voyage.</p>
        <div className="exo-rail">
          <button type="button" onClick={()=>openUranianEncounter(target)}>Voir le passage de Voyager 2</button>
          <button type="button" onClick={()=>openUranianEncounter(target,'terrain')}>Voir Uranus depuis le sol</button>
          {target==='umbriel' && <button type="button" onClick={()=>openUranianEncounter('umbriel','wunda')}>Voir le cratère Wunda</button>}
          {target==='oberon' && <button type="button" onClick={()=>openUranianEncounter('oberon','limbe')}>Voir la haute montagne</button>}
        </div>
      </section>}
      {!orbit && target==='io' && <IoSurvey visit={ioVisit} day={day} place={placeIo} scrubEvents={scrubEvents}
        tour={iceTour?.body==='io'?(iceTour.path==='prepare'?'profile':iceTour.path):null}
        setTour={path=>{
          if(path==='profile'){
            const visit=ioApproach(ioVisit,0);
            placeIo(visit);
            setIceTour({body:'io',visit,path:'prepare'});
          }else{
            stop();setInspection(null);
            if(path)setIceTour({body:'io',visit:ioVisit,path});
          }
        }}/>}
      {!orbit && isImpactMoon(target) && <ImpactSurvey toggleIceDetail={toggleIceDetail} body={target} visit={impactVisit} day={day} scrubEvents={scrubEvents}
        tour={iceTour?.body===target?(iceTour.path==='prepare'?'profile':iceTour.path):null}
        setTour={path=>{
          if(path==='profile'){
            const visit:ImpactVisit={...impactVisit,view:'ground',offset:-50};
            placeImpact(target,visit);
            setIceTour({body:target,visit,path:'prepare'});
          }else{
            stop();setInspection(null);
            if(path)setIceTour({body:target,visit:impactVisit,path});
          }
        }}
        place={(visit,epoch)=>placeImpact(target,visit,epoch)}/>}
      {!orbit && target==='europa' && <section className="exo-instruments" aria-label="Exploration d’Europe">
        <h3>Europe</h3>
        <div className="exo-rail">
          <button type="button" aria-pressed={europaVisit.view==='globe'} onClick={()=>placeEuropa(europaGlobe)}>Globe</button>
          {(Object.keys(europaSites) as EuropaSite[]).map(key=><button type="button" key={key} aria-pressed={europaVisit.view===key}
            onClick={()=>placeEuropa({measuredOnly:europaVisit.measuredOnly,view:key,altitude:europaSites[key].altitude},europaDaylight(day,key))}>{europaSites[key].name}</button>)}
          <button type="button" aria-pressed={europaVisit.view==='jupiter'} onClick={()=>placeEuropa({measuredOnly:europaVisit.measuredOnly,view:'jupiter',altitude:.5},europaDaylight(day,'jupiter'))}>Jupiter à l’horizon</button>
        </div>
        {europaVisit.view==='globe' && <p>Choisis un lieu à survoler. Le Soleil y sera bas : les ombres feront ressortir le relief.</p>}
        {iceSky && europaVisit.view!=='globe' && <><label className="exo-rail">Altitude au-dessus du relief
          <input type="range" min=".2" max="20" step=".1" value={europaVisit.altitude} {...scrubEvents}
            onChange={e=>placeEuropa({...europaVisit,altitude:Number(e.currentTarget.value)})}/>
          <output>{europaVisit.altitude.toLocaleString('fr-FR')} km</output>
        </label>
        {europaSite && <>
          <div className="exo-rail">
            <button type="button" aria-pressed={!!iceTour} onClick={()=>{
              stop();setInspection(null);
              if(!iceTour)setIceTour({body:'europa',visit:europaVisit,path:'orbit'});
            }}>{iceTour?'Arrêter le survol':'Faire le tour du site'}</button>
          </div>
          <label className="exo-rail">Direction (0° : nord)
            <input type="range" min="0" max="360" step=".1" value={europaVisit.bearing??90} {...scrubEvents}
              onChange={e=>placeEuropa({...europaVisit,bearing:Number(e.currentTarget.value)})}/>
            <output>{Math.round(europaVisit.bearing??90)}°</output>
          </label>
          <label className="exo-rail">Distance au site
            <input type="range" min=".4" max="30" step=".1" value={iceRange} {...scrubEvents}
              onChange={e=>placeEuropa({...europaVisit,rangeKm:Number(e.currentTarget.value)})}/>
            <output>{iceRange.toLocaleString('fr-FR')} km</output>
          </label>
          <div className="exo-rail">
            <button type="button" onClick={()=>placeEuropa({...europaVisit,rangeKm:.4,altitude:europaSite==='yelland'?6:20,bearing:0})}>Voir d’en haut</button>
            <button type="button" onClick={()=>placeEuropa({measuredOnly:europaVisit.measuredOnly,view:europaSite,altitude:europaSites[europaSite].altitude})}>Voler au ras du sol</button>
          </div>
          <div className="exo-rail">
            <button type="button" onClick={()=>placeEuropa(europaVisit,europaDaylight(day,europaSite,'est'))}>Soleil à l’est</button>
            <button type="button" onClick={()=>placeEuropa(europaVisit,europaDaylight(day,europaSite,'ouest'))}>Soleil à l’ouest</button>
          </div>
        </>}
        <div className="exo-rail">
          <button type="button" aria-pressed={!europaVisit.measuredOnly} onClick={toggleIceDetail}>
            Détails fins simulés
          </button>
        </div>
        <div className="exo-rail">
          <button type="button" disabled={day<.125} onClick={()=>placeEuropa(europaVisit,day-.125)}>−3 h</button>
          <SurveyTime day={day} />
          <button type="button" disabled={day>planetariumDays-.125} onClick={()=>placeEuropa(europaVisit,day+.125)}>+3 h</button>
        </div>
        <p>{europaVisit.view==='jupiter' ? <>Depuis le pic central du cratère Pwyll, Jupiter occupe {surveyTenths(iceSky.diameter)}° dans le ciel. La Lune, vue de la Terre, occupe 0,5°.</> :
          <>Ici, les photos de la sonde Galileo montrent des reliefs d’environ {europaSites[europaVisit.view].resolution} de large.</>} Hauteur du Soleil : {surveyTenths(iceSky.sun)}°.</p></>}
        <details><summary>Origine du relief</summary><p>La sonde Galileo a photographié ces cinq régions sous plusieurs angles. L’USGS, l’institut de géologie des États-Unis, en a déduit leur relief. Dans chaque région, les différences de hauteur sont mesurées. Le raccord avec le reste du globe est approximatif.</p><p>Quatorze observations de Galileo montrent aussi les zones de glace claires et sombres. Certaines zones sombres peuvent être de simples ombres sur les photos. L’ordinateur calcule la lumière et les ombres sur les pentes mesurées. En dehors de ces cinq régions, le vol suit la forme générale d’Europe, avec les photos de Voyager et de Galileo.</p><p>La couleur de la glace est approximative. Désactive « Détails fins simulés » pour retirer le grain et les petites fissures ajoutés par l’ordinateur. Les altitudes mesurées ne changent pas.</p>
          <a href="https://stac.astrogeology.usgs.gov/docs/data/jupiter/europa/europa_controlled_usgs_dtms/">Relief mesuré par l’USGS</a> · <a href="https://arxiv.org/abs/2007.11445">Lumière sur la glace d’Europe</a></details>
      </section>}
      {!orbit && target==='moon' && <section className="exo-instruments" aria-label="Exploration de la Lune">
        <h3>La Lune</h3>
        <div className="exo-rail">
          <button type="button" aria-pressed={lunarVisit.view==='globe'} onClick={()=>placeLuna(lunarGlobe)}>Globe</button>
          {(['tycho','copernicus'] as const).map(id => <button key={id} type="button" aria-pressed={lunarVisit.view===id}
            onClick={()=>placeLuna({view:id,altitude:190},lunarCraterDaylight(id,day))}>Survoler {lunarCraters[id].name}</button>)}
          {(['tycho-peak','hadley'] as const).map(site=><button type="button" key={site} aria-pressed={lunarSite===site}
            onClick={()=>placeLuna(nacVisit(site),nacDaylight(site,day))}>{site==='hadley'?'Suivre la vallée de Hadley':'Frôler le pic de Tycho'}</button>)}
          <button type="button" aria-pressed={lunarVisit.view==='ridge'} onClick={()=>placeLuna({view:'ridge',altitude:2},polarSky?day:malapertDaylight(day))}>Survoler Malapert</button>
          <button type="button" aria-pressed={lunarVisit.view==='earthrise'} onClick={()=>placeLuna({view:'earthrise',altitude:.5},malapertDaylight(day,true))}>Terre à l’horizon</button>
        </div>
        {lunarVisit.view==='globe' && <p>Survole les cratères ou descends à 160 m du sol à Tycho et près du site d’Apollo 15.</p>}
        {lunarCrater && <p>{lunarVisit.view==='tycho'
          ? 'Les traînées claires de Tycho traversent les hauts plateaux. Prends de l’altitude pour suivre les matériaux projetés lors de l’impact.'
          : 'Les versants en terrasses de Copernic entourent plusieurs pics. Descends pour voir leurs ombres sur le fond du cratère.'}</p>}
        {lunarSite && <LunarSurvey site={lunarSite} visit={lunarVisit} day={day} place={placeLuna} scrubEvents={scrubEvents}
          shape={detail?.shape?.nac?.site===lunarSite?detail.shape:undefined} failed={nacError} retry={()=>retryNac(n=>n+1)}
          running={iceTour?.body==='moon'} play={()=>setIceTour(iceTour?null:{body:'moon',site:lunarSite,visit:lunarVisit,path:'prepare'})}/>}
        {(polarSky || lunarCrater || lunarSite) && <><label className="exo-rail">Altitude au-dessus du relief
          <input type="range" min={lunarSite?.16:lunarCrater?80:.2} max={lunarSite?4:lunarCrater?900:12} step={lunarSite?.01:lunarCrater?10:.1} value={lunarVisit.altitude} {...scrubEvents}
            onChange={e=>placeLuna({...lunarVisit,altitude:Number(e.currentTarget.value)})}/>
          <output>{lunarVisit.altitude.toLocaleString('fr-FR')} km</output>
        </label><div className="exo-rail" aria-label="Date du survol">
          <button type="button" disabled={day<1} onClick={()=>placeLuna(lunarVisit,day-1)}>−24 h</button>
          <SurveyTime day={day} dateOnly />
          <button type="button" disabled={day>planetariumDays-1} onClick={()=>placeLuna(lunarVisit,day+1)}>+24 h</button>
        </div>{polarSky && <p>Tu es au sommet du mont Malapert, près du pôle Sud de la Lune. Hauteur du Soleil : {surveyTenths(polarSky.sun)}°. Hauteur de la Terre : {surveyTenths(polarSky.earth)}°. À 0°, un astre est juste sur l’horizon.</p>}</>}
        <details><summary>Origine du relief</summary><p>Le laser de la sonde Lunar Reconnaissance Orbiter a mesuré le relief. À Tycho et à Copernic, on y ajoute des photos de la sonde Kaguya, prises sous plusieurs angles. Il y a un point tous les 200 à 240 m environ. Près de Malapert, il y en a un tous les 12 m environ. Plus loin, vers l’horizon, un autre relevé prolonge la crête avec un point tous les 80 m. Entre les passages du laser, la NASA a estimé les hauteurs.</p><p>Entre 70° nord et 70° sud, les photos de la caméra LROC montrent les mers sombres et les terrains clairs. Aux pôles, on connaît la clarté du sol grâce au laser : plus le sol est clair, plus il renvoie sa lumière. L’ordinateur calcule les ombres à la date affichée. Il simule aussi le grain du sol.</p>
          <a href="https://pgda.gsfc.nasa.gov/products/78">Relevé lunaire de la NASA</a> · <a href="https://data.lroc.im-ldi.com/lroc/view_rdr/WAC_HAPKE">Mesures de la caméra LROC</a></details>
      </section>}
      {!orbit && target==='triton' && <section className="exo-instruments" aria-label="Exploration de Triton">
        <h3>Triton</h3>
        <div className="exo-rail">
          <button type="button" aria-pressed={tritonVisit.view==='globe'} onClick={()=>placeTriton(tritonGlobe)}>Globe</button>
          {(Object.keys(tritonSites) as (keyof typeof tritonSites)[]).map(site=>
            <button type="button" key={site} aria-pressed={site===tritonVisit.view}
              onClick={()=>placeTriton({view:site,altitude:isPlumeSite(site)?5:18},tritonDaylight(day,site))}>{tritonSites[site].name}</button>)}
          <button type="button" aria-pressed={tritonVisit.view==='horizon'}
            onClick={()=>placeTriton({view:'horizon',altitude:2},tritonDaylight(day,'horizon'))}>Neptune à l’horizon</button>
        </div>
        {tritonVisit.view!=='globe' && <label className="exo-rail">Altitude de survol
          <input type="range" min="2" max="60" step="1" value={tritonVisit.altitude} {...scrubEvents}
            onChange={e=>placeTriton({...tritonVisit,altitude:Number(e.currentTarget.value)})}/>
          <output>{tritonVisit.altitude} km</output>
        </label>}
        <TritonStation visit={tritonVisit} day={day} world={world} eye={snapshot.eye} place={placeTriton} scrub={scrubEvents}/>
        {isPlumeSite(tritonVisit.view) && <>
          <div className="exo-rail"><button type="button" aria-pressed={!!tritonVisit.wide} onClick={()=>placeTriton({...tritonVisit,wide:!tritonVisit.wide,altitude:tritonVisit.wide?5:45})}>
            {tritonVisit.wide?'Revenir à la colonne':'Voir toute la traînée'}</button>
            <button type="button" aria-pressed={!tritonVisit.hidden} onClick={()=>placeTriton({...tritonVisit,hidden:!tritonVisit.hidden})}>
              {tritonVisit.hidden?'Afficher le panache':'Masquer le panache'}</button></div>
          <label className="exo-rail">Temps écoulé devant Voyager 2 <input type="range" min="0" max="45" step="1" value={tritonVisit.minutes??0} {...scrubEvents}
            onChange={e=>placeTriton({...tritonVisit,minutes:Number(e.currentTarget.value)})}/><output>{tritonVisit.minutes??0} min</output></label>
          <p>Ce panache est une colonne de gaz et de poussière. Elle monte à environ 8 km. Le vent étire son sommet vers l’ouest. À cet instant, la traînée simulée mesure {Math.round(plumeLength(tritonVisit.view==='hili',tritonVisit.minutes??0))} km de long.</p>
          <details><summary>Ce que Voyager 2 a vu en 1989</summary>
            <p>En août 1989, Voyager 2 a photographié les panaches sous plusieurs angles. Avec leurs ombres sur la glace, on a pu calculer leur hauteur. En 45 minutes, la traînée de Mahilani s’est allongée. Celle de Hili était plus large, et sa longueur a peu changé. L’ordinateur reconstitue le mouvement entre les photos. Il recalcule les ombres à la date du survol.</p>
            <p>On ne sait pas exactement de quoi est faite cette poussière. Ici, elle est représentée sombre. <a href="https://doi.org/10.1126/science.250.4979.410">Mesures de Voyager 2</a> · <a href={tritonVisit.view==='hili'?'https://planetarynames.wr.usgs.gov/Feature/2504':'https://planetarynames.wr.usgs.gov/Feature/3590'}>Position du panache</a></p>
          </details></>}
        {tritonVisit.view!=='horizon' && !isPlumeSite(tritonVisit.view) && <p>{tritonVisit.view==='cavi'?'Les alvéoles sont des creux ronds, serrés les uns contre les autres. Quand le Soleil est bas, leurs bords ressortent.'
          : tritonVisit.view==='set'?'Set Catena est une chaîne de creux. Suis la coupe A à travers l’un d’eux. Sur le dessin, repère le bord, puis le fond.'
          : tritonVisit.view==='kraken'?'Kraken Catena est une chaîne de creux. La coupe A passe par deux bosses étroites. Déplace le curseur pour les franchir.'
          : tritonVisit.view==='leviathan'?'Leviathan Patera est un grand creux. Observe son bord et son fond.'
          :'La sonde Voyager 2 a photographié Triton en 1989. Choisis un lieu à survoler.'}</p>}
        <details><summary>Comment la glace de Triton renvoie-t-elle la lumière ?</summary><p>Tourne autour de Triton et observe la calotte de glace et le bord éclairé. La glace renvoie une partie de la lumière vers le Soleil. L’ordinateur calcule l’éclat de chaque pente selon ta position, celle du Soleil et celle de Neptune.</p><p>Voyager 2 a mesuré cet éclat quand l’angle entre elle et le Soleil, vu de Triton, valait de 11° à 79°. Pour les autres angles, l’éclat est une estimation. <a href="https://www.lpi.usra.edu/meetings/lpsc1990/pdf/1385.pdf">Photométrie de Triton par Voyager 2</a></p></details>
        <details><summary>Origine du relief</summary><p>Les altitudes viennent des mesures de Voyager 2, publiées par Paul Schenk et ses collègues. Pour les alvéoles, Leviathan, Set et Kraken, il y a un point tous les 400 m environ. Ces hauteurs ont été lues sur les dessins publiés. La carte du sud montre les zones claires et sombres. L’ordinateur calcule les ombres et le grain de la glace. En dehors du relief mesuré, le sol est lisse. En 1989, le nord était dans la nuit : sa couleur est estimée.</p><p><a href="https://doi.org/10.3390/rs13173476">Topographie de Triton</a> · <a href="https://www.lpi.usra.edu/icy_moons/neptune/triton/">Carte de Voyager 2</a></p></details>
      </section>}
      {!orbit && isMartianMoon(target) && <section className="exo-instruments" aria-label={'Exploration de '+martianSites[target].name}>
        <h3>{martianSites[target].name}</h3>
        <div className="exo-rail">
          <button type="button" onClick={()=>placeMartian(target,martianGlobe,martianDaylight(target,day,martianGlobe))}>Voir la lune entière</button>
          <button type="button" onClick={()=>{const v:MartianVisit={view:'cratere',arc:0};placeMartian(target,v,martianDaylight(target,day,v));}}>Voir {target==='phobos'?'Stickney':'Swift'} de haut</button>
          <button type="button" onClick={()=>{const v:MartianVisit={view:'sol',arc:0};placeMartian(target,v,martianDaylight(target,day,v));}}>Survoler {target==='phobos'?'Stickney':'Swift'}</button>
          <button type="button" onClick={()=>{const v:MartianVisit={view:'mars',arc:0};placeMartian(target,v,martianDaylight(target,day,v));}}>Voir Mars à l’horizon</button>
        </div>
        <MartianRelief id={target} day={day} visit={moonVisit} place={(v,t)=>placeMartian(target,v,t)}/>
        {moonVisit.view!=='globe' && <label className="exo-rail">Déplacer le point de vue
          <input type="range" min={moonVisit.view==='impact'||moonVisit.view==='sud'?-180:-35} max={moonVisit.view==='impact'||moonVisit.view==='sud'?180:35} step="1" value={moonVisit.arc} {...scrubEvents}
            onChange={e=>placeMartian(target,{...moonVisit,arc:Number(e.currentTarget.value)})}/><output>{moonVisit.arc}°</output>
        </label>}
        {nearMoonGround(moonVisit.view) && <label className="exo-rail">Hauteur au-dessus du relief
          <input type="range" min="40" max="2400" step="10" value={martianHeight(target,moonVisit)} {...scrubEvents}
            onChange={e=>placeMartian(target,{...moonVisit,heightM:Number(e.currentTarget.value)})}/><output>{martianHeight(target,moonVisit)} m</output>
        </label>}
        <div className="exo-rail">
          <button type="button" aria-pressed={!moonVisit.measuredOnly} onClick={()=>placeMartian(target,{...moonVisit,measuredOnly:!moonVisit.measuredOnly},day,true)}>Grain simulé</button>
          <button type="button" disabled={day<=0} onClick={()=>placeMartian(target,moonVisit,Math.max(0,day-15/1440))}>Reculer de 15 min</button>
          <time dateTime={flightTimestamp(day)}>{flightTimestamp(day).replace('T',' ').replace('Z',' UTC')}</time>
          <button type="button" disabled={day>=planetariumDays} onClick={()=>placeMartian(target,moonVisit,Math.min(planetariumDays,day+15/1440))}>Avancer de 15 min</button>
        </div>
        <details><summary>Comment ce relief est-il connu ?</summary>
          <p>{target==='phobos'
            ? 'Les sondes ont photographié Phobos sous plusieurs angles. Autour du cratère Stickney, l’ordinateur utilise un point tous les 10 m environ. Cela ne veut pas dire que les sondes ont vu des détails aussi petits.'
            : 'L’ordinateur dessine Déimos avec de petites facettes de 20 m en moyenne. La clarté du sol est mesurée sur environ 63 % de la lune. Ailleurs, elle est inconnue : le sol prend une clarté choisie au milieu des mesures.'}</p>
          <p>Le Soleil éclaire les pentes en fonction de l’heure. Quand il se trouve derrière toi, le sol paraît plus clair car les grains cachent leurs propres ombres. La teinte approche la couleur moyenne mesurée sur cette lune. Le bouton « Grain simulé » ajoute des détails de poussière et de petites cavités à la lumière du sol. Désactive-le pour voir seulement les pentes mesurées.</p>
          {target==='phobos'?<p>Les diamètres viennent du <a href="https://astrogeology.usgs.gov/search/map/phobos_crater_catalog_v1_salamuni_car" target="_blank" rel="noreferrer">catalogue PH9224GT de G. Salamunićcar et al.</a> Parmi ses 9 224 cratères, tu peux choisir ceux que l’on repère bien dans le relief. Le petit cratère Limtoc se trouve à l’intérieur de Stickney.</p>:<p>Le viseur est centré sur le creux de Swift, près de la position donnée par l’<a href="https://planetarynames.wr.usgs.gov/Feature/5789" target="_blank" rel="noreferrer">Union astronomique internationale</a>. Certaines parties de la lune ont été mieux photographiées que d’autres.</p>}
          <p><a href="https://sbmt.jhuapl.edu/shared-files/" target="_blank" rel="noreferrer">Relevés de surface · Johns Hopkins APL</a> · <a href={target==='phobos'?'https://elib.dlr.de/209241/':'https://elib.dlr.de/221022/'} target="_blank" rel="noreferrer">Mesures de lumière · Mars Express</a></p>
        </details>
      </section>}
      {!orbit && target==='venus' && <>
        <VenusSpectrum band={venusBand} change={changeVenusBand} radar={venusVisit?()=>{stop();const url=new URL(location.href);url.searchParams.set('pilotage','radar-venus');url.searchParams.set('retour-radar','venus');history.replaceState(null,'',url);}:undefined} enter={venusVisit ? undefined : ()=>placeVenus(defaultVenusVisit(day))}/>
        {venusVisit && <section className="exo-instruments" aria-label="Vol au-dessus des nuages de Vénus">
          <label className="exo-rail">Latitude survolée
            <input type="range" min="-51" max="54" step="3" value={venusVisit.latitude} {...scrubEvents}
              onChange={e=>placeVenus({...venusVisit,latitude:Number(e.currentTarget.value)})}/>
            <output>{Math.abs(venusVisit.latitude)}° {venusVisit.latitude<0?'S':venusVisit.latitude>0?'N':''}</output>
          </label>
          <label className="exo-rail">Hauteur au-dessus des nuages
            <input type="range" min="30" max="1100" step="10" value={venusVisit.heightKm} {...scrubEvents}
              onChange={e=>placeVenus({...venusVisit,heightKm:Number(e.currentTarget.value)})}/><output>{venusVisit.heightKm} km</output>
          </label>
          <p>À cette latitude, le vent souffle vers l’ouest à {Math.round(Math.abs(venusWindSpeed(venusVisit.latitude)))} mètres par seconde en moyenne.</p>
          <div className="exo-rail">
            <button type="button" onClick={()=>placeVenus({...venusVisit,nadir:!venusVisit.nadir})}>{venusVisit.nadir ? 'Regarder vers l’horizon' : 'Regarder vers le bas'}</button>
            <button type="button" disabled={day>=planetariumDays} onClick={()=>placeVenus(venusVisit,Math.min(planetariumDays,day+2/24))}>Suivre le vent pendant 2 h</button>
            <button type="button" onClick={()=>placeVenus(venusVisit,venusVisit.baseDay)}>Revenir à l’heure de départ</button>
          </div>
        </section>}
      </>}
      {!orbit && target==='mercury' && <section className="exo-instruments" aria-label="Terrains de Mercure">
        <h3>{mercuryVisit?.view==='hokusai'?'Cratère Hokusai':'Bassin de Raditladi'}</h3>
        <div className="exo-rail">
          <button type="button" onClick={()=>placeMercury({...raditladiOverview,view:'bassin'},mercuryVisit && mercuryVisit.view!=='hokusai'?day:raditladiMorning(day))}>Voir les deux anneaux</button>
          <button type="button" onClick={()=>placeMercury({...(mercuryVisit && mercuryVisit.view!=='hokusai'?mercuryVisit:raditladiOverview),view:'anneau'},mercuryVisit && mercuryVisit.view!=='hokusai'?day:raditladiMorning(day))}>Survoler l’anneau de pics</button>
          <button type="button" onClick={()=>placeMercury(hokusaiOverview,hokusaiMorning(day))}>Explorer le cratère Hokusai</button>
          {mercuryVisit && mercuryVisit.view!=='hokusai' && <button type="button" onClick={()=>placeMercury(mercuryVisit,raditladiMorning(day))}>Voir la crête le matin</button>}
        </div>
        {mercuryVisit?.view==='hokusai' && <>
          <label className="exo-rail">Distance au centre de Hokusai
            <input type="range" min="0" max={hokusaiRangeKm} step="2" value={mercuryVisit.trackKm} {...scrubEvents} onChange={e=>placeMercury({...mercuryVisit,trackKm:e.currentTarget.valueAsNumber})}/>
            <output>{mercuryVisit.trackKm} km</output>
          </label>
          <label className="exo-rail">Direction depuis le cratère
            <input type="range" min="0" max="360" step="1" value={mercuryVisit.bearingDeg??206} {...scrubEvents} onChange={e=>placeMercury({...mercuryVisit,bearingDeg:e.currentTarget.valueAsNumber})}/>
            <output>{mercuryVisit.bearingDeg??206}°</output>
          </label>
          <label className="exo-rail">Altitude au-dessus de Mercure
            <input type="range" min="8" max="1100" step="2" value={mercuryVisit.heightM/1000} {...scrubEvents} onChange={e=>placeMercury({...mercuryVisit,heightM:e.currentTarget.valueAsNumber*1000})}/>
            <output>{(mercuryVisit.heightM/1000).toLocaleString('fr-FR')} km</output>
          </label>
          <MercurySpectrum world={world} day={day} pose={snapshot}/>
          <details><summary>D’où viennent les traînées claires ?</summary>
            <p>L’impact a projeté des matériaux sur les plaines autour du cratère. Certains dépôts sont encore assez clairs pour se suivre à plus de 1 000 km. Au départ, tu suis la direction 206°, vers le sud-ouest, au-dessus de ces matériaux projetés.</p>
            <p>Autour de Hokusai, la sonde MESSENGER a mesuré le relief avec un point tous les 222 m. Les couleurs viennent de photos prises à travers cinq filtres. Les petits détails clairs et sombres viennent aussi d’un relevé en lumière rouge très sombre (750 nanomètres). <a href="https://science.nasa.gov/photojournal/the-impressive-rays-of-hokusai/" target="_blank" rel="noreferrer">Les rayons de Hokusai · NASA</a> · <a href="https://doi.org/10.1029/2021JE006918" target="_blank" rel="noreferrer">Spectres et relief · Zambon et al.</a></p>
          </details>
        </>}
        {mercuryVisit?.view==='anneau' && <>
          <label className="exo-rail">Parcours de la crête
            <input type="range" min="0" max="30" step=".1" value={mercuryVisit.trackKm} {...scrubEvents} onChange={e=>placeMercury({...mercuryVisit,trackKm:Number(e.currentTarget.value)})}/><output>{mercuryVisit.trackKm.toLocaleString('fr-FR')} km</output>
          </label>
          <label className="exo-rail">Hauteur de survol
            <input type="range" min="250" max="6000" step="50" value={mercuryVisit.heightM} {...scrubEvents} onChange={e=>placeMercury({...mercuryVisit,heightM:Number(e.currentTarget.value)})}/><output>{mercuryVisit.heightM.toLocaleString('fr-FR')} m</output>
          </label>
          <label className="exo-rail">Tourner autour de la crête
            <input type="range" min="0" max="360" step="1" value={mercuryVisit.bearingDeg ?? 42} {...scrubEvents} onChange={e=>placeMercury({...mercuryVisit,bearingDeg:Number(e.currentTarget.value)})}/>
            <output>{mercuryVisit.bearingDeg ?? 42}°</output>
          </label></>}
        {mercuryVisit?.view!=='hokusai' && <details><summary>D’où viennent les deux anneaux ?</summary>
          <p>Un gros choc venu de l’espace a creusé ce bassin, un très grand cratère. Son bord forme le premier anneau. À l’intérieur, une couronne de montagnes forme le second. Quand le Soleil est bas, la longueur des ombres t’aide à repérer les sommets.</p>
          <p>La sonde MESSENGER a mesuré le relief. Pour la crête que tu survoles, l’université d’État de l’Arizona a calculé un point tous les 180 m. Les couleurs viennent de photos prises à travers cinq filtres. L’ordinateur éclaire les pentes. Les détails plus petits que les mesures sont simulés. <a href="https://science.nasa.gov/photojournal/raditladis-rings/" target="_blank" rel="noreferrer">Le bassin vu par MESSENGER · NASA</a></p>
        </details>}
      </section>}
      {!orbit && target==='mars' && <section className="exo-instruments" aria-label="Terrains de Mars">
        <h3>{marsVisit?.view==='syrtis'?'De Syrtis Major au bassin d’Isidis':'Olympus Mons'}</h3>
        <div className="exo-rail">
          <button type="button" onClick={()=>select('phobos')}>Explorer Phobos</button>
          <button type="button" onClick={()=>select('deimos')}>Explorer Déimos</button>
          <button type="button" onClick={()=>placeMars({...(marsVisit && marsVisit.view!=='syrtis' ? marsVisit : olympusOverview),view:'volcan'},marsVisit && marsVisit.view!=='syrtis' ? day : olympusMorning(day))}>Voir le volcan</button>
          <button type="button" onClick={()=>placeMars({...(marsVisit && marsVisit.view!=='syrtis' ? marsVisit : olympusOverview),view:'caldeira'},marsVisit && marsVisit.view!=='syrtis' ? day : olympusMorning(day))}>Descendre dans la caldeira</button>
          <button type="button" onClick={()=>placeMars(olympusTwilight,olympusEvening(day))}>Voir le coucher du Soleil</button>
          <button type="button" onClick={()=>placeMars(syrtisOverview,syrtisMorning(day))}>Survoler Syrtis Major</button>
          {marsVisit && marsVisit.view!=='syrtis' && <button type="button" onClick={()=>placeMars(marsVisit.view==='crepuscule'?{...marsVisit,view:'caldeira'}:marsVisit,olympusMorning(day))}>Voir la falaise le matin</button>}
        </div>
        {marsVisit?.view==='crepuscule' && <>
          <div className="exo-rail">
            <button type="button" disabled={day<5/1440} onClick={()=>placeMars(marsVisit,(Math.round(day*1440)-5)/1440)}>5 min plus tôt</button>
            <button type="button" disabled={day>planetariumDays-5/1440} onClick={()=>placeMars(marsVisit,(Math.round(day*1440)+5)/1440)}>5 min plus tard</button>
            <span>Hauteur du Soleil · {surveyTenths(olympusSun(day,marsVisit.trackKm).elevation)}°</span>
          </div>
          <p>Avance le temps par pas de cinq minutes, puis abaisse la caméra. Le moment où le Soleil disparaît derrière le bord de la caldeira dépend aussi de ta hauteur. La poussière martienne concentre une lueur bleue autour de lui. La couleur est simulée. <a href="https://science.nasa.gov/resource/sunset-at-mars-gale-crater-curiosity/" target="_blank" rel="noreferrer">Observation de Curiosity au cratère Gale</a></p>
        </>}
        {marsVisit?.view==='syrtis' && <>
          <label className="exo-rail">De Syrtis Major au bassin d’Isidis
            <input type="range" min="0" max={syrtisLengthKm} step="5" value={marsVisit.trackKm} {...scrubEvents}
              onChange={e=>placeMars({...marsVisit,trackKm:e.currentTarget.valueAsNumber})}/>
            <output>{marsVisit.trackKm.toLocaleString('fr-FR')} km</output>
          </label>
          <label className="exo-rail">Altitude au-dessus de Mars
            <input type="range" min="120" max="1600" step="20" value={marsVisit.heightM/1000} {...scrubEvents}
              onChange={e=>placeMars({...marsVisit,heightM:1000*e.currentTarget.valueAsNumber})}/>
            <output>{(marsVisit.heightM/1000).toLocaleString('fr-FR')} km</output>
          </label>
          <MarsAlbedoReading offset={sub3(snapshot.eye,world.mars.position)} day={day}/>
        </>}
        {(marsVisit?.view==='caldeira' || marsVisit?.view==='crepuscule') && <>
          <label className="exo-rail">Parcours le long du bord
            <input type="range" min="0" max="28" step=".1" value={marsVisit.trackKm} {...scrubEvents}
              onChange={e=>placeMars({...marsVisit,trackKm:Number(e.currentTarget.value)})}/>
            <output>{marsVisit.trackKm.toLocaleString('fr-FR')} km</output>
          </label>
          <label className="exo-rail">Hauteur de survol
            <input type="range" min="250" max="5000" step="50" value={marsVisit.heightM} {...scrubEvents}
              onChange={e=>placeMars({...marsVisit,heightM:Number(e.currentTarget.value)})}/>
            <output>{marsVisit.heightM.toLocaleString('fr-FR')} m</output>
          </label>
        </>}
        <details><summary>Comment le relief a-t-il été mesuré ?</summary>
          <p>Olympus Mons est le plus grand volcan du Système solaire. La caldeira est le grand creux de son sommet. En passant au-dessus, la sonde Mars Express a photographié les mêmes falaises sous plusieurs angles. On en a tiré une hauteur tous les 50 m. Un appareil à laser, MOLA, a mesuré le reste de la caldeira et toute la planète. À l’équateur, il y a un point tous les 7 km environ.</p>
          <p>La hauteur affichée est comptée depuis le sol, juste en dessous de toi.</p>
          <p>Les couleurs viennent des photos de Mars Express. La sonde Mars Global Surveyor a mesuré la part de lumière que le sol renvoie. Les fines couches de lave et la brume sont simulées. <a href="https://doi.org/10.17169/refubium-40624" target="_blank" rel="noreferrer">Couleurs HRSC · G. Michael et al.</a> · <a href="https://pds-geosciences.wustl.edu/missions/mgs/tesspecial.html" target="_blank" rel="noreferrer">Clarté du sol (TES) · NASA</a> · <a href="https://pubs.usgs.gov/publication/sim3470" target="_blank" rel="noreferrer">Géologie de la caldeira · USGS</a> · <a href="https://pds-geosciences.wustl.edu/missions/mars_express/hrsc.htm" target="_blank" rel="noreferrer">Relevé HRSC · ESA, DLR et Freie Universität Berlin</a> · <a href="https://pds-geosciences.wustl.edu/missions/mgs/megdr.html" target="_blank" rel="noreferrer">Relief de Mars (MOLA) · NASA</a></p>
        </details>
      </section>}
      {!orbit && isShapedMoon(target) && <section className="exo-instruments" aria-label={'Exploration de '+saturnSites[target].name}>
        <h3>{saturnSites[target].name}</h3>
        <div className="exo-rail">
          <button type="button" onClick={()=>placeCrater('globe')}>Voir le globe</button>
          {target === 'iapetus' && <button type="button" onClick={() => placeCrater('globe', iapetusDichotomyDay(world,day))}>Comparer les deux terrains</button>}
          <button type="button" onClick={()=>placeCrater('crater',sunlitCraterDay(target,world,day),0,'mamaldi')}>Cratère {saturnSites[target].crater} au soleil</button>
          {target==='iapetus' && <button type="button" onClick={()=>placeIapetus({view:'boundary',position:0},iapetusDichotomyDay(world,day))}>Passer du sombre au clair</button>}
          {target === 'iapetus' && <button type="button" onClick={() => placeIapetus({view:'ridge',position:156}, sunlitRidgeDay(world, day, 156))}>Survoler la grande crête</button>}
          {target==='rhea' && <button type="button" onClick={()=>placeCrater('crater',sunlitCraterDay(target,world,day,true),0,'inktomi')}>Cratère Inktomi au soleil</button>}
          <button type="button" onClick={()=>placeCrater('rim',sunlitCraterDay(target,world,day,target==='rhea' && rheaVisit.site==='inktomi'))}>Longer le bord du cratère</button>
          <button type="button" disabled={day>=planetariumDays} onClick={()=>isInnerIce(target)?placeInner(innerVisit,Math.min(planetariumDays,day+.25)):target==='dione' && dioneVisit ? placeDione(dioneVisit,Math.min(planetariumDays,day+.25)) : target==='rhea' && rheaVisit.view==='rayons' ? changeRhea(rheaVisit,Math.min(planetariumDays,day+.25)) : target === 'iapetus' && iapetusRoute ? placeIapetus(iapetusRoute, Math.min(planetariumDays,day+.25)) : placeCrater('globe',Math.min(planetariumDays,day+.25))}>Avancer de 6 h</button>
        </div>
        {target==='rhea' && <>
          <div className="exo-rail" role="group" aria-label="Instrument de Rhéa">
            <button type="button" aria-pressed={!rheaVisit.band} onClick={()=>changeRhea({...rheaVisit,band:undefined},day,true)}>Lumière visible</button>
            <button type="button" aria-pressed={rheaVisit.band==='absorption'} onClick={()=>changeRhea({...rheaVisit,band:'absorption'},day,true)}>Glace d’eau (infrarouge)</button>
            <button type="button" aria-pressed={rheaVisit.view==='rayons'}
              onClick={()=>changeRhea({...rheaVisit,site:'inktomi',view:'rayons',angle:0,trackKm:0},sunlitCraterDay('rhea',world,day,true))}>Suivre la glace projetée</button>
          </div>
          {rheaVisit.view==='rayons' && <><label className="exo-rail">Distance depuis Inktomi
            <input type="range" min="0" max={inktomiFlight.length} step="1" value={rheaVisit.trackKm??0} {...scrubEvents}
              onChange={e=>changeRhea({...rheaVisit,trackKm:Number(e.currentTarget.value)})}/>
            <output>{rheaVisit.trackKm??0} km</output>
          </label>
          <label className="exo-rail">Altitude au-dessus du terrain
            <input type="range" min={inktomiFlight.minHeight} max={inktomiFlight.maxHeight} step="1"
              value={rheaVisit.heightKm??inktomiFlight.defaultHeight} {...scrubEvents}
              onChange={e=>changeRhea({...rheaVisit,heightKm:Number(e.currentTarget.value)})}/>
            <output>{rheaVisit.heightKm??inktomiFlight.defaultHeight} km</output>
          </label></>}
          {rheaVisit.band==='absorption' && <div className="rhea-spectrum">
            <span>Part de la lumière infrarouge absorbée par la glace</span>
            <span className="rhea-scale"><span>54 %</span><span>61 %</span><span>68 %</span></span>
            <span className="rhea-unmeasured">Sans mesure</span>
            {rheaVisit.view==='rayons' && <RheaTrackReading distance={rheaVisit.trackKm??0}/>}
          </div>}
        </>}
        {target === 'iapetus' && ridgeLongitude !== null && <label className="exo-rail">Longitude sur la crête
          <input {...scrubEvents} type="range" min="140" max="170" step="0.25" value={ridgeLongitude}
            onChange={e => placeIapetus({view:'ridge',position:Number(e.currentTarget.value)},day)} />
          <output>{ridgeLongitude.toLocaleString('fr-FR')}° O</output>
        </label>}
        {target==='iapetus' && iapetusRoute?.view==='boundary' && <>
          <label className="exo-rail">Distance depuis le terrain sombre
            <input {...scrubEvents} type="range" min="0" max={iapetusCrossingLength} step="1" value={iapetusRoute.position}
              onChange={e=>placeIapetus({...iapetusRoute,position:Number(e.currentTarget.value)},day)}/>
            <output>{iapetusRoute.position} km</output>
          </label>
          <label className="exo-rail">Altitude au-dessus du terrain
            <input {...scrubEvents} type="range" min={iapetusCrossingHeight.min} max={iapetusCrossingHeight.max} step="1"
              value={iapetusRoute.heightKm??iapetusCrossingHeight.initial} onChange={e=>placeIapetus({...iapetusRoute,heightKm:Number(e.currentTarget.value)},day)}/>
            <output>{iapetusRoute.heightKm??iapetusCrossingHeight.initial} km</output>
          </label>
          <div className="exo-rail" role="group" aria-label="Éclairage du terrain">
            <button type="button" onClick={()=>placeIapetus(iapetusRoute,sunlitSiteDay('iapetus',world,day,iapetusCrossing(iapetusRoute.position)))}>Soleil bas</button>
            <button type="button" onClick={()=>placeIapetus(iapetusRoute,iapetusDichotomyDay(world,day))}>Soleil haut</button>
          </div>
          <IapetusReading km={iapetusRoute.position}/>
        </>}
        {isInnerIce(target) && <InnerIceSurvey id={target} visit={innerVisit} world={world} day={day}
          change={(v,keep)=>placeInner(v,day,keep)} scrubEvents={scrubEvents}
          landmark={()=>placeInner({...innerVisit,view:target==='mimas'?'pic':'ithaca',altitude:6,angle:landmarkBearing},landmarkDay(target,world,day))}/>}
        {target==='dione' && <DioneSurvey visit={dioneVisit} scrubEvents={scrubEvents}
          place={(visit,daylight)=>placeDione(visit,daylight?dioneDaylight(world,day,visit):day)}/>}
        {rimAngle!==null && <label className="exo-rail">Position autour du cratère
          <input {...scrubEvents} type="range" min="-180" max="180" step="1" value={rimAngle}
            onChange={e=>placeCrater('rim',day,Number(e.currentTarget.value))}/>
          <output>{rimAngle}°</output>
        </label>}
        {inSaturnShadow && <p role="status">{saturnSites[target].name} traverse l’ombre de Saturne.</p>}
        {target === 'iapetus' ? <details><summary>La crête et les deux faces de Japet</summary>
          <p>Une longue crête de montagnes suit l’équateur de Japet. « Survoler la grande crête » t’emmène à Toledo Montes, l’une de ses parties. Déplace le curseur pour suivre les sommets, entre 140° et 170° ouest. « Comparer les deux terrains » choisit une date où le Soleil éclaire leur frontière. La glace renvoie beaucoup plus de lumière que la poussière du terrain sombre, appelé Cassini Regio. De près, la caméra règle la luminosité de l’image. Le grain visible au premier plan est simulé.</p>
          <p>« Passer du sombre au clair » suit l’équateur sur 500 km. Descends jusqu’à 4 km et choisis « Soleil bas » pour faire ressortir les bords des cratères. Le pourcentage affiché est la part de lumière verte que le sol renvoie quand il est éclairé de face. L’ordinateur l’estime à partir des photos de Cassini et des mesures de Voyager. Les petites taches claires et sombres donnent à la frontière son aspect moucheté.</p>
          <p>Le relief vient de photos de Cassini prises sous plusieurs angles. Environ un cinquième de la carte n’a pas de mesures. Là, le sol rejoint peu à peu la forme générale de Japet, une boule un peu aplatie. Près de la crête, on connaît la position et la taille de 4 097 petits cratères. Sur la traversée, l’ordinateur précise aussi la forme de 134 cratères. Il estime leur profondeur, puis calcule les ombres selon la position du Soleil.</p>
          <p><a href="https://stereomoons.blogspot.com/2010/11/new-moons.html" target="_blank" rel="noreferrer">Topographie · Paul Schenk</a> · <a href="https://science.nasa.gov/resource/color-maps-of-iapetus-2014/" target="_blank" rel="noreferrer">Terrains de Japet · NASA</a> · <a href="https://ntrs.nasa.gov/citations/19840015363" target="_blank" rel="noreferrer">Photométrie de Voyager · p. 26</a> · <a href="https://doi.org/10.5281/zenodo.10035945" target="_blank" rel="noreferrer">Cratères · Stuart Robbins (CC BY 4.0)</a> · <a href="https://planetarynames.wr.usgs.gov/Feature/14496" target="_blank" rel="noreferrer">Toledo Montes · UAI</a></p>
        </details> : target==='rhea' ? <details><summary>Les reliefs de Rhéa</summary>
          <p>Mamaldi est un très grand cratère ancien, large de 480 km. À Inktomi, un choc plus récent a projeté de la glace claire autour du cratère. Choisis « Longer le bord du cratère » pour voir comment la lumière souligne les pentes.</p>
          <p>Le relief vient de photos de Cassini prises sous plusieurs angles. Les hauteurs vont de −5 à +5 km. Là où les mesures manquent, surtout au nord, elles sont estimées d’après le terrain voisin.</p>
          <p>L’ordinateur précise les bords de 2 105 cratères du catalogue de Naoyuki Hirata. Autour d’Inktomi, il ajoute 2 119 cratères dont on connaît la position et la taille. Leur profondeur est estimée d’après d’autres cratères de Rhéa. Les traînées claires viennent de photos de Cassini en plusieurs couleurs. L’ordinateur estime les couleurs visibles et calcule les ombres. Le grain fin est simulé.</p>
          <p>L’instrument VIMS de Cassini a mesuré combien de lumière infrarouge la glace d’eau absorbe. Nos yeux ne voient pas cette lumière (2 micromètres de longueur d’onde). Chaque case de la carte couvre environ 6,7 km à l’équateur. La mesure dépend aussi de la taille des grains de glace.</p>
          <p><a href="https://www.jpl.nasa.gov/images/pia18438-color-maps-of-rhea-2014/" target="_blank" rel="noreferrer">Relevé ISS de Rhéa</a> · <a href="https://arxiv.org/abs/2111.15541" target="_blank" rel="noreferrer">Mesures du spectromètre VIMS</a> · <a href="https://stereomoons.blogspot.com/2010/11/new-moons.html" target="_blank" rel="noreferrer">Topographie Cassini · Paul Schenk</a> · <a href="https://doi.org/10.1002/2015JE004940" target="_blank" rel="noreferrer">Catalogue mondial · Naoyuki Hirata</a> · <a href="https://doi.org/10.5281/zenodo.10035945" target="_blank" rel="noreferrer">Cratères · Stuart Robbins (CC BY 4.0)</a> · <a href="https://doi.org/10.6084/m9.figshare.13366730" target="_blank" rel="noreferrer">Profondeurs · Aponte-Hernandez et al. (CC BY 4.0)</a> · <a href={'https://planetarynames.wr.usgs.gov/Feature/'+(rheaVisit.site==='inktomi'?inktomi.feature:saturnSites.rhea.feature)} target="_blank" rel="noreferrer">Fiche du cratère · UAI</a></p>
        </details> : target==='dione' ? <details><summary>Les falaises et les couleurs de Dioné</summary>
          <p>Les lignes claires de Palatine, d’Eurotas et de Padua sont des fractures dans la glace. Les trajets proposés suivent les parties que l’on voit sur les photos de Cassini et de Voyager. La forme de la lune vient des mesures de Cassini. Pour les petits détails, l’ordinateur compare deux photos éclairées différemment. Il garde le relief quand les deux photos sont d’accord. La coupe et les ombres utilisent ce même relief.</p>
          <p>Les couleurs des deux moitiés de Dioné sont estimées à partir de photos en plusieurs couleurs. L’éclat de la glace change selon l’angle du Soleil et de la caméra. Cassini l’a mesuré en lumière visible. Saturne renvoie une faible lueur sur la face de Dioné qui la regarde.</p>
          <p><a href="https://sbn.psi.edu/pds/resource/dioneshape.html" target="_blank" rel="noreferrer">Forme de Dioné · Gaskell</a> · <a href="https://astrogeology.usgs.gov/search/map/dione_cassini_voyager_global_mosaic_154m" target="_blank" rel="noreferrer">Mosaïque Cassini–Voyager · USGS</a> · <a href="https://science.nasa.gov/resource/color-map-of-dione-2014/" target="_blank" rel="noreferrer">Couleurs des glaces · Schenk</a> · <a href="https://doi.org/10.1002/2015JE004852" target="_blank" rel="noreferrer">Relief des failles · Beddingfield et ses collègues</a> · <a href="https://doi.org/10.1002/2017GL076869" target="_blank" rel="noreferrer">Lumière réfléchie · Cassini VIMS</a></p>
        </details> : null}
      </section>}
      {!orbit && target==='titan' && <section className="exo-instruments" aria-label="Brume de Titan">
        <h3>Brume de Titan</h3>
        <div className="exo-rail">{([['globe','Globe'],['limbe','Survoler le bord du globe'],['croissant','Voir le croissant']] as const).map(([view,label])=>
          <button type="button" key={view} aria-pressed={view===titanVisit.view} onClick={()=>placeTitan({...titanVisit,view})}>{label}</button>)}</div>
        <div className="exo-rail">{([['visible','Lumière visible'],['2005','Ultraviolet · 2005'],['2013','Ultraviolet · 2013']] as const).map(([band,label])=>
          <button type="button" key={band} aria-pressed={band===titanVisit.band} onClick={()=>changeTitanBand(band)}>{label}</button>)}</div>
        {titanVisit.view==='limbe' && <label className="exo-rail">Altitude visée au bord du globe
          <input type="range" min="400" max="600" step="5" value={titanVisit.aimKm??505} {...scrubEvents}
            onChange={e=>placeTitan({...titanVisit,aimKm:Number(e.currentTarget.value)})}/>
          <output>{titanVisit.aimKm??505} km</output>
        </label>}
        <p>{titanVisit.band==='visible'?'La brume orangée masque le sol. Regarde le bord du disque pour la voir se détacher sur le ciel.'
          : 'Compare les deux années au même endroit. En 2005, une couche détachée apparaît vers 500 km. En 2013, elle se confond avec la brume principale.'}</p>
        <button type="button" onClick={()=>{stop();const url=new URL(location.href);url.searchParams.set('pilotage','radar-titan');url.searchParams.set('retour-radar','titan');history.replaceState(null,'',url);}}>Survoler Titan au radar</button>
        {inSaturnShadow && <p role="status">Titan traverse l’ombre de Saturne.</p>}
        <details><summary>Les mesures de Cassini et de Huygens</summary>
          <p>Les vues en ultraviolet montrent une lumière que nos yeux ne voient pas (338 nanomètres). Cassini a mesuré la brume près de l’équateur. Ici, on suppose qu’elle est pareille tout autour de la lune. La lumière du Soleil et le point de vue suivent la date du vol. Les couleurs visibles et la brume en dessous de 400 km sont calculées.</p>
          <p><a href="https://data.caltech.edu/records/t7w0z-hy545">Profils de Cassini · Seignovert et al.</a> · <a href="https://www.sciencedirect.com/science/article/abs/pii/S0032063307003522">Aérosols mesurés par Huygens</a></p>
        </details>
      </section>}
      {!orbit && target==='enceladus' && <section className="exo-instruments" aria-label="Exploration d’Encelade">
        <h3>Encelade</h3>
        <div className="exo-rail">
          <button type="button" aria-pressed={iceVisit.view==='globe'} onClick={()=>placeIce('globe')}>Voir le globe</button>
          <button type="button" aria-pressed={iceVisit.view==='terrain'} onClick={()=>placeIce('terrain')}>Approcher le relief</button>
          <button type="button" aria-pressed={iceVisit.view==='ali-baba'} onClick={()=>placeIce('ali-baba',craterDaylight(world,day))}>Cratère Ali Baba au soleil</button>
          <button type="button" aria-pressed={iceVisit.view==='jets'} onClick={()=>placeIce('jets')}>Voir les jets à contre-jour</button>
          <button type="button" aria-pressed={iceVisit.view==='fracture'} onClick={()=>placeIce('fracture',craterDaylight(world,day,iceVisit.source))}>Survoler une fissure</button>
          <button type="button" onClick={()=>placeIce('fracture',craterDaylight(world,day,26),26,3)}>Fissure Baghdad de près</button>
          <button type="button" disabled={day>=planetariumDays} onClick={()=>placeIce(iceVisit.view,Math.min(planetariumDays,day+.25))}>Avancer de 6 h</button>
        </div>
        {iceVisit.view==='fracture' && <>
          <label>Source étudiée par Cassini <select value={iceVisit.source} onChange={e=>{
            const id=Number(e.currentTarget.value);placeIce('fracture',craterDaylight(world,day,id),id);
          }}>{['Cairo','Baghdad','Damascus','Alexandria'].map(sulcus=><optgroup key={sulcus} label={'Fissure '+sulcus}>
            {polarSources.filter(s=>s.sulcus===sulcus).map(s=><option value={s.id} key={s.id}>{sulcus} · source {s.id}{(enceladusSpacing as Record<string,number>)[s.id] ? ' · très détaillée' : ''}</option>)}
          </optgroup>)}</select></label>
          <div className="exo-rail">
            <label>Altitude au-dessus de la glace
              <input type="range" min="0.3" max="40" step="0.001" value={iceVisit.altitude} {...scrubEvents}
                onChange={e=>placeIce('fracture',day,iceVisit.source,e.currentTarget.valueAsNumber)}/>
              <output>{iceVisit.altitude<1 ? Math.round(1000*iceVisit.altitude)+' m' : iceVisit.altitude.toFixed(2).replace('.',',')+' km'}</output>
            </label>
            <label>Direction (0° : nord)
              <input type="range" min="0" max="360" step=".1" value={iceHeading} {...scrubEvents}
                onChange={e=>placeIce('fracture',day,iceVisit.source,iceVisit.altitude,e.currentTarget.valueAsNumber)}/>
              <output>{Math.round(iceHeading)}°</output>
            </label>
          </div>
          <div className="exo-rail">
            {iceTour?.body==='enceladus' ? <button type="button" onClick={()=>setIceTour(null)}>Arrêter le survol</button> : <>
              <button type="button" onClick={()=>{
                stop();setInspection(null);
                setIceTour({body:'enceladus',visit:{...iceVisit,bearing:iceHeading},path:'orbit'});
              }}>Faire le tour de la source</button>
              <button type="button" onClick={()=>{
                const visit=iceDescent({...iceVisit,bearing:iceHeading},0);
                placeIce('fracture',day,visit.source,visit.altitude,visit.bearing);
                setIceTour({body:'enceladus',visit,path:'prepare'});
              }}>Descendre à 300 m</button>
            </>}
            <button type="button" aria-pressed={!!iceVisit.grazing}
              onClick={()=>placeIce('fracture',day,iceVisit.source,iceVisit.altitude,iceVisit.bearing,!iceVisit.grazing)}>Regarder au ras du sol</button>
            <button type="button" onClick={()=>placeIce('fracture',day,iceVisit.source,iceVisit.altitude,(iceHeading+180)%360)}>Voir l’autre versant</button>
            {iceGrid && getSolarSlopes('enceladus')?.shape?.surroundings && <span>Relief : un point tous les {iceGrid} m ici</span>}
          </div>
          <p>Tu es à {Math.abs(iceSite.lat).toLocaleString('fr-FR')}° sud, au-dessus de la fissure {iceSite.sulcus}. Un jet de glace et de vapeur en sort. {iceSite.tilt===null
            ? 'Cassini l’a repéré grâce à son ombre. On ne connaît pas sa direction.'
            : 'Il est incliné de '+iceSite.tilt+'° par rapport à la verticale.'}</p>
        </>}
        {inSaturnShadow && <p role="status">Encelade traverse l’ombre de Saturne. Avance l’heure pour retrouver la lumière du Soleil.</p>}
        <details><summary>Que voit-on sur Encelade ?</summary>
          <p>Encelade est une petite lune couverte de glace. Près de son pôle Sud, des jets s’échappent de longues fissures. Cassini a photographié la lune sous plusieurs angles : on connaît ainsi les reliefs d’environ 400 m et plus. Près des fissures Baghdad et Cairo, le relief est plus précis, avec un point tous les 25 à 100 m. La position des jets reste approximative. Le grain fin de la glace est simulé.</p>
          <p>« Descendre à 300 m » part d’une altitude d’au moins 12 km. La caméra suit le terrain jusqu’à 300 m au-dessus de la glace. Tu peux t’arrêter avec « Arrêter le survol », puis choisir « Voir l’autre versant ».</p>
          <p>En plusieurs années, Cassini a repéré 100 sources et estimé la direction de 98 jets. Cette vue les montre tous ensemble. L’ordinateur simule des grains de glace lancés à une vitesse de 80 à 160 mètres par seconde, puis leur chute. On ne sait pas quels jets sont actifs à la date du vol.</p>
          <p><a href="https://astrogeology.usgs.gov/search/map/enceladus-cassini-global-dem-200m-schenk" target="_blank" rel="noreferrer">Relief de Cassini · Schenk et McKinnon</a> · <a href="https://naif.jpl.nasa.gov/pub/naif/CASSINI/misc/enceladus_park2023/aareadme_250610.txt" target="_blank" rel="noreferrer">Modèles locaux · Park et JPL</a> · <a href="https://doi.org/10.1088/0004-6256/148/3/45" target="_blank" rel="noreferrer">Sources polaires · Porco et al.</a> · <a href="https://doi.org/10.1088/0004-637X/693/2/1749" target="_blank" rel="noreferrer">Vitesses des grains · Cassini VIMS</a></p>
        </details>
      </section>}
      {!orbit && target==='pleiades' && <section className="exo-instruments cluster-instruments" aria-label="Exploration des Pléiades">
        <h3>Les Pléiades <small>· M45</small></h3>
        <div className="cluster-controls">
          <button type="button" onClick={()=>placeCluster('front')}>{atCluster?'Vue d’ensemble':'Rejoindre l’amas'}</button>
          <button type="button" onClick={()=>placeCluster('side')}>Voir de profil</button>
          <button type="button" onClick={()=>placeCluster('merope')}>Approcher Mérope</button>
          {atCluster && <><button type="button" aria-pressed={clusterDust} onClick={()=>setClusterDust(v=>!v)}>Poussières éclairées</button>
          <button type="button" aria-pressed={clusterLabels} onClick={()=>setClusterLabels(v=>!v)}>Noms des étoiles</button></>}
        </div>
        <details><summary>Comment connaît-on ces distances ?</summary>
          <p>Les Pléiades sont un amas : un groupe d’étoiles nées ensemble. Pour {pleiadesMembers.toLocaleString('fr-FR')} d’entre elles, la distance vient du satellite Gaia. Il mesure leur tout petit décalage dans le ciel quand la Terre tourne autour du Soleil. Ce décalage s’appelle la parallaxe. Pour six étoiles brillantes, l’ordinateur utilise la distance moyenne de l’amas, environ 444 années-lumière.</p>
          <p>Alcyone, Mérope, Électre et Maïa éclairent la poussière. La forme et la profondeur des filaments sont imaginées.</p>
          <p><a href="https://www.aanda.org/articles/aa/pdf/2024/06/aa48662-23.pdf" target="_blank" rel="noreferrer">Catalogue de Hunt et Reffert</a> · <a href="https://pubmed.ncbi.nlm.nih.gov/25170147/" target="_blank" rel="noreferrer">Distance mesurée en radio</a></p>
        </details>
      </section>}
      {!orbit && target === s2Target && (exploringS2 && s2Trip ? (
        <S2Instruments
          observation={s2Trip}
          place={view => placeS2(view)}
          seek={days => { stop(); moveS2(days); }}
          track={() => setS2Trip({...s2Trip, track: !s2Trip.track})}
          playing={s2Playing}
          play={() => {
            stop();
            if (s2Playing) return;
            if (s2Trip.days >= s2DayLimit) moveS2(-s2DayLimit);
            setS2Playing(true);
          }}
          visitNucleus={() => visitNucleus()}
        />
      ) : (
        <button type="button" onClick={() => placeS2('orbit')}>Rejoindre l’orbite de S2</button>
      ))}
      {!orbit && nuclearView && <button type="button" onClick={() => placeS2('orbit')}>Suivre l’étoile S2</button>}
      {!orbit && nuclearView && <NucleusInstruments place={nuclearView} visit={visitNucleus}
        aim={(angle,secondary)=>{stop();publish(brakePilot({...ship.current,...aimFlareImage(ship.current,angle,secondary)}));}}
        zoom={snapshot.focalScale ?? 1} plasma={plasma} flare={flare} setFlare={setFlare}
        bending={bending} toggleBending={()=>setBending(v=>!v)}
        togglePlasma={()=>{setFlowPlaying(false);setPlasma(v=>!v);}} seconds={nuclearTime} playing={flowPlaying}
        seek={minutes=>{setFlowPlaying(false);setNuclearTime(minutes*60);}}
        play={()=>{if(nuclearTime>=nuclearClockLimit)setNuclearTime(0);setFlowPlaying(v=>!v);}} scrub={setScrubbing}/>}
      {!orbit && target === 'milky-way' && <button type="button" className="voyager-entry" onClick={()=>visitNucleus()}>Visiter le trou noir</button>}
      {!orbit && target === 'milky-way' && (crossing ? (
        <section className="exo-instruments galactic-crossing" aria-label="Traversée du disque galactique">
          <label>
            Hauteur au-dessus du disque de la Galaxie
            <input
              type="range" min="-3000" max="3000" step="10"
              value={Math.max(-3000, Math.min(3000, Math.round(altitude)))}
              aria-valuetext={Math.round(altitude * lyPerPc) + ' années-lumière'}
              {...scrubEvents}
              onChange={(e) => crossDisk(Number(e.currentTarget.value), bearing ?? 'centre')}
            />
            <output>{Math.round(altitude * lyPerPc).toLocaleString('fr-FR')} années-lumière</output>
          </label>
          <div className="exo-rail">
            <button type="button" onClick={() => crossDisk(0, bearing ?? 'centre')}>Revenir dans le disque</button>
            {(['centre', 'anticentre', 'plan'] as const).map((dir) => (
              <button type="button" key={dir} aria-pressed={bearing === dir} onClick={() => crossDisk(altitude, dir)}>
                {dir === 'centre' ? 'Vers le centre' : dir === 'anticentre' ? 'Vers l’extérieur' : 'Regarder le disque'}
              </button>
            ))}
          </div>
          {!dust && (
            <span role="status">
              {dustError ? <button type="button" onClick={() => retryDust(n => n + 1)}>Recharger la carte 3D</button> : 'Chargement de la carte des poussières…'}
            </span>
          )}
          <details>
            <summary>Pourquoi la bande lumineuse se déplace-t-elle ?</summary>
            <p>Le Soleil se trouve dans le disque de la Voie lactée. Le curseur fait monter ou descendre ton vaisseau, au-dessus ou en dessous du disque. Regarde vers le centre : quand tu montes, la bande lumineuse descend.</p>
            {dust && !dust.outer && <p>Pour l’instant, la carte montre seulement les poussières proches du Soleil. <button type="button" onClick={() => retryDust(n => n + 1)}>Charger la carte étendue</button></p>}
            {dust?.outer && <p>Jusqu’à 4 000 années-lumière du Soleil environ, la poussière vient de deux cartes en trois dimensions. Près du Soleil, certains nuages sont connus à 3 années-lumière près. Plus loin, les mesures sont regroupées par cases d’environ 40 années-lumière. Encore plus loin, l’ordinateur simule la poussière des bras de la Galaxie. <a href="https://doi.org/10.5281/zenodo.10658339" target="_blank" rel="noreferrer">Carte d’Edenhofer et al. · CC BY 4.0</a></p>}
            <p>L’ordinateur place deux groupes d’étoiles : un disque mince et un disque plus épais. Plus on s’éloigne du disque, plus les étoiles sont rares. Dans le disque mince, leur nombre est divisé par presque 3 tous les 1 000 années-lumière. Dans le disque épais, c’est tous les 2 900 années-lumière. La couleur et la luminosité sont choisies pour l’image. <a href="https://arxiv.org/abs/astro-ph/0510520" target="_blank" rel="noreferrer">Mesures des disques par le SDSS</a> · <a href="https://doi.org/10.5281/zenodo.3993082" target="_blank" rel="noreferrer">Cartographie de la poussière locale</a></p>
          </details>
        </section>
      ) : (
        <button type="button" className="voyager-entry" onClick={() => crossDisk(0, 'centre')}>Traverser la Voie lactée</button>
      ))}
      {!orbit && isProxima(target) && (
        <ProximaPanel
          id={target}
          day={day}
          view={proximaMode}
          playing={exoPlaying}
          limbElevation={limbElevation}
          changeElevation={(elevation) => {
            setLimbElevation(elevation);
            visitProxima(target, 'horizon', elevation);
          }}
          visit={visitProxima}
          seek={(epoch) => {
            stop();
            proximaDate(epoch, target, proximaMode ?? (target === proximaHost ? 'overview' : 'globe'));
          }}
          play={() => {
            if (exoPlaying) stop();
            else {
              visitProxima(proximaHost, 'overview');
              setExoPlaying(true);
            }
          }}
        />
      )}
      {!orbit && isTrappist(target) && (
        <TrappistPanel
          id={target}
          day={day}
          center={transitCenter}
          overview={overview}
          playing={exoPlaying}
          changeDay={changeOverviewDay}
          toggleTime={() => {
            if (exoPlaying) setExoPlaying(false);
            else {
              stop();
              setExoPlaying(true);
            }
          }}
          visit={visitExo}
          observe={observeTransit}
          hideInstruments={() => setClearView(true)}
          seek={(epoch) => {
            if (isExoplanet(target)) placeTransit(target, epoch);
          }}
        />
      )}
      {target === 'saturn' && !orbit && (
        <div className="exo-instruments ring-instruments" role="group" aria-label="Exploration des anneaux">
          <label>
            Point de vue{' '}
            <select
              aria-label="Point de vue des anneaux"
              value=""
              onChange={(e) => {
                stop();
                if(saturnStop){setSaturnStop(null);pilotAddress('anneaux',day);}
                publish(launchPilot(ringVisit(world, e.target.value as RingStop), system.bodies));
                view.current?.focus({ preventScroll: true });
              }}
            >
              <option value="" disabled>
                Se placer…
              </option>
              {Object.entries(ringStops).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          {!ringRun ? (
            <button type="button" onClick={startRingOrbit}>
              Faire le tour des anneaux
            </button>
          ) : (
            <>
              <button
                type="button"
                aria-pressed={ringPlaying}
                onClick={() => {
                  if (ringRun.seconds >= enckeOrbit.period) placeOnRingOrbit(ringRun, 0);
                  setRingPlaying(!ringPlaying);
                }}
              >
                {ringPlaying ? 'Mettre le survol en pause' : 'Poursuivre le survol'}
              </button>
              <label>
                Temps de vol · {(ringRun.seconds / 3600).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} h
                <input
                  type="range"
                  aria-label="Temps sur l’orbite d’Encke"
                  min={0}
                  max={enckeOrbit.period}
                  step="any"
                  value={ringRun.seconds}
                  onChange={(e) => {
                    setRingPlaying(false);
                    placeOnRingOrbit(ringRun, Number(e.target.value));
                  }}
                />
              </label>
              <output>
                {enckeOrbit.speed.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} km par seconde. Le temps passe 900 fois plus vite.
              </output>
            </>
          )}
          {ringLocation && (
            <output data-ring-height={ringLocation.height}>
              {kmFormat(Math.abs(ringLocation.height))} km {ringLocation.height < 0 ? 'au sud' : 'au nord'} des
              anneaux
            </output>
          )}
          {sight && (
            <output data-ring-radius={sight.radius} data-ring-transmission={sight.transmission}>
              Dans le viseur, à {kmFormat(sight.radius)} km du centre de Saturne :{' '}
              {Math.round(100 * sight.transmission)} % de la lumière ultraviolette passe à travers l’anneau
            </output>
          )}
          {ringRun && (
            <small>
              La division d’Encke est un espace presque vide entre deux parties d’un anneau. Ton orbite simulée
              traverse les anneaux deux fois par tour. Le calcul tient compte de la masse de Saturne et de sa
              forme aplatie.
            </small>
          )}
          <small>
            La sonde Cassini a observé l’étoile Alpha Arae à travers les anneaux, en ultraviolet. L’ordinateur
            utilise cette mesure pour simuler leur aspect tout autour de Saturne.{' '}
            <a href={saturnRingSource} target="_blank" rel="noreferrer">
              Profil UVIS · NASA PDS
            </a>
          </small>
        </div>
      )}
      {isDustId(target) && !orbit && (
        <div className="exo-instruments dust-instruments" role="group" aria-label="Poussière interstellaire">
          <label>
            Point de vue{' '}
            <select
              aria-label="Point de vue du nuage"
              value=""
              onChange={(e) => {
                const preset = e.target.value as DustView;
                stop();
                publish(launchPilot(cloudView(target, preset), system.bodies));
                view.current?.focus({ preventScroll: true });
              }}
            >
              <option value="" disabled>
                Se placer…
              </option>
              <option value="face">Devant le nuage</option>
              <option value="side">Vue de profil</option>
              <option value="inside">Au cœur du nuage</option>
              <option value="sun">Depuis le Soleil</option>
            </select>
          </label>
          <label>
            Observation{' '}
            <select
              aria-label="Observation de la poussière"
              value={dustMode}
              onChange={(e) => setDustMode(e.target.value as DustMode)}
            >
              <option value="optical">Lumière visible</option>
              <option value="column">Épaisseur de poussière</option>
            </select>
          </label>
          {column && (
            <label>
              Jusqu’à {Math.round(depth * lyPerPc).toLocaleString('fr-FR')} années-lumière{' '}
              <input
                aria-label="Distance jusqu’où compter la poussière"
                type="range"
                min={10}
                max={dust?.outer ? 1240 : 700}
                step={5}
                value={depth}
                onChange={(e) => setDepth(Number(e.target.value))}
              />
            </label>
          )}
          {transmission !== null && (
            <output data-transmission={transmission}>
              Dans le viseur : {Math.round(100 * transmission)} % de la lumière traverse la poussière
            </output>
          )}
          {localDust && dust && !dust.outer && <button type="button" onClick={()=>retryDust(n=>n+1)}>Charger la carte étendue</button>}
          {localDust && !dust && (
            <span role="status">
              {dustError ? (
                <button onClick={() => retryDust((n) => n + 1)}>Recharger la carte 3D</button>
              ) : (
                'Chargement de la carte 3D…'
              )}
            </span>
          )}
          <small>
            {column
              ? 'Plus l’image est claire, plus la poussière arrête la lumière jusqu’à la distance choisie.'
              : 'La quantité de poussière vient des observations. La lumière renvoyée par les grains est simulée.'}{' '}
            <a href="https://doi.org/10.5281/zenodo.3993082" target="_blank" rel="noreferrer">
              Leike et al. · CC BY 4.0
            </a>{dust?.outer && <> · <a href="https://doi.org/10.5281/zenodo.10658339" target="_blank" rel="noreferrer">Edenhofer et al. · CC BY 4.0</a></>}
          </small>
        </div>
      )}
      {target === 'crab' && !orbit && (
        <div className="exo-instruments crab-spectrum" role="group" aria-label="Observation du Crabe en vol">
          <CrabSpectrum band={crabBand} change={setCrabBand} />
          <small>Avance pour traverser le gaz. Pour freiner, appuie sur « Freiner » ou sur la touche Espace.</small>
        </div>
      )}
      <div className="pilot-console">
        <label>
          Destination
          <select value={target} onChange={(e) => select(e.target.value as PilotTarget)}>
            {group(
              'Système solaire',
              (id) =>
                !isDustId(id) &&
                id!=='moon' && !isUranianMoon(id) && id!=='triton' && !isMartianMoon(id) && !isSaturnMoon(id) && id !== 'pleiades' && id !== 'crab' && id !== s2Target && id !== sgrTarget &&
                !isSpacecraft(id) &&
                !isTrappist(id) &&
                !isProxima(id) &&
                !isGaiaId(id) &&
                !hipTarget(id) &&
                !isMoon(id) &&
                !isStar(id) &&
                !isGalaxy(id),
            )}
            {group('Nuages interstellaires', isDustId)}
            {group('Satellite de la Terre', id=>id==='moon')}
            {group('Lunes de Jupiter', isMoon)}
            {group('Lunes de Mars', isMartianMoon)}
            {group('Lunes de Saturne', isSaturnMoon)}
            {group('Lunes d’Uranus', isUranianMoon)}
            {group('Lunes de Neptune', id=>id==='triton')}
            {group('Sondes spatiales', isSpacecraft)}
            {group('Centre de la Voie lactée',id=>id===sgrTarget || id===s2Target)}
            {group('Amas d’étoiles', id => id === 'pleiades')}
            {group('Nébuleuses', (id) => id === 'crab')}
            {group('Étoiles proches', isStar)}
            {group('TRAPPIST-1 et ses planètes', isTrappist)}
            {group('Proxima Centauri et ses planètes', isProxima)}
            {starPoint && <option value={starPoint.id}>{starPoint.name}</option>}
            {group(
              'Galaxies',
              (id) =>
                !isSpacecraft(id) &&
                !isTrappist(id) &&
                !isProxima(id) &&
                !isGaiaId(id) &&
                !hipTarget(id) &&
                !isMoon(id) &&
                isGalaxy(id),
            )}
          </select>
        </label>
        <button type="button" onClick={aim}>
          <Crosshair size={16} /> Centrer la vue
        </button>
        <button type="button" aria-pressed={mode === 'guide'} onClick={() => drive('guide')}>
          {mode === 'guide' ? 'Arrêter l’approche' : 'Rejoindre'}
        </button>
        <label>
          Vitesse
          <select
            value={speed}
            onChange={(e) => {
              stop();
              setSpeed(e.target.value as SpeedRange);
            }}
          >
            {Object.entries(speedRanges).map(([id, range]) => (
              <option key={id} value={id}>
                {range.label}
              </option>
            ))}
          </select>
        </label>
        <button type="button" aria-pressed={mode === 'cruise'} onClick={() => drive('cruise')}>
          {mode === 'cruise' ? 'Arrêter d’avancer' : 'Avancer tout seul'}
        </button>
        <output className="pilot-speed" data-speed={norm3(manualPose.velocity)}>
          {ringRun
            ? enckeOrbit.speed.toLocaleString('fr-FR', { maximumFractionDigits: 1 }) + ' km'
            : pilotDistance(norm3(manualPose.velocity))}
          /s
        </output>
        {speed !== 'local' && (
          <small className="pilot-speed-note">
            Vitesses imaginaires : en vrai, rien ne voyage plus vite que la lumière (300 000 km/s).
          </small>
        )}
      </div>
      {gaiaMap && (
        <GaiaChart
          day={day}
          eye={snapshot.eye}
          previous={lastGaia.current}
          close={() => setGaiaMap(false)}
          fly={departGaia}
        />
      )}
      <div className="pilot-options">
        <button
          type="button"
          onClick={() => {
            stop();
            setPlaying(false);
            setGaiaMap(true);
          }}
        >
          Carte des étoiles en 3D
        </button>
        {!himalaya && target==='earth' && <button type="button" onClick={()=>visitHimalaya(14,'sud',8)}>Survoler l’Himalaya</button>}
        {target === 'earth' && (
          <button type="button" onClick={enterOrbit}>
            Entrer en orbite
          </button>
        )}
        <details
          ref={searchPanel}
          className="pilot-search"
          onToggle={(e) => {
            if (e.currentTarget.open && !catalogue) void acquireCatalogue();
          }}
        >
          <summary>Chercher une étoile</summary>
          <label>
            Nom de l’étoile ou numéro HIP (catalogue Hipparcos){' '}
            <input
              type="search"
              value={query}
              placeholder="Véga, Sirius…"
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          <ul>
            {matchProxima && (
              <li>
                <button
                  type="button"
                  onClick={() => {
                    visitProxima(proximaHost);
                    if (searchPanel.current) searchPanel.current.open = false;
                  }}
                >
                  <strong>Proxima Centauri</strong>
                  <span>Deux planètes · 4,25 années-lumière</span>
                </button>
              </li>
            )}
            {matchTrappist && (
              <li>
                <button
                  type="button"
                  onClick={() => {
                    visitExo(hostId);
                    if (searchPanel.current) searchPanel.current.open = false;
                  }}
                >
                  <strong>TRAPPIST-1</strong>
                  <span>Sept planètes · 40,54 années-lumière</span>
                </button>
              </li>
            )}
            {namedStops.map((id) => (
              <li key={id}>
                <button type="button" onClick={() => selectStar(id)}>
                  <strong>{stellarNeighbours[id].name}</strong>
                  <span>{pilotDistance(norm3(world[id].position))} du Soleil</span>
                </button>
              </li>
            ))}
            {results
              .filter((s) => !(matchProxima && s.hip === proximaHip))
              .map((s) => (
                <li key={s.hip}>
                  <button type="button" disabled={!s.inverseDistanceLy} onClick={() => selectStar(s)}>
                    <strong>{starLabel(s.hip)}</strong>
                    {starLabel(s.hip) !== 'HIP ' + s.hip && <span>HIP {s.hip}</span>}
                    <span>
                      {s.inverseDistanceLy
                        ? pilotDistance(auPerLightYear / s.inverseDistanceLy) + ' du Soleil'
                        : 'Distance inconnue'}
                    </span>
                  </button>
                </li>
              ))}
          </ul>
          {catalogueState === 'loading' && <p role="status">Chargement de la liste complète des étoiles…</p>}
          {catalogueState === 'unavailable' && (
            <p role="status">
              La liste complète ne s’est pas chargée. Tu peux déjà chercher les étoiles les plus brillantes.{' '}
              <button type="button" onClick={() => void acquireCatalogue()}>
                Charger la liste complète
              </button>
            </p>
          )}
          {!results.length &&
            !namedStops.length &&
            !matchTrappist &&
            !matchProxima &&
            catalogueState !== 'loading' && <p>Aucune étoile trouvée. Vérifie l’orthographe, ou essaie Véga ou Sirius.</p>}
        </details>
        <button
          type="button"
          onClick={() => {
            setClearView(true);
            view.current?.focus({ preventScroll: true });
          }}
        >
          Masquer les instruments
        </button>
        <details>
          <summary>Comment piloter ?</summary>
          <p>
            Fais glisser le ciel pour regarder autour de toi. Les neuf petits boutons posés sur le ciel déplacent
            le vaisseau. Garde le doigt dessus pour continuer.
          </p>
          <ul>
            <li>En haut : incliner à gauche, avancer, incliner à droite.</li>
            <li>Au milieu : glisser à gauche, freiner, glisser à droite.</li>
            <li>En bas : monter, reculer, descendre.</li>
          </ul>
          <p>
            Avec un clavier, les flèches font tourner la vue. Z ou W fait avancer, S fait reculer. Q ou A déplace le
            vaisseau vers la gauche, D vers la droite. R le fait monter, F le fait descendre. X et C l’inclinent.
            Espace freine.
          </p>
          <p>
            « Centrer la vue » tourne le vaisseau vers la destination choisie. « Rejoindre » t’y emmène. « Avancer
            tout seul » fait avancer le vaisseau là où tu regardes, sans garder le doigt sur un bouton. « Vitesse »
            règle sa rapidité.
            « Pose longue » fait apparaître les étoiles faibles, comme un appareil photo qui reste ouvert plus
            longtemps.
          </p>
          <p>
            Dans les distances, « UA » et « année-lumière » sont des unités. 1 UA est la distance moyenne entre la
            Terre et le Soleil, environ 150 millions de km. 1 année-lumière est le chemin que la lumière parcourt
            en un an. « UTC » est l’heure commune à toute la planète. En France, ajoute 1 heure en hiver et 2
            heures en été.
          </p>
        </details>
        <button
          type="button"
          onClick={() => {
            const point = markPilot(ship.current, day, target, speed);
            if (target === 'iapetus' && iapetusRoute?.view==='ridge') point.ridgeLongitude = iapetusRoute.position;
            if (target === 'iapetus' && iapetusRoute?.view==='boundary'){
              point.iapetusCrossingKm=iapetusRoute.position;
              point.iapetusHeightKm=iapetusRoute.heightKm;
            }
            if(target==='saturn'){point.saturnBand=saturnBand;if(saturnStop)point.saturnView=saturnStop;}
            if(target==='neptune' && neptuneVisit)point.neptune=neptuneVisit;
            if(target==='triton' || target==='neptune')point.neptuneBand=neptuneBand;
            if(target==='io')point.io=ioVisit;
            if(isImpactMoon(target))point.impact=impactVisit;
            if(target==='europa')point.europa=europaVisit;
            if(target==='moon')point.lunar=lunarVisit;
            if(target==='triton')point.triton=tritonVisit;
            if(target==='enceladus')point.ice=iceVisit;
            if(target==='titan')point.titan=titanVisit;
            if(isInnerIce(target))point.innerIce=innerVisit;
            if(target==='dione' && dioneVisit)point.dione=dioneVisit;
            if(target==='rhea')point.rhea=rheaVisit;
            if(isMartianMoon(target))point.moon=moonVisit;
            if (target === 'venus') { point.venusBand=venusBand; if (venusVisit) point.venus=venusVisit; }
            if(mercuryVisit && target==='mercury')point.mercury=mercuryVisit;
            if(marsVisit && target==='mars')point.mars=marsVisit;
            if(weather && target==='jupiter')point.weather=weather;
            if(target==='pleiades')point.clusterDust=clusterDust;
            if(s2Trip && target===s2Target)point.s2=s2Trip;
            if(target===sgrTarget)point.nucleus={plasma,bending,flare,seconds:nuclearTime};
            if(himalaya)point.himalaya={...himalaya,clouds:mountainClouds};
            if (crossing && target === 'milky-way') point.diskBearing = bearing;
            if (isProxima(target)) point.proxima = { view: proximaMode, limbElevation, gaia: !!gaia };
            saveMark(point);
            announce('Point enregistré. Pour y revenir, appuie sur « Retrouver mon point ».');
          }}
        >
          <Bookmark size={14} /> Enregistrer ce point
        </button>
        {mark && (
          <button type="button" onClick={recall}>
            Retrouver mon point
          </button>
        )}
        <label>
          Zoom{' '}
          <select aria-label="Zoom"
            value={snapshot.focalScale ?? 1}
            onChange={(e) => publish({ ...ship.current, focalScale: Number(e.target.value) })}
          >
            {[...new Set([1, 3, 8, snapshot.focalScale ?? 1])]
              .sort((a, b) => a - b)
              .map((z) => (
                <option key={z} value={z}>
                  {z} ×
                </option>
              ))}
          </select>
        </label>
        <button type="button" aria-pressed={longExposure} onClick={() => setLongExposure((v) => !v)}>
          Pose longue
        </button>
        {!isDustId(target) &&
          target!=='moon' && !isUranianMoon(target) && target!=='triton' && !isMartianMoon(target) && !isSaturnMoon(target) && target !== 'pleiades' && target !== 'crab' && target !== s2Target && target !== sgrTarget &&
          !isGaiaId(target) &&
          !hipTarget(target) &&
          !isTrappist(target) &&
          !isProxima(target) &&
          !isSpacecraft(target) && (
            <button type="button" onClick={() => onObserve(target, day)}>
              Observer {named(body.name)} sans piloter
            </button>
          )}
        {gaiaStar && (
          <small>
            Le vol s’arrête à 0,1 année-lumière de l’étoile. Son éclat est estimé d’après les mesures du
            satellite Gaia.
          </small>
        )}
        {selectedStar && (
          <small>
            Le vol s’arrête à 0,1 année-lumière de l’étoile.{' '}
            <a href="https://cdsarc.cds.unistra.fr/viz-bin/cat/I/239">Hipparcos</a> ·{' '}
            <a href="https://exopla.net/star-names/modern-iau-star-names/">Noms officiels des étoiles</a>
          </small>
        )}
      </div>
      <p role="status" className="pilot-status">
        {message}
      </p>
    </dialog>
  );
}

function RheaTrackReading({distance}:{distance:number}) {
  const [field,setField]=useState(()=>getSolarSlopes('rhea')?.waterBand);
  useEffect(()=>{
    const unsubscribe=observeSolarSlopes('rhea',survey=>setField(survey.waterBand));
    setField(getSolarSlopes('rhea')?.waterBand);
    return unsubscribe;
  },[]);
  if(!field)return <span>Chargement des mesures…</span>;
  const value=rheaAbsorption(field,inktomiTrack(distance));
  return <span> {value===null?'Aucune mesure ici.':`À ${distance} km du cratère, la glace absorbe environ ${Math.round(100*value)} % de cette lumière.`}</span>;
}

function MercurySpectrum({world,day,pose}:{world:ReturnType<typeof flightWorld>;day:number;pose:Parameters<typeof mercuryFootprint>[2]}) {
  const [survey,setSurvey]=useState(()=>getSolarSlopes('mercury'));
  useEffect(()=>{
    const stop=observeSolarSlopes('mercury',setSurvey);
    setSurvey(getSolarSlopes('mercury'));
    return stop;
  },[]);
  const point=survey?.shape ? mercuryFootprint(world,day,pose,survey.shape) : null;
  const values=point && survey?.mdisSpectrum ? mdisReading(survey.mdisSpectrum,point.longitude,point.latitude) : null;
  const degrees=(n:number)=>Math.abs(n).toLocaleString('fr-FR',{maximumFractionDigits:1});
  return <details><summary>Quelle lumière renvoie le sol visé ?</summary>
    {point && <p>{degrees(point.latitude)}° {point.latitude<0?'S':'N'} · {degrees(point.longitude)}° {point.longitude<0?'O':'E'}</p>}
    {values ? <><p>Chaque ligne est un filtre de couleur, du bleu (430) au rouge très sombre (750). Ces nombres sont des longueurs d’onde, en nanomètres (nm). Plus le résultat est élevé, plus le sol est clair dans cette couleur. Les mesures sont corrigées comme si le Soleil éclairait toujours sous le même angle.</p>
      <table><caption>Clarté du sol mesurée par la sonde MESSENGER (de 0 à 1)</caption><tbody>
        {mdisFilters.map((nm,i)=><tr key={nm}><th scope="row">{nm} nm</th><td>{values[i].toLocaleString('fr-FR',{minimumFractionDigits:3,maximumFractionDigits:3})}</td></tr>)}
      </tbody></table></> : <p>{survey ? point?'Aucune mesure à cet endroit.':'Le viseur pointe vers le ciel.' : 'Chargement des mesures…'}</p>}
    <a href="https://doi.org/10.17189/1520178" target="_blank" rel="noreferrer">Relevé multispectral · NASA PDS</a>
  </details>;
}

function MarsAlbedoReading({offset,day}:{offset:Vec3;day:number}) {
  const [field,setField]=useState(()=>getSolarSlopes('mars')?.tesAlbedo);
  useEffect(()=>{
    const stop=observeSolarSlopes('mars',s=>setField(s.tesAlbedo));
    setField(getSolarSlopes('mars')?.tesAlbedo);
    return stop;
  },[]);
  const unit=normalize3(offset), axes=planetAxes('mars',day);
  const longitude=Math.atan2(dot3(unit,axes.east),dot3(unit,axes.zero))*180/Math.PI;
  const latitude=Math.asin(Math.max(-1,Math.min(1,dot3(unit,axes.north))))*180/Math.PI;
  const degrees=(n:number)=>Math.abs(n).toLocaleString('fr-FR',{maximumFractionDigits:1});
  const albedo=field ? marsAlbedo(field,longitude,latitude) : null;
  return <p>Syrtis Major est un plateau volcanique sombre. Isidis est un immense bassin creusé par un choc venu de l’espace. Juste sous ton vaisseau : {degrees(latitude)}° {latitude<0?'S':'N'}, {degrees(longitude)}° {longitude<0?'O':'E'}
    {albedo!==null ? <>. Le sol renvoie environ {Math.round(100*albedo)} % de la lumière du Soleil.</> : field ? '. La clarté du sol n’a pas été mesurée ici.' : '.'}</p>;
}

function IapetusReading({km}:{km:number}) {
  const [material,setMaterial]=useState(()=>getSolarSlopes('iapetus')?.colour);
  useEffect(()=>{
    const stop=observeSolarSlopes('iapetus',s=>setMaterial(s.colour));
    setMaterial(getSolarSlopes('iapetus')?.colour);
    return stop;
  },[]);
  if(!material)return null;
  const point=iapetusCrossing(km), pixel=new Float32Array(3);
  sampleMaterial(material,...point,pixel);
  const longitude=Math.atan2(point[1],point[0])*180/Math.PI;
  return <p>Tu es sur l’équateur, à {longitude.toLocaleString('fr-FR',{maximumFractionDigits:1})}° est. Ici, le sol renvoie environ {Math.round(100*(pixel[1]/255)**2.2)} % de la lumière verte.</p>;
}
