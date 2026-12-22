// A conservative magnitude bound for the whole catalogue. Near the Sun,
// daylight exposure often hides even its brightest member. Each sightline
// is u - eye * parallax, hence |sight| >= min |u| - |eye| * max |parallax|.
// Use the stored vectors, including their rounding, and leave an extra margin
// for the vertex shader. Dust correction can brighten sources, so bypass it.
type Bounds = { magnitude: number; length: number; parallax: number };
const bounds = new WeakMap<ArrayBuffer, Bounds>();
function measure(bytes: ArrayBuffer) {
  const view = new DataView(bytes);
  const count = view.getUint32(4, true);
  let mag = Infinity,
    length2 = Infinity,
    parallax = 0;
  for (let i = 8; i < 8 + count * 20; i += 20) {
    const x = view.getFloat32(i, true),
      y = view.getFloat32(i + 4, true),
      z = view.getFloat32(i + 8, true);
    length2 = Math.min(length2, x * x + y * y + z * z);
    parallax = Math.max(parallax, Math.abs(view.getFloat32(i + 12, true)));
    mag = Math.min(mag, view.getInt16(i + 16, true));
  }
  const limits = { magnitude: mag * 0.01, length: Math.sqrt(length2), parallax };
  bounds.set(bytes, limits);
  return limits;
}
export function belowCatalogueThreshold(
  bytes: ArrayBuffer,
  rangeLy: number,
  limitingMagnitude: number,
  dust: boolean,
) {
  if (dust) return false;
  const { magnitude, length, parallax } = bounds.get(bytes) ?? measure(bytes);
  const nearest = length - rangeLy * parallax;
  // Both renderers taper to zero 1.5 magnitudes beyond the nominal limit.
  return nearest > 0.001 && magnitude + 5 * Math.log10(nearest) > limitingMagnitude + 1.501;
}
