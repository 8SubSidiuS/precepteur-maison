'use client';

import {isInnerIce,type IceBand} from '@/engines/cosmos/renderer/innerIceHeat';
import type {SaturnBand} from '@/engines/cosmos/renderer/saturnWeather';
import type {NeptuneBand} from '@/engines/cosmos/renderer/neptuneWeather';
import {uranianMoons} from '@/engines/cosmos/renderer/uranianMoons';
import {isUranianMoon,uranianNames} from '@/engines/cosmos/renderer/uranianSites';
import {lunarState} from '@/engines/cosmos/renderer/lunarFlight';
import {tritonState} from '@/engines/cosmos/renderer/triton';
import type {TitanBand} from '@/engines/cosmos/renderer/titanHaze';
import { venusCloudHeightKm, type VenusBand } from '@/engines/cosmos/renderer/venusClouds';
import { AU_METERS } from '@/engines/cosmos/physics/constants';
import { marsShine, jupiterShine, saturnMoonShine, uranusMoonShine, neptuneMoonShine } from '@/engines/cosmos/renderer/marsShine';
import { isMartianMoon, martianSites } from '@/engines/cosmos/renderer/martianSites';
import { martianMoons } from '@/engines/cosmos/renderer/martianMoons';
import { deLabel } from '@/ui/text';
import { named } from './FlightMap';
import { Fragment, useEffect,useLayoutEffect, useMemo, useRef, useState } from 'react';
import { orbitalSkyGain } from '@/engines/cosmos/renderer/orbitalExposure';
import { catalogueMagnitude, stellarExposure, angularSkyWeight, brightSkyHorizonLy, faintSkyHorizonLy } from '@/engines/cosmos/renderer/flightPhotometry';
import type { FlightStar } from '@/engines/cosmos/renderer/flightStarIndex';
import { eclipticDisc, surfaceDepth, tangentProjection, visibleSphere } from '@/engines/cosmos/renderer/discProjection';
import { galilean, isMoon, type MoonId } from '@/engines/cosmos/physics/galilean';
import { moonFrame, moonTracks, type JovianMoon } from '@/engines/cosmos/renderer/jovianSystem';
import { companionLight } from '@/engines/cosmos/renderer/horizonsFlight';
import { isPlutoBody, plutoRadii } from '@/engines/cosmos/physics/plutoSystem';
import { directLight, flightBlocker } from '@/engines/cosmos/renderer/flightShadow';
import { isStar, starStops, stellarNeighbours } from '@/engines/cosmos/physics/stellarNeighbours';
import type { FibrePath } from '@/engines/cosmos/renderer/dustFibres';
import { atlasApparentFlux, hipparcosStars, observeCatalogueStar, stellarPoint, sunlightAtDistanceAu } from '@/engines/cosmos/galaxies/atlas-stars';
import { stellarColour } from '@/engines/cosmos/renderer/stellarDisc';
import { isPlanetId } from '@/engines/cosmos/labs/planets';
import {saturnMoons} from '@/engines/cosmos/renderer/saturnMoons';
import {isSaturnMoon,saturnMoonName} from '@/engines/cosmos/renderer/saturnSites';
import {getSolarSlopes,loadSolarSlopes,isTerrainBody} from '@/engines/cosmos/renderer/solarTerrain';
import {intersectShape} from '@/engines/cosmos/renderer/radialShape';
import { EnceladusJets } from './EnceladusJets';
import {S2Sky} from './S2Sky';
import {solarDiscPixels,solarLensPixels} from '@/engines/cosmos/renderer/solarDetail';
import {clusterEye, pleiadesWaypoint, toClusterAxes} from '@/engines/cosmos/renderer/pleiadesFlight';
import {clusterParallax, pleiadesField} from '@/engines/cosmos/renderer/pleiadesStars';
import { Raster, type DiscCache } from './FlightRasterCanvas';
import { systemSkyTransmission } from '@/engines/cosmos/renderer/trappistSystem';
import type { SpacecraftBody } from '@/engines/cosmos/physics/webb';
import {visibleProbe} from '@/engines/cosmos/renderer/voyagerView';
import {VoyagerSky} from './VoyagerSky';
import {ProximaSky,type ProximaLayer, TrappistSky, type TrappistLayer } from './TrappistSky';
import { add3, cross3, dot3, norm3, normalize3, scale3, sub3 } from '@/engines/cosmos/physics/ephemeris';
import {
  bodyFrame,
  planetPole, terrestrialAxes,
  flightCamera,
  flightRuler,
  solarStops,
  galaxyStops,
  isGalaxy,
  flightNames,
  auPerLightYear,
  solarAppearance, solarLimb,
  equatorialToFlight,
  earthCoordinates,
  type FlightBody,
  terrestrialView,
  type CameraPose,
  type ObserverPose,
  type FlightCamera,
  type FlightWorld,
} from '@/engines/cosmos/renderer/planetFlight';
import { cygnusNursery } from '@/engines/cosmos/renderer/measuredNurseries';
import {crabSurveyHeader,type CrabBand} from '@/engines/cosmos/renderer/crabSurvey';
import {flightAsset} from '@/engines/cosmos/renderer/flightAsset';
import { crabNebula } from '@/engines/cosmos/renderer/crabNebula';
import { apparentExtent, discExtent, paintFlightDisc, type DiscRequest } from '@/engines/cosmos/renderer/flightDisc';
import { withinReliefFlight } from '@/engines/cosmos/renderer/earthRelief';
import { s2RegionAu } from '@/engines/cosmos/renderer/s2Flight';
import { horizonAu } from '@/engines/cosmos/physics/schwarzschild';
import { nuclearEye } from '@/engines/cosmos/renderer/sgrFlight';
import type { NuclearView } from '@/engines/cosmos/renderer/blackHole';
import { earthFlightLens } from '@/engines/cosmos/renderer/earthFlightLens';
import { AIRGLOW_TOP_KM } from '@/engines/cosmos/physics/earthAirglow';
import { RADIUS_KM } from '@/engines/cosmos/physics/earthAtmosphere';
import { EARTH_DISC_RADIUS } from '@/engines/cosmos/renderer/earthDisc';
import type { Vec3 } from '@/engines/cosmos/types';
import { acquireDust, auPerPc, dustEye, extinctionRGB, starDustGain, type DustMap, type DustMode } from '@/engines/cosmos/renderer/localDust';
import {hipparcosRow} from '@/engines/cosmos/renderer/flightStarIndex';
import {proximaHip} from '@/engines/cosmos/physics/proxima';
import { CatalogueSky } from './CatalogueSky';
import { EarthDisc } from '../EarthDisc';

