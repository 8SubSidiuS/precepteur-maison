'use client';
import {isUranianMoon,hasUranianRelief} from '@/engines/cosmos/renderer/uranianSites';
import { isMartianMoon } from '@/engines/cosmos/renderer/martianSites';
import {isSaturnMoon} from '@/engines/cosmos/renderer/saturnSites';
import { useEffect, useRef, useState } from 'react';
import {
  canRefineSky, drawFlightRaster, stillDiscPass, stillSkyPass,
  type FlightFrame, type TerrainCache,
  type FlightRaster,
} from '@/engines/cosmos/renderer/flightRaster';
import type { FibrePath } from '@/engines/cosmos/renderer/dustFibres';

import { RasterContinuation } from '@/engines/cosmos/renderer/rasterContinuation';
import { MotionBudget } from '@/engines/cosmos/renderer/motionBudget';
import { discDimensions } from '@/engines/cosmos/renderer/flightDisc';
import { type DustMap } from '@/engines/cosmos/renderer/localDust';
import { renderDustSky } from '@/engines/cosmos/renderer/localDustSky';
import { installCrabSurvey } from '@/engines/cosmos/renderer/crabSurvey';
import {getSolarSlopes,installSolarSlopes,observeSolarSlopes,isSurveyPlanet,loadSolarSlopes,type SolarSlopes} from '@/engines/cosmos/renderer/solarTerrain';
// One software disc per flight, retained even if its canvas leaves the frustum.
// Worker frames transfer ownership and cannot be retained here.
export type DiscCache = { signature?: string; frame?: FlightFrame };
type RasterJob = { discCache?: { current: DiscCache }; survey?:SolarSlopes; request: FlightRaster; signature: string; crabBytes?: ArrayBuffer; dustMap?: DustMap };
export function Raster({
  request,
  signature,
  className,
  onFibrePath,
  crabBytes,
  dustMap, surveyData, discCache,
}: {
  discCache?: RasterJob['discCache'];
  surveyData?:SolarSlopes;
  request: FlightRaster;
  crabBytes?: ArrayBuffer;
  dustMap?: DustMap;
  signature: string;
  className?: string;
  onFibrePath?: (path: FibrePath) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const body='id' in request && isSurveyPlanet(request.id) && ((request.id!=='titan'&&request.id!=='venus')||request.radarLayer)?request.id:null;
  const planet='size' in request && request.size>=(isUranianMoon(body) || body==='io' || body==='ganymede' || body==='callisto' || body==='europa' || body==='moon' || body==='triton' || isMartianMoon(body) || isSaturnMoon(body)?128:280)?body:null;
  const [loaded,setLoaded]=useState<SolarSlopes>();
  useEffect(()=>{
    if(!planet)return;
    let open=true;
    const load=()=>loadSolarSlopes(planet).then(s=>{if(open)setLoaded(getSolarSlopes(planet)??s);}).catch(()=>{});
    const unsubscribe=observeSolarSlopes(planet,setLoaded);
    void load();
    window.addEventListener('online',load);
    return ()=>{open=false;unsubscribe();window.removeEventListener('online',load);};
  },[planet]);
  const survey=surveyData?.id===body?surveyData:loaded?.id===body?loaded:undefined;
  const site=survey?.shape?.nac?.site;
  const frameKey=survey?signature+(site?'/nac-'+site:'')+'/relief':signature;
  const pathListener = useRef(onFibrePath);
  pathListener.current = onFibrePath;
  const send = useRef<((r: RasterJob) => void) | null>(null);
  useEffect(() => {
    const ctx = canvas.current?.getContext('2d');
    if (!ctx) return;
    let worker: Worker | null = null,
      pending: RasterJob | null = null,
      active: RasterJob | null = null;
    let uploaded:SolarSlopes | undefined;
    let hasLunarBase=false;
    const cache:TerrainCache={};
    let terrainReady=false;
    let backend: FlightFrame['backend'];
    let queued:RasterJob | null = null;
    let budget: MotionBudget | undefined;
    let target: string | undefined;
    const continuation = new RasterContinuation();
    let started = 0, raf = 0, cancelling = false;
    function prepare(job: RasterJob) {
      const r = job.request;
      if (!('id' in r) || !r.moving) return job;
      if (!worker && job.discCache) {
        // The cached Saturn disc includes the entire ring system. Allocate
        // a wider grid for the globe at its centre, at most 100 KiB.
        budget = undefined;
        target = undefined;
        return {...job, request: {...r, size: Math.min(r.id === 'saturn' ? 160 : 112, r.size)}};
      }
      const cloudTurn = !worker && !!cache.saturn?.accepts(r);
      const key = [r.id, backend, cloudTurn, !!job.survey,job.survey?.shape?.nac?.site, !!r.radarLayer,terrainReady].join('/');
      if (!budget || target !== key) {
        target = key;
        budget = worker && backend !== 'software'
          ? new MotionBudget(1100000, 480000, 32000)
          // On the main thread leave time for input and browser composition.
          // On irregular moons, reserve time for the star field and
          // input before moving up to the denser software terrain grid.
          : cloudTurn ? new MotionBudget(160000, 48000, 16000, 9)
          : !worker && r.id === 'saturn' && r.lens ? new MotionBudget(48000, 6200, 2500, 10)
          : terrainReady && !worker && (job.survey?.shape?.nac || isMartianMoon(r.id) || isUranianMoon(r.id) || r.id==='enceladus' || r.id==='io' || r.id==='europa' || r.id==='ganymede' || r.id==='callisto') ? new MotionBudget(300000, 64000, 18000, 8)
          : terrainReady ? new MotionBudget(worker ? 520000 : 300000, 92000, 18000, worker ? 25 : 13)
          : new MotionBudget(r.radarLayer ? 36000 : 108000, job.survey?.shape ? 12000 : 24000);
      }
      const {width,height} = discDimensions(r);
      const size = Math.max(1,Math.round(r.size * budget.scale(width,height)));
      return size === r.size ? job : {...job, request:{...r,size}};
    }
    let surveySent = false,
      dustSent = false, outerSent = false;
    function show(frame: FlightFrame, job: RasterJob) {
      if (!ctx) return;
      const {width, height} = frame;
      backend = frame.backend ?? 'software';
      terrainReady=!!frame.terrainReady;
      if (frame.detailStride) ctx.canvas.dataset.detailStride = String(frame.detailStride);
      else delete ctx.canvas.dataset.detailStride;
      if(frame.cloudTurn)ctx.canvas.dataset.cloudTurn='true';
      else delete ctx.canvas.dataset.cloudTurn;
      if(frame.terrainDrawn)ctx.canvas.dataset.terrainMesh='true';
      else delete ctx.canvas.dataset.terrainMesh;
      if (ctx.canvas.width !== width) ctx.canvas.width = width;
      if (ctx.canvas.height !== height) ctx.canvas.height = height;
      if ('bitmap' in frame) {
        ctx.clearRect(0, 0, width, height);
        ctx.drawImage(frame.bitmap, 0, 0);
        frame.bitmap.close();
      } else {
        ctx.putImageData(new ImageData(new Uint8ClampedArray(frame.buffer), width, height), 0, 0);
      }
      if (frame.path) pathListener.current?.(frame.path);
      const painted = job.request;
      if ('eye' in painted && painted.crabBand) ctx.canvas.dataset.crabBand = painted.crabBand;
      else delete ctx.canvas.dataset.crabBand;
      if ('eye' in painted && painted.dustMode) ctx.canvas.dataset.dustMode = painted.dustMode;
      else delete ctx.canvas.dataset.dustMode;
      if ('eye' in painted && painted.dustMode && job.dustMap?.outer) ctx.canvas.dataset.surveyRadius = String(job.dustMap.outer.radius);
      else delete ctx.canvas.dataset.surveyRadius;
      const site=job.survey?.shape?.nac?.site;
      if(site)ctx.canvas.dataset.nac=site;
      else delete ctx.canvas.dataset.nac;
      if(job.survey)ctx.canvas.dataset.solarTerrain=isUranianMoon(job.survey.id) ? (job.survey.id==='miranda' && job.survey.shape?.patch?'Voyager 2 · Miranda HD':job.survey.id==='titania' && job.survey.shape?.patch?'Voyager 2 · Titania HD':job.survey.id==='ariel' && job.survey.albedo?.width===3600?'Voyager 2 · Ariel HD':hasUranianRelief(job.survey.id)?'Voyager 2 · relief':'Voyager 2 · réflectance') : ({pluto:'New Horizons · Pluton',charon:'New Horizons · Charon',venus:'Magellan · altimétrie, stéréo et radar',titan:'Cassini · SAR et altimétrie',io:job.survey.shape?.regions?.some(s=>s.width>640)?'Voyager · Galileo · JunoCam HD':'Voyager · Galileo · JunoCam',ganymede:job.survey.shape?.regions?.some(s=>s.width>640)?'Voyager · Galileo · Juno HD':'Voyager · Galileo · Juno',callisto:job.survey.shape?.regions?.some(s=>s.width>640)?'Voyager · Galileo HD':'Voyager · Galileo',europa:job.survey.detail?.width===3072?'Galileo · USGS HD':'Galileo · USGS',moon:job.survey.shape?.width===4096?'LROC · LOLA HD':'LRO · LOLA',triton:job.survey.colour?'Voyager 2 · Triton HD':'Voyager 2',phobos:job.survey.albedo?.width===4096?'SPC · Phobos HD':'SPC',deimos:job.survey.albedo?.width===2048?'SPC · Déimos HD':'SPC',mars:job.survey.tesAlbedo?'MOLA · HRSC · TES':'MOLA',mercury:job.survey.mdisSpectrum?'MESSENGER · MDIS HD':'MESSENGER',enceladus:job.survey.shape?.surroundings?'Cassini ISS · Schenk · Park HD':job.survey.shape?'Cassini ISS · Schenk':'Cassini SPC',mimas:job.survey.colour?'Cassini ISS · Mimas HD':'Gaskell Q512',tethys:job.survey.colour?'Cassini ISS · Téthys HD':'Gaskell Q512',dione:job.survey.colour?'Cassini ISS · Dioné HD':'Gaskell Q512',rhea:job.survey.waterBand?'Cassini ISS · VIMS · Rhéa HD':'Cassini stéréo',iapetus:job.survey.colour?'Cassini ISS · Japet HD':'Cassini stéréo'})[job.survey.id];
      else delete ctx.canvas.dataset.solarTerrain;
      // Never acknowledge a requested HD pose using its interim mesh.
      ctx.canvas.dataset.frame = frame.preview ? job.signature+'/preview' : job.signature;
      ctx.canvas.dataset.backend = backend;
      if ('id' in painted) {
        if (painted.moving && !document.hidden) {
          const trackCadence = !worker && frame.terrainDrawn && (
            isMartianMoon(painted.id) || painted.id === 'europa' ||
            painted.id === 'ganymede' || painted.id === 'callisto'
          );
          budget?.observe(performance.now()-started, width*height, trackCadence ? started : undefined);
        }
      }
      ctx.canvas.dataset.painted = 'true';
      ctx.canvas.dataset.observing = 'eye' in painted ? (painted.observing ?? '') : painted.id;
    }
    function submit(job: RasterJob) {
      if (!worker) {
        // Only the most recent pose matters. Yield between strips of a large
        // still even on browsers with neither WebGL nor module workers.
        continuation.cancel();
        if ('id' in job.request && job.request.moving) {
          queued=job;
          if (!raf) raf = requestAnimationFrame(() => {
            raf=0;
            const latest=queued;
            queued=null;
            if(latest)dispatch(latest);
          });
          return;
        }
        cancelAnimationFrame(raf);
        raf=0;
        queued=null;
      }
      dispatch(job);
    }
    function dispatch(original: RasterJob) {
      if (worker && active) {
        pending = original;
        // A bookmark or a keyboard adjustment can replace one still pose
        // with another. Do not finish the obsolete refinement first.
        if (
          !cancelling &&
          (('id' in active.request && !active.request.moving) || canRefineSky(active.request)) &&
          (active.signature !== original.signature || active.survey !== original.survey)
        ) {
          cancelling = true;
          worker.postMessage('cancel');
        }
        return;
      }
      const job = prepare(original);
      started = performance.now();
      if (worker) {
        active = job;
        const payload = !surveySent && job.crabBytes ? job.crabBytes : undefined;
        // The worker already owns the lunar globe. Only clone the smaller
        // NAC buffer when moving between two local surveys or back to orbit.
        const layer=job.survey?.shape;
        const reuse=hasLunarBase && job.survey!==uploaded && uploaded?.id==='moon' && job.survey?.id==='moon'
          && layer && uploaded.shape?.bytes===layer.bytes;
        worker.postMessage({
          request: job.request,
          lunarLayers:reuse?(layer.nac?{nac:layer.nac,patch:layer.patch,regions:layer.regions,surroundings:layer.surroundings}:null):undefined,
          crabBytes: payload,
          solarSlopes:!reuse&&job.survey!==uploaded?job.survey:undefined,
          reddeningBytes: outerSent ? undefined : job.dustMap?.outer?.bytes,
          dustBytes: dustSent ? undefined : job.dustMap?.bytes,
        });
        if(job.survey){
          if(!reuse&&job.survey!==uploaded)hasLunarBase=job.survey.id==='moon'&&!layer?.nac;
          uploaded=job.survey;
        }
        if (job.dustMap?.outer) outerSent=true;
        if (job.dustMap) dustSent = true;
        if (payload) surveySent = true;
      } else {
        if(job.survey&&job.survey.id!=='moon')installSolarSlopes(job.survey);
        if (job.crabBytes) installCrabSurvey(job.crabBytes);
        const pass = 'id' in job.request
          ? job.request.moving ? null : stillDiscPass(job.request, true, cache)
          : canRefineSky(job.request) ? stillSkyPass(job.request, true) : null;
        if (pass) {
          const resume = () => {
            const frame = pass.next();
            if (frame.value) show(frame.value, job);
            if (!frame.done) continuation.schedule(resume);
          };
          resume();
          return;
        }
        if (job.discCache) {
          const saved = job.discCache.current;
          if (!saved.frame || saved.signature !== job.signature) {
            saved.frame = drawFlightRaster(job.request, true);
            saved.signature = job.signature;
          }
          show(saved.frame, job);
          return;
        }
        show(
          'eye' in job.request && job.request.dustMode && job.dustMap
            ? renderDustSky(job.request, job.dustMap, false)
            : drawFlightRaster(job.request, true, cache),
          job,
        );
      }
    }
    try {
      worker = new Worker(new URL('../../../engines/cosmos/renderer/flightDisc.worker.ts', import.meta.url), {
        type: 'module',
      });
      worker.onmessage = ({ data }) => {
        if (active && data && !cancelling) show(data, active);
        else data?.bitmap?.close();
        if (data?.preview) return;
        cancelling = false;
        active = null;
        if (pending) {
          const next = pending;
          pending = null;
          submit(next);
        }
      };
      worker.onerror = (event) => {
        event.preventDefault(); // This raster is retried below with the software renderer.
        worker?.terminate();
        worker = null;
        const next = pending ?? active;
        pending = null;
        active = null;
        if (next) submit(next);
      };
    } catch {
      worker = null;
    }
    send.current = submit;
    function closeWorker() {
      worker?.terminate();
      worker = null;
      pending = active = queued = null;
      continuation.close();
      cancelAnimationFrame(raf);
      send.current = null;
    }
    // Module workers can still be importing common chunks when navigation starts.
    // Keep them for bfcache; release them before the document goes away on reload.
    const onHide = (event:PageTransitionEvent) => { if (!event.persisted) closeWorker(); };
    window.addEventListener('pagehide',onHide);
    return () => {
      window.removeEventListener('pagehide',onHide);
      closeWorker();
    };
  }, []);
  const current = useRef(request);
  current.current = request;
  useEffect(() => {
    send.current?.({ request: current.current, signature:frameKey, crabBytes, dustMap, survey, discCache });
  }, [frameKey, crabBytes, dustMap,survey, discCache]);
  return <canvas ref={canvas} data-requested={frameKey} className={className} aria-hidden="true" />;
}
