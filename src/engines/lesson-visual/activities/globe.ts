/** Orthographic view, north up at the centre. Coordinates in degrees, screen in CSS pixels. */
export type GeoPoint = { lon: number; lat: number };
export type View = GeoPoint & { zoom: number };
export type Size = { width: number; height: number };
export type Pixel = { x: number; y: number };

const rad = Math.PI / 180;
export const maxZoom = 128;
export const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));
export const wrap = (lon: number) => ((lon + 180) % 360 + 360) % 360 - 180;
export const radius = (view: View, size: Size) => Math.min(size.width, size.height) * 0.455 * view.zoom;

export function project(point: GeoPoint, view: GeoPoint) {
  const phi = point.lat * rad, lambda = (point.lon - view.lon) * rad, tilt = view.lat * rad;
  const front = Math.cos(phi) * Math.cos(lambda);
  return {
    x: Math.cos(phi) * Math.sin(lambda),
    y: front * Math.sin(tilt) - Math.sin(phi) * Math.cos(tilt),
    z: front * Math.cos(tilt) + Math.sin(phi) * Math.sin(tilt),
  };
}

export function screenPoint(point: GeoPoint, view: View, size: Size) {
  const p = project(point, view), r = radius(view, size);
  return { x: size.width / 2 + p.x * r, y: size.height / 2 + p.y * r, visible: p.z > 0 };
}

export function unproject(p: Pixel, view: View, size: Size): GeoPoint | null {
  const r = radius(view, size), x = (p.x - size.width / 2) / r, y = (size.height / 2 - p.y) / r;
  if (x * x + y * y > 1) return null;
  const z = Math.sqrt(Math.max(0, 1 - x * x - y * y)), tilt = view.lat * rad;
  return {
    lon: wrap(view.lon + Math.atan2(x, z * Math.cos(tilt) - y * Math.sin(tilt)) / rad),
    lat: Math.asin(clamp(y * Math.cos(tilt) + z * Math.sin(tilt), -1, 1)) / rad,
  };
}

export function moveView(view: View, size: Size, dx: number, dy: number): View {
  const step = 1 / (radius(view, size) * rad);
  return {
    lon: wrap(view.lon - dx * step / Math.max(0.18, Math.cos(view.lat * rad))),
    lat: clamp(view.lat + dy * step, -90, 90),
    zoom: view.zoom,
  };
}

export function zoomAt(view: View, size: Size, factor: number, pointer?: Pixel): View {
  const next = { ...view, zoom: clamp(view.zoom * factor, 1, maxZoom) };
  if (!pointer || next.zoom === view.zoom) return next;
  const anchor = unproject(pointer, view, size);
  if (!anchor) return next;
  // Solve the inverse projection for the new camera, keeping the point under the fingers.
  const r = radius(next, size);
  const x = (pointer.x - size.width / 2) / r, y = (size.height / 2 - pointer.y) / r;
  if (x * x + y * y >= 1 || Math.abs(x) >= Math.cos(anchor.lat * rad)) return next;
  const z = Math.sqrt(1 - x * x - y * y);
  const angle = Math.asin(clamp(Math.sin(anchor.lat * rad) / Math.hypot(y, z), -1, 1));
  const tilt = Math.atan2(y, z);
  const candidates = [angle, Math.PI - angle].map(a => wrap((a - tilt) / rad)).filter(a => Math.abs(a) <= 90);
  if (!candidates.length) return next;
  const lat = candidates.sort((a, b) => Math.abs(a - view.lat) - Math.abs(b - view.lat))[0];
  return { ...next, lat, lon: wrap(anchor.lon - Math.atan2(x, z * Math.cos(lat * rad) - y * Math.sin(lat * rad)) / rad) };
}

type Vector = [number, number, number];
const diff = (a: Vector, b: Vector): Vector => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

/** A smallest enclosing spherical cap touches one, two or three of the (at most eight)
 * pins. Considering their unit vectors avoids a 358° detour across the date line. */
export function framePlaces(points: readonly GeoPoint[]): View {
  if (!points.length) return { lon: 12, lat: 24, zoom: 1 };
  const vectors = points.map(({ lat, lon }): Vector =>
    [Math.cos(lat * rad) * Math.cos(lon * rad), Math.cos(lat * rad) * Math.sin(lon * rad), Math.sin(lat * rad)]);
  let best = -Infinity;
  let centre = { lon: points[0].lon, lat: points[0].lat };
  function consider(x: number, y: number, z: number) {
    const length = Math.hypot(x, y, z);
    if (length < 1e-10) return;
    const minDot = Math.min(...vectors.map(v => (x * v[0] + y * v[1] + z * v[2]) / length));
    if (minDot > best) {
      best = minDot;
      centre = { lon: Math.atan2(y, x) / rad, lat: Math.atan2(z, Math.hypot(x, y)) / rad };
    }
  }
  vectors.forEach((v, i) => {
    consider(...v);
    for (let j = 0; j < i; j++) {
      const w = vectors[j];
      consider(v[0] + w[0], v[1] + w[1], v[2] + w[2]);
      for (let k = 0; k < j; k++) {
        const [a, b, c] = diff(v, w), [d, e, f] = diff(v, vectors[k]);
        const x = b * f - c * e, y = c * d - a * f, z = a * e - b * d;
        consider(x, y, z);
        consider(-x, -y, -z);
      }
    }
  });
  // When the pins span both hemispheres, favour a familiar low-latitude view
  // with several readable pins, instead of putting the first one over the pole.
  if (best < 0.04) {
    let high = -Infinity;
    for (const point of points) {
      for (const delta of [0, -30, 30, -60, 60]) {
        const candidate = { lon: wrap(point.lon + delta), lat: clamp(point.lat, -32, 32) };
        const score = points.reduce((sum, p) => {
          const depth = project(p, candidate).z;
          return sum + (depth > 0.14 ? 1 + depth : 0);
        }, 0);
        if (score > high) { high = score; centre = candidate; }
      }
    }
    return { ...centre, zoom: 1 };
  }
  const span = Math.sqrt(Math.max(0, 1 - best * best));
  return { ...centre, zoom: points.length === 1 ? 3 : clamp(0.68 / span, 1, 48) };
}
