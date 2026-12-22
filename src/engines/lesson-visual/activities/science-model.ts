import { z } from 'zod';
import { text } from '@/shared/agent/plain-text';
import { line, svg, noteLabel, label } from '../drawing';

const v = z.number().min(-20).max(20);
const xy = z.tuple([v, v]);
type Point = [number, number];
const operation = z.discriminatedUnion('operation', [
  z.object({ operation: z.literal('translation'), dx: v, dy: v }).strict(),
  z.object({ operation: z.literal('rotation'), degrees: z.enum(['90', '180', '270']) }).strict(),
  z.object({ operation: z.literal('reflection'), axis: z.enum(['x', 'y']) }).strict(),
  z.object({ operation: z.literal('dilation'), factor: z.number().min(0.25).max(4) }).strict(),
]);
const transform = z
  .object({
    model: z.literal('transform'),
    vertices: z.array(xy).min(2).max(8),
    operations: z.array(operation).min(1).max(4),
  })
  .strict()
  .refine(
    (m) => new Set(m.vertices.map((p) => p.join(','))).size === m.vertices.length,
    'Les sommets doivent être distincts.'
  );
const force = z
  .object({
    model: z.literal('forces'),
    subject: text(70),
    vectors: z
      .array(
        z
          .object({ name: text(45), dx: v, dy: v })
          .strict()
          .refine((f) => !!(f.dx || f.dy), 'Une force doit avoir une direction.')
      )
      .min(1)
      .max(4),
  })
  .strict();
const ray = z.object({ model: z.literal('mirror'), angle: z.number().int().min(0).max(80) }).strict();
const states = z
  .object({
    model: z.literal('states'),
    substance: text(50),
    count: z.number().int().min(6).max(25),
    states: z
      .array(z.enum(['solid', 'liquid', 'gas']))
      .min(2)
      .max(4),
  })
  .strict()
  .refine(
    (s) => s.states.every((v, i) => !i || v !== s.states[i - 1]),
    'Choisir des états successifs distincts.'
  );
const section = z
  .object({
    model: z.literal('cuboid'),
    length: z.number().positive().max(100),
    width: z.number().positive().max(100),
    height: z.number().positive().max(100),
    unit: z.enum(['mm', 'cm', 'm']),
  })
  .strict();
export const scienceModel = z
  .object({
    type: z.literal('model'),
    recipe: z.discriminatedUnion('model', [transform, force, ray, states, section]),
  })
  .strict();
export type ScienceModel = z.infer<typeof scienceModel>['recipe'];
export function modelMax(m: ScienceModel) {
  switch (m.model) {
    case 'transform':
      return m.operations.length;
    case 'forces':
      return m.vectors.length;
    case 'mirror':
      return 80;
    case 'cuboid':
      return 2;
    case 'states':
      return m.states.length - 1;
  }
}
function apply(points: Point[], op: z.infer<typeof operation>): Point[] {
  return points.map(([x, y]) => {
    switch (op.operation) {
      case 'translation':
        return [x + op.dx, y + op.dy];
      case 'dilation':
        return [x * op.factor, y * op.factor];
      case 'reflection':
        return op.axis === 'x' ? [x, -y] : [-x, y];
      case 'rotation':
        return op.degrees === '90' ? [-y, x] : op.degrees === '180' ? [-x, -y] : [y, -x];
    }
  });
}
const rounded = (v: number) => Number(v.toFixed(4)).toLocaleString('fr-FR');
const colors = ['#224e80', '#884323', '#146147', '#793b65'];
const marker = (id: string, color: string) =>
  '<defs><marker id="' +
  id +
  '" markerWidth="5" markerHeight="5" refX="4.5" refY="2.5" orient="auto"><path d="M0 0L5 2.5L0 5Z" fill="' +
  color +
  '"/></marker></defs>';
