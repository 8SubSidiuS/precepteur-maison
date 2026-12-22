import shepherdGrid from './uranus-shepherds.json';
import { shepherdIds, shepherdAxes, type Shepherd, type ShepherdId } from './shepherdLight';
import { epsilonPeriapses, epsilonEdges, epsilonSample } from '../physics/uranusEpsilon';
import { isWundaModel, type WundaModel } from './wundaSurface';
import { transects, transectNormal, trackLimit, sectionsFor } from './uranianTransect';
import { planetariumUtcMs } from '../labs/planetarium';
import { planetAxes } from './planetFlight';
import { AU_METERS, SUN_NOMINAL_RADIUS_M } from '../physics/constants';
import { utcIsoToTdbSec } from '../physics/timeScales';
import { add3, cross3, dot3, norm3, normalize3, scale3, sub3 } from '../physics/ephemeris';
import type { Vec3 } from '../types';
import type { DiscRequest } from './flightDisc';
import { orbitReader } from './moonOrbit';
import { radiusAlong, type RadialShape } from './radialShape';
import { uranianAxes } from './uranianMoons';
import { uranusMoonShine } from './marsShine';
import { uranianPlace, isArielCanyon, type ArielCanyon, hasUranianSite, isUranianMoon, uranianRadius, type UranianMoonId } from './uranianSites';
import encounter from './uranus-encounter.json';

const firstUtcDay = (Date.UTC(1986, 0, 24) - planetariumUtcMs(0)) / 86400000;
export type EncounterBody = UranianMoonId | 'uranus';
const start = utcIsoToTdbSec('1986-01-24T00:00:00Z') / 86400;
const probe = orbitReader(encounter.voyager),
  sun = orbitReader(encounter.sun);
const satellites = {
  uranus: (): Vec3 => [0, 0, 0],
  miranda: orbitReader(encounter.miranda),
  ariel: orbitReader(encounter.ariel),
  umbriel: orbitReader(encounter.umbriel),
  titania: orbitReader(encounter.titania),
  oberon: orbitReader(encounter.oberon),
};
const shepherdOrbits = { cordelia: orbitReader(shepherdGrid.cordelia), ophelia: orbitReader(shepherdGrid.ophelia) };
const rad = Math.PI / 180;
const passes = new Map<EncounterBody, { minute: number; km: number }>();

