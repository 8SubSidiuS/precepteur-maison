import type { Vec3 } from '../types';
import { noiseLattice } from './terrainNoise';

// Optical microrelief, never part of a radar measurement, height profile,
// collision test or silhouette. These sizes describe the synthetic material.
export const iceRadius = { europa: 1560800, ganymede: 2631200, callisto: 2410300 };
export type IcySurface = keyof typeof iceRadius;
export function isIcySurface(id: unknown): id is IcySurface {
  return id === 'europa' || id === 'ganymede' || id === 'callisto';
}

export const iceSide = 256;
export const icePeriod = 1024;
// Coarser, three-dimensional grains remain visible further up and in
// the moving software mesh. These lengths are illustrative, in metres.
export const impactGrains = {
  ganymede: [
    { metres: 96, slope: 0.092, albedo: 0.105 },
    { metres: 26, slope: 0.079, albedo: 0.092 },
    { metres: 6, slope: 0.072, albedo: 0.071 },
  ],
  callisto: [
    { metres: 72, slope: 0.103, albedo: 0.122 },
    { metres: 17, slope: 0.096, albedo: 0.105 },
    { metres: 3.8, slope: 0.086, albedo: 0.082 },
  ],
} as const;

const count = iceSide * iceSide;
const cache = new Map<IcySurface, Uint8Array<ArrayBuffer>>();
const clamp = (x: number) => Math.min(1, Math.max(0, x));
const cubic = (x: number) => x * x * (3 - 2 * x);

// Smooth periodic value noise. Integral cycles keep the normal continuous
// across both seams, including when a second octave bends the first one.
function field(x: number, y: number, n: number, seed: number) {
  const u = x * n,
    v = y * n,
    i = Math.floor(u),
    j = Math.floor(v);
  const a = cubic(u - i),
    b = cubic(v - j);
  const left = i & (n - 1),
    right = (i + 1) & (n - 1);
  const top = seed + 157 * (j & (n - 1)),
    bottom = seed + 157 * ((j + 1) & (n - 1));
  return (
    (1 - b) * ((1 - a) * noiseLattice[(top + left) & 32767] + a * noiseLattice[(top + right) & 32767]) +
    b * ((1 - a) * noiseLattice[(bottom + left) & 32767] + a * noiseLattice[(bottom + right) & 32767]) -
    0.5
  );
}
// Sparse shallow bowls with a rounded rim, in material coordinates.
// The seam is periodic even when the centre falls across a tile border.
function hollow(x: number, y: number) {
  const size = 12,
    a = x * size,
    b = y * size;
  const i = Math.floor(a),
    j = Math.floor(b);
  let z = 0;
  for (let row = j - 1; row <= j + 1; row++)
    for (let col = i - 1; col <= i + 1; col++) {
      const seed = 4 * (((row + size) % size) * size + ((col + size) % size));
      const radius = 0.07 + 0.33 * noiseLattice[seed] ** 2;
      const dx = a - col - noiseLattice[seed + 1],
        dy = b - row - noiseLattice[seed + 2];
      const d2 = (dx * dx + dy * dy) / (radius * radius);
      if (d2 > 2.25) continue;
      const d = Math.sqrt(d2);
      z +=
        (0.4 + 0.6 * noiseLattice[seed + 3]) *
        (0.48 * cubic(clamp(1 - 2.45 * Math.abs(d - 1))) - cubic(clamp(1.48 - 1.6 * d)));
    }
  return z;
}
function fissure(phase: number, width: number) {
  const d = Math.abs(phase - Math.round(phase)) / width;
  return cubic(clamp(1 - Math.abs(d - 1.6) * 0.66)) - 0.95 * cubic(clamp(1 - d));
}

