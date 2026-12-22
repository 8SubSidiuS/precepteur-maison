import {s2Temperature,s2RadiusSolar} from '../physics/s2';
import { proximaHost,proximaRadiusSolar,proximaTemperature } from '../physics/proxima';
import { stellarNeighbours, type StarStop } from '../physics/stellarNeighbours';
import { hostId, trappistHost } from '../physics/trappist';
import { noise } from './terrainNoise';
import type { DiscRequest } from './flightDisc';

// Planck radiance integrated against the CIE 1931 observer, then converted
// from XYZ to display sRGB. The absolute exposure is set separately. Gaussian
// fits from Wyman et al., https://jcgt.org/published/0002/02/01/ (equation 4).
const colours = new Map<number, number[]>();
export function stellarColour(kelvin: number) {
  const cached = colours.get(kelvin);
  if (cached) return cached;
  let x = 0,
    y = 0,
    z = 0;
  for (let nm = 380; nm <= 780; nm += 5) {
    const lobe = (peak: number, left: number, right: number) => {
      const d = (nm - peak) * (nm < peak ? left : right);
      return Math.exp(-0.5 * d * d);
    };
    const radiance = (550 / nm) ** 5 / Math.expm1(1.438776877e7 / (nm * kelvin));
    x +=
      radiance *
      (1.056 * lobe(599.8, 0.0264, 0.0323) +
        0.362 * lobe(442, 0.0624, 0.0374) -
        0.065 * lobe(501.1, 0.049, 0.0382));
    y += radiance * (0.821 * lobe(568.8, 0.0213, 0.0247) + 0.286 * lobe(530.9, 0.0613, 0.0322));
    z += radiance * (1.217 * lobe(437, 0.0845, 0.0278) + 0.681 * lobe(459, 0.0385, 0.0725));
  }
  const rgb = [
    3.2406 * x - 1.5372 * y - 0.4986 * z,
    -0.9689 * x + 1.8758 * y + 0.0415 * z,
    0.0557 * x - 0.204 * y + 1.057 * z,
  ];
  const peak = Math.max(...rgb);
  const colour = rgb.map((linear) => {
    const c = Math.max(0, linear / peak);
    return c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055;
  });
  colours.set(kelvin, colour);
  return colour;
}

// Illustrative active belts on the two solar-type stars. The darker cores
// and wider penumbrae sit on the sphere, so they foreshorten at the limb.
function activeLight(x: number, y: number, z: number, kDwarf: boolean, cell: number, mu: number) {
  const longitude = Math.atan2(y, x) + (kDwarf ? 1.8 : 0);
  const latitude = Math.asin(Math.max(-1, Math.min(1, z)));
  const belt = 0.36 * Math.sin(longitude * 2 + 0.8);
  const along = Math.sin(2.5 * (longitude + Math.PI)) ** 2;
  const d = (along * 0.15 + (latitude - belt) ** 2) / (kDwarf ? 0.004 : 0.0011);
  if (d > 4) return 1;
  const core = Math.exp(-3.6 * d),
    penumbra = Math.exp(-d);
  return 1 - 0.49 * core - 0.31 * penumbra + 0.13 * (1 - mu) * Math.exp(-1.7 * (d - 1.8) ** 2) * (0.4 + cell);
}

export const stellarExtent = 1.32;
export function paintStellarDisc(
  id: StarStop | typeof hostId | typeof proximaHost | 's2',
  { size, front, right, up, distanceRadii = Infinity }: DiscRequest,
) {
  const { radiusSolar, temperatureK, hip } =
    id === hostId
      ? { radiusSolar: trappistHost.st_rad, temperatureK: trappistHost.st_teff, hip: 0 }
      : id==='s2'?{radiusSolar:s2RadiusSolar,temperatureK:s2Temperature,hip:0}:id===proximaHost?{radiusSolar:proximaRadiusSolar,temperatureK:proximaTemperature,hip:0}:stellarNeighbours[id];
  const colour = stellarColour(temperatureK),
    bStarLinear = id === 's2' ? colour.map(channel => channel ** 2.2) : null,
    pixels = new Uint8ClampedArray(size * size * 4);
  const inv = 1 / distanceRadii;
  const scale = 1 / Math.sqrt(1 - inv * inv),
    pitch = (2 * stellarExtent) / size;
  // Convective cells on a giant occupy a larger fraction of its visible disk.
  const grain = radiusSolar > 10 ? 17 : 65;
  for (let row = 0; row < size; row++) {
    const v = stellarExtent - (row + 0.5) * pitch;
    for (let col = 0; col < size; col++) {
      const u = (col + 0.5) * pitch - stellarExtent,
        r2 = u * u + v * v;
      if (r2 > stellarExtent * stellarExtent) continue;
      const i = (row * size + col) * 4,
        r = Math.sqrt(r2);
      let radiance = 1,
        alpha = 1;
      if (r2 < 1) {
        // Intersect the perspective ray with a unit photosphere.
        const plane2 = r2 * scale * scale;
        const z = (plane2 * inv + Math.sqrt(Math.max(0, 1 - r2))) / (1 + plane2 * inv * inv);
        const across = scale * (1 - z * inv);
        const x = across * u,
          y = across * v;
        const nx = x * right[0] + y * up[0] + z * front[0],
          ny = x * right[1] + y * up[1] + z * front[1],
          nz = x * right[2] + y * up[2] + z * front[2];
        const mu = Math.sqrt(1 - r2) / Math.sqrt(1 + plane2 * inv * inv);
        let surface = 1;
        if (id !== 'sirius-b') {
          const gx = grain * nx + ((hip ?? 0) % 29),
            gy = grain * ny,
            gz = grain * nz;
          const cells = noise(gx, gy, gz),
            detail = noise(gx * 3, gy * 3, gz * 3);
          const lane = Math.exp(-80 * (cells - 0.4) ** 2);
          surface = 0.84 + 0.3 * cells + 0.12 * (detail - 0.5) - 0.15 * lane;
          if(id===proximaHost){
            const lng=Math.atan2(ny,nx),lat=Math.asin(Math.max(-1,Math.min(1,nz)));
            const along=Math.sin(1.5*lng+.6*Math.sin(2*lat));
            const across=lat-.46*Math.sin(2*lng+.65);
            const field=(along*along*.18+across*across)/.021;
            surface*=1-.52*Math.exp(-3.4*field)-.25*Math.exp(-field);
          }
          if(id==='s2') surface=.98+.02*Math.sin(4*Math.atan2(ny,nx)+2*Math.sin(3*Math.asin(Math.max(-1,Math.min(1,nz)))))+.04*(cells-.5);
          if (id === 'sirius-a') surface = 1 + 0.18 * (surface - 1);
          if (id === 'alpha-centauri-a' || id === 'alpha-centauri-b')
            surface *= activeLight(nx, ny, nz, id === 'alpha-centauri-b', detail, mu);
        }
        radiance = (0.39 + 0.61 * mu) * surface;
        if(!bStarLinear)radiance = Math.pow(radiance, 1 / 2.2);
      } else {
        alpha = (bStarLinear ? 0.48 * Math.exp(-17 * (r - 1)) : 0.38 * Math.exp(-27 * (r - 1))) * Math.max(0, 1 - (r - 1) / (stellarExtent - 1));
      }
      for (let ch = 0; ch < 3; ch++) {
        pixels[i+ch] = 255 * (bStarLinear ? (-Math.expm1(-2.7*bStarLinear[ch]*radiance))**(1/2.2) : colour[ch]*radiance);
      }
      pixels[i + 3] = 255 * alpha;
    }
  }
  return pixels;
}
