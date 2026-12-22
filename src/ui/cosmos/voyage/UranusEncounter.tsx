'use client';
import { shepherdNames } from '@/engines/cosmos/renderer/shepherdLight';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { transects, transectElevation, wundaBrightness, trackLimit, sectionsFor } from '@/engines/cosmos/renderer/uranianTransect';
import { wundaSurface } from '@/engines/cosmos/renderer/wundaSurface';
import { Maximize2, Orbit, X } from 'lucide-react';
import {
  closestPass,
  encounterFrame,
  oberonExposureMinute,
  readEncounter,
  type EncounterVisit,
} from '@/engines/cosmos/renderer/uranusEncounter';
import {
  arielCanyons, isArielCanyon,
  hasUranianSite,
  uranianIds,
  uranianNames,
  uranianSites, uranianPlaces, uranianPlace, uranianViewpoint,
} from '@/engines/cosmos/renderer/uranianSites';
import { getSolarSlopes, loadSolarSlopes } from '@/engines/cosmos/renderer/solarTerrain';
import { solarDiscPixels, solarLensPixels } from '@/engines/cosmos/renderer/solarDetail';
import { EpsilonSurvey } from './EpsilonSurvey';
import { UranianBackdrop } from './UranianBackdrop';
import { uranianSky } from '@/engines/cosmos/renderer/uranianSky';
import { Raster } from './FlightRasterCanvas';

const bodyNames = { uranus: 'Uranus', ...uranianNames };
const targets = ['uranus', ...uranianIds] as const;
const time = (minute: number) =>
  String(Math.floor(minute / 60)).padStart(2, '0') + ' h ' + String(minute % 60).padStart(2, '0');
const km = (value: number) => Math.round(value).toLocaleString('fr-FR');

function saveEncounter(next: EncounterVisit) {
  const q = new URL(location.href);
  for (const [k, v] of Object.entries({
    'lune-uranus': next.id,
    'vue-uranus': next.view,
    'minute-uranus': next.minute,
    'alt-uranus': next.altitude,
    'angle-uranus': next.bearing,
    'zoom-uranus': next.zoom,
    'coupe-uranus': Math.round(next.track),
  }))
    q.searchParams.set(k, String(v));
  for (const key of ['lune-epsilon','angle-berger','inclinaison-berger','distance-berger']) q.searchParams.delete(key);
  if(next.view==='epsilon'){
    if (next.pair) q.searchParams.set('lune-epsilon','duo');
    else if (next.shepherd) {
      q.searchParams.set('lune-epsilon',next.shepherd.id);
      q.searchParams.set('angle-berger',String(next.shepherd.azimuth));
      q.searchParams.set('inclinaison-berger',String(next.shepherd.elevation));
      q.searchParams.set('distance-berger',String(next.shepherd.range));
    }
    q.searchParams.set('traversee-epsilon',String(next.crossRing??0));
    if(next.alongRing)q.searchParams.set('cap-epsilon','oblique');else q.searchParams.delete('cap-epsilon');
    q.searchParams.set('face-epsilon',next.unlit?'ombre':'soleil');
  }else{
    q.searchParams.delete('traversee-epsilon');q.searchParams.delete('face-epsilon');q.searchParams.delete('cap-epsilon');
  }
  for (const [k,v] of Object.entries({
    'givre-uranus':next.noFrost?'non':undefined,'lieu-uranus':next.place,'ciel-uranus':next.sky,'inclinaison-uranus':next.sky==='libre'?next.tilt:undefined
  })) {
    if (v === undefined) q.searchParams.delete(k);
    else q.searchParams.set(k,String(v));
  }
  if (next.canyon) q.searchParams.set('canyon-ariel', next.canyon);
  else q.searchParams.delete('canyon-ariel');
  if (next.exposure) q.searchParams.set('pose-ariel', String(next.exposure));
  else q.searchParams.delete('pose-ariel');
  q.searchParams.delete('profil-inverness');
  q.searchParams.delete('profil-messina');
  const published = sectionsFor(next.id);
  if (published && next.profileSection !== undefined)
    q.searchParams.set(published.key, String.fromCharCode(published.firstLetter.charCodeAt(0) + next.profileSection));
  if (next.wundaModel) q.searchParams.set('modele-wunda', next.wundaModel);
  else q.searchParams.delete('modele-wunda');
  window.history.replaceState(null, '', q);
}

