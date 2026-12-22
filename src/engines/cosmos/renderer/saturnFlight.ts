import { WORKSHOP_SOLAR_CATALOG } from '../labs/solarCatalog';
import { AU_METERS } from '../physics/constants';
import { add3, sub3, dot3, cross3, normalize3, norm3, scale3 } from '../physics/ephemeris';
import { saturnNormalDepth } from '../physics/saturnRings';
import { planetPole, type FlightWorld, type ObserverPose } from './planetFlight';
import type { Vec3 } from '../types';

const km = 1000 / AU_METERS,
  pole = planetPole('saturn');
export const ringStops = {
  horizon: 'Saturne à l’horizon',
  lit: 'Face éclairée',
  dark: 'Face sombre',
  edge: 'Anneaux vus par la tranche',
  b: 'Survol de l’anneau B',
  cassini: 'Division de Cassini',
  encke: 'Division d’Encke',
  keeler: 'Division de Keeler',
};
export type RingStop = keyof typeof ringStops;
const closeStops = {
  b: [108000, 4000, 2600],
  cassini: [119200, 4800, 3400],
  encke: [133585, 440, 320],
  keeler: [136505, 75, 55],
} as const;
export function ringVisit(world: FlightWorld, stop: RingStop): ObserverPose {
  const saturn = world.saturn,
    sun = normalize3(scale3(saturn.position, -1)),
    northLight = dot3(sun, pole);
  const noon = normalize3(sub3(sun, scale3(pole, northLight))),
    east = cross3(pole, noon);
  const radial = add3(scale3(noon, 0.7), scale3(east, Math.sqrt(1 - 0.7 ** 2))),
    side = northLight >= 0 ? 1 : -1;
  if (stop === 'horizon') {
    const offset = add3(scale3(radial, 133585 * km), scale3(pole, 2000 * km * side));
    return ringHorizon(world, offset, radial, side);
  }
  let offset: Vec3,
    focus: Vec3 = [0, 0, 0];
  if (stop === 'lit' || stop === 'dark' || stop === 'edge') {
    const elevation = side * (stop === 'edge' ? 0.003 : stop === 'lit' ? 0.43 : -0.43);
    offset = scale3(
      add3(scale3(radial, Math.cos(elevation)), scale3(pole, Math.sin(elevation))),
      6.05 * saturn.radius,
    );
  } else {
    const [radius, approach, height] = closeStops[stop];
    focus = scale3(radial, radius * km);
    offset = add3(focus, add3(scale3(radial, approach * km), scale3(pole, height * km * side)));
  }
  const front = normalize3(sub3(offset, focus));
  const right = normalize3(cross3(scale3(pole, side), front));
  return {
    eye: add3(saturn.position, offset),
    front,
    right,
    up: cross3(front, right),
    distance: norm3(sub3(offset, focus)),
  };
}
export function ringCoordinates(offset: Vec3) {
  const height = dot3(offset, pole),
    radius = norm3(sub3(offset, scale3(pole, height)));
  return { height: height / km, radius: radius / km };
}
export function ringClearance(offset: Vec3) {
  const { height, radius } = ringCoordinates(offset);
  return km * Math.max(8, Math.hypot(height, Math.max(0, 66900 - radius, radius - 141000)));
}
export function ringSight(eye: Vec3, front: Vec3, world: FlightWorld) {
  const toEye = scale3(sub3(eye, world.saturn.position), 1 / km);
  const h = dot3(toEye, pole),
    mu = dot3(front, pole);
  if (Math.abs(mu) < 1e-7) return null;
  const t = h / mu;
  if (t <= 0) return null;
  // A ray into Saturn's globe cannot probe the ring on its far side.
  const polar = world.saturn.flattening,
    stretch = 1 / (polar * polar) - 1,
    R = world.saturn.radius / km;
  const aa = 1 + stretch * mu * mu,
    along = dot3(toEye, front) + stretch * h * mu;
  const det = along * along - aa * (dot3(toEye, toEye) + stretch * h * h - R * R);
  if (det > 0 && along > 0 && (along - Math.sqrt(det)) / aa < t) return null;
  const radius = norm3(sub3(toEye, scale3(front, t)));
  if (radius < 66900 || radius > 141000) return null;
  const tau = saturnNormalDepth(radius);
  return { radius, tau, transmission: Math.exp(-tau / Math.abs(mu)) };
}

// Near-equatorial circular orbit under monopole + Saturn's J2. The linearised
// vertical frequency differs from the azimuthal one, so the nodes regress.
// J2 and its 60,330 km reference radius: Iess et al. 2019, Table 1.
const enckeRadius = 133585,
  j2Term = 0.016290573 * (60330 / enckeRadius) ** 2;
