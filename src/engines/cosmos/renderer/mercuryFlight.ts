import { getPlanetariumState, planetariumDays } from '../labs/planetarium';
import { AU_METERS } from '../physics/constants';
import { add3, cross3, dot3, norm3, normalize3, scale3, sub3 } from '../physics/ephemeris';
import type { Vec3 } from '../types';
import { planetAxes, type FlightWorld, type ObserverPose } from './planetFlight';
import { getSolarSlopes } from './solarTerrain';
import { intersectShape, radiusAlong, type RadialShape } from './radialShape';

export type MercuryVisit = { view: 'bassin' | 'anneau' | 'hokusai'; trackKm: number; heightM: number; bearingDeg?: number };
export const raditladiOverview: MercuryVisit = { view: 'bassin', trackKm: 18, heightM: 950, bearingDeg: 340 };
export const hokusaiOverview: MercuryVisit = { view:'hokusai',trackKm:0,heightM:230000,bearingDeg:206 };
export const hokusaiRangeKm=700;
export const mercuryVisitKeys = ['vue-mercure', 'trajet-mercure', 'hauteur-mercure', 'azimut-mercure'] as const;
export function validMercuryVisit(value: unknown): value is MercuryVisit {
  const v = value as MercuryVisit | null;
  return (
    !!v &&
    ['bassin', 'anneau', 'hokusai'].includes(v.view) &&
    Number.isFinite(v.trackKm) &&
    v.trackKm >= 0 &&
    v.trackKm <= (v.view==='hokusai' ? hokusaiRangeKm : 30) &&
    Number.isFinite(v.heightM) &&
    v.heightM >= (v.view==='hokusai' ? 8000 : 250) &&
    v.heightM <= (v.view==='hokusai' ? 1100000 : 6000) &&
    (v.bearingDeg === undefined || (Number.isFinite(v.bearingDeg) && v.bearingDeg >= 0 && v.bearingDeg <= 360))
  );
}
export function readMercuryVisit(params: URLSearchParams): MercuryVisit {
  if (!mercuryVisitKeys.some(key => params.has(key))) return raditladiOverview;
  const defaults=params.get('vue-mercure')==='hokusai' ? hokusaiOverview : raditladiOverview;
  const visit = {
    view: params.get('vue-mercure') ?? defaults.view,
    trackKm: Number(params.get('trajet-mercure') ?? defaults.trackKm),
    heightM: Number(params.get('hauteur-mercure') ?? defaults.heightM),
    bearingDeg: params.has('azimut-mercure') ? Number(params.get('azimut-mercure')) : defaults.view==='hokusai' ? defaults.bearingDeg : undefined,
  };
  return validMercuryVisit(visit) ? visit : defaults;
}

const rad = Math.PI / 180;
function localDirection(lon: number, lat: number): Vec3 {
  return [
    Math.cos(lat * rad) * Math.cos(lon * rad),
    Math.cos(lat * rad) * Math.sin(lon * rad),
    Math.sin(lat * rad),
  ];
}
function fromLocal(v: Vec3, axes: ReturnType<typeof planetAxes>) {
  return add3(add3(scale3(axes.zero, v[0]), scale3(axes.east, v[1])), scale3(axes.north, v[2]));
}
export function raditladiMorning(day: number) {
  return mercuryMorning(day,120.4,26.6,.1,.16);
}
export function hokusaiMorning(day:number) {
  return mercuryMorning(day,16.8,57.77,.34,.49);
}
function mercuryMorning(day:number,lon:number,lat:number,low:number,high:number) {
  const normal=localDirection(lon,lat), east=localDirection(lon+90,0);
  for (const sign of [1, -1])
    for (let i = 0; i <= 360; i++) {
      const epoch = (Math.round(day * 1440) + sign * i * 720) / 1440;
      if (epoch < 0 || epoch > planetariumDays) break;
      const sun = normalize3(scale3(getPlanetariumState('mercury', epoch, 'UTC').positionUa, -1));
      const axes = planetAxes('mercury', epoch);
      const elevation = dot3(fromLocal(normal, axes), sun);
      if (elevation > low && elevation < high && dot3(fromLocal(east, axes), sun) > 0.5) return epoch;
    }
  return day;
}

