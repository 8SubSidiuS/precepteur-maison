import type { Vec3 } from '../types';
import { AU_METERS } from '../physics/constants';
import { add3, cross3, dot3, norm3, normalize3, scale3, sub3 } from '../physics/ephemeris';
import { getPlanetariumState, planetariumDays } from '../labs/planetarium';
import type { FlightWorld, ObserverPose } from './planetFlight';
import { iceSunlight, iceToWorld } from './enceladus';
import { getSolarSlopes } from './solarTerrain';
import { radiusAlong } from './radialShape';
import { shapedMoonState } from './saturnMoons';
import { inktomiTrack } from './rheaOptics';
import type { IapetusRoute, RheaVisit } from './saturnSites';
import { inktomi, inktomiFlight, iapetusCrossingHeight, saturnSites, type ShapedMoonId } from './saturnSites';
import iapetusCrest from './iapetus-crest.json';

export type CraterView = 'globe' | 'crater' | 'rim';
function craterFrame(id: ShapedMoonId, atInktomi: boolean) {
  const body = saturnSites[id], site = atInktomi && id==='rhea' ? inktomi : body,
    rad = Math.PI / 180,
    lat = site.latitude * rad,
    lon = -site.westLongitude * rad;
  const normal: Vec3 = [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)];
  const polar = body.polarKm / body.equatorKm,
    scale = Math.hypot(Math.cos(lat), polar * Math.sin(lat));
  return {
    normal, diameterKm:site.diameterKm,
    point: scale3([normal[0], normal[1], normal[2] * polar * polar], 1 / scale),
  };
}
// Prefer a raking Sun so the rim casts visible shadows. The local civil clock may move to the next morning.
export function sunlitCraterDay(id: ShapedMoonId, world: FlightWorld, day: number, atInktomi = false) {
  return sunlitSiteDay(id, world, day, craterFrame(id, atInktomi).normal);
}
export function sunlitSiteDay(id: ShapedMoonId, world: FlightWorld, day: number, normal: Vec3, observerSide?:Vec3) {
  return observingDay(id, world, day, (moon, sun) => {
    const incidence = dot3(iceToWorld(moon, normal), sun);
    if(observerSide){
      const side=dot3(iceToWorld(moon,observerSide),sun);
      return incidence>.24 && incidence<.62 && side>.16 && side<.92;
    }
    return incidence > .2 && incidence < .52;
  });
}
function observingDay(id: ShapedMoonId, world: FlightWorld, day: number,
  visible: (moon: ReturnType<typeof shapedMoonState>, sun: Vec3) => boolean) {
  const minutes = id === 'iapetus' ? 360 : 30;
  const steps = Math.ceil(saturnSites[id].periodDays * 1440 / minutes) + 2;
  for (const sign of [1, -1])
    for (let i = 0; i <= steps; i++) {
      const epoch = (Math.round(day * 1440) + sign * i * minutes) / 1440;
      if (epoch < 0 || epoch > planetariumDays) break;
      const moon = shapedMoonState(id, epoch),
        planet = getPlanetariumState('saturn', epoch, 'UTC').positionUa;
      const { sun, visibility } = iceSunlight(
        moon,
        planet,
        world.saturn.radius,
        world.saturn.flattening,
        world.sun.radius,
      );
      if (visibility > 0.99 && visible(moon,sun)) return epoch;
    }
  return day;
}

function ridgeDirection(west: number, latitude: number): Vec3 {
  const lon = -west * Math.PI / 180, lat = latitude * Math.PI / 180;
  return [Math.cos(lat)*Math.cos(lon), Math.cos(lat)*Math.sin(lon), Math.sin(lat)];
}

export function sunlitRidgeDay(world: FlightWorld, day: number, west: number) {
  return sunlitSiteDay('iapetus', world, day, ridgeDirection(west, 0));
}

export function iapetusDichotomyDay(world: FlightWorld, day: number) {
  // Centre the border of Cassini Regio in the illuminated part of the globe.
  return observingDay('iapetus', world, day, (moon, sun) => {
    const x = dot3(sun,moon.zero), y = dot3(sun,moon.east);
    const lon = Math.atan2(y,x)*180/Math.PI;
    return lon >= 122 && lon <= 126;
  });
}

