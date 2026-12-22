import { z } from 'zod';
import { text } from '@/shared/agent/plain-text';
import { escapeSvg, svg, label, noteLabel } from '../drawing';

const coord = z.number().int().min(0).max(5);
const cell = z.tuple([coord, coord]);
type Cell = z.infer<typeof cell>;
const directions: Cell[] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];
type Vec = [number, number, number];
type Frame = [Vec, Vec, Vec];
const neg = (v: Vec): Vec => [-v[0], -v[1], -v[2]];
function folded([x, y, n]: Frame, dir: number): Frame {
  switch (dir) {
    case 0:
      return [neg(n), y, x];
    case 1:
      return [n, y, neg(x)];
    case 2:
      return [x, neg(n), y];
    default:
      return [x, n, neg(y)];
  }
}
export function foldNet(cells: Cell[]) {
  const index = new Map(cells.map((p, i) => [p.join(','), i]));
  const frames = new Map<number, Frame>([
    [
      0,
      [
        [1, 0, 0],
        [0, 1, 0],
        [0, 0, 1],
      ],
    ],
  ]);
  const queue = [0];
  let consistent = true;
  for (let cursor = 0; cursor < queue.length; cursor++) {
    const i = queue[cursor],
      frame = frames.get(i)!;
    directions.forEach(([dx, dy], k) => {
      const j = index.get([cells[i][0] + dx, cells[i][1] + dy].join(','));
      if (j === undefined) return;
      const next = folded(frame, k);
      if (frames.has(j)) {
        if (next.toString() !== frames.get(j)!.toString()) consistent = false;
      } else {
        frames.set(j, next);
        queue.push(j);
      }
    });
  }
  const normals = cells.map((_, i) => frames.get(i)?.[2]);
  const valid =
    cells.length === 6 &&
    frames.size === 6 &&
    consistent &&
    new Set(normals.map((v) => v?.toString())).size === 6;
  const opposite = valid
    ? normals.map((v) => normals.findIndex((n) => n!.toString() === neg(v!).toString()))
    : [];
  return { valid, opposite };
}
export const cubeNet = z
  .object({
    type: z.literal('cube_net'),
    faces: z.array(z.object({ label: text(12), cell }).strict()).length(6),
    face_to_study: z.number().int().min(0).max(5),
  })
  .strict()
  .refine(
    (d) => new Set(d.faces.map((f) => f.label)).size === 6 && foldNet(d.faces.map((f) => f.cell)).valid,
    'Donner six faces distinctes formant un patron qui se ferme.'
  );
export type CubeNet = z.infer<typeof cubeNet>;
export function netDrawing(net: CubeNet, selected?: number) {
  const minX = Math.min(...net.faces.map((f) => f.cell[0])),
    minY = Math.min(...net.faces.map((f) => f.cell[1]));
  const parts = net.faces.flatMap(({ label: name, cell: [x, y] }, i) => {
    const l = 14 + 52 * (x - minX),
      t = 10 + 52 * (y - minY);
    return [
      '<rect x="' +
        l +
        '" y="' +
        t +
        '" width="52" height="52" fill="' +
        (i === selected ? '#ffdb83' : 'white') +
        '" stroke="#243d49" stroke-width="2" stroke-dasharray="6 2"/>',
      label(l + 26, t + 30, name),
    ];
  });
  return svg(24 + 52 * (Math.max(...net.faces.map((f) => f.cell[1])) - minY + 1), parts);
}
const nodeId = z.string().regex(/^[A-Za-z][A-Za-z0-9_-]{0,15}$/);
export const network = z
  .object({
    type: z.literal('network'),
    arrow_meaning: text(160),
    nodes: z
      .array(
        z
          .object({
            id: nodeId,
            label: text(40),
            x: z.number().min(10).max(90),
            y: z.number().min(8).max(92),
          })
          .strict()
      )
      .min(2)
      .max(10),
    links: z
      .array(z.object({ from: nodeId, to: nodeId, label: text(55) }).strict())
      .min(1)
      .max(16),
    start: nodeId,
  })
  .strict()
  .refine((d) => {
    const ids = new Set(d.nodes.map((n) => n.id));
    return (
      ids.size === d.nodes.length &&
      ids.has(d.start) &&
      new Set(d.nodes.map((n) => [n.x, n.y].join(','))).size === ids.size &&
      d.links.every((l) => ids.has(l.from) && ids.has(l.to) && l.from !== l.to) &&
      d.links.some((l) => l.from === d.start)
    );
  }, 'Chaque liaison relie deux nœuds présents. Le départ doit avoir une sortie.');
export type StudyNetwork = z.infer<typeof network>;
export function networkDrawing(d: StudyNetwork, selected = d.start) {
  const parts = [
    '<defs><marker id="network-tip" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto"><path d="M0 0L6 3L0 6Z" fill="#34515d"/></marker></defs>',
  ];
  const xy = (id: string) => {
    const n = d.nodes.find((n) => n.id === id)!;
    return [3.6 * n.x, 2.7 * n.y];
  };
  d.links.forEach((l, i) => {
    const [x, y] = xy(l.from),
      [u, v] = xy(l.to),
      len = Math.hypot(u - x, v - y);
    const gap = Math.min(13, len * 0.2);
    parts.push(
      '<line x1="' +
        (x + (gap * (u - x)) / len) +
        '" y1="' +
        (y + (gap * (v - y)) / len) +
        '" x2="' +
        (u - (gap * (u - x)) / len) +
        '" y2="' +
        (v - (gap * (v - y)) / len) +
        '" stroke="#34515d" stroke-width="2" marker-end="url(#network-tip)"/>',
      noteLabel((u + x) / 2, (v + y) / 2 - 4, String(i + 1))
    );
  });
  d.nodes.forEach((n) => {
    const [x, y] = xy(n.id);
    parts.push(
      '<circle cx="' +
        x +
        '" cy="' +
        y +
        '" r="10" fill="' +
        (n.id === selected ? '#f5c14f' : 'white') +
        '" stroke="#254154"/>',
      noteLabel(x, y + 4, n.id),
      '<text x="' +
        x +
        '" y="' +
        (y + 23) +
        '" text-anchor="middle" font-size="11" fill="#173843">' +
        escapeSvg(n.label) +
        '</text>'
    );
  });
  return svg(286, parts);
}
