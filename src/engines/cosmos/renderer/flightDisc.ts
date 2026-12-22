import {iceScattering} from './icePhotometry';
import {addIceFacets, iceFacets, iceFootprint, iceRadius, impactGrains, isIcySurface} from './iceFacets';
import {europaGrains} from './europaIce';
import { sampleMoonDust } from './martianDust';
import { shepherdHit, type Shepherd } from './shepherdLight';
import { epsilonPeriapses, epsilonSample, uranusOtherBands } from '../physics/uranusEpsilon';
import { tritonReflectance } from './tritonPhotometry';
import { fraterniteLongitude, neptuneRingSample, neptuneRadiusKm, type RingDetector } from '../physics/neptuneRings';
import { vortexWest, vortexWeight, vortexSample, vortexBands, deficitScale, vortexContinuum, methaneContinuum } from './neptuneVortex';
import {plutoAir} from './plutoHaze';
import { isPlutoBody } from '../physics/plutoSystem';
import { radarPixel } from './radarShading';
import { radarRadius, type RadarLayer } from './surfaceRadar';
import { mercurySolarGain } from './mercuryPhotometry';
import { waterBandMaterial } from './rheaOptics';
import type { WundaModel } from './wundaSurface';
import { dustColumn, dustLight, tvashtarDust } from './tvashtarDust';
import {plumeGround,plumeLighting,plumeRay} from './tritonPlumes';
import { directBeam, twilightStrength, twilightColour, twilightWeight } from './marsTwilight';
import { neptuneAir } from './marsAir';
import { condensateShade, deepRadius, ribbonColumn, ribbonLongitude } from './neptuneRibbons';
import {isInnerIce,icePropertyAt,surfaceTemperature,solarFluxAtIce,rotatingFrequency,iceHeatColour,type IceBand} from './innerIceHeat';
import {iceMoonScattering} from './dionePhotometry';
import { sampleSaturnClouds, saturnTracers, saturnFlow, type SaturnBand } from './saturnWeather';
import {hoodGain,uranusCloudSurface,uranusRates,uranusHood} from './uranusWeather';
import { neptuneFlow,neptuneRates,type NeptuneBand } from './neptuneWeather';
import {titanColumn,titanExtent,titanTable,type TitanBand} from './titanHaze';
import { venusDeck, venusDiskWeight, venusFlow, venusOptics, venusTracer, type VenusBand } from './venusClouds';
import {isImpactMoon} from './impactSites';
import { marsShineColour, diskIncidence } from './marsShine';
import {isUranianMoon,uranianAlbedo,uranianRadius} from './uranianSites';
import {martianScattering,martianExposure,martianMeanColour} from './martianPhotometry';
import { isMartianMoon, martianSites } from './martianSites';
import {jovianDecks,jovianFlow,sampleJovianClouds} from './jovianWeather';
import {isShapedMoon,saturnSites} from './saturnSites';
import { iapetusExposure, iapetusIceFraction, iapetusPhase } from './iapetusMaterial';
import type { TerrainMesh } from './terrainMesh';
import { terrainScatter, scatteredLight } from './terrainScattering';
import {prepareHorizon, type TerrainHorizon} from './terrainHorizon';
import {intersectShape,shapeSunlight,patchWeight} from './radialShape';
import {renderSolarSlopes,applySurveyDetail, sampledSlopes} from './solarTerrain';
import {surfaceGrain,cloudContrast,cloudFilaments} from './solarDetail';
import {atmosphereColumn,jupiterAir,marsAir,saturnAir,uranusAir,venusAir} from './marsAir';
import {sampleIoRock} from './ioRock';
import {sampleRegolith,surfaceBands,lunarDust,uranianFrost,ventFrost,tritonGrains,mercuryGrains,martianGrains,smallMoonGrains} from './regolith';
import { saturnRingLight, saturnShine, saturnSurfaceLight } from '../physics/saturnRings';
import { proximaHost,proximaTemperature,isProximaPlanet } from '../physics/proxima';
import { hostId, isExoplanet, trappistHost } from '../physics/trappist';
import type { SolarLimb } from './earthSunlight';
import { directLight, type FlightBlocker } from './flightShadow';
import { moonFeature, sampleMoonFeature } from './moonFeature';
import { galilean, isMoon } from '../physics/galilean';
import {
  RING_PROFILES,
  ringLightAtSurface,
  planetShadowsRing,


} from '../physics/rings';
import { paintFlightSun, solarExtent } from './flightSun';
import { isStar, type StarStop } from '../physics/stellarNeighbours';
import { paintStellarDisc, stellarColour, stellarExtent } from './stellarDisc';
import cassini from './cassini-ring-colours.json';
import type { Vec3 } from '../types';
import { neptuneCloudSurface, materialFor, sampleMaterial, sampleMaterialUV, type ModelPlanet, type PlanetSurface } from './planetMaterial';

export const discExtent = (id: ModelPlanet | 'sun' | StarStop | typeof hostId | typeof proximaHost | 's2') =>
  isStar(id) || id === hostId || id===proximaHost || id==='s2'
    ? stellarExtent
    : id === 'sun'
      ? solarExtent
      : id==='neptune' ? 2.56 : id==='pluto' ? 1+10*plutoAir[0]/plutoAir[1] : isUranianMoon(id) ? 1.025 : isMartianMoon(id) ? martianSites[id].outer : id==='titan' ? titanExtent : isShapedMoon(id) ? 1.08 : id === 'saturn'
        ? 2.36
        : id === 'uranus'
          ? 2.04
          : 1.045;
// Conservative apparent radius of the rings under perspective. Inside their
// enclosing sphere the viewport, rather than that sphere, bounds the image.
export function apparentExtent(
  id: ModelPlanet | 'sun' | StarStop | typeof hostId | typeof proximaHost | 's2',
  distance: number,
  viewportRadius: number,
) {
  const physical = discExtent(id);
  if (id !== 'neptune' && id !== 'pluto' && id !== 'saturn' && id !== 'uranus' && id !== 'titan') return physical;
  if (distance <= physical) return Math.max(physical, viewportRadius);
  return Math.min(
    Math.max(physical, viewportRadius),
    physical * Math.sqrt((distance * distance - 1) / (distance * distance - physical * physical)),
  );
}
export interface DiscRequest {
  // Fixed terrain anchor for software flyovers of a Uranian landmark.
  surveyCentre?: Vec3;
  shepherds?: Shepherd[];
  id: ModelPlanet | 'sun' | StarStop | typeof hostId | typeof proximaHost | 's2';
  // Planet-centred eye in equatorial radii, camera axes in the same frame.
  lens?: { eye: Vec3; halfWidth: number; halfHeight: number; shiftX?: number; shiftY?: number; nearPlane?: { center: Vec3; distance: number } };
  shine?: {direction:Vec3;flux:number;colour?:Vec3;angularRadius?:number;rangeRadii?:number};
  blockers?: FlightBlocker[];
  unresolvedSurface?: boolean;
  surfaceLamp?: boolean;
  venusBand?: VenusBand;
  saturnBand?: SaturnBand;
  ringDetector?: RingDetector;
  neptuneVortex?: 1|3;
  neptuneBand?: NeptuneBand;
  wundaModel?: WundaModel;
  tritonMinutes?: number;
  tvashtarSeconds?: number;
  iceBand?:IceBand;
  rheaAbsorption?: boolean;
  measuredMoonOnly?: boolean;
  titanBand?: TitanBand;
  radarLayer?: RadarLayer;
  solarDays?: number;
  solarLimb?: SolarLimb;
  epochDay?: number;
  moving?: boolean;
  sunAngularRadius?: number;
  incidentGain?: number;
  distanceRadii?: number;
  extent?: number;
  size: number;
  right: Vec3;
  up: Vec3;
  front: Vec3;
  sunlight: Vec3;
  flattening: number;
}
export function discDimensions(request: DiscRequest, size = request.size) {
  const aspect = request.lens ? request.lens.halfWidth / request.lens.halfHeight : 1;
  return {
    width: Math.max(1, Math.round(size * Math.min(1, aspect))),
    height: Math.max(1, Math.round(size * Math.min(1, 1 / aspect))),
  };
}
// A grazing annulus can fit entirely between two pixel centres. Integrate
// extra sightlines only across its narrow projected dimension.
export function ringSampling(req: DiscRequest, width: number, height: number) {
  const range = req.lens ? Math.hypot(...req.lens.eye) : (req.distanceRadii ?? Infinity);
  const sine = Math.abs(req.lens ? req.lens.eye[2] / range : req.front[2]);
  if (req.id !== 'saturn' || range < 2.5 || sine >= 0.025 || sine < 1e-6) return { x: 1, y: 1 };
  const radiusPx = req.lens
    ? width / (2 * req.lens.halfWidth * range)
    : width / (2 * (req.extent ?? discExtent(req.id)));
  const horizontal = Math.abs(req.right[2]) > Math.abs(req.up[2]);
  const n = Math.max(
    1,
    Math.min(
      12,
      Math.floor(4096 / (horizontal ? width : height)),
      Math.ceil(2 / Math.max(0.01, radiusPx * sine)),
    ),
  );
  return { x: horizontal ? n : 1, y: horizontal ? 1 : n };
}
function uranusSurfaceLight(
  x: number,
  y: number,
  z: number,
  sx: number,
  sy: number,
  sz: number,
  solarRadius: number,
  pixel: number,
  peri: number[],
) {
  if (Math.abs(sz) < 1e-6 || -z / sz <= 0) return 1;
  const km = RING_PROFILES.uranus.equatorialRadiusKm,
    t = -z / sz,
    rx = x + t * sx,
    ry = y + t * sy;
  const light = ringLightAtSurface(uranusOtherBands, x * km, y * km, z * km, sx, sy, sz);
  const width = km * Math.max(pixel, (2 * t * solarRadius) / Math.max(0.025, Math.abs(sz)));
  return Math.max(
    0,
    light - epsilonSample(km * Math.hypot(rx, ry), width, Math.atan2(ry, rx), peri, sz, sz).opacity,
  );
}
export function paintFlightDisc(request: DiscRequest) {
  const result = flightDiscPass(request, Infinity).next();
  if (!result.done) throw Error('Rendu incomplet');
  return result.value;
}

