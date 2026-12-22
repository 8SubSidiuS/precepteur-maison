import { normalize3 } from '../physics/ephemeris';
import { paintGalacticSky, type GalaxyView } from './galaxySky';
import { dustEye, galacticVector, traceDust, type DustMap } from './localDust';
import { acceleratedGalaxy } from './galaxyGpu';
import { acceleratedDust } from './localDustGpu';
import type { FlightFrame, FlightRaster } from './flightRaster';

function resize(view: GalaxyView, limit: number) {
  const scale = Math.min(1, limit / view.width, limit / view.height);
  return {
    ...view,
    width: Math.max(1, Math.round(view.width * scale)),
    height: Math.max(1, Math.round(view.height * scale)),
    cx: view.cx * scale,
    cy: view.cy * scale,
    focal: view.focal * scale,
    pixelRatio: (view.pixelRatio ?? 1) * scale,
  };
}
export function renderDustSky(view: Extract<FlightRaster, GalaxyView>, map: DustMap, gpu: boolean): FlightFrame {
  const moving = !view.observing;
  const column = view.dustMode === 'column';
  if (gpu) {
    const target = resize(view, moving ? 320 : view.observing === 'milky-way' ? 1024 : 760);
    const frame = column ? acceleratedDust(target, map) : acceleratedGalaxy({ ...target, medium: map });
    if (frame)
      return {
        width: target.width,
        height: target.height,
        ...(frame instanceof ArrayBuffer ? { buffer: frame } : { bitmap: frame }),
        backend: 'webgl2',
      };
  }
  const s = resize(view, moving ? 96 : 210);
  if (!column) {
    const pixels = paintGalacticSky({ ...s, medium: map });
    return { width: s.width, height: s.height, buffer: pixels.buffer, backend: 'software' };
  }
  const pixels = new Uint8ClampedArray(s.width * s.height * 4);
  const eye = dustEye(view.eye),
    f = galacticVector(view.front),
    r = galacticVector(view.right),
    u = galacticVector(view.up);
  for (let y = 0; y < s.height; y++)
    for (let x = 0; x < s.width; x++) {
      const a = (x + 0.5 - s.cx) / s.focal,
        b = (s.cy - y - 0.5) / s.focal;
      const dir = normalize3([
        a * r[0] + b * u[0] - f[0],
        a * r[1] + b * u[1] - f[1],
        a * r[2] + b * u[2] - f[2],
      ]);
      const d = traceDust(map, eye, dir, view.dustDepth ?? 1500, false),
        i = 4 * (x + y * s.width);
      const v = Math.sqrt(1 - Math.exp(-d.tau));
      pixels[i] = 255 * (0.012 + 0.94 * v);
      pixels[i + 1] = 255 * (0.018 + 0.67 * v);
      pixels[i + 2] = 255 * (0.029 + 0.38 * v);
      pixels[i + 3] = 255;
    }
  return { width: s.width, height: s.height, buffer: pixels.buffer as ArrayBuffer, backend: 'software' };
}
