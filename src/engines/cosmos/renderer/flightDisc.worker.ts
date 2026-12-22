import {withNac,type NacLayer} from './lunarNac';
import { installSolarSlopes, type SolarSlopes } from './solarTerrain';
import { acceleratedReflection } from './pleiadesGpu';
import { acceleratedHalley } from './halleyGpu';
import { acceleratedBlackHole } from './blackHoleGpu';
import { installCrabSurvey } from './crabSurvey';
import {
  canRefineSky,
  stillSkyPass,
  stillDiscPass,
  drawFlightRaster,
  type FlightRaster,
  type FlightFrame,
  type TerrainCache,
} from './flightRaster';
import { acceleratedGalaxy } from './galaxyGpu';
import { discDimensions } from './flightDisc';
import { RasterContinuation } from './rasterContinuation';
import { acceleratedPlanet } from './planetGpu';
import { fibrePath } from './dustFibres';
import { globuleLamp } from './molecularGlobules';

import { withOuterDust, parseDustMap, type DustMap } from './localDust';
import { renderDustSky } from './localDustSky';
let dustMap: DustMap | undefined;
export type FlightWorkerRequest = {
  request: FlightRaster;
  solarSlopes?: SolarSlopes;
  lunarLayers?:NacLayer|null;
  crabBytes?: ArrayBuffer;
  dustBytes?: ArrayBuffer;
  reddeningBytes?: ArrayBuffer;
};
const cache: TerrainCache = {};
let moonBase:SolarSlopes|undefined;
let suspended: ReturnType<typeof stillDiscPass | typeof stillSkyPass> | null = null;
const continuation = new RasterContinuation();
function resume() {
  if (!suspended) return;
  const frame = suspended.next();
  if (!frame.done) {
    if (frame.value) self.postMessage(frame.value, { transfer: [frame.value.buffer] });
    continuation.schedule(resume);
    return;
  }
  suspended = null;
  self.postMessage(frame.value, { transfer: [frame.value.buffer] });
}
self.onmessage = ({ data: job }: { data: FlightWorkerRequest | 'cancel' }) => {
  if (job === 'cancel') {
    // At most one job is in flight. If a synchronous frame already finished,
    // its reply is the acknowledgement and no second reply must be sent.
    if (suspended) {
      continuation.cancel();
      suspended = null;
      self.postMessage(null);
    }
    return;
  }
  if (job.solarSlopes) {
    moonBase=job.solarSlopes.id==='moon'?job.solarSlopes:undefined;
    installSolarSlopes(job.solarSlopes);
  }
  if(moonBase&&job.lunarLayers!==undefined)
    installSolarSlopes(job.lunarLayers?withNac(moonBase,job.lunarLayers):moonBase);
  if (job.dustBytes) dustMap = parseDustMap(job.dustBytes);
  if (job.reddeningBytes && dustMap) dustMap = withOuterDust(dustMap, job.reddeningBytes);
  if (job.crabBytes) installCrabSurvey(job.crabBytes);
  const data = job.request;
  const sky = 'eye' in data;
  if (sky && data.dustMode && dustMap) {
    const frame = renderDustSky(data, dustMap, true);
    self.postMessage(frame, { transfer: ['bitmap' in frame ? frame.bitmap : frame.buffer] });
    return;
  }
  const image = sky
    ? data.reflection !== undefined
      ? acceleratedReflection(data, !!data.observing)
      : data.halley
        ? acceleratedHalley(data.halley)
        : data.nucleus
          ? acceleratedBlackHole(data, data.nucleus)
          : acceleratedGalaxy(data)
    : acceleratedPlanet(data);
  if (!image && canRefineSky(data)) {
    suspended = stillSkyPass(data, false);
    resume();
    return;
  }
  if (!image && !sky && !data.moving) {
    suspended = stillDiscPass(data, false, cache);
    resume();
    return;
  }
  const frame: FlightFrame = image
    ? {
        ...(sky ? { width: data.width, height: data.height } : discDimensions(data)),
        ...(image instanceof ArrayBuffer ? { buffer: image } : { bitmap: image }),
        backend: 'webgl2',
        path: sky && data.requestFibrePath ? fibrePath(globuleLamp) : undefined,
      }
    : { ...drawFlightRaster(data, false, cache), backend: 'software' };
  self.postMessage(frame, { transfer: ['bitmap' in frame ? frame.bitmap : frame.buffer] });
};