export function closestPass(id: EncounterBody) {
  const cached = passes.get(id);
  if (cached) return cached;
  const range = (minute: number) => {
    const t = start + minute / 1440;
    return (norm3(sub3(probe(t), satellites[id](t))) * AU_METERS) / 1000;
  };
  let minute = 0,
    km = range(0);
  for (let t = 10; t < 1440; t += 10) {
    const d = range(t);
    if (d < km) {
      km = d;
      minute = t;
    }
  }
  const lower = Math.max(0, minute - 10),
    upper = Math.min(1439, minute + 10);
  for (let t = lower; t <= upper; t++) {
    const d = range(t);
    if (d < km) {
      km = d;
      minute = t;
    }
  }
  const pass = { minute, km };
  passes.set(id, pass);
  return pass;
}
// Green NAC exposure C2683629, 08:53 UTC to the nearest minute.
// Closest centre-to-centre sample at whole UTC minutes on 24 January.
// Independently evaluated with Horizons target 707 relative to 500@706.
export const shepherdPassMinute = 11*60+31;
export const oberonExposureMinute = 8 * 60 + 53;
export type EncounterVisit = {
  id: EncounterBody;
  view: 'sonde' | 'terrain' | 'limbe' | 'wunda' | 'epsilon';
  pair?: boolean;
  shepherd?: { id: ShepherdId; azimuth: number; elevation: number; range: number };
  unlit?: boolean;
  alongRing?: boolean;
  crossRing?: number;
  wundaModel?: WundaModel;
  place?: number;
  sky?: 'libre' | EncounterBody;
  tilt?: number;
  noFrost?: boolean;
  profileSection?: number;
  canyon?: ArielCanyon;
  exposure?: number;
  minute: number;
  altitude: number;
  bearing: number;
  zoom: number;
  track: number;
};
export function readEncounter(q: URLSearchParams): EncounterVisit {
  const raw = q.get('lune-uranus'),
    id = raw === 'uranus' || isUranianMoon(raw) ? raw : 'miranda';
  function read(key: string, lo: number, hi: number, fallback: number) {
    const s = q.get(key),
      n = Number(s);
    return s?.trim() && Number.isInteger(n) && n >= lo && n <= hi ? n : fallback;
  }
  const epsilon = id === 'uranus' && q.get('vue-uranus') === 'epsilon';
  const shepherdId = q.get('lune-epsilon');
  const shepherd = epsilon && (shepherdId === 'cordelia' || shepherdId === 'ophelia')
    ? { id: shepherdId as ShepherdId, azimuth: read('angle-berger',0,359,20), elevation: read('inclinaison-berger',-80,80,8), range: read('distance-berger',65,900,108) } : undefined;
  const limb = id === 'oberon' && q.get('vue-uranus') === 'limbe';
  const wunda = id === 'umbriel' && q.get('vue-uranus') === 'wunda';
  const terrain = hasUranianSite(id) && q.get('vue-uranus') === 'terrain';
  const place = terrain ? uranianPlace(id, Number(q.get('lieu-uranus')))?.code : undefined;
  const target = q.get('ciel-uranus');
  const sky = terrain && target !== id && (target === 'uranus' || target === 'libre' || isUranianMoon(target)) ? target : undefined;
  const canyon = q.get('canyon-ariel');
  const exposure = Number(q.get('pose-ariel'));
  const model = q.get('modele-wunda');
  const published = terrain && !place ? sectionsFor(id) : undefined;
  const letter = published ? q.get(published.key) : null;
  const index = published && letter?.length === 1 ? letter.charCodeAt(0) - published.firstLetter.charCodeAt(0) : -1;
  const profileSection = published && index >= 0 && index < published.tracks.length ? index : undefined;
  return {
    id,
    profileSection,
    place,
    sky,
    noFrost: terrain && q.get('givre-uranus')==='non' || undefined,
    tilt: sky === 'libre' ? read('inclinaison-uranus', -80, 85, 0) : undefined,
    shepherd,
    pair: epsilon && shepherdId === 'duo',
    canyon: !place && id === 'ariel' && terrain && isArielCanyon(canyon) ? canyon : undefined,
    exposure: id === 'ariel' && !terrain && [8,32,128].includes(exposure) ? exposure : undefined,
    wundaModel: !place && id === 'umbriel' && terrain && isWundaModel(model) ? model : undefined,
    ...(epsilon && {crossRing:read('traversee-epsilon',-60,60,0),unlit:q.get('face-epsilon')==='ombre',alongRing:q.get('cap-epsilon')==='oblique'}),
    view: epsilon ? 'epsilon' : wunda ? 'wunda' : limb ? 'limbe' : terrain ? 'terrain' : 'sonde',
    minute: read('minute-uranus', 0, 1439, epsilon && shepherdId==='duo' ? shepherdPassMinute : limb ? oberonExposureMinute : (wunda || (terrain && id === 'umbriel')) ? 706 : closestPass(id).minute),
    altitude: read('alt-uranus', 2, 60, 12),
    bearing: read('angle-uranus', 0, 360, epsilon ? 180 : hasUranianSite(id) ? transects[id].lookFrom : 70),
    track: hasUranianSite(id)
      ? read('coupe-uranus', -trackLimit(id, profileSection), trackLimit(id, profileSection), 0)
      : 0,
    zoom: read('zoom-uranus', 1, 4, 1),
  };
}
export function encounterFrame(visit: EncounterVisit, aspect: number, size: number, shape?: RadialShape) {
  const { id, view, minute, altitude, bearing } = visit,
    t = start + minute / 1440;
  const moon = satellites[id](t),
    axes = id === 'uranus' ? planetAxes('uranus', firstUtcDay + minute / 1440) : uranianAxes(id, t);
  const local = (v: Vec3): Vec3 => [dot3(v, axes.zero), dot3(v, axes.east), dot3(v, axes.north)];
  const range = sub3(probe(t), moon),
    km = (norm3(range) * AU_METERS) / 1000,
    radius = id === 'uranus' ? 25559 : uranianRadius(id) / 1000;
  const sunlight = sub3(sun(t), moon),
    solarRadius = SUN_NOMINAL_RADIUS_M / (norm3(sunlight) * AU_METERS);
  let front = normalize3(local(range)),
    up: Vec3 = [0, 0, 1],
    lens: DiscRequest['lens'],
    surveyCentre: Vec3 | undefined,
    panorama: {heading:number; tilt:number} | undefined;
  if (view === 'terrain' && hasUranianSite(id)) {
    surveyCentre = transectNormal(id, 0, visit.profileSection, visit.canyon, visit.place);
    const aim = transectNormal(id, visit.track, visit.profileSection, visit.canyon, visit.place),
      lon = Math.atan2(aim[1], aim[0]),
      az = bearing * rad;
    const east: Vec3 = [-Math.sin(lon), Math.cos(lon), 0],
      north = cross3(aim, east);
    const tangent = add3(scale3(north, Math.cos(az)), scale3(east, Math.sin(az)));
    // The horizontal offset keeps the mapped landmark in sight from every altitude.
    // Titania’s broad rim profiles need an oblique sightline that includes the horizon.
    const standoff = id === 'titania' && visit.profileSection !== undefined
      ? 23 + altitude * 3.2
      : (visit.profileSection === undefined ? 20 : 2.5) + altitude * 0.9;
    const angle = Math.min(0.26, standoff / radius);
    up = add3(scale3(aim, Math.cos(angle)), scale3(tangent, Math.sin(angle)));
    const ground = (n: Vec3) => (shape ? radiusAlong(shape, ...n) : 1);
    if (visit.sky) up = aim;
    const eye = scale3(up, ground(up) + altitude / radius);
    front = normalize3(sub3(eye, scale3(aim, ground(aim))));
    if (visit.sky) {
      // The centre of the virtual camera is directly above the transect.
      // Keep local north and elevation separate from the older orbit bearing.
      let heading = bearing, tilt = visit.tilt ?? 0;
      if (visit.sky !== 'libre' && visit.sky !== id) {
        const toTarget = sub3(local(sub3(satellites[visit.sky](t), moon)), scale3(eye, radius*1000/AU_METERS));
        heading = (360 + Math.atan2(dot3(toTarget,east),dot3(toTarget,north))/rad) % 360;
        const height = Math.asin(Math.max(-1,Math.min(1,dot3(normalize3(toTarget),aim))))/rad;
        // Leave the foreground in the lower part of the view where possible.
        tilt = Math.max(-7, Math.min(85, height - (visit.sky === 'uranus' ? 10 : 14)));
      }
      const horizontal = add3(scale3(north,Math.cos(heading*rad)),scale3(east,Math.sin(heading*rad)));
      front = add3(scale3(horizontal,-Math.cos(tilt*rad)),scale3(aim,-Math.sin(tilt*rad)));
      panorama = {heading,tilt};
    }
    const halfHeight = Math.tan(26 * rad) * Math.max(1, 1 / aspect);
    lens = { eye, halfWidth: halfHeight * aspect, halfHeight };
  }
  const sunLocal = normalize3(local(sunlight));
  const shepherds: Shepherd[] | undefined = id === 'uranus' ? shepherdIds.map(key => {
    const center = scale3(local(shepherdOrbits[key](t)), AU_METERS/(1000*radius));
    const radial = normalize3(center), east = normalize3(cross3([0,0,1],radial));
    const light = uranusMoonShine(scale3(center,-1),1,sunLocal);
    const [a,b] = shepherdAxes[key];
    return { id:key, center, radial, east, north:cross3(radial,east),
      invLong:radius/a, invShort:radius/b, fill:scale3(light.colour,light.flux) };
  }) : undefined;
  let separationKm: number | undefined;
  let shepherdInfo: { edgeKm:number; bearing:number } | undefined;
  let ring: { width:number; radius:number; transmission:number; profile:number[] } | undefined;
  if (id === 'uranus' && view === 'epsilon') {
    const peri = epsilonPeriapses(firstUtcDay + minute/1440);
    const tracked = shepherds?.find(m=>m.id===visit.shepherd?.id);
    const longitude = tracked ? Math.atan2(tracked.center[1],tracked.center[0]) : peri[1] - bearing*rad;
    const {inner,outer} = epsilonEdges(longitude,peri),width=outer-inner;
    const radiusKm=inner+width*(.5+(visit.crossRing??0)/100);
    const radial:Vec3=[Math.cos(longitude),Math.sin(longitude),0];
    const litSide = Math.sign(dot3(sunlight,axes.north)) || 1;
    up=[0,0,visit.unlit ? -litSide : litSide];
    const aim=scale3(radial,radiusKm/radius);
    const heading = visit.alongRing ? 42*rad : 0;
    const behind:Vec3=[Math.cos(longitude+heading),Math.sin(longitude+heading),0];
    let eye=add3(add3(aim,scale3(behind,320/radius)),scale3(up,80/radius));
    if (visit.pair && shepherds) {
      const [innerMoon,outerMoon] = shepherds;
      const chord = sub3(outerMoon.center,innerMoon.center);
      const middle = scale3(add3(innerMoon.center,outerMoon.center),.5);
      const az = Math.atan2(middle[1],middle[0])+(bearing-180)*rad;
      front = normalize3([.5*Math.cos(az),.5*Math.sin(az),litSide]);
      // Keep the outer shepherd above the inner one while their separation evolves.
      up = normalize3(chord);
      separationKm = norm3(chord)*radius;
      eye = add3(middle,scale3(front,.78*norm3(chord)/Math.tan(24*rad)));
    } else if (tracked && visit.shepherd) {
      const orbit = visit.shepherd.azimuth*rad, tilt=visit.shepherd.elevation*rad;
      const horizontal = add3(scale3(tracked.radial,Math.cos(orbit)),scale3(tracked.east,Math.sin(orbit)));
      up = [0,0,litSide];
      front = normalize3(add3(scale3(horizontal,Math.cos(tilt)),scale3(up,Math.sin(tilt))));
      eye = add3(tracked.center,scale3(front,visit.shepherd.range/radius));
      const rho = radius*Math.hypot(tracked.center[0],tracked.center[1]);
      shepherdInfo = { edgeKm: tracked.id==='cordelia' ? inner-rho : rho-outer,
        bearing: ((Math.round((peri[1]-longitude)/rad)%360)+360)%360 };
    } else front=normalize3(sub3(eye,aim));
    const halfHeight=Math.tan(24*rad)*Math.max(1,1/aspect)/visit.zoom;
    lens={eye,halfHeight,halfWidth:halfHeight*aspect};
    const transmission = (r:number) => 1-epsilonSample(r,width/128,longitude,peri,1,1).opacity;
    ring={width,radius:radiusKm,transmission:transmission(radiusKm),
      profile:Array.from({length:65},(_,i)=>transmission(inner+width*i/64))};
  }
  if ((view === 'limbe' && id === 'oberon') || (view === 'wunda' && id === 'umbriel')) {
    const site = transectNormal(id, 0);
    up = site; // Orient the local limb above the site in both close-ups.
    const eye = scale3(local(range), AU_METERS / (1000 * radius));
    const target = scale3(site, id === 'oberon' ? 1 + 4 / radius : 1);
    const line = sub3(eye, target);
    front = normalize3(line);
    const halfHeight = ((id === 'oberon' ? 48 : 90) / (km * visit.zoom)) * Math.max(1, 1 / aspect);
    // Start each ray on a plane two radii before the target. This preserves
    // Voyager's perspective without subtracting two large numbers on the GPU.
    const nearPlane = { center: add3(target, scale3(front, 2)), distance: norm3(line) - 2 };
    lens = { eye, nearPlane, halfHeight, halfWidth: halfHeight * aspect };
  }
  const right = normalize3(cross3(up, front));
  const extent = id === 'uranus' ? 2.12 : 1.025;
  const request: DiscRequest = {
    id,
    size,
    surveyCentre,
    measuredMoonOnly: view === 'terrain' && visit.noFrost,
    wundaModel: id === 'umbriel' && view === 'terrain' ? visit.wundaModel : undefined,
    right,
    up: cross3(front, right),
    front,
    sunlight: sunLocal,
    shepherds,
    sunAngularRadius: solarRadius,
    shine: id === 'uranus' ? undefined : {
      ...uranusMoonShine(local(scale3(moon,-1)),25559e3/AU_METERS,normalize3(local(sunlight))),
      rangeRadii: norm3(moon)*AU_METERS/(1000*radius),
    },
    incidentGain: id === 'ariel' && view === 'sonde' ? visit.exposure ?? 1 : 1,
    lens,
    extent,
    epochDay: firstUtcDay + minute / 1440,
    distanceRadii: km / radius,
    flattening: id === 'uranus' ? 24973 / 25559 : 1,
  };
  // Fixed telescope field per moon. A disc-centred projection keeps the limb
  // stable even at thousands of body radii on single-precision graphics cards.
  const baseField = 1.36 * Math.atan((extent / 1.025) * Math.tan(Math.asin(radius / closestPass(id).km)));
  const halfField = Math.atan(Math.tan(baseField) / visit.zoom);
  const diameterFraction = (extent * Math.tan(Math.asin(radius / km))) / Math.tan(halfField);
  const markers = separationKm !== undefined && lens && shepherds ? shepherds.map(m => {
    const line = sub3(m.center,lens!.eye), depth = -dot3(line,front);
    return {id:m.id, x:(1+dot3(line,right)/(depth*lens!.halfWidth))/2,
      y:(1-dot3(line,request.up)/(depth*lens!.halfHeight))/2};
  }) : undefined;
  // All positions share the Uranus-centred J2000 ecliptic frame of the
  // encounter ephemeris. Work in AU until passing into each local renderer.
  const scene = view === 'terrain' && id !== 'uranus' && lens ? {
    id, axes, t, moon, sun: sun(t), positions: satellites,
    eye: lens.eye, span: lens.halfHeight, panorama, shape, tracking: visit.sky
  } : undefined;
  return { request, scene, ring, shepherdInfo, separationKm, markers, km, diameterFraction, fieldDeg: (2 * (lens ? Math.atan(Math.min(lens.halfWidth,lens.halfHeight)) : halfField)) / rad };
}
