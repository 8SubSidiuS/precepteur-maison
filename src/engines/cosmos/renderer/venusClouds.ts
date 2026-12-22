import observation from './venus-clouds.json';
import { noise } from './terrainNoise';
import { grainVolume } from './regolith';

export type VenusBand = 'visible' | 'uv365';
export const venusCloudHeightKm = observation.cloudHeightKm;
const tau = 2 * Math.PI;
const rad = Math.PI / 180;
const radius = (6051.8 + venusCloudHeightKm) * 1000;
const clamp = (value: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, value));

// Only latitude bins with at least 100 distinct observing days enter the profile.
// Outside the covered range, continue the boundary angular rate toward the pole.
export function venusWindRate(latitude: number) {
  const index = clamp((latitude - observation.latitudeMin) / 3, 0, observation.windMS.length - 1);
  const i = Math.floor(index);
  const speed = observation.windMS[i] + (index - i) *
    (observation.windMS[Math.min(i + 1, observation.windMS.length - 1)] - observation.windMS[i]);
  return speed * 86400 / (radius * Math.cos((observation.latitudeMin + 3 * index) * rad));
}
export const venusEquatorRate = venusWindRate(0);
export function venusWindSpeed(latitude: number) {
  return venusWindRate(latitude) * radius * Math.cos(latitude * rad) / 86400;
}

export function venusDiskWeight(phaseDeg: number) {
  const a = clamp(phaseDeg, 0, 180);
  return clamp(.270438 + a * (.00269467 + a * (-1.19147e-5 - 1.10714e-7 * a)));
}

// Two overlapping five-day tracer lifetimes limit the stretching of short-lived
// filaments in zonal shear. Both trace backwards in the cloud-top rotating frame.
export function venusFlow(day: number) {
  const age = ((day % 5) + 5) % 5;
  const t = age / 5;
  return [age, age - 5, t * t * (3 - 2 * t)] as const;
}

const lowWidth = 360;
let modes: Float32Array | undefined;
function largeScale() {
  if (modes) return modes;
  const bytes = Uint8Array.from(atob(observation.coefficients), c => c.charCodeAt(0));
  const table = new DataView(bytes.buffer), terms = 2 * observation.order + 1;
  const field = new Float32Array(lowWidth * observation.rows);
  for (let x = 0; x < lowWidth; x++) {
    const lon = tau * ((x + .5) / lowWidth - .5);
    const basis = [1];
    for (let m = 1; m <= observation.order; m++) basis.push(Math.cos(m * lon), Math.sin(m * lon));
    for (let y = 0; y < observation.rows; y++) {
      const offset = (observation.rows - 1 - y) * terms;
      let sum = 0;
      for (let k = 0; k < terms; k++) sum += basis[k] * table.getInt16(2 * (offset + k), true);
      field[y * lowWidth + x] = sum / 32767;
    }
  }
  modes = field;
  return field;
}

function interpolate(field: Uint8Array | Float32Array, w: number, h: number, u: number, v: number, stride=1, channel=0) {
  const x = (u - Math.floor(u)) * w - .5, y = clamp(v * h - .5, 0, h - 1);
  const col = Math.floor(x), row = Math.floor(y), a = x - col, b = y - row;
  const left = (col + w) % w, right = (left + 1) % w;
  const upper = row * w, lower = Math.min(row + 1, h - 1) * w;
  return (1-b) * (field[stride*(upper+left)+channel]*(1-a) + field[stride*(upper+right)+channel]*a)
    + b * (field[stride*(lower+left)+channel]*(1-a) + field[stride*(lower+right)+channel]*a);
}

interface CloudDeck { width: number; height: number; tracer: Uint8Array; }
const decks = new Map<number, CloudDeck>();
export function venusDeck(size: number, moving = false): CloudDeck {
  const width = size < 440 || moving ? 512 : 2048;
  const previous = decks.get(width) ?? (width === 512 ? decks.get(2048) : undefined);
  if (previous) return previous;
  const height = width / 2, tracer = new Uint8Array(2 * width * height), broad = largeScale();
  const cos = new Float64Array(width), sin = new Float64Array(width);
  for (let x = 0; x < width; x++) {
    const lon = tau * ((x + .5) / width - .5);
    cos[x] = Math.cos(lon); sin[x] = Math.sin(lon);
  }
  for (let y = 0; y < height; y++) {
    const v = (y + .5) / height, lat = (.5 - v) * Math.PI, cl = Math.cos(lat), z = Math.sin(lat);
    const stretch = 1.2 + 2.8 * z*z;
    for (let x = 0; x < width; x++) {
      const u = (x + .5) / width, px = cos[x]*cl, py = sin[x]*cl;
      const contrast = interpolate(broad, lowWidth, observation.rows, u, v);
      // Backtrace small billows through a smooth displacement field on the
      // sphere. Latitude-dependent stretching shapes high-latitude streaks.
      const warp = noise(4*px+3, 4*py-8, 4*z) - .5;
      const bend = noise(8*px, 8*py+2, 8*z+4) - .5;
      const a = px + .14 * warp, b = py + .12 * bend;
      const c = z*stretch + cl * (.15*warp + .045*bend + .25*contrast);
      const billow = noise(22*a, 22*b, 22*c);
      const strands = noise(64*a + 1.8*billow, 64*b, 64*c + 3.1*billow);
      const fine = noise(160*a, 160*b + 2*strands, 160*c + 3.3*strands);
      // Filaments fold along the observed large-scale brightness boundaries.
      // The second channel describes nonuniform aerosol extinction above the deck.
      const streamline = z + .9*contrast + cl*(.17*warp + .08*bend + .032*(billow-.5));
      const thread = noise(24*a+2*strands, 24*b, 106*streamline + 3*billow);
      const curl = (1-Math.abs(2*thread-1))**4;
      const depth = contrast + .070*(billow-.5) + .055*(strands-.5) + .035*(fine-.5) + .085*(thread-.5);
      const offset = 2 * (y * width + x);
      tracer[offset] = Math.round(255 * clamp(.5 + 1.55*depth));
      tracer[offset+1] = Math.round(255*clamp(.32 + .34*curl + .49*(billow-.5) + .28*z*z));
    }
  }
  const deck = {width,height,tracer};
  decks.set(width,deck);
  return deck;
}

