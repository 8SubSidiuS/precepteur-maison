import { AU_METERS, DEG_TO_RAD, PARSEC_METERS } from '../physics/constants';
import { add3, cross3, dot3, norm3, normalize3, scale3, sub3 } from '../physics/ephemeris';
import {
  hostId,
  hostRadius,
  orbitalPhase,
  planetIds,
  planetRadius,
  solution,
  trappistHost,
  trappistName,
  type TrappistId,
} from '../physics/trappist';
import type { Vec3 } from '../types';
import { equatorialToFlight, type FlightCamera, type ObserverPose } from './planetFlight';

const ra = trappistHost.ra * DEG_TO_RAD,
  dec = trappistHost.dec * DEG_TO_RAD;
const radial = equatorialToFlight([
  Math.cos(ra) * Math.cos(dec),
  Math.sin(ra) * Math.cos(dec),
  Math.sin(dec),
]);
const east = equatorialToFlight([-Math.sin(ra), Math.cos(ra), 0]);
const north = cross3(radial, east);
export const hostDistance = (trappistHost.sy_dist * PARSEC_METERS) / AU_METERS;
export const hostPosition = scale3(radial, hostDistance);
export interface TrappistBody {
  id: TrappistId;
  name: string;
  position: Vec3;
  radius: number;
  pole: Vec3;
  solid: true;
}
const host: TrappistBody = {
  id: hostId,
  name: trappistName(hostId),
  position: hostPosition,
  radius: hostRadius,
  pole: north,
  solid: true,
};
// Coplanar nodes adopted along celestial east; transit photometry constrains
// the inclination to the sky, but does not measure the absolute node angle.
const orbits = planetIds.map((id) => {
  const p = solution(id),
    i = p.inclination * DEG_TO_RAD;
  const conjunction = add3(scale3(radial, -Math.sin(i)), scale3(north, Math.cos(i)));
  return { id, axis: p.axis, conjunction, pole: normalize3(cross3(conjunction, east)) };
});
function position(orbit: (typeof orbits)[number], phase: number) {
  return add3(
    hostPosition,
    add3(scale3(orbit.conjunction, orbit.axis * Math.cos(phase)), scale3(east, orbit.axis * Math.sin(phase))),
  );
}
export function trappistBodies(day: number): TrappistBody[] {
  return [
    host,
    ...orbits.map((o) => ({
      id: o.id,
      name: trappistName(o.id),
      radius: planetRadius(o.id),
      solid: true as const,
      pole: o.pole,
      position: position(o, orbitalPhase(o.id, day)),
    })),
  ];
}
export const trappistTracks = orbits.map((o) =>
  Array.from({ length: 129 }, (_, i) => position(o, (i * 2 * Math.PI) / 128)),
);
export function trappistView(body: TrappistBody, view: 'overview' | 'surface' | 'transit'): ObserverPose {
  let center = body.position,
    distance = body.radius * 3.35,
    focalScale = 1;
  let front: Vec3;
  if (view === 'transit') {
    // A virtual telescope on the Earth-facing side. At 500 AU the perspective
    // error for the outermost orbit is below 0.013 percent.
    center = hostPosition;
    distance = 500;
    front = scale3(radial, -1);
    focalScale = (0.26 * distance) / hostRadius;
  } else if (view === 'overview') {
    center = hostPosition;
    distance = 0.158;
    front = normalize3(add3(north, scale3(radial, -0.58)));
  } else {
    const light = body.id === hostId ? scale3(radial, -1) : normalize3(sub3(hostPosition, center));
    const tangent = normalize3(cross3(body.pole, light));
    front = normalize3(add3(add3(scale3(light, 0.48), scale3(tangent, 0.84)), scale3(body.pole, 0.24)));
  }
  const right = normalize3(cross3(north, front));
  return {
    eye: add3(center, scale3(front, distance)),
    front,
    right,
    up: cross3(front, right),
    distance,
    focalScale,
  };
}
// Synchronous rotation is an assumed surface frame. The substellar point is
// fixed in longitude, while the illuminated fraction changes with the observer.
export function trappistFrame(body: TrappistBody, v: Vec3): Vec3 {
  const x = body.id === hostId ? east : normalize3(sub3(hostPosition, body.position));
  const y = cross3(body.pole, x);
  return [dot3(v, x), dot3(v, y), dot3(v, body.pole)];
}

// An exposure metered on a luminous disc suppresses the faint background. Its
// contribution falls continuously towards the edge of the field and at night.
export function systemSkyTransmission(camera: FlightCamera, bodies: readonly {id:string;position:Vec3;radius:number}[]) {
  const star=bodies[0];
  let glare = 0;
  for (const b of bodies) {
    const p = camera.body(b.position);
    if (!p) continue;
    const fraction = (camera.focal * b.radius) / (p.depth * Math.min(camera.cx, camera.cy));
    if (fraction < 0.015) continue;
    const x = (p.x - camera.cx) / camera.cx,
      y = (p.y - camera.cy) / camera.cy;
    const weight = Math.min(1, Math.max(0, (1.12 - Math.max(Math.abs(x), Math.abs(y))) * 4));
    const eye = sub3(camera.eye, b.position);
    const illuminated =
      b===star
        ? 1
        : (1 + dot3(scale3(eye, 1 / norm3(eye)), normalize3(sub3(star.position, b.position)))) * 0.5;
    glare = Math.max(glare, weight * illuminated * fraction * (b===star ? 12 : 4));
  }
  const t = Math.min(1, glare);
  return 1 - t * t * (3 - 2 * t);
}

export const trappistSkyTransmission = systemSkyTransmission;
