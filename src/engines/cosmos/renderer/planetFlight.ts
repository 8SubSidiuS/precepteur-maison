import { charonState, plutoRadii, type PlutoBody } from '../physics/plutoSystem';
import { venusEquatorRate } from './venusClouds';
import { tangentAxes } from './discProjection';
import { tangentAltitude, type SolarLimb } from './earthSunlight';
import { ATMOSPHERE_KM, RADIUS_KM } from '../physics/earthAtmosphere';
import { getPlanetariumState, planetariumEpochAtUtcDay, planetariumUtcMs } from '../labs/planetarium';
import { PLANET_IDS, PLANET_NAMES, type PlanetId } from '../labs/planets';
import { atlasGalaxies, type AtlasGalaxyId } from '../galaxies/atlas';
import { galaxyBasis } from '../galaxies/atlas-populations';
import { WORKSHOP_SOLAR_CATALOG } from '../labs/solarCatalog';
import {
  AU_METERS,
  LIGHT_YEAR_METERS,
  DE440_MU_SUN_M3_PER_S2,
  DEG_TO_RAD as rad,
  RAD_TO_DEG as deg,
  SUN_NOMINAL_RADIUS_M,
  WGS84_ECCENTRICITY_SQ, WGS84_FLATTENING,
} from '../physics/constants';
import { add3, cross3, dot3, norm3, normalize3, scale3, sub3, solarBodyAxes, trueOfDateToGcrs } from '../physics/ephemeris';
import { greenwichApparentSiderealDegrees } from '../physics/daylight';
import type { Vec3 } from '../types';

import { julianYearAt, stellarPairs } from '../physics/binaryStars';
import { equatorialToEcliptic as equatorialToFlight } from '../physics/frames';
export { equatorialToFlight };
import { hipparcosStars } from '../galaxies/atlas-stars';
import { isStar, stellarNeighbours, starStops, type StarStop } from '../physics/stellarNeighbours';

export type SolarStop = PlanetId | PlutoBody | 'sun';
export type FlightBody = SolarStop | AtlasGalaxyId | StarStop;
export const auPerLightYear = LIGHT_YEAR_METERS / AU_METERS;
export const solarStops: readonly SolarStop[] = ['sun', ...PLANET_IDS, 'pluto', 'charon'];
export const flightNames: Record<FlightBody, string> = {
  ...PLANET_NAMES,
  pluto:'Pluton', charon:'Charon',
  'alpha-centauri-a': stellarNeighbours['alpha-centauri-a'].name,
  'sirius-a': stellarNeighbours['sirius-a'].name,
  'alpha-centauri-b': stellarNeighbours['alpha-centauri-b'].name,
  'sirius-b': stellarNeighbours['sirius-b'].name,
  arcturus: stellarNeighbours.arcturus.name,
  sun: 'Soleil',
  'segue-1': 'Segue 1',
  'milky-way': 'Voie lactée',
  sagittarius: 'Naine du Sagittaire',
  lmc: 'Grand Nuage de Magellan',
  smc: 'Petit Nuage de Magellan',
  m31: 'Andromède',
  m33: 'Galaxie du Triangle',
};
export const galaxyStops = [
  'milky-way',
  'segue-1',
  'sagittarius',
  'lmc',
  'smc',
  'm31',
  'm33',
] as const satisfies readonly AtlasGalaxyId[];
export function isGalaxy(id: string): id is AtlasGalaxyId {
  return Object.hasOwn(galacticBodies, id);
}
export function isFlightBody(value: unknown): value is FlightBody {
  return typeof value === 'string' && Object.hasOwn(flightNames, value);
}

export type FlightWorld = ReturnType<typeof flightWorld>;
export type CameraPose = { center: Vec3; distance: number; yaw: number; pitch: number; focalScale?: number; roll?: number };
export const flightIds: readonly FlightBody[] = [...solarStops, ...galaxyStops, ...starStops];
const tilt = 23.4392911 * rad;
const smooth = (x: number) => x * x * (3 - 2 * x);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

