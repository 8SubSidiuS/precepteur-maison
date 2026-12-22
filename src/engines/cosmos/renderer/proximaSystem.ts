import { AU_METERS, DEG_TO_RAD } from '../physics/constants';
import { add3, cross3, dot3, norm3, normalize3, scale3, sub3 } from '../physics/ephemeris';
import {
  proximaBarycentre,
  proximaEast,
  proximaHost,
  proximaIds,
  proximaInclination,
  proximaName,
  proximaNorth,
  proximaPhase,
  proximaPlanetRadius,
  proximaPlanets,
  proximaRadial,
  proximaRadius,
  proximaRotationDays,
  type ProximaId,
  type ProximaPlanet,
} from '../physics/proxima';
import type { Vec3 } from '../types';
import type { ObserverPose } from './planetFlight';

export interface ProximaBody {
  id: ProximaId;
  name: string;
  position: Vec3;
  radius: number;
  pole: Vec3;
  solid: true;
}
export type ProximaView = 'overview' | 'globe' | 'horizon';
// Absolute node is unknown. Orient it east; incline the common plane to the sky.
const conjunction = add3(
  scale3(proximaRadial, -Math.sin(proximaInclination)),
  scale3(proximaNorth, Math.cos(proximaInclination)),
);
const pole = normalize3(cross3(conjunction, proximaEast));
function direction(angle: number) {
  return add3(scale3(conjunction, Math.cos(angle)), scale3(proximaEast, Math.sin(angle)));
}
export function proximaBodies(day: number): ProximaBody[] {
  let position = proximaBarycentre(day);
  const offsets = proximaIds.map((id) => {
    const orbit = proximaPlanets[id],
      d = direction(proximaPhase(id, day));
    const reflexAu =
      (orbit.k * orbit.period * 86400) / (2 * Math.PI * Math.sin(proximaInclination) * AU_METERS);
    position = sub3(position, scale3(d, reflexAu));
    return scale3(d, orbit.axis);
  });
  return [
    { id: proximaHost, name: proximaName(proximaHost), position, radius: proximaRadius, pole, solid: true },
    ...proximaIds.map((id, i) => ({
      id,
      name: proximaName(id),
      position: add3(position, offsets[i]),
      radius: proximaPlanetRadius(id),
      pole,
      solid: true as const,
    })),
  ];
}
export function proximaTracks(star: Vec3) {
  return proximaIds.map((id) =>
    Array.from({ length: 129 }, (_, i) =>
      add3(star, scale3(direction((i * 2 * Math.PI) / 128), proximaPlanets[id].axis)),
    ),
  );
}
export function proximaFrame(body: ProximaBody, star: Vec3, day: number, v: Vec3): Vec3 {
  const x =
    body.id === proximaHost
      ? direction((2 * Math.PI * day) / proximaRotationDays)
      : normalize3(sub3(star, body.position));
  return [dot3(v, x), dot3(v, cross3(pole, x)), dot3(v, pole)];
}
export const defaultLimbElevation = 14;
export function proximaView(
  body: ProximaBody,
  star: Vec3,
  view: ProximaView,
  limbElevation = defaultLimbElevation,
): ObserverPose {
  if (view === 'horizon' && body.id !== proximaHost) {
    // At orbital altitude, the visible limb lies below the local horizontal.
    // Move along a circular low orbit until the stellar centre clears the limb
    // by the requested angle. The finite star distance matters near contact.
    const light = normalize3(sub3(star, body.position)),
      tangent = normalize3(cross3(pole, light));
    const height = 1.075,
      dip = Math.acos(1 / height),
      clearance = Math.max(3, Math.min(25, limbElevation)) * DEG_TO_RAD;
    const apparent = clearance - dip;
    const altitude =
      apparent + Math.asin((height * body.radius * Math.cos(apparent)) / norm3(sub3(star, body.position)));
    const outward = add3(scale3(light, Math.sin(altitude)), scale3(tangent, Math.cos(altitude)));
    const eye = add3(body.position, scale3(outward, height * body.radius));
    const sight = normalize3(sub3(star, eye)),
      right = normalize3(cross3(sight, outward)),
      up = normalize3(cross3(right, sight));
    // Frame the star above the centre and admit more foreground at high elevation.
    const pitch = 0.6 * clearance + 2 * DEG_TO_RAD;
    const front = add3(scale3(sight, -Math.cos(pitch)), scale3(up, Math.sin(pitch)));
    return {
      eye,
      front,
      right,
      up: cross3(front, right),
      distance: body.radius * 0.075,
      focalScale: 1.35 - (0.3 * (limbElevation - 3)) / 22,
    };
  }
  const overview = view === 'overview',
    center = overview ? star : body.position;
  const light = body.id === proximaHost ? scale3(proximaRadial, -1) : normalize3(sub3(star, body.position));
  const front = overview
    ? normalize3(add3(scale3(pole, 0.62), scale3(proximaEast, 0.8)))
    : normalize3(add3(add3(scale3(light, 0.63), scale3(cross3(pole, light), 0.75)), scale3(pole, 0.21)));
  const right = normalize3(cross3(pole, front)),
    distance = overview ? 0.15 : 3.35 * body.radius;
  return {
    eye: add3(center, scale3(front, distance)),
    front,
    right,
    up: cross3(front, right),
    distance,
    focalScale: 1,
  };
}
export function proximaReflectedLight(id: ProximaPlanet, phase: number) {
  return (
    0.18 *
    (proximaPlanetRadius(id) / proximaPlanets[id].axis) ** 2 *
    Math.max(0, (Math.sin(phase) + (Math.PI - phase) * Math.cos(phase)) / Math.PI)
  );
}
