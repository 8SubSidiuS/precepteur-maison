import { iceScattering } from './icePhotometry';
import type { ImpactMoon } from './impactSites';
import { isMartianMoon } from './martianSites';
import type { DiscRequest } from './flightDisc';
import type { Vec3 } from '../types';
import type { MartianMoonId } from './martianSites';
import { martianScattering } from './martianPhotometry';
import { marsShineColour } from './marsShine';

// Weight of the Lommel-Seeliger term in the existing diffuse model. Keep
// its angle dependence even in the cached software pass.
export function terrainScatter(id: DiscRequest['id']) {
  switch (id) {
    case 'moon':
      return 0.75;
    case 'mercury':
      return 0.55;
    default:
      return 0;
  }
}
export function scatteredLight(mix: number, lit: number, incidence: number, emission: number) {
  const limit = mix < 0.5 ? 0.05 : 0.01;
  return lit + mix * ((2 * lit) / Math.max(limit, incidence + emission) - lit);
}

// Cache the fixed terms only. In particular shadows vary with incidence,
// whereas the emission angle must be recomputed for the new line of sight.
// Mesh pass only. Linearly interpolate display intensity; retain the
// analytical transfer function for HDR and for the final ray-cast frame.
const steps = 4096;
let gamma: Float32Array | undefined;
export function meshIntensity(value: number) {
  if (value < 0.0015 || value >= 1) return value ** (1 / 2.2);
  const table = (gamma ??= Float32Array.from({ length: steps + 1 }, (_, i) => (i / steps) ** (1 / 2.2)));
  const x = value * steps;
  const a = x | 0;
  return table[a] + (x - a) * (table[a + 1] - table[a]);
}
// Interpolate the horizon before resolving the solar disc. Filtering
// intensities instead would spread a penumbra over an entire triangle.
// The colour stored for a vertex already includes the planet's fill.
const sunlight = Float32Array.from({ length: 257 }, (_, i) => {
  const x = i / 128 - 1;
  return ((Math.acos(-x) + x * Math.sqrt(1 - x * x)) / Math.PI) ** (1 / 2.2);
});
export function penumbraWeight(distance: number) {
  return sunlight[Math.min(256, Math.max(0, Math.round(128 + 128 * distance)))];
}
const stride = 12;
export class TerrainScattering {
  readonly shadow?: { offset: Float32Array; dark: Uint8ClampedArray };
  private readonly terms: Float32Array;
  constructor(
    private readonly mix: number,
    count: number,
    private readonly moon?: { id: MartianMoonId | ImpactMoon | 'europa'; sun: Vec3; solarRadius?: number },
  ) {
    this.terms = new Float32Array(count * stride);
    if (moon && (moon.solarRadius ?? 0) > 0 && (isMartianMoon(moon.id) || moon.id === 'europa'))
      this.shadow = {
        offset: new Float32Array(count + 2).fill(8),
        dark: new Uint8ClampedArray(4 * (count + 2)),
      };
  }

  record(
    index: number,
    px: number,
    py: number,
    pz: number,
    material: Float32Array,
    incidence: number,
    lit: number,
    mercuryGain: number,
    shine: DiscRequest['shine'],
    reflected: number,
    gain: number,
  ) {
    const t = this.terms,
      i = stride * index;
    const r = Math.hypot(px, py, pz),
      xy = Math.hypot(px, py);
    const east = xy > 1e-6 ? material[3] : 0,
      north = xy > 1e-6 ? material[4] : 0;
    const inv = 1 / Math.hypot(1, east, north);
    const co = xy ? px / xy : 1,
      si = xy ? py / xy : 0;
    t[i] = inv * (px / r + east * si + ((north * pz) / r) * co);
    t[i + 1] = inv * (py / r - east * co + ((north * pz) / r) * si);
    t[i + 2] = inv * (pz / r - (north * xy) / r);
    t[i + 3] = incidence;
    if (this.shadow && !incidence) this.shadow.offset[index] = -8;
    t[i + 4] = this.shadow && this.shadow.offset[index] < 8 ? incidence : lit;
    t[i + 11] = py / r;
    const fill = shine && reflected > 0 ? shine.flux * reflected : 0;
    const colour = shine?.colour ?? marsShineColour;
    const exposure = this.moon || (shine && reflected > 0) ? gain ** (1 / 2.2) : mercuryGain;
    for (let c = 0; c < 3; c++) {
      t[i + 5 + c] = material[c] * exposure;
      t[i + 8 + c] = 0.0015 + fill * colour[c];
      if (this.shadow) this.shadow.dark[4 * index + c] = t[i + 5 + c] * meshIntensity(t[i + 8 + c]);
    }
  }

  illuminate(index: number, x: number, y: number, z: number, rgb: Uint8ClampedArray) {
    const t = this.terms,
      i = stride * index;
    const inv = 1 / Math.sqrt(x * x + y * y + z * z);
    const emission = Math.max(0, -(t[i] * x + t[i + 1] * y + t[i + 2] * z) * inv);
    const lit = t[i + 4],
      incidence = t[i + 3];
    let direct = 0;
    if (this.moon) {
      if (incidence > 0 && lit > 0) {
        const { id, sun } = this.moon;
        const phase = -(sun[0] * x + sun[1] * y + sun[2] * z) * inv;
        direct =
          (isMartianMoon(id)
            ? martianScattering(id, incidence, emission, phase)
            : iceScattering(id, incidence, emission, phase, t[i + 11])) *
          (lit / incidence);
      }
    } else direct = scatteredLight(this.mix, lit, incidence, emission);
    const neutral = meshIntensity(t[i + 8] + direct);
    for (let c = 0; c < 3; c++) {
      const light = t[i + 8 + c] === t[i + 8] ? neutral : meshIntensity(t[i + 8 + c] + direct);
      rgb[4 * index + c] = t[i + 5 + c] * light;
    }
  }
}
