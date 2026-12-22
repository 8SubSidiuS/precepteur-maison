import { clamp, screenPoint, type GeoPoint, type Pixel, type Size, type View } from '@/engines/lesson-visual/activities/globe';
import type { StudyMap } from '@/engines/lesson-visual/activities/schema';
import { flowAnchors } from './flow-anchor';
import countries from '@/engines/lesson-visual/activities/countries.json';

type Box = Pixel & { width: number; height: number };
const intersects = (a: Box, b: Box) =>
  2 * Math.abs(a.x - b.x) < a.width + b.width + 6 && 2 * Math.abs(a.y - b.y) < a.height + b.height + 4;

const overview = [
  { label: 'Afrique', lon: 19, lat: 10 }, { label: 'Europe', lon: 19, lat: 53 },
  { label: 'Asie', lon: 91, lat: 47 }, { label: 'Amérique du Nord', lon: -105, lat: 53 },
  { label: 'Amérique du Sud', lon: -59, lat: -12 }, { label: 'Océanie', lon: 136, lat: -25 },
  { label: 'Antarctique', lon: 30, lat: -82 },
];
const seas = [
  { label: 'Océan Atlantique', lon: -34, lat: 26 }, { label: 'Océan Indien', lon: 77, lat: -18 },
  { label: 'Océan Pacifique', lon: -145, lat: -5 }, { label: 'Océan Arctique', lon: 0, lat: 84 },
  { label: 'Océan Austral', lon: -15, lat: -62 },
];

export function layout(map: StudyMap, view: View, size: Size, solved: number[] | undefined, names: boolean, selected?: GeoPoint & { label: string }) {
  const { width, height } = size;
  const inside = (p: Pixel, pad: number) => p.x >= pad && p.y >= pad && p.x <= width - pad && p.y <= height - pad;
  const pins = map.places.map((place, i) => {
    const point = screenPoint(place, view, size);
    const known = !solved || solved.includes(i);
    const text = known ? place.label : String(i + 1);
    const w = Math.min(196, width - 12, Math.max(44, 37 + text.length * 9));
    return { point, known, text, shown: point.visible && inside(point, 2), i,
      box: { x: point.x, y: point.y, width: known ? w : 44, height: 44 } };
  });
  const marks: Box[] = pins.filter(pin => pin.shown).map(pin => ({ ...pin.point, width: 14, height: 14 }));
  const paths: Box[] = [];
  for (const { point, number, at } of flowAnchors(map, view, size)) {
    for (const t of [0.1, 0.25, 0.4, 0.5, 0.7, 0.8, 0.9]) {
      const sample = at(t);
      if (sample.visible && inside(sample, 0)) paths.push({ ...sample, width: 5, height: 5 });
    }
    if (!point.visible) continue;
    marks.push({ ...point, width: 18, height: 18 }, { ...number, width: 16, height: 20 });
  }
  const taken: Box[] = [
    { x: 24, y: 29, width: 48, height: 58 },
    { x: 56, y: height - 19, width: 112, height: 38 },
  ];
  for (const pin of pins) {
    if (!pin.shown) continue;
    const { point, box } = pin;
    // Keep the true position fixed. Offset only the tag, with a leader when crowded.
    const options = pin.known ? [] : [[0, 0]];
    for (const offset of [35, 83, 131]) {
      const side = box.width / 2 + offset - 21;
      options.push([0, -offset], [0, offset], [side, 0], [-side, 0], [side, -offset], [-side, -offset], [side, offset], [-side, offset]);
    }
    let lowest = Infinity;
    for (const [dx, dy] of options) {
      const b = { ...box,
        x: clamp(point.x + dx, box.width / 2 + 3, width - box.width / 2 - 3),
        y: clamp(point.y + dy, 23, height - 23) };
      const cost = Math.hypot(b.x - point.x, b.y - point.y)
        + taken.filter(t => intersects(b, t)).length * 500
        + (paths.some(p => intersects(b, p)) ? 65 : 0)
        + marks.filter(m => (pin.known || m.x !== point.x || m.y !== point.y) && intersects(b, m)).length * 125;
      if (cost < lowest) { pin.box = b; lowest = cost; }
    }
    taken.push(pin.box);
  }
  taken.push(...marks, ...paths);
  const captions: (Pixel & { label: string; water: boolean })[] = [];
  function caption(pos: GeoPoint & { label: string }, water = false) {
    const p = screenPoint(pos, view, size);
    const box = { ...p, width: pos.label.length * 8 + 14, height: 24 };
    if (!p.visible || !inside(p, 18) || p.x < box.width / 2 || p.x > width - box.width / 2 ||
      Math.hypot(p.x - width / 2, p.y - height / 2) + box.width / 2 > Math.min(width, height) * 0.45 * view.zoom ||
      taken.some(t => intersects(box, t)) || map.places.some(place => place.label === pos.label)) return;
    taken.push(box);
    captions.push({ ...p, label: pos.label, water });
  }
  if (names) {
    if (selected) caption(selected);
    if (view.zoom < 2) overview.forEach(p => caption(p));
    if (view.zoom < 4) seas.forEach(p => caption(p, true));
    if (view.zoom >= 2 && map.base !== 'mediterranean') {
      for (const p of countries) if (p.rank <= Math.log2(view.zoom) + 1) caption(p);
    }
  }
  return { pins, captions };
}
