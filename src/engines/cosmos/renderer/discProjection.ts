import { cross3, dot3, norm3, normalize3, scale3, sub3 } from '../physics/ephemeris';
import type { Vec3 } from '../types';
import type { FlightCamera } from './planetFlight';

// A spherical world's apparent limb is circular in its own tangent plane.
// Project that plane into the actual eye, including when the centre is off-screen.
export function tangentAxes(toEye: Vec3, camera: Pick<FlightCamera, 'up' | 'right'>) {
  const front = normalize3(toEye);
  let right = cross3(camera.up, front);
  if (norm3(right) < 1e-8) right = sub3(camera.right, scale3(front, dot3(camera.right, front)));
  right = normalize3(right);
  return { front, right, up: cross3(front, right) };
}
export function visibleSphere(
  camera: FlightCamera,
  delta: Vec3,
  radius: number,
  width: number,
  height: number,
  // For a flat disc, use its support in the plane perpendicular to this unit axis.
  pole?: Vec3,
) {
  const f = camera.focal,
    z = -dot3(delta, camera.front);
  if (z + radius <= 0) return false;
  const x = dot3(delta, camera.right),
    y = dot3(delta, camera.up);
  if (pole) {
    // Test the ring against each frustum plane without projecting its centre.
    // The projected radius on normal n is R sqrt(n.n - (n.pole)^2).
    const px = dot3(pole, camera.right), py = dot3(pole, camera.up), pz = -dot3(pole, camera.front);
    const inside = (coord: number, axis: number, edge: number) => {
      const along = f * axis + edge * pz;
      return f * coord + edge * z >= -radius * Math.sqrt(Math.max(0, f * f + edge * edge - along * along));
    };
    return inside(x, px, camera.cx) && inside(-x, -px, width - camera.cx)
      && inside(-y, -py, camera.cy) && inside(y, py, height - camera.cy);
  }
  return (
    f * x + camera.cx * z >= -radius * Math.hypot(f, camera.cx) &&
    -f * x + (width - camera.cx) * z >= -radius * Math.hypot(f, width - camera.cx) &&
    -f * y + camera.cy * z >= -radius * Math.hypot(f, camera.cy) &&
    f * y + (height - camera.cy) * z >= -radius * Math.hypot(f, height - camera.cy)
  );
}
// A distant disc can stay in a fixed orientation while the camera turns.
// Only its projection changes. Use this same basis in the shading pass.
export const eclipticDisc: Pick<FlightCamera, 'up' | 'right'> = { up: [0, 0, 1], right: [1, 0, 0] };
export function tangentProjection(
  camera: FlightCamera,
  toEye: Vec3,
  diameter: number,
  basis: Pick<FlightCamera, 'up' | 'right'> = camera,
) {
  const { front, right, up } = tangentAxes(toEye, basis),
    { cx, cy, focal: f } = camera;
  const g = -dot3(right, camera.front) / f,
    h = dot3(up, camera.front) / f,
    w = dot3(front, camera.front);
  const a = dot3(right, camera.right) + cx * g,
    b = -dot3(right, camera.up) + cy * g;
  const c = -dot3(up, camera.right) + cx * h,
    d = dot3(up, camera.up) + cy * h;
  const half = diameter / 2;
  const e = cx * w - f * dot3(front, camera.right) - (a + c) * half;
  const k = cy * w + f * dot3(front, camera.up) - (b + d) * half;
  return [a, b, 0, g, c, d, 0, h, 0, 0, 1, 0, e, k, 0, w - (g + h) * half];
}

// Depth of the near intersection with an oblate surface along the optical axis.
// Work in body radii to preserve precision in satellite close-ups.
export function surfaceDepth(eye:Vec3, front:Vec3, pole:Vec3, radius:number, polarRatio:number) {
  const r=scale3(eye,1/radius), e=dot3(r,pole), f=dot3(front,pole);
  const stretch=1/polarRatio**2-1;
  const a=1+stretch*f*f, b=dot3(r,front)+stretch*e*f;
  const c=dot3(r,r)+stretch*e*e-1, det=b*b-a*c;
  if (b<=0 || det<0 || c<=0) return null;
  return radius*c/(b+Math.sqrt(det));
}