// A moon only a few pixels across still has a resolved phase and eclipse.
// Rasterize this tiny disc locally without allocating a worker, a GL context
// or a global geological field for details that are smaller than a pixel.
function DistantMoon({request}: {request:DiscRequest}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(()=>{
    const ctx=canvas.current?.getContext('2d');
    if (!ctx) return;
    const size=32;
    ctx.putImageData(new ImageData(paintFlightDisc({...request,size,unresolvedSurface:true}),size,size),0,0);
  },[request]);
  return <canvas ref={canvas} width={32} height={32} data-painted="true" aria-hidden="true"/>;
}

const stopsByHip = new Map(
  starStops.flatMap((id) => {
    const hip = stellarNeighbours[id].hip;
    return hip === null ? [] : [[Number(hip), id] as const];
  }),
);
const stars = hipparcosStars.map((s) => ({
  hip: s.hip, stop: stopsByHip.get(s.hip),
  direction: equatorialToFlight(s.direction),
  inverseDistanceLy: clusterParallax(s.hip,s.inverseDistanceLy),
  flux: s.flux,
  color: stopsByHip.has(s.hip)
    ? stellarColour(stellarNeighbours[stopsByHip.get(s.hip)!].temperatureK)
    : s.color,
}));
const whiteDwarf = {
  hip: 0, stop: 'sirius-b' as const,
  direction: [0, 0, 0] as Vec3,
  inverseDistanceLy: 1 / 8.61,
  flux: atlasApparentFlux(8.44),
  color: stellarColour(stellarNeighbours['sirius-b'].temperatureK),
};
const flightLights = [...stars, whiteDwarf];
const clusterLights = [...flightLights,...pleiadesField()];
function paintSky(
  canvas: HTMLCanvasElement,
  w: number,
  h: number,
  camera: FlightCamera,
  world: FlightWorld,
  departure: FlightBody | null,
  target: FlightBody,
  range: number,
  longExposure: boolean,
  exposure: number,
  tracks: Vec3[][],
  guides: boolean,
  selectedStar?: FlightStar,
  dust?: DustMap,
  replacedBright?: ReadonlySet<number>,
) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const eyeLy = scale3(camera.eye, 1 / auPerLightYear);
  const solarDistance = norm3(eyeLy),
    localLight = angularSkyWeight(solarDistance);
  const observer = dust ? dustEye(camera.eye) : undefined;
  // The most distant supplemental source is 13.41 pc from Alcyone. Avoid
  // projecting the cluster and tracing its dust when it is behind the observer.
  const visibleLights=visibleSphere(camera,sub3(pleiadesWaypoint.position,camera.eye),14*auPerPc,w,h)?clusterLights:flightLights;
  const lights =
    selectedStar && selectedStar.row >= 0
      ? [...visibleLights, { ...selectedStar, stop: undefined, color: selectedStar.color }]
      : visibleLights;
  if (solarDistance < brightSkyHorizonLy)
    for (const s of lights) {
      if (!('row' in s) && !s.stop && replacedBright?.has(s.hip)) continue;
      if (!s.inverseDistanceLy && !localLight) continue;
      ctx.globalAlpha = s.inverseDistanceLy ? 1 : localLight;
      const body = s.stop ? world[s.stop] : null;
      const relative = body ? sub3(body.position, camera.eye) : null;
      const distance = relative ? norm3(relative) : 0;
      if (body && camera.focal * body.radius > 2.5 * distance) continue;
      const observed =
        body && relative && distance > 0
          ? { sightline: relative, flux: s.flux * (norm3(body.position) / distance) ** 2 }
          : observeCatalogueStar(s, eyeLy);
      if (!observed) continue;
      const p = camera.project(observed.sightline);
      if (!p || p.x < 0 || p.x > w || p.y < 0 || p.y > h) continue;
      const gain =
        dust && observer
          ? starDustGain(
              dust,
              observer,
              body ? normalize3(body.position) : s.direction,
              body ? auPerLightYear / norm3(body.position) : (s.inverseDistanceLy ?? 0),
            )
          : 1;
      const flux = observed.flux * gain ** extinctionRGB[1] * exposure;
      if (flux < 10 ** (-0.4 * (longExposure ? 11.5 : 7.9))) continue;
      const { radius, opacity } = stellarPoint(flux * (longExposure ? 5 : 1));
      const color = s.color
        .map((v, c) =>
          Math.round(230 * Math.min(1.1, v * gain ** (0.5 * (extinctionRGB[c] - extinctionRGB[1])))),
        )
        .join(',');
      // Scattered light in the virtual lens grows with received flux. At
      // interstellar distances the measured magnitude still sets each point.
      if (flux > 160) {
        const spread = Math.min(36, 2.4 * Math.log10(flux) ** 1.45);
        const glow = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, spread);
        glow.addColorStop(0, 'rgba(' + color + ',.95)');
        for (const r of [0.04, 0.08, 0.14, 0.22, 0.34, 0.5, 0.7, 0.86]) {
          const intensity = (1 - r * r) ** 2 / (1 + 48 * r * r) ** 1.55;
          glow.addColorStop(r, 'rgba(' + color + ',' + intensity + ')');
        }
        glow.addColorStop(1, 'rgba(' + color + ',0)');
        ctx.fillStyle = glow;
        ctx.fillRect(p.x - spread, p.y - spread, 2 * spread, 2 * spread);
      }
      ctx.fillStyle = 'rgba(' + color + ',' + opacity + ')';
      ctx.beginPath();
      ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
      ctx.fill();
      if (radius > 1.52) {
        ctx.fillStyle = 'rgba(' + color + ',.24)';
        ctx.fillRect(p.x - 0.45, p.y - 3.6, 0.9, 7.2);
        ctx.fillRect(p.x - 3.6, p.y - 0.45, 7.2, 0.9);
      }
    }
  ctx.globalAlpha = 1;
  if (guides && (departure || range > 0.02) && range < 1200 && norm3(camera.eye) < 2000) {
    const opacity = Math.min(1, range / Math.max(0.15, norm3(world[target].position) * 0.2));
    if (opacity > 0.02) {
      ctx.save();
      for (const id of solarStops) {
        if (id === 'sun') continue;
        const active = id === target || id === departure;
        ctx.strokeStyle = id === target ? '#efbd79' : id === departure ? '#8fd3db' : '#8c97aa';
        ctx.globalAlpha = opacity * (active ? 0.74 : 0.32);
        ctx.lineWidth = active ? 1.25 : 0.8;
        ctx.beginPath();
        let pen = false;
        for (const position of world[id].orbit) {
          const p = camera.body(position);
          if (!p || p.depth < range * 0.008) {
            pen = false;
            continue;
          }
          if (pen) ctx.lineTo(p.x, p.y);
          else ctx.moveTo(p.x, p.y);
          pen = true;
        }
        ctx.stroke();
      }
      ctx.restore();
    }
  }
  if (tracks.length) {
    ctx.save();
    ctx.strokeStyle = 'rgba(145,186,206,.41)';
    ctx.lineWidth = 0.85;
    for (const track of tracks) {
      let pen = false;
      ctx.beginPath();
      for (const offset of track) {
        const p = camera.body(add3(world.jupiter.position, offset));
        if (!p) {
          pen = false;
          continue;
        }
        if (pen) ctx.lineTo(p.x, p.y);
        else ctx.moveTo(p.x, p.y);
        pen = true;
      }
      ctx.stroke();
    }
    ctx.restore();
  }

}
let surveyRequest:Promise<ArrayBuffer>|undefined;
function acquireCrab(){
  return surveyRequest??=flightAsset('/cosmos/models/crab-sitelle-v1.bin').then(bytes=>{
    crabSurveyHeader(bytes);
    return bytes;
  }).catch(error=>{surveyRequest=undefined;throw error;});
}
export function FlightSky({
  pose,
  world,
  day,
  target,
  depart,
  moving,
  immersive = false,
  tritonMinutes,tritonNightExposure=false,measuredMoonOnly=false,surveyOnlyIce,rheaAbsorption=false,iceBand='visible', saturnBand='visible', neptuneBand='visible', neptuneVortex, ringDetector, titanBand = 'visible', venusBand = 'visible', crabBand,markPulsar, dustMap: pilotDust, dustMode: pilotDustMode, dustDepth,
  moons, showMoonTracks, onMoon, trappist,proxima, probes, nucleus, s2, clusterDust=true, clearEarthSky=false, inspectionLight=false, ruler: reference, guides=true, selectedStar, gaiaSky,
  longExposure,
  inspectingDust,
  trackingFibre,
  southFibre,
  isolatedSouth,
  onFibrePath,
  visitCygnus,
  fly,
}: {
  pose: CameraPose | ObserverPose;
  world: FlightWorld;
  day: number;
  target: FlightBody;
  depart: FlightBody | null;
  moving: boolean;
  immersive?: boolean;
  moons: JovianMoon[];
  showMoonTracks: boolean;
  ruler?: {distance:number;name:string;id?:string;surfaceOnly?:boolean}|null;
  guides?:boolean;
  saturnBand?: SaturnBand;
  neptuneBand?:NeptuneBand;
  neptuneVortex?:1|3;
  ringDetector?: DiscRequest['ringDetector'];
  tritonMinutes?:number;
  tritonNightExposure?:boolean;
  iceBand?:IceBand;
  rheaAbsorption?:boolean;
  measuredMoonOnly?:boolean;
  surveyOnlyIce?: 'europa' | 'ganymede' | 'callisto';
  titanBand?: TitanBand;
  venusBand?: VenusBand;
  selectedStar?:FlightStar;
  gaiaSky?:{bytes:ArrayBuffer;hipRows:number;replacedBright:ReadonlySet<number>};
  trappist?:TrappistLayer;
  proxima?:ProximaLayer;
  probes?:SpacecraftBody[];
  inspectionLight?:boolean;
  clearEarthSky?:boolean;
  nucleus?:NuclearView;
  clusterDust?:boolean;
  s2?:{days:number;track:boolean};
  onMoon: (id: MoonId) => void;
  markPulsar: boolean;
  crabBand?:CrabBand;
  dustMap?:DustMap; dustMode?:DustMode; dustDepth?:number;
  longExposure: boolean;
  inspectingDust: boolean;
  trackingFibre: boolean;
  southFibre?: number;
  isolatedSouth?: boolean;
  onFibrePath?: (path: FibrePath) => void;
  visitCygnus?: () => void;
  fly: (id: FlightBody) => void;
}) {
  const field = useRef<HTMLDivElement>(null),
    skyCanvas = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ w: 800, h: 430 });
  useLayoutEffect(() => {
    const el = field.current;
    if (!el) return;
    const measure = () => {
      if (el.clientWidth && el.clientHeight) setSize({ w: el.clientWidth, h: el.clientHeight });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const { w, h } = size;
  const camera = useMemo(() => flightCamera(pose, w, h), [pose, w, h]);
  const [voyageDust, setVoyageDust] = useState<DustMap>();
  const measureVoyage = !('eye' in pose) && longExposure && norm3(camera.eye) < 1550 * auPerPc;
  useEffect(() => {
    if (!measureVoyage || voyageDust) return;
    let mounted = true;
    acquireDust().then(map => { if (mounted) setVoyageDust(map); }).catch(() => {});
    return () => { mounted = false; };
  }, [measureVoyage, voyageDust]);
  const dustMap = pilotDust ?? (measureVoyage ? voyageDust : undefined);
  const dustMode = pilotDustMode ?? (dustMap ? 'optical' : undefined);
  const m45Eye=clusterEye(camera.eye), clusterRange=norm3(m45Eye);
  const nearCrab=norm3(sub3(sub3(camera.eye,world['milky-way'].position),crabNebula.offset))<350*auPerLightYear;
  const [surveyBytes,setSurveyBytes]=useState<ArrayBuffer>(),[surveyError,setSurveyError]=useState(false),[surveyTry,retrySurvey]=useState(0);
  useEffect(()=>{
    if(!nearCrab || surveyBytes)return;
    let open=true;
    setSurveyError(false);
    acquireCrab().then(b=>{if(open)setSurveyBytes(b)}).catch(()=>{if(open)setSurveyError(true)});
    return ()=>{open=false;};
  },[nearCrab,surveyBytes,surveyTry]);
  const columnMap=dustMode==='column';
  const probe=!columnMap && probes && visibleProbe(camera,probes);
  const trackDay = showMoonTracks ? Math.floor(day) : null;
  const tracks = useMemo(() => trackDay === null ? [] : moonTracks(trackDay), [trackDay]);
  const nursery = visitCygnus ? camera.body(cygnusNursery.position) : null;
  const pulsar = markPulsar ? camera.body(add3(world['milky-way'].position, crabNebula.offset)) : null;
  const nearJupiter = norm3(sub3(camera.eye, world.jupiter.position)) < .3;
  const localMoons = nearJupiter ? moons : [];
  const nearSaturn = norm3(sub3(camera.eye,world.saturn.position)) < .3;
  const icyMoons = useMemo(() => nearSaturn ? saturnMoons(day) : [], [nearSaturn,day]);
  const nearMars = norm3(sub3(camera.eye,world.mars.position)) < .06;
  const marsMoons = useMemo(() => nearMars ? martianMoons(day) : [], [nearMars,day]);
  const nearNeptune=norm3(sub3(camera.eye,world.neptune.position))<.3;
  const neptuneMoons=useMemo(()=>nearNeptune?[tritonState(day)]:[],[nearNeptune,day]);
  const nearUranus=norm3(sub3(camera.eye,world.uranus.position))<.3;
  const uranusMoons=useMemo(()=>nearUranus?uranianMoons(day):[],[nearUranus,day]);
  const nearLunarOrbit = norm3(sub3(camera.eye,world.earth.position)) < .06;
  const earthMoons = useMemo(()=>nearLunarOrbit ? [lunarState(day)] : [],[nearLunarOrbit,day]);
  const satellites = [...earthMoons,...localMoons,...icyMoons,...marsMoons,...neptuneMoons,...uranusMoons];
  const free = 'eye' in pose;
  const parentDiscCache = useRef<DiscCache>({});
  const earthEye=sub3(camera.eye,world.earth.position);
  const nearEarth=free && norm3(earthEye)<4*world.earth.radius;
  const limb=nearEarth?solarLimb(camera,world,day):undefined;
  // Short photographic exposures for a lit Earth suppress unresolved stars
  // and diffuse galactic light. Restore the deep exposure on the night side.
  const sunlightAtEye = nearEarth ? dot3(normalize3(earthEye),normalize3(scale3(camera.eye,-1))) : -1;
  const daylight= Math.min(1, Math.max(0,(sunlightAtEye+.49)/.32));
  const marsEye=sub3(camera.eye,world.mars.position), marsRange=norm3(marsEye)/world.mars.radius;
  // Daylight scattered by dust reduces stellar contrast near the ground.
  // Fade with altitude so that an orbital observer retains the dark sky.
  const marsSun=free && marsRange<1.03 ? dot3(normalize3(marsEye),normalize3(scale3(camera.eye,-1))) : -1;
  const marsDay=Math.min(1,Math.max(0,(marsSun+.10)/.16))*Math.min(1,Math.max(0,(1.03-marsRange)/.016));
  const solarField = norm3(camera.eye) < 2e5;
  const skyGain = useMemo(() => {
    if (!solarField || longExposure || columnMap) return 1;
    const moonsAt = (parent: 'earth'|'mars'|'jupiter'|'saturn'|'uranus'|'neptune', group: typeof satellites) =>
      group.map(({id, offset, radius}) => ({id, radius, position: add3(world[parent].position, offset)}));
    return orbitalSkyGain(camera, w, h, [
      ...solarStops.map(id => ({id, radius: world[id].radius, position: world[id].position})),
      ...moonsAt('earth', earthMoons), ...moonsAt('mars', marsMoons), ...moonsAt('jupiter', nearJupiter ? moons : []),
      ...moonsAt('saturn', icyMoons), ...moonsAt('uranus', uranusMoons), ...moonsAt('neptune', neptuneMoons),
    ]);
  }, [solarField, longExposure, columnMap, camera, w, h, world, earthMoons, marsMoons, nearJupiter, moons, icyMoons, uranusMoons, neptuneMoons]);
  const distantExposure = longExposure ? 1 : (1-marsDay)*(1-daylight*daylight*(3-2*daylight)) *
    (trappist ? systemSkyTransmission(camera,trappist.bodies) : 1) * (proxima?systemSkyTransmission(camera,proxima.bodies):1);
  const deepExposure=longExposure?1:stellarExposure(world,camera.eye);
  const pointGain = skyGain * distantExposure * deepExposure;
  const magnitude = catalogueMagnitude(longExposure) + 2.5*Math.log10(skyGain);
  useLayoutEffect(() => {
    if (skyCanvas.current) paintSky(skyCanvas.current, w, h, camera, world, depart, target, pose.distance, longExposure, pointGain, tracks, guides,selectedStar,dustMap,gaiaSky?.replacedBright);
  }, [camera, world, w, h, depart, target, pose.distance, southFibre, longExposure, pointGain, tracks,guides,selectedStar,dustMap,dustMode,gaiaSky]);
  const scenes = [...solarStops, ...starStops, ...satellites.map(m => m.id)]
    .filter((id) => !southFibre && (isStar(id) || id === 'sun' || (pose.distance < 650 && norm3(camera.eye) < 1200)))
    .flatMap((id) => {
      const moon = satellites.find(m => m.id === id);
      const parent = world[id==='moon' ? 'earth' : isUranianMoon(id) ? 'uranus' : id==='triton' ? 'neptune' : isMartianMoon(id) ? 'mars' : isSaturnMoon(id) ? 'saturn' : 'jupiter'];
      const body = id==='moon' || isUranianMoon(id) || id==='triton' || isMoon(id) || isMartianMoon(id) || isSaturnMoon(id) ? { position: add3(parent.position, moon!.offset), radius: moon!.radius, flattening: moon && 'flattening' in moon ? moon.flattening : 1 } : id === 'venus' ? {...world.venus, radius: world.venus.radius + venusCloudHeightKm*1000/AU_METERS} : world[id],
        projection = camera.body(body.position);
      if (!free && !projection) return [];
      const toEye = sub3(camera.eye, body.position),
        d = norm3(toEye);
      const radius =
        (camera.focal * body.radius) /
        Math.sqrt(Math.max(body.radius * body.radius * 0.01, d * d - body.radius * body.radius));
      // A measured valley may lie below the reference sphere. Its horizon
      // is resolved by the terrain ray tracer in the camera frame.
      if (d <= body.radius && !(free && (isTerrainBody(id) || id==='neptune' || id==='saturn'))) {
        if(id!=='earth' || !free)return [];
        const lat=earthCoordinates(toEye,day).latitude*Math.PI/180;
        if(d*Math.sqrt(1+(1/world.earth.flattening**2-1)*Math.sin(lat)**2)<=body.radius)return [];
      }
      const distanceRadii = d / body.radius;
      // Without a worker a full-screen ring pass can dominate the input thread.
      // From a nearby moon keep the shaded disc in a pole-aligned tangent plane.
      // The exact perspective projection still follows every camera movement.
      // A displacement of 0.013 parent radii is less than half a texel
      // on the 160 px ring map. Keep one key per moon within this limit.
      const ringBackdrop = free && moving && id === 'saturn' && typeof Worker === 'undefined' &&
        distanceRadii > 3 && distanceRadii < 8
          ? icyMoons.find(m => norm3(sub3(toEye, m.offset)) < Math.min(3 * m.radius, 0.013 * body.radius))?.id
          : undefined;
      const extent =
        id === 'earth'
          ? 1 / EARTH_DISC_RADIUS
          : apparentExtent(id, distanceRadii, ringBackdrop ? Infinity : Math.hypot(w, h) / Math.max(1, radius));
      const diam = 2 * radius * extent;
      const physicalExtent = id === 'earth' ? 1 + AIRGLOW_TOP_KM / RADIUS_KM : extent;
      if (free) {
        const delta = scale3(toEye, -1);
        if ((id === 'saturn' || id === 'neptune') && distanceRadii < 8) {
          // A moon flyby often has the entire parent outside the lens. Test globe
          // and rings separately, including the outer sampling margin of Neptune.
          const outer = id === 'neptune' ? 2.75 : discExtent(id);
          if (!visibleSphere(camera, delta, body.radius * 1.1, w, h) &&
              !visibleSphere(camera, delta, body.radius * outer, w, h, planetPole(id, day))) return [];
        } else if (!visibleSphere(camera, delta, body.radius * (id === 'enceladus' ? 1.95 : physicalExtent), w, h)) return [];
      }
      if (!projection && radius<2.5) return [];
      const p=projection ?? {x:camera.cx,y:camera.cy,depth:dot3(toEye,camera.front)};
      if (!free && (p.x + diam / 2 < 0 || p.x - diam / 2 > w || p.y + diam / 2 < 0 || p.y - diam / 2 > h)) return [];
      return [{ id, moon, p, radius, diam, toEye, body, extent, distanceRadii, ringBackdrop }];
    })
    .sort((a, b) => b.p.depth - a.p.depth);
  const names: { id: FlightBody; p: { x: number; y: number } }[] = [];
  const distant =
    pose.distance > 400_000 * auPerLightYear || (depart !== null && pose.distance > 90_000 * auPerLightYear);
  const distantNames = distant
    ? galaxyStops.flatMap((id) => {
        const body = world[id],
          p = camera.body(body.position);
        return p && (camera.focal * body.radius) / p.depth < 38 ? [{ id, p, radius: 0 }] : [];
      })
    : [];

  if (guides && !columnMap && pose.distance > 0.02) {
    for (const body of [...scenes, ...distantNames].sort(
      (a, b) =>
        Number(b.id === target) - Number(a.id === target) || Number(b.id === depart) - Number(a.id === depart),
    )) {
      const { x, y } = body.p;
      if (
        body.id==='moon' || isUranianMoon(body.id) || body.id==='triton' || isMartianMoon(body.id) || isSaturnMoon(body.id) || isMoon(body.id) || (isStar(body.id) && (pose.distance < auPerLightYear * 0.15 || distant)) ||
        (body.id === 'sun' && norm3(camera.eye) > 180_000 * auPerLightYear) ||
        body.radius > 2.5 ||
        x < 10 ||
        x > w - 66 ||
        y < 20 ||
        y > h - 42
      )
        continue;
      if (names.some((other) => Math.abs(other.p.x - x) < 76 && Math.abs(other.p.y - y) < 31)) continue;
      names.push({ id: body.id, p: body.p });
    }
  }
  const nearbyShape = scenes.find(s => isTerrainBody(s.id) && s.distanceRadii<9)?.id;
  const [,refreshShape] = useState(0);
  useEffect(()=>{
    if(!isTerrainBody(nearbyShape) || getSolarSlopes(nearbyShape))return;
    let active=true;
    loadSolarSlopes(nearbyShape).then(()=>{if(active)refreshShape(n=>n+1);}).catch(()=>{});
    return ()=>{active=false;};
  },[nearbyShape]);
  let surface: {depth:number; name:string} | null = null;
  if (reference !== null) {
    for (const {id,body,toEye,distanceRadii,moon} of scenes) {
      if (distanceRadii > 9 || (reference?.id && reference.id !== id)) continue;
      const pole = moon?.north ?? (id === 'earth' ? terrestrialAxes(day).north : isPlanetId(id) || isPlutoBody(id) ? planetPole(id,day) : null);
      if (!pole) continue;
      const shape = isTerrainBody(id) && getSolarSlopes(id)?.shape;
      let depth:number|null;
      if (shape) {
        const frame = moon ? moonFrame(moon,toEye,camera) : bodyFrame(isPlutoBody(id) || id==='mercury' ? id : 'mars',toEye,camera,day);
        const eye=frame.local(scale3(toEye,1/body.radius)), ray=frame.local(camera.front);
        const hit=intersectShape(shape,...eye,...ray,0);
        depth=Number.isFinite(hit) ? -hit*body.radius : null;
      } else depth=surfaceDepth(toEye,camera.front,pole,body.radius,'flattening' in body ? body.flattening : 1);
      if (depth !== null && (!surface || depth < surface.depth))
        surface = {depth, name: id==='moon' ? 'Lune' : isUranianMoon(id) ? uranianNames[id] : id==='triton' ? 'Triton' : isMartianMoon(id) ? martianSites[id].name : isSaturnMoon(id) ? saturnMoonName(id) : isMoon(id) ? galilean[id].name : flightNames[id]};
    }
  }
  const ruler = flightRuler(surface?.depth ?? reference?.distance ?? pose.distance, camera.focal, w < 650 ? 76 : 108);
  const galaxyView = isGalaxy(target) || pose.distance > 5000 * auPerLightYear;
  const travelling = moving && depart !== null;
  // Keep the physical pixel footprint of a dust strand constant throughout an orbit.
  const movingOverview = moving && !inspectingDust;
  const skyScale = galaxyView
    ? Math.min(
        typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1,
        2,
        (travelling ? 640 : movingOverview ? 900 : 1620) / w,
        Math.sqrt((travelling ? 250_000 : movingOverview ? 380_000 : 1_250_000) / (w * h)),
      )
    : Math.min(1, (moving ? 380 : 1000) / w);
  const sky = {
    dustMode:dustMap ? dustMode : undefined, dustDepth, skyExposure:dustMap && longExposure ? 4 : skyGain,
    crabBand:nearCrab && surveyBytes?(crabBand??'optical'):undefined,
    southFibre,
    isolatedSouth,
    observing: moving ? null : target,
    requestFibrePath: !!onFibrePath,
    pixelRatio: skyScale,
    eye: camera.eye,
    right: camera.right,
    up: camera.up,
    front: camera.front,
    width: Math.max(1, Math.round(w * skyScale)),
    height: Math.max(1, Math.round(h * skyScale)),
    cx: camera.cx * skyScale,
    cy: camera.cy * skyScale,
    focal: camera.focal * skyScale,
  };
  const eyeStep = inspectingDust ? pose.distance / Math.max(w, h) : auPerLightYear * 0.05;
  const skyKey = [
    sky.observing, sky.dustMode, sky.dustDepth, sky.skyExposure,
    sky.crabBand,
    sky.southFibre,
    sky.isolatedSouth,
    sky.requestFibrePath,
    sky.width,
    sky.height,
    Math.round(sky.focal),
    ...sky.eye.map((v) => Math.round(v / eyeStep)),
    ...sky.front.map((v) => Math.round(v * 750)),
    ...sky.up.map((v) => Math.round(v * 750)),
  ].join('/');
  const dustScale=Math.min(1, Math.sqrt((moving?55000:185000)/(w*h)));
  const reflection = {
    width: Math.max(1,Math.round(w*dustScale)),height: Math.max(1,Math.round(h*dustScale)),
    eye:m45Eye, front:toClusterAxes(camera.front), right:toClusterAxes(camera.right), up:toClusterAxes(camera.up),
    cx:camera.cx*dustScale,cy:camera.cy*dustScale,focal:camera.focal*dustScale,
    observing:moving?null:target,reflection:(longExposure?5.2:2.3)*Math.max(0,Math.min(1,(45-clusterRange)/10)),
  };
  const reflectionKey=[reflection.width,reflection.height,reflection.focal,...reflection.eye,...reflection.front,...reflection.up,reflection.reflection,reflection.observing].join('/');
  const nuclearOffset = free ? nuclearEye(camera.eye) : null;
  const lensWeight = nuclearOffset ? Math.max(0,Math.min(1,(s2RegionAu-norm3(nuclearOffset)*horizonAu)/(s2RegionAu/3))) : 0;
  const nuclearView = nucleus ?? {plasma:true,seconds:0,bending:true};
  const lensKey = lensWeight ? [skyKey,sky.width,sky.height,sky.focal,...nuclearOffset!,
    ...sky.front,...sky.up,nuclearView.plasma,nuclearView.bending,nuclearView.flare ?? false,nuclearView.seconds].join('/') : '';
  return (
    <div className="flight-sky" ref={field} data-target={target} data-sky-exposure={skyGain} style={solarField ? {backgroundColor: 'black'} : undefined}>
      <div className="flight-background" style={{opacity:columnMap ? 1 : distantExposure*deepExposure}}>
      {lensWeight<1 && (columnMap || distantExposure>0) && <>
      <Raster dustMap={dustMap} crabBytes={nearCrab?surveyBytes:undefined} request={sky} signature={skyKey} className="flight-deep-sky" onFibrePath={onFibrePath} />
      {dustMode!=='column' && !southFibre && norm3(camera.eye) < faintSkyHorizonLy * auPerLightYear && <CatalogueSky catalogue={gaiaSky?.bytes} view={[camera, w, h, magnitude,selectedStar?.row,dustMap,proxima && gaiaSky?.hipRows!==0?hipparcosRow(proximaHip):undefined]} />}

      </>}
      </div>
      {clusterDust && clusterRange<45 && !columnMap && <Raster className="flight-deep-sky pleiades-reflection" request={reflection} signature={reflectionKey}/>}
      {lensWeight<1 && dustMode!=='column' && !southFibre && <canvas className="flight-stars" ref={skyCanvas} aria-hidden="true" />}
      {nearCrab && !surveyBytes && <div className="crab-load" role="status">{surveyError?
        <><span>Les vraies mesures ne se sont pas chargées. Tu vois une image simulée. </span><button type="button" onPointerDown={e=>e.stopPropagation()} onClick={()=>retrySurvey(n=>n+1)}>Réessayer</button></>:
        'Chargement des vraies mesures…'}</div>}
      {trackingFibre && (
        <span className="flight-fibre-sight" aria-hidden="true" style={{ left: camera.cx, top: camera.cy }} />
      )}
      {!columnMap && scenes.map(({ id, moon, p, radius, diam, toEye, body, extent, distanceRadii, ringBackdrop }) => {
        const sun = scale3(body.position, -1);
        const sunlight = normalize3(sun);
        const solarRadius = id === 'sun' ? 0 : Math.asin(world.sun.radius / norm3(sun));
        const satelliteFrame = moon ? moonFrame(moon,toEye,camera) : null;
        const parentId = id==='moon' ? 'earth' : isUranianMoon(id) ? 'uranus' : id==='triton' ? 'neptune' : isMartianMoon(id) ? 'mars' : isSaturnMoon(id) ? 'saturn' : 'jupiter';
        const reflectedLight = isUranianMoon(id) ? uranusMoonShine : (isInnerIce(id) || id==='dione' || id==='rhea' || id==='iapetus') ? saturnMoonShine : isMoon(id) ? jupiterShine : isMartianMoon(id) ? marsShine : undefined;
        let shine = moon && satelliteFrame && reflectedLight
          ? reflectedLight(satelliteFrame.local(scale3(moon.offset,-1)),world[parentId].radius,satelliteFrame.local(sunlight)) : undefined;
        if(id==='triton' && satelliteFrame && moon) shine=neptuneMoonShine(satelliteFrame.local(scale3(moon.offset,-1)),
          world.neptune.radius,satelliteFrame.local(sunlight),moon.radius,solarRadius);
        const incidentGain=isMartianMoon(id) ? 1.5 : id==='triton' && tritonNightExposure ? 256 : undefined;
        const parentShadow = moon && satelliteFrame && flightBlocker(
          satelliteFrame.local(scale3(moon.offset,-1/body.radius)), world[parentId].radius/body.radius,
          satelliteFrame.local(sunlight), satelliteFrame.local(planetPole(parentId,day)), world[parentId].flattening);
        if (radius < 2.5 && !(id === 'sun' && limb)) {
          if (isStar(id)) return null; // Its catalogue point already carries the correct flux.
          const lit = parentShadow ? directLight([parentShadow],satelliteFrame!.local(sunlight),solarRadius,0,0,0) : 1;
          const shade = moon ? Math.max(.035, lit * (.5 + .5 * dot3(normalize3(toEye),sunlight))) : 1;
          const point = id === 'sun' ? stellarPoint(sunlightAtDistanceAu(norm3(toEye))*skyGain*deepExposure) : null;
          return (
            <div
              key={id}
              data-moon={moon?.id}
              className={'flight-speck' + (depart && (id === target || id === depart) ? ' tracked' : '')}
              style={{ left: p.x, top: p.y, ...(moon && {opacity: shade, width: Math.max(.9, radius*2), height: Math.max(.9, radius*2)}), ...(point && {
                width: 2 * point.radius, height: 2 * point.radius, opacity: point.opacity,
              }) }}
            />
          );
        }
        const stellarFront = isStar(id) ? normalize3(toEye) : null;
        const stellarRight = stellarFront ? normalize3(cross3(camera.up, stellarFront)) : null;
        // When looking around from a Galilean moon, the parent can repeatedly
        // cross the viewport. Keep the cloud map independent of camera roll.
        const backdrop = ringBackdrop || (free && moving && id === 'jupiter' &&
          localMoons.some(m => norm3(sub3(toEye, m.offset)) < 3 * m.radius));
        const basis = ringBackdrop ? { up: planetPole('saturn', day), right: camera.right }
          : backdrop ? eclipticDisc : camera;
        const frame = satelliteFrame ?? (id === 'sun' || isStar(id) || id==='moon' || isUranianMoon(id) || id==='triton' || isMoon(id) || isMartianMoon(id) || isSaturnMoon(id) ? null :
          bodyFrame(id, toEye, basis, day, id === 'venus' ? 'clouds' : 'surface'));
        if (id === 'earth' && ((free && distanceRadii < 4) || diam>1.08*Math.max(w,h))) {
          const portrait = terrestrialView(toEye,sun,frame!,day,distanceRadii);
          const flight = earthFlightLens(camera,w,h,frame!.local,portrait.view.longitude,portrait.view.latitude);
          const sinLat = Math.sin(portrait.view.latitude * Math.PI/180);
          const localRadius = 1/Math.sqrt(1+(1/world.earth.flattening**2-1)*sinLat**2);
          const framing = {flight, clearSky:clearEarthSky && withinReliefFlight(portrait.view), aspect:w/h, centerY:0, span:(distanceRadii-localRadius)/flight.focal, exposure:1.5,nightExposure:(1-daylight)*(longExposure?2.8:1)};
          const resolution = immersive && !moving
            ? Math.round(solarLensPixels(w,h,window.devicePixelRatio||1,false,undefined,true)*Math.min(1,w/h))
            : Math.max(384, Math.round(Math.min(w * Math.min(2,window.devicePixelRatio||1),moving?1040:1800,Math.sqrt((moving?540_000:1_650_000)*w/h))));
          return <div key={id} className="flight-world world-earth earth-through-lens" data-world="earth">
            <EarthDisc {...portrait} framing={framing} moving={moving} resolution={resolution}/>
          </div>;
        }
        const jets = moon?.id==='enceladus' && radius >= 5 ? <EnceladusJets moving={moving} moon={moon} centre={body.position} camera={camera}
          w={w} h={h} blocker={parentShadow ?? null} solarRadius={solarRadius}/> : null;
        const casters = id==='uranus' ? uranusMoons : id==='neptune' ? neptuneMoons : id === 'mars' ? marsMoons : id === 'saturn' ? icyMoons : id === 'jupiter' ? localMoons : [];
        const blockers = casters.length ? casters.flatMap(m => {
          const b = flightBlocker(frame!.local(scale3(m.offset,1/body.radius)),m.radius/body.radius,frame!.local(sunlight));
          return b ? [b] : [];
        }) : parentShadow ? [parentShadow] : [];
        if ((id==='pluto' || id==='charon') && frame) {
          const companion=world[id==='pluto'?'charon':'pluto'];
          const offset = frame.local(sub3(companion.position,body.position));
          shine = companionLight(id, scale3(offset,plutoRadii[id]/body.radius), frame.local(sunlight), solarRadius);
          const eclipse=flightBlocker(scale3(offset,1/body.radius),companion.radius/body.radius,frame.local(sunlight));
          if(eclipse) blockers.push(eclipse);
        }
        const density = Math.min(2, typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1);
        const measuredOnly = id === surveyOnlyIce || ((id === 'moon' || isMartianMoon(id)) && measuredMoonOnly);
        if (!ringBackdrop && id !== 'earth' && id !== 'sun' && !isStar(id) && frame &&
            ((id==='neptune' && free && distanceRadii<8) || (id==='titan' && free && distanceRadii<4.6) || (isTerrainBody(id) && free && distanceRadii<3) || (id==='saturn' && free && distanceRadii<8) || diam>1.08*Math.max(w,h))) {
          const lens={eye:frame.local(scale3(toEye,1/body.radius)),halfWidth:w/(2*camera.focal),halfHeight:h/(2*camera.focal),
            shiftX:(w*.5-camera.cx)/camera.focal,shiftY:(camera.cy-h*.5)/camera.focal};
          const size=solarLensPixels(w,h,density,moving,undefined,immersive);
          const req:DiscRequest={id,measuredMoonOnly:measuredOnly,rheaAbsorption:id==='rhea' && rheaAbsorption,iceBand:isInnerIce(id)?iceBand:undefined,saturnBand:id==='saturn'?saturnBand:undefined,neptuneBand:id==='neptune'?neptuneBand:undefined,ringDetector:id==='neptune'?ringDetector:undefined,neptuneVortex:id==='neptune'?neptuneVortex:undefined,tritonMinutes:id==='triton'?tritonMinutes:undefined,titanBand:id==='titan'?titanBand:undefined,venusBand:id==='venus'?venusBand:undefined,lens,size,moving,shine,incidentGain,right:frame.local(camera.right),up:frame.local(camera.up),front:frame.local(camera.front),
            blockers,sunlight:frame.local(sunlight),epochDay:day,sunAngularRadius:solarRadius,flattening:'flattening' in body?body.flattening:1};
          const signature=[id,'lens',...(id==='rhea' && rheaAbsorption?['absorption']:[]),...(isInnerIce(id)?[iceBand]:[]),...(id==='saturn'?[saturnBand]:[]),...(id==='neptune'?[neptuneBand,...(ringDetector?['anneaux',ringDetector.survey,ringDetector.gain]:[]),...(neptuneVortex?['vortex',...(neptuneVortex===3?['contraste']:[])]:[])]:[]),...(id==='triton' && tritonNightExposure?['pose-nuit']:[]),...(id==='triton' && tritonMinutes!==undefined?['panache',tritonMinutes]:[]),...(id==='titan'?[titanBand]:[]),...(id==='venus'?[venusBand]:[]),size,day,moving?1:0,lens.halfWidth,lens.halfHeight,lens.shiftX,lens.shiftY,...lens.eye,...req.front,...req.up,...req.sunlight,...(req.measuredMoonOnly?['mesures']:[])].
            map(v=>typeof v==='number'?Math.round(v*1e7):v).join('/');
          return <Fragment key={id}><div className={'flight-world world-'+id+' planet-through-lens'+(id==='saturn'?' ring-through-lens':'')} data-world={id}><Raster request={req} signature={signature}/></div>{jets}</Fragment>;
        }
        const resolution = id==='sun' || isStar(id)
          ? Math.max(96,Math.min(moving?704:1152,32*Math.ceil(diam*density/32)))
          : solarDiscPixels(diam,density,moving,immersive);
        const request =
          id === 'earth'
            ? null
            : isStar(id)
              ? { id, size: resolution, moving, distanceRadii, right: stellarRight!, up: cross3(stellarFront!, stellarRight!),
                  front: stellarFront!, flattening: 1, sunlight: [0, 0, 0] as Vec3 }
            : id === 'sun'
              ? {
                  id,
                  size: resolution,
                  moving,
                  ...solarAppearance(toEye, camera, day),
                  solarLimb:limb,
                  sunlight: [0, 0, 0] as Vec3,
                  flattening: 1,
                }
              : {
                  id,
                  size: resolution,
                  moving,
                  distanceRadii,
                  epochDay: day,
                  titanBand: id === 'titan' ? titanBand : undefined,
                  measuredMoonOnly:measuredOnly,rheaAbsorption:id==='rhea' && rheaAbsorption,iceBand:isInnerIce(id)?iceBand:undefined,saturnBand:id==='saturn'?saturnBand:undefined,neptuneBand:id==='neptune'?neptuneBand:undefined,ringDetector:id==='neptune'?ringDetector:undefined,neptuneVortex:id==='neptune'?neptuneVortex:undefined,tritonMinutes:id==='triton'?tritonMinutes:undefined,
                  venusBand: id === 'venus' ? venusBand : undefined,
                  shine,incidentGain,blockers,
                  sunAngularRadius: solarRadius,
                  extent,
                  right: frame!.right,
                  up: frame!.up,
                  front: frame!.front,
                  sunlight: frame!.local(normalize3(sun)),
                  flattening: 'flattening' in body ? body.flattening : 1,
                };
        return (
          <Fragment key={id}><div
            className={'flight-world world-' + id}
            key={id}
            data-world={id}
            style={free ? {width:diam,height:diam,left:0,top:0,transformOrigin:'0 0',
              transform:'matrix3d('+tangentProjection(camera,toEye,diam,basis).join(',')+')'} :
              {width:diam,height:diam,left:p.x,top:p.y}}
          >
            {id === 'earth' ? (
              <EarthDisc {...terrestrialView(toEye, sun, frame!, day, distanceRadii)} resolution={Math.max(96,resolution)} moving={moving} />
            ) : moon && radius < 9 ? <DistantMoon request={request!}/> : (
              <Raster
                request={request!}
                discCache={backdrop ? parentDiscCache : undefined}
                signature={ringBackdrop
                  ? ['saturn', 'sky-' + day, ringBackdrop, saturnBand, request!.front[2] < 0 ? 'south' : 'north'].join('/')
                  : [
                  id,
                  backdrop ? 'sky-' + day : day,
                  moving ? 'motion' : 'still',
                  ...(id === 'titan' ? [titanBand] : []),
                  ...(measuredOnly?['mesures']:[]),
                  ...(id==='rhea' && rheaAbsorption?['absorption']:[]),...(isInnerIce(id)?[iceBand]:[]),...(id==='saturn'?[saturnBand]:[]),...(id==='neptune'?[neptuneBand,...(ringDetector?['anneaux',ringDetector.survey,ringDetector.gain]:[]),...(neptuneVortex?['vortex',...(neptuneVortex===3?['contraste']:[])]:[])]:[]),...(id==='triton' && tritonNightExposure?['pose-nuit']:[]),...(id==='triton' && tritonMinutes!==undefined?['panache',tritonMinutes]:[]),
                  ...(id === 'venus' ? [venusBand] : []),
                  resolution,
                  extent,
                  1 / distanceRadii,
                  ...request!.front,
                  ...request!.up,
                  ...request!.sunlight,
                  ...(id==='sun' && limb ? [...limb.eye,...limb.centre,...limb.up,...limb.right].map(n=>Math.round(n*1e7)) : []),
                ]
                  .map((v) => (typeof v === 'number' ? Math.round(v * 500) : v))
                  .join('/')}
              />
            )}
          </div>{jets}</Fragment>
        );
      })}
      {lensWeight>0 && <div className="flight-background" style={{opacity:lensWeight}}>
        <Raster request={{...sky,nucleus:nuclearView,dustMode:undefined}} signature={lensKey} className="flight-deep-sky nuclear-sky"/>
      </div>}
      {lensWeight>0 && s2 && <div style={{opacity:lensWeight}}><S2Sky camera={camera} width={w} height={h} days={s2.days} track={s2.track} moving={moving}/></div>}
      {probe && <VoyagerSky key={probe.id === 'webb' ? 'webb' : 'voyager'} inspectionLight={probe.id === 'webb' && inspectionLight} probe={probe} earth={world.earth.position} camera={camera} w={w} h={h} moving={moving}/>}
      {!columnMap && trappist && <TrappistSky {...trappist} camera={camera} width={w} height={h} moving={moving} longExposure={longExposure} />}
      {!columnMap && proxima && <ProximaSky {...proxima} camera={camera} width={w} height={h} moving={moving} longExposure={longExposure}/>}
      {showMoonTracks && scenes.map(({id, p, moon}) => {
        if (!moon || !isMoon(id) || p.x<12 || p.x>w-30 || p.y<12 || p.y>h-44) return null;
        const planet = scenes.find(scene => scene.id === 'jupiter');
        if (planet && p.depth > planet.p.depth && Math.hypot(p.x-planet.p.x,p.y-planet.p.y)<planet.radius) return null;
        return <button key={id} className="flight-target" style={{left:Math.min(w-65,p.x+3),top:p.y+6}}
          onPointerDown={e=>e.stopPropagation()} onClick={()=>onMoon(id)} aria-label={'Approcher '+galilean[id].name}>
          {galilean[id].name}</button>;
      })}
      {pulsar && pulsar.x >= 0 && pulsar.x < w && pulsar.y >= 0 && pulsar.y < h && (
        <span className="flight-pulsar" style={{ left: pulsar.x, top: pulsar.y }}>
          Pulsar
        </span>
      )}
      {reference !== null && (!reference?.surfaceOnly || surface) && <div className="flight-ruler" aria-label={(surface?'Échelle à la surface '+deLabel(named(surface.name))+' : ':reference?'Échelle à la distance '+deLabel(named(reference.name))+' : ':'Échelle au centre de la vue : ') + ruler.label}>
        <span>{ruler.label}</span>
        <i style={{ width: ruler.pixels }} />
      </div>}
      {nursery && nursery.x > 16 && nursery.x < w - 12 && nursery.y > 24 && nursery.y < h - 36 && (
        <button
          className="flight-target"
          aria-label="Visiter DR21"
          style={{ left: nursery.x - 12, top: nursery.y + 6 }}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={visitCygnus}
        >
          DR21
        </button>
      )}
      {names.map(({ id, p }) => (
        <button
          key={id}
          className="flight-target"
          aria-label={'Approcher ' + named(flightNames[id])}
          style={{ left: p.x + 5, top: p.y - 12 }}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => fly(id)}
        >
          {flightNames[id]}
        </button>
      ))}
    </div>
  );
}
