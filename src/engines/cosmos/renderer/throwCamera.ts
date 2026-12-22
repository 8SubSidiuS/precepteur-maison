import { AU_METERS, SUN_NOMINAL_RADIUS_M, EARTH_MEAN_RADIUS_M as radius } from '../physics/constants';
import { earthZoom, lunarApogeeM, type ThrowStage } from '../physics/throwOrbit';
import type { Vec3 } from '../types';
import { add3, normalize3, scale3, norm3 } from '../physics/ephemeris';
import { computeMoonIrradiances } from '../physics/lunarLight';
import { courtCamera } from './ballCourt';

const clamp = (x: number) => Math.max(0, Math.min(1, x));
function ease(x: number) {
  const t = clamp(x);
  return t * t * (3 - 2 * t);
}
export const closestZoom = { court: 0, space: 0.6, moon: 0.76 };

/** Orthographic camera looking down on the orbital plane. One metre gets the same number
 * of pixels along either axis. Camera movement never advances a trajectory. */
export function throwCamera(
  w: number,
  h: number,
  range: number,
  zoom: number,
  stage: ThrowStage,
  body: Vec3,
) {
  const court = courtCamera(w, h, range);
  const detail = 1 / court.metres,
    globe = (radius * 3.05) / Math.min(w, h),
    pair = (lunarApogeeM * 2.5) / Math.min(w, h);
  const mpp =
    zoom <= earthZoom
      ? detail * (globe / detail) ** (zoom / earthZoom)
      : globe * (pair / globe) ** ((zoom - earthZoom) / (1 - earthZoom));
  const r = radius / mpp;
  const retreat = ease(zoom / earthZoom);
  let cx = court.x + (w / 2 - court.x) * retreat;
  let cy = Math.max(h / 2, r + court.floor * (1 - retreat));
  if (stage !== 'court') {
    const home = stage === 'space' ? earthZoom : 1;
    const follow = ease((home - zoom) / (home - closestZoom[stage]));
    cx += follow * (w / 2 - body[0] / mpp - cx);
    cy += follow * (h / 2 + body[1] / mpp - cy);
  }
  return {
    cx,
    cy,
    r,
    mpp,
    top: cy - r,
    court,
    project: (p: Vec3) => ({ x: cx + p[0] / mpp, y: cy - p[1] / mpp }),
  };
}

// Uniform synchronous spin in this planar model. Body +X faces Earth at perigee.
// Express the existing regolith renderer’s lighting and camera in this basis.
export function orbitalMoonView(spin: number, orbitalAngle: number, distance: number, sunDirection: Vec3, distanceAu: number) {
  const c = Math.cos(spin),
    s = Math.sin(spin);
  const right: Vec3 = [-c, s, 0],
    up: Vec3 = [-s, -c, 0],
    observer: Vec3 = [0, 0, 1];
  const libration = orbitalAngle - spin;
  const earth: Vec3 = [distance * Math.cos(libration), distance * Math.sin(libration), 0];
  const sunlight = add3(
    add3(scale3(right, sunDirection[0]), scale3(up, sunDirection[1])),
    scale3(observer, sunDirection[2]),
  );
  const sun = add3(earth, scale3(sunlight, AU_METERS * distanceAu));
  return {
    right,
    up,
    observer,
    sun: normalize3(sun),
    earth: normalize3(earth),
    solarRadius: SUN_NOMINAL_RADIUS_M / norm3(sun),
    irradiation: computeMoonIrradiances(sun, earth, [0, 0, 0], radius),
  };
}
