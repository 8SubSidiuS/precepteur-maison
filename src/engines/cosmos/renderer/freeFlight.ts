import {isPlutoBody} from '../physics/plutoSystem';
import {isInnerIce} from './innerIceHeat';
import {validInnerVisit,type InnerIceVisit} from './innerIceFlight';
import type {SaturnBand} from './saturnWeather';
import {isSaturnCloudStop, type SaturnCloudStop} from './saturnFlight';
import type {NeptuneBand} from './neptuneWeather';
import {uranianMoons} from './uranianMoons';
import {isUranianMoon,uranianNames,type UranianMoonId} from './uranianSites';
import { validIoVisit, type IoVisit } from './ioFlight';
import {isImpactMoon, validImpactVisit, type ImpactVisit} from './impactSites';
import { validEuropaVisit, type EuropaVisit } from './europaFlight';
import { lunarState, validLunarVisit, type LunarVisit } from './lunarFlight';
import { tritonState, validTritonVisit, type TritonVisit } from './triton';
import { validNeptuneVisit, type NeptuneVisit } from './neptuneFlight';
import { validVenusVisit, type VenusVisit } from './venusFlight';
import { venusCloudHeightKm, type VenusBand } from './venusClouds';
import { validMercuryVisit,type MercuryVisit } from './mercuryFlight';
import { validMartianVisit,type MartianVisit } from './martianMoonFlight';
import { isMartianMoon, martianSites, type MartianMoonId } from './martianSites';
import { martianMoons } from './martianMoons';
import {validMarsVisit,type MarsVisit} from './marsFlight';
import {validJovianVisit,type JovianVisit} from './jovianAtmosphereFlight';
import {saturnMoons} from './saturnMoons';
import { getSolarSlopes } from './solarTerrain';
import { radiusAlong } from './radialShape';
import {validDioneVisit,type DioneVisit} from './dioneFlight';
import {validIceVisit,type IceVisit} from './enceladus';
import {validTitanVisit,type TitanVisit} from './titanFlight';
import { terrainContact } from './terrainCollision';
import {saturnMoonName,isSaturnMoon,validRheaVisit,validRidgeLongitude,validCrossingKm,validIapetusHeight,type RheaVisit,type SaturnMoonId} from './saturnSites';
import { pleiadesWaypoint } from './pleiadesFlight';
import {s2Epoch,s2Target,validS2,type S2Observation} from '../physics/s2';
import { nuclearClockLimit } from '../physics/schwarzschild';
import { sgrTarget,sgrWaypoint } from './sgrFlight';
import type {HimalayaSide} from './himalayaFlight';
import type { DiskBearing } from './milkyWayFlight';
import type { ProximaView } from './proximaSystem';
import { AU_METERS } from '../physics/constants';
import { add3, cross3, dot3, norm3, normalize3, scale3, sub3 } from '../physics/ephemeris';
import { galilean, isMoon, type MoonId } from '../physics/galilean';
import {s2Waypoint} from './s2Flight';
import { planetariumUtcMs,planetariumDays } from '../labs/planetarium';
import type { Vec3 } from '../types';
import {
  arrival,
  observerFromOrbit,
  auPerLightYear,
  flightFarDistance,
  flightIds,
  flightNames,
  isFlightBody,
  isGalaxy,
  type FlightBody,
  type FlightWorld,
  type ObserverPose,
  terrestrialAxes, planetAxes,
} from './planetFlight';
import type { JovianMoon } from './jovianSystem';

