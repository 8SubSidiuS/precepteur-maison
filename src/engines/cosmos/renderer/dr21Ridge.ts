import crests from './dr21-crests.json';
import { LIGHT_YEAR_METERS, PARSEC_METERS, DEG_TO_RAD } from '../physics/constants';

// Hennemann et al. 2012, Figs. 1b and 3a: east and north offsets from the
// DR21A maser in arcminutes. Table 1 gives widths at 1.4 kpc and mean
// background-subtracted H2 crest columns in units of 10^22 molecules / cm².
// Keep angular sizes when placing that map at the catalogue parallax distance.
export const dr21SiteRadiusLy = 30;
const arcmin = DEG_TO_RAD / 60;
export const dr21CloudFraction = 0.92;
export const dr21ParallaxMas = 0.666;
const radiusMeters = dr21SiteRadiusLy * dr21CloudFraction * LIGHT_YEAR_METERS;
const distanceMeters = (1000 / dr21ParallaxMas) * PARSEC_METERS;
export const dr21RadiusArcmin = Math.atan(radiusMeters / distanceMeters) / arcmin;
const pcPerArcmin = 1400 * Math.tan(arcmin);
// Fig. 3a. Median log10 N(H2) [cm^-2] on the ridge in half-arcminute
// declination bins from -7' to +2.5'. Interpolate over two saturated bins;
// their true peaks are unknown. Use only relative contrast along the crest.
const ridgeLogColumn = [
  23.26, 23.49, 23.51, (23.51 + 23.40) / 2, 23.40, 23.13, 23.04, 23.32, 23.74,
  (23.74 + 23.76) / 2, 23.76, 23.82, 23.72, 23.56, 23.77, 23.69, 23.69, 23.40, 23.24, 23.06,
];
function ridgeContrast(northArcmin: number) {
  const s = Math.max(0, Math.min(ridgeLogColumn.length - 1, 2 * (northArcmin + 7)));
  const i = Math.min(ridgeLogColumn.length - 2, Math.floor(s));
  const logN = ridgeLogColumn[i] + (s - i) * (ridgeLogColumn[i + 1] - ridgeLogColumn[i]);
  return Math.sqrt(10 ** (logN - 23.62));
}
const projectionSize = 193;
type Traces = { core: Float32Array; envelope: Float32Array };
let projected: Traces | undefined;

/** Rasterize the measured centre lines once in their tangent plane. A narrow
 * Gaussian core and broader wings approximate the projected dust distribution.
 * The display compresses the large range in crest column density. */
function projectedCrests() {
  if (projected) return projected;
  const count = projectionSize ** 2;
  const core = new Float32Array(count), envelope = new Float32Array(count);
  const step = 2 * dr21RadiusArcmin / (projectionSize - 1);
  for (const { name, widthPc, column, crest } of crests) {
    const fwhm = widthPc / pcPerArcmin;
    const weight = Math.log1p(column) / Math.log1p(41.6);
    for (let s = 1; s < crest.length; s++) {
      const [x, y] = crest[s - 1], [endX, endY] = crest[s];
      const dx = endX - x, dy = endY - y, length2 = dx * dx + dy * dy;
      const reach = 4 * fwhm;
      const lower = (a: number) => Math.max(0, Math.floor((a - reach + dr21RadiusArcmin) / step));
      const upper = (a: number) => Math.min(projectionSize - 1, Math.ceil((a + reach + dr21RadiusArcmin) / step));
      const left = lower(Math.min(x, endX)), right = upper(Math.max(x, endX));
      const top = upper(Math.max(y, endY));
      for (let j = lower(Math.min(y, endY)); j <= top; j++) {
        const strength = name === 'ridge' ? weight * ridgeContrast(j * step - dr21RadiusArcmin) : weight;
        for (let i = left; i <= right; i++) {
          const ex = i * step - dr21RadiusArcmin - x, ny = j * step - dr21RadiusArcmin - y;
          const t = Math.max(0, Math.min(1, (ex * dx + ny * dy) / length2));
          const d2 = ((ex - t * dx) ** 2 + (ny - t * dy) ** 2) / (fwhm * fwhm);
          const k = j * projectionSize + i;
          core[k] = Math.max(core[k], strength * Math.exp(-4 * Math.LN2 * d2));
          envelope[k] = Math.max(envelope[k], strength * Math.exp(-0.38 * d2));
        }
      }
    }
  }
  return (projected = { core, envelope });
}

/** Projected dust profile at sky coordinates in units of the volume radius. */
export function dr21Profile(east: number, north: number, out: Float32Array) {
  const { core, envelope } = projectedCrests();
  const pixel = (v: number) => Math.max(0, Math.min(projectionSize - 1, (v + 1) * (projectionSize - 1) / 2));
  const x = pixel(east), y = pixel(north);
  const i = Math.min(projectionSize - 2, Math.floor(x)), j = Math.min(projectionSize - 2, Math.floor(y));
  const fx = x - i, fy = y - j, k = j * projectionSize + i;
  const read = (field: Float32Array) => (1 - fy) * ((1 - fx) * field[k] + fx * field[k + 1]) +
    fy * ((1 - fx) * field[k + projectionSize] + fx * field[k + projectionSize + 1]);
  out[0] = read(core);
  out[1] = read(envelope);
}