// Normalized reflectance variations, displayed either as subtle visible-light
// modulation or as a contrast-enhanced monochrome 365 nm instrument.
export const venusOptics = {
  visible: { base: [.948,.931,.870], contrast: .30 },
  uv365: { base: [.78,.78,.78], contrast: 3.8 },
} as const;
// Match the GPU's trilinear sample of the periodic 32³ field at mip zero.
function cloudNoise(x: number, y: number, z: number) {
  const data = grainVolume();
  const ix = Math.floor(x-.5), iy = Math.floor(y-.5), iz = Math.floor(z-.5);
  const a = x-.5-ix, b = y-.5-iy, c = z-.5-iz;
  const row = (dy: number, dz: number) => {
    const offset = 32 * (((iy+dy)&31) + 32*((iz+dz)&31));
    return data[4*(offset+(ix&31))]*(1-a) + data[4*(offset+((ix+1)&31))]*a;
  };
  return ((row(0,0)*(1-b)+row(1,0)*b)*(1-c) + (row(0,1)*(1-b)+row(1,1)*b)*c)/255;
}

// Peralta et al. (2008) resolved upper-cloud wave trains 60–150 km apart.
// Their locations here are simulated. Smooth footprints suppress unresolved bands.
export function venusFineCloud(lon: number, lat: number, footprint: number) {
  if (footprint >= .01) return 0;
  const cl = Math.cos(lat), x = cl*Math.cos(lon), y = cl*Math.sin(lon), z = Math.sin(lat);
  const bend = cloudNoise(15*x+4,15*y,15*z);
  const packet = cloudNoise(31*x,31*y+9,16*z+2*bend);
  const envelope = clamp((packet-.26)*2.4) * clamp((cl-.65)*6);
  const phase = 396*lon + 31*z + 4.2*bend + 1.6*Math.sin(13*lat+5*x);
  const wave = .044*envelope*Math.cos(phase)*clamp(1-footprint*185);
  const coverage = clamp(1-footprint*160);
  if (!coverage) return wave;
  const swirl = cloudNoise(108*x+3*bend,108*y,204*z+7*bend);
  const wisps = cloudNoise(215*x+3*swirl,215*y+2*bend,510*z+9*swirl);
  const fringe = clamp(1-footprint*980);
  const fine = fringe ? cloudNoise(660*x+3*wisps,660*y,980*z+7*wisps)-.5 : 0;
  return wave + coverage*(.066*(swirl-.5) + .063*(wisps-.5)*clamp(1-footprint*510) + .044*fringe*fine);
}

export function venusTracer(deck: CloudDeck, lon: number, lat: number, flow: ReturnType<typeof venusFlow>, channel=0, footprint=Infinity) {
  const rate = venusWindRate(lat / rad) - venusEquatorRate;
  const u = .5 + lon/tau, v = .5 - lat/Math.PI;
  const first = interpolate(deck.tracer, deck.width, deck.height, u - rate*flow[0]/tau, v, 2, channel);
  const next = interpolate(deck.tracer, deck.width, deck.height, u - rate*flow[1]/tau, v, 2, channel);
  const value = (first + (next-first)*flow[2])/255;
  if (channel === 1) return .35 + 1.48 * value;
  let contrast = (value-.5)/1.55;
  if (footprint < .01) {
    const a = venusFineCloud(lon-rate*flow[0],lat,footprint);
    const b = venusFineCloud(lon-rate*flow[1],lat,footprint);
    contrast += a + (b-a)*flow[2];
  }
  return contrast;
}
export const venusDrift = Float32Array.from({length:181}, (_,i) => venusWindRate(i-90) - venusEquatorRate);
