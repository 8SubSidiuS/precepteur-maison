import { cloudDensityLevels, cloudDensity, cloudGridSize, toCloudLayer } from './jovianCloudLayer';
import { jovianPolar, spotLatitude, spotHalfLon, spotHalfLat, stormContrast, stormExtent, stormTransport, stormOffset } from './jovianStorm';
export { jovianPolar, spotLatitude, spotHalfLon, spotHalfLat } from './jovianStorm';
import observations from './jupiter-weather.json';
import { noise, noiseLattice } from './terrainNoise';

const pi = Math.PI,
  tau = 2 * pi,
  rad = pi / 180;
const clamp = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (x: number) => {
  const t = clamp(x);
  return t * t * (3 - 2 * t);
};
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const gaussian = (x: number) => Math.exp(-x * x);
const wrap = (x: number) => x - Math.floor(x);
const e2 = 1 - jovianPolar ** 2;
const positions = observations.spotDaysWestIII,
  last = positions[positions.length - 1];
export const lastSpotDay = last[0];
export function spotWest(day: number) {
  const i = positions.findIndex((p) => p[0] >= day);
  // After the last map, continue at the average drift over the final 44 days.
  const a = i < 0 ? positions[positions.length - 5] : positions[Math.max(0, i - 1)];
  const b = i < 0 ? last : positions[i];
  const longitude = a[0] === b[0] ? a[1] : mix(a[1], b[1], (day - a[0]) / (b[0] - a[0]));
  return wrap(longitude / 360) * 360;
}
export function zonalWind(latitudeDeg: number) {
  const speeds = observations.windEastMS;
  const u = Math.min(speeds.length - 1, Math.max(0, latitudeDeg - observations.windLatMin)),
    i = Math.floor(u);
  const speed = mix(speeds[i], speeds[Math.min(speeds.length - 1, i + 1)], u - i);
  // The measured profile ends at 67°. Taper to zero outside its coverage.
  return speed * (1 - smooth((Math.abs(latitudeDeg) - 67) / 6));
}
export const windTexels = Float32Array.from({ length: 181 }, (_, i) => zonalWind(i - 90));
export function jovianFlow(day: number) {
  const cycle = 2,
    first = day / cycle,
    second = first + 0.5;
  // Overlapping populations renew at zero opacity, avoiding a jump at the end of a tracer's life.
  return {
    lon: -spotWest(day) * rad,
    storm: stormTransport(day),
    ages: [cycle * wrap(first), cycle * wrap(second)] as const,
    seeds: [wrap(0.381966 * Math.floor(first)), wrap(0.381966 * Math.floor(second) + 0.43)] as const,
    weight: Math.sin(pi * wrap(first)) ** 2,
  };
}

