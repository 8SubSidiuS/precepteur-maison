import { workshopSchema } from './activities/schema';
import { electricLab, historyMap } from './lab-recipe';
import { z } from 'zod';
import { historyYear } from './historical-date';

import { component, lamp, isLamp } from './circuit-components';
export { isLamp, type ComponentId } from './circuit-components';

const circuit = z.object({
  kind: z.literal('circuit'),
  version: z.literal(1),
  branches: z.array(z.array(component).min(1).max(4)).min(1).max(3)
    .describe('Une pile alimente les branches en parallèle. Dans chaque branche les composants sont en série. L = lampe, K = interrupteur.'),
  initially_open: z.array(component).max(5).describe('Lampes dévissées et interrupteurs ouverts au départ. Les autres sont en contact.'),
  toggle: component.describe('Composant que l’enfant va manipuler.'),
  observe: lamp.describe('Lampe dont l’enfant prédit l’état après la manipulation.'),
}).strict();

export const MAX_OFFSET_CM = 5;
const offset = z.number().min(-MAX_OFFSET_CM).max(MAX_OFFSET_CM).multipleOf(0.5);
const geometry = z.object({
  kind: z.literal('perpendicular_bisector'),
  version: z.literal(1),
  length_cm: z.number().min(2).max(12).multipleOf(0.5).describe('Longueur de [AB] en cm.'),
  start_cm: offset.describe('Position initiale de M sur la médiatrice, mesurée depuis le milieu I.'),
  try_cm: offset.describe('Deuxième position de M à essayer en aperçu. L’enfant peut aussi choisir sa position.'),
}).strict();

const compass = z.object({
  match_exploration: z.boolean().optional().describe('Sur circle_radius, reprendre le centre et la mesure du compas dans la figure à manipuler.'),
  center: z.string().regex(/^[A-Z]$/),
  given: z.enum(['radius', 'diameter']),
  length_cm: z.number().min(1).max(10).multipleOf(0.1),
}).strict().refine(task => task.given !== 'diameter' || Math.round(task.length_cm * 10) % 2 === 0, {
  path: ['length_cm'], message: 'Choisir un diamètre qui donne une ouverture du compas mesurable au millimètre.',
});
export type CompassTask = z.infer<typeof compass>;

const timeline = z.object({
  kind: z.literal('historical_timeline'),
  version: z.literal(1),
  events: z.array(z.object({ label: z.string().trim().min(1).max(56).regex(/^[^\p{Cc}]+$/u), year: historyYear }).strict()).min(2).max(5),
  period: z.enum(['century', 'millennium']),
}).strict();
export type HistoricalTimeline = z.infer<typeof timeline>;

const planeGeometry = z.object({
  kind: z.literal('plane_geometry'),
  version: z.literal(1),
  construction: compass.optional(),
  right_angle_at: z.enum(['A', 'C']).optional(),
  stage: z.enum(['circle_point', 'circle_radius', 'triangle_sides', 'triangle_angles']),
}).strict();
export type PlaneStage = z.infer<typeof planeGeometry>['stage'];

const robot = z.object({
  kind: z.literal('line_robot'),
  version: z.literal(1),
  stage: z.enum(['sensor', 'predict', 'wheels']).describe('Même piste de robotique : mesurer, prédire la direction puis piloter les roues.'),
}).strict();

export type RobotStage = z.infer<typeof robot>['stage'];
export const lessonVisualSchema = z.discriminatedUnion('kind', [circuit, geometry, robot, planeGeometry, electricLab, historyMap, timeline, workshopSchema]).superRefine((visual, ctx) => {
  if (visual.kind === 'historical_timeline') {
    if (new Set(visual.events.map(e => e.year)).size !== visual.events.length || new Set(visual.events.map(e => e.label)).size !== visual.events.length)
      ctx.addIssue({ code: 'custom', path: ['events'], message: 'Choisir des dates et des événements distincts.' });
  }
  if (visual.kind === 'plane_geometry') {
    if (visual.construction && !['circle_point', 'circle_radius'].includes(visual.stage))
      ctx.addIssue({ code: 'custom', path: ['construction'], message: 'La construction au compas accompagne une escale sur le cercle.' });
    if (visual.construction?.match_exploration && visual.stage !== 'circle_radius')
      ctx.addIssue({ code: 'custom', path: ['construction', 'match_exploration'], message: 'L’exploration du rayon et du diamètre utilise circle_radius.' });
    if (visual.right_angle_at && visual.stage !== 'triangle_sides')
      ctx.addIssue({ code: 'custom', path: ['right_angle_at'], message: 'Choisir triangle_sides pour placer le sommet de l’angle droit.' });
  }
  if (visual.kind !== 'circuit' && visual.kind !== 'perpendicular_bisector') return;
  if (visual.kind === 'perpendicular_bisector') {
    if (visual.start_cm === visual.try_cm) ctx.addIssue({ code: 'custom', path: ['try_cm'], message: 'Proposez une deuxième position de M.' });
    return;
  }
  const components = visual.branches.flat();
  if (new Set(components).size !== components.length || visual.branches.some(branch => !branch.some(isLamp))) {
    ctx.addIssue({ code: 'custom', path: ['branches'], message: 'Chaque composant a une place unique. Chaque branche doit contenir une lampe.' });
  }
  for (const key of ['toggle', 'observe'] as const) {
    if (!components.includes(visual[key])) ctx.addIssue({ code: 'custom', path: [key], message: 'Ce composant doit figurer dans le circuit.' });
  }
  if (new Set(visual.initially_open).size !== visual.initially_open.length || visual.initially_open.some(id => !components.includes(id))) {
    ctx.addIssue({ code: 'custom', path: ['initially_open'], message: 'Citez une seule fois chaque composant ouvert, présent dans le circuit.' });
  }
});

export type LessonVisual = z.infer<typeof lessonVisualSchema>;
export type CircuitVisual = z.infer<typeof circuit>;
export type GeometryVisual = z.infer<typeof geometry>;
export const previewVisualSchema = z.object({ visual: lessonVisualSchema, phase: z.enum(['initial', 'after']).optional().describe('État dessiné. Par défaut après la manipulation.') }).strict();