// Keep the scan state private until the complete frame is ready. A newer
// camera pose can discard the iterator at any yield without a partial blit.
export function* flightDiscPass(request: DiscRequest, sliceMs: number) {
  const { width, height } = discDimensions(request),
    samples = ringSampling(request, width, height);
  const sw = width * samples.x,
    sh = height * samples.y;
  const high = yield* paintDiscAt(request, sw, sh, sliceMs, undefined, samples.y);
  const count = samples.x * samples.y;
  if (count === 1) return high;
  const pixels = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      let a = 0,
        r = 0,
        g = 0,
        b = 0;
      for (let j = 0; j < samples.y; j++)
        for (let k = 0; k < samples.x; k++) {
          const i = 4 * ((y * samples.y + j) * sw + x * samples.x + k),
            opacity = high[i + 3];
          a += opacity;
          r += high[i] * opacity;
          g += high[i + 1] * opacity;
          b += high[i + 2] * opacity;
        }
      if (a > 0) {
        const i = 4 * (y * width + x);
        pixels[i] = r / a;
        pixels[i + 1] = g / a;
        pixels[i + 2] = b / a;
        pixels[i + 3] = a / count;
      }
    }
  return pixels;
}
// Shade a measured position with exactly the same material, illumination
// and occlusion model used by the ray renderer. No screen pixels are reused.
export function* shadeTerrainGrid(request: DiscRequest, grid: TerrainMesh, sliceMs: number) {
  return yield* paintDiscAt(request,grid.side,grid.side,sliceMs,grid);
}
type Refinement = {
  pixels: Uint8ClampedArray<ArrayBuffer>;
  step: number;
  previous: number;
  horizon?: TerrainHorizon;
};

// Sample the final camera rays at nested spacings. Pixel footprint, LOD
// and penumbra are always those of the final image. Each ray runs once.
// Only complete subframes are transferred. The worker keeps the full
// backing store until the final pass, or discards it on cancellation.
export function* refineTerrain(request: DiscRequest, sliceMs: number, ready: boolean) {
  const { width, height } = discDimensions(request);
  const shape = renderSolarSlopes(request.id, request.wundaModel)?.shape;
  if (
    !request.lens ||
    request.moving ||
    !shape ||
    request.radarLayer ||
    width * height < 90000 ||
    Math.min(width, height) < 8
  )
    return yield* flightDiscPass(request, sliceMs);

  const state: Refinement = {
    pixels: new Uint8ClampedArray(width * height * 4),
    step: 1,
    previous: 0,
    horizon:
      (shape.nac || request.id === 'mars' || request.id==='europa' || isImpactMoon(request.id)) && !request.lens.nearPlane
        ? yield* prepareHorizon(shape, request.lens.eye, sliceMs)
        : undefined,
  };
  const full = new Uint32Array(state.pixels.buffer);
  for (const step of [4, 2, 1]) {
    state.step = step;
    yield* paintDiscAt(request, width, height, sliceMs, undefined, 1, state);
    if (step === 1) break;
    state.previous = step;
    const w = Math.ceil((width - 1) / step),
      h = Math.ceil((height - 1) / step);
    const preview = new Uint32Array(w * h);
    for (let y = 1, k = 0; y < height; y += step) {
      for (let x = 1; x < width; x += step) preview[k++] = full[y * width + x];
    }
    yield {
      width: w,
      height: h,
      buffer: preview.buffer,
      preview: true,
      terrainReady: ready,
      detailStride: step,
    };
  }
  return state.pixels;
}

