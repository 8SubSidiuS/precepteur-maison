import {
  COMET_INITIAL,
  HALLEY_PERIHELION_JD_TDB,
  cometDustSamples,
  halleyState,
  ionTail,
  solarHeating,
} from '../labs/comet';
import { AU_METERS } from '../physics/constants';
import { add3, cross3, dot3, norm3, normalize3, scale3, sub3 } from '../physics/ephemeris';
import type { Vec3 } from '../types';
import { flightCamera } from './planetFlight';
import { nucleusAxes, nucleusSurfaceRadius } from './halleySurface';

export const halleyStops = { tails: 13.8e6, coma: 58000, surface: 26 };
export type HalleyStop = keyof typeof halleyStops;
export interface CometCamera {
  yaw: number;
  pitch: number;
  distance: number;
  // Fixed observatory and its departure keep the nucleus at the optical axis.
  centred?: boolean;
  exposureEv?: number;
  roll?: number;
  focalRatio?: number; // focal length divided by the shorter viewport dimension
  panX?: number; // tangent-plane offsets
  panY?: number;
}
export function cometPreset(view: HalleyStop): CometCamera {
  return {
    yaw: view === 'surface' ? -2.14 : -1.66,
    pitch: view === 'surface' ? 0.29 : 0.62,
    distance: halleyStops[view],
  };
}
export interface Cloud {
  centre: Vec3;
  axis: Vec3;
  width: number;
  length: number;
  halfSpan?: number;
  light: Vec3;
  kind: 'dust' | 'ion' | 'coma' | 'jet';
}
const dustTint: Vec3 = [1, 0.76, 0.48],
  gasTint: Vec3 = [0.12, 0.4, 1],
  comaTint: Vec3 = [0.35, 0.78, 0.7];
