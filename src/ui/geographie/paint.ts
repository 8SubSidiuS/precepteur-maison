import { geoArea, geoGraticule, geoOrthographic, geoPath } from 'd3-geo';
import { feature, mesh } from 'topojson-client';
import type { Objects, Topology } from 'topojson-specification';
import type { Polygon } from 'geojson';
import coarse from 'world-atlas/countries-110m.json';
import { checkTerritories, extraIslands, territoryAtlas } from '@/engines/lesson-visual/activities/globe-review';
import { EARTH_DAY_MAP } from '@/engines/cosmos/renderer/earthSurface';
import { flowAnchors } from './flow-anchor';
import { radius, type Size, type View } from '@/engines/lesson-visual/activities/globe';
import type { StudyMap } from '@/engines/lesson-visual/activities/schema';

// Natural Earth via world-atlas. Decode the two resolutions once, even in a document pair.
function unpack(data: unknown) {
  const globe = data as Topology<Objects>;
  return {
    land: feature(globe, globe.objects.land),
    borders: mesh(globe, globe.objects.countries, (a, b) => a !== b),
  };
}
const overview = unpack(coarse);
let atlas: typeof overview | undefined;
let geography: ReturnType<typeof territoryAtlas> | undefined;
export function countryAt(point: { lon: number; lat: number }) {
  return geography?.at(point);
}
let water: typeof import('@/engines/lesson-visual/activities/water.json') | undefined;
export function checkMap(map: StudyMap) {
  return geography ? checkTerritories(geography, map.places) : [];
}
let surface: ImageData | undefined;
let loading: Promise<unknown> | undefined;
export function loadDetails() {
  return loading ??= Promise.allSettled([
    import('@/engines/lesson-visual/activities/water.json').then(data => { water = data.default; }),
    import('world-atlas/countries-50m.json').then(data => { atlas = unpack(data.default); geography = territoryAtlas(data.default); }),

  ]);
}

// Inverse orthographic sampling of the local daytime mosaic. Keep coastlines vector-sharp
// at every scale. The surface layer is optically softened at town-level zoom.
function terrain(ctx: CanvasRenderingContext2D, view: View, size: Size, r: number, image: ImageData, moving: boolean) {
  const { width, height } = size;
  const ratio = Math.min(1.5, (moving ? 300 : 1120) / Math.max(width, height), image.width / (r * Math.PI * 1.4));
  const w = Math.max(2, Math.ceil(width * ratio)), h = Math.max(2, Math.ceil(height * ratio));
  const layer = document.createElement('canvas');
  layer.width = w;
  layer.height = h;
  const paint = layer.getContext('2d');
  if (!paint) return;
  const pixels = paint.createImageData(w, h);
  const tilt = view.lat * Math.PI / 180, c = Math.cos(tilt), s = Math.sin(tilt);
  const offset = (view.lon + 540) / 360;
  for (let j = 0; j < h; j++) {
    const y = (0.5 - (j + 0.5) / h) * height / r;
    for (let i = 0; i < w; i++) {
      const x = ((i + 0.5) / w - 0.5) * width / r;
      const z2 = 1 - x * x - y * y;
      if (z2 < 0) continue;
      const z = Math.sqrt(z2);
      const u = (offset + Math.atan2(x, z * c - y * s) / (Math.PI * 2)) % 1;
      const v = 0.5 - Math.asin(Math.min(1, Math.max(-1, y * c + z * s))) / Math.PI;
      const from = (Math.min(image.height - 1, Math.floor(v * image.height)) * image.width + Math.floor(u * image.width)) * 4;
      const to = 4 * (j * w + i);
      const red = image.data[from], green = image.data[from + 1], blue = image.data[from + 2];
      if (blue > red * 1.4 + 8 && red < 85) continue;
      // Lighten deep vegetation, preserve desert ochres and snow for the school atlas.
      pixels.data[to] = red * 0.94 + 37;
      pixels.data[to + 1] = green * 0.76 + 79;
      pixels.data[to + 2] = blue * 0.84 + 50;
      pixels.data[to + 3] = 255;
    }
  }
  paint.putImageData(pixels, 0, 0);
  ctx.globalAlpha = Math.min(1, 8 / view.zoom + 0.26);
  ctx.drawImage(layer, 0, 0, width, height);
}

const graticule = geoGraticule().step([15, 15])();
const equator = { type: 'LineString' as const, coordinates: Array.from({ length: 73 }, (_, i) => [5 * i - 180, 0]) };