function* paintDiscAt(request: DiscRequest, width: number, height: number, sliceMs: number, grid?: TerrainMesh, verticalSamples = 1, refinement?: Refinement) {
  const positions=grid?.positions;
  const scattering=terrainScatter(request.id);
  if (request.id === 'sun') return paintFlightSun(request);
  const { right, up, front, sunlight, flattening } = request;
  const id = request.id;
  const lens = request.lens;
  if (isStar(id) || id === hostId || id===proximaHost || id==='s2') return paintStellarDisc(id, request);
  const exposure = (request.incidentGain ?? 1) ** (1 / 2.2);
  const exoplanet = isExoplanet(id) || isProximaPlanet(id);
  const finiteHorizon = isPlutoBody(id) || id==='mars' || id==='io' || isImpactMoon(id) || id==='europa' || isUranianMoon(id) || id==='moon' || id==='triton' || id==='mercury' || isMartianMoon(id) || exoplanet || isShapedMoon(id) || id === 'enceladus';
  const lamp = exoplanet ? stellarColour(isProximaPlanet(id)?proximaTemperature:trappistHost.st_teff).map((v) => v * exposure) : [1, 1, 1];
  const flatColour = request.unresolvedSurface ? (isUranianMoon(id) ? Array(3).fill(255*uranianAlbedo[id]**(1/2.2)) : isMartianMoon(id) ? martianMeanColour(id) : isMoon(id) ? galilean[id].rgb : isShapedMoon(id) ? [208,210,206] : id==='enceladus' ? [235,239,241] : null) : null;
  const feature = isMoon(id) && !((id==='io' || isImpactMoon(id) || id==='europa') && renderSolarSlopes(id)) && !flatColour ? moonFeature(id) : null;
  const survey=(id==='titan'||id==='venus') && !request.radarLayer ? undefined : renderSolarSlopes(id,request.wundaModel), shape=survey?.shape;
  const mercuryGain=id==='mercury' && survey?.mdisSpectrum ? mercurySolarGain(request.sunAngularRadius)**(1/2.2) : 1;
  const iapetusGain = id === 'iapetus' ? (request.incidentGain ?? 1)*iapetusExposure(lens?.eye,survey?.colour) : 1;
  const saturn = id==='saturn' ? { bytes:saturnTracers().bytes, flow:saturnFlow(request.epochDay??0), band:request.saturnBand??'visible' } : null;
  const atmosphere=id==='jupiter' ? {decks:jovianDecks(request.size,request.moving),phase:jovianFlow(request.epochDay??0)} : null;
  const rates=id==='uranus'?uranusRates:neptuneRates;
  const giantFlow=id==='uranus' || id==='neptune'?neptuneFlow(request.epochDay??0):undefined;
  const cloudSample=new Float32Array(3);
  const venus = id === 'venus' && !request.radarLayer ? venusDeck(request.size, request.moving) : undefined;
  const optical = venusOptics[request.venusBand ?? 'visible'];
  const flow = venusFlow(request.epochDay ?? 0);
  const titan = id === 'titan' && !request.radarLayer ? titanTable(request.titanBand ?? 'visible') : undefined;
  const titanLight = titan && request.blockers?.length ? (x:number,y:number,z:number)=>
    directLight(request.blockers!,sunlight,request.sunAngularRadius??.0005,x,y,z) : undefined;
  const titanSample = new Float64Array(4);
  const inner=isInnerIce(id)?id:null;
  const ioDust = id === 'io' && request.tvashtarSeconds !== undefined ? tvashtarDust(request.tvashtarSeconds) : undefined;
  const plume=id==='triton' && request.tritonMinutes!==undefined ? {
    minutes:request.tritonMinutes,ground:plumeGround(shape),scatter:new Float64Array(1),
    light:plumeLighting(sunlight,p=>request.blockers?.length?directLight(request.blockers,sunlight,request.sunAngularRadius??.00015,...p):1),
  } : null;
  const thermal=inner && request.iceBand==='temperature'?{
    props:new Float32Array(2),colour:new Float32Array(3),flux:solarFluxAtIce(request.sunAngularRadius),
    frequency:rotatingFrequency(inner),solarLon:Math.atan2(sunlight[1],sunlight[0])
  }:null;
  const waterMap=id==='rhea' && request.rheaAbsorption && survey?.waterBand ? waterBandMaterial(survey.waterBand) : undefined;
  // A fixed light in camera space makes the measured terrain legible across the terminator.
  const reliefLamp = waterMap ? front.map((v,c)=>(v+.6*up[c]-.5*right[c])/Math.sqrt(1.61)) : null;
  const naturalNight = (id==='triton' || isUranianMoon(id) || isPlutoBody(id)) && !!request.shine;
  const incidentGain=(request.incidentGain??1)*(isMartianMoon(id)?martianExposure:1);
  const phaseBands = (id==='dione' || id==='rhea') && survey?.colour ? new Float32Array(3) : null;
  const neptune=id==='neptune';
  const fraternite = neptune ? fraterniteLongitude(request.epochDay ?? 0) : 0;
  const cycloneWest=neptune && request.neptuneVortex ? vortexWest(request.epochDay??0) : undefined;
  const ribbonWest=neptune?ribbonLongitude(request.epochDay??0):0;
  const cells=new Float64Array(3),cloudCentre=new Float64Array(1);
  const groundRadius=neptune?deepRadius:1;
  const methane=id==='neptune' && request.neptuneBand==='889';
  const surface: PlanetSurface | null = id==='uranus'?uranusCloudSurface(request.size,request.moving):id==='neptune' ? neptuneCloudSurface(request.size,request.moving,request.neptuneBand) : flatColour || saturn || atmosphere || venus || titan || request.radarLayer ? null : survey?.colour ?? materialFor(id,survey?.albedo,id==='mercury' && !!shape),
    sample = new Float32Array(5),
    regolith = new Float32Array(4),
    grain = (isMartianMoon(id)||isUranianMoon(id)||id==='moon'||isIcySurface(id)) && request.measuredMoonOnly ? undefined : surfaceGrain(id), cloud = venus || saturn ? 0 : cloudContrast(id),
    pixels = refinement?.pixels ?? new Uint8ClampedArray(width * height * 4);
  const giantHaze = id === 'jupiter' ? jupiterAir : id === 'uranus' ? uranusAir : undefined;
  const air = giantHaze ?? (id==='pluto' && !request.surfaceLamp ? plutoAir : neptune ? neptuneAir : id === 'mars' ? marsAir : venus ? venusAir : saturn && saturn.band!=='indice' ? saturnAir : undefined);
  const dusk = id==='mars' && lens ? twilightStrength(lens.eye,sunlight) : 0;
  const hazeSun = (air===plutoAir || neptune || saturn || giantHaze) && request.blockers?.length ? (x:number,y:number,z:number) =>
    directLight(request.blockers!,sunlight,request.sunAngularRadius??.0005,x,y,z) : undefined;
  const venusExtinction = venus ? (x:number,y:number,z:number) =>
    venusTracer(venus,Math.atan2(y,x),Math.atan2(z,Math.hypot(x,y)),flow,1) : undefined;
  const column = new Float64Array(4);
  // The mesh resolves the low frequencies. Finer frost is sampled
  // from its depth buffer, never baked into the vertex lighting twice.
  const materialBands = shape && grain && (id==='dione' || id==='rhea' || id==='iapetus' || isInnerIce(id)) && survey?.colour ? surfaceBands(saturnSites[id].equatorKm*1000,.055,tritonGrains) : shape && grain && id==='enceladus' ? surfaceBands(254000,0,ventFrost) : shape && grain && isImpactMoon(id) ? surfaceBands(iceRadius[id],.055,grid ? [] : impactGrains[id]) : shape && grain && id==='europa' ? surfaceBands(1560800,0,europaGrains) : shape && grain && isUranianMoon(id) ? surfaceBands(uranianRadius(id),0,uranianFrost) : shape && grain && id==='moon' ? (shape.nac ? surfaceBands(1737400,0,lunarDust) : surfaceBands(1737400,grain[1],mercuryGrains)) : shape && grain && id==='triton' ? surfaceBands(1352600,grain[1],tritonGrains) : shape && grain && id==='mercury' ? surfaceBands(2440530,.14,mercuryGrains) : shape && grain && isMartianMoon(id) ? surfaceBands(martianSites[id].radiusMetres,0,smallMoonGrains) : shape && grain && id==='mars' ? surfaceBands(3396190,grain[1],martianGrains) : shape && grain && isShapedMoon(id) ? surfaceBands(saturnSites[id].equatorKm*1000,grain[1]) : undefined;
  const facetRadius = shape && grain && !grid && !request.moving && lens && !lens.nearPlane &&
    isIcySurface(id) && Math.hypot(...lens.eye) < 1.08 ? iceRadius[id] : 0;
  let facets: ReturnType<typeof iceFacets> | undefined;
  const grainGain = materialBands ? 1 : (grain?.[1] ?? 0);
  const extent = request.extent ?? discExtent(id),
    pitch = (2 * (lens?.halfWidth ?? extent)) / width,
    rowPitch = (2 * (lens?.halfHeight ?? extent)) / height;
  const profile = id === 'saturn' || id === 'uranus' ? RING_PROFILES[id] : null;
  const origin = lens?.nearPlane?.center ?? lens?.eye ?? [0, 0, 0];
  const [sx, sy, sz] = sunlight,
    [fx, fy, fz] = front;
  const stretch = shape ? 0 : 1 / (flattening * flattening) - 1;
  const inv = 1 / Math.max(1.01, request.distanceRadii ?? Infinity),
    planeScale = 1 / Math.sqrt(1 - inv * inv);
  const offsetScale = lens ? (lens.nearPlane?.distance ?? 0) : planeScale;
  const moonGrain = new Float32Array(4), moonPixel = new Float32Array(3);
  const epsilonPeri = id === 'uranus' ? epsilonPeriapses(request.epochDay ?? 0) : undefined;
  const haze = isPlutoBody(id) || isUranianMoon(id) || id==='moon' || id==='triton' || isMartianMoon(id) || isShapedMoon(id) || id === 'enceladus' || id === 'mercury' || isMoon(id) || exoplanet ? 0 : id === 'mars' ? 0 : 0.28;
  // In a pole-aligned tangent view, the ring's projected half-height
  // is bounded by the outer radius times the sine of the viewing
  // elevation, expanded by the largest perspective magnification.
  // Beyond that strip, shade each output row once during motion.
  const outer = discExtent('saturn');
  const ringStrip = verticalSamples > 1 && request.moving && id === 'saturn' &&
    !lens && Math.abs(right[2]) < 1e-10 && outer * inv < 1
      ? outer * Math.abs(fz) / (1 - outer * inv) + rowPitch * verticalSamples
      : Infinity;
  const horizon = refinement?.horizon;
  const step = refinement?.step ?? 1;
  const start = step === 1 ? 0 : 1;
  const previous = refinement?.previous ?? 0;
  let deadline = performance.now() + sliceMs;
  for (let row = start; row < height; row += step) {
    if (row && sliceMs < Infinity && performance.now() >= deadline) {
      yield;
      deadline = performance.now() + sliceMs;
    }
    let sampleRow = row;
    if (ringStrip < Infinity) {
      const first = row - row % verticalSamples;
      const centre = first + verticalSamples * 0.5;
      if (Math.abs(extent - centre * rowPitch) > ringStrip) {
        if (row !== first) {
          pixels.copyWithin(4 * row * width, 4 * first * width, 4 * (first + 1) * width);
          continue;
        }
        sampleRow = centre - 0.5;
      }
    }
    const v = lens ? (lens.shiftY ?? 0) + lens.halfHeight * (1 - (2 * (row + 0.5)) / height) : extent - (sampleRow + 0.5) * rowPitch;
    const partial = previous !== 0 && row % previous === 1;
    // For the 4 -> 2 pass visit columns 3,7,... on a partially filled row.
    // For the 2 -> 1 pass only its even columns are still empty.
    const first = partial && step === 2 ? 3 : start;
    const stride = partial ? previous : step;
    for (let col = first; col < width; col += stride) {
      // A single row near the horizon can exceed a whole frame budget.
      if (refinement && ((col - first) & 127) === 0 && performance.now() >= deadline) {
        yield;
        deadline = performance.now() + sliceMs;
      }
      const u = (col + 0.5) * pitch - (lens ? lens.halfWidth - (lens.shiftX ?? 0) : extent);
      const dx = u * right[0] + v * up[0], dy = u * right[1] + v * up[1], dz = u * right[2] + v * up[2];
      const x = origin[0] + offsetScale * dx, y = origin[1] + offsetScale * dy, z = origin[2] + offsetScale * dz;
      const vertex = 3*(row*width+col);
      const qx = positions ? x-positions[vertex] : fx - (lens ? dx : x * inv),
        qy = positions ? y-positions[vertex+1] : fy - (lens ? dy : y * inv),
        qz = positions ? z-positions[vertex+2] : fz - (lens ? dz : z * inv);
      const plane2 = lens ? x * x + y * y + z * z : planeScale * planeScale * (u * u + v * v),
        len2 = lens ? qx * qx + qy * qy + qz * qz : 1 + plane2 * inv * inv;
      const aa = len2 + stretch * qz * qz,
        b = (lens ? x * qx + y * qy + z * qz : -plane2 * inv) + stretch * z * qz;
      const disc = b * b - aa * (plane2 + stretch * z * z - groundRadius*groundRadius);
      const eyeDepth = lens ? 0 : inv ? 1 / inv : Infinity;
      const frontDepth = positions ? -1 : shape ? intersectShape(shape,x,y,z,qx,qy,qz,eyeDepth,request.moving,horizon) :
        disc > 0 ? (Math.sqrt(disc) - b) / aa : -Infinity;
      const footprint=neptune?Math.max(pitch,rowPitch)*(lens?Math.abs(offsetScale - (Number.isFinite(frontDepth) ? frontDepth : -b/aa)):planeScale*(1-inv*(Number.isFinite(frontDepth)?frontDepth:0))):0;
      const cloudLod=neptune?Math.max(0,Math.min(9,Math.log2(Math.max(.01,footprint*24764/(1.4*Math.max(.015,Math.sqrt(Math.max(0,disc)/aa))))))):0;
      let r = 0,
        g = 0,
        blue = 0,
        alpha = 0;
      if(request.radarLayer && survey && (survey.titan || survey.venus)){
        if(Number.isFinite(frontDepth) && frontDepth<eyeDepth){
          const px=x+qx*frontDepth,py=y+qy*frontDepth,pz=z+qz*frontDepth;
          const mu=Math.abs((px*qx+py*qy+pz*qz)/(Math.hypot(px,py,pz)*Math.sqrt(len2)));
          radarPixel(survey,request.radarLayer,px,py,pz,sx,sy,sz,radarRadius[survey.venus?'venus':'titan']*Math.max(pitch,rowPitch)*Math.abs(offsetScale-frontDepth)/Math.max(.02,mu),sample);
          const i=4*(row*width+col);pixels[i]=sample[0];pixels[i+1]=sample[1];pixels[i+2]=sample[2];pixels[i+3]=255;
        }
        continue;
      } else if (titan) {
        const ground = frontDepth < eyeDepth && Number.isFinite(frontDepth);
        titanColumn(titan,!!request.titanBand && request.titanBand!=='visible',x,y,z,qx,qy,qz,eyeDepth,
          ground?frontDepth:-Infinity,sx,sy,sz,titanSample,titanLight);
        const opacity=ground?1:titanSample[3];
        if(opacity>0) {
          r=255*(titanSample[0]/opacity)**(1/2.2);
          g=255*(titanSample[1]/opacity)**(1/2.2);
          blue=255*(titanSample[2]/opacity)**(1/2.2);
          alpha=opacity**(1/2.2);
        }
      } else if (Number.isFinite(frontDepth) && frontDepth < eyeDepth) {
        const px = x + qx * frontDepth,
          py = y + qy * frontDepth,
          pz = z + qz * frontDepth;
        const nz = pz * (1 + stretch),
          len = Math.hypot(px, py, nz);
        // Ray origins may lie on a numerical near plane. The optical footprint
        // still grows from the physical camera, including the eye-to-plane span.
        const surfaceSpan = lens ? offsetScale - frontDepth : planeScale * (1 - frontDepth * inv);
        const mu = Math.max(0, (qx * px + qy * py + qz * nz) / (len * Math.sqrt(len2)));
        if(waterMap && reliefLamp && survey){
          const x = Math.floor((.5 + Math.atan2(py,px)/(2*Math.PI))*720)%720;
          const y = Math.min(359,Math.floor((.5-Math.asin(Math.max(-1,Math.min(1,pz/len)))/Math.PI)*360));
          sampledSlopes(survey,px,py,pz/len,sample);
          const [lx,ly,lz]=reliefLamp, xy=Math.max(1e-8,Math.hypot(px,py));
          const radial=(lx*px+ly*py+lz*pz)/len;
          const east=(ly*px-lx*py)/xy, north=(lz*xy-pz*(lx*px+ly*py)/xy)/len;
          const cosine=(radial-sample[3]*east-sample[4]*north)/Math.hypot(1,sample[3],sample[4]);
          const k = 3*(y*720+x), i = 4*(row*width+col), shade=.58+.42*Math.max(0,cosine);
          for(let ch=0;ch<3;ch++)pixels[i+ch]=waterMap.rgb[k+ch]*shade;
          pixels[i+3]=255;
          continue;
        }
        if (saturn) {
          const lon = Math.atan2(py,px), beta = Math.atan2(nz,Math.hypot(px,py));
          const qlen = Math.sqrt(len2), along = qx*Math.cos(lon)+qy*Math.sin(lon);
          const east = (qy*Math.cos(lon)-qx*Math.sin(lon))/qlen;
          const north = (qz*Math.cos(beta)-along*Math.sin(beta))/qlen;
          const footprint = Math.max(pitch,rowPitch)*surfaceSpan/Math.max(.002,mu);
          sampleSaturnClouds(saturn.bytes,saturn.flow,saturn.band,lon,beta,east,north,mu,footprint,sample,request.sunlight,!!request.moving);
        }
        else if(atmosphere){
          const qlen=Math.sqrt(len2),footprint=Math.max(pitch,rowPitch)*surfaceSpan/Math.max(.002,mu);
          sampleJovianClouds(atmosphere.decks,atmosphere.phase,Math.atan2(py,px),Math.atan2(pz,flattening**2*Math.hypot(px,py)),sample,qx/qlen,qy/qlen,qz/qlen,sx,sy,sz,footprint);
        }
        else if (venus) {
          const footprint = Math.max(pitch,rowPitch)*surfaceSpan/Math.max(.002,mu);
          const contrast = venusTracer(venus,Math.atan2(py,px),Math.atan2(pz,Math.hypot(px,py)),flow,0,footprint);
          const tone = 255 * Math.max(.04, 1 + optical.contrast*contrast)**(1/2.2);
          for (let ch=0; ch<3; ch++) sample[ch] = optical.base[ch] * tone;
        }
        else if (giantFlow && surface) {
          const lon=Math.atan2(py,px),lat=Math.atan2(pz,flattening*Math.hypot(px,py));
          const beta=Math.atan2(Math.sin(lat),flattening*Math.cos(lat));
          const index=Math.min(180,Math.max(0,90+beta*180/Math.PI)),i=Math.floor(index);
          const rate=rates[i]+(index-i)*(rates[Math.min(180,i+1)]-rates[i]);
          const v=.5-lat/Math.PI,u=.5+(lon-giantFlow.seed-rate*giantFlow.age)/(2*Math.PI);
          sampleMaterialUV(surface,u,v,sample);
          sampleMaterialUV(surface,u+(4*rate-2.399963229728653)/(2*Math.PI),v,cloudSample);
          const hood=id==='uranus'?uranusHood(Math.sin(lat),sz):0;
          for(let ch=0;ch<3;ch++){
            sample[ch]+=giantFlow.weight*(cloudSample[ch]-sample[ch]);
            if(hood)sample[ch]*=(1+hood*hoodGain[ch])**(1/2.2);
          }
        }
        else if (surface) sampleMaterial(surface, px, py, shape ? pz/len : pz / flattening, sample);
        else if (id === 'iapetus') {
          const ice = iapetusIceFraction(.5+Math.atan2(py,px)/(2*Math.PI),.5-Math.asin(Math.max(-1,Math.min(1,pz/len)))/Math.PI);
          const value = 255*(.04+.51*ice)**(1/2.2);
          sample[0]=value*(1.08-.08*ice); sample[1]=value; sample[2]=value*(.9+.1*ice);
        } else sample.set(flatColour!);
        if(inner && request.iceBand!=='cassini'){
          const grey=.213*sample[0]+.715*sample[1]+.072*sample[2];
          for(let c=0;c<3;c++)sample[c]=grey+.24*(sample[c]-grey);
        }
        if (survey) sampledSlopes(survey,px,py,shape || id==='enceladus' ? pz/Math.hypot(px,py,pz) : pz/flattening,sample);
        if (id==='mars' && shape?.patch) {
          const weight=patchWeight(shape.patch,.5+Math.atan2(py,px)/(2*Math.PI),.5-Math.asin(pz/len)/Math.PI);
          const u=Math.max(0,Math.min(1,(Math.hypot(sample[3],sample[4])-.08)/.52));
          const exposed=weight*u*u*(3-2*u), h=(len-1)*3396190;
          const metres=3396190*(grid ? grid.footprints[row*width+col] : Math.max(pitch,rowPitch)*surfaceSpan/Math.max(.002,mu));
          const warp=2.1*Math.sin((600*px+1100*pz)/len)+1.4*Math.sin(h*.013);
          const layer=.085*Math.cos(h*.041+warp)*Math.max(0,1-metres/120)+.045*Math.cos(h*.123-warp)*Math.max(0,1-metres/42);
          sample[0]*=1+exposed*(.61*(1+layer)-1);
          sample[1]*=1+exposed*(.72*(1+layer)-1);
          sample[2]*=1+exposed*(.84*(1+layer)-1);
        }
        if (feature) {
          if (!surface?.slopes) sample[3] = sample[4] = 0;
          sampleMoonFeature(feature, px, py, pz, sample);
        }
        if ((grain && !flatColour) || cloud || (survey?.detail && isIcySurface(id))) {
          const footprint = grid ? grid.footprints[row*width+col] : Math.max(pitch, rowPitch) * surfaceSpan / Math.max(shape?.nac ? .125 : 0.002, mu);
          if(survey?.detail)applySurveyDetail(survey,.5+Math.atan2(py,px)/(2*Math.PI),.5-Math.asin(Math.max(-1,Math.min(1,pz/len)))/Math.PI,sample,(id==='miranda'?uranianRadius(id):id==='mercury'?2440530:id==='enceladus'?254000:id==='rhea'?764050:id==='iapetus'?745700:1560800)*footprint);
          if (cloud) {
            const variation=1+cloud*cloudFilaments(px,py,pz/flattening,request.epochDay ?? 0,footprint);
            for(let ch=0;ch<3;ch++)sample[ch]*=variation;
          } else if (grain && !(shape && request.moving) && !(grid && id==='europa')) {
          const gain = shape && id==='io' ? 1 : grainGain;
          const materialRadius = materialBands ? len : 1;
          if(shape && id==='io')sampleIoRock(px/len,py/len,pz/len,grain[0],footprint,regolith,sample);
          else sampleRegolith(px/materialRadius,py/materialRadius,pz/materialRadius,grain[0],footprint,regolith,materialBands);
          if (facetRadius && footprint*facetRadius < iceFootprint && isIcySurface(id)) {
            facets ??= iceFacets(id);
            addIceFacets(facets,px,py,pz,facetRadius,footprint*facetRadius,regolith);
          }
          if(shape && isMartianMoon(id)){
            const metres=martianSites[id].radiusMetres;
            sampleMoonDust(px*metres,py*metres,pz*metres,footprint*metres,grain[0],id==='phobos'?1:.63,regolith);
          }
          const xy = Math.max(1e-8, Math.hypot(px, py));
          for (let ch = 0; ch < 3; ch++) sample[ch] *= 1+gain*(regolith[0]-1);
          sample[3] += gain*(-py * regolith[1] + px * regolith[2]) / xy;
          sample[4] += gain*(xy * regolith[3] - (pz * (px * regolith[1] + py * regolith[2])) / xy);
          }
        }
        const shine=request.shine;
        let reflected=0, mx=0, my=0, mz=0, peerScale=1, peerAngle=shine?.angularRadius??0;
        const elevation = (sx * px + sy * py + sz * nz) / len;
        if(shine){
          [mx,my,mz]=shine.direction;
          if(shine.rangeRadii){
            mx-=px/shine.rangeRadii; my-=py/shine.rangeRadii; mz-=pz/shine.rangeRadii;
            peerScale=1/Math.hypot(mx,my,mz);
            mx*=peerScale; my*=peerScale; mz*=peerScale;
            peerAngle=Math.asin(Math.min(1,Math.sin(peerAngle)*peerScale));
          }
          reflected=(mx*px+my*py+mz*nz)/len;
        }
        let cosine = elevation, emission = mu;
        if ((survey || surface?.slopes || feature || grain) && (cosine > 0 || finiteHorizon || !!shape)) {
          const east = sample[3],
            north = sample[4];
          const horizontal = Math.hypot(px, py);
          if ((east || north) && horizontal > 0.000001) {
            const alongEast = (sy * px - sx * py) / horizontal;
            const alongNorth = (sz * horizontal - (nz * (sx * px + sy * py)) / horizontal) / len;
            cosine = (cosine - east * alongEast - north * alongNorth) / Math.hypot(1, east, north);
            if(shine){
              const e=(my*px-mx*py)/horizontal, n=(mz*horizontal-nz*(mx*px+my*py)/horizontal)/len;
              reflected=(reflected-east*e-north*n)/Math.hypot(1,east,north);
            }
            if(phaseBands || id==='europa' || id === 'triton' || id === 'umbriel' || isImpactMoon(id) || id === 'moon' || id === 'mercury' || id === 'iapetus' || isMartianMoon(id)){
              const viewEast = (qy*px-qx*py)/horizontal;
              const viewNorth = (qz*horizontal-nz*(px*qx+py*qy)/horizontal)/len;
              emission = Math.max(0, (mu-(east*viewEast+north*viewNorth)/Math.sqrt(len2))/Math.hypot(1,east,north));
            }
          }
        }
        let lit = Math.max(0, cosine);
        const angularRadius = request.sunAngularRadius ?? 0;
        if ((finiteHorizon || venus || saturn || giantHaze) && Math.abs(cosine) < angularRadius) {
          const x = cosine / angularRadius,
            y = Math.sqrt(1 - x * x);
          lit = (cosine * (Math.acos(-x) + x * y) + (2 / 3) * angularRadius * y ** 3) / Math.PI;
        }
        if (!shape && finiteHorizon && elevation < angularRadius && angularRadius > 0) {
          // The spherical body occludes a rising finite star even on sun-facing crater walls.
          const h = Math.max(-1, elevation / angularRadius);
          const visible = (Math.acos(-h) + h * Math.sqrt(1 - h * h)) / Math.PI;
          lit = Math.min(lit, visible * Math.max(0, cosine + angularRadius));
        }
        if (saturn && lit>0) {
          const k = saturn.band === '727' ? .90 : .76;
          lit = lit**k * Math.max(.08,mu)**(k-1);
        }
        if (venus && lit>0) {
          const phase = Math.acos(Math.max(-1, Math.min(1, (qx*sx+qy*sy+qz*sz)/Math.sqrt(len2)))) * 180/Math.PI;
          const k = request.venusBand === 'uv365' ? venusDiskWeight(phase) : .16;
          lit += k * (2*lit/Math.max(.001,lit+mu) - lit);
        }
        if(id==='triton' && lit>0)
          lit=tritonReflectance(lit,cosine,emission,(qx*sx+qy*sy+qz*sz)/Math.sqrt(len2),angularRadius);
        if(phaseBands)lit=iceMoonScattering(id==='rhea'?'rhea':'dione',lit,emission,(qx*sx+qy*sy+qz*sz)/Math.sqrt(len2),phaseBands);
        const incidence=lit;
        if(scattering && !grid && lit>0 && !isImpactMoon(id))
          lit=scatteredLight(scattering,lit,incidence,emission);
        if(id==='umbriel' && lit>0)lit=lit**.67*Math.max(.13,emission)**(-.33);
        if(!grid && shape && (id==='europa'||isImpactMoon(id)) && lit>0)
          lit=iceScattering(id,lit,emission,(qx*sx+qy*sy+qz*sz)/Math.sqrt(len2),py/len);
        if(!grid && isMartianMoon(id) && lit>0)lit=martianScattering(id,lit,emission,(qx*sx+qy*sy+qz*sz)/Math.sqrt(len2));
        if(id === 'iapetus' && lit>0){
          const ice = Math.max(0, Math.min(1, ((sample[1]/255)**2.2-.04)/.51));
          lit += (.80-.40*ice)*(2*lit/Math.max(.05,lit+emission)-lit);
          if(survey?.colour)lit*=iapetusPhase((sample[1]/255)**2.2,(qx*sx+qy*sy+qz*sz)/Math.sqrt(len2));
        }
        if(shape && lit>0)lit*=shapeSunlight(shape,px,py,pz,sx,sy,sz,isPlutoBody(id)||id==='triton'||id==='mars'||id==='mercury'||id==='rhea'||id==='iapetus'||id==='moon'||isUranianMoon(id)||id==='europa'||id==='enceladus'||id==='dione'||inner||id==='io'||isMartianMoon(id)||isImpactMoon(id)?angularRadius:0,request.moving,grid?.scattering?.shadow?.offset,row*width+col);
        let neptuneTransmission=1;
        if(neptune && lit>0 && sz*pz<0 && Math.abs(sz)>1e-6){
          const t=-pz/sz, rx=px+t*sx, ry=py+t*sy, km=Math.hypot(rx,ry)*neptuneRadiusKm;
          if(km>40000 && km<65000){
            const spread=Math.max(footprint,2*t*angularRadius/Math.abs(sz))*neptuneRadiusKm;
            neptuneTransmission-=neptuneRingSample(km,spread,Math.atan2(ry,rx)-fraternite,
              request.ringDetector?.survey??2022,1,sz,sz).opacity;
          }
        }
        const ringShadow =
          id === 'saturn'
            ? saturnSurfaceLight(
                px,
                py,
                pz,
                sx,
                sy,
                sz,
                angularRadius,
                pitch * (lens ? surfaceSpan : 1) * 60268,
              )
            : profile
              ? uranusSurfaceLight(px,py,pz,sx,sy,sz,angularRadius,pitch*(lens?surfaceSpan:1),epsilonPeri!)
              : neptuneTransmission;
        if (request.blockers?.length && lit > 0)
          lit *= directLight(request.blockers, sunlight, request.sunAngularRadius ?? 0.00089, px, py, pz);
        if(ioDust && lit>0)lit*=Math.exp(-dustColumn(ioDust,[px,py,pz],sunlight,0,3));
        if(plume && lit>0)lit*=Math.exp(-plumeRay([px,py,pz],sunlight,0,3,plume.minutes,plume.ground));
        let surveyed=0;
        if(cycloneWest!==undefined && pz<0){
          const lon=Math.atan2(py,px),lat=Math.atan2(pz,Math.hypot(px,py));
          surveyed=vortexWeight(lon,lat,cycloneWest);
          const blend=.82*surveyed;
          if(blend>0){
            const loss=methane?0:(request.neptuneVortex??1)*deficitScale*vortexSample(lon,lat,cycloneWest,0);
            for(let ch=0;ch<3;ch++){
              const base=255*(methane?methaneContinuum:vortexContinuum[ch]);
              sample[ch]=(sample[ch]+blend*(base-sample[ch]))*(1-loss*vortexBands[ch])**(1/2.2);
            }
          }
        }
        if(neptune && lit>0){
          condensateShade(px,py,pz,pz<0 && cycloneWest!==undefined ? cycloneWest : ribbonWest,cloudLod+1,sx,sy,sz,cells);
          const textureShade=Math.max(.4,1+.48*(cells[0]-.5)-.28*cells[1]);
          lit*=(1+(1-.88*surveyed)*(textureShade-1))*(.24+.76*Math.exp(-ribbonColumn(px,py,pz,sx,sy,sz,flattening,0,4,ribbonWest,cloudLod,undefined,cycloneWest)));
        }
        const skyFill = Math.max(0,Math.min(1,(elevation+.06)/.38));
        const diffuse = giantHaze || id==='io' ? ((.0015+lit*ringShadow)*incidentGain)**(1/2.2) : isPlutoBody(id) || saturn || inner || (id==='dione' && !!survey?.colour) || isImpactMoon(id) || id==='europa' || venus || id==='uranus' || isUranianMoon(id) || id==='neptune' || id==='moon' || id==='triton' || id==='mercury' ? mercuryGain*(.0015+lit*ringShadow)**(1/2.2) : isMartianMoon(id) ? ((.0015+lit*ringShadow)*incidentGain)**(1/2.2) : id==='mars' ? (.0015+lit*ringShadow+.025*skyFill*skyFill*(3-2*skyFill))**(1/2.2) : exoplanet ? lit ** (1 / 2.2) : 0.045 + 0.99 * Math.pow(lit * ringShadow, 0.47);
        const mist = air || saturn ? 0 : haze * Math.pow(1 - mu, 3) * Math.sqrt(lit * ringShadow);
        r = sample[0] * lamp[0] * diffuse + 160 * mist;
        g = sample[1] * lamp[1] * diffuse + 162 * mist;
        blue = sample[2] * lamp[2] * diffuse + 182 * mist;
        if(saturn?.band==='indice'){r=sample[0];g=sample[1];blue=sample[2];}
        if(saturn?.band==='727')r=g=blue=sample[1]*diffuse+110*mist;
        if(methane)r=g=blue=sample[1]*diffuse+45*mist;
        const peerCosine=reflected;
        if(peerAngle)reflected=diskIncidence(reflected,peerAngle);
        if(id==='triton' && reflected>0)
          reflected=tritonReflectance(reflected,peerCosine,emission,(qx*mx+qy*my+qz*mz)/Math.sqrt(len2),peerAngle);
        if(shine?.rangeRadii && reflected>0)
          reflected *= peerScale*peerScale*(shape ? shapeSunlight(shape,px,py,pz,mx,my,mz,peerAngle,request.moving) : 1);
        grid?.scattering?.record(row*width+col,px,py,pz,sample,incidence,lit,mercuryGain,shine,reflected,incidentGain);
        if(phaseBands){
          const fill=(shine?.flux??0)*Math.max(0,reflected),direct=lit*ringShadow;
          r=sample[0]*(.0015+direct*phaseBands[0]+fill*(shine?.colour?.[0]??1))**(1/2.2);
          g=sample[1]*(.0015+direct*phaseBands[1]+fill*(shine?.colour?.[1]??1))**(1/2.2);
          blue=sample[2]*(.0015+direct*phaseBands[2]+fill*(shine?.colour?.[2]??1))**(1/2.2);
        }else if(shine && (reflected>0 || naturalNight)){
          const direct=(naturalNight ? 0 : .0015)+lit*ringShadow, fill=shine.flux*Math.max(0,reflected), colour=shine.colour??marsShineColour;
          r=sample[0]*((direct+fill*colour[0])*incidentGain)**(1/2.2);
          g=sample[1]*((direct+fill*colour[1])*incidentGain)**(1/2.2);
          blue=sample[2]*((direct+fill*colour[2])*incidentGain)**(1/2.2);
        }
        if (id === 'iapetus') {
          const direct=.0015+lit*ringShadow, fill=(shine?.flux??0)*Math.max(0,reflected);
          for(let ch=0;ch<3;ch++){
            const light=(direct+fill*(shine?.colour?.[ch]??1))*iapetusGain;
            const linear = (Math.max(0,sample[ch])/255)**2.2*light;
            const high = Math.max(0,linear-.70);
            sample[ch] = 255*(Math.min(.70,linear)+.30*high/(.30+high))**(1/2.2);
          }
          r=sample[0];g=sample[1];blue=sample[2];
        }
        if(inner && thermal){
          const horiz=Math.hypot(px,py),ux=px/len,uy=py/len,uz=pz/len;
          const ex=horiz>1e-8?px/horiz:1,ey=horiz>1e-8?py/horiz:0;
          const east=sample[3],north=sample[4],nlen=Math.hypot(1,east,north);
          const lon=Math.atan2(py,px);
          const solarHour=Math.atan2(uy-east*ex+north*uz*ey,ux+east*ey+north*uz*ex)-thermal.solarLon;
          icePropertyAt(inner,lon,Math.asin(Math.max(-1,Math.min(1,uz))),thermal.props);
          const kelvin=surfaceTemperature(thermal.props[0],thermal.props[1],(uz-north*horiz/len)/nlen,sz,solarHour,thermal.flux,thermal.frequency);
          iceHeatColour(kelvin,thermal.colour);[r,g,blue]=thermal.colour;
        }
        alpha = shape || (neptune && lens) ? 1 : Math.min(1, disc / (2 * pitch));
      }
      if(ioDust){
        const ray:Vec3=[qx,qy,qz];
        const tau=dustColumn(ioDust,[x,y,z],ray,frontDepth<eyeDepth?frontDepth:-Infinity,eyeDepth);
        if(tau>1e-6){
          const trans=Math.exp(-tau), bg=alpha*trans, total=1-trans+bg;
          const light=incidentGain*dustLight(ray,sunlight,request.shine?.flux??0);
          const blend=(channel:number,tint:number)=>255*((bg*(channel/255)**2.2+(1-trans)*light*tint)/total)**(1/2.2);
          r=blend(r,.63);g=blend(g,.73);blue=blend(blue,.87);alpha=total**(1/2.2);
        }
      }
      if(plume){
        const tau=plumeRay([x,y,z],[qx,qy,qz],frontDepth<eyeDepth?frontDepth:-Infinity,eyeDepth,plume.minutes,plume.ground,plume.light,plume.scatter);
        if(tau>1e-6){
          const trans=Math.exp(-tau),background=trans*alpha,total=1-trans+background;
          const light=plume.scatter[0]/tau;
          const blend=(v:number,albedo:number)=>255*((background*(v/255)**2.2+(1-trans)*light*albedo)/total)**(1/2.2);
          r=blend(r,.104);g=blend(g,.098);blue=blend(blue,.092);alpha=total**(1/2.2);
        }
      }
      const cloudTau=neptune ? ribbonColumn(x,y,z,qx,qy,qz,flattening,frontDepth<eyeDepth?frontDepth:-Infinity,eyeDepth,ribbonWest,cloudLod,cloudCentre,cycloneWest) : 0;
      if (air && !grid) {
        atmosphereColumn(x,y,z,qx,qy,qz,flattening,eyeDepth,alpha>0?frontDepth:-Infinity,sx,sy,sz,request.sunAngularRadius??.003,column,air,venusExtinction,hazeSun,cloudTau>.00001?cloudCentre[0]:undefined);
        if(column[0]<1){
          if(air===plutoAir)column[1]*=incidentGain;
          const background=alpha*column[0];
          // The forward-scattered aureole can carry more light than its extinction
          // alpha. Reserve headroom before encoding premultiplied display pixels.
          const cosine=dusk ? -(qx*sx+qy*sy+qz*sz)/Math.sqrt(len2) : 0;
          const weight=dusk ? twilightWeight(cosine) : 0;
          let total=1-column[0]+background;
          if(air===plutoAir)total=Math.min(1,Math.max(total,background+column[1]*air[5]));
          const dustRed=dusk?twilightColour(0,air[3],weight,dusk):0;
          const dustBlue=dusk?twilightColour(2,air[5],weight,dusk):0;
          if(dusk){
            // Preserve hue when the forward lobe is brighter than the thin
            // column's alpha. The opaque ground still hides the solar disc.
            const peak=Math.max(dustRed,dustBlue);
            total=Math.min(1,Math.max(total,background+dusk*column[1]*peak));
          }
          const beam=dusk && !alpha && !request.blockers?.length
            ? directBeam(dusk,cosine,request.sunAngularRadius??.003,Math.max(pitch,rowPitch)/Math.sqrt(len2),column[0]) : 0;
          total+=beam*(1-total);
          const display=(colour:number,air:number)=>255*(((background*(colour/255)**2.2+column[1]*air)*(1-beam)+beam)/total)**(1/2.2);
          const mono = venus && request.venusBand === 'uv365';
          if(dusk>0){
            r=display(r,dustRed);
            g=display(g,twilightColour(1,air[4],weight,dusk));
            blue=display(blue,dustBlue);
          }else if(methane)r=g=blue=display(g,.045);
          else if(saturn?.band==='727')r=g=blue=display(g,.3);
          else {r=display(r,air[3]);g=display(g,mono ? 1 : air[4]);blue=display(blue,mono ? 1 : air[5]);}
          alpha=giantHaze || saturn || neptune ? total : total**(1/2.2);
        }
      }
      if(cloudTau>.00001){
          const t=cloudCentre[0];
          const px=x+t*qx,py=y+t*qy,pz=z+t*qz,nz=pz*(1+stretch);
          const mu=(px*sx+py*sy+nz*sz)/Math.hypot(px,py,nz);
          const twilight=Math.max(0,Math.min(1,(mu+.035)/.255));
          condensateShade(px,py,pz,pz<0 && cycloneWest!==undefined ? cycloneWest : ribbonWest,cloudLod,sx,sy,sz,cells);
          const facet=Math.max(0,(mu-cells[1])/cells[2]);
          const sun=(.002+twilight*twilight*(3-2*twilight)*(.12+.21*Math.max(0,mu)+.75*facet)*(.78+.44*cells[0]))*
            (request.blockers?.length?directLight(request.blockers,sunlight,request.sunAngularRadius??.00015,px,py,pz):1);
          const trans=Math.exp(-cloudTau),background=trans*alpha,total=1-trans+background;
          const gain=cycloneWest!==undefined && !methane && pz<0 ? 1+alpha*((request.neptuneVortex??1)-1) : 1;
          const blend=(value:number,ice:number,haze:number)=>{
            const cloud=column[2]*ice*sun+column[3]*haze;
            const base=(value/255)**2.2,observed=((1-trans)*cloud+background*base)/total;
            return 255*Math.max(0,base+gain*(observed-base))**(1/2.2);
          };
          if(methane)r=g=blue=blend(g,.23,.045);
          else {r=blend(r,.93,neptuneAir[3]);g=blend(g,.96,neptuneAir[4]);blue=blend(blue,1,neptuneAir[5]);}
          alpha=total;
      }
      if (neptune && Math.abs(qz)>1e-7) {
        const depth = -z/qz;
        if (depth<eyeDepth && (frontDepth>=eyeDepth || depth>frontDepth)) {
          const rx=x+depth*qx, ry=y+depth*qy, radius=Math.hypot(rx,ry);
          if (radius>1.4 && radius<2.75) {
            const slope=(rx*qx+ry*qy)/qz;
            const grad=(axis: Vec3)=>(rx*axis[0]+ry*axis[1]-slope*axis[2])/radius;
            const scale=lens ? offsetScale-depth : planeScale*(1-depth*inv);
            const width=neptuneRadiusKm*Math.abs(scale)*Math.hypot(grad(right)*pitch,grad(up)*rowPitch);
            const norm=Math.sqrt(len2);
            const dust=neptuneRingSample(radius*neptuneRadiusKm,width,Math.atan2(ry,rx)-fraternite,
              request.ringDetector?.survey??2022,(qx*sx+qy*sy+qz*sz)/norm,qz/norm,sz);
            if (dust.opacity>0) {
              const signal=planetShadowsRing(rx,ry,1,sx,sy,flattening) ? 0 : dust.light*(request.ringDetector?.gain??1);
              const transmission=1-dust.opacity;
              const displayAlpha=Math.max(dust.opacity,Math.min(1,signal**(1/2.2)));
              const outAlpha=displayAlpha+alpha*(1-displayAlpha);
              const composite=(ch:number)=>255*Math.min(1,(signal+transmission*(ch*alpha/255)**2.2)**(1/2.2))/outAlpha;
              r=composite(r); g=composite(g); blue=composite(blue); alpha=outAlpha;
            }
          }
        }
      }
      let ringForeground = frontDepth < eyeDepth ? frontDepth : -Infinity;
      if (request.shepherds) {
        for (const moon of request.shepherds) {
          const t = shepherdHit(moon,x,y,z,qx,qy,qz,ringForeground,eyeDepth,sunlight,
            Math.max(pitch,rowPitch),offsetScale,lens ? 1 : planeScale*inv,moonGrain,moonPixel);
          if (t > ringForeground) {
            ringForeground=t; r=moonPixel[0]; g=moonPixel[1]; blue=moonPixel[2]; alpha=1;
          }
        }
      }
      if (profile && Math.abs(qz) > 0.0001 && (lens || Math.abs(fz) > 0.00001)) {
        const ringDepth = -z / qz;
        if (ringDepth > ringForeground && ringDepth < eyeDepth) {
          const rx = x + ringDepth * qx,
            ry = y + ringDepth * qy,
            rr = Math.hypot(rx, ry);
          const km = rr * profile.equatorialRadiusKm;
          if (rr > 1.03 && rr < discExtent(id)) {
            const radialDepth = (rx * qx + ry * qy) / qz;
            const gradU = (rx * right[0] + ry * right[1] - radialDepth * right[2]) / rr;
            const gradV = (rx * up[0] + ry * up[1] - radialDepth * up[2]) / rr;
            const footprint = Math.max(
              0.001,
              (lens ? offsetScale-ringDepth : planeScale * (1 - ringDepth * inv)) *
                profile.equatorialRadiusKm *
                Math.hypot(gradU * pitch, gradV * rowPitch),
            );
            const viewZ=qz/Math.sqrt(len2);
            const slab = id === 'saturn' ? saturnRingLight(km,footprint,viewZ,sz) : undefined;
            const epsilon = epsilonPeri ? epsilonSample(km,footprint,Math.atan2(ry,rx),epsilonPeri,viewZ,sz) : undefined;
            let otherOpacity=slab?.opacity ?? 0, through=slab?.light ?? 0;
            if(epsilonPeri) for(const band of uranusOtherBands) {
              const overlap=Math.min(km+footprint/2,band.outerKm)-Math.max(km-footprint/2,band.innerKm);
              if(overlap<=0)continue;
              const absorbed=overlap/footprint * -Math.expm1(-band.tau/Math.max(.001,Math.abs(viewZ)));
              otherOpacity+=absorbed;
              through+=absorbed*(sz*viewZ<0?Math.exp(-.5*band.tau/Math.max(.012,Math.abs(sz))):1);
            }
            const opacity=Math.min(1,otherOpacity+(epsilon?.opacity??0));
            if (opacity > 0) {
              const shadow = planetShadowsRing(rx, ry, 1, sx, sy, flattening);
              const light = slab ? .0006+saturnShine(rr,(rx*sx+ry*sy)/rr)+(shadow?0:1.5*through/opacity)
                : .025+(shadow?0:.075+Math.abs(sz)**.45*through/Math.max(.00001,otherOpacity));
              const shade = [220, 211, 194];
              if (id === 'saturn' && km >= cassini.innerKm && km <= cassini.outerKm) {
                const i = Math.min(
                  cassini.rgb.length - 1,
                  Math.floor(
                    ((km - cassini.innerKm) / (cassini.outerKm - cassini.innerKm)) * cassini.rgb.length,
                  ),
                );
                const sample = cassini.rgb[i];
                for (let ch = 0; ch < 3; ch++) shade[ch] *= ((sample >>> ((2 - ch) * 8)) & 255) / 128;
              } else if (id === 'uranus') {
                shade[0] = 255*.45;
                shade[1] = 255*.49;
                shade[2] = 255*.50;
              }
              const total = alpha + opacity * (1 - alpha);
              const background = alpha * (1 - opacity);
              const ringLight=shadow?0:(epsilon?.light??0);
              const composite=(ice:number,surface:number)=>255*((otherOpacity*(ice/255)**2.2*light+
                ringLight+background*(surface/255)**2.2)/total)**(1/2.2);
              r=composite(shade[0],r);g=composite(shade[1],g);blue=composite(shade[2],blue);
              alpha = total;
            }
          }
        }
      }
      const i = (row * width + col) * 4;
      if (id === 'saturn') {
        const peak = (Math.max(r, g, blue) / 255) ** 2.2;
        if (peak > 0.72) {
          const gain = ((0.72 + (0.28 * (peak - 0.72)) / (0.28 + peak - 0.72)) / peak) ** (1 / 2.2);
          r *= gain;
          g *= gain;
          blue *= gain;
        }
      }
      pixels[i] = r;
      pixels[i + 1] = g;
      pixels[i + 2] = blue;
      pixels[i + 3] = alpha * 255;
    }
  }
  return pixels;
}
