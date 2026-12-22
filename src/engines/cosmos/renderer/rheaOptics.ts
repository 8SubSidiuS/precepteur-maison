import type { PlanetSurface } from './planetMaterial';
import { add3, cross3, scale3 } from '../physics/ephemeris';
import type { Vec3 } from '../types';
import { inktomi, saturnSites } from './saturnSites';

const rad = Math.PI / 180;
const width = 720, height = 360;
const cache = new WeakMap<Uint8Array, PlanetSurface>();

// Great-circle traverse across the northeast ejecta. Bearings are measured
// clockwise from geographic north on the IAU body-fixed sphere.
export function inktomiTrack(km: number): Vec3 {
  const longitude = -inktomi.westLongitude * rad, latitude = inktomi.latitude * rad;
  const start: Vec3 = [Math.cos(latitude)*Math.cos(longitude), Math.cos(latitude)*Math.sin(longitude), Math.sin(latitude)];
  const east: Vec3 = [-Math.sin(longitude), Math.cos(longitude), 0];
  const north = cross3(start,east);
  const along = add3(scale3(north,Math.cos(29*rad)),scale3(east,Math.sin(29*rad)));
  const arc = km / saturnSites.rhea.equatorKm;
  return add3(scale3(start,Math.cos(arc)),scale3(along,Math.sin(arc)));
}

export function rheaAbsorption(field: Uint8Array, direction: Vec3) {
  const u = .5 + Math.atan2(direction[1], direction[0]) / (2*Math.PI);
  const v = .5 - Math.asin(Math.max(-1,Math.min(1,direction[2]))) / Math.PI;
  const code = field[Math.min(height-1,Math.floor(v*height))*width + Math.floor(u*width)%width];
  return code ? .54 + .14*(code-1)/254 : null;
}

export function waterBandMaterial(field: Uint8Array): PlanetSurface {
  const previous = cache.get(field);
  if(previous) return previous;
  const rgb = new Uint8ClampedArray(3*width*height);
  // Ordered palette; neutral grey exclusively marks missing measurements.
  const stops = [[37,34,86],[36,122,154],[89,205,172],[248,233,132]];
  for(let i=0;i<field.length;i++){
    const code=field[i];
    if(!code){rgb.set([92,92,92],3*i);continue;}
    const t = 3*(code-1)/254, j=Math.min(2,Math.floor(t));
    for(let c=0;c<3;c++)rgb[3*i+c]=stops[j][c]+(t-j)*(stops[j+1][c]-stops[j][c]);
  }
  const surface = {width,height,rgb};
  cache.set(field,surface);
  return surface;
}