// Mean J2000 pole directions (RA, Dec in ICRF), rounded from NAIF PCK 00011.
// The short visit freezes the epoch. Surface markings on other worlds are illustrative.
const poles: Record<PlanetId | PlutoBody, [number, number]> = {
  pluto:[132.993,-6.163], charon:[132.993,-6.163],
  mercury: [281.01, 61.42],
  venus: [272.76, 67.16],
  earth: [0, 90],
  mars: [317.68, 52.89],
  jupiter: [268.06, 64.5],
  saturn: [40.59, 83.54],
  uranus: [257.31, -15.18],
  neptune: [299.36, 43.46],
};
function neptuneArgument(tdb:number) {
  return (357.85+52.316*tdb/36525)*rad;
}
export function planetPole(id: PlanetId | PlutoBody, day=0): Vec3 {
  const n=id==='neptune'?neptuneArgument(daysSinceJ2000(day)):0;
  const a=(poles[id][0]+(id==='neptune'?.70*Math.sin(n):0))*rad;
  const d=(poles[id][1]-(id==='neptune'?.51*Math.cos(n):0))*rad;
  const y = Math.cos(d) * Math.sin(a),
    z = Math.sin(d);
  return [
    Math.cos(d) * Math.cos(a),
    y * Math.cos(tilt) + z * Math.sin(tilt),
    -y * Math.sin(tilt) + z * Math.cos(tilt),
  ];
}
const giant = hipparcosStars.find(entry => entry.hip === stellarNeighbours.arcturus.hip)!;
const arcturus = {
  position: scale3(equatorialToFlight(giant.direction), auPerLightYear / giant.inverseDistanceLy),
  radius: stellarNeighbours.arcturus.radiusSolar * SUN_NOMINAL_RADIUS_M / AU_METERS,
};
export const galacticBodies = Object.fromEntries(
  atlasGalaxies.map((g) => {
    const a = g.ra * rad,
      d = g.dec * rad;
    const direction = equatorialToFlight([Math.cos(a) * Math.cos(d), Math.sin(a) * Math.cos(d), Math.sin(d)]);
    return [
      g.id,
      {
        position: scale3(direction, g.distanceLy * auPerLightYear),
        radius: g.radiusLy * auPerLightYear,
        flattening: 1,
        orbit: [] as Vec3[],
        basis: galaxyBasis(g).map(equatorialToFlight),
        galaxy: g,
      },
    ];
  }),
) as Record<
  AtlasGalaxyId,
  {
    position: Vec3;
    radius: number;
    flattening: number;
    orbit: Vec3[];
    basis: Vec3[];
    galaxy: (typeof atlasGalaxies)[number];
  }
>;
/** Instantaneous heliocentric two-body ellipse through the ephemeris state.
 * Physical positions stay in AU right through perspective projection. */
