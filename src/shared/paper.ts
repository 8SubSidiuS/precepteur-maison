import { stepContext } from './practice-context';
import { z } from 'zod';
import type { MonoconsigneStep, SlicedHomeworkMission } from '@/ai/schemas/monoconsigne.schema';
import type { LessonVisual } from '@/engines/lesson-visual/recipe';
import { explicitAiBan, isFreeAnswer, missionAiBan } from './homeworkAnswer';

export const paperLine = 'Réponse sur papier';
export function isPaperLine(step: number, line?: string) {
  return line === step + ') ' + paperLine;
}

export function paperWithContext(line: string) {
  // La photo peut elle-même montrer les données de l'exercice.
  const request = line + '\nSi les données nécessaires ne sont pas visibles sur la photo, indique que tu ne peux pas vérifier.';
  return request.length <= 381 ? request : undefined;
}

export function paperTask(mission: SlicedHomeworkMission, step: MonoconsigneStep) {
  if (
    mission.aidsSource !== 'agent' ||
    mission.homeworkMode === 'organize_only' ||
    mission.observatory ||
    step.parentAnswerRule ||
    step.visualOutput === 'submit' ||
    missionAiBan(mission)
  )
    return;
  const context = stepContext(mission, step);
  const line = context.instruction;
  if (/\b(?:qcm|vrai ou faux|coche|clique|écoute|enregistre ta voix|lis à voix haute)\b/iu.test(line)) return;
  const visual = step.visual;
  if (
    visual?.kind === 'learning_activity' &&
    visual.response &&
    !['short_text', 'number'].includes(visual.response.type)
  )
    return;
  if (
    !isFreeAnswer(mission, step) &&
    !(
      step.stepKind === 'check' &&
      (step.visualOutput === 'paper' ||
        /papier|cahier|feuille|fiche|trac[eé]|dessin|construi|place |schéma|carte|légende|complète|écris|recopi|calcul|reprodui|colori|reli[eé]|graphique|annot[eé]|diagramme|tableau|représente/iu.test(
          line,
        ))
    )
  )
    return;
  const task = visual?.kind === 'learning_activity' ? paperVisualTask(visual) : undefined;
  const full = task && !line.includes(task) ? line + '\n' + task : line;
  if (full.length > 381) return;
  return context.mode === 'missing' && !task ? paperWithContext(full) : full;
}

export function paperVisualTask(visual?: LessonVisual) {
  if (visual?.kind === 'perpendicular_bisector')
    return 'Construis la médiatrice du segment indiqué sur ta feuille.';
  if (visual?.kind !== 'learning_activity') return;
  const { activity, response, instruction } = visual;
  if (
    response
      ? !['short_text', 'number'].includes(response.type)
      : !['geometry', 'map', 'diagram', 'graph', 'annotation', 'solid_net', 'perspective'].includes(
          activity.type,
        )
  )
    return;
  const text = response && response.prompt !== instruction ? instruction + '\n' + response.prompt : instruction;
  if (!explicitAiBan(text)) return text;
}

// Une vérification préalable ne contient pas de photo. Le client ne choisit ni consigne, ni règle, ni modèle.
const num = z.number().int().positive();
const target = z.union([
  z.object({ missionId: z.string().min(1).max(160), step: num.max(5) }).strict(),
  z
    .object({
      lessonId: z.string().min(1).max(160),
      revision: z.number().int().nonnegative(),
      question: z.union([num, z.literal('role'), z.object({ recall: z.number().int().nonnegative() }).strict()]),
    })
    .strict(),
]);
export type PaperTarget = z.infer<typeof target>;
export const paperInput = z
  .object({
    child: z.string().min(1).max(100),
    paper: target,
    submission: z
      .object({
        confirmed: z.literal(true),
        jpeg: z
          .string()
          .min(100)
          .max(490000)
          .regex(/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+=*$/),
      })
      .strict()
      .optional(),
  })
  .strict();

const words = (max: number) =>
  z
    .string()
    .trim()
    .min(2)
    .max(max)
    .refine((t) => !/[\p{Cc}\p{Cf}<>@]|https?:|www\.|\b(?:idiot|nul|stupide|incapable)\b/iu.test(t));
const point = z.number().finite().min(0).max(100);
export const paperFeedback = z
  .object({
    status: z.enum(['solide', 'incomplet', 'erreur', 'formulation', 'incertain', 'reprendre']),
    explanation: words(400),
    hint: words(260),
    marks: z
      .array(z.object({ x: point, y: point, label: words(145), kind: z.enum(['acquis', 'revoir']) }).strict())
      .max(3),
  })
  .strict()
  .refine(
    (v) =>
      ((v.status !== 'incertain' && v.status !== 'reprendre') || v.marks.length === 0) &&
      (v.status !== 'solide' || v.marks.every((mark) => mark.kind === 'acquis')),
  );
export type PaperFeedback = z.infer<typeof paperFeedback>;
