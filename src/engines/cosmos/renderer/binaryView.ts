import { binaryFrames, binarySystems, type BinaryId } from '../physics/binaryStars';
import { add3, cross3, dot3, norm3, normalize3, scale3, sub3 } from '../physics/ephemeris';
import { observerFromOrbit, type FlightWorld, type ObserverPose } from './planetFlight';
import type { Vec3 } from '../types';

export const binaryViews = ['orbites', 'terre', 'a', 'b', 'vol'] as const;
export type BinaryView = (typeof binaryViews)[number];
export function binaryWindow(id: BinaryId, year: number) {
  const { period, periastron } = binarySystems[id];
  const apastron = periastron + period / 2;
  const start = apastron + Math.floor((year - apastron) / period) * period;
  return { start, end: start + period, closest: start + period / 2 };
}
export function binaryCamera(
  world: FlightWorld,
  id: BinaryId,
  view: BinaryView,
  yaw: number,
  pitch: number,
  zoom: number,
): ObserverPose {
  const f = binaryFrames[id],
    s = binarySystems[id];
  if (view === 'terre') {
    const eye = world.earth.position,
      offset = sub3(eye, f.center),
      distance = norm3(offset);
    const base = normalize3(offset),
      right = normalize3(cross3(f.north, base)),
      up = cross3(base, right);
    const focalScale = distance / (f.axis * 3.15 * zoom);
    const front = normalize3(
      add3(base, add3(scale3(right, yaw / focalScale), scale3(up, pitch / focalScale))),
    );
    const cameraRight = normalize3(cross3(up, front));
    return { eye, front, right: cameraRight, up: cross3(front, cameraRight), distance, focalScale };
  }
  if (view === 'orbites') {
    const back = normalize3(add3(f.normal, scale3(f.north, 0.38)));
    return observerFromOrbit({
      center: f.center,
      distance: f.axis * 3.15 * zoom,
      yaw: Math.atan2(back[1], back[0]) + yaw,
      pitch: Math.max(-1.54, Math.min(1.54, Math.asin(back[2]) + pitch)),
    });
  }
  const star = world[view === 'a' ? s.a : s.b],
    other = world[view === 'a' ? s.b : s.a];
  const axis = normalize3(sub3(star.position, other.position));
  const side = normalize3(cross3(f.normal, axis));
  const tilt = Math.min(1.45, Math.max(-1.45, pitch));
  function direction(angle: number): Vec3 {
    return normalize3(
      add3(
        scale3(add3(scale3(axis, Math.cos(angle)), scale3(side, Math.sin(angle))), Math.cos(tilt)),
        scale3(f.normal, Math.sin(tilt)),
      ),
    );
  }
  const offset = direction(0.52 + yaw),
    front = direction(0.26 + yaw);
  const distance = Math.max(2.8, 5.3 * zoom) * star.radius;
  const right = normalize3(cross3(f.normal, front));
  return {
    eye: add3(star.position, scale3(offset, distance)),
    front,
    right,
    up: cross3(front, right),
    distance,
  };
}
export function apparentBinary(id: BinaryId, year: number) {
  const frame = binaryFrames[id],
    r = frame.relativeAt(year);
  const east = dot3(r, frame.east),
    north = dot3(r, frame.north);
  return {
    au: norm3(r),
    arcsec: Math.hypot(east, north) * binarySystems[id].parallax,
    angle: ((Math.atan2(east, north) * 180) / Math.PI + 360) % 360,
  };
}

/** The camera travels between the facing hemispheres. Interpolating log odds
 * resolves both surfaces even when the destination is a tiny white dwarf. */
export function binaryPass(
  world: FlightWorld,
  id: BinaryId,
  fraction: number,
  yaw: number,
  pitch: number,
  zoom: number,
) {
  const s = binarySystems[id],
    a = world[s.a],
    b = world[s.b];
  const delta = sub3(b.position, a.position),
    separation = norm3(delta),
    axis = normalize3(delta);
  const nearA = 7 * a.radius,
    nearB = 5 * b.radius;
  const phase = Math.max(0, Math.min(1, fraction));
  const logOdds =
    (1 - phase) * Math.log(nearA / (separation - nearA)) + phase * Math.log((separation - nearB) / nearB);
  const fromB = separation / (1 + Math.exp(logOdds)),
    fromA = separation / (1 + Math.exp(-logOdds));
  // Anchor the final approach to B to preserve the white dwarf's radius.
  const eye = fromA < fromB ? add3(a.position, scale3(axis, fromA)) : add3(b.position, scale3(axis, -fromB));
  const pan = Math.max(0, Math.min(1, (phase - 0.06) / 0.34));
  const angle = yaw + Math.PI * pan * pan * (3 - 2 * pan);
  const normal = binaryFrames[id].normal,
    side = cross3(normal, axis);
  const front = normalize3(
    add3(
      scale3(add3(scale3(axis, Math.cos(angle)), scale3(side, Math.sin(angle))), Math.cos(pitch)),
      scale3(normal, Math.sin(pitch)),
    ),
  );
  const right = normalize3(cross3(normal, front));
  return {
    eye,
    front,
    right,
    up: cross3(front, right),
    distance: Math.min(fromA, fromB),
    focalScale: 1 / zoom,
  };
}