export function osculatingOrbit(positionM: Vec3, velocity: Vec3, gm: number = DE440_MU_SUN_M3_PER_S2): Vec3[] {
  const h = cross3(positionM, velocity),
    normal = normalize3(h);
  const direction = normalize3(positionM);
  const eccentric = sub3(scale3(cross3(velocity, h), 1 / gm), direction);
  const side = cross3(normal, direction),
    p = dot3(h, h) / (gm * AU_METERS);
  return Array.from({ length: 193 }, (_, i) => {
    const a = (2 * Math.PI * i) / 192;
    const radial = add3(scale3(direction, Math.cos(a)), scale3(side, Math.sin(a)));
    return scale3(radial, p / (1 + dot3(eccentric, radial)));
  });
}
export function flightWorld(day: number) {
  const solar = Object.fromEntries(
    solarStops.map((id) => {
      if(id==='charon'){
        const primary=getPlanetariumState('pluto',day,'UTC');
        const relative=charonState(day);
        return [id,{position:add3(primary.positionUa,scale3(relative.posM,1/AU_METERS)),radius:plutoRadii.charon*1000/AU_METERS,flattening:1,orbit:osculatingOrbit(relative.posM,relative.velMPerS,(869.3+106.1)*1e9).map(p=>add3(primary.positionUa,p))}];
      }
      const entry = WORKSHOP_SOLAR_CATALOG.bodies[id];
      const radius = id === 'pluto' ? plutoRadii.pluto*1000 : id === 'sun' ? SUN_NOMINAL_RADIUS_M : (entry.equatorialRadiusM ?? entry.meanRadiusM)!;
      const state = getPlanetariumState(id, day, 'UTC');
      return [
        id,
        {
          position: state.positionUa,
          radius: radius / AU_METERS,
          orbit: id === 'sun' ? [] : osculatingOrbit(state.posM, state.velMPerS),
          flattening: id==='pluto' ? 1 : (entry.polarRadiusM ?? radius) / radius,
        },
      ];
    }),
  ) as Record<SolarStop, { position: Vec3; radius: number; flattening: number; orbit: Vec3[] }>;
  return { ...solar, ...galacticBodies, arcturus, ...stellarPairs(julianYearAt(planetariumUtcMs(day))) };
}
// Rotate the observer to the 167-degree phase sampled by MVIC on departure.
export function plutoHazeCamera(world:FlightWorld):CameraPose {
  const away=normalize3(world.pluto.position),side=normalize3(cross3([0,0,1],away));
  const angle=13*Math.PI/180;
  const eye=add3(scale3(away,Math.cos(angle)),scale3(side,Math.sin(angle)));
  return {center:world.pluto.position,yaw:Math.atan2(eye[1],eye[0]),pitch:Math.asin(eye[2]),distance:world.pluto.radius*14,focalScale:3.2};
}
export function arrival(world: FlightWorld, id: FlightBody): CameraPose {
  if (isGalaxy(id)) {
    const { position, radius, basis } = galacticBodies[id];
    const normal = basis[2],
      horizontal = Math.hypot(normal[0], normal[1]);
    const meridian: Vec3 = [
      (normal[0] * normal[2]) / horizontal,
      (normal[1] * normal[2]) / horizontal,
      -horizontal,
    ];
    const sideways = cross3(normal, meridian);
    const side = add3(scale3(meridian, Math.cos(0.37)), scale3(sideways, Math.sin(0.37)));
    const angle = id === 'm31' ? 0.45 : 0.74;
    const model = galacticBodies[id].galaxy;
    const front =
      model.kind === 'dwarf' || model.kind === 'irregular'
        ? normalize3(scale3(position, -1))
        : add3(scale3(side, Math.cos(angle)), scale3(normal, Math.sin(angle)));
    return {
      center: position,
      distance: radius * 2.95,
      yaw: Math.atan2(front[1], front[0]),
      pitch: Math.asin(front[2]),
    };
  }
  if (id === 'sun' || isStar(id))
    return { center: world[id].position, distance: world[id].radius * 4.1, yaw: 0.75, pitch: 0.26 };
  const body = world[id],
    sun = scale3(body.position, -1);
  const ringed = id === 'saturn' || id === 'uranus';
  let yaw = Math.atan2(sun[1], sun[0]) + 0.86,
    pitch = 0.39;
  if (ringed) {
    // Approach on the illuminated face of the rings. Dragging can reveal the shaded side.
    const pole = planetPole(id),
      light = normalize3(sun);
    const elevation = dot3(light, pole);
    const meridian = normalize3(sub3(light, scale3(pole, elevation)));
    const axis = add3(scale3(meridian, Math.cos(0.76)), scale3(cross3(pole, meridian), Math.sin(0.76)));
    const front = add3(scale3(axis, Math.cos(0.42)), scale3(pole, Math.sign(elevation || 1) * Math.sin(0.42)));
    yaw = Math.atan2(front[1], front[0]);
    pitch = Math.asin(front[2]);
  }
  return { center: body.position, yaw, pitch, distance: body.radius * (ringed ? 6.05 : 3.8) };
}
/** Rotate around the line of nodes so the projected disk is horizontal in
 * profile. Both presets use the same pole, centre, distance and camera scale. */
export function diskOrientation(id: AtlasGalaxyId, inclination: number) {
  const n = galacticBodies[id].basis[2],
    lat = Math.asin(n[2]);
  return { yaw: Math.atan2(n[1], n[0]), pitch: lat - (lat >= 0 ? 1 : -1) * inclination };
}
export function diskInclination(id: AtlasGalaxyId, pose: CameraPose) {
  const n = galacticBodies[id].basis[2],
    cp = Math.cos(pose.pitch);
  const cosine = cp * (Math.cos(pose.yaw) * n[0] + Math.sin(pose.yaw) * n[1]) + Math.sin(pose.pitch) * n[2];
  return Math.acos(Math.min(1, Math.abs(cosine)));
}
export const flightFarDistance = 8_000_000 * auPerLightYear;
export function nearFlightDistance(radius: number) {
  return radius > auPerLightYear ? 0.012 * radius : 1.65 * radius;
}
export function orbitCamera(
  pose: CameraPose,
  radius: number,
  yaw: number,
  pitch: number,
  zoom: number,
  minDistance = nearFlightDistance(radius),
): CameraPose {
  return {
    ...pose,
    yaw: pose.yaw + yaw,
    pitch: Math.max(-1.48, Math.min(1.48, pose.pitch + pitch)),
    distance: Math.max(minDistance, Math.min(flightFarDistance, pose.distance * Math.exp(zoom))),
  };
}

