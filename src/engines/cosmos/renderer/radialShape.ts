import type { TerrainHorizon } from './terrainHorizon';

// Planetocentric radii sampled at cell centres, in units of the body's reference radius.
// The two bytes per texel are high byte then low byte. Filtering either component is linear.
export interface TerrainPatch {
  width: number;
  height: number;
  bounds: [number, number, number, number]; // left, top, span in global UV
  optics?: Uint8Array<ArrayBuffer>; // local brightness and survey coverage
  bytes: Uint8Array<ArrayBuffer>; // radius (high, low), east slope, north slope
}
export interface RadialShape {
  poles?: [number, number]; // mean encoded radius of the first and last parallel
  nac?: { site: 'tycho-peak'|'hadley'; coverage: Uint8Array<ArrayBuffer> };
  regions?: TerrainPatch[]; // disjoint surveyed footprints
  patch?: TerrainPatch;
  surroundings?: TerrainPatch; // regional terrain between the globe and the close-up grid
  width: number;
  height: number;
  min: number;
  max: number;
  bytes: Uint8Array<ArrayBuffer>;
}

// A footprint crossing the antimeridian continues past u=1 in the atlas.
function patchLongitude(left: number,width: number,u: number) {
  return u-left+(left+width>1 && u<left ? 1 : 0);
}

// The patch fades onto the coarser globe over the outer 2.5% of its extent.
export function patchWeight(p: TerrainPatch, u: number, v: number) {
  const [left, top, w, h] = p.bounds, x = patchLongitude(left,w,u)/w, y = (v-top)/h;
  const t = Math.max(0,Math.min(1,40*Math.min(x,1-x,y,1-y)));
  return t*t*(3-2*t);
}
export function regionAt(shape: RadialShape, u: number, v: number) {
  const fields = shape.regions;
  if (!fields) return undefined;
  // Most samples are outside every strip but one. Reject by latitude
  // before wrapping longitude. Preserve atlas order in overlap zones.
  for (let i=0; i<fields.length; i++) {
    const field=fields[i], box=field.bounds;
    if (v>box[1] && v<box[1]+box[3]) {
      const dx=patchLongitude(box[0],box[2],u);
      if (dx>0 && dx<box[2]) return field;
    }
  }
}
export function patchValue(p: TerrainPatch, u: number, v: number, channel: number) {
  const [left,top,w,h]=p.bounds;
  const x=Math.max(0,Math.min(p.width-1,patchLongitude(left,w,u)/w*p.width-.5));
  const y=Math.max(0,Math.min(p.height-1,(v-top)/h*p.height-.5));
  const i=Math.floor(x), j=Math.floor(y), nx=Math.min(i+1,p.width-1), ny=Math.min(j+1,p.height-1);
  const at=(cx:number,cy:number)=>{
    const index=cy*p.width+cx;
    if(channel>=4)return p.optics![2*index+channel-4];
    const k=4*index;
    return channel===0 ? p.bytes[k]*256+p.bytes[k+1] : p.bytes[k+channel];
  };
  return (1-y+j)*((1-x+i)*at(i,j)+(x-i)*at(nx,j))+(y-j)*((1-x+i)*at(i,ny)+(x-i)*at(nx,ny));
}

// The nested NAC tiles and the caldera never cross the antimeridian. Decode
// bilinear heights directly inside a tile, falling back to the full blend
// at its edges. A parent tile is eligible only outside the child's bounds.
const outsideTile = -1;
const transition = -2;
function interiorHeight(tile: TerrainPatch, u: number, v: number) {
  const box = tile.bounds;
  const x = (u - box[0]) / box[2], y = (v - box[1]) / box[3];
  if (x <= 0 || x >= 1 || y <= 0 || y >= 1) return outsideTile;
  if (x <= .025 || x >= .975 || y <= .025 || y >= .975) return transition;
  const col = x * tile.width - .5, row = y * tile.height - .5;
  const i = Math.floor(col), j = Math.floor(row);
  const a = col - i, b = row - j;
  const k = 4 * (j * tile.width + i), l = k + 4 * tile.width, bytes = tile.bytes;
  return (1 - b) * ((1 - a) * (bytes[k] * 256 + bytes[k+1]) + a * (bytes[k+4] * 256 + bytes[k+5])) +
    b * ((1 - a) * (bytes[l] * 256 + bytes[l+1]) + a * (bytes[l+4] * 256 + bytes[l+5]));
}

