import { AU_METERS } from '../physics/constants';
import { add3, cross3, dot3, norm3, normalize3, scale3, sub3 } from '../physics/ephemeris';
import type { Vec3 } from '../types';
import type { SpacecraftBody } from '../physics/webb';
import type { FlightCamera, ObserverPose } from './planetFlight';

export type ProbeView = 'ensemble' | 'antenne' | 'bras' | 'miroir' | 'bouclier' | 'membranes';
export function voyagerAxes(probe: SpacecraftBody, earth: Vec3) {
  const y = normalize3(probe.id === 'webb' ? scale3(probe.position, -1) : sub3(earth, probe.position));
  // Antenna towards Earth. Absolute roll is illustrative in the absence of CK attitude telemetry.
  const x = normalize3(cross3(y, [0, 0, 1])),
    z = cross3(x, y);
  return {
    local: (v: Vec3): Vec3 => [dot3(v, x), dot3(v, y), dot3(v, z)],
    world: (v: Vec3) => add3(scale3(x, v[0]), add3(scale3(y, v[1]), scale3(z, v[2]))),
  };
}
const probeFocus: Record<ProbeView, Vec3> = {
  miroir: [1.1, -3.3, 0],
  membranes: [-7.7, -0.7, 0.6],
  bouclier: [-0.4, 0.6, 0],
  ensemble: [0, 1.55, 3.2],
  antenne: [0, 0.1, 0],
  bras: [0, 4.15, 6.8],
};
const lensScale: Record<ProbeView, number> = {
  ensemble: 1.1,
  antenne: 3.6,
  bras: 2.2,
  miroir: 2.55,
  bouclier: 1.06,
  membranes: 3.8,
};

function viewFromDirection(
  probe: SpacecraftBody,
  axes: ReturnType<typeof voyagerAxes>,
  preset: ProbeView,
  localFront: Vec3,
): ObserverPose {
  const front = normalize3(axes.world(localFront));
  const webb = probe.id === 'webb';
  const right = normalize3(cross3(axes.world([0, webb ? -1 : 1, 0]), front));
  const distance = (webb ? 30 : 26) / AU_METERS;
  const center = add3(
    probe.position,
    scale3(axes.world(webb && preset === 'ensemble' ? [-1, -0.8, 0] : probeFocus[preset]), 1 / AU_METERS),
  );
  return {
    eye: add3(center, scale3(front, distance)),
    front,
    right,
    up: cross3(front, right),
    distance,
    focalScale: lensScale[preset],
  };
}
const webbDirections = {
  ensemble: [0.93, -0.55, 0.7],
  miroir: [1, -0.21, 0.71],
  bouclier: [0.36, 0.89, 0.72],
  membranes: [0.37, 0.11, 1],
} satisfies Record<string, Vec3>;
export function voyagerView(probe: SpacecraftBody, earth: Vec3, preset: ProbeView): ObserverPose {
  const direction: Vec3 =
    probe.id === 'webb'
      ? preset === 'antenne' || preset === 'bras'
        ? webbDirections.ensemble
        : webbDirections[preset]
      : preset === 'antenne'
        ? [0.5, 0.85, -0.16]
        : [0.85, 0.47, -0.23];
  return viewFromDirection(probe, voyagerAxes(probe, earth), preset, direction);
}
export function orbitVoyager(
  probe: SpacecraftBody,
  earth: Vec3,
  preset: ProbeView,
  front: Vec3,
  yaw: number,
  pitch: number,
): ObserverPose {
  const axes = voyagerAxes(probe, earth);
  const local = axes.local(front);
  const azimuth = Math.atan2(local[2], local[0]) + yaw;
  const elevation = Math.max(
    -Math.PI / 2 + 0.01,
    Math.min(Math.PI / 2 - 0.01, Math.asin(Math.max(-1, Math.min(1, local[1]))) + pitch),
  );
  return viewFromDirection(probe, axes, preset, [
    Math.cos(elevation) * Math.cos(azimuth),
    Math.sin(elevation),
    Math.cos(elevation) * Math.sin(azimuth),
  ]);
}
export function voyagerLens(
  probe: SpacecraftBody,
  earth: Vec3,
  camera: FlightCamera,
  w: number,
  h: number,
  inspectionLight = false,
) {
  const { local } = voyagerAxes(probe, earth);
  return {
    eye: local(scale3(sub3(camera.eye, probe.position), AU_METERS)),
    sun: local(normalize3(scale3(probe.position, -1))),
    right: local(camera.right),
    up: local(camera.up),
    front: local(camera.front),
    fx: (2 * camera.focal) / w,
    fy: (2 * camera.focal) / h,
    cx: (2 * camera.cx) / w - 1,
    cy: 1 - (2 * camera.cy) / h,
    inspectionLight,
    width: w,
    height: h,
  };
}
export type ProbeLens = ReturnType<typeof voyagerLens>;
export function visibleProbe(camera: FlightCamera, probes: SpacecraftBody[]) {
  return probes.find((p) => {
    const distance = norm3(sub3(camera.eye, p.position));
    return (
      (camera.focal * p.radius) / distance > 0.6 &&
      -dot3(sub3(p.position, camera.eye), camera.front) > -p.radius
    );
  });
}