export const flightDepartureEnd = 0.36;
export const flightApproachStart = 0.64;

export function cameraInFlight(start: CameraPose, end: CameraPose, progress: number): CameraPose {
  if (progress <= 0) return start;
  if (progress >= 1) return end;
  const span = norm3(sub3(start.center, end.center));
  const wide = Math.max(start.distance, end.distance, span * 1.45);
  const crossing = smooth(
    Math.min(1, Math.max(0, (progress - flightDepartureEnd) / (flightApproachStart - flightDepartureEnd))),
  );
  const yawChange = Math.atan2(Math.sin(end.yaw - start.yaw), Math.cos(end.yaw - start.yaw));
  let distance = wide;
  if (progress < flightDepartureEnd)
    distance = Math.exp(mix(Math.log(start.distance), Math.log(wide), smooth(progress / flightDepartureEnd)));
  else if (progress > flightApproachStart)
    distance = Math.exp(
      mix(
        Math.log(wide),
        Math.log(end.distance),
        smooth((progress - flightApproachStart) / (1 - flightApproachStart)),
      ),
    );
  return {
    ...(start.focalScale || end.focalScale ? {
      focalScale: Math.exp(mix(Math.log(start.focalScale ?? 1), Math.log(end.focalScale ?? 1), smooth(progress))),
    } : {}),
    roll: mix(start.roll ?? 0, end.roll ?? 0, smooth(progress)),
    center:
      crossing === 1
        ? end.center
        : crossing === 0
          ? start.center
          : add3(scale3(start.center, 1 - crossing), scale3(end.center, crossing)),
    distance,
    yaw: start.yaw + yawChange * crossing,
    pitch: mix(start.pitch, end.pitch, crossing),
  };
}
export interface ObserverPose {
  eye: Vec3;
  front: Vec3;
  right: Vec3;
  up: Vec3;
  distance: number;
  focalScale?: number;
}
export function observerFromOrbit(pose: CameraPose): ObserverPose {
  const cy = Math.cos(pose.yaw), sy = Math.sin(pose.yaw), cp = Math.cos(pose.pitch), sp = Math.sin(pose.pitch);
  const front: Vec3 = [cy * cp, sy * cp, sp];
  const level: Vec3 = [-sy, cy, 0];
  const right = pose.roll
    ? add3(scale3(level, Math.cos(pose.roll)), scale3(cross3(front, level), Math.sin(pose.roll)))
    : level;
  return {eye:add3(pose.center,scale3(front,pose.distance)), front, right, up:cross3(front,right),
    distance:pose.distance,focalScale:pose.focalScale};
}
export function flightCamera(pose: CameraPose | ObserverPose, width: number, height: number) {
  const free = 'eye' in pose;
  const { eye, front, right, up } = free ? pose : observerFromOrbit(pose);
  const focal = Math.min(height * 1.18, width * 1.12) * (pose.focalScale ?? 1);
  const cx = width * (free || width < 580 ? 0.5 : 0.605),
    cyScreen = height * 0.5;
  function project(vector: Vec3) {
    const depth = -dot3(vector, front);
    if (depth <= 0) return null;
    return {
      x: cx + (focal * dot3(vector, right)) / depth,
      y: cyScreen - (focal * dot3(vector, up)) / depth,
      depth,
    };
  }
  // Subtract the orbital target before applying the camera offset. A nearby
  // white dwarf is only a few thousand kilometres across in an AU-based world.
  const body = free
    ? (pos: Vec3) => project(sub3(pos, eye))
    : (pos: Vec3) => project(sub3(sub3(pos, pose.center), scale3(front, pose.distance)));
  return { eye, front, right, up, focal, cx, cy: cyScreen, project, body };
}
export function flightRay(camera: ReturnType<typeof flightCamera>, x: number, y: number): Vec3 {
  return add3(
    scale3(camera.front, -1),
    add3(scale3(camera.right, (x - camera.cx) / camera.focal), scale3(camera.up, (camera.cy - y) / camera.focal)),
  );
}
/** Intersection with the selected galactic disk. Picking uses the very same camera
 * and projected centre as the rendered sky, including touch portrait framing. */
