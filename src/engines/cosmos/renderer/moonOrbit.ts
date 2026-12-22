import { AU_METERS } from '../physics/constants';
import { scale3 } from '../physics/ephemeris';
import { equatorialToEcliptic } from '../physics/frames';

export function orbitReader(grid: {
  firstTdb: number;
  samplesPerDay: number;
  xyzMetres: string;
  encoding?: string;
}) {
  let vectors: DataView | undefined;
  const stride = grid.encoding === 'float64le' ? 8 : 4;
  return (tdb: number) => {
    vectors ??= new DataView(Uint8Array.from(atob(grid.xyzMetres), (c) => c.charCodeAt(0)).buffer);
    const phase = (tdb - grid.firstTdb) * grid.samplesPerDay;
    const start = Math.floor(phase) - 3;
    if (start < 0 || 3 * stride * (start + 8) > vectors.byteLength)
      throw new RangeError('Date hors de la grille du satellite');
    const p: [number, number, number] = [0, 0, 0];
    // Centred seventh-degree Lagrange interpolation of the Horizons samples.
    for (let i = 0; i < 8; i++) {
      let weight = 1;
      for (let j = 0; j < 8; j++) if (i !== j) weight *= (phase - start - j) / (i - j);
      for (let k = 0; k < 3; k++) {
        const offset = stride * (3 * (start + i) + k);
        p[k] += weight * (stride === 8 ? vectors.getFloat64(offset, true) : vectors.getInt32(offset, true));
      }
    }
    return scale3(equatorialToEcliptic(p), 1 / AU_METERS);
  };
}
