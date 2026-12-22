import type { Vec3 } from '../types';
import { scale3 } from '../physics/ephemeris';
import {proximaHost,proximaSource} from '../physics/proxima';
import { starForHip } from '../physics/stellarNeighbours';
import { planetariumUtcMs } from '../labs/planetarium';
import { atlasApparentFlux, atlasStarColor } from '../galaxies/atlas-stars';
import { auPerLightYear } from './planetFlight';
import { flightAsset } from './flightAsset';
import { hipparcosRow, starLabel } from './flightStarIndex';

export const gaiaFile = '/cosmos/stars/gaia-neighbours-v1.bin';
export const lyPerPc = 3.261563777;
const stride = 36,
  j2016 = Date.UTC(2016, 0, 1, 12);
export type GaiaId = `gaia-${string}`;
export function isGaiaId(id: unknown): id is GaiaId {
  return (
    typeof id === 'string' && /^gaia-[1-9]\d{0,18}$/.test(id) && BigInt(id.slice(5)) <= 9223372036854775807n
  );
}
const trappist = '2635476908753563008';
const aliases: Record<string, string> = {
  '5853498713190525696': 'Proxima Centauri',
  '4472832130942575872': 'Étoile de Barnard',
  '3864972938605115520': 'Wolf 359',
  '762815470562110464': 'Lalande 21185',
  '35227046884571776': 'Étoile de Teegarden',
  [trappist]: 'TRAPPIST-1',
  '2947050466531873024': 'Sirius B',
};
export function gaiaModel(id: string, hip: number) {
  if(id===proximaSource)return proximaHost;
  if (id === trappist) return 'trappist-1';
  if (id === '2947050466531873024') return 'sirius-b';
  return starForHip(hip);
}
export class GaiaNeighbours {
  readonly count: number;
  readonly solarTau: Uint16Array;
  private namedRows?: { text: string; row: number }[];
  constructor(readonly data: DataView) {
    this.count = data.byteLength >= 8 ? data.getUint32(4, true) : 0;
    if (!this.count || data.getUint32(0) !== 0x47334e31 || data.byteLength !== 8 + (stride + 2) * this.count)
      throw Error('Catalogue Gaia incomplet.');
    this.solarTau = new Uint16Array(data.buffer, data.byteOffset + 8 + stride * this.count, this.count);
  }
  id(row: number) {
    return this.data.getBigUint64(8 + stride * row, true).toString();
  }
  hip(row: number) {
    return this.data.getUint32(8 + stride * row + 32, true);
  }
  label(row: number) {
    const id = this.id(row),
      hip = this.hip(row);
    return aliases[id] ?? (hip ? starLabel(hip) : 'Gaia DR3 ' + id);
  }
  row(id: string) {
    if (!/^\d{1,19}$/.test(id)) return undefined;
    const key = BigInt(id),
      hi = Number(key >> 32n),
      lo = Number(key & 0xffffffffn);
    for (let row = 0, offset = 8; row < this.count; row++, offset += stride) {
      if (this.data.getUint32(offset, true) === lo && this.data.getUint32(offset + 4, true) === hi)
        return row;
    }
    return undefined;
  }
  position(row: number, day: number): Vec3 {
    const offset = 8 + row * stride,
      seconds = (planetariumUtcMs(day) - j2016) / 1000;
    const drift = seconds / (20 * 3.085677581491367e13);
    const component = (c: number) =>
      this.data.getFloat32(offset + 8 + 4 * c, true) + drift * this.data.getInt16(offset + 20 + 2 * c, true);
    return [component(0), component(1), component(2)];
  }
  magnitude(row: number) {
    return this.data.getInt16(8 + row * stride + 26, true) * 0.01;
  }
  colour(row: number) {
    const v = this.data.getInt16(8 + row * stride + 28, true);
    return v === -32768 ? null : v * 0.001;
  }
  visualMagnitude(row: number) {
    const c = this.colour(row),
      g = this.magnitude(row);
    // Riello et al. (2021), tables C.1–2. Keep measured G outside the calibration.
    return c !== null && c > -0.5 && c < 5 ? g - (-0.02704 + c * (0.01424 + c * (-0.2156 + 0.01426 * c))) : g;
  }
  error(row: number) {
    return this.data.getUint16(8 + row * stride + 30, true) * 0.00001;
  }
  within(pc: number) {
    let lo = 0,
      hi = this.count;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1,
        offset = 8 + mid * stride;
      const d = Math.hypot(
        this.data.getFloat32(offset + 8, true),
        this.data.getFloat32(offset + 12, true),
        this.data.getFloat32(offset + 16, true),
      );
      if (d <= pc + 0.00001) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }
  search(input: string) {
    const q = input.normalize('NFD').replace(/\p{M}/gu, '').trim().toLowerCase();
    if (!q) return [0, 1, 2].filter((i) => i < this.count);
    const numeric = /^(?:gaia\s*(?:dr3)?\s*[- ]?)?(\d+)$/.exec(q);
    if (numeric) {
      const i = this.row(numeric[1]);
      return i === undefined ? [] : [i];
    }
    if (!this.namedRows) {
      this.namedRows = [];
      for (let row = 0; row < this.count; row++) {
        const hip = this.hip(row),
          alias = aliases[this.id(row)];
        if (hip || alias) {
          const name = (alias ?? '') + ' ' + (hip ? starLabel(hip) + ' HIP ' + hip : '');
          this.namedRows.push({ row, text: name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase() });
        }
      }
    }
    return this.namedRows
      .filter((s) => s.text.includes(q))
      .slice(0, 12)
      .map((s) => s.row);
  }
}
let loading: Promise<GaiaNeighbours> | undefined;
export function loadGaiaNeighbours() {
  return (loading ??= flightAsset(gaiaFile)
    .then((bytes) => new GaiaNeighbours(new DataView(bytes)))
    .catch((error) => {
      loading = undefined;
      throw error;
    }));
}
export interface GaiaSelection {
  catalogue: GaiaNeighbours;
  row: number;
}
export function gaiaWaypoint({ catalogue, row }: GaiaSelection, day: number) {
  return {
    id: ('gaia-' + catalogue.id(row)) as GaiaId,
    name: catalogue.label(row),
    position: scale3(catalogue.position(row, day), lyPerPc * auPerLightYear),
    radius: 0,
    solid: false,
    standOff: 0.1 * auPerLightYear,
  };
}
export function gaiaLight({ catalogue, row }: GaiaSelection, day: number, hipRows: number) {
  const p = catalogue.position(row, day),
    pc = Math.hypot(...p),
    colour = catalogue.colour(row);
  return {
    hip: catalogue.hip(row),
    row: row + hipRows,
    direction: scale3(p, 1 / pc),
    inverseDistanceLy: 1 / (pc * lyPerPc),
    flux: atlasApparentFlux(catalogue.visualMagnitude(row)),
    color: atlasStarColor(colour === null ? null : colour * 0.65),
  };
}
// Keep original HIP row numbers for saved targets. A Gaia match replaces a HIP
// light once, and the existing close-up stellar models retain their own geometry.
export function gaiaFlightSky(catalogue: GaiaNeighbours, hip: ArrayBuffer | null, day: number) {
  const hipRows = hip ? new DataView(hip).getUint32(4, true) : 0;
  const headerSize = 8 + hipRows * 20;
  const bytes = new ArrayBuffer(headerSize + catalogue.count * 20);
  if (hip) new Uint8Array(bytes).set(new Uint8Array(hip));
  const out = new DataView(bytes),
    replacedBright = new Set<number>();
  out.setUint32(0, 0x48495031);
  out.setUint32(4, hipRows + catalogue.count, true);
  for (let row = 0; row < catalogue.count; row++) {
    const offset = headerSize + row * 20,
      cross = catalogue.hip(row);
    if (gaiaModel(catalogue.id(row), cross)) {
      out.setInt16(offset + 16, 32767, true);
      continue;
    }
    if (cross) {
      const index = hipparcosRow(cross);
      if (index >= 0 && index < hipRows) out.setInt16(8 + 20 * index + 16, 32767, true);
      else if (index < 0) replacedBright.add(cross);
    }
    const p = catalogue.position(row, day),
      dist = Math.hypot(...p),
      colour = catalogue.colour(row);
    for (let c = 0; c < 3; c++) out.setFloat32(offset + 4 * c, p[c] / dist, true);
    out.setFloat32(offset + 12, 1 / (dist * lyPerPc), true);
    out.setInt16(offset + 16, Math.round(100 * catalogue.visualMagnitude(row)), true);
    out.setInt16(offset + 18, colour === null ? -32768 : Math.round(colour * 650), true);
  }
  return { bytes, hipRows, replacedBright };
}
