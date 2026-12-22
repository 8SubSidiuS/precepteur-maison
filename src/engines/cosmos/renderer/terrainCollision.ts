// Continuous collision against the same interpolated radii used by the disc shaders.
import type { Vec3 } from '../types';
import { add3, cross3, dot3, norm3, scale3 } from '../physics/ephemeris';
import { patchWeight, type RadialShape, type TerrainPatch } from './radialShape';

type Box = [number, number, number, number]; // west, east, north, south (texture coordinates)
const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));

// A bilinear function attains its maximum on a rectangle at a corner. Visit
// the rectangle edges and each intervening texel centre, including wrapped neighbours.
function gridMaximum(grid: RadialShape | TerrainPatch, box: Box, regional: boolean, fine: boolean) {
  const { width, height, bytes } = grid;
  const stride = regional ? 4 : 2;
  const [left, top, w, h] = 'bounds' in grid ? grid.bounds : [0, 0, 1, 1];
  const col = (u: number) => {
    const x = (u-left)*width/w - .5;
    return regional ? clamp(x, 0, width-1) : x;
  };
  const poles = 'poles' in grid ? grid.poles : undefined;
  const row = (v: number) => {
    const y = (v-top)*height/h - .5;
    if (poles && y<0) return 2*y;
    if (poles && y>height-1) return height-1 + 2*(y-height+1);
    return clamp(y,0,height-1);
  };
  const x0 = col(box[0]), x1 = col(box[1]), y0 = row(box[2]), y1 = row(box[3]);
  if (!fine && (2+x1-x0)*(2+y1-y0) > 96) return 65535;
  const at = (x: number, y: number) => {
    if (poles && y<0) return poles[0];
    if (poles && y>=height) return poles[1];
    const ix = regional ? Math.min(x, width-1) : (x+width)%width;
    const k = stride*(Math.min(y,height-1)*width + ix);
    return bytes[k]*256 + bytes[k+1];
  };
  let maximum = 0, y = y0;
  for (;;) {
    const j = Math.floor(y), b = y-j;
    let x = x0;
    for (;;) {
      const i = Math.floor(x), a = x-i;
      const upper = (1-a)*at(i,j) + a*at(i+1,j);
      const lower = (1-a)*at(i,j+1) + a*at(i+1,j+1);
      maximum = Math.max(maximum, (1-b)*upper + b*lower);
      if (x === x1) break;
      x = Math.min(i+1,x1);
    }
    if (y === y1) break;
    y = Math.min(j+1,y1);
  }
  return maximum;
}

function patchMaximum(p: TerrainPatch | undefined, box: Box, fine: boolean, below: () => number) {
  if (!p) return below();
  const [u0,u1,v0,v1] = box;
  const [left, top, w, h] = p.bounds;
  const maxWeight = patchWeight(p,clamp(left+w/2,u0,u1),clamp(top+h/2,v0,v1));
  if (!maxWeight) return below();
  const regional = gridMaximum(p, box, true, fine);
  const minWeight = Math.min(patchWeight(p,u0,v0),patchWeight(p,u1,v0),
    patchWeight(p,u0,v1),patchWeight(p,u1,v1));
  if (minWeight === 1) return regional;
  const coarse = below();
  return coarse + (regional-coarse)*(regional>coarse ? maxWeight : minWeight);
}

function terrainMaximum(shape: RadialShape, box: Box, fine: boolean) {
  const global = () => gridMaximum(shape, box, false, fine);
  const polarOrGlobal = () => patchMaximum(shape.patch, box, fine, () => patchMaximum(shape.surroundings, box, fine, global));
  if(shape.regions) {
    function upper(i:number):number {
      if(i===shape.regions!.length)return polarOrGlobal();
      return patchMaximum(shape.regions![i],box,fine,()=>upper(i+1));
    }
    return upper(0);
  }
  return polarOrGlobal();
}

// All lengths are in reference radii. The closest point formulation avoids
// subtracting two large squared distances on a fast approach from space.
export function terrainContact(shape: RadialShape, origin: Vec3, dir: Vec3, length: number, margin: number) {
  const outer = shape.max + margin;
  const closestTime = -dot3(origin,dir);
  if (closestTime < -outer || closestTime-length > outer) return null;
  const perpendicular = cross3(dir,cross3(origin,dir));
  const miss = norm3(perpendicular);
  if (miss >= outer) return null;
  const halfChord = Math.sqrt((outer-miss)*(outer+miss));
  const start = Math.max(-closestTime,-halfChord);
  const end = Math.min(length-closestTime,halfChord);
  if (end < start) return null;
  const point = (t: number) => add3(perpendicular,scale3(dir,t));
  const longitude = (p: Vec3) => .5 + Math.atan2(p[1],p[0])/(2*Math.PI);
  const tolerance = shape.nac ? 3e-8 : 1e-7; // 5 cm in NAC scenes, about 34 cm on Mars
  function search(a: number, b: number): number {
    const nearest = Math.hypot(miss,clamp(0,a,b));
    if (Math.hypot(miss,a) < shape.min+margin) return a;
    const mid = (a+b)*.5, half = (b-a)*.5;
    if (half < nearest && nearest > 0) {
      const centre = point(mid);
      // The radial directions lie on a great-circle arc. The cross product
      // with either endpoint has magnitude half*miss, including radial flight.
      const angle = Math.atan2(half*miss,miss*miss + Math.min(mid*a,mid*b));
      const v = .5 - Math.atan2(centre[2],Math.hypot(centre[0],centre[1]))/Math.PI;
      const v0 = Math.max(0,v-angle/Math.PI), v1 = Math.min(1,v+angle/Math.PI);
      // The azimuth of a straight segment varies monotonically over its shorter arc.
      const pa = point(a), pb = point(b);
      const ua = longitude(pa), ub = longitude(pb);
      const u0 = Math.min(ua,ub), u1 = Math.max(ua,ub);
      const fine = half < .00001;
      const maximum = (lo: number, hi: number) => terrainMaximum(shape,[lo,hi,v0,v1],fine);
      let code: number;
      if ((v0 === 0 || v1 === 1) && u1-u0 >= .499999) code = maximum(0,1);
      else if (u1-u0 > .5) code = Math.max(maximum(0,u0),maximum(u1,1));
      else code = maximum(u0,u1);
      if (nearest > shape.min + (shape.max-shape.min)*code/65535 + margin) return Infinity;
    }
    if (b-a <= tolerance) return a;
    const first = search(a,mid);
    return Number.isFinite(first) ? first : search(mid,b);
  }
  const hit = search(start,end);
  // Leave a small separation so the very next input can lift away from contact.
  if (!Number.isFinite(hit)) return null;
  const safe = Math.max(-closestTime, hit-4*tolerance);
  return { distance: Math.max(0,closestTime+safe), point: point(safe) };
}