export function radiusAlong(
  shape: RadialShape,
  x: number,
  y: number,
  z: number,
  length = Math.hypot(x, y, z),
) {
  const longitude = 0.5 + Math.atan2(y,x)/(2*Math.PI);
  const sine = z/length;
  const latitude = .5 - (Math.abs(sine) > .99999 ? Math.atan2(z,Math.hypot(x,y)) : Math.asin(sine))/Math.PI;
  if (shape.nac && shape.regions && shape.patch && shape.surroundings) {
    let code = interiorHeight(shape.regions[0], longitude, latitude);
    if (code === outsideTile) code = interiorHeight(shape.patch, longitude, latitude);
    if (code === outsideTile) code = interiorHeight(shape.surroundings, longitude, latitude);
    if (code >= 0) return shape.min + (shape.max - shape.min) * code / 65535;
  }
  const patch=regionAt(shape,longitude,latitude) ?? shape.patch;
  if (patch && patch.bounds[0]+patch.bounds[2]<=1 && patch.width>=20 && patch.height>=20) {
    const code=interiorHeight(patch,longitude,latitude);
    if(code>=0)return shape.min+(shape.max-shape.min)*code/65535;
  }
  // Outside the crater surveys, a 1x1 radial background denotes
  // a sphere. Neither a longitude wrap nor four texture reads are needed.
  if (!patch && shape.width === 1 && shape.height === 1 && !shape.surroundings && !shape.poles)
    return shape.min + (shape.max-shape.min)*(shape.bytes[0]*256+shape.bytes[1])/65535;
  const weight = patch ? patchWeight(patch,longitude,latitude) : 0;
  // A fully opaque local survey replaces the global surface. Avoid two
  // longitude wraps and four global height lookups at every ray step.
  if (patch && weight===1)
    return shape.min + (shape.max-shape.min)*patchValue(patch,longitude,latitude,0)/65535;
  // NAC is nested inside a second, coarser stereo model. Blend the
  // two measured heights at their common boundary, never the global DEM.
  if(shape.nac && patch && shape.patch && patch!==shape.patch){
    const base=patchValue(shape.patch,longitude,latitude,0);
    return shape.min+(shape.max-shape.min)*(base+weight*(patchValue(patch,longitude,latitude,0)-base))/65535;
  }
  const u = longitude * shape.width - 0.5;
  const v = Math.max(
    0,
    Math.min(
      shape.height - 1,
      latitude * shape.height - 0.5,
    ),
  );
  const col = Math.floor(u),
    row = Math.floor(v),
    a = u - col,
    b = v - row;
  const i = (col + shape.width) % shape.width,
    j = (i + 1) % shape.width;
  const t = shape.width * row,
    next = shape.width * Math.min(row + 1, shape.height - 1);
  const bytes = shape.bytes;
  const at = (k: number) => bytes[2 * k] * 256 + bytes[2 * k + 1];
  let value = (1-b)*((1-a)*at(t+i)+a*at(t+j)) + b*((1-a)*at(next+i)+a*at(next+j));
  if (shape.poles) {
    const weight = 1 - 2*shape.height*Math.min(latitude,1-latitude);
    if (weight>0) value += weight*(shape.poles[latitude<.5 ? 0 : 1]-value);
  }
  if (shape.surroundings && weight<1) {
    const broad=patchWeight(shape.surroundings,longitude,latitude);
    if (broad>0) value += broad*(patchValue(shape.surroundings,longitude,latitude,0)-value);
  }
  if (patch && weight>0) value += weight*(patchValue(patch,longitude,latitude,0)-value);
  return shape.min + (shape.max-shape.min)*value/65535;
}

