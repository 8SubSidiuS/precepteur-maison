export const noiseLattice = new Float32Array(32768);
let seed = 718163;
for (let i = 0; i < noiseLattice.length; i++) {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  noiseLattice[i] = seed / 4294967296;
}
export function noise(x: number, y: number, z: number) {
  const ix = Math.floor(x),
    iy = Math.floor(y),
    iz = Math.floor(z);
  const fade = (v: number) => v * v * (3 - 2 * v);
  const a = fade(x - ix),
    b = fade(y - iy),
    c = fade(z - iz);
  const idx = ix + 157 * iy + 3251 * iz;
  const row = (k: number) => noiseLattice[k & 32767] * (1 - a) + noiseLattice[(k + 1) & 32767] * a;
  return (
    ((1 - b) * row(idx) + b * row(idx + 157)) * (1 - c) + ((1 - b) * row(idx + 3251) + b * row(idx + 3408)) * c
  );
}
export function terrain(x: number, y: number, z: number) {
  return (
    noise(x, y, z) * 0.53 +
    noise(x * 2.1, y * 2.1, z * 2.1) * 0.27 +
    noise(x * 4.4, y * 4.4, z * 4.4) * 0.14 +
    noise(x * 9, y * 9, z * 9) * 0.06
  );
}