export function iapetusRidgeView(world: FlightWorld, day: number, west: number): ObserverPose {
  const moon = shapedMoonState('iapetus', day);
  const centre = add3(world.saturn.position, moon.offset);
  const toWorld = (direction: Vec3, radiusKm: number) =>
    scale3(iceToWorld(moon, direction), radiusKm * 1000 / AU_METERS);
  const index = Math.max(0, Math.min(iapetusCrest.length - 1, (west-140)*4));
  const i = Math.floor(index), a = index-i;
  const [lat0, r0] = iapetusCrest[i];
  const [lat1, r1] = iapetusCrest[Math.min(i+1, iapetusCrest.length-1)];
  const latitude = lat0 + a*(lat1-lat0);
  const aim = toWorld(ridgeDirection(west, latitude), r0 + a*(r1-r0) - 1.1);
  const sun = normalize3(scale3(centre,-1));
  const east = iceToWorld(moon, ridgeDirection(west-90, 0));
  const across = dot3(sun, moon.north) >= 0 ? 1 : -1;
  const direction = ridgeDirection(west - 3.4*Math.sign(dot3(east,sun)), latitude + 2.2*across);
  const shape = getSolarSlopes('iapetus')?.shape;
  const eyeKm = shape ? radiusAlong(shape,...direction)*saturnSites.iapetus.equatorKm + 1.8 : 765;
  const eye = toWorld(direction,eyeKm);
  const offset = sub3(eye, aim), front = normalize3(offset);
  const right = normalize3(cross3(normalize3(eye), front));
  return { eye: add3(centre,eye), front, right, up: cross3(front,right), distance: norm3(offset), focalScale: 1 };
}
export function saturnCraterView(
  id: ShapedMoonId,
  world: FlightWorld,
  day: number,
  view: CraterView,
  rimAngle = 0,
  atInktomi = false,
): ObserverPose {
  const moon = shapedMoonState(id, day),
    centre = add3(world.saturn.position, moon.offset);
  const sun = normalize3(scale3(centre, -1));
  const { normal, point, diameterKm } = craterFrame(id,atInktomi),
    vertical = iceToWorld(moon, normal);
  const span = (diameterKm * 1000) / AU_METERS;
  let aim = centre,
    upAxis = moon.north,
    distance = (id === 'iapetus' ? 3.05 : 3.65) * moon.radius;
  let front = normalize3(add3(sun, scale3(normalize3(cross3(moon.north, sun)), 0.83)));
  if (view === 'crater') {
    aim = add3(centre, scale3(iceToWorld(moon, point), moon.radius));
    front = vertical;
    distance = (id==='iapetus' ? 1.08 : id==='rhea' ? atInktomi ? 2.1 : 1.08 : 1.52) * span;
  } else if (view === 'rim') {
    // Traverse a small circle of the catalogued crater diameter. Look ahead
    // along its arc while referencing both endpoints to the measured surface.
    const axis = iceToWorld(moon, normalize3(point));
    const towardSun = normalize3(sub3(sun, scale3(axis, dot3(sun, axis))));
    const across = cross3(axis, towardSun);
    const angularRadius = span / (2 * moon.radius);
    const shape = getSolarSlopes(id)?.shape;
    function rimPoint(bearing: number, altitude: number) {
      const tangent = add3(scale3(towardSun, Math.cos(bearing)), scale3(across, Math.sin(bearing)));
      const direction = add3(
        scale3(axis, Math.cos(angularRadius)),
        scale3(tangent, Math.sin(angularRadius)),
      );
      const local: Vec3 = [
        dot3(direction, moon.zero),
        dot3(direction, moon.east),
        dot3(direction, moon.north),
      ];
      const surface = shape
        ? radiusAlong(shape, ...local)
        : 1 / Math.hypot(local[0], local[1], local[2] / moon.flattening);
      // Aim just below the ridge so the sightline still meets ground at a grazing tangent.
      const lowPass=id==='rhea' && atInktomi;
      const radius = altitude
        ? lowPass && shape ? surface + altitude : Math.max(lowPass ? 1.0099 : 1.061, surface + altitude)
        : surface - (lowPass ? .0008 : .005);
      return scale3(direction, moon.radius * radius);
    }
    const bearing = (rimAngle * Math.PI) / 180;
    const lowPass=id==='rhea' && atInktomi;
    const eye = rimPoint(bearing, lowPass ? 800 / (moon.radius * AU_METERS) : .08),
      ahead = rimPoint(bearing + (lowPass ? 1.85 : 1.15), 0);
    aim = add3(centre, ahead);
    const behind = sub3(eye, ahead);
    distance = norm3(behind);
    front = scale3(behind, 1 / distance);
    upAxis = normalize3(eye);
  }
  const right = normalize3(cross3(upAxis, front));
  return {
    eye: add3(aim, scale3(front, distance)),
    front,
    right,
    up: cross3(front, right),
    distance,
    focalScale: 1,
  };
}

export function rheaView(world: FlightWorld, day: number, visit: RheaVisit): ObserverPose {
  if (visit.view !== 'rayons') return saturnCraterView('rhea',world,day,visit.view,visit.angle,visit.site==='inktomi');
  return groundTrackView('rhea',world,day,inktomiTrack,visit.trackKm??0,visit.heightKm??inktomiFlight.defaultHeight);
}

export function iapetusCrossing(km:number): Vec3 {
  const longitude=152*Math.PI/180-km/saturnSites.iapetus.equatorKm;
  return [Math.cos(longitude),Math.sin(longitude),0];
}

export function iapetusRouteView(world:FlightWorld,day:number,route:IapetusRoute): ObserverPose {
  return route.view==='ridge' ? iapetusRidgeView(world,day,route.position)
    : groundTrackView('iapetus',world,day,iapetusCrossing,route.position,route.heightKm??iapetusCrossingHeight.initial);
}

function groundTrackView(id:'rhea'|'iapetus',world:FlightWorld,day:number,track:(km:number)=>Vec3,km:number,height:number): ObserverPose {
  const moon = shapedMoonState(id,day), centre=add3(world.saturn.position,moon.offset);
  const shape=getSolarSlopes(id)?.shape;
  const surface=(distance:number,height:number)=>{
    const direction=track(distance);
    const radius=shape?radiusAlong(shape,...direction):1;
    return scale3(iceToWorld(moon,direction),moon.radius*(radius+height/saturnSites[id].equatorKm));
  };
  const eye=surface(km-.75*height,height), aim=surface(km,0), line=sub3(eye,aim);
  const front=normalize3(line), right=normalize3(cross3(normalize3(eye),front));
  return {eye:add3(centre,eye),front,right,up:cross3(front,right),distance:norm3(line),focalScale:1};
}