// Find the first terrain crossing, marching away from the eye along -q.
// The inner sphere bounds the search on central rays, the far outer limb bounds grazing rays.
export function intersectShape(
  shape: RadialShape,
  x: number,
  y: number,
  z: number,
  qx: number,
  qy: number,
  qz: number,
  eyeT: number,
  preview = false,
  horizon?: TerrainHorizon,
) {
  const a = qx * qx + qy * qy + qz * qz,
    b = x * qx + y * qy + z * qz,
    c = x * x + y * y + z * z;
  const outer = b * b - a * (c - shape.max * shape.max);
  if (outer <= 0) return -Infinity;
  const top = Math.min(eyeT, (Math.sqrt(outer) - b) / a);
  const inner = b * b - a * (c - shape.min * shape.min);
  // An uphill ray may intersect the inner sphere only behind the eye.
  // In that case the forward search still reaches the far outer limb.
  const innerT = inner > 0 ? (Math.sqrt(inner)-b)/a : Infinity;
  const bottom = innerT < top ? innerT : (-Math.sqrt(outer)-b)/a;
  if (top <= bottom) return -Infinity;
  const inv=1/Math.sqrt(a), span=top-bottom;
  // March and refine in units of one reference radius. All sample
  // positions stay inside the outer sphere, so the scaled norm used
  // for astronomical coordinates is unnecessary in these inner loops.
  // The tips of Phobos and Deimos rise well above one reference radius.
  // Measure camera clearance against the local surface for their low flybys.
  const irregular = shape.max-shape.min>.3;
  const rEye=Math.sqrt(c);
  const surface=(irregular || shape.surroundings) && eyeT===0 && rEye>0 && rEye<shape.max+.08 ? radiusAlong(shape,x,y,z,rEye) : 1;
  const low=eyeT===0 && rEye-surface<.08;
  const patch=(low && shape.regions ? regionAt(shape,.5+Math.atan2(y,x)/(2*Math.PI),.5-Math.atan2(z,Math.hypot(x,y))/Math.PI) : undefined) ?? shape.patch;
  const grazing=low && (patch || irregular) && rEye-surface<.02 && b*b<.04*a*c;
  const cell=patch ? Math.PI*patch.bounds[3]/patch.height : Math.PI/shape.height;
  const firstStep=grazing ? inv*Math.max(shape.nac ? 5e-7 : .00001,.5*cell) : 0;
  const steps = grazing ? 384 : low ? 65 : 49;
  const refinements = preview ? 5 : 9;
  let t = top,
    prev = t;
  if (grazing && horizon && eyeT === 0) {
    const clear = horizon(qx, qy, qz, b, a) * inv;
    if (clear > -bottom) return -Infinity;
    // If the eye is above the outer shell the sequence starts at its
    // entry point, while the altitude bound starts at the physical eye.
    const available=clear+top;
    if (available > firstStep) {
      // Stay on the common geometric sequence, one full sample before
      // the first possible contact. The eight-step leap below is the
      // sum of eight terms of the same sequence.
      const count = Math.floor(Math.log1p((0.025 * available) / firstStep) / Math.log1p(0.025)) - 1;
      if (count > 0) t = top - (firstStep * Math.expm1(count * Math.log1p(0.025))) / 0.025;
      prev = t;
    }
  }
  for (let i = 0; i <= steps; i++) {
    const px = x + t * qx,
      py = y + t * qy,
      pz = z + t * qz,
      r = Math.sqrt(px * px + py * py + pz * pz);
    const gap = r - radiusAlong(shape, px, py, pz, r);
    if (gap <= (shape.nac ? 2.4e-7 : 1e-6)) {
      let lo = t,
        hi = prev;
      for (let k = 0; k < refinements; k++) {
        const mid = 0.5 * (hi + lo),
          mx = x + mid * qx,
          my = y + mid * qy,
          mz = z + mid * qz,
          length = Math.sqrt(mx * mx + my * my + mz * mz);
        if (length > radiusAlong(shape, mx, my, mz, length)) hi = mid;
        else lo = mid;
      }
      return 0.5 * (hi + lo);
    }
    if (t <= bottom) break;
    prev = t;
    if (grazing) {
      // Neighbouring horizon rays must sample the same distances from the eye.
      // Basing them on the far end of each ray can leave sky beneath a ridge.
      const step = firstStep + .025 * (top - t);
      // The sum of eight successive steps in this geometric sequence.
      const eightSteps = 8.7361159 * step;
      t = Math.max(bottom, t - (gap * .12 * inv > eightSteps ? eightSteps : step));
      continue;
    }
    // Quadratic spacing resolves nearby terrain before taking longer steps
    // toward the horizon. Even a grazing ray traverses the bounded interval.
    const minStep = preview
      ? low ? (2*Math.sqrt((top-t)*span)/32 + span/1024) : span/24
      : low ? (2*Math.sqrt((top-t)*span)/64 + span/4096) : span/48;
    t = Math.max(bottom,t-Math.max(minStep,gap*(low ? .45 : .72)*inv));
  }
  return -Infinity;
}

