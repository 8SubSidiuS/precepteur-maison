import { siteAxes, type MoonId } from '../physics/galilean';
import { noise, terrain } from './terrainNoise';

const size = 768;
const span = 1.45;
const palettes = {
  io: [
    [39, 39, 40],
    [200, 161, 93],
  ],
  europa: [
    [108, 78, 65],
    [224, 215, 184],
  ],
  ganymede: [
    [106, 95, 81],
    [226, 221, 202],
  ],
  callisto: [
    [70, 61, 55],
    [183, 165, 141],
  ],
} as const;
const callistoFaults = [.25,.33,.41,.46,.55,.66,.71,.82,.94,1.01];
const europaFaults = [.24,.31,.38,.48,.53,.67,.81,.96];
type Field = { level: number; height: number; mask: number };
const saturate = (v: number) => Math.min(1, Math.max(0, v));

// Feature radius = 1. Model the morphology, anchored to the Gazetteer centre
// and diameter. Heights are illustrative fractions of the feature radius.
function relief(id: MoonId, x: number, y: number): Field {
  const r = Math.hypot(x, y),
    angle = Math.atan2(y, x);
  const rough = terrain(x * 4 + 16, y * 4, 7) - 0.5,
    grit = noise(x * 80, y * 80, 15) - 0.5;
  const floor = (width: number) => Math.exp((-r * r) / (width * width));
  if (id === 'io') {
    const rim = Math.hypot(x * (1.12 + 0.1 * y), y) + 0.1 * Math.sin(3 * angle) * r + 0.1 * rough;
    const lake = saturate((0.94 - rim) * 16),
      island = saturate((0.43 - Math.hypot((x + 0.04) * 1.15, y - 0.13) - rough * 0.2) * 17);
    const raft = 1 - lake + lake * island;
    return {
      level: 0.09 + 0.78 * raft + 0.1 * rough + 0.07 * grit,
      height: 0.006 * raft + 0.012 * Math.exp(-((rim - 0.94) ** 2) / 0.004),
      mask: saturate((1.19 - rim) * 7),
    };
  }
  if (id === 'ganymede') {
    const basin = Math.exp(-((r - 0.86 - 0.05 * rough) ** 2) / 0.009);
    const rays = (0.5 + 0.5 * Math.cos(22 * angle + 2 * Math.sin(7 * angle) + 0.9 * rough)) ** 6;
    return {
      level: 0.54 + 0.32 * basin + 0.15 * floor(0.18) + 0.65 * rays * r + 0.24 * rough + 0.08 * grit,
      height: -0.025 * floor(0.65) + 0.017 * basin + 0.012 * floor(0.13),
      mask: saturate((1.44 - r) * 2.3) * (0.87 - 0.52 * saturate((r - 0.88) * 5) * (1 - rays)),
    };
  }
  const callisto = id === 'callisto';
  const warped =
    r * (1 + 0.035 * Math.sin(2 * angle + 0.7)) +
    rough * (callisto ? 0.075 : 0.105) +
    0.021 * Math.sin(3 * angle) * r;
  const faults = callisto ? callistoFaults : europaFaults;
  let crest = 0,
    trough = 0;
  for (let i = 0; i < faults.length; i++) {
    const dist = warped - faults[i] - 0.014 * Math.sin(3 * angle + i * 1.15);
    if (Math.abs(dist) > 0.06) continue;
    const intact = saturate(0.42 + 0.58 * Math.sin((2 + (i % 4)) * angle + i * 3.51) + 1.0 * rough);
    const width = callisto ? 0.009 : 0.012;
    crest += intact * Math.exp(-((dist / width) ** 2));
    trough += intact * Math.exp(-(((dist + 0.014) / (width * 0.8)) ** 2));
  }
  const core = floor(callisto ? 0.22 : 0.27);
  return {
    level: (callisto ? 0.72 : 0.54) + 0.17 * crest - 0.42 * trough + 0.27 * rough + 0.07 * grit,
    height: (callisto ? 0.0008 : 0.0018) * (crest - trough),
    mask: saturate(0.76 * core + 0.61 * crest + 0.83 * trough + 0.12 * floor(0.7)) * saturate((1.16 - r) * 5),
  };
}
function build(id: MoonId) {
  const axes = siteAxes(id),
    bytes = new Uint8Array(size * size * 4);
  const step = (2 * span) / size,
    heights = new Float32Array(size * size);
  for (let row = 0; row < size; row++)
    for (let col = 0; col < size; col++) {
      const i = row * size + col,
        f = relief(id, (col + 0.5) * step - span, (row + 0.5) * step - span);
      bytes[4 * i] = Math.round(255 * saturate(f.level));
      bytes[4 * i + 3] = Math.round(255 * f.mask);
      heights[i] = f.height;
    }
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const dx = (heights[i + (x < size - 1 ? 1 : 0)] - heights[i - (x > 0 ? 1 : 0)]) / (2 * step);
      const dy = (heights[i + (y < size - 1 ? size : 0)] - heights[i - (y > 0 ? size : 0)]) / (2 * step);
      bytes[4 * i + 1] = Math.round(255 * saturate(0.5 + dx));
      bytes[4 * i + 2] = Math.round(255 * saturate(0.5 + dy));
    }
  return {
    ...axes,
    size,
    span: span * axes.angularRadius,
    cosLimit: Math.cos(span * axes.angularRadius),
    bytes,
    palette: palettes[id],
  };
}
const cache = new Map<MoonId, ReturnType<typeof build>>();
export function moonFeature(id: MoonId) {
  let field = cache.get(id);
  if (!field) {
    field = build(id);
    cache.set(id, field);
  }
  return field;
}
export function sampleMoonFeature(
  f: ReturnType<typeof build>,
  x: number,
  y: number,
  z: number,
  pixel: Float32Array,
) {
  const dot = (v: readonly number[]) => x * v[0] + y * v[1] + z * v[2];
  const c = dot(f.center);
  if (c < f.cosLimit) return;
  const angle = Math.acos(Math.min(1, c)),
    k = angle < 1e-6 ? 1 : angle / Math.sin(angle);
  const u = (0.5 + (0.5 * k * dot(f.east)) / f.span) * size - 0.5,
    v = (0.5 + (0.5 * k * dot(f.north)) / f.span) * size - 0.5;
  const i = Math.max(0, Math.min(size - 2, Math.floor(u))),
    j = Math.max(0, Math.min(size - 2, Math.floor(v)));
  const a = saturate(u - i),
    b = saturate(v - j),
    off = (j * size + i) * 4;
  const read = (ch: number) =>
    ((1 - b) * ((1 - a) * f.bytes[off + ch] + a * f.bytes[off + 4 + ch]) +
      b * ((1 - a) * f.bytes[off + 4 * size + ch] + a * f.bytes[off + 4 * size + 4 + ch])) /
    255;
  const opacity = read(3),
    level = read(0);
  for (let ch = 0; ch < 3; ch++)
    pixel[ch] += opacity * (f.palette[0][ch] + level * (f.palette[1][ch] - f.palette[0][ch]) - pixel[ch]);
  // Transform the local patch slope into the same east/north convention as the globe.
  const ex = read(1) - 0.5,
    ny = read(2) - 0.5,
    horizontal = Math.hypot(x, y);
  if (horizontal > 1e-5) {
    const gx = ex * f.east[0] + ny * f.north[0],
      gy = ex * f.east[1] + ny * f.north[1],
      gz = ex * f.east[2] + ny * f.north[2];
    pixel[3] = (1 - opacity) * pixel[3] + (opacity * (-y * gx + x * gy)) / horizontal;
    pixel[4] = (1 - opacity) * pixel[4] + opacity * ((-z * (x * gx + y * gy)) / horizontal + horizontal * gz);
  }
}