type Deck = { width: number; height: number; channels: number; rgb: Uint8Array<ArrayBuffer> };
export type JovianDecks = { belts: Deck; vortex: Deck; detail: Uint8Array<ArrayBuffer>[] };
let cached: JovianDecks | undefined;
let preview: JovianDecks | undefined;
function fbm(x: number, y: number, z: number) {
  return (
    0.54 * noise(x, y, z) +
    0.28 * noise(2.03 * x + 1, 2.03 * y, 2.03 * z) +
    0.13 * noise(4.17 * x, 4.17 * y + 5, 4.17 * z) +
    0.05 * noise(8.3 * x, 8.3 * y, 8.3 * z + 7)
  );
}
function write(deck: Deck, i: number, r: number, g: number, b: number) {
  deck.rgb[i] = Math.round(255 * clamp(r));
  deck.rgb[i + 1] = Math.round(255 * clamp(g));
  deck.rgb[i + 2] = Math.round(255 * clamp(b));
}
const eddyLats = [-66, -51, -40, -33, -28, -14, -4, 8, 17, 29, 39, 54, 65];
// Start with tracers in different cloud belts. Backtrace them around compact vortices
// before sampling their colour. Geographic longitude remains periodic.
function makeBelts(width: number) {
  const height = width / 2,
    deck = { width, height, channels: 3, rgb: new Uint8Array(width * height * 3) };
  for (let row = 0; row < height; row++) {
    const lat = pi * (0.5 - (row + 0.5) / height),
      c = Math.cos(lat),
      z = Math.sin(lat);
    for (let col = 0; col < width; col++) {
      const lon = tau * ((col + 0.5) / width - 0.5);
      let flowLon = lon,
        flowLat = lat,
        oval = 0;
      for (let j = 0; j < eddyLats.length; j++) {
        const north = eddyLats[j] * rad;
        if (Math.abs(lat - north) > 0.14) continue;
        const count = 9 + ((j * 3) % 7),
          heading = (lon / tau + 0.5) * count + j * 0.39,
          baseCell = Math.floor(heading);
        for (let cell = baseCell - 1; cell <= baseCell + 1; cell++) {
          const k = (((cell % count) + count) % count) + j * 159,
            seed = noiseLattice[k];
          const dx = ((heading - cell - 0.5 - (seed - 0.5) * 0.34) * tau) / count;
          const wide = 0.044 + 0.08 * noiseLattice[k + 70],
            tall = 0.018 + 0.023 * seed;
          const x = dx / wide,
            y = (lat - north - (noiseLattice[k + 150] - 0.5) * 0.045) / tall;
          const rr = x * x + y * y;
          if (rr > 12) continue;
          const a = (j % 2 ? 2.5 : -3.4) * Math.exp(-0.55 * rr),
            cs = Math.cos(a),
            sn = Math.sin(a);
          flowLon += wide * (x * (cs - 1) - y * sn);
          flowLat += tall * (x * sn + y * (cs - 1));
          if (north < -0.47) oval = Math.max(oval, Math.exp(-1.8 * rr) * (0.22 + 0.65 * seed));
        }
      }
      const x = Math.cos(flowLon) * c,
        y = Math.sin(flowLon) * c;
      const mid = fbm(x * 5 + 4, y * 5 - 2, z * 12),
        fine = fbm(x * 24 + mid * 4, y * 24, z * 57 + mid * 3);
      const band =
        flowLat + 0.042 * (mid - 0.5) + 0.023 * (fine - 0.5) + 0.006 * Math.sin(7 * flowLon) * c;
      const belt =
        0.82 * gaussian((band - 0.19) / 0.087) +
        0.87 * gaussian((band + 0.265) / 0.105) +
        0.49 * gaussian((band - 0.47) / 0.064) +
        0.49 * gaussian((band + 0.49) / 0.048) +
        0.43 * gaussian((band + 0.62) / 0.052) +
        0.34 * gaussian((band - 0.72) / 0.053);
      const curl = fbm(x * 37 + 3.1 * mid, y * 37 + 2.7 * fine, band * 128 + 2.6 * mid);
      const fil = 0.5 + 0.5 * Math.sin(205 * band + 15 * curl + 6 * mid);
      const dark = clamp(
        belt +
          0.08 * Math.sin(43 * band) +
          0.62 * (fine - 0.5) +
          0.26 * (curl - 0.5) +
          0.1 * (fil - 0.5),
      );
      const pole = smooth((Math.abs(lat) - 0.63) / 0.66) * (0.53 + 0.22 * mid);
      const festoon =
        0.55 *
        gaussian((band - 0.106 - 0.032 * Math.sin(flowLon * 8 + 4 * mid)) / 0.035) *
        clamp(2.9 * (0.7 - fine));
      const bright = clamp(oval + 0.35 * clamp(4 * (curl - 0.62)));
      const intensity = 0.97 + 0.13 * (curl - 0.5) + 0.05 * (fil - 0.5);
      write(
        deck,
        3 * (row * width + col),
        mix(mix(mix(0.949, 0.615, dark), 0.48, pole), 0.98, bright) * intensity - 0.13 * festoon,
        mix(mix(mix(0.9, 0.4, dark), 0.48, pole), 0.946, bright) * intensity - 0.072 * festoon,
        mix(mix(mix(0.806, 0.278, dark), 0.46, pole), 0.86, bright) * intensity + 0.03 * festoon,
      );
    }
  }
  return deck;
}
// Local scalar tracers are wound into spiral arms and then carried around the ellipse.
// The grey collar and the pale outer cloud bank are generated along the same flow.
const interiorEddies = [
  [-0.33, 0.22, 0.24, 2.9],
  [0.19, -0.27, 0.21, -2.3],
  [0.58, 0.32, 0.16, 2.8],
  [-0.69, -0.18, 0.18, -2.1],
  [-0.23, -0.69, 0.13, 2.8],
  [0.08, 0.76, 0.17, -1.8],
];
function makeVortex(width: number) {
  const height = width,
    deck = { width, height, channels: 4, rgb: new Uint8Array(width * height * 4) };
  for (let row = 0; row < height; row++)
    for (let col = 0; col < width; col++) {
      const x = ((col + 0.5) / width - 0.5) * (2 * stormExtent),
        y = (0.5 - (row + 0.5) / height) * (2 * stormExtent);
      const r = Math.hypot(x, y),
        theta = Math.atan2(y, x),
        n = fbm(2.8 * x + 8, 2.8 * y - 4, 18);
      const turn =
        theta + 3.7 * Math.exp(-1.22 * r * r) + 0.18 * Math.sin(2 * theta + 0.6) * r + 0.24 * (n - 0.5);
      let tx = r * Math.cos(turn),
        ty = r * Math.sin(turn);
      for (const [ex, ey, scale, strength] of interiorEddies) {
        const dx = tx - ex,
          dy = ty - ey,
          t = strength * Math.exp(-(dx * dx + dy * dy) / (scale * scale));
        const cs = Math.cos(t),
          sn = Math.sin(t);
        tx = ex + cs * dx - sn * dy;
        ty = ey + sn * dx + cs * dy;
      }
      const tracer = fbm(4.6 * tx + 3, 4.6 * ty - 1, 4);
      const filament = fbm(18 * tx + 3.6 * tracer, 21 * ty + 2.5 * tracer, 8 + 0.85 * tracer);
      const fold = fbm(48 * tx + 4.3 * filament, 53 * ty + 3.2 * tracer, 8.2);
      const curve =
        r +
        0.08 * (tracer - 0.5) +
        0.018 * Math.sin(8 * theta + 7 * n) * r +
        0.042 * Math.sin(2 * turn + 0.7) * Math.min(1, r);
      const rim = gaussian((curve - 0.94) / 0.066);
      const hollow = smooth((curve - 0.97) / 0.21);
      // The red-filter contrast gives real cloud fronts their shape. Hues and
      // sub-resolution turbulence remain synthetic and respond to scene lighting.
      const contrast = stormContrast(x, y);
      const cloud = clamp(0.34 + 11 * contrast + 0.81 * (tracer - 0.43) + 0.66 * (filament - 0.5) + 0.51 * (fold - 0.5));
      // Bright convective tops interrupt the sheared filaments. Their fine
      // structure and heights are synthetic, tied to the measured contrast.
      const billows = fbm(68 * tx + 3.8 * filament, 68 * ty + 3.2 * fold, 17);
      const front = smooth((cloud + 0.42 * (billows - 0.5) - 0.43) / 0.36);
      const streak = front * (0.48 + 0.52 * billows);
      const index = 4 * (row * width + col);
      deck.rgb[index + 3] = Math.round(255 * clamp(0.18 + 0.69 * front + 0.32 * (fold - 0.5)));
      const core = gaussian(r / 0.29);
      write(
        deck,
        index,
        mix(
          0.74 + 0.17 * cloud + 0.13 * streak - 0.058 * rim - 0.035 * core,
          0.91 + 2.7 * contrast + 0.11 * (filament - 0.5),
          hollow,
        ),
        mix(
          0.35 + 0.25 * cloud + 0.29 * streak - 0.093 * rim - 0.075 * core,
          0.835 + 3.3 * contrast + 0.14 * (filament - 0.5),
          hollow,
        ),
        mix(
          0.205 + 0.25 * cloud + 0.29 * streak - 0.064 * rim - 0.065 * core,
          0.70 + 3.7 * contrast + 0.16 * (filament - 0.5),
          hollow,
        ),
      );
    }
  return deck;
}
export function jovianDecks(pixelSpan = Infinity, moving = false): JovianDecks {
  if (cached) return cached;
  // Distant discs and the first frame in flight only need the broad bands and storm.
  if (moving || pixelSpan < 256)
    return (preview ??= { belts: makeBelts(256), vortex: makeVortex(128), detail: [new Uint8Array([128])] });
  cached = { belts: makeBelts(1536), vortex: makeVortex(1280), detail: cloudDensityLevels() };
  preview = undefined;
  return cached;
}
function sample(deck: Deck, u: number, v: number, out: Float32Array | null, weight: number, first: boolean) {
  const x = deck.channels === 4 ? Math.max(0, Math.min(deck.width - 1, u * deck.width - 0.5)) : wrap(u) * deck.width - 0.5,
    y = Math.max(0, Math.min(deck.height - 1, v * deck.height - 0.5));
  const i = Math.floor(x),
    j = Math.floor(y),
    tx = x - i,
    ty = y - j;
  const a = (i + deck.width) % deck.width,
    b = (a + 1) % deck.width,
    n = j * deck.width,
    s = Math.min(j + 1, deck.height - 1) * deck.width;
  const channel = (k: number) => mix(
    mix(deck.rgb[deck.channels * (n + a) + k], deck.rgb[deck.channels * (n + b) + k], tx),
    mix(deck.rgb[deck.channels * (s + a) + k], deck.rgb[deck.channels * (s + b) + k], tx), ty);
  if (!out) return channel(3) / 255;
  for (let k = 0; k < 3; k++) out[k] = (first ? 0 : out[k]) + weight * channel(k);
  return 0;
}
export function sampleJovianClouds(
  decks: JovianDecks,
  flow: ReturnType<typeof jovianFlow>,
  lon: number,
  lat: number,
  out: Float32Array,
  viewX = 0,
  viewY = 0,
  viewZ = 0,
  sunX = 0,
  sunY = 0,
  sunZ = 0,
  footprint = 0,
) {
  const dl = lon - flow.lon,
    x = Math.atan2(Math.sin(dl), Math.cos(dl)) / spotHalfLon,
    y = (lat - spotLatitude) / spotHalfLat;
  const r = Math.hypot(x, y),
    twist = 1.18 * Math.exp(-0.61 * r * r);
  const mappedLat = lat + spotHalfLat * (x * Math.sin(twist) + y * (Math.cos(twist) - 1));
  const deg = mappedLat / rad,
    i = Math.max(0, Math.min(180, deg + 90)),
    n = Math.floor(i);
  const wind = mix(windTexels[n], windTexels[Math.min(180, n + 1)], i - n);
  const delta =
    (wind * 86400 * Math.sqrt(1 - e2 * Math.sin(mappedLat) ** 2)) /
    (71492000 * Math.max(0.09, Math.cos(mappedLat)));
  const u0 = (lon - delta * flow.ages[0]) / tau + 0.5 + flow.seeds[0],
    u1 = (lon - delta * flow.ages[1]) / tau + 0.5 + flow.seeds[1];
  const cover = 1 - smooth((r - 1.1) / 0.32),
    v = 0.5 - mappedLat / pi;
  sample(decks.belts, u0, v, out, (1 - cover) * flow.weight, true);
  sample(decks.belts, u1, v, out, (1 - cover) * (1 - flow.weight), false);
  if (cover > 0) {
    for (let k = 0; k < 2; k++) {
      const u = x + stormOffset(flow.storm, x, y, 2*k);
      const v = y + stormOffset(flow.storm, x, y, 2*k+1);
      const weight = k === 0 ? flow.storm.weight : 1 - flow.storm.weight;
      sample(decks.vortex, 0.5 + u / (2*stormExtent), 0.5 - v / (2*stormExtent), out, cover * weight, false);
    }
  }
  if (viewX === 0 && viewY === 0 && viewZ === 0) return;
  const cl = Math.cos(lat),
    sl = Math.sin(lat),
    co = Math.cos(lon),
    si = Math.sin(lon);
  const normalX = cl * co,
    normalY = cl * si;
  const mu = Math.max(0, normalX * viewX + normalY * viewY + sl * viewZ),
    sunMu = normalX * sunX + normalY * sunY + sl * sunZ;
  const lod = Math.min(
    decks.detail.length - 1,
    Math.max(0, Math.round(Math.log2(Math.max(1, cloudGridSize * 9 * footprint)))),
  );
  const texels = decks.detail[lod],
    size = Math.sqrt(texels.length);
  function density(dx: number, dy: number) {
    const longitude = lon + dx,
      latitude = mappedLat + dy;
    const u = (24 * dx) / tau + 0.26 * Math.sin(4 * longitude + 11 * latitude);
    const v =
      latitude * 7 +
      0.2 * Math.sin(13 * longitude + 5 * latitude) +
      0.11 * Math.cos(23 * longitude - 11 * latitude);
    const a = cloudDensity(texels, size, 24 * u0 + u, v),
      b = cloudDensity(texels, size, 24 * u1 + u, v);
    let value = mix(b, a, flow.weight);
    if (cover > 0) {
      const px = x + dx / spotHalfLon,
        py = y + dy / spotHalfLat;
      let stormDensity = 0;
      for (let k = 0; k < 2; k++) {
        const tx = px + stormOffset(flow.storm, px, py, 2*k);
        const ty = py + stormOffset(flow.storm, px, py, 2*k+1);
        const weight = k === 0 ? flow.storm.weight : 1 - flow.storm.weight;
        stormDensity += weight * cloudDensity(texels, size,
          1.2 * tx + 0.21 * Math.sin(4 * ty + tx), 1.5 * ty + 0.22 * Math.sin(3.5 * tx - ty));
      }
      value = mix(value, stormDensity, cover);
    }
    return value;
  }
  function cloudTop(px: number, py: number) {
    let height = 0;
    for (let k = 0; k < 2; k++) {
      const u = 0.5 + (px + stormOffset(flow.storm, px, py, 2*k)) / (2*stormExtent);
      const v = 0.5 - (py + stormOffset(flow.storm, px, py, 2*k+1)) / (2*stormExtent);
      height += (k === 0 ? flow.storm.weight : 1-flow.storm.weight) * sample(decks.vortex,u,v,null,1,false);
    }
    return height;
  }
  function displaced(vx: number, vy: number, vz: number, elevation: number) {
    const t = toCloudLayer(elevation);
    return density(
      (t * (-si * vx + co * vy)) / Math.max(0.035, cl),
      t * (vz * cl - sl * (co * vx + si * vy)),
    );
  }
  const upper = displaced(viewX, viewY, viewZ, mu);
  const lit = sunMu > 0 ? displaced(sunX, sunY, sunZ, sunMu) : upper;
  const opticalDepth = (d: number) => 0.52 * (1 - 0.6 * cover) * Math.max(0, (d - 0.31) * 1.9) ** 2;
  const opacity = 1 - Math.exp(-opticalDepth(upper) / Math.max(0.18, mu));
  let shade = (0.87 + 0.25 * upper) * Math.exp(-opticalDepth(lit) / (2.2 * Math.max(0.2, sunMu)));
  // Directional derivative of a 0–15 km cloud-top surface over a 40 km
  // baseline. Increase the baseline for coarse pixels to filter unresolved slopes.
  if (cover > 0 && sunMu > 0) {
    const spanKm = Math.max(40, 71492 * footprint);
    const dx = spanKm * (-si * sunX + co * sunY) / (2 * 6700);
    const dy = spanKm * (cl * sunZ - sl * (co * sunX + si * sunY)) / (2 * 4950);
    const slope = 15 * (cloudTop(x-dx,y-dy) - cloudTop(x+dx,y+dy)) / spanKm;
    const incidence = Math.max(0, sunMu + slope);
    shade *= mix(1, Math.sqrt((0.16 + incidence) / (0.16 + sunMu)), cover);
  }
  out[0] = mix(out[0] * shade, 248, opacity);
  out[1] = mix(out[1] * shade, 238, opacity);
  out[2] = mix(out[2] * shade, 219, opacity);
}
