import { add3, cross3, dot3, norm3, normalize3, scale3, sub3 } from '../physics/ephemeris';
import {
  s2At,
  s2Orbit,
  s2RadiusAu,
  s2RadiusSolar,
  s2Temperature,
  s2SpinDays,
  s2Target,
  type S2View,
} from '../physics/s2';
import { equatorialToEcliptic } from '../physics/frames';
import type { Vec3 } from '../types';
import type { ObserverPose } from './planetFlight';
import { sgrWaypoint } from './sgrFlight';

// Beyond this volume the nuclear star field blends back into the Galactic disk.
export const s2RegionAu = 12500;
// Approximate visual irradiance at 550 nm relative to the Sun at one AU.
// The detector compresses this inverse-square flux before displaying a point source.
const visibleLuminosity = (s2RadiusSolar ** 2 * Math.expm1(26160 / 5772)) / Math.expm1(26160 / s2Temperature);
export const s2VisualIrradiance = (distanceAu: number) => visibleLuminosity / (distanceAu * distanceAu);
const away = normalize3(sgrWaypoint.position),
  pole = equatorialToEcliptic([0, 0, 1]);
const east = normalize3(cross3(pole, away)),
  north = cross3(away, east);
// The pole direction in the sky plane is illustrative. In the co-rotating
// equatorial frame the same patch stays attached to the sphere in both renderers.
export function s2SurfaceAxes(axes: Pick<ObserverPose, 'front' | 'up' | 'right'>, days: number) {
  const angle = (2 * Math.PI * (days % s2SpinDays)) / s2SpinDays,
    c = Math.cos(angle),
    s = Math.sin(angle);
  function toSurface(v: Vec3): Vec3 {
    const x = dot3(v, east),
      y = -dot3(v, away);
    return [c * x + s * y, -s * x + c * y, dot3(v, north)];
  }
  return { front: toSurface(axes.front), right: toSurface(axes.right), up: toSurface(axes.up) };
}
export function s2Offset(v: { east: number; north: number; away: number }): Vec3 {
  return add3(scale3(east, v.east), add3(scale3(north, v.north), scale3(away, v.away)));
}
export function s2Waypoint(days: number) {
  return {
    id: s2Target,
    name: 'S2',
    position: add3(sgrWaypoint.position, s2Offset(s2At(days))),
    radius: s2RadiusAu,
    solid: true,
  };
}
export function s2Pose(days: number, view: S2View): ObserverPose {
  const star = s2Waypoint(days),
    offset = sub3(star.position, sgrWaypoint.position);
  // Equatorial north up; increasing right ascension is left on the sky from Earth.
  let front = scale3(away, -1);
  let centre = add3(sgrWaypoint.position, scale3(s2Offset(s2At(0.5 * s2Orbit.periodDays)), 0.46));
  let distance = 2750;
  if (view === 'plane') front = normalize3(cross3(s2Offset(s2At(0)), s2Offset(s2At(20))));
  if (view === 'passage') {
    centre = add3(sgrWaypoint.position, scale3(offset, 0.47));
    distance = norm3(offset) * 1.85;
  }
  if (view === 'star') {
    centre = star.position;
    distance = star.radius * 3.8;
    front = normalize3(add3(normalize3(offset), scale3(east, 0.22)));
  }
  const reference = Math.abs(dot3(north, front)) > 0.995 ? east : north;
  const right = normalize3(cross3(reference, front));
  return {
    eye: add3(centre, scale3(front, distance)),
    front,
    right,
    up: cross3(front, right),
    distance,
    focalScale: 1,
  };
}
