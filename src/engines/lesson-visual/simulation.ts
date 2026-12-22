import { replay, lengthOf } from '../geometry/figure';
import { formatLength } from '../geometry/measure';
import { isLamp, type CircuitVisual, type ComponentId, type GeometryVisual } from './recipe';

export function componentName(id: ComponentId): string {
  return isLamp(id) ? `la lampe ${id}` : `l’interrupteur ${id}`;
}

export function circuitState(recipe: CircuitVisual, manipulated: boolean) {
  const open = new Set(recipe.initially_open);
  if (manipulated) {
    if (open.has(recipe.toggle)) open.delete(recipe.toggle);
    else open.add(recipe.toggle);
  }
  const lamps: Partial<Record<ComponentId, boolean>> = {};
  for (const branch of recipe.branches) {
    const closed = branch.every(id => !open.has(id));
    for (const id of branch) if (isLamp(id)) lamps[id] = closed;
  }
  const branch = recipe.branches.find(ids => ids.includes(recipe.observe))!;
  const breaks = branch.filter(id => open.has(id));
  const samePath = branch.includes(recipe.toggle);
  const connection = samePath
    ? recipe.toggle === recipe.observe
      ? ''
      : ` Dans ce circuit, ${componentName(recipe.toggle)} et la lampe ${recipe.observe} sont sur le même chemin (en série).`
    : ` Dans ce circuit, ${componentName(recipe.toggle)} est sur un autre chemin (en dérivation) : chaque chemin est relié directement à la pile.`;
  return {
    open: [...open], lamps, lit: Boolean(lamps[recipe.observe]),
    explanation: (breaks.length
      ? `Le chemin du courant vers la lampe ${recipe.observe} est coupé en ${breaks.join(' et ')}. Le courant ne peut plus faire le tour jusqu’à la pile.`
      : `Le chemin entre le + et le − de la pile est complet pour la lampe ${recipe.observe} : le courant circule et elle s’allume.`) + connection,
  };
}

export function circuitAction(recipe: CircuitVisual) {
  const open = recipe.initially_open.includes(recipe.toggle);
  return `${isLamp(recipe.toggle) ? (open ? 'Visser' : 'Dévisser') : open ? 'Fermer' : 'Ouvrir'} ${recipe.toggle}`;
}

export function circuitQuestion(recipe: CircuitVisual) {
  const open = recipe.initially_open.includes(recipe.toggle);
  const action = isLamp(recipe.toggle) ? (open ? 'visses' : 'dévisses') : (open ? 'fermes' : 'ouvres');
  return `Si tu ${action} ${componentName(recipe.toggle)}, comment sera la lampe ${recipe.observe} ?`;
}

export function geometryState(recipe: GeometryVisual, offset: number) {
  const half = recipe.length_cm / 2;
  const a = { x: -half, y: 0 }, b = { x: half, y: 0 }, i = { x: 0, y: 0 }, m = { x: 0, y: offset };
  // Le milieu est aussi M à la position zéro. Le moteur réutilise alors le même point.
  const { figure } = replay([{ t: 'segment', a, b }, { t: 'line', a: i, b: { x: 0, y: 6 } },
    { t: 'measure', a, b: m }, { t: 'measure', a: b, b: m }]);
  const [ma, mb] = figure.objects.flatMap(obj => obj.kind === 'measure' ? [lengthOf(figure, obj.a, obj.b)] : []);
  return { offset_cm: offset, ma_cm: ma, mb_cm: mb, equal: Math.abs(ma - mb) < 1e-9,
    measurements: `MA = ${formatLength(ma)} · MB = ${formatLength(mb)}` };
}