const keplerSq = WORKSHOP_SOLAR_CATALOG.bodies.saturn.muM3PerS2 / (enckeRadius * 1000) ** 3;
const n = Math.sqrt(keplerSq * (1 + 1.5 * j2Term)),
  vertical = Math.sqrt(keplerSq * (1 + 4.5 * j2Term));
export const enckeOrbit = {
  period: (2 * Math.PI) / n,
  speed: enckeRadius * n,
  height: enckeRadius * Math.sin(0.022),
};
export function ringOrbitPlane(world: FlightWorld) {
  const light = normalize3(scale3(world.saturn.position, -1)),
    elevation = dot3(light, pole);
  const noon = normalize3(sub3(light, scale3(pole, elevation)));
  const node = normalize3(add3(scale3(noon, 0.7), scale3(cross3(pole, noon), Math.sqrt(1 - 0.7 ** 2))));
  return { node, east: cross3(pole, node), side: elevation >= 0 ? 1 : -1 };
}
function ringHorizon(world: FlightWorld, offset: Vec3, radial: Vec3, side: number): ObserverPose {
  // Keep the pole on the same side of the frame through the equatorial crossing.
  const front = normalize3(
    add3(add3(scale3(radial, 0.95), scale3(cross3(pole, radial), 0.32)), scale3(pole, 0.095 * side)),
  );
  const right = normalize3(cross3(scale3(pole, side), front));
  return {
    eye: add3(world.saturn.position, offset),
    front,
    right,
    up: cross3(front, right),
    distance: norm3(offset),
  };
}
export function enckeView(world: FlightWorld, plane: ReturnType<typeof ringOrbitPlane>, seconds: number) {
  const radial = add3(scale3(plane.node, Math.cos(n * seconds)), scale3(plane.east, Math.sin(n * seconds)));
  const height = plane.side * enckeOrbit.height * Math.cos(vertical * seconds);
  const offset = add3(scale3(radial, enckeRadius * km), scale3(pole, height * km));
  return ringHorizon(world, offset, radial, plane.side);
}

export const saturnCloudStops = {
  bandes: 'Bandes équatoriales',
  hexagone: 'Hexagone du pôle Nord',
  sud: 'Hémisphère sud',
  cyclone: 'Cyclone du pôle Sud',
  oeil: 'Œil du pôle Nord',
  mur: 'Au bord du cyclone sud',
} as const;
export type SaturnCloudStop = keyof typeof saturnCloudStops;
export function isSaturnCloudStop(value: unknown): value is SaturnCloudStop {
  return typeof value === 'string' && Object.hasOwn(saturnCloudStops, value);
}

// Use the sunward meridian at the simulation epoch. Surface positions use
// planetographic latitude on the same 1-bar ellipsoid as the Hubble maps.
export function saturnCloudView(world: FlightWorld, stop: SaturnCloudStop): ObserverPose {
  const body = world.saturn;
  const sun = normalize3(scale3(body.position,-1));
  const noon = normalize3(sub3(sun,scale3(pole,dot3(sun,pole))));
  const east = cross3(pole,noon);
  const meridian = (angle: number) => add3(scale3(noon,Math.cos(angle)),scale3(east,Math.sin(angle)));
  const site = (latitude: number, longitude: number, altitude: number) => {
    const beta = latitude*Math.PI/180, c = Math.cos(beta), s = Math.sin(beta);
    const prime = body.radius/Math.sqrt(1-(1-body.flattening**2)*s*s);
    return add3(scale3(meridian(longitude), (prime+altitude*km)*c),
      scale3(pole,(prime*body.flattening**2+altitude*km)*s));
  };
  const [eye, aim] = stop==='hexagone'
    ? [site(90,0,41500),site(88,.1,0)]
    : stop==='cyclone' ? [site(-89.5,1.4,10200),site(-90,0,0)]
    : stop==='oeil' ? [site(89.6,1.4,8100),site(90,0,0)]
    : stop==='mur' ? [site(-87.2,1.57,1720),site(-88.85,1.25,0)]
    : stop==='sud' ? [site(-50,.28,66000),site(-38,.08,0)]
    : [site(-13,-1.34,9300),site(-7,-1.04,0)];
  const front = normalize3(sub3(eye,aim));
  const vertical = stop==='bandes' ? normalize3(eye) : pole;
  const right = normalize3(cross3(vertical,front));
  return {eye:add3(body.position,eye),front,right,up:cross3(front,right),distance:norm3(sub3(eye,aim))};
}