// Generate one small, repeatable field on first use. R is local contrast
// (including dark cavities), GB the two signed derivatives. The relief at
// larger scales comes exclusively from the survey in solarTerrain.
export function iceFacets(id: IcySurface) {
  const saved = cache.get(id);
  if (saved) return saved;
  const h = new Float32Array(count),
    tone = new Float32Array(count);
  const seed = id === 'europa' ? 57 : id === 'ganymede' ? 6107 : 8467;
  for (let j = 0, k = 0; j < iceSide; j++)
    for (let i = 0; i < iceSide; i++, k++) {
      const x = i / iceSide,
        y = j / iceSide;
      const broad = field(x, y, 4, seed),
        bend = field(x, y, 8, seed + 720);
      const u = x + 0.036 * bend,
        v = y + 0.052 * broad;
      const block = field(u, v, 16, seed + 1107),
        grit = field(u, v, 32, seed + 4823);
      const fine = field(x, y, 64, seed + 297),
        sand = field(x, y, 128, seed + 1946);
      const warp = 0.69 * broad + 0.24 * bend + 0.108 * block + 0.039 * grit + 0.014 * fine;
      const rubble = 0.46 * grit + 0.25 * fine + 0.18 * sand + 0.089 * field(x, y, 256, 995);
      if (id === 'europa') {
        // Paired lips, broken up in length and crossed by older fractures.
        const first = fissure(2 * x + 3 * y + warp, 0.042) * clamp(0.23 + 1.6 * field(x, y, 8, 223));
        const second =
          fissure(6 * y - 5 * x - 0.81 * warp + 0.086 * grit, 0.071) * clamp(0.18 - 1.32 * bend);
        const broken = clamp(0.54 + block + grit * 0.5);
        const crack = 0.39 * first + 0.29 * second;
        h[k] = 0.76 * block + 0.4 * bend + crack + (0.77 + broken) * rubble;
        tone[k] = 0.36 * crack + 0.42 * rubble + 0.126 * block;
      } else if (id === 'ganymede') {
        // Broken, grooved patches interspersed with darker, rough material.
        const ridge = 1 - 4 * Math.abs(field(2 * u + v + warp * 0.31, v - u + 0.08 * grit, 16, 4674));
        const grooves =
          fissure(2 * x - 5 * y + 0.76 * warp + 0.115 * block, 0.061) * clamp(0.31 + 1.71 * bend);
        const flake = 0.5 - Math.abs(2 * fine + 0.67 * sand);
        h[k] = 0.86 * block + 0.61 * grooves + 0.27 * ridge + 0.18 * flake + 1.14 * rubble;
        tone[k] = 0.106 * ridge + 0.18 * grooves + 0.31 * rubble + 0.097 * block + 0.083 * flake;
      } else {
        // Knobby outcrops and debris collecting in the intervening hollows.
        const knob = cubic(clamp((block + 0.44 * grit + 0.17 * fine - 0.03) * 2.65));
        const bowl = hollow(x + 0.003 * grit, y + 0.005 * fine);
        const pit = cubic(clamp((-grit - 0.27 * fine - 0.17) * 4.1));
        h[k] = 0.71 * knob - 0.44 * pit + 0.41 * block + 1.17 * rubble + 0.94 * bowl;
        tone[k] = 0.17 * (knob - 0.23) - 0.16 * pit + 0.3 * rubble + 0.2 * bowl;
      }
    }
  const bytes = new Uint8Array(count * 3);
  const encode = (x: number) => Math.max(0, Math.min(255, Math.round(128 + 127 * x)));
  for (let y = 0, k = 0; y < iceSide; y++)
    for (let x = 0; x < iceSide; x++, k++) {
      const left = h[y * iceSide + ((x - 1) & 255)],
        right = h[y * iceSide + ((x + 1) & 255)];
      const top = h[(k - iceSide) & 65535],
        bottom = h[(k + iceSide) & 65535];
      const cavity = Math.max(0, 0.25 * (left + right + top + bottom) - h[k]);
      bytes[3 * k] = encode(2 * (tone[k] - 0.34 * cavity + 0.018));
      bytes[3 * k + 1] = encode(0.5 * (right - left));
      bytes[3 * k + 2] = encode(0.5 * (bottom - top));
    }
  cache.set(id, bytes);
  return bytes;
}

// Reduce the camera origin in double precision before sending it to the
// GPU. A float spanning a whole moon cannot resolve the finest octave.
// All transforms below map integer periods to other integer periods.
export function iceAnchor(eye: Vec3, id: IcySurface): Vec3 {
  const f = iceRadius[id] / icePeriod;
  return [(eye[0] * f) % 1, (eye[1] * f) % 1, (eye[2] * f) % 1];
}

