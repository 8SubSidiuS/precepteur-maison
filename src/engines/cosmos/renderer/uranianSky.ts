import type { Vec3 } from '../types';
import { AU_METERS } from '../physics/constants';
import { add3, dot3, norm3, normalize3, scale3, sub3 } from '../physics/ephemeris';
import { apparentExtent, type DiscRequest } from './flightDisc';
import { tangentAxes, tangentProjection, visibleSphere } from './discProjection';
import { flightCamera, planetAxes } from './planetFlight';
import { intersectShape } from './radialShape';
import { uranianAxes } from './uranianMoons';
import { uranianIds, uranianRadius } from './uranianSites';
import type { EncounterBody, encounterFrame } from './uranusEncounter';

type Scene = NonNullable<ReturnType<typeof encounterFrame>['scene']>;
const targets: EncounterBody[] = ['uranus', ...uranianIds];
const rad = Math.PI / 180;
const radius = (id: EncounterBody) => (id === 'uranus' ? 25559000 : uranianRadius(id)) / AU_METERS;

export function uranianSky(scene: Scene, request: DiscRequest, width: number, height: number) {
  const { axes, moon, id } = scene;
  const world = (v: Vec3) =>
    add3(scale3(axes.zero, v[0]), add3(scale3(axes.east, v[1]), scale3(axes.north, v[2])));
  const offset = scale3(world(scene.eye), radius(id));
  const zenith = normalize3(offset);
  const eye = add3(moon, offset);
  const focal = height / (2 * scene.span);
  const camera = flightCamera(
    {
      eye,
      front: world(request.front),
      right: world(request.right),
      up: world(request.up),
      distance: norm3(offset),
      focalScale: focal / Math.min(height * 1.18, width * 1.12),
    },
    width,
    height,
  );
  const sun = normalize3(sub3(scene.sun, eye));
  const elevation = (direction: Vec3) =>
    Math.asin(Math.max(-1, Math.min(1, dot3(direction, zenith)))) / rad;
  // The sphere inscribed in the terrain is a conservative occluder. Its
  // horizon dips as the observer climbs. Keep partially visible rings.
  const horizon = scene.shape ? -Math.acos(Math.min(1, scene.shape.min / norm3(scene.eye))) / rad : -90;
  const bodies = targets
    .filter((key) => key !== id)
    .map((key) => {
      const position = scene.positions[key](scene.t),
        toEye = sub3(eye, position);
      const length = norm3(toEye),
        r = radius(key),
        range = length / r;
      const apparentRadius = Math.asin(1 / range) / rad;
      const direction = scale3(toEye, -1 / length);
      const elevationDeg = elevation(direction);
      const basis = key === 'uranus' ? planetAxes('uranus', request.epochDay!) : uranianAxes(key, scene.t);
      const globe = visibleSphere(camera, scale3(toEye, -1), r * 1.03, width, height);
      const outerRadius = key === 'uranus' ? 2.12 : 1.03;
      const hidden = elevationDeg + Math.asin(outerRadius / range) / rad < horizon;
      const visible =
        !hidden &&
        (globe ||
          (key === 'uranus' &&
            visibleSphere(camera, scale3(toEye, -1), r * outerRadius, width, height, basis.north)));
      // Only test the centre of the tracked body against detailed ridges.
      // Final per-pixel coverage still comes from the opaque foreground.
      const centreBlocked =
        hidden ||
        (key === scene.tracking &&
          !!scene.shape &&
          Number.isFinite(
            intersectShape(
              scene.shape,
              ...scene.eye,
              -dot3(direction, axes.zero),
              -dot3(direction, axes.east),
              -dot3(direction, axes.north),
              0,
            ),
          ));
      // Render the disc in its own tangent plane. Rotating the observer only
      // changes this plane's projective transform, never the shade of a given ray.
      const pole = { up: basis.north, right: basis.east };
      const tangent = tangentAxes(toEye, pole);
      const local = (v: Vec3): Vec3 => [dot3(v, basis.zero), dot3(v, basis.east), dot3(v, basis.north)];
      const extent = apparentExtent(key, range, Infinity);
      const diameter = (2 * extent * focal) / Math.sqrt(range * range - 1);
      const disc: DiscRequest = {
        id: key,
        size: 1,
        right: local(tangent.right),
        up: local(tangent.up),
        front: local(tangent.front),
        flattening: key === 'uranus' ? 24973 / 25559 : 1,
        sunlight: local(normalize3(sub3(scene.sun, position))),
        sunAngularRadius: request.sunAngularRadius,
        distanceRadii: range,
        epochDay: request.epochDay,
        extent,
        unresolvedSurface: key !== 'uranus',
      };
      return {
        id: key,
        disc,
        length,
        direction,
        elevation: elevationDeg,
        apparentRadius,
        diameter,
        visible,
        hidden,
        centreBlocked,
        transform: tangentProjection(camera, toEye, diameter, pole),
      };
    })
    .sort((a, b) => b.length - a.length);
  // A tracked moon can pass behind another disc. Avoid labelling its
  // position on top of a foreground world even when both pass the frustum.
  const tracked = bodies.find((b) => b.id === scene.tracking);
  if (tracked)
    for (const b of bodies) {
      if (b.length >= tracked.length) continue;
      const separation = Math.acos(Math.min(1, Math.max(-1, dot3(b.direction, tracked.direction)))) / rad;
      if (separation < b.apparentRadius * b.disc.flattening) tracked.centreBlocked = true;
    }
  return { camera, bodies, sun, sunHeight: elevation(sun), solarRadius: request.sunAngularRadius ?? 0 };
}
export type UranianSky = ReturnType<typeof uranianSky>;