import { isGaiaId, type GaiaId } from './gaiaNeighbours';
import { hipTarget, type HipTarget } from './flightStarIndex';
import { isSpacecraft, type SpacecraftId } from '../physics/webb';
import {isProxima,type ProximaId} from '../physics/proxima';
import { isTrappist, type TrappistId } from '../physics/trappist';
import {dustClouds,dustIds,isDustId,type DustId} from './localDust';
import {crabNebula} from './crabNebula';
import {ringClearance} from './saturnFlight';
export type PilotTarget = UranianMoonId | 'moon' | 'triton' | MartianMoonId | SaturnMoonId | 'pleiades' | DustId | typeof s2Target | typeof sgrTarget | 'crab' | SpacecraftId | TrappistId | ProximaId | FlightBody | MoonId | HipTarget | GaiaId;
export interface Waypoint {
  id: PilotTarget;
  name: string;
  position: Vec3;
  radius: number;
  solid: boolean;
  standOff?: number;
  surface?: {height:number;polarRatio:number;pole:Vec3};
  terrainAxes?: {zero:Vec3;east:Vec3;north:Vec3};
}
export function waypoints(world: FlightWorld, moons: JovianMoon[], day=0): Waypoint[] {
  const marsAxes = planetAxes('mars',day), mercuryAxes=planetAxes('mercury',day);
  const triton=tritonState(day), lunar=lunarState(day);
  const icyAxes={pluto:planetAxes('pluto',day),charon:planetAxes('charon',day)};
  return [
    ...uranianMoons(day).map(m=>({id:m.id,name:uranianNames[m.id],position:add3(world.uranus.position,m.offset),radius:m.radius,solid:true,terrainAxes:m,surface:{height:8000/AU_METERS,polarRatio:1,pole:m.north}})),
    {id:'moon',name:'Lune',position:add3(world.earth.position,lunar.offset),radius:lunar.radius,solid:true,
      terrainAxes:lunar,surface:{height:10900/AU_METERS,polarRatio:1,pole:lunar.north}},
    {id:'triton',name:'Triton',position:add3(world.neptune.position,triton.offset),radius:triton.radius,solid:true,
      terrainAxes:triton,surface:{height:505/AU_METERS,polarRatio:1,pole:triton.north}},
    ...flightIds.map((id) => ({
      id,
      name: flightNames[id],
      position: world[id].position,
      radius: world[id].radius,
      solid: !isGalaxy(id),
      ...(id==='saturn' && {surface:{height:120000/AU_METERS,polarRatio:world.saturn.flattening,pole:planetAxes('saturn',day).north}}),
      ...(id==='neptune' && {surface:{height:0,polarRatio:world.neptune.flattening,pole:planetAxes('neptune',day).north}}),
      ...(id==='venus' && {surface:{height:(venusCloudHeightKm+2)*1000/AU_METERS,polarRatio:1,pole:planetAxes('venus',day).north}}),
      ...(isPlutoBody(id) && {terrainAxes:icyAxes[id],surface:{height:9000/AU_METERS,polarRatio:1,pole:icyAxes[id].north}}),
      ...(id==='mercury' && {terrainAxes:mercuryAxes,surface:{height:5000/AU_METERS,polarRatio:1,pole:mercuryAxes.north}}),
      ...(id === 'mars' && { terrainAxes: marsAxes, surface: {height: 23000/AU_METERS, polarRatio: 1, pole: marsAxes.north} }),
      ...(id==='earth' && {surface:{height:10_000/AU_METERS,polarRatio:world.earth.flattening,pole:terrestrialAxes(day).north}}),
    })),
    ...martianMoons(day).map(m => ({id:m.id, name:martianSites[m.id].name, position:add3(world.mars.position,m.offset),
      radius:m.radius, solid:true, terrainAxes:{zero:m.zero,east:m.east,north:m.north},
      surface:{height:(martianSites[m.id].outer-1)*m.radius,polarRatio:1,pole:m.north}})),
    sgrWaypoint,
    ...saturnMoons(day).map(m => ({id:m.id, name:saturnMoonName(m.id), position:add3(world.saturn.position,m.offset), radius:m.radius, solid:true,
      // A fallback shell protects flight while the optional terrain is loading.
      ...(m.id!=='titan' && {terrainAxes:{zero:m.zero,east:m.east,north:m.north}}),
      ...(m.id==='dione' && {surface:{height:4300/AU_METERS,polarRatio:1,pole:m.north}}),
      ...(m.id==='enceladus' && {surface:{height:3600/AU_METERS,polarRatio:1,pole:m.north}}),
      ...(m.id==='rhea' && {surface:{height:6000/AU_METERS,polarRatio:1,pole:m.north}}),
      ...(m.id==='iapetus' && {surface:{height:17000/AU_METERS,polarRatio:m.flattening,pole:m.north}})})),
    pleiadesWaypoint,
    s2Waypoint((planetariumUtcMs(day)-s2Epoch)/86400000),
    ...dustIds.map(id=>({id,...dustClouds[id]})),
    {id:'crab',name:'Nébuleuse du Crabe',position:crabNebula.position,radius:5*auPerLightYear,solid:false},
    ...moons.map((m) => ({
      id: m.id,
      name: galilean[m.id].name,
      ...(m.id==='io' && {terrainAxes:m}),
      ...(isImpactMoon(m.id) && {terrainAxes:m,surface:{height:6000/AU_METERS,polarRatio:1,pole:m.north}}),
      ...(m.id==='europa' && {terrainAxes:m,surface:{height:2350/AU_METERS,polarRatio:1,pole:m.north}}),
      position: add3(world.jupiter.position, m.offset),
      radius: m.radius,
      solid: true,
    })),
  ];
}
const kmInAu = 1000 / AU_METERS;
export const speedRanges = {
  auto: { label: 'Adaptée à la distance', value: 0 },
  local: { label: '100 km/s', value: 100 * kmInAu },
  solar: { label: '150 millions de km/s', value: 1 },
  stellar: { label: '1 année-lumière/s', value: auPerLightYear },
  galactic: { label: '100 000 années-lumière/s', value: 100_000 * auPerLightYear },
};
export type SpeedRange = keyof typeof speedRanges;
export type PilotState = ObserverPose & { velocity: Vec3; contact: PilotTarget | 'limite' | null };
export interface Motion {
  forward: number;
  strafe: number;
  lift: number;
  yaw: number;
  pitch: number;
  roll: number;
}
export const still: Motion = { forward: 0, strafe: 0, lift: 0, yaw: 0, pitch: 0, roll: 0 };
const zero: Vec3 = [0, 0, 0];
const shell = (body: Waypoint) => body.radius+(body.surface?.height ?? body.radius*.055);
function shellVector(v:Vec3,body:Waypoint):Vec3 {
  if(!body.surface)return v;
  const {pole,height,polarRatio}=body.surface;
  const stretch=shell(body)/(body.radius*polarRatio+height)-1;
  return add3(v,scale3(pole,stretch*dot3(v,pole)));
}

