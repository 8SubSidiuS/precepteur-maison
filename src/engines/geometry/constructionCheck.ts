import type { ConstructionGoal } from '../lesson-visual/activities/schema';
import { DEFI_ANGLE_TOL_DEG, DEFI_DIST_TOL_CM, DEFI_LENGTH_TOL_CM } from './defis';
import { replay, shapeOfObject, type Op } from './figure';
import { intersectShapes } from './intersect';
import { distanceToShape, type Shape } from './shapes';
import { dist, type Pt } from './vec';

export type ConstructionCheck = { status: 'ready' | 'adjust' | 'done'; message: string };

const near = (a: Pt, b: Pt) => dist(a, b) <= DEFI_DIST_TOL_CM + 1e-8;
const adjust = (message: string): ConstructionCheck => ({ status: 'adjust', message });
const done = (message: string): ConstructionCheck => ({ status: 'done', message });

// Relire les opérations visibles, sans croire un indicateur de réussite enregistré.
// Les références viennent de la feuille initiale, même en cas de renommage.
export function checkConstruction(base: readonly Op[], ops: readonly Op[], goal: ConstructionGoal): ConstructionCheck {
  const given = replay(base).figure;
  const [a, b, c] = goal.points.map((name) => given.points.find((p) => p.name === name));
  if (!a || !b || (goal.points.length === 3 && !c))
    return adjust('Vérifie les points de la figure de départ avec un adulte.');
  const ab = a.name + b.name;
  const midpoint = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  const { figure, skipped, locked } = replay([...base, ...ops], base.length);
  if (
    skipped ||
    given.points.some((p) => !figure.points.some((q) => q.id === p.id && near(q, p))) ||
    given.objects.some((o) => !figure.objects.some((t) => t.id === o.id))
  )
    return adjust('Une partie du dessin est illisible. Clique sur « Annuler », ou recommence le tracé.');
  if (!ops.length) return { status: 'ready', message: 'Commence ton tracé sur la feuille.' };
  const added = figure.objects.filter((o) => !locked.has(o.id));
  const shapes = added.map((o) => shapeOfObject(figure, o)).filter((s): s is Shape => !!s);
  if (goal.type === 'midpoint') {
    return figure.points.some((p) => !locked.has(p.id) && near(p, midpoint))
      ? done('Le point est au milieu de [' + ab + ']. Les deux moitiés ont la même longueur.')
      : adjust('Place un point sur [' + ab + '], à la même distance de ' + a.name + ' et de ' + b.name + '.');
  }
  if (goal.type === 'segment') {
    return added.some((o) => o.kind === 'segment' && [o.a, o.b].includes(a.id) && [o.a, o.b].includes(b.id))
      ? done('Ton segment relie bien ' + a.name + ' et ' + b.name + '.')
      : adjust('Avec la règle, choisis « Segment [AB] ». Puis clique sur ' + a.name + ' et sur ' + b.name + '.');
  }
  if (goal.type === 'circle') {
    const circles = shapes.filter((s) => s.kind === 'circle' && near(s.c, a));
    if (!circles.length) return adjust('Place la pointe du compas sur ' + a.name + ' et trace un cercle entier.');
    return circles.some((s) => distanceToShape(s, b) <= DEFI_DIST_TOL_CM)
      ? done('Le cercle est centré en ' + a.name + ' et passe par ' + b.name + '.')
      : adjust('Le centre est bon. Règle l’ouverture du compas sur la longueur ' + ab + '.');
  }
  let lines = shapes.filter((s) => s.kind === 'line');
  const bisector = goal.type === 'perpendicular_bisector';
  const through = bisector ? midpoint : c!;
  const parallel = goal.type === 'parallel';
  const dx = (b.x - a.x) / dist(a, b),
    dy = (b.y - a.y) / dist(a, b);
  const target = parallel ? 'parallèle' : 'perpendiculaire';
  const at = bisector ? 'le milieu de [' + ab + ']' : goal.points[2]!;
  if (bisector && goal.compass) {
    const curves = shapes.filter((s) => s.kind === 'arc' || s.kind === 'circle');
    const left = curves.filter((s) => near(s.c, a)),
      right = curves.filter((s) => near(s.c, b));
    if (!left.length || !right.length)
      return adjust(
        'Garde les tracés du compas. Trace un cercle de centre ' +
          a.name +
          ' puis un autre de centre ' +
          b.name +
          ' avec la même ouverture.'
      );
    const hits: Pt[] = [];
    for (const x of left)
      for (const y of right) {
        if (Math.abs(x.r - y.r) <= DEFI_LENGTH_TOL_CM)
          for (const p of intersectShapes(x, y)) if (p.x >= 0 && p.x <= 20 && p.y >= 0 && p.y <= 14) hits.push(p);
      }
    const crosses = hits.some((p) => hits.some((q) => !near(p, q)));
    if (!crosses)
      return adjust(
        'Les arcs doivent se couper en deux points. Garde la même ouverture, un peu plus grande que la moitié de ' +
          ab +
          '.'
      );
    if (!lines.length)
      return adjust('Tes arcs se croisent. Avec la règle, trace la droite qui passe par les deux croisements.');
    lines = lines.filter((line) => {
      const onLine = hits.filter((p) => distanceToShape(line, p) <= DEFI_DIST_TOL_CM);
      return onLine.some((p) => onLine.some((q) => !near(p, q)));
    });
    if (!lines.length) return adjust('Vérifie que la même droite passe par les deux croisements des arcs.');
  }
  if (!lines.length)
    return adjust('Trace une droite entière qui passe par ' + at + '. Avec la règle, choisis « Droite (AB) ».');
  const oriented = lines.filter(
    ({ d }) =>
      Math.abs(parallel ? d.x * dy - d.y * dx : d.x * dx + d.y * dy) <=
      Math.sin((DEFI_ANGLE_TOL_DEG * Math.PI) / 180) + 1e-8
  );
  if (!oriented.length)
    return adjust(
      'Ta droite doit être ' +
        target +
        ' à (' +
        ab +
        '). ' +
        (parallel ? 'Vérifie sa direction.' : 'Vérifie l’angle droit avec l’équerre.')
    );
  if (!oriented.some((line) => distanceToShape(line, through) <= DEFI_DIST_TOL_CM + 1e-8))
    return adjust('La direction est bonne. Décale la droite pour qu’elle passe par ' + at + '.');
  return done(
    'Ta droite est ' +
      target +
      ' à (' +
      ab +
      ') et passe par ' +
      at +
      '.' +
      (bisector ? ' C’est bien la médiatrice.' : '')
  );
}