// Halley–Marcus optical dust phase law, sampled at five-degree intervals.
// Schleicher & Bair (2011); Lowell Observatory, https://asteroid.lowell.edu/comet/dustphase/table
export const dustPhase = [
  1.0, 0.8205, 0.6871, 0.5872, 0.5122, 0.4559, 0.4142, 0.384, 0.3634, 0.3482, 0.3397, 0.3389, 0.345, 0.3576,
  0.3768, 0.4032, 0.4376, 0.4816, 0.5375, 0.6084, 0.6987, 0.8149, 0.9664, 1.1673, 1.4389, 1.8153, 2.3521,
  3.145, 4.3669, 6.3518, 9.7981, 16.322, 30.177, 64.637, 170.6, 562.92, 1231.2,
];
export function halleyDustPhase(cosPhase: number) {
  const bin = (Math.acos(Math.max(-1, Math.min(1, cosPhase))) * 36) / Math.PI;
  const index = Math.min(35, Math.floor(bin));
  return (dustPhase[index] * (dustPhase[index + 1] / dustPhase[index]) ** (bin - index)) / dustPhase[18];
}
const periFlux = solarHeating(norm3(halleyState(HALLEY_PERIHELION_JD_TDB).posM), 1).activity;
export function halleyEnvironment(day: number) {
  const jd = HALLEY_PERIHELION_JD_TDB + day,
    state = halleyState(jd),
    radial = normalize3(state.posM);
  const pole = normalize3(cross3(radial, state.velMPerS)),
    along = cross3(pole, radial);
  const toLocal = (v: Vec3): Vec3 => [dot3(v, radial), dot3(v, along), dot3(v, pole)];
  const toEcliptic = (v: Vec3): Vec3 =>
    add3(scale3(radial, v[0]), add3(scale3(along, v[1]), scale3(pole, v[2])));
  const activity = solarHeating(norm3(state.posM), 1).activity,
    gasLength = norm3(ionTail(state, 400000, activity)) / 1000;
  const brightness = Math.min(1.6, (activity / periFlux) ** 0.52);
  const clouds: Cloud[] = [];
  function add(
    centre: Vec3,
    dir: Vec3,
    width: number,
    length: number,
    light: Vec3,
    weight: number,
    kind: Cloud['kind'],
    halfSpan?: number,
  ) {
    clouds.push({
      centre,
      axis: normalize3(dir),
      width,
      length,
      light: scale3(light, weight),
      kind,
      halfSpan,
    });
  }
  // Finson–Probstein dust dynamics from the laboratory: each sample represents
  // grains released on a different date, with their original heliocentric velocity.
  const bands = cometDustSamples(jd, [1.15, 1.65, 2.5, 4.5, 9, 24], COMET_INITIAL);
  bands.forEach((band, j) => {
    let last: Vec3 = [0, 0, 0];
    for (const g of band) {
      const next = scale3(toLocal(g.offsetM), 0.001),
        d = sub3(next, last);
      const len = norm3(d),
        r = norm3(next),
        width = 1300 + 0.038 * r + 1000 * g.age;
      if (len > 0)
        add(
          scale3(add3(last, next), 0.5),
          d,
          width,
          Math.max(width * 0.5, len * 0.46),
          dustTint,
          (0.35 / (1 + j * 0.15)) *
            (len / (width + len)) *
            (g.activity / periFlux) ** 0.49 *
            (1 - (0.88 * g.age) / 21),
          'dust',
          len * (g.age === 1 ? 0.5 : 0.83),
        );
      last = next;
    }
  });
  // The ion length uses the laboratory's six hours of solar wind transport.
  // Several narrow flow filaments surround a wider, optically thin envelope.
  for (let row = 0; row < 4; row++) {
    let last: Vec3 = [0, 0, 0];
    for (let i = 1; i <= 22; i++) {
      const t = Math.expm1((5 * i) / 22) / Math.expm1(5),
        x = t * gasLength,
        a = row * 2.1 + 0.6 * Math.sin(t * 9 + day * 0.04);
      const spread = (row === 0 ? 0 : 0.017) * x;
      const next: Vec3 = [x, spread * Math.cos(a), spread * Math.sin(a)],
        d = sub3(next, last);
      const width = 350 + x * (row === 0 ? 0.024 : 0.0055);
      add(
        scale3(add3(last, next), 0.5),
        d,
        width,
        norm3(d) * 0.46,
        gasTint,
        brightness * (row === 0 ? 0.32 : 0.24) * (1 - t * 0.9),
        'ion',
        norm3(d) * (i === 1 ? 0.5 : 0.83),
      );
      last = next;
    }
  }
  // A constant-speed spherical outflow has n ∝ 1/r². Logarithmically
  // spaced Gaussian shells approximate its projected 1/b surface brightness.
  for (let r = 12; r < 450000; r *= 2.65)
    add(
      [0, 0, 0],
      [1, 0, 0],
      r,
      r,
      comaTint,
      (brightness * 0.42 * 6000) / Math.hypot(r, 450) / (1 + (r / 250000) ** 2),
      'coma',
    );
  // Illustrative sunward vents. Jets widen as outflow expands. Fixed launch
  // directions in this model are not reconstructions of individual Giotto jets.
  const axes = nucleusAxes(toLocal);
  for (let j = 0; j < 3; j++) {
    const dir = normalize3([
      -0.83,
      0.44 * Math.cos(j * 2.05 + day * 0.07),
      0.56 * Math.sin(j * 2.05 + day * 0.07),
    ]);
    const vent = nucleusSurfaceRadius(dir, axes);
    for (let r = 0.4; r < 70000; r *= 1.9) {
      const width = 0.17 + r * (0.08 + j * 0.017);
      add(
        scale3(dir, vent + r),
        dir,
        width,
        r * 0.48,
        dustTint,
        brightness * (2.8 - j * 0.54) * (180 / (1.5 + r)) ** 0.75,
        'jet',
      );
    }
  }
  return {
    clouds,
    radial,
    pole,
    toLocal,
    toEcliptic,
    heliocentricAu: scale3(state.posM, 1 / AU_METERS),
    brightness,
    distanceAu: norm3(state.posM) / AU_METERS,
    day,
  };
}
export type HalleyEnvironment = ReturnType<typeof halleyEnvironment>;
export function cometView(view: CometCamera, width: number, height: number) {
  const { yaw, pitch, distance } = view;
  const outward: Vec3 = [Math.cos(yaw) * Math.cos(pitch), Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch)];
  const horizontal: Vec3 = [-Math.sin(yaw), Math.cos(yaw), 0],
    vertical = cross3(outward, horizontal);
  const roll = view.roll ?? 0;
  const sensorRight = add3(scale3(horizontal, Math.cos(roll)), scale3(vertical, Math.sin(roll)));
  const sensorUp = cross3(outward, sensorRight);
  const front = normalize3(
    sub3(outward, add3(scale3(sensorRight, view.panX ?? 0), scale3(sensorUp, view.panY ?? 0))),
  );
  const right = normalize3(cross3(sensorUp, front)),
    up = cross3(front, right);
  const originOffset = view.centred ? 0 : Math.max(0, distance - 400000);
  const aim: Vec3 = [originOffset * 0.3, -originOffset * 0.1, 0];
  const portrait = Math.max(0, Math.min(1, (1.4 - width / height) / 0.5));
  const wide = Math.max(0, Math.min(1, (Math.log10(distance) - 5.6) / 1.25));
  const focalScale =
    view.focalRatio === undefined
      ? 1 - 0.32 * portrait * wide
      : (view.focalRatio * Math.min(width, height)) / Math.min(height * 1.18, width * 1.12);
  const camera = flightCamera(
    { eye: add3(aim, scale3(outward, distance)), front, right, up, distance, focalScale },
    width,
    height,
  );
  return { ...camera, focalScale };
}
export type CometView = ReturnType<typeof cometView>;
export interface ScreenCloud {
  centre: Vec3;
  axis: Vec3;
  width: number;
  ratio: number;
  clip: number;
  scatters: boolean;
  light: Vec3;
  bounds: number[];
}
export function screenClouds(
  env: HalleyEnvironment,
  camera: CometView,
  w: number,
  h: number,
  dust: boolean,
  ions: boolean,
) {
  const cam = (v: Vec3): Vec3 => [dot3(v, camera.right), dot3(v, camera.up), -dot3(v, camera.front)];
  const out: ScreenCloud[] = [];
  for (const cloud of env.clouds) {
    if ((cloud.kind === 'ion' && !ions) || (cloud.kind === 'dust' && !dust)) continue;
    const centre = cam(sub3(cloud.centre, camera.eye)),
      axis = cam(cloud.axis);
    // Support along a plane normal for the ellipsoid, intersected with both
    // axial caps. Test planes through the eye, including when the camera
    // crosses a filament and its depth interval straddles the near plane.
    function support(axisDot: number, normSquared: number) {
      const across = 3.55 * cloud.width * Math.sqrt(Math.max(0, normSquared - axisDot * axisDot));
      const gaussian = Math.hypot(across, 3.55 * cloud.length * axisDot);
      return cloud.halfSpan === undefined
        ? gaussian
        : Math.min(gaussian, across + cloud.halfSpan * Math.abs(axisDot));
    }
    if (centre[2] + support(axis[2], 1) <= 0) continue;
    function visibleInterval(component: 0 | 1, pixels: number) {
      function side(pixel: number) {
        const slope = (pixel - pixels / 2) / camera.focal;
        const radius = support(axis[component] - slope * axis[2], 1 + slope * slope);
        const offset = centre[component] - slope * centre[2];
        return offset > radius ? 1 : offset < -radius ? -1 : 0;
      }
      if (side(0) < 0 || side(pixels) > 0) return null;
      let low = 0,
        high = pixels;
      for (let i = 0; i < 8; i++) {
        const mid = (low + high) * 0.5;
        if (side(mid) > 0) low = mid;
        else high = mid;
      }
      const start = Math.floor(low);
      low = start;
      high = pixels;
      for (let i = 0; i < 8; i++) {
        const mid = (low + high) * 0.5;
        if (side(mid) < 0) high = mid;
        else low = mid;
      }
      return [start, Math.ceil(high)];
    }
    const x = visibleInterval(0, w);
    if (!x) continue;
    const y = visibleInterval(1, h);
    if (!y) continue;
    const bounds = [x[0], h - y[1], x[1], h - y[0]];
    out.push({
      centre,
      axis,
      width: cloud.width,
      ratio: cloud.width / cloud.length,
      clip: cloud.halfSpan === undefined ? -1 : cloud.halfSpan / cloud.width,
      scatters: cloud.kind === 'dust' || cloud.kind === 'jet',
      light: cloud.light,
      bounds,
    });
  }
  return out;
}
