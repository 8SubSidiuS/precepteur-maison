import provinces from './triton-ice.json';
import { noise } from './terrainNoise';

// Broad colour provinces from Voyager; local grains and light live in body space.
export function tritonIce(width: number, height: number) {
  const { width: w, height: h } = provinces;
  const data = Uint8Array.from(atob(provinces.colour), (c) => c.charCodeAt(0));
  const rgb = new Uint8ClampedArray(width * height * 3);
  for (let y = 0; y < height; y++) {
    const v = (y + 0.5) / height,
      lat = (0.5 - v) * Math.PI;
    const sy = Math.max(0, Math.min(h - 1, v * h - 0.5)),
      iy = Math.floor(sy),
      b = sy - iy;
    for (let x = 0; x < width; x++) {
      const u = (x + 0.5) / width,
        lon = (u - 0.5) * 2 * Math.PI;
      const sx = u * w - 0.5,
        ix = Math.floor(sx),
        a = sx - ix;
      const dx = Math.cos(lon) * Math.cos(lat),
        dy = Math.sin(lon) * Math.cos(lat),
        dz = Math.sin(lat);
      const mottling = 1 + 0.055 * (noise(71 * dx, 71 * dy, 71 * dz) - 0.5);
      const west = (ix + w) % w,
        east = (ix + w + 1) % w;
      const row = 3 * iy * w,
        next = 3 * Math.min(h - 1, iy + 1) * w;
      for (let ch = 0; ch < 3; ch++) {
        const top = (1 - a) * data[row + 3 * west + ch] + a * data[row + 3 * east + ch];
        const bottom = (1 - a) * data[next + 3 * west + ch] + a * data[next + 3 * east + ch];
        rgb[3 * (y * width + x) + ch] = mottling * ((1 - b) * top + b * bottom);
      }
    }
  }
  return rgb;
}
