import type { ProjectObservation, ProjectRecord } from './types';
import { z } from 'zod';
import { recordedCue } from '@/engines/journey/rehearsal';

/** Les traces sont déclarées volontairement ; leur présence n'évalue aucune compétence. */
export const JOURNEY_LIMITS = Object.freeze({ sessions: 30, feedback: 30, comparisons: 20, tests: 30, exports: 30 });
export type JourneyStage = 'curiosity' | 'active' | 'paused' | 'complete';
export type JourneyRole = 'builder' | 'tester' | 'presenter' | 'observer';
const stageBeat = z.enum(['before', 'entrance', 'after']);
export type StageBeat = z.infer<typeof stageBeat>;
const takeOrigin = z.enum(['local', 'external-history', 'adapted']);
const previousTake = z.object({ beat: stageBeat, cue: stageBeat.optional(), provenance: takeOrigin.optional() }).strict()
  .refine(take => !take.cue || stageBeat.options.indexOf(take.cue) <= stageBeat.options.indexOf(take.beat), 'Le signal dépasse la fin de cet essai.');
const rehearsalSchema = z.object({
  role: z.enum(['observe', 'direct']),
  beat: stageBeat,
  cue: stageBeat.optional(),
  provenance: takeOrigin.optional(),
  previousTake: previousTake.optional(),
  previousCue: z.union([stageBeat, z.literal('silent')]).optional(),
  hint: z.boolean(),
}).strict().superRefine(({ role, beat, cue }, ctx) => {
  if (cue && (role === 'observe' || stageBeat.options.indexOf(cue) > stageBeat.options.indexOf(beat))) {
    ctx.addIssue({ code: 'custom', path: ['cue'], message: 'Le signal doit avoir été joué par l’enfant à un moment déjà atteint.' });
  }
});
export type Rehearsal = z.infer<typeof rehearsalSchema>;
export interface JourneyDrawing { cells: string; caption: string }
export interface JourneyMilestone { id: string; title: string; done: boolean }
export interface JourneyCuriosity { kind: 'observation' | 'question' | 'problem'; text: string; forWhom: string; unknown: string; drawing: JourneyDrawing | null }
export interface JourneyArtifact { text: string; drawing: JourneyDrawing | null }
export interface JourneyPresentation { need: string; result: string; test: string; correction: string; help: string; limit: string }
export interface JourneyPresentationSelection { includeCurrentRehearsal?: boolean; rehearsalVersionIds?: string[]; sections: (keyof JourneyPresentation)[]; versionIds: string[]; testIds: string[]; observationIds: string[]; contributionIds: string[] }
export interface JourneySessionInput { note: string; nextAction: string; role: JourneyRole }
export interface JourneyFeedbackInput { observation: string; difficulty: string; suggestion: string }
export interface JourneyFeedbackDecisionInput { choice: 'accepted' | 'adapted' | 'declined'; reason: string; change: string }
export interface JourneyComparisonInput {
  criteria: string[];
  solutions: { id: string; label: string; assessments: string[] }[];
  chosenSolutionId: string;
  reason: string;
}
export interface JourneyTestInput { mode: 'simulation' | 'physical' | 'other'; prediction: string; observed: string; explanation: string }
interface JourneyTrace { id: string; createdAt: string; provenance: 'local' | 'external-history' }
export interface JourneySession extends JourneyTrace, JourneySessionInput { versionId: string }
export interface JourneyFeedback extends JourneyTrace, JourneyFeedbackInput {
  receivedVersionId: string;
  author: 'close-person' | 'external';
  source: 'reported';
  decision?: JourneyFeedbackDecisionInput & { versionId: string; decidedAt: string };
}
export interface JourneyComparison extends JourneyTrace, JourneyComparisonInput { versionId: string }
export interface JourneyTest extends JourneyTrace, JourneyTestInput { versionId: string; source: 'reported'; aids: string[] }
export interface JourneyExport extends JourneyTrace { selection: JourneyPresentationSelection; mode: 'local-file' }
export interface JourneyDraft {
  stage: JourneyStage;
  rehearsal?: Rehearsal;
  participation?: { own: string; help: string };
  curiosity: JourneyCuriosity;
  outcome: string;
  milestones: JourneyMilestone[];
  artifact: JourneyArtifact;
  role: JourneyRole;
  sessions: JourneySession[];
  feedback: JourneyFeedback[];
  comparisons: JourneyComparison[];
  tests: JourneyTest[];
  exports?: JourneyExport[];
  presentation: JourneyPresentation;
  presentationSelection?: JourneyPresentationSelection;
  familyExplanation?: { topic: string; helpContributionId?: string };
  pendingFeedback?: JourneyFeedbackInput;
  pendingSession?: JourneySessionInput;
  pendingTest?: JourneyTestInput;
  pendingComparison?: JourneyComparisonInput;
  pendingPlan?: JourneyPlanInput;
  pendingDecision?: JourneyFeedbackDecisionInput & { feedbackId: string };
}
/** Compare ce que le public peut lire, voir ou entendre lors de la prise. */
export function sameJourneyRealization(a: JourneyDraft, b: JourneyDraft): boolean {
  const signature = (journey: JourneyDraft) => {
    const { text, drawing } = journey.artifact;
    const take = journey.rehearsal;
    return [text, drawing?.cells, drawing?.caption, take?.beat, take && recordedCue(take)];
  };
  return JSON.stringify(signature(a)) === JSON.stringify(signature(b));
}

