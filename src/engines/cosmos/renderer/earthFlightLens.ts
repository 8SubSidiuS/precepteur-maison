import type { Vec3 } from '../types';
import { cross3, dot3 } from '../physics/ephemeris';
import type { FlightCamera } from './planetFlight';
import { WGS84_FLATTENING } from '../physics/constants';

// The camera's axes in the observer's east, geocentric north and radial basis.
// All three axes turn with the pilot. The radial basis alone follows the Earth.
export interface EarthFlightLens {
  right: Vec3;
  up: Vec3;
  back: Vec3;
  focal: number;
  cx: number;
  cy: number;
}
export function meridianAxes(longitude: number, latitude: number) {
  const lon = (longitude * Math.PI) / 180,
    lat = (latitude * Math.PI) / 180;
  const radial: Vec3 = [Math.cos(lon) * Math.cos(lat), Math.sin(lon) * Math.cos(lat), Math.sin(lat)];
  const east: Vec3 = [-Math.sin(lon), Math.cos(lon), 0];
  return { east, north: cross3(radial, east), radial };
}
export function earthFlightLens(
  camera: FlightCamera,
  width: number,
  height: number,
  local: (v: Vec3) => Vec3,
  longitude: number,
  latitude: number,
): EarthFlightLens {
  const { east, north, radial } = meridianAxes(longitude, latitude);
  function project(v: Vec3): Vec3 {
    const s = local(v);
    return [dot3(s, east), dot3(s, north), dot3(s, radial)];
  }
  return {
    right: project(camera.right),
    up: project(camera.up),
    back: project(camera.front),
    focal: camera.focal / width,
    cx: camera.cx / width,
    cy: camera.cy / height,
  };
}

// Map ellipsoid mesh coordinates to the same pixel rays used by earthDiscGeometry.
// Positive clip W is the ray depth in equatorial radii. WebGPU clips the far
// side of the eye instead of mirroring the globe when looking out into space.
export function earthFlightMatrix(
  lens: EarthFlightLens,
  aspect: number,
  distance: number,
  longitude: number,
  latitude: number,
  out: Float32Array,
) {
  const { east, north, radial } = meridianAxes(longitude, latitude);
  const axes = [east, north, radial];
  for (let i = 0; i < 4; i++) {
    const v: Vec3 = i === 3 ? [0, 0, -distance] : [axes[0][i], axes[1][i], axes[2][i]];
    const scale = i === 2 ? 1 - WGS84_FLATTENING : 1;
    const depth = -dot3(v, lens.back) * scale;
    out[i * 4] = 2 * lens.focal * dot3(v, lens.right) * scale + (lens.cx * 2 - 1) * depth;
    out[i * 4 + 1] = 2 * lens.focal * aspect * dot3(v, lens.up) * scale + (1 - lens.cy * 2) * depth;
    out[i * 4 + 2] = 0.5 * depth - (i === 3 ? 0.00001 : 0);
    out[i * 4 + 3] = depth;
  }
}
