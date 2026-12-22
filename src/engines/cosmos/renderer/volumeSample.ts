const clamp = (v: number) => Math.min(1, Math.max(0, v));
/** Trilinear sampling of an interleaved RGB field on [-1, 1]. */
export function sampleVolume(
  data: Uint8Array,
  x: number,
  y: number,
  z: number,
  out: Float32Array,
  side = 64,
  height = side,
  depth = side,
) {
  const n = side - 1;
  const X = clamp(x * 0.5 + 0.5) * n,
    Y = clamp(y * 0.5 + 0.5) * (height - 1),
    Z = clamp(z * 0.5 + 0.5) * (depth - 1);
  const ix = Math.min(n - 1, Math.floor(X)),
    iy = Math.min(height - 2, Math.floor(Y)),
    iz = Math.min(depth - 2, Math.floor(Z));
  const a = X - ix,
    b = Y - iy,
    c = Z - iz,
    p = ((iz * height + iy) * side + ix) * 3,
    s = 3 * side,
    h = s * height;
  const w00 = (1 - a) * (1 - b),
    w10 = a * (1 - b),
    w01 = (1 - a) * b,
    w11 = a * b;
  for (let i = 0; i < 3; i++) {
    const j = p + i,
      k = j + h;
    out[i] =
      ((1 - c) * (w00 * data[j] + w10 * data[j + 3] + w01 * data[j + s] + w11 * data[j + s + 3]) +
        c * (w00 * data[k] + w10 * data[k + 3] + w01 * data[k + s] + w11 * data[k + s + 3])) /
      255;
  }
}