export function UranusEncounter({ onExit }: { onExit: () => void }) {
  const [visit, setVisit] = useState(() =>
    readEncounter(new URLSearchParams(typeof window === 'undefined' ? '' : location.search)),
  );
  const lastVisit = useRef(visit);
  const [immersive,setImmersive]=useState(false);
  const expand=useRef<HTMLButtonElement>(null), collapse=useRef<HTMLButtonElement>(null);
  function toggleInstruments(hide:boolean){
    setImmersive(hide);
    requestAnimationFrame(()=>(hide?collapse:expand).current?.focus({preventScroll:true}));
  }
  const playback = useRef<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [motionPixels, setMotionPixels] = useState(600000);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ visit: EncounterVisit; x: number; y: number; span: number } | null>(null);
  const [survey, setSurvey] = useState(() => getSolarSlopes(visit.id));
  const [failed, setFailed] = useState(false),
    [retry, setRetry] = useState(0),
    [moving, setMoving] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null),
    field = useRef<HTMLDivElement>(null),
    settle = useRef(0);
  const [viewport, setViewport] = useState({ w: 720, h: 420, density: 1 });
  useLayoutEffect(() => {
    const d = dialog.current!,
      f = field.current!,
      previous = document.activeElement;
    d.showModal();
    const resize = () =>
      setViewport({
        w: Math.max(1, f.clientWidth),
        h: Math.max(1, f.clientHeight),
        density: window.devicePixelRatio || 1,
      });
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(f);
    return () => {
      observer.disconnect();
      clearTimeout(settle.current);
      d.close();
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true });
    };
  }, []);
  useEffect(() => {
    let live = true;
    setFailed(false);
    setSurvey(getSolarSlopes(visit.id));
    const id = visit.id;
    if (id === 'uranus') return;
    const load = () =>
      loadSolarSlopes(id)
        .then((v) => {
          if (live) {
            setSurvey(v);
            setFailed(false);
          }
        })
        .catch(() => {
          if (live) setFailed(true);
        });
    void load();
    window.addEventListener('online', load);
    return () => {
      live = false;
      window.removeEventListener('online', load);
    };
  }, [visit.id, retry]);
  function change(next: EncounterVisit, drag = false, save = true) {
    if (playback.current !== null) {
      cancelAnimationFrame(playback.current);
      playback.current = null;
      setPlaying(false);
      next = { ...next, track: Math.round(next.track) };
    }
    if (next.view !== 'terrain' || next.id !== lastVisit.current.id)
      next={...next,place:undefined,sky:undefined,tilt:undefined,noFrost:undefined};
    if (next.view !== 'epsilon' && (next.shepherd || next.pair)) next = {...next,shepherd:undefined,pair:false};
    if (next.canyon && (next.id !== 'ariel' || next.view !== 'terrain')) next = { ...next, canyon: undefined };
    if (next.exposure && (next.id !== 'ariel' || next.view !== 'sonde')) next = { ...next, exposure: undefined };
    if (next.id !== 'umbriel' || next.view !== 'terrain') next = { ...next, wundaModel: undefined };
    if ((next.id !== lastVisit.current.id || next.view !== 'terrain') && next.profileSection !== undefined)
      next = { ...next, profileSection: undefined, track: 0 };
    lastVisit.current = next;
    setVisit(next);
    clearTimeout(settle.current);
    settle.current=0;
    setMoving(drag);
    // Updating Next history on each input re-renders the surrounding page.
    // The final pose is saved when the gesture ends.
    if (drag) {
      settle.current = window.setTimeout(() => {
        settle.current=0;
        setMoving(false);
        if(save)saveEncounter(next);
      }, 180);
    } else if(save) saveEncounter(next);
  }
  function playTransect() {
    const start = lastVisit.current;
    if (playback.current !== null) {
      change(start);
      return;
    }
    if (start.view !== 'terrain' || !hasUranianSite(start.id)) return;
    clearTimeout(settle.current);
    const end = trackLimit(start.id, start.profileSection);
    const from = start.track >= end ? -end : start.track;
    const began = performance.now();
    const canvas = field.current?.querySelector<HTMLCanvasElement>('.uranian-surface canvas');
    let nextFrame = began, lastSave = -Infinity, sampleStart = began;
    let paintedFrames = 0, previousPaint = canvas?.dataset.frame;
    setMotionPixels(600000);
    setPlaying(true);
    function advance(now: number) {
      const track = Math.min(end, from + (now-began)*2*end/24000);
      const next = { ...start, track };
      if (track >= end) {
        change(next);
        return;
      }
      const painted = canvas?.dataset.frame;
      if (painted && painted !== previousPaint) {
        paintedFrames++;
        previousPaint = painted;
      }
      if (now-sampleStart >= 1200) {
        const fps = 1000*paintedFrames/(now-sampleStart);
        if (fps < 27) setMotionPixels(pixels => Math.max(180000, Math.round(pixels*.75)));
        if (fps > 42) setMotionPixels(pixels => Math.min(600000, Math.round(pixels*1.15)));
        sampleStart = now;
        paintedFrames = 0;
      }
      // Carry the fractional refresh interval forward on both 60 and 120 Hz displays.
      // The raster worker retains only the newest pending camera position.
      if (now >= nextFrame) {
        const interval = 1000/60;
        nextFrame += (1 + Math.floor((now-nextFrame)/interval))*interval;
        lastVisit.current = next;
        setVisit(next);
        setMoving(true);
        if (now-lastSave >= 1000) {
          lastSave = now;
          saveEncounter(next);
        }
      }
      playback.current = requestAnimationFrame(advance);
    }
    playback.current = requestAnimationFrame(advance);
  }
  useEffect(() => {
    const stopWhenHidden = () => {
      if (document.hidden && playback.current !== null) change(lastVisit.current);
      else if(document.hidden && settle.current)saveEncounter(lastVisit.current);
    };
    document.addEventListener('visibilitychange', stopWhenHidden);
    return () => {
      document.removeEventListener('visibilitychange', stopWhenHidden);
      if (playback.current !== null) cancelAnimationFrame(playback.current);
    };
  }, []);
  function freeLook(base: EncounterVisit):EncounterVisit {
    if(!base.sky || base.sky==='libre')return base;
    const pose=frame.scene?.panorama;
    return {...base,sky:'libre',bearing:Math.round(pose?.heading??base.bearing)%360,tilt:Math.round(pose?.tilt??0)};
  }
  function pan(base:EncounterVisit, yaw:number,pitch:number,save=true){
    change({...base,bearing:(Math.round(base.bearing+yaw)%360+360)%360,
      tilt:Math.min(85,Math.max(-80,Math.round((base.tilt??0)+pitch)))},true,save);
  }
  function resetGesture() {
    const [a,b] = pointers.current.values();
    gesture.current = a ? { visit: b ? lastVisit.current : freeLook(lastVisit.current), x: a.x, y: a.y, span: b ? Math.hypot(a.x-b.x,a.y-b.y) : 0 } : null;
  }
  function steer(base: EncounterVisit, angle: number, distance: number, height: number, save = true) {
    if (base.view !== 'terrain' || !hasUranianSite(base.id)) return;
    const limit = trackLimit(base.id, base.profileSection);
    change({ ...base, bearing: (Math.round(angle) % 360 + 360) % 360,
      track: Math.max(-limit,Math.min(limit,Math.round(distance))),
      altitude: Math.max(2,Math.min(60,Math.round(height))) }, true, save);
  }
  function steerPair(base: EncounterVisit, angle:number, minute:number, zoom:number, save=true) {
    change({...base, bearing:(Math.round(angle)%360+360)%360, minute:Math.max(0,Math.min(1439,Math.round(minute))),
      zoom:Math.max(1,Math.min(4,Math.round(zoom)))},true,save);
  }
  function steerShepherd(base: EncounterVisit, azimuth:number, elevation:number, range:number, save=true) {
    if (!base.shepherd) return;
    change({...base, shepherd:{id:base.shepherd.id, azimuth:(Math.round(azimuth)%360+360)%360,
      elevation:Math.max(-80,Math.min(80,Math.round(elevation))), range:Math.max(65,Math.min(900,Math.round(range)))}},true,save);
  }
  function steerRing(base: EncounterVisit, angle: number, offset: number, zoom: number, save = true) {
    change(
      {
        ...base,
        bearing: ((Math.round(angle) % 360) + 360) % 360,
        crossRing: Math.max(-60, Math.min(60, Math.round(offset))),
        zoom: Math.max(1, Math.min(4, Math.round(zoom))),
      },
      true,
      save,
    );
  }
  function moveAcrossTerrain(event: React.PointerEvent<HTMLDivElement>) {
    const start = gesture.current;
    if (!start || !pointers.current.has(event.pointerId)) return;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const [a,b] = pointers.current.values();
    const base = start.visit;
    if (base.pair) {
      if (b && start.span>0) steerPair(base,base.bearing,base.minute,base.zoom*Math.hypot(a.x-b.x,a.y-b.y)/start.span,false);
      else steerPair(base,base.bearing-260*(a.x-start.x)/viewport.w,base.minute+360*(start.y-a.y)/viewport.h,base.zoom,false);
      return;
    }
    if(base.view==='epsilon' && base.shepherd) {
      const { azimuth, elevation, range } = base.shepherd;
      if (b && start.span>0) steerShepherd(base,azimuth,elevation,range*start.span/Math.max(1,Math.hypot(a.x-b.x,a.y-b.y)),false);
      else steerShepherd(base,azimuth-260*(a.x-start.x)/viewport.w,elevation+130*(a.y-start.y)/viewport.h,range,false);
      return;
    }
    if(base.view==='epsilon'){
      if(b && start.span>0){
        steerRing(base,base.bearing,base.crossRing??0,base.zoom*Math.hypot(a.x-b.x,a.y-b.y)/start.span,false);
      }else{
        steerRing(base,base.bearing-260*(a.x-start.x)/viewport.w,(base.crossRing??0)+120*(start.y-a.y)/viewport.h,base.zoom,false);
      }
      return;
    }
    if (!hasUranianSite(base.id)) return;
    if (b && start.span > 0) {
      const span = Math.max(1, Math.hypot(a.x-b.x,a.y-b.y));
      steer(base,base.bearing,base.track,base.altitude * start.span / span,false);
    } else if (base.sky) {
      pan(base,-120*(a.x-start.x)/viewport.w,90*(a.y-start.y)/viewport.h,false);
    } else {
      steer(base,base.bearing - 260 * (a.x-start.x)/viewport.w,
        base.track + 2 * trackLimit(base.id, base.profileSection) * (start.y-a.y)/viewport.h,base.altitude,false);
    }
  }
  function endGesture(event: React.PointerEvent<HTMLDivElement>) {
    if (!pointers.current.delete(event.pointerId)) return;
    resetGesture();
    if (!pointers.current.size) change(lastVisit.current);
  }
  function steerWithKeys(event: React.KeyboardEvent<HTMLDivElement>) {
    if (event.ctrlKey || event.altKey || event.metaKey) return;
    const base = lastVisit.current;
    if (base.view !== 'terrain' && base.view !== 'epsilon') return;
    const step = event.shiftKey ? 5 : 1;
    const moves: Record<string, [number,number,number]> = {
      ArrowLeft: [-3,0,0], ArrowRight: [3,0,0], ArrowUp: [0,1,0], ArrowDown: [0,-1,0],
      PageUp: [0,0,1], PageDown: [0,0,-1],
    };
    const delta = moves[event.key];
    if (!delta) return;
    event.preventDefault();
    if (base.pair) {
      steerPair(base,base.bearing+step*delta[0],base.minute+step*delta[1],base.zoom+delta[2]);
      return;
    }
    if(base.view==='epsilon' && base.shepherd) {
      steerShepherd(base,base.shepherd.azimuth+step*delta[0],base.shepherd.elevation+3*step*delta[1],base.shepherd.range-step*25*delta[2]);
      return;
    }
    if(base.view==='epsilon'){
      steerRing(base,base.bearing+step*delta[0],(base.crossRing??0)+step*delta[1],base.zoom+delta[2]);
      return;
    }
    if(base.sky && !delta[2]){
      pan(freeLook(base),step*delta[0],3*step*delta[1]);
      return;
    }
    steer(base,base.bearing+step*delta[0],base.track+step*delta[1],base.altitude+step*delta[2]);
  }
  const { id, minute, view, altitude, bearing } = visit;
  const active = survey?.id === id ? wundaSurface(survey, visit.wundaModel) : undefined;
  const frame = useMemo(
    () => encounterFrame(visit, viewport.w / viewport.h, 1, active?.shape),
    [visit, viewport, active],
  );
  const terrain = view === 'terrain',
    steerable = terrain || view === 'epsilon',
    limb = view === 'limbe',
    wunda = view === 'wunda',
    throughLens = terrain || limb || wunda || !!frame.ring,
    diameter = Math.max(2, Math.min(viewport.w, viewport.h) * frame.diameterFraction);
  const size = throughLens
    ? solarLensPixels(viewport.w, viewport.h, viewport.density, moving, playing ? motionPixels : undefined, immersive)
    : solarDiscPixels(diameter, viewport.density, moving, immersive);
  const sky=useMemo(()=>frame.scene?uranianSky(frame.scene,frame.request,viewport.w,viewport.h):undefined,[frame,viewport]);
  const tracked=sky?.bodies.find(b=>b.id===visit.sky);
  const reticle=tracked && tracked.id!=='uranus' && tracked.visible && !tracked.centreBlocked
    ? sky?.camera.project(tracked.direction) : undefined;
  const heading=Math.round(frame.scene?.panorama?.heading??bearing);
  const tilt=Math.round(frame.scene?.panorama?.tilt??0);
  const place=hasUranianSite(id)?uranianPlace(id,visit.place):undefined;
  const site = place ?? (id === 'ariel' && visit.canyon ? arielCanyons[visit.canyon] : hasUranianSite(id) ? uranianSites[id] : null);
  const viewpoint=hasUranianSite(id)?uranianPlace(id,uranianViewpoint[id]):undefined;
  const published = sectionsFor(id);
  const section = visit.profileSection === undefined ? undefined : published?.tracks[visit.profileSection];
  const sectionDistance = section ? ((visit.track + 100) / 200 * section.lengthM / 1000).toLocaleString('fr-FR', {maximumFractionDigits: 1}) : '';
  const profile = useMemo(() => {
    if (!terrain || !hasUranianSite(id) || !active?.shape) return null;
    const half = trackLimit(id, visit.profileSection);
    const optics = id === 'umbriel' && !visit.wundaModel && !!active.albedo;
    const heights = section ? section.elevationM.map(m => m/1000) : Array.from({ length: 2 * half + 1 }, (_, i) =>
      optics ? wundaBrightness(i - half, active.albedo!,visit.place) : transectElevation(id, i - half, active.shape!, visit.canyon, visit.place),
    );
    const bottom = Math.floor(Math.min(...heights) * 2) / 2,
      top = Math.max(bottom + 0.5, Math.ceil(Math.max(...heights) * 2) / 2);
    return {
      half,
      heights,
      optics,
      bottom,
      top,
      points: heights
        .map((km, i) => `${(100 * i) / (2 * half)},${32 - (30 * (km - bottom)) / (top - bottom)}`)
        .join(' '),
    };
  }, [terrain, id, active, visit.wundaModel, visit.profileSection, visit.canyon, visit.place, section]);
  const stamp = [
    id,
    'encounter',
    moving ? 'motion' : 'still',
    minute,
    view,
    bearing,
    visit.zoom,
    visit.track,
    visit.profileSection === undefined ? visit.wundaModel ?? 'reference' : (id === 'titania' ? 'messina-' : 'inverness-') + visit.profileSection,
    altitude,
    viewport.w,
    viewport.h,
    size,
    active ? 'hd' : 'base',
    ...(visit.noFrost ? ['sans-givre'] : []),
    ...(visit.place ? ['lieu',visit.place] : []),
    ...(visit.sky ? [visit.sky,visit.tilt??0] : []),
    ...(frame.ring ? [visit.alongRing?'oblique':'radial',visit.unlit?'ombre':'soleil',visit.crossRing??0] : []),
    ...(visit.pair ? ['duo'] : []),
    ...(visit.shepherd ? [visit.shepherd.id,visit.shepherd.azimuth,visit.shepherd.elevation,visit.shepherd.range] : []),
    ...(id === 'ariel' ? [visit.canyon ?? 'kra', visit.exposure ?? 1] : []),
  ].join('/');
  return (
    <dialog
      ref={dialog}
      className={'free-pilot fixed-framing halley-flight uranus-encounter'+(immersive?' clear-view':'')}
      aria-labelledby="uranus-encounter-title"
      onCancel={(e) => {
        e.preventDefault();
        if(immersive)toggleInstruments(false);else onExit();
      }}
    >
      <header className="pilot-header">
        <h2 id="uranus-encounter-title">
          <Orbit size={18} /> Voyager 2 à Uranus
        </h2>
        <span>24 janvier 1986</span>
        <button type="button" ref={expand} aria-label="Masquer les instruments" onClick={()=>toggleInstruments(true)}><Maximize2 size={18}/></button>
        <button type="button" aria-label="Quitter le survol" onClick={onExit}>
          <X size={18} />
        </button>
      </header>
      <div
        ref={field}
        className="pilot-field"
        data-orbitable={steerable || undefined}
        role={steerable ? 'group' : 'img'}
        tabIndex={steerable ? 0 : undefined}
        aria-describedby={frame.ring ? 'epsilon-flight-help' : terrain ? 'uranian-flight-help' : undefined}
        onKeyDown={steerWithKeys}
        onPointerDown={event => {
          if (!steerable || event.button !== 0 || pointers.current.size >= 2) return;
          if (playback.current !== null) change(lastVisit.current);
          event.currentTarget.focus({ preventScroll: true });
          event.currentTarget.setPointerCapture(event.pointerId);
          pointers.current.set(event.pointerId,{ x: event.clientX, y: event.clientY });
          resetGesture();
        }}
        onPointerMove={moveAcrossTerrain}
        onPointerUp={endGesture}
        onPointerCancel={endGesture}
        onLostPointerCapture={endGesture}
        aria-label={visit.pair ? 'Les deux lunes et l’anneau Épsilon' : visit.shepherd ? 'Survol de '+shepherdNames[visit.shepherd.id] : frame.ring ? 'Survol de l’anneau Épsilon' : terrain ? 'Survol de ' + site?.name : wunda ? 'Wunda depuis Voyager 2' : limb ? 'Silhouette de la montagne depuis Voyager 2' : 'Vue de ' + bodyNames[id] + ' depuis Voyager 2'}
      >
        {sky && <UranianBackdrop sky={sky} moon={id} minute={minute} density={viewport.density} moving={moving} immersive={immersive}/>}
        <div
          className={throughLens ? 'uranian-surface' : 'uranian-disc'}
          style={throughLens ? undefined : { width: diameter, height: diameter }}
          data-world={id}
        >
          <Raster request={{ ...frame.request, size, moving }} signature={stamp} />
        </div>
        {!immersive && reticle && tracked && <span className="uranian-reticle" style={{left:reticle.x,top:reticle.y}}>
          {bodyNames[tracked.id]}
        </span>}
        {!immersive && frame.markers?.filter(m=>m.x>.02 && m.x<.98 && m.y>.04 && m.y<.96).map(m=>
          <span className="shepherd-label" key={m.id} style={{left:(100*m.x)+'%',top:(100*m.y)+'%'}}>{shepherdNames[m.id]}</span>)}
        {!immersive && <><div className="halley-earth-readout">
          <strong>{visit.pair ? 'Cordélia et Ophélie' : visit.shepherd ? shepherdNames[visit.shepherd.id] : bodyNames[id]}</strong>
          <span>{visit.pair ? 'De chaque côté de l’anneau Épsilon' : visit.shepherd ? 'Près de l’anneau Épsilon' : frame.ring?'Survol imaginaire d’Épsilon':terrain ? site?.name : wunda ? 'Wunda depuis Voyager 2' : limb ? 'Le sommet vu depuis Voyager 2' : 'Depuis Voyager 2'}</span>
        </div>
        <span className="halley-distance">
          {frame.separationKm !== undefined ? km(frame.separationKm)+' km entre les lunes' : visit.shepherd ? km(visit.shepherd.range)+' km du centre de la lune' : frame.ring ? '80 km au-dessus des anneaux' : terrain ? altitude + ' km au-dessus du sol' : km(frame.km) + ' km du centre'} · {time(minute)} UTC
        </span></>}
      </div>
      {immersive && <button type="button" ref={collapse} className="pilot-instruments" onClick={()=>toggleInstruments(false)}>Afficher les instruments</button>}
      <section
        className="exo-instruments galactic-crossing halley-instruments"
        aria-label="Commandes du survol"
      >
        <div className="exo-rail" role="group" aria-label="Uranus et ses lunes">
          {targets.map((m) => (
            <button
              type="button"
              key={m}
              aria-pressed={id === m}
              onClick={() =>
                change({
                  ...visit,
                  id: m,
                  minute: closestPass(m).minute,
                  track: 0,
                  bearing: hasUranianSite(m) ? transects[m].lookFrom : 70,
                  view: 'sonde',
                })
              }
            >
              {bodyNames[m]}
            </button>
          ))}
        </div>
        <div className="exo-rail">
          <button type="button" aria-pressed={view === 'sonde' && !visit.exposure} onClick={() => change({ ...visit, view: 'sonde', exposure: undefined })}>
            Depuis la sonde
          </button>
          {id==='uranus' && <button type="button" aria-pressed={view==='epsilon' && !visit.shepherd && !visit.pair} onClick={()=>change({...visit,view:'epsilon',shepherd:undefined,pair:false,bearing:frame.shepherdInfo?.bearing??180,crossRing:0,unlit:false,alongRing:true,zoom:1})}>Survoler l’anneau Épsilon</button>}
          {id === 'ariel' && <button type="button" aria-pressed={view === 'sonde' && !!visit.exposure}
            onClick={() => change({ ...visit, view: 'sonde', minute: 1110, zoom: 2, exposure: 32 })}>
            Observer la nuit d’Ariel
          </button>}
          {id === 'oberon' && (
            <button type="button" aria-pressed={limb}
              onClick={() => change({ ...visit, view: 'limbe', zoom: 1, minute: oberonExposureMinute })}>
              Voir la haute montagne
            </button>
          )}
          {id === 'umbriel' && (
            <button type="button" aria-pressed={wunda}
              onClick={() => change({ ...visit, view: 'wunda', zoom: 1, minute: 706 })}>
              Voir le cratère Wunda
            </button>
          )}
          {site && (
            <button
              type="button"
              aria-pressed={terrain && !visit.sky}
              onClick={() => change({ ...visit, view: 'terrain',sky:undefined,tilt:undefined })}
            >
              Survoler {site.name}
            </button>
          )}
          <button
            type="button"
            onClick={() => change({ ...visit, minute: closestPass(id).minute, view: 'sonde', exposure: undefined })}
          >
            Au plus près
          </button>
        </div>
        {id === 'ariel' && view === 'sonde' && <label>
          Luminosité de l’image
          <select value={visit.exposure ?? 1} onChange={e => {
            const gain = Number(e.currentTarget.value);
            change({ ...visit, exposure: gain === 1 ? undefined : gain });
          }}>
            <option value={1}>Normale</option>
            {[8,32,128].map(gain => <option key={gain} value={gain}>× {gain}</option>)}
          </select>
        </label>}
        {id === 'ariel' && view === 'sonde' && visit.exposure && <p>
          La lumière d’Uranus éclaire un peu le côté d’Ariel où il fait nuit. En augmentant la luminosité, tu vois ce terrain. Les régions au Soleil deviennent alors trop claires.
        </p>}
        {hasUranianSite(id) && <label>
          Lieu à survoler
          <select value={visit.place??''} onChange={event=>{
            const code=Number(event.currentTarget.value);
            change({...visit,place:code||undefined,track:0,profileSection:undefined,canyon:undefined,wundaModel:undefined,view:'terrain'});
          }}>
            <option value="">Trajet proposé · {uranianSites[id].name}</option>
            {uranianPlaces[id].map(p=><option key={p.code} value={p.code}>{p.name}{p.kind==='AA'?' · cratère':''}</option>)}
          </select>
        </label>}
        {terrain && <label>
          Orientation de la caméra
          <select value={visit.sky??''} onChange={event=>{
            const key=event.currentTarget.value;
            const target=targets.find(m=>m!==id && m===key);
            change(key==='libre'?{...freeLook(visit),sky:'libre',tilt:visit.sky?tilt:0}:{...visit,sky:target,tilt:undefined});
          }}>
            <option value="">Voir le relief</option>
            <option value="libre">Regarder librement</option>
            {targets.filter(m=>m!==id).map(m=><option key={m} value={m}>Regarder {bodyNames[m]}</option>)}
          </select>
        </label>}
        {place && <p><a href={'https://planetarynames.wr.usgs.gov/Feature/'+place.code}>{place.name}</a> · {Math.abs(place.north).toLocaleString('fr-FR')}° {place.north<0?'S':'N'} · {place.east.toLocaleString('fr-FR')}° E.
          {id==='umbriel'||id==='oberon'?' On connaît la position de ce lieu. Là où le relief n’a pas été mesuré, le sol est dessiné lisse.':' Là où Voyager 2 n’a pas mesuré le relief, le sol est dessiné lisse.'}</p>}
        {tracked && <p data-tracked={tracked.id}>{bodyNames[tracked.id]} · hauteur dans le ciel : {tracked.elevation.toLocaleString('fr-FR',{maximumFractionDigits:1})}° · taille dans le ciel : {(2*tracked.apparentRadius).toLocaleString('fr-FR',{maximumFractionDigits:2})}°.
          {tracked.hidden?' Cet astre est sous l’horizon.':tracked.centreBlocked?' Le relief ou un autre astre cache son centre.':tracked.elevation<0?' Tu le vois quand même, car tu voles assez haut.':''}
          {tracked.id==='uranus' && tracked.centreBlocked && viewpoint && <button type="button" onClick={()=>change({
            ...visit,place:viewpoint.code,altitude:3,track:0,profileSection:undefined,canyon:undefined,wundaModel:undefined,
          })}>Voir Uranus d’un autre lieu</button>}</p>}
        {id === 'ariel' && terrain && !place && <label>
          Canyon à survoler
          <select value={visit.canyon ?? 'kra'} onChange={e => {
            const canyon = e.currentTarget.value;
            if (isArielCanyon(canyon)) change({ ...visit, canyon, track: 0, bearing: (arielCanyons[canyon].course+180)%360 });
          }}>
            {Object.entries(arielCanyons).map(([key, site]) => <option key={key} value={key}>{site.name}</option>)}
          </select>
        </label>}
        {published && terrain && !place && <label>
          Trajet sur {bodyNames[id]}
          <select value={visit.profileSection ?? 'centre'} onChange={event => {
            const value = event.currentTarget.value;
            change({ ...visit, profileSection: value === 'centre' ? undefined : Number(value), track: 0 });
          }}>
            <option value="centre">{id === 'miranda' ? 'Traversée d’Inverness Corona' : 'Traversée de Messina Chasmata'}</option>
            {published.tracks.map((track, i) => <option key={i} value={i}>
              Coupe {String.fromCharCode(published.firstLetter.charCodeAt(0)+i)} · {(track.lengthM/1000).toLocaleString('fr-FR', {maximumFractionDigits: 1})} km
            </option>)}
          </select>
        </label>}
        {wunda && <div className="exo-rail" role="group" aria-label="Observations de Wunda">
          {([18, 706, 707] as const).map(t =>
            <button type="button" key={t} aria-pressed={minute === t}
              onClick={() => change({ ...visit, minute: t })}>{time(t)} UTC</button>)}
        </div>}
        {id === 'umbriel' && throughLens && !place && <p>Wunda est un cratère d’Umbriel. Voyager 2 y a vu une matière claire, alors que le Soleil était très bas. On ne sait pas bien de quoi elle est faite, ni quel est le relief exact du cratère.</p>}
        {id === 'umbriel' && terrain && !place && <>
          <div className="exo-rail" role="group" aria-label="Relief de Wunda">
            {([[undefined, 'Sol lisse'], ['glace-50', 'Glace de 50 km'], ['glace-100', 'Glace de 100 km']] as const).map(([model, label]) =>
              <button type="button" key={label} aria-pressed={visit.wundaModel === model}
                onClick={() => change({ ...visit, wundaModel: model })}>{label}</button>)}
          </div>
          {visit.wundaModel && <p>Ce relief est simulé : c’est le cratère 35 à 45 minutes après le choc. On suppose ici que la lune est couverte d’une couche de glace de cette épaisseur.</p>}
        </>}
        {frame.ring && <EpsilonSurvey visit={visit} ring={frame.ring} separationKm={frame.separationKm} shepherdInfo={frame.shepherdInfo} change={change}/>}
        <label>
          Heure du passage (UTC)
          <input
            type="range"
            min="0"
            max="1439"
            value={minute}
            onChange={(e) => change({ ...visit, minute: Number(e.currentTarget.value) }, true)}
          />
          <output>{time(minute)}</output>
        </label>
        {!terrain && (
          <label>
            Zoom
            <input
              type="range"
              min="1"
              max="4"
              value={visit.zoom}
              onChange={(e) => change({ ...visit, zoom: Number(e.currentTarget.value) }, true)}
            />
            <output>× {visit.zoom}</output>
          </label>
        )}
        {terrain && <p id="uranian-flight-help">{visit.sky?'Glisse sur le paysage pour regarder librement autour de toi. Utilise la coupe pour avancer.':'Glisse sur le paysage pour tourner autour du lieu ou avancer le long de la coupe.'} Pince avec deux doigts pour changer d’altitude. Au clavier, utilise les flèches et les touches Page haut et Page bas.</p>}
        {id === 'oberon' && throughLens && !place && <p>Ce sommet s’élève à environ 11 km. Voyager 2 l’a vu de côté le 24 janvier 1986. Sa silhouette vient de quatre photos. Le reste de ses pentes est simulé.</p>}
        {terrain && (
          <>
            <label>
              Altitude de survol
              <input
                type="range"
                min="2"
                max="60"
                value={altitude}
                onChange={(e) => change({ ...visit, altitude: Number(e.currentTarget.value) }, true)}
              />
              <output>{altitude} km</output>
            </label>
            <label>
              {visit.sky?'Direction du regard (0° : nord)':'Tourner autour du lieu'}
              <input
                type="range"
                min="0"
                max="360"
                value={heading}
                onChange={(e) => change({ ...freeLook(visit), bearing: Number(e.currentTarget.value) }, true)}
              />
              <output>{heading}°</output>
            </label>
            {visit.sky && <label>
              Regarder plus haut ou plus bas
              <input type="range" min="-80" max="85" value={tilt}
                onChange={e=>change({...freeLook(visit),tilt:Number(e.currentTarget.value)},true)}/>
              <output>{tilt}°</output>
            </label>}
          </>
        )}
        {terrain && <button type="button" aria-pressed={!visit.noFrost} onClick={()=>change({...visit,noFrost:visit.noFrost?undefined:true})}>
          Givre simulé
        </button>}
        {profile && <button type="button" onClick={playTransect}>
          {playing ? 'Mettre le survol en pause' : 'Parcourir la coupe'}
        </button>}
        {profile && (
          <label className="uranus-profile">
            {profile.optics ? 'Luminosité le long de la coupe' : visit.wundaModel ? 'Coupe du cratère simulé' : section && id === 'titania' ? 'Hauteur par rapport au départ de la coupe' : section ? 'Altitude le long de la coupe' : 'Coupe du terrain'}{' '}
            <span className="uranus-profile-track">
              <svg viewBox="0 0 100 34" preserveAspectRatio="none" aria-hidden="true">
                <polygon points={'0,34 ' + profile.points + ' 100,34'} fill="#49616a" />
                <polyline
                  points={profile.points}
                  fill="none"
                  stroke="#c3dcdf"
                  strokeWidth="1.4"
                  vectorEffect="non-scaling-stroke"
                />
                <line
                  x1={50 + (50 * visit.track) / profile.half}
                  x2={50 + (50 * visit.track) / profile.half}
                  y1="0"
                  y2="34"
                  stroke="#f2ca85"
                  strokeWidth="2"
                  vectorEffect="non-scaling-stroke"
                />
              </svg>
              <span className="uranus-profile-scale" aria-hidden="true">
                {profile.top.toLocaleString('fr-FR')} {profile.optics ? '×' : 'km'}
                <br />
                {profile.bottom.toLocaleString('fr-FR')} {profile.optics ? '×' : 'km'}
              </span>
              <input
                type="range"
                aria-label="Position sur la coupe du terrain"
                min={-profile.half}
                max={profile.half}
                value={Math.round(visit.track)}
                aria-valuetext={section ? sectionDistance + ' km depuis le début de la coupe' : Math.round(visit.track) + ' km du centre du lieu'}
                onChange={(e) => change({ ...visit, track: Number(e.currentTarget.value) }, true)}
              />
            </span>
            <output>
              {section ? sectionDistance + ' km depuis le départ' : (visit.track > 0 ? '+' : '') + Math.round(visit.track) + ' km'} · {profile.optics ? 'luminosité' : 'relief'}{' '}
              {profile.heights[Math.round(visit.track) + profile.half].toLocaleString('fr-FR', {
                maximumFractionDigits: 2,
              })}{' '}
              {profile.optics ? '× la plaine' : 'km'}
            </output>
          </label>
        )}
        {failed && (
          <p role="status">
            Le relief ne s’est pas chargé.{' '}
            <button type="button" onClick={() => setRetry((n) => n + 1)}>
              Réessayer
            </button>
          </p>
        )}
        <details>
          <summary>Comment cette vue est-elle calculée ?</summary>
          {terrain && <p>Le ciel est celui de ce lieu, le 24 janvier 1986. Les étoiles viennent du catalogue Hipparcos. Les plus faibles sont éclaircies pour que tu les voies. Une direction de 0° vise le nord, 90° l’est. La hauteur d’un astre se compte depuis l’horizon. « Givre simulé » montre ou cache les petits détails du sol ajoutés par l’ordinateur. Les altitudes et l’éclairage ne changent pas.</p>}
          <p>
            {visit.pair ? 'La caméra imaginaire vise le milieu entre les deux lunes. Elle recule ou avance pour les garder toutes les deux dans l’image quand le zoom est au minimum. La distance affichée est celle qui sépare leurs centres.' : visit.shepherd ? 'La caméra suit la lune. Sa position est calculée par le JPL, un centre de la NASA. Sa forme allongée a été estimée d’après son éclat. Son côté le plus long pointe vers Uranus. Le grain du sol est simulé. La lumière vient du Soleil et d’Uranus, qui renvoie une partie de la lumière du Soleil.' : frame.ring ? 'La caméra imaginaire vole à 80 km au-dessus de l’anneau. Épsilon n’est pas tout à fait rond. Là où il est le plus loin d’Uranus, il est aussi le plus large. Voyager 2 a mesuré sa transparence à quatre endroits. Entre ces mesures, l’ordinateur l’estime d’après la largeur de l’anneau. Il estime aussi la lumière renvoyée par ses morceaux très sombres.' : terrain && id === 'umbriel' && place ? 'La coupe montre si le sol est clair ou sombre. Elle ne montre pas sa hauteur, qui n’est pas connue.' : terrain && id === 'umbriel' && !place ? 'Avec « Sol lisse », la coupe montre si le sol est plus clair ou plus sombre que les plaines voisines. Choisis une épaisseur de glace pour explorer un relief possible et ses ombres.'
              : section && id === 'titania' ? 'La caméra suit une falaise de Messina Chasmata, un grand ensemble de canyons. Le dessin donne la hauteur du sol par rapport au départ de la coupe.'
              : section ? 'La caméra suit la coupe choisie, au nord-est d’Inverness Corona, une région de crêtes et de creux. Le dessin donne l’altitude du sol. Déplace le curseur pour retrouver chaque crête dans le paysage.'
              : terrain
              ? 'Tu pilotes une caméra imaginaire au-dessus du sol. Déplace le repère sur la coupe pour suivre les creux et les crêtes. L’altitude 0 correspond à la forme générale de la lune.'
              : wunda ? 'Les trois heures proposées sont celles de vraies photos de Voyager 2, à la minute près. La caméra garde le cratère au centre et le bord d’Umbriel en haut.'
              : limb ? 'La caméra vise la montagne depuis la place de Voyager 2. À 8 h 53 UTC, le sommet se détache sur le ciel. Change l’heure pour le voir disparaître derrière l’horizon.'
              : 'La caméra suit l’astre depuis la place de Voyager 2. Le nord est en haut. L’image montre un morceau de ciel large de ' +
                frame.fieldDeg.toLocaleString('fr-FR', { maximumFractionDigits: 2 }) +
                '° sur le petit côté de l’écran.'}{' '}
            La position du Soleil et les distances sont calculées pour l’heure affichée. C’est l’heure UTC, commune à toute la planète.
          </p>
          <p>
            {id === 'uranus'
              ? 'Uranus, un peu aplatie, et ses anneaux sont vus sous leur angle réel. Les nuages sont simulés, mais ils avancent avec les vents mesurés. La brume du pôle devient plus claire quand l’été approche.'
              : id === 'titania'
                ? 'Les deux bords de Messina Chasmata viennent des mesures de Beddingfield et ses collègues, faites sur des photos de Voyager 2. Chaque point de ces photos représente environ 3 km. Sept coupes suivent les crêtes. Plus loin, les hauteurs viennent de la carte de Schenk et Moore.'
              : id === 'ariel'
                ? 'Voyager 2 a mesuré si la glace est claire ou sombre. Les cartes de Schenk et Moore donnent le relief. Au nord, l’image est moins précise, car il y avait peu de lumière. Là où la sonde n’a rien vu, la glace a l’éclat moyen de la lune.'
              : id === 'miranda'
                ? 'Les falaises du nord-est d’Inverness Corona viennent des mesures de Beddingfield et ses collègues, faites sur des photos de Voyager 2. Chaque point de ces photos représente 240 à 280 m. L’ordinateur éclaire ce relief en 3D. Les zones de glace claires ou sombres ont été vues sur deux photos. Les autres reliefs viennent des cartes de Schenk et Moore.'
              : id === 'oberon'
                ? 'La silhouette de la montagne a été mesurée sur le bord éclairé d’Obéron. L’ordinateur place le sommet à l’endroit le plus probable. Autour de la montagne, le sol est dessiné lisse.'
              : id === 'umbriel' ? 'L’éclat du sol de Wunda vient de trois photos de Voyager 2. Avec « Sol lisse », la lune est dessinée comme une boule parfaite. Les deux autres reliefs viennent de simulations du choc qui a creusé le cratère.'
              : site
                ? 'Les hauteurs viennent des cartes de Paul Schenk et Jeffrey Moore. Là où rien n’a été mesuré, le sol est dessiné lisse.'
                : 'Les zones claires et sombres viennent de Voyager 2, pour la partie que la sonde a vue. Le globe est dessiné lisse.'}{' '}
            {id !== 'uranus' && 'Pendant le passage de la sonde, il faisait nuit au nord. L’ordinateur calcule aussi la lumière renvoyée par Uranus, d’après sa distance et sa partie éclairée. Le grain fin du sol est simulé.'}
          </p>
          <p>
            {id === 'uranus' ? (
              <>
                <a href="https://www.lpi.usra.edu/opag/meetings/nov2022/presentations/0815_Simon_V2.pdf">Dimensions des lunes bergères</a> · <a href="https://arxiv.org/abs/2401.04634">Orbites des bords d’Épsilon</a> · <a href="https://pds-rings.seti.org/voyager/pps/profiles.html">Transparence des anneaux mesurée par Voyager 2</a> · <a href="https://doi.org/10.1016/j.icarus.2015.05.029">Vents d’Uranus</a> ·{' '}
                <a href="https://doi.org/10.1093/mnras/stad3761">Couleurs selon les saisons</a>
              </>
            ) : (
              <>
                <a href="https://doi.org/10.6084/m9.figshare.12917592.v1">Cartes de Voyager 2</a> ·{' '}
                <a href="https://doi.org/10.3847/PSJ/ae4a1b">Couleurs des lunes</a>
                {id === 'umbriel' && <> · <a href="https://doi.org/10.3847/PSJ/adec97">Observations de Wunda</a> · <a href="https://doi.org/10.1029/2025JE009282">Simulations de l’impact</a></>}
                {id === 'titania' && <> · <a href="https://doi.org/10.3847/PSJ/ad0367">Relief et coupes de Messina</a></>}
                {id === 'ariel' && <> · <a href="https://doi.org/10.3847/PSJ/ac63d1">Relief des canyons</a> · <a href="https://www.lpi.usra.edu/meetings/lpsc2008/pdf/1362.pdf">Observations du côté nuit</a></>}
                {id === 'miranda' && <> · <a href="https://doi.org/10.5281/zenodo.7847271">Relief et coupes d’Inverness</a></>}
                {id === 'oberon' && <> · <a href="https://doi.org/10.3847/PSJ/adec97">Mesures de la montagne</a></>}
              </>
            )}{' '}
            · <a href="https://ssd.jpl.nasa.gov/horizons/">Positions calculées par la NASA (JPL)</a>
          </p>
        </details>
      </section>
    </dialog>
  );
}
