import { geoInterpolate } from 'd3-geo';
import { screenPoint, type Size, type View } from '@/engines/lesson-visual/activities/globe';
import type { StudyMap } from '@/engines/lesson-visual/activities/schema';

// The canvas and the interactive labels must use the same positions, even across the antimeridian.
export function flowAnchors(map: StudyMap, view: View, size: Size) {
  return (map.flows ?? []).map(flow => {
    const from = map.places.find(p => p.label === flow.from)!;
    const to = map.places.find(p => p.label === flow.to)!;
    const start: [number, number] = [from.lon, from.lat], end: [number, number] = [to.lon, to.lat];
    const along = geoInterpolate(start, end);
    const at = (t: number) => {
      const [lon, lat] = along(t);
      return screenPoint({ lon, lat }, view, size);
    };
    const point = at(0.6), previous = at(0.59);
    const angle = Math.atan2(point.y - previous.y, point.x - previous.x);
    const number = { x: point.x + 16 * Math.sin(angle), y: point.y - 16 * Math.cos(angle) };
    return { start, end, point, angle, number, at };
  });
}
