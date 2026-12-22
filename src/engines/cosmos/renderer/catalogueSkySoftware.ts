import { belowCatalogueThreshold } from './catalogueVisibility';
// Project the same HIP1 rows as WebGL. Accumulate subpixel point sources in one
// image so the software path does not issue a canvas draw call per visible star.
import { dustEye, extinctionRGB, starDustGain, type DustMap } from './localDust';
import { atlasStarColor } from '../galaxies/atlas-stars';
import { catalogueMagnitude, angularSkyWeight } from './flightPhotometry';
import { auPerLightYear, type FlightCamera } from './planetFlight';

export function softwareCatalogueSky(canvas: HTMLCanvasElement, bytes: ArrayBuffer) {
  const context = canvas.getContext('2d');
  if (!context) return null;
  const data = new DataView(bytes);
  const count = data.getUint32(4, true);
  const stars = new Float32Array(bytes, 8);
  const flux = new Float32Array(count);
  const colours = new Uint8ClampedArray(count * 3);
  for (let row = 0; row < count; row++) {
    const i = 8 + row * 20;
    flux[row] = 10 ** (-0.004 * data.getInt16(i + 16, true));
    const bv = data.getInt16(i + 18, true);
    const tint = atlasStarColor(bv === -32768 ? null : bv * 0.001);
    for (let c = 0; c < 3; c++) colours[row * 3 + c] = 235 * tint[c];
  }
  let frame: ImageData | undefined;
  let cleared = false;
  return {
    draw(
      camera: FlightCamera,
      w: number,
      h: number,
      exposure: boolean | number,
      selectedRow = -1,
      dust?: DustMap,
      modelRow = -1,
    ) {
      const ratio = Math.min(1, Math.sqrt(750_000 / (w * h)));
      const width = Math.max(1, Math.round(w * ratio)),
        height = Math.max(1, Math.round(h * ratio));
      if (!frame || frame.width !== width || frame.height !== height) {
        canvas.width = width;
        canvas.height = height;
        frame = context.createImageData(width, height);
        cleared = false;
      }
      const pixels = frame.data,
        eye = camera.eye.map((v) => v / auPerLightYear);
      const observer = dustEye(camera.eye),
        useDust = !!dust && dust.solarTau.length === count && Math.hypot(...observer) > 0.025;
      const range = Math.hypot(...eye);
      if (belowCatalogueThreshold(bytes, range, catalogueMagnitude(exposure), useDust)) {
        if (!cleared) {
          pixels.fill(0);
          context.putImageData(frame, 0, 0);
          canvas.dataset.extinction = 'inactive';
          canvas.dataset.stars = String(count);
          cleared = true;
        }
        return;
      }
      if (!cleared) pixels.fill(0);
      cleared = false;
      const fade = angularSkyWeight(range);
      const { right, up, front } = camera;
      const limitingFlux = 10 ** (-0.4 * catalogueMagnitude(exposure)),
        cutoff = limitingFlux * 10 ** -0.6;
      for (let row = 0; row < count; row++) {
        const i = row * 5,
          k = stars[i + 3];
        if (row === selectedRow || row === modelRow || (!k && !fade)) continue;
        const x = stars[i] - eye[0] * k,
          y = stars[i + 1] - eye[1] * k,
          z = stars[i + 2] - eye[2] * k;
        const depth = -(x * front[0] + y * front[1] + z * front[2]);
        if (depth <= 0) continue;
        let observed = flux[row] / Math.max(1e-12, x * x + y * y + z * z);
        const solar = useDust && k ? dust!.solarTau[row] * 0.001 : 0;
        if (observed * Math.exp(solar * extinctionRGB[1]) <= cutoff) continue;
        const px =
          ((camera.cx + (camera.focal * (x * right[0] + y * right[1] + z * right[2])) / depth) * width) / w;
        const py =
          ((camera.cy - (camera.focal * (x * up[0] + y * up[1] + z * up[2])) / depth) * height) / h;
        if (px < 0 || py < 0 || px >= width || py >= height) continue;
        const gain =
          useDust && k
            ? starDustGain(dust!, observer, [stars[i], stars[i + 1], stars[i + 2]], k, solar)
            : 1;
        observed *= gain ** extinctionRGB[1];
        if (observed <= cutoff) continue;
        const light = Math.sqrt(observed / limitingFlux),
          taper = Math.min(1, (observed - cutoff) / (limitingFlux - cutoff));
        const alpha = 255 * Math.min(1, 0.18 * light) * taper * (k ? 1 : fade),
          size = ratio * Math.min(9, 1.5 + 0.32 * light);
        const radius = Math.max(0.95, size * 0.5),
          ci = row * 3;
        const red = colours[ci] * gain ** (0.5 * (extinctionRGB[0] - extinctionRGB[1])),
          blue = colours[ci + 2] * gain ** (0.5 * (extinctionRGB[2] - extinctionRGB[1]));
        for (
          let sy = Math.max(0, Math.ceil(py - radius - 0.5));
          sy <= Math.min(height - 1, Math.floor(py + radius - 0.5));
          sy++
        )
          for (
            let sx = Math.max(0, Math.ceil(px - radius - 0.5));
            sx <= Math.min(width - 1, Math.floor(px + radius - 0.5));
            sx++
          ) {
            const r2 = ((sx + 0.5 - px) ** 2 + (sy + 0.5 - py) ** 2) / radius ** 2;
            if (r2 >= 1) continue;
            const a = Math.round(alpha * Math.exp(-3.5 * r2));
            const at = (sy * width + sx) * 4;
            if (a <= pixels[at + 3]) continue;
            pixels[at] = red;
            pixels[at + 1] = colours[ci + 1];
            pixels[at + 2] = blue;
            pixels[at + 3] = a;
          }
      }
      context.putImageData(frame, 0, 0);
      canvas.dataset.extinction = useDust ? 'active' : 'inactive';
      canvas.dataset.stars = String(count);
    },
    dispose() {
      frame = undefined;
    },
  };
}