export function meaningfulDrawing(drawing: JourneyDrawing | null): drawing is JourneyDrawing {
  return !!drawing && (/[1-5]/.test(drawing.cells) || !!drawing.caption.trim());
}

/** A new decision requires a change to the child's work. Old archives retain their original validation. */
export function samePersonalRealization(a: JourneyDraft, b: JourneyDraft): boolean {
  const signature = (journey: JourneyDraft) => {
    const { text, drawing } = journey.artifact;
    const take = journey.rehearsal?.role === 'direct' ? journey.rehearsal : null;
    return [text.trim(), meaningfulDrawing(drawing) ? [drawing.cells, drawing.caption.trim()] : null,
      take && (take.beat !== 'before' || take.cue) ? [take.beat, take.cue ?? null] : null];
  };
  return JSON.stringify(signature(a)) === JSON.stringify(signature(b));
}

export interface JourneyPlanInput { outcome: string; milestones: JourneyMilestone[]; nextAction: string }

const id = z.string().min(1).max(160);
const date = z.string().datetime({ offset: true });
const short = z.string().max(500);
const text = z.string().max(4_000);
const filled = text.refine((value) => value.trim().length > 0, 'Il manque une réponse. Remplis toutes les cases, puis réessaie.');
const provenance = z.enum(['local', 'external-history']);
export const journeyDrawingSchema = z.object({ cells: z.string().length(64).regex(/^[0-5]{64}$/, 'Le dessin attend une grille de 8 × 8 cases.'), caption: short }).strict();
const milestone = z.object({ id, title: short.refine((value) => value.trim().length > 0, 'Donne un nom à chaque étape.'), done: z.boolean() }).strict();
const role = z.enum(['builder', 'tester', 'presenter', 'observer']);
const sessionFields = z.object({ note: text, nextAction: short, role }).strict();
export const journeySessionInputSchema = sessionFields.extend({ note: filled, nextAction: short.refine((value) => value.trim().length > 0, 'Écris ce que tu feras la prochaine fois.') });
const feedbackFields = z.object({ observation: text, difficulty: text, suggestion: text }).strict();
export const journeyFeedbackInputSchema = feedbackFields.extend({ observation: filled, difficulty: filled, suggestion: filled });
export const journeyFeedbackDecisionInputSchema = z.object({ choice: z.enum(['accepted', 'adapted', 'declined']), reason: filled, change: text }).strict().superRefine((value, ctx) => {
  if (value.choice !== 'declined' && !value.change.trim()) ctx.addIssue({ code: 'custom', message: 'Écris ce que tu as changé après cet avis.' });
});
const comparisonFields = z.object({
  criteria: z.array(short).max(5),
  solutions: z.array(z.object({ id, label: short, assessments: z.array(text).max(5) }).strict()).max(4),
  chosenSolutionId: z.string().max(160), reason: text,
}).strict();
export const journeyComparisonInputSchema = comparisonFields.superRefine((value, ctx) => {
  if (value.criteria.length < 1 || value.criteria.some((item) => !item.trim()) || value.solutions.length < 2 || !value.reason.trim()) ctx.addIssue({ code: 'custom', message: 'Note au moins deux solutions et un critère, puis explique ton choix.' });
  if (new Set(value.solutions.map((item) => item.id)).size !== value.solutions.length || !value.solutions.some((item) => item.id === value.chosenSolutionId)) ctx.addIssue({ code: 'custom', message: 'Choisis une des solutions que tu compares.' });
  if (value.solutions.some((item) => !item.label.trim() || item.assessments.length !== value.criteria.length || item.assessments.some((assessment) => !assessment.trim()))) ctx.addIssue({ code: 'custom', message: 'Écris quelques mots pour chaque solution et chaque critère.' });
});
const testFields = z.object({ mode: z.enum(['simulation', 'physical', 'other']), prediction: text, observed: text, explanation: text }).strict();
export const journeyTestInputSchema = testFields.extend({ prediction: filled, observed: filled });
const trace = { id, createdAt: date, provenance };
export const journeyPresentationSelectionSchema = z.object({ includeCurrentRehearsal: z.boolean().optional(), rehearsalVersionIds: z.array(id).max(100).optional(), sections: z.array(z.enum(['need', 'result', 'test', 'correction', 'help', 'limit'])).max(6), versionIds: z.array(id).max(100), testIds: z.array(id).max(JOURNEY_LIMITS.tests), observationIds: z.array(id).max(200), contributionIds: z.array(id).max(100) }).strict();
const session = journeySessionInputSchema.extend({ ...trace, versionId: id });
const feedback = journeyFeedbackInputSchema.extend({ ...trace, receivedVersionId: id, author: z.enum(['close-person', 'external']), source: z.literal('reported'), decision: z.object({ choice: z.enum(['accepted', 'adapted', 'declined']), reason: filled, change: text, versionId: id, decidedAt: date }).strict().optional() });
const comparison = comparisonFields.extend({ ...trace, versionId: id }).superRefine((value, ctx) => { const checked = journeyComparisonInputSchema.safeParse({ criteria: value.criteria, solutions: value.solutions, chosenSolutionId: value.chosenSolutionId, reason: value.reason }); if (!checked.success) ctx.addIssue({ code: 'custom', message: 'Comparaison enregistrée invalide.' }); });
const test = journeyTestInputSchema.extend({ ...trace, versionId: id, source: z.literal('reported'), aids: z.array(short).max(30) });
export const journeyPlanInputSchema = z.object({ outcome: filled, milestones: z.array(milestone).min(2).max(5), nextAction: short.refine((value) => value.trim().length > 0, 'Écris la prochaine chose à faire.') }).strict().superRefine((value, ctx) => {
  if (new Set(value.milestones.map((item) => item.id)).size !== value.milestones.length) ctx.addIssue({ code: 'custom', message: 'Deux étapes se confondent. Supprime l’une des deux, puis ajoute-la à nouveau.' });
});
export const journeyDraftSchema = z.object({
  stage: z.enum(['curiosity', 'active', 'paused', 'complete']),
  rehearsal: rehearsalSchema.optional(),
  participation: z.object({ own: text, help: text }).strict().optional(),
  curiosity: z.object({ kind: z.enum(['observation', 'question', 'problem']), text, forWhom: text, unknown: text, drawing: journeyDrawingSchema.nullable() }).strict(),
  outcome: text, milestones: z.array(milestone).max(5),
  artifact: z.object({ text, drawing: journeyDrawingSchema.nullable() }).strict(), role,
  sessions: z.array(session).max(JOURNEY_LIMITS.sessions), feedback: z.array(feedback).max(JOURNEY_LIMITS.feedback), comparisons: z.array(comparison).max(JOURNEY_LIMITS.comparisons), tests: z.array(test).max(JOURNEY_LIMITS.tests),
  exports: z.array(z.object({ ...trace, selection: journeyPresentationSelectionSchema, mode: z.literal('local-file') }).strict()).max(JOURNEY_LIMITS.exports).optional(),
  presentation: z.object({ need: text, result: text, test: text, correction: text, help: text, limit: text }).strict(),
  presentationSelection: journeyPresentationSelectionSchema.optional(),
  familyExplanation: z.object({ topic: z.union([z.literal('story'), z.string().regex(/^COMP-(?:0[1-9]|1[0-9]|20)$/)]), helpContributionId: id.optional() }).strict().optional(),
  pendingFeedback: feedbackFields.optional(), pendingSession: sessionFields.optional(), pendingTest: testFields.optional(), pendingComparison: comparisonFields.optional(),
  pendingPlan: z.object({ outcome: text, milestones: z.array(z.object({ id, title: short, done: z.boolean() }).strict()).max(5), nextAction: short }).strict().optional(),
  pendingDecision: z.object({ feedbackId: id, choice: z.enum(['accepted', 'adapted', 'declined']), reason: text, change: text }).strict().optional(),
}).strict().superRefine((value, ctx) => {
  if (value.stage === 'curiosity' ? value.milestones.length !== 0 : value.milestones.length < 2 || !value.outcome.trim()) ctx.addIssue({ code: 'custom', message: 'Pour un projet, écris le résultat voulu et au moins deux étapes.' });
  const ids = [...value.milestones, ...value.sessions, ...value.feedback, ...value.comparisons, ...value.tests, ...value.exports ?? []].map((item) => item.id);
  if (new Set(ids).size !== ids.length) ctx.addIssue({ code: 'custom', message: 'Identifiant de trace ou de jalon répété.' });
  for (const item of value.feedback) {
    if (item.provenance === 'external-history' && item.author !== 'external') ctx.addIssue({ code: 'custom', message: 'Un retour importé doit garder sa provenance externe.' });
    if (item.decision && item.decision.choice !== 'declined' && !item.decision.change.trim()) ctx.addIssue({ code: 'custom', message: 'Une décision acceptée ou adaptée doit décrire une modification.' });
  }
});