export function paintGlobe(ctx: CanvasRenderingContext2D, view: View, size: Size, map: StudyMap, moving: boolean, selected?: string) {
  const { width, height } = size;
  const r = radius(view, size), cx = width / 2, cy = height / 2;
  const density = Math.min(window.devicePixelRatio || 1, moving ? 1 : 2);
  const w = Math.round(width * density), h = Math.round(height * density);
  if (ctx.canvas.width !== w || ctx.canvas.height !== h) {
    ctx.canvas.width = w;
    ctx.canvas.height = h;
  }
  ctx.setTransform(w / width, 0, 0, h / height, 0, 0);
  ctx.clearRect(0, 0, width, height);
  ctx.save();
  ctx.lineJoin = 'round';
  const projection = geoOrthographic().rotate([-view.lon, -view.lat]).scale(r).translate([cx, cy])
    .clipExtent([[-14, -14], [width + 14, height + 14]]).precision(moving ? 1 : 0.3);
  const path = geoPath(projection, ctx);
  const detail = moving || !atlas ? overview : atlas;

  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, 2 * Math.PI);
  const ocean = ctx.createRadialGradient(cx - r * 0.35, cy - r * 0.4, r * 0.05, cx, cy, r);
  ocean.addColorStop(0, '#399bc1');
  ocean.addColorStop(0.65, '#166699');
  ocean.addColorStop(1, '#094472');
  ctx.fillStyle = ocean;
  ctx.fill();
  ctx.clip();
  ctx.beginPath();
  path(detail.land);
  for (const island of extraIslands) path(island);
  for (const [width, color] of [[8, '#50e1ed22'], [4, '#78f6ef48'], [1.6, '#c2fff6bc']] as const) {
    ctx.lineWidth = width;
    ctx.strokeStyle = color;
    ctx.stroke();
  }
  ctx.fillStyle = '#b2ca94';
  ctx.fill();
  if (surface) {
    ctx.save();
    ctx.clip();
    terrain(ctx, view, size, r, surface, moving);
    ctx.restore();
  }
  ctx.lineWidth = 0.8;
  ctx.strokeStyle = '#144c50cb';
  ctx.stroke();
  if (water && !moving) {
    ctx.beginPath();
    path({ type: 'MultiPolygon', coordinates: water.lakes });
    ctx.fillStyle = '#357fa8';
    ctx.fill();
    if (view.zoom >= 2.5) {
      ctx.beginPath();
      path({ type: 'MultiLineString', coordinates: water.rivers });
      ctx.strokeStyle = '#247398cc';
      ctx.lineWidth = Math.min(1.7, 0.65 + view.zoom / 30);
      ctx.stroke();
    }
  }
  if (map.base !== 'mediterranean') {
    ctx.beginPath();
    path(detail.borders);
    ctx.strokeStyle = '#ffffedb0';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.strokeStyle = '#294845bc';
    ctx.lineWidth = 0.9;
    ctx.stroke();
  }
  const area = selected && geography?.area(selected);
  if (area) {
    ctx.beginPath();
    path(area);
    ctx.fillStyle = '#ffd25670';
    ctx.fill();
    ctx.strokeStyle = '#743808';
    ctx.lineWidth = 3.8;
    ctx.stroke();
    ctx.strokeStyle = '#ffdf75';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  if (view.zoom < 6) {
    ctx.beginPath();
    path(graticule);
    ctx.strokeStyle = '#edfaff32';
    ctx.lineWidth = 0.8;
    ctx.stroke();
  }
  ctx.beginPath();
  path(equator);
  ctx.setLineDash([6, 5]);
  ctx.strokeStyle = '#ffffffab';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.setLineDash([]);

  const shade = ctx.createRadialGradient(cx - r * 0.2, cy - r * 0.28, 0, cx, cy, r);
  shade.addColorStop(0, '#fffde013');
  shade.addColorStop(0.5, '#00335900');
  shade.addColorStop(0.93, '#03234450');
  shade.addColorStop(0.985, '#54cefd3b');
  shade.addColorStop(1, '#bdfeffce');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, width, height);

  // Thematic layers use the same spherical clipping as the coastline.
  function badge(text: string, x: number, y: number) {
    ctx.font = 'bold 15px sans-serif';
    ctx.textAlign = 'center';
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#fffef5';
    ctx.strokeText(text, x, y);
    ctx.fillText(text, x, y);
  }
  map.regions?.forEach(({ boundary }, i) => {
    const ring = [...boundary, boundary[0]];
    const polygon: Polygon = { type: 'Polygon', coordinates: [ring] };
    if (geoArea(polygon) > 2 * Math.PI) ring.reverse();
    ctx.beginPath();
    path(polygon);
    ctx.strokeStyle = '#513376';
    ctx.lineWidth = 1.7;
    ctx.stroke();
    ctx.save();
    ctx.clip();
    ctx.beginPath();
    const slope = 0.6 - i * 0.35;
    for (let x = -height; x < width + height; x += 7 + i * 2) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x + height * slope, height);
    }
    ctx.strokeStyle = '#513376aa';
    ctx.stroke();
    ctx.restore();
    const [x, y] = path.centroid(polygon);
    ctx.fillStyle = '#513376';
    if (Number.isFinite(x + y)) badge(String.fromCharCode(65 + i), x, y);
  });
  flowAnchors(map, view, size).forEach(({ start, end, point, angle, number }, i) => {
    ctx.beginPath();
    path({ type: 'LineString', coordinates: [start, end] });
    ctx.strokeStyle = '#fffbe8';
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.strokeStyle = ctx.fillStyle = '#963616';
    ctx.lineWidth = 2.8;
    ctx.stroke();
    if (!point.visible) return;
    ctx.save();
    ctx.translate(point.x, point.y);
    ctx.rotate(angle);
    ctx.beginPath();
    ctx.moveTo(9, 0); ctx.lineTo(-6, -7); ctx.lineTo(-6, 7); ctx.closePath();
    ctx.fill();
    ctx.restore();
    badge(String(i + 1), number.x, number.y + 5);
  });
  ctx.restore();
}
