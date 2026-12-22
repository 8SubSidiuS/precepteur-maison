import { airglowProfile } from './earthAirglow';
import { CLOUD_CEILING_KM } from './earthClouds';
import {
  ATMOSPHERE_KM,
  atmosphereLayer,
  rayleighPhase,
  secondScatter,
  scatter,
  scatteringPath,
  skylightSampler,
  solarBeam,
  transmit,
} from './earthAtmosphere';
export { ATMOSPHERE_KM, RADIUS_KM, molecularColumn } from './earthAtmosphere';
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

export function waterReflectance(muSun: number, muView: number, viewSunDot: number) {
  if (muSun <= 0 || muView <= 0 || viewSunDot <= -0.999999) return 0;
  const vh = Math.sqrt((1 + viewSunDot) / 2);
  const nh = clamp((muSun + muView) / (2 * vh), 0, 1);
  // GGX microfacets, Smith masking and Schlick Fresnel for the air–water interface.
  const a2 = 0.16 ** 2;
  const f0 = ((1.333 - 1) / (1.333 + 1)) ** 2;
  const fresnel = f0 + (1 - f0) * (1 - vh) ** 5;
  const distribution = a2 / (1 + nh * nh * (a2 - 1)) ** 2;
  const smith = (mu: number) => (2 * mu) / (mu + Math.sqrt(a2 + (1 - a2) * mu * mu));
  // Divided by the Lambert reference 1/pi; the pi in GGX cancels.
  return (distribution * fresnel * smith(muView) * smith(muSun)) / (4 * muView);
}

export const OPTICS_WIDTH = 192;
export const OPTICS_ROWS = 80;
export const OUTER_ROWS = 29;
export const PHASE_SLICES = 9;
export const AIR_PLANE = 5;
export const AIRGLOW_ROW = OPTICS_ROWS * (AIR_PLANE + 2 * PHASE_SLICES);
export const OPTICS_HEIGHT = AIRGLOW_ROW + 2;

// Give the narrow twilight band more samples without increasing texture bandwidth.
export function solarTexturePosition(mu: number) {
  return 0.5 + 0.5 * Math.sign(mu) * Math.sqrt(Math.min(1, Math.abs(mu)));
}

// Surface rows use the cosine of the view zenith. The following rows describe
// rays missing the solid Earth, starting at a tangent altitude of zero.
function rayAtRow(row: number) {
  const surfaceRows = OPTICS_ROWS - OUTER_ROWS;
  if (row < surfaceRows) return { mu: row / (surfaceRows - 1), height: 0, exterior: false };
  return { mu: 0, height: ((row - surfaceRows) / (OUTER_ROWS - 1)) ** 2 * ATMOSPHERE_KM, exterior: true };
}

let table: Uint8Array<ArrayBuffer> | undefined;
/** Shared linear-radiance atlas, square-root encoded to retain low-light gradients.
 * Ground direct/diffuse light, view transmission and altitude-resolved cloud beam/skylight precede the
 * air radiance / aerosol path pairs. The narrow aerosol phase lobe is evaluated at the actual angle. */
export function earthOpticsTable() {
  if (table) return table;
  const data = new Uint8Array(OPTICS_WIDTH * OPTICS_HEIGHT * 4);
  const ground = atmosphereLayer(0);
  const groundSky = skylightSampler(0);
  const skyLevels = Array.from({ length: 5 }, (_, i) => skylightSampler((i * CLOUD_CEILING_KM) / 4));
  const columns = Array.from({ length: OPTICS_WIDTH }, (_, x) => {
    const u = (2 * x) / (OPTICS_WIDTH - 1) - 1,
      mu = u * Math.abs(u);
    const direct = new Float64Array(3),
      groundMu = solarBeam(ground, mu, direct);
    return { mu, groundMu, direct, indirect: groundSky(mu), sky: skyLevels.map((sample) => sample(mu)) };
  });
  const groundEye = new Float64Array(3),
    cloudDirect = new Float64Array(3);
  const sum = new Float64Array(6),
    beam = new Float64Array(3);
  const planeSize = OPTICS_ROWS * OPTICS_WIDTH * 4;
  function set(pixel: number, plane: number, c: number, value: number) {
    data[plane * planeSize + pixel + c] = Math.round(255 * Math.sqrt(clamp(value, 0, 1)));
  }
  for (let y = 0; y < OPTICS_ROWS; y++) {
    const { mu: view, height, exterior } = rayAtRow(y);
    const path = scatteringPath(height, view, true, exterior);
    transmit(ground, view, groundEye);
    // Cloud planes use altitude, independently of the surface/limb view rows.
    const level = (y / (OPTICS_ROWS - 1)) * 4,
      j = Math.min(3, Math.floor(level));
    const cloudLayer = atmosphereLayer((level * CLOUD_CEILING_KM) / 4);
    for (let x = 0; x < OPTICS_WIDTH; x++) {
      const { mu, groundMu, direct, indirect, sky } = columns[x];
      solarBeam(cloudLayer, mu, cloudDirect);
      const pixel = 4 * (y * OPTICS_WIDTH + x);
      for (let c = 0; c < 3; c++) {
        set(pixel, 0, c, direct[c] * Math.max(0, groundMu) * groundEye[c]);
        set(pixel, 1, c, cloudDirect[c]);
        set(pixel, 2, c, indirect[c] * groundEye[c]);
        set(pixel, 3, c, groundEye[c]);
        set(pixel, 4, c, sky[j][c] + (level - j) * (sky[j + 1][c] - sky[j][c]));
      }
      for (let slice = 0; slice < PHASE_SLICES; slice++) {
        const raySunDot = (2 * slice) / (PHASE_SLICES - 1) - 1;
        scatter(path, mu, raySunDot, sum, beam);
        secondScatter(path, mu, raySunDot, beam);
        const molecularPhase = rayleighPhase(raySunDot);
        for (let c = 0; c < 3; c++) {
          set(pixel, AIR_PLANE + 2 * slice, c, sum[c] * molecularPhase + beam[c]);
          set(pixel, AIR_PLANE + 2 * slice + 1, c, sum[c + 3]);
        }
      }
    }
  }
  for(let row=0;row<2;row++)for(let x=0;x<OPTICS_WIDTH;x++){
    const light=airglowProfile(x/(OPTICS_WIDTH-1),row===1);
    const i=4*((AIRGLOW_ROW+row)*OPTICS_WIDTH+x);
    for(let c=0;c<3;c++)data[i+c]=Math.round(255*Math.sqrt(light[c]));
  }
  table = data;
  return data;
}