export function createInitialJourneyDraft(): JourneyDraft {
  return { stage: 'curiosity', curiosity: { kind: 'question', text: '', forWhom: '', unknown: '', drawing: null }, outcome: '', milestones: [], artifact: { text: '', drawing: null }, role: 'builder', sessions: [], feedback: [], comparisons: [], tests: [], exports: [], presentation: { need: '', result: '', test: '', correction: '', help: '', limit: '' } };
}

export function familyExplanation(record: ProjectRecord, draft = record.draft) {
  const choice = draft.journey?.familyExplanation;
  const result = 'Compréhension non évaluée. ' + draft.explanation.trim();
  const saved = record.observations.find(o => o.provenance === 'local' && o.author === 'child' && o.taskType === 'explanation'
    && o.result === result && (choice ? familyExplanationTopic(record, o) === choice.topic : true) && o.helpContributionId === choice?.helpContributionId
    && JSON.stringify(o.aids) === JSON.stringify(draft.aids));
  return { result, saved };
}

/** Early notebooks classified every family story under feedback without asking the child. */
export function familyExplanationTopic(record: ProjectRecord, item: ProjectObservation): string {
  if (record.kind === 'journey' && item.competenceId === 'COMP-19' && item.taskType === 'explanation') {
    const version = record.versions.find(version => version.id === item.versionId);
    if (version?.reason === 'Explication de ma démarche' && !version.draft.journey?.familyExplanation) return 'story';
  }
  return item.competenceId;
}
