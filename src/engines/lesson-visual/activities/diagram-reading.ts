import type { ActivityOf } from './schema';

/** An endpoint on a named zone is explicit. A nearby label can belong to a different shape. */
export function diagramArrows(diagram: ActivityOf<'diagram'>) {
  const links: { from: string; to: string }[] = [];
  let unmatched = 0;
  for (const shape of diagram.shapes) {
    if (shape.form !== 'arrow') continue;
    const from = diagram.zones.find(zone => zone.x === shape.x && zone.y === shape.y);
    const to = diagram.zones.find(zone => zone.x === shape.end_x && zone.y === shape.end_y);
    if (from && to) links.push({ from: from.label, to: to.label });
    else unmatched++;
  }
  return { links, unmatched };
}