// The SPC meshes of the small Martian moons resolve a much smaller
// stand-off distance than the terrain of planet-sized bodies.
const terrainClearance = (body: Waypoint) =>
  (isMartianMoon(body.id) ? martianSites[body.id].spacing : 150) / AU_METERS;
function terrainVector(v: Vec3, axes: NonNullable<Waypoint['terrainAxes']>): Vec3 {
  return [dot3(v, axes.zero), dot3(v, axes.east), dot3(v, axes.north)];
}
function terrainHeight(body: Waypoint, delta: Vec3, distance: number) {
  // Over the long axis of Deimos a 2.4 km flyover can exceed 1.5 mean radii.
  const limit=isMartianMoon(body.id) ? 2 : 1.5;
  if (!body.terrainAxes || distance > limit*body.radius || !distance) return undefined;
  const shape = getSolarSlopes(body.id)?.shape;
  if (!shape) return undefined;
  return body.radius*radiusAlong(shape,...terrainVector(delta,body.terrainAxes),distance);
}

export function pilotScale(eye: Vec3, bodies: Waypoint[]) {
  let scale = Infinity,
    nearest = bodies[0],
    nearestDistance = Infinity,
    terrainAltitude: number | undefined;
  for (const body of bodies) {
    const offset = sub3(eye, body.position), distance = norm3(offset);
    const ground = terrainHeight(body, offset, distance);
    // At the pole the level of Saturn's clouds lies well inside its
    // equatorial radius. Estimate the local radius along the radial ray.
    let radius = body.radius;
    if (body.id === 'saturn' && body.surface && distance) {
      const z = dot3(offset, body.surface.pole) / distance;
      radius /= Math.sqrt(1 + z*z*(1 / body.surface.polarRatio**2 - 1));
    }
    const clearance = distance - (ground ?? radius);
    if (body.solid && clearance < nearestDistance) {
      nearestDistance = clearance;
      terrainAltitude = ground === undefined ? undefined : clearance;
      nearest = body;
    }
    // Galaxies are permeable. Slow to a useful scale inside the stellar disk.
    const local = body.standOff
      ? Math.max(body.standOff * 0.1, distance)
      : body.solid
        ? Math.max(body.id==='saturn' ? 10*kmInAu : ground === undefined ? body.radius * 0.02 : terrainClearance(body), clearance)
        : Math.max(0.025 * body.radius, distance - body.radius);
    scale = Math.min(scale, local);
  }
  if(nearest.id==='saturn' && nearestDistance<2*nearest.radius)
    scale=Math.min(scale,ringClearance(sub3(eye,nearest.position)));
  const speedFloor = terrainAltitude !== undefined ? terrainClearance(nearest) : (isSpacecraft(nearest.id) ? 0.0005 : 10) * kmInAu;
  return { scale: Math.max(speedFloor, scale), nearest, clearance: nearestDistance, terrainAltitude };
}
export function launchPilot(view: ObserverPose, bodies: Waypoint[]): PilotState {
  let eye = view.eye;
  for (const body of bodies) {
    if (!body.solid) continue;
    const delta = sub3(eye, body.position), length = norm3(delta);
    const ground = length ? terrainHeight(body,delta,length)
      : terrainHeight(body,scale3(view.front,body.radius),body.radius);
    const distance = ground === undefined ? norm3(shellVector(delta,body)) : length;
    const radius = ground === undefined ? shell(body) : ground + terrainClearance(body) + 0.5/AU_METERS;
    if (distance < radius)
      eye = add3(
        body.position,
        scale3(distance ? scale3(delta, 1 / distance) : view.front, radius * (1 + 1e-10)),
      );
  }
  return { ...view, eye, velocity: zero, contact: null, distance: pilotScale(eye, bodies).scale };
}
export function brakePilot(s: PilotState): PilotState {
  return { ...s, velocity: zero };
}
function rotate(vector: Vec3, axis: Vec3, angle: number) {
  return add3(
    add3(scale3(vector, Math.cos(angle)), scale3(cross3(axis, vector), Math.sin(angle))),
    scale3(axis, dot3(axis, vector) * (1 - Math.cos(angle))),
  );
}
// Rotations about the camera's own axes work through either celestial pole.
export function turnPilot(s: PilotState, yaw: number, pitch: number, roll = 0): PilotState {
  let front = s.front,
    right = s.right,
    up = s.up;
  if (yaw) {
    front = rotate(front, up, -yaw);
    right = rotate(right, up, -yaw);
  }
  if (pitch) {
    front = rotate(front, right, pitch);
    up = rotate(up, right, pitch);
  }
  if (roll) right = rotate(right, front, roll);
  front = normalize3(front);
  up = normalize3(cross3(front, right));
  return { ...s, front, up, right: cross3(up, front) };
}
export function faceTarget(s: PilotState, target: Waypoint): PilotState {
  return orient(s, sub3(s.eye, target.position));
}
function orient(s: PilotState, delta: Vec3) {
  if (norm3(delta) < 1e-15) return s;
  const front = normalize3(delta);
  let right = cross3(s.up, front);
  if (norm3(right) < 1e-6) right = sub3(s.right, scale3(front, dot3(s.right, front)));
  right = normalize3(right);
  return { ...s, right, front, up: cross3(front, right) };
}

