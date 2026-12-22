import { z } from 'zod';
import { childKey, lessonDraftSchema, missionDraftSchema, text } from '@/shared/agent/schema';
import { visibleDrafts } from './lesson-library';
import { AgentError, transaction } from './storage';

// Only offer bounded text fields. No JSON paths, answers, identifiers,
// publishing options, image assets or replacement of a whole exercise.
const stop = lessonDraftSchema.shape.stopovers.element.shape;
const step = missionDraftSchema.shape.steps.element.shape;
const nonempty = (o: object) => Object.keys(o).length > 0;
const lessonText = z.object({
  summary: stop.summary, example: stop.example, memory_hook: stop.memory_hook, key_point: stop.key_point,
  fog_question: stop.fog_question, fog_hint: stop.fog_hint,
}).partial().strict().refine(nonempty, 'Précisez le texte à modifier.').meta({ minProperties: 1 });
const missionText = z.object({
  instruction: step.instruction, instruction_short: step.instruction_short, hints: step.hints,
  self_check: step.self_check, starter: step.starter, starter_bivouac: step.starter_bivouac,
}).partial().strict().refine(nonempty, 'Précisez le texte à modifier.').meta({ minProperties: 1 });

export const sectionEdit = z.object({
  child: childKey, draft_id: text(80), expected_version: z.number().int().positive(),
  request_id: z.string().uuid(), dry_run: z.boolean().optional(),
  section: z.number().int().min(1).max(5).describe('Numéro de l’étape ou de l’escale, à partir de 1.'),
  lesson: lessonText.optional().describe('Seulement les textes de cette escale à remplacer.'),
  mission: missionText.optional().describe('Seulement les textes de cette étape à remplacer.'),
}).strict().refine(q => !!q.lesson !== !!q.mission, 'Donnez soit lesson soit mission.').meta({
  if: { required: ['mission'] }, then: { not: { required: ['lesson'] } }, else: { required: ['lesson'] },
});
export type SectionEdit = z.infer<typeof sectionEdit>;

// Build the full candidate under a read lock. The ordinary save path validates
// it and rechecks status, owner and version in its own write transaction.
export async function expandSectionEdit(q: SectionEdit) {
  return transaction(async data => {
    const d = data.drafts.find(row => row.child === q.child && row.id === q.draft_id);
    if (!d || !(await visibleDrafts(data.drafts, [d], false)).length)
      throw new AgentError('Fiche introuvable. Relire list_drafts.', 404);
    if (d.status !== 'draft') throw new AgentError('Seul un brouillon non envoyé est modifiable. Relire list_drafts.', 409);
    if (d.version !== q.expected_version && (q.dry_run || !data.requests[q.request_id]))
      throw new AgentError('La version a changé. Relire list_drafts avant de continuer.', 409);
    const p = d.payload;
    if ('observatory' in p) throw new AgentError('Utilisez create_observatory_draft pour modifier une simulation.');
    if (d.feedback?.section && d.feedback.section !== q.section)
      throw new AgentError('Le parent a désigné un autre passage. Relisez change_request.');
    const revision = { request_id: q.request_id, dry_run: q.dry_run, expected_version: q.expected_version, replaces_draft_id: d.id };
    const i = q.section - 1;
    if ('stopovers' in p && q.lesson && p.stopovers[i]) {
      const stopovers = p.stopovers.slice();
      stopovers[i] = { ...stopovers[i], ...q.lesson };
      return { ...p, ...revision, stopovers };
    }
    if ('steps' in p && q.mission && p.steps[i]) {
      const steps = p.steps.slice();
      steps[i] = { ...steps[i], ...q.mission };
      if (d.answerTests?.some(t => t.step === q.section) &&
          (steps[i].instruction !== p.steps[i].instruction || steps[i].starter !== p.steps[i].starter))
        throw new AgentError('Cette consigne a des essais de réponse. Utilisez create_mission_draft avec les essais à rejouer.');
      return { ...p, ...revision, steps };
    }
    throw new AgentError('Vérifiez le type de fiche et le numéro du passage dans list_drafts.');
  }, { write: false });
}
