import type { SolarSlopes } from './solarTerrain';
import type { TerrainPatch } from './radialShape';
import { uranianRadius, uranianSites } from './uranianSites';
import profiles from './wunda-profiles.json';

export type WundaModel = keyof typeof profiles;
export const isWundaModel = (id: string | null): id is WundaModel =>
  id === 'glace-50' || id === 'glace-100';

const cached = new WeakMap<SolarSlopes, Partial<Record<WundaModel, SolarSlopes>>>();
const rad = Math.PI / 180;
const radius = uranianRadius('umbriel') / 1000;
const latitude = uranianSites.umbriel.north * rad;
const longitude = (uranianSites.umbriel.east - 360) * rad;

// Final axisymmetric surface 35–45 min after impact (Denton et al., Fig. 3).
// Both profiles end at 144 km. Join them to the reference sphere over 21 km.
function elevation(profile: number[], distance: number) {
  const last = profile.length - 1;
  const i = Math.min(last, Math.floor(distance / 3));
  if (i === last) return profile[last] * Math.max(0, 1 - (distance - last * 3) / 21);
  // Monotone cubic interpolation keeps the rim smooth at the sample boundaries.
  const delta = profile[i + 1] - profile[i];
  const tangent = (a: number, b: number) => a * b > 0 ? 2 * a * b / (a + b) : 0;
  const left = i > 0 ? tangent(profile[i] - profile[i - 1], delta) : 0;
  const right = i + 1 < last ? tangent(delta, profile[i + 2] - profile[i + 1]) : 0;
  const t = distance / 3 - i;
  return profile[i] + t * (left + t * (3 * delta - 2 * left - right + t * (left + right - 2 * delta)));
}

export function wundaSurface(base: SolarSlopes, model?: WundaModel): SolarSlopes {
  if (!model || base.id !== 'umbriel' || !base.shape) return base;
  const variants = cached.get(base) ?? {};
  if (variants[model]) return variants[model];
  const profile = profiles[model];
  const bottom = Math.floor(Math.min(...profile)) - 1;
  const top = Math.ceil(Math.max(...profile)) + 1;
  const encode = (km: number) => Math.round((km - bottom) * 65535 / (top - bottom));
  const neutral = encode(0);
  const width = 192, height = 192;
  const bounds: TerrainPatch['bounds'] = [
    .5 + (longitude / rad - 20) / 360, .5 - (latitude / rad + 18) / 180, 40 / 360, 36 / 180,
  ];
  const bytes = new Uint8Array(width * height * 4);
  const slope = (v: number) => Math.max(0, Math.min(255, Math.round(128 + 100 * v)));
  for (let row = 0; row < height; row++) {
    const lat = latitude + (0.5 - (row + .5) / height) * 36 * rad;
    for (let col = 0; col < width; col++) {
      const delta = ((col + .5) / width - .5) * 40 * rad;
      const cosArc = Math.sin(latitude) * Math.sin(lat) + Math.cos(latitude) * Math.cos(lat) * Math.cos(delta);
      const arc = Math.acos(Math.min(1, Math.max(-1, cosArc)));
      const distance = radius * arc;
      const heightKm = elevation(profile, distance);
      const code = encode(heightKm);
      const rise = (elevation(profile, distance + 1) - elevation(profile, Math.max(0, distance - 1))) /
        (1 + Math.min(1, distance));
      const gradient = rise * radius / ((radius + heightKm) * Math.max(1e-9, Math.sin(arc)));
      const i = 4 * (row * width + col);
      bytes[i] = code >> 8;
      bytes[i + 1] = code & 255;
      bytes[i + 2] = slope(gradient * Math.cos(latitude) * Math.sin(delta));
      bytes[i + 3] = slope(gradient * (Math.cos(latitude) * Math.sin(lat) * Math.cos(delta) - Math.sin(latitude) * Math.cos(lat)));
    }
  }
  const flat = new Uint8Array([neutral >> 8, neutral & 255, neutral >> 8, neutral & 255]);
  const surface = { ...base, shape: {
    width: 2, height: 1, bytes: flat, min: 1 + bottom / radius, max: 1 + top / radius,
    patch: { width, height, bounds, bytes },
  } };
  variants[model] = surface;
  cached.set(base, variants);
  return surface;
}