const layers = [
  // Lattice rotation (a,b), metres per cell, strength, offset.
  [1, 0, 4, 0.63, 0.0],
  [4, 3, 0.8, 0.71, 0.315],
  [7, -24, 0.16, 0.59, 0.772],
] as const;
export const iceFootprint = layers[0][2] * 2;
function tap(
  map: Uint8Array,
  u: number,
  v: number,
  scale: number,
  cos: number,
  sin: number,
  out: Float32Array,
  a: number,
  b: number,
) {
  const x = u * iceSide - 0.5,
    y = v * iceSide - 0.5;
  const i = Math.floor(x),
    j = Math.floor(y),
    s = x - i,
    t = y - j;
  const top = (j & 255) * iceSide,
    bot = ((j + 1) & 255) * iceSide;
  const l = i & 255,
    r = (i + 1) & 255;
  const A = 3 * (top + l),
    B = 3 * (top + r),
    C = 3 * (bot + l),
    D = 3 * (bot + r);
  const aa = (1 - s) * (1 - t),
    bb = s * (1 - t),
    cc = (1 - s) * t,
    dd = s * t;
  const gain = scale / 127;
  const value = (ch: number) =>
    gain * (aa * map[A + ch] + bb * map[B + ch] + cc * map[C + ch] + dd * map[D + ch] - 128);
  const dx = value(1),
    dy = value(2);
  out[0] += 0.5 * value(0);
  out[a] += cos * dx + sin * dy;
  out[b] += cos * dy - sin * dx;
}

function plane(
  map: Uint8Array,
  x: number,
  y: number,
  pitch: number,
  weight: number,
  out: Float32Array,
  a: number,
  b: number,
) {
  if (weight <= 0) return;
  for (let i = 0; i < layers.length; i++) {
    const band = layers[i],
      level = 2 - pitch / band[2];
    if (level <= 0) break;
    const c = band[0],
      s = band[1],
      gain = weight * band[3] * cubic(Math.min(1, level));
    const inv = band[2] / 4;
    tap(map, c * x - s * y + band[4], s * x + c * y - band[4], gain, c * inv, s * inv, out, a, b);
  }
}

function axisWeight(v: number) {
  const q = v * v;
  const t = q * q;
  return Math.max(0, t * t - 0.002);
}
export function addIceFacets(
  map: Uint8Array,
  x: number,
  y: number,
  z: number,
  radius: number,
  pitch: number,
  out: Float32Array,
) {
  if (pitch >= iceFootprint) return;
  const wx = axisWeight(x),
    wy = axisWeight(y),
    wz = axisWeight(z);
  const norm = 1 / (wx + wy + wz),
    f = radius / icePeriod;
  plane(map, y * f, z * f, pitch, wx * norm, out, 2, 3);
  plane(map, z * f, x * f, pitch, wy * norm, out, 3, 1);
  plane(map, x * f, y * f, pitch, wz * norm, out, 1, 2);
}

// The Tvashtar plume and surface ice cannot be visible on the same
// body. They share texture unit 15 on devices with sixteen samplers.
export const iceFacetsGLSL = `
uniform vec3 iceOrigin;
uniform bool icySurface;
vec3 facetTap(vec2 pos,float pitch,vec2 turn,float spacing,float gain,float offset) {
  float level=1.-smoothstep(spacing,spacing*2.,pitch);
  if(level<=0.)return vec3(0.);
  mat2 rotate=mat2(turn,vec2(-turn.y,turn.x));
  vec2 tex=rotate*pos+vec2(offset,-offset);
  vec3 v=(textureLod(jovianDetail,tex,0.).rgb*255.-128.)/127.;
  return gain*level*vec3(.5*v.x,(v.yz*rotate)*(spacing*.25));
}
vec3 facetPlane(vec2 pos,float pitch) {
 return ${layers.map(([a, b, spacing, gain, offset]) => 'facetTap(pos,pitch,vec2(' + a + '.0,' + b + '.0),' + spacing.toFixed(3) + ',' + gain.toFixed(3) + ',' + offset.toFixed(4) + ')').join('+')} ;
}
vec4 facetIce(vec3 pos,vec3 sphere,float pitch) {
  vec3 w=sphere*sphere;
  w=w*w;w=max(vec3(0.),w*w-.002);
  w/=dot(w,vec3(1.));
  vec4 v=vec4(0.);
  if(w.x>0.)v.xzw+=w.x*facetPlane(pos.yz,pitch);
  if(w.y>0.)v.xwy+=w.y*facetPlane(pos.zx,pitch);
  if(w.z>0.)v.xyz+=w.z*facetPlane(pos.xy,pitch);
  return v;
}
`;