// Distance to first contact of a swept point with a spherical shell. Projecting
// onto the ray avoids subtracting two huge squared distances on long crossings.
export function intercept(eye: Vec3, heading: Vec3, center: Vec3, radius: number) {
  const offset = sub3(center, eye),
    along = dot3(offset, heading);
  if (along <= 0) return Infinity;
  const miss = norm3(cross3(offset, heading));
  if (miss >= radius) return Infinity;
  return Math.max(0, along - Math.sqrt((radius - miss) * (radius + miss)));
}
function move(s: PilotState, shift: Vec3, bodies: Waypoint[]): PilotState {
  const length = norm3(shift);
  if (!length) return s;
  const dir = scale3(shift, 1 / length);
  let travel = length,
    contact: PilotState['contact'] = null,
    contactEye: Vec3 | undefined;
  for (const body of bodies) {
    if (!body.solid) continue;
    const shape = body.terrainAxes && getSolarSlopes(body.id)?.shape;
    let t: number, terrainEye: Vec3 | undefined;
    if (shape && body.terrainAxes) {
      const relative = scale3(sub3(s.eye,body.position),1/body.radius);
      const axes = body.terrainAxes;
      const hit = terrainContact(shape,terrainVector(relative,axes),
        terrainVector(dir,axes),travel/body.radius,terrainClearance(body)/body.radius);
      t = hit ? body.radius*hit.distance : Infinity;
      if (hit) {
        const point = hit.point;
        const local = add3(add3(scale3(axes.zero,point[0]),scale3(axes.east,point[1])),scale3(axes.north,point[2]));
        terrainEye = add3(body.position,scale3(local,body.radius));
      }
    } else if (body.surface) {
      const projected = shellVector(dir,body), speed = norm3(projected);
      t = intercept(shellVector(sub3(s.eye,body.position),body),scale3(projected,1/speed),zero,shell(body))/speed;
    } else {
      t = intercept(s.eye,dir,body.position,shell(body));
    }
    if (t <= travel) {
      travel = t;
      contact = body.id;
      contactEye = terrainEye;
    }
  }
  const miss = Math.min(flightFarDistance, norm3(cross3(s.eye, dir)));
  const outside = -dot3(s.eye, dir) + Math.sqrt((flightFarDistance - miss) * (flightFarDistance + miss));
  if (outside < travel) {
    travel = Math.max(0, outside);
    contact = 'limite';
    contactEye = undefined;
  }
  const eye = contactEye ?? add3(s.eye, scale3(dir, travel));
  return {
    ...s,
    eye,
    contact,
    velocity: contact ? zero : s.velocity,
    distance: pilotScale(eye, bodies).scale,
  };
}
// Steer along the tangent to the first solid between the eye and the target.
function guidedHeading(s: PilotState, destination: Waypoint, bodies: Waypoint[]) {
  const toward = sub3(destination.position, s.eye),
    range = norm3(toward),
    direct = normalize3(toward);
  let first = range,
    obstacle: Waypoint | null = null;
  for (const body of bodies) {
    if (!body.solid || body.id === destination.id) continue;
    const hit = intercept(s.eye, direct, body.position, body.radius * 1.32);
    if (hit < first) {
      first = hit;
      obstacle = body;
    }
  }
  if (!obstacle) return direct;
  const offset = sub3(s.eye, obstacle.position),
    distance = norm3(offset),
    radial = normalize3(offset);
  let side = sub3(direct, scale3(radial, dot3(radial, direct)));
  if (norm3(side) < 1e-6) {
    const axis = Math.abs(dot3(s.right, radial)) < 0.85 ? s.right : s.up;
    side = sub3(axis, scale3(radial, dot3(axis, radial)));
  }
  const sine = Math.min(1, (obstacle.radius * 1.38) / distance);
  const outward = sine === 1 ? 0.4 : -Math.sqrt(1 - sine * sine);
  return normalize3(add3(scale3(radial, outward), scale3(normalize3(side), sine)));
}
export function observationDistance(body: Waypoint) {
  return (
    body.standOff ??
    body.radius * (body.solid ? (body.id === 'saturn' || body.id === 'uranus' ? 6 : 3.8) : 2.7)
  );
}
// An observer may already be inside a galaxy. Its guided destination is the
// physical exterior viewpoint from the atlas, so the whole disk comes into view.
export function approachWaypoint(body: Waypoint, world: FlightWorld): Waypoint {
  if (isSpacecraft(body.id) || isProxima(body.id) || isTrappist(body.id) || isGaiaId(body.id) || hipTarget(body.id) || isMoon(body.id) || !isGalaxy(body.id)) return body;
  return { ...body, position: observerFromOrbit(arrival(world, body.id)).eye, radius: body.radius * 0.012 };
}
export function guideReached(s: PilotState, body: Waypoint) {
  // At interstellar coordinates one ULP can exceed the fractional tolerance
  // of a rocky planet's stand-off. Stop within the representable position.
  const distance = observationDistance(body);
  const precision = 4 * Number.EPSILON * norm3(s.eye);
  return norm3(sub3(s.eye, body.position)) <= distance + Math.max(distance * 1e-8, precision);
}
export function stepPilot(
  state: PilotState,
  control: Motion,
  range: SpeedRange,
  seconds: number,
  bodies: Waypoint[],
  guide?: Waypoint,
): PilotState {
  if (!Number.isFinite(seconds) || seconds <= 0) return state;
  // Work in short substeps. No catch-up jumps when the tab regains focus.
  const duration = Math.min(seconds, 0.2),
    steps = Math.ceil(duration * 90),
    dt = duration / steps;
  let s = state;
  for (let i = 0; i < steps; i++) {
    if (guide && guideReached(s, guide)) return brakePilot(s);
    if (guide) s = orient(s, scale3(guidedHeading(s, guide, bodies), -1));
    else if (control.yaw || control.pitch || control.roll)
      s = turnPilot(s, control.yaw * dt, control.pitch * dt, control.roll * dt);
    const forward = guide ? 1 : control.forward;
    let dir = add3(
      scale3(s.front, -forward),
      add3(scale3(s.right, control.strafe), scale3(s.up, control.lift)),
    );
    const magnitude = norm3(dir);
    if (magnitude > 1) dir = scale3(dir, 1 / magnitude);
    // Logarithmic traversal in automatic mode, with finite clearance near surfaces.
    const requested = range === 'auto' ? s.distance * 1.12 : speedRanges[range].value;
    const speed = guide ? Math.min(requested, 2.2 * s.distance) : requested;
    const targetVelocity = scale3(dir, speed);
    const response = 6,
      blend = -Math.expm1(-response * dt),
      diff = sub3(s.velocity, targetVelocity);
    const velocity = add3(targetVelocity, scale3(diff, 1 - blend));
    let shift = add3(scale3(targetVelocity, dt), scale3(diff, blend / response));
    if (guide) {
      const remaining = norm3(sub3(s.eye, guide.position)) - observationDistance(guide);
      if (norm3(shift) >= remaining) shift = scale3(s.front, -remaining);
    }
    s = move({ ...s, velocity }, shift, bodies);
    if (s.contact || (guide && guideReached(s, guide))) return brakePilot(s);
    if (!magnitude && norm3(s.velocity) < Math.max(1e-12, s.distance * 1e-7)) s = brakePilot(s);
  }
  return s;
}