export function pickGalaxyOffset(
  id: AtlasGalaxyId,
  camera: ReturnType<typeof flightCamera>,
  x: number,
  y: number,
): Vec3 | null {
  const g = galacticBodies[id],
    normal = g.basis[2];
  const ray = flightRay(camera, x, y);
  const relative = sub3(camera.eye, g.position),
    dot = dot3(ray, normal);
  if (Math.abs(dot) < 0.025) return null;
  const distance = -dot3(relative, normal) / dot;
  if (distance <= 0) return null;
  const hit = add3(relative, scale3(ray, distance));
  return norm3(hit) <= g.radius * 1.12 ? hit : null;
}
export function diskOffset(id: AtlasGalaxyId, [x, y, z]: Vec3): Vec3 {
  const g = galacticBodies[id];
  return scale3(add3(scale3(g.basis[0], x), add3(scale3(g.basis[1], y), scale3(g.basis[2], z))), g.radius);
}
/** Linear scale at the plane through the point of interest, measured across the screen. */
export function flightRuler(distance: number, focal: number, maxPixels: number) {
  const span = (distance * maxPixels) / focal;
  const [unit, multiplier] =
    span > 0.04 * auPerLightYear
      ? (['année-lumière', 1 / auPerLightYear] as const)
      : span > 0.04
        ? (['UA', 1] as const)
        : span>0 && span*AU_METERS<1000 ? (['m',AU_METERS] as const) : (['km', AU_METERS / 1000] as const);
  const max = span * multiplier,
    power = 10 ** Math.floor(Math.log10(max));
  const level = max / power,
    value = (level >= 5 ? 5 : level >= 2 ? 2 : 1) * power;
  return {
    pixels: maxPixels * (value / max),
    label: new Intl.NumberFormat('fr-FR', { maximumSignificantDigits: 2 }).format(value) + ' ' + (unit === 'année-lumière' && value >= 2 ? 'années-lumière' : unit),
  };
}
export type FlightCamera = ReturnType<typeof flightCamera>;
// Mean IAU prime meridians and sidereal spin (degrees per TDB day; NAIF PCK 00011).
const spin: Record<PlanetId | PlutoBody, [number, number]> = {
  pluto:[302.695,56.3625225], charon:[122.695,56.3625225],
  mercury: [329.5988, 6.1385108],
  venus: [160.2, -1.4813688],
  earth: [190.147, 360.9856235],
  mars: [176.63, 350.89198226],
  jupiter: [284.95, 870.536],
  saturn: [38.9, 810.7939024],
  uranus: [203.81, -501.1600928],
  neptune: [249.978, 541.1397757],
};
function daysSinceJ2000(day: number) {
  return planetariumEpochAtUtcDay(day) / 86400;
}
// Fixed axes at this visit's epoch. Reuse them while the child orbits the globe.
const earthFrames = new Map<number, { zero: Vec3; east: Vec3; north: Vec3 }>();
export function terrestrialAxes(day: number) {
  const cached = earthFrames.get(day);
  if (cached) return cached;
  const epoch = planetariumEpochAtUtcDay(day);
  const angle = greenwichApparentSiderealDegrees(planetariumUtcMs(day), epoch) * rad;
  const toFlight = (v: Vec3) => equatorialToFlight(trueOfDateToGcrs(v, epoch));
  const axes = {
    zero: toFlight([Math.cos(angle), Math.sin(angle), 0]),
    east: toFlight([-Math.sin(angle), Math.cos(angle), 0]),
    north: toFlight([0, 0, 1]),
  };
  earthFrames.clear();
  earthFrames.set(day, axes);
  return axes;
}
// IAU libration in longitude from NAIF pck00011, angles in degrees per TDB day.
function mercuryLibration(t:number){
  return .01067257*Math.sin(rad*(174.7910857+4.092335*t))-.00112309*Math.sin(rad*(349.5821714+8.184670*t))
    -.00011040*Math.sin(rad*(164.3732571+12.277005*t))-.00002539*Math.sin(rad*(339.1643429+16.369340*t))
    -.00000571*Math.sin(rad*(153.9554286+20.461675*t));
}
export function planetAxes(id: PlanetId | PlutoBody, day:number, layer:'surface'|'clouds'='surface') {
  if(id==='earth')return terrestrialAxes(day);
  const tdb=daysSinceJ2000(day), century=tdb/36525;
  const neptuneN=id==='neptune'?neptuneArgument(tdb):0;
  const a=(id==='mercury' ? 281.0103-.0328*century : poles[id][0]+.70*Math.sin(neptuneN))*rad;
  const dec=(61.4155-.0049*century)*rad;
  const north=id==='mercury' ? equatorialToFlight([Math.cos(a)*Math.cos(dec),Math.sin(a)*Math.cos(dec),Math.sin(dec)]) : planetPole(id,day);
  const node = equatorialToFlight([-Math.sin(a), Math.cos(a), 0]),
    w = ((spin[id][0]+spin[id][1]*tdb+(id==='mercury'?mercuryLibration(tdb):-.48*Math.sin(neptuneN)))%360)*rad +
      (id === 'venus' && layer === 'clouds' ? day * venusEquatorRate : 0);
  const zero = add3(scale3(node, Math.cos(w)), scale3(cross3(north, node), Math.sin(w)));
  const east = cross3(north, zero);
  return {zero,east,north};
}
export function bodyFrame(
  id: PlanetId | PlutoBody,
  toEye: Vec3,
  camera: Pick<FlightCamera, 'up' | 'right'>,
  day: number,
  layer: 'surface' | 'clouds' = 'surface',
) {
  // Billboard basis at the body's own line of sight, including off-axis passages.
  const {front,right,up}=tangentAxes(toEye,camera);
  const {zero,east,north}=planetAxes(id,day,layer);
  const local = (v: Vec3): Vec3 => [dot3(v, zero), dot3(v, east), dot3(v, north)];
  return { right: local(right), up: local(up), front: local(front), local, north, skyRight: right, skyUp: up };
}
export function solarAppearance(toEye: Vec3, camera: FlightCamera, day: number) {
  const days = daysSinceJ2000(day);
  const axes = solarBodyAxes(days * 86400),
    basis = [axes.xAxis, axes.yAxis, axes.zAxis].map(equatorialToFlight);
  const {front,right,up}=tangentAxes(toEye,camera);
  const local = (v: Vec3): Vec3 => [dot3(v, basis[0]), dot3(v, basis[1]), dot3(v, basis[2])];
  return { right: local(right), up: local(up), front: local(front), solarDays: days };
}
/** A viewing or lighting direction is geocentric. A pin on the WGS84 surface
 * needs the geodetic latitude of the point where that radial line hits the globe. */