// East-longitude samples at 0.05-degree latitude intervals picked on the ASU stereo crest.
const crest = [
  120.208, 120.208, 120.216, 120.2, 120.165, 120.236, 120.314, 120.294, 120.505, 120.536, 120.56, 120.532,
  120.505, 120.497, 120.443, 120.579,
];
function ridgeObserver(lon: number, lat: number, bearingDeg?: number): Vec3 {
  // Reopen bookmarks created with the original fixed camera at their exact position.
  if (bearingDeg === undefined) return localDirection(lon + 0.18, lat + 0.18);
  const summit = localDirection(lon, lat);
  const east = localDirection(lon + 90, 0);
  const north = cross3(summit, east);
  const azimuth = bearingDeg * rad;
  const tangent = add3(scale3(north, Math.cos(azimuth)), scale3(east, Math.sin(azimuth)));
  const arc = 8.8 / 2439.4;
  return add3(scale3(summit, Math.cos(arc)), scale3(tangent, Math.sin(arc)));
}
// Great circle from Hokusai. The default heading follows its bright SW ejecta.
export function hokusaiSite(km:number,bearing:number):Vec3 {
  const origin=localDirection(16.8,57.77),east=localDirection(106.8,0),north=cross3(origin,east);
  const arc=km/2439.4,course=add3(scale3(north,Math.cos(bearing*rad)),scale3(east,Math.sin(bearing*rad)));
  return add3(scale3(origin,Math.cos(arc)),scale3(course,Math.sin(arc)));
}
// The spectrum follows the cockpit crosshair even after manual manoeuvres.
export function mercuryFootprint(world:FlightWorld,day:number,pose:ObserverPose,shape:RadialShape) {
  const axes=planetAxes('mercury',day);
  const local=(v:Vec3):Vec3=>[dot3(v,axes.zero),dot3(v,axes.east),dot3(v,axes.north)];
  const eye=local(scale3(sub3(pose.eye,world.mercury.position),1/world.mercury.radius)), direction=local(pose.front);
  const t=intersectShape(shape,...eye,...direction,0);
  if(!Number.isFinite(t))return null;
  const p=add3(eye,scale3(direction,t));
  return {longitude:Math.atan2(p[1],p[0])/rad,latitude:Math.atan2(p[2],Math.hypot(p[0],p[1]))/rad};
}
export function mercuryFlightView(world: FlightWorld, day: number, visit: MercuryVisit): ObserverPose {
  const { position, radius } = world.mercury,
    axes = planetAxes('mercury', day),
    shape = getSolarSlopes('mercury')?.shape;
  const surface = (v: Vec3, height: number) =>
    scale3(fromLocal(v, axes), radius * (shape ? radiusAlong(shape, ...v) : 1) + height / AU_METERS);
  if(visit.view==='hokusai'){
    const point=hokusaiSite(visit.trackKm,visit.bearingDeg??206);
    const localEast=normalize3([-point[1],point[0],0]), north=cross3(point,localEast);
    const tilt=.62*visit.heightM/2439400;
    const vertical=add3(scale3(point,Math.cos(tilt)),scale3(north,-Math.sin(tilt)));
    const eye=surface(vertical,visit.heightM),aim=surface(point,0), offset=sub3(eye,aim);
    const front=normalize3(offset),right=normalize3(cross3(axes.north,front));
    return {eye:add3(position,eye),front,right,up:cross3(front,right),distance:norm3(offset),focalScale:1};
  }
  const close = visit.view === 'anneau',
    lat = 26.2 + visit.trackKm / (2439.4 * rad);
  const index = (lat - 26.2) / 0.05,
    i = Math.min(crest.length - 2, Math.max(0, Math.floor(index)));
  const lon = crest[i] + (index - i) * (crest[i + 1] - crest[i]);
  const vertical = close ? ridgeObserver(lon, lat, visit.bearingDeg) : localDirection(120.65, 25.8);
  const eye = surface(vertical, close ? visit.heightM : 285000);
  const aim = surface(close ? localDirection(lon - 0.02, lat + 0.008) : localDirection(119.07, 27.28), 0);
  const offset = sub3(eye, aim),
    front = normalize3(offset),
    right = normalize3(cross3(close ? fromLocal(vertical, axes) : axes.north, front));
  return {
    eye: add3(position, eye),
    front,
    right,
    up: cross3(front, right),
    distance: norm3(offset),
    focalScale: 1,
  };
}