// Check whether another part of the measured surface blocks direct sunlight.
// A sub-cell bias avoids sampling the starting facet as its own shadow.
export function shapeSunlight(
  shape: RadialShape,
  x: number,
  y: number,
  z: number,
  sx: number,
  sy: number,
  sz: number,
  solarRadius=0,
  preview=false,
  horizon?: Float32Array,
  index=0,
) {
  const irregular=shape.max-shape.min>.3;
  if (!irregular && x*sx+y*sy+z*sz>.55) return 1;
  const length=Math.sqrt(x*x+y*y+z*z);
  const u=.5+Math.atan2(y,x)/(2*Math.PI), v=.5-Math.asin(Math.max(-1,Math.min(1,z/length)))/Math.PI;
  const local=regionAt(shape,u,v) ?? shape.patch;
  const fine=local && patchWeight(local,u,v)>0 ? local :
    shape.surroundings && patchWeight(shape.surroundings,u,v)>0 ? shape.surroundings : undefined;
  const cell = fine ? Math.min(irregular ? Infinity : .00023,Math.PI*fine.bounds[3]/fine.height) : irregular ? Math.PI/shape.height : .004;
  let t = cell, clearance=1, ridge=0;
  // Angular clearance above the highest intervening ridge, in solar radii.
  // A close ridge produces a narrow penumbra; distant terrain softens it.
  const projected = solarRadius > 0
    ? solarRadius * Math.sqrt(Math.max(.01, 1 - ((x*sx+y*sy+z*sz) / length)**2))
    : 0;
  // Sample roughly the same reach along the light ray with fewer taps
  // while dragging. The settled frame resolves the full penumbra again.
  // The moving mesh interpolates the angular distance to the solar
  // limb. Preserve a little of the signed field on both sides of zero.
  // Stop early on the night side, as for the original visibility test.
  const penumbra = horizon && projected>0;
  const cutoff = penumbra ? -8 : -1;
  if (penumbra) horizon[index] = cutoff;
  const taps=preview ? 10 : fine || irregular ? 32 : 22;
  for (let i = 0; i < taps; i++) {
    const px = x + sx * t,
      py = y + sy * t,
      pz = z + sz * t,
      r = Math.sqrt(px * px + py * py + pz * pz);
    if (r > shape.max && px * sx + py * sy + pz * sz > 0) break;
    const gap=r+(fine || irregular ? .20*cell : .0005)-radiusAlong(shape,px,py,pz,r);
    if(projected>0){
      const separation=gap/(projected*t);
      if(separation<clearance || !ridge){clearance=separation;ridge=t;}
      if(clearance<=cutoff)return 0;
    }else if(gap<0)return 0;
    t = preview ? t * 2.15 + cell : t * 1.25 + (fine || irregular ? .45*cell : .0015);
  }
  // The gaps between distant samples can span an entire crater lip.
  // Search around the highest apparent ridge before resolving the Sun.
  if(irregular && !preview && projected>0 && ridge>2*cell && clearance<24){
    let delta=.125*ridge+.225*cell;
    for(let i=0;i<4;i++,delta*=.5){
      const mid=ridge;
      for(let j=-1;j<=1;j+=2){
        const at=mid+j*delta;
        const a=x+at*sx,b=y+at*sy,c=z+at*sz,r=Math.sqrt(a * a + b * b + c * c);
        const ratio=(r+.2*cell-radiusAlong(shape,a,b,c,r))/(projected*at);
        if(ratio<clearance){clearance=ratio;ridge=at;}
        if(clearance<=cutoff)return 0;
      }
    }
  }
  if(penumbra) horizon[index]=Math.min(8,clearance);
  if(clearance<=-1)return 0;
  if(clearance>=1)return 1;
  return (Math.acos(-clearance)+clearance*Math.sqrt(1-clearance*clearance))/Math.PI;
}