export function earthCoordinates(direction: Vec3, day: number, kind: 'direction' | 'surface' = 'direction') {
  const axes = terrestrialAxes(day);
  const x = dot3(direction, axes.zero), y = dot3(direction, axes.east), z = dot3(direction, axes.north);
  const horizontal = Math.hypot(x, y) * (kind === 'surface' ? 1 - WGS84_ECCENTRICITY_SQ : 1);
  return { latitude: Math.atan2(z, horizontal) * deg, longitude: Math.atan2(y, x) * deg };
}
export function terrestrialView(toEye: Vec3, sun: Vec3, frame: ReturnType<typeof bodyFrame>, day: number, distanceRadii: number) {
  return {
    view: { ...earthCoordinates(toEye, day), distanceRadii },
    sun: { ...earthCoordinates(sun, day), distanceAu: norm3(sun) },
    roll: Math.atan2(-dot3(frame.north, frame.skyRight), dot3(frame.north, frame.skyUp)) * deg,
  };
}

export function solarLimb(camera:FlightCamera,world:FlightWorld,day:number):SolarLimb|undefined{
  const earthEye=scale3(sub3(camera.eye,world.earth.position),1/world.earth.radius);
  if(norm3(earthEye)>4)return;
  const axes=terrestrialAxes(day);
  function oblate(v:Vec3):Vec3{
    return [dot3(v,axes.zero),dot3(v,axes.east),dot3(v,axes.north)/(1-WGS84_FLATTENING)];
  }
  const eye=oblate(earthEye),centre=oblate(normalize3(scale3(camera.eye,-1)));
  const slope=world.sun.radius/Math.sqrt(dot3(camera.eye,camera.eye)-world.sun.radius**2);
  if(tangentAltitude(eye,...centre)>ATMOSPHERE_KM+2*slope*norm3(eye)*RADIUS_KM)return;
  const {right,up}=tangentAxes(camera.eye,camera);
  return {eye,centre,right:oblate(scale3(right,slope)),up:oblate(scale3(up,slope))};
}