function arrow(a: Point, b: Point, color: string, id: string) {
  return (
    '<line x1="' +
    a[0] +
    '" y1="' +
    a[1] +
    '" x2="' +
    b[0] +
    '" y2="' +
    b[1] +
    '" stroke="' +
    color +
    '" stroke-width="3" marker-end="url(#' +
    id +
    ')"/>'
  );
}
export function modelView(m: ScienceModel, at: number) {
  const phase = Math.max(0, Math.min(Math.round(at), modelMax(m)));
  const parts: string[] = [],
    observations: string[] = [];
  let control = '';
  if (m.model === 'transform') {
    control = 'Nombre de transformations appliquées';
    const stages = [m.vertices];
    for (const op of m.operations) stages.push(apply(stages.at(-1)!, op));
    const max = Math.max(1, ...stages.flat(2).map(Math.abs)),
      scale = 105 / max;
    const pos = ([x, y]: Point): Point => [180 + x * scale, 124 - y * scale];
    parts.push(
      line(12, 124, 348, 124),
      line(180, 7, 180, 238),
      noteLabel(340, 118, 'x'),
      noteLabel(188, 11, 'y'),
      noteLabel(169, 138, 'O')
    );
    const tick = max <= 5 ? 1 : 10 ** Math.floor(Math.log10(max));
    for (let n = tick; n <= max; n += tick)
      for (const sign of [-1, 1]) {
        const x = 180 + sign * n * scale,
          y = 124 - sign * n * scale;
        parts.push(
          line(x, 120, x, 128),
          noteLabel(x, 140, rounded(sign * n)),
          line(176, y, 184, y),
          noteLabel(164, y + 4, rounded(sign * n))
        );
      }
    for (const [points, color] of [
      [m.vertices, '#7b858c'],
      [stages[phase], '#174f79'],
    ] as const) {
      parts.push(
        '<polygon points="' +
          points.map((p) => pos(p).join(',')).join(' ') +
          '" stroke="' +
          color +
          '" stroke-width="2" fill="none"/>'
      );
    }
    stages[phase].forEach((p, i) => {
      const [x, y] = pos(p);
      const name = String.fromCharCode(65 + i);
      parts.push(label(x, y - 5, name));
      observations.push(name + ' · (' + rounded(p[0]) + ' ; ' + rounded(p[1]) + ')');
    });
    observations.unshift(
      ...m.operations.map(
        (op, i) =>
          i +
          1 +
          '. ' +
          (op.operation === 'translation'
            ? 'Translation de (' + rounded(op.dx) + ' ; ' + rounded(op.dy) + ')'
            : op.operation === 'rotation'
              ? 'Rotation autour de O de ' + op.degrees + '° dans le sens inverse des aiguilles d’une montre'
              : op.operation === 'reflection'
                ? 'Symétrie par rapport à l’axe ' + op.axis
                : 'Homothétie de centre O et de rapport ' + rounded(op.factor))
      )
    );
  } else if (m.model === 'forces') {
    control = 'Nombre de forces affichées';
    const max = Math.max(
        ...m.vectors.map((f) => Math.hypot(f.dx, f.dy)),
        ...m.vectors.map((_, i) =>
          Math.hypot(...m.vectors.slice(0, i + 1).reduce<Point>((t, f) => [t[0] + f.dx, t[1] + f.dy], [0, 0]))
        )
      ),
      s = 92 / max;
    parts.push(
      line(18, 121, 342, 121),
      line(180, 12, 180, 232),
      noteLabel(325, 113, 'droite'),
      noteLabel(200, 18, 'haut')
    );
    let x = 0,
      y = 0;
    m.vectors.slice(0, phase).forEach((f, i) => {
      x += f.dx;
      y += f.dy;
      parts.push(
        marker('force' + i, colors[i]),
        arrow([180, 121], [180 + s * f.dx, 121 - s * f.dy], colors[i], 'force' + i),
        noteLabel(180 + s * f.dx, 113 - s * f.dy, String(i + 1))
      );
      observations.push(
        i +
          1 +
          '. ' +
          f.name +
          ' · composante horizontale ' +
          rounded(f.dx) +
          ' N, verticale ' +
          rounded(f.dy) +
          ' N.'
      );
    });
    observations.unshift(
      'Objet étudié · ' +
        m.subject +
        '. Toutes les flèches partent du même point. Une valeur négative indique la gauche ou le bas.'
    );
    observations.push('Somme des composantes affichées · (' + rounded(x) + ' N ; ' + rounded(y) + ' N).');
  } else if (m.model === 'mirror') {
    control = 'Angle du rayon incident avec la normale, en degrés';
    const a = (phase * Math.PI) / 180,
      offset = 112 * Math.sin(a),
      rise = 112 * Math.cos(a);
    parts.push(
      line(20, 176, 340, 176),
      '<line x1="180" y1="30" x2="180" y2="190" stroke="#565f65" stroke-dasharray="5 4"/>',
      marker('ray-in', colors[0]),
      marker('ray-out', colors[1]),
      arrow([180 - offset, 176 - rise], [180, 176], colors[0], 'ray-in'),
      arrow([180, 176], [180 + offset, 176 - rise], colors[1], 'ray-out'),
      noteLabel(170, 207, 'Miroir plan')
    );
    observations.push(
      'La normale est la droite en pointillés, perpendiculaire au miroir.',
      'Le rayon incident arrive sur le miroir. Le rayon réfléchi en repart. Les deux angles avec la normale valent ' +
        phase +
        '°.'
    );
  } else if (m.model === 'states') {
    control = 'Étape de la transformation';
    const state = m.states[phase],
      cols = Math.ceil(Math.sqrt(m.count));
    parts.push(
      '<rect x="52" y="25" width="256" height="178" stroke="#4c6876" stroke-width="3" fill="white"/>'
    );
    for (let i = 0; i < m.count; i++) {
      const col = i % cols,
        row = Math.floor(i / cols);
      const x =
        state === 'gas'
          ? 76 + (col * 210) / Math.max(1, cols - 1) + (row % 2) * 4
          : state === 'liquid'
            ? 100 + col * 18 + 8 * (row % 2)
            : 90 + col * 17;
      const y =
        state === 'gas'
          ? 45 + (row * 138) / Math.max(1, Math.ceil(m.count / cols) - 1)
          : state === 'liquid'
            ? 189 - row * 15 - (col % 3) * 1.8
            : 189 - row * 17;
      parts.push('<circle cx="' + x + '" cy="' + y + '" r="7" fill="#519aaf" stroke="#203746"/>');
    }
    const stateLabel = { solid: 'solide', liquid: 'liquide', gas: 'gazeux' }[state];
    observations.push(
      'Modèle simplifié · ' +
        m.substance +
        ' à l’état ' +
        stateLabel +
        '. Un disque représente une particule.',
      'Les ' +
        m.count +
        ' particules gardent la même taille. Le dessin représente leur disposition à un instant donné.'
    );
  } else {
    control = 'Orientation de la coupe';
    const choices = [
      ['parallèle à la base', m.length, m.width],
      ['parallèle à la face avant', m.length, m.height],
      ['parallèle à la face latérale', m.width, m.height],
    ] as const;
    const [name, u, v] = choices[phase],
      scale = Math.min(220 / u, 140 / v),
      left = (360 - u * scale) / 2,
      top = (210 - v * scale) / 2;
    parts.push(
      '<rect x="' +
        left +
        '" y="' +
        top +
        '" width="' +
        u * scale +
        '" height="' +
        v * scale +
        '" fill="#def0ea" stroke="#21594e" stroke-width="2"/>',
      label(180, top + v * scale + 19, rounded(u) + ' ' + m.unit),
      noteLabel(left - 22, top + (v * scale) / 2, rounded(v) + ' ' + m.unit)
    );
    observations.push(
      'Pavé droit · longueur ' +
        rounded(m.length) +
        ', largeur ' +
        rounded(m.width) +
        ', hauteur ' +
        rounded(m.height) +
        ' ' +
        m.unit +
        '.',
      'Une coupe ' +
        name +
        ' donne un rectangle de ' +
        rounded(u) +
        ' ' +
        m.unit +
        ' sur ' +
        rounded(v) +
        ' ' +
        m.unit +
        '.'
    );
  }
  return { drawing: svg(248, parts), control, observations };
}