export interface PilotMark {
  moon?:MartianVisit;
  rhea?: RheaVisit;
  ridgeLongitude?: number;
  iapetusCrossingKm?: number;
  iapetusHeightKm?: number;
  day: number;
  target: PilotTarget;
  speed: SpeedRange;
  eye: Vec3;
  front: Vec3;
  up: Vec3;
  focalScale: number;
  weather?:JovianVisit;
  mars?:MarsVisit;
  mercury?:MercuryVisit;
  io?: IoVisit;
  impact?: ImpactVisit;
  europa?: EuropaVisit;
  lunar?: LunarVisit;
  triton?: TritonVisit;
  titan?: TitanVisit;
  ice?: IceVisit;
  dione?: DioneVisit;
  venus?: VenusVisit;
  saturnBand?: SaturnBand;
  saturnView?: SaturnCloudStop;
  innerIce?:InnerIceVisit;
  neptuneBand?: NeptuneBand;
  neptune?: NeptuneVisit;
  venusBand?: VenusBand;
  himalaya?: {height:number;side:HimalayaSide;clouds?:boolean};
  s2?:S2Observation;
  clusterDust?: boolean;
  nucleus?: { plasma:boolean; seconds:number; flare?:boolean; bending?:boolean };
  diskBearing?: DiskBearing | null;
  proxima?: {view:ProximaView|null;limbElevation:number;gaia:boolean};
}
export function isPilotMark(v: unknown): v is PilotMark {
  if (!v || typeof v !== 'object') return false;
  const m = v as PilotMark,
    vec = (p: unknown): p is Vec3 => Array.isArray(p) && p.length === 3 && p.every(Number.isFinite);
  return (
    typeof m.target === 'string' &&
    (isUranianMoon(m.target) || m.target==='moon' || m.target==='triton' || isMartianMoon(m.target) || isSaturnMoon(m.target) || m.target==='pleiades' || m.target===s2Target || m.target===sgrTarget || isDustId(m.target) || m.target==='crab' || isSpacecraft(m.target) || isProxima(m.target) || isTrappist(m.target) || isFlightBody(m.target) || isMoon(m.target) || isGaiaId(m.target) || hipTarget(m.target)) &&
    (m.rhea===undefined || (m.target==='rhea' && validRheaVisit(m.rhea))) &&
    (m.ridgeLongitude === undefined || (m.target === 'iapetus' && validRidgeLongitude(m.ridgeLongitude))) &&
    (m.iapetusCrossingKm === undefined || (m.target==='iapetus' && m.ridgeLongitude===undefined && validCrossingKm(m.iapetusCrossingKm))) &&
    (m.iapetusHeightKm===undefined || (m.iapetusCrossingKm!==undefined && validIapetusHeight(m.iapetusHeightKm))) &&
    (m.moon===undefined || (isMartianMoon(m.target) && validMartianVisit(m.moon,m.target))) &&
    (m.io === undefined || (m.target==='io' && validIoVisit(m.io))) &&
    (m.impact === undefined || (isImpactMoon(m.target) && validImpactVisit(m.target,m.impact))) &&
    (m.europa === undefined || (m.target==='europa' && validEuropaVisit(m.europa))) &&
    (m.lunar === undefined || (m.target==='moon' && validLunarVisit(m.lunar))) &&
    (m.triton === undefined || (m.target==='triton' && validTritonVisit(m.triton))) &&
    (m.dione === undefined || (m.target==='dione' && validDioneVisit(m.dione))) &&
    (m.ice === undefined || (m.target==='enceladus' && validIceVisit(m.ice))) &&
    (m.titan === undefined || (m.target==='titan' && validTitanVisit(m.titan))) &&
    (m.venus === undefined || (m.target === 'venus' && validVenusVisit(m.venus))) &&
    (m.saturnView===undefined || (m.target==='saturn' && isSaturnCloudStop(m.saturnView))) &&
    (m.saturnBand===undefined || (m.target==='saturn' && (m.saturnBand==='visible' || m.saturnBand==='727' || m.saturnBand==='indice'))) &&
    (m.innerIce===undefined || (isInnerIce(m.target) && validInnerVisit(m.target,m.innerIce))) &&
    (m.neptune===undefined || (m.target==='neptune' && validNeptuneVisit(m.neptune))) &&
    (m.neptuneBand===undefined || ((m.target==='neptune' || m.target==='triton') && (m.neptuneBand==='visible' || m.neptuneBand==='889'))) &&
    (m.venusBand === undefined || (m.target === 'venus' && (m.venusBand === 'visible' || m.venusBand === 'uv365'))) &&
    (m.mercury===undefined || (m.target==='mercury' && validMercuryVisit(m.mercury))) &&
    (m.mars===undefined || (m.target==='mars' && validMarsVisit(m.mars))) &&
    (m.weather===undefined || (m.target==='jupiter' && validJovianVisit(m.weather))) &&
    (m.himalaya === undefined || (m.target==='earth' && m.himalaya!==null && Number.isFinite(m.himalaya.height) && m.himalaya.height>=12 && m.himalaya.height<=400 && (m.himalaya.clouds === undefined || typeof m.himalaya.clouds === 'boolean') && ['sud','nord','ouest'].includes(m.himalaya.side))) &&
    (m.s2===undefined || validS2(m.s2)) &&
    (m.clusterDust===undefined || (m.target==='pleiades' && typeof m.clusterDust==='boolean')) &&
    (m.nucleus===undefined || (m.target===sgrTarget && m.nucleus!==null && typeof m.nucleus.plasma==='boolean' && (m.nucleus.bending===undefined || typeof m.nucleus.bending==='boolean') && (m.nucleus.flare===undefined || typeof m.nucleus.flare==='boolean') &&
      Number.isFinite(m.nucleus.seconds) && m.nucleus.seconds>=0 && m.nucleus.seconds<=nuclearClockLimit)) &&
    (m.diskBearing === undefined || (m.target === 'milky-way' && ['centre', 'anticentre', 'plan', null].includes(m.diskBearing))) &&
    (m.proxima === undefined || (isProxima(m.target) && m.proxima !== null &&
      ['overview','globe','horizon',null].includes(m.proxima.view) && typeof m.proxima.gaia==='boolean' &&
      Number.isFinite(m.proxima.limbElevation) && m.proxima.limbElevation>=3 && m.proxima.limbElevation<=25)) &&
    Object.hasOwn(speedRanges, m.speed) &&
    Number.isFinite(m.day) &&
    m.day >= 0 &&
    m.day <= planetariumDays &&
    vec(m.eye) &&
    norm3(m.eye) <= flightFarDistance * 1.000001 &&
    vec(m.front) &&
    vec(m.up) &&
    Math.abs(norm3(m.front) - 1) < 1e-5 &&
    Math.abs(norm3(m.up) - 1) < 1e-5 &&
    Math.abs(dot3(m.front, m.up)) < 1e-5 &&
    Number.isFinite(m.focalScale) &&
    m.focalScale >= 1 &&
    m.focalScale <= 12
  );
}
export function markPilot(s: PilotState, day: number, target: PilotTarget, speed: SpeedRange): PilotMark {
  return { eye: s.eye, front: s.front, up: s.up, focalScale: s.focalScale ?? 1, day, target, speed };
}
export function readPilot(m: PilotMark, bodies: Waypoint[]) {
  const front = normalize3(m.front),
    right = normalize3(cross3(m.up, front));
  return launchPilot(
    { eye: m.eye, front, right, up: cross3(front, right), focalScale: m.focalScale, distance: 1 },
    bodies,
  );
}
const distanceFormatter = new Intl.NumberFormat('fr-FR', { maximumSignificantDigits: 3 });
export function pilotDistance(au: number) {
  const value = Math.abs(au);
  const [n, unit]: [number, string] =
    value >= 0.05 * auPerLightYear
      ? [value / auPerLightYear, value >= 2 * auPerLightYear ? 'années-lumière' : 'année-lumière']
      : value >= 0.085
        ? [value, 'UA']
        : value>0 && value<kmInAu ? [value*AU_METERS,'m'] : [value / kmInAu, 'km'];
  return distanceFormatter.format(n) + ' ' + unit;
}
