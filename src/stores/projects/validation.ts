import { z } from 'zod';
import { ENGINE_VERSION, getProgrammingActivity, validateProgram, validateScene, type Program, type Scene } from '@/engines/programming';
import { validateDataLabDraft, type DataLabDraft } from '@/engines/data-lab';
import { ProjectStorageError, type ProjectDraft, type ProjectRecord } from './types';
import { hardwareDraftSchema } from './hardware';
import { samePersonalRealization, sameJourneyRealization, journeyDraftSchema, type JourneyPresentationSelection } from './journey';
import { DELEGATION_HISTORY_LIMIT, DELEGATION_PROGRAM_LIMITS, delegationDecisionSchema, sameProgramExactly, sameProgramMeaning } from './delegation';
import { authorizedDecisionSchema } from './delegation-authorized';
import { authorizedCanonicalJson } from '@/engines/delegation/authorized-preparation';

/** Limites du format 1, appliquées également avant chaque écriture locale. */
export const PROJECT_LIMITS = Object.freeze({
  bytes: 2 * 1024 * 1024,
  depth: 32,
  versions: 100,
  trials: 200,
  observations: 200,
  contributions: 100,
  projectsPerOwner: 100,
});
export const PROJECT_EXPORT_FORMAT = 'precepteur-project' as const;
export const PROJECT_EXPORT_VERSION = 1 as const;
export const PROJECT_DATA_LAB_EXPORT_VERSION = 2 as const;
export const PROJECT_HARDWARE_EXPORT_VERSION = 3 as const;
export const PROJECT_JOURNEY_EXPORT_VERSION = 4 as const;
export const PROJECT_DELEGATION_EXPORT_VERSION = 5 as const;
export const PROJECT_AUTHORIZED_DELEGATION_EXPORT_VERSION = 6 as const;
export const PROJECT_STUDIO_POSTCARD_EXPORT_VERSION = 7 as const;
const id = z.string().min(1).max(160);
const date = z.string().datetime({ offset: true });
const short = z.string().max(500);
const text = z.string().max(4_000);
const postcardText = z.string().max(100_000);
const source = z.enum(['dojo', 'studio', 'echo']);
const aids = z.array(short).max(30);
const program = z.custom<Program>((value) => validateProgram(value).valid, 'Programme invalide');
const scene = z.custom<Scene>((value) => validateScene(value).valid, 'Scène invalide');
const dataLab = z.custom<DataLabDraft>().superRefine((value, ctx) => {
  const checked = validateDataLabDraft(value);
  if (!checked.valid) ctx.addIssue({ code: 'custom', message: checked.error.message });
});
const draftSchema = z.object({
  program: program.nullable(),
  scene: scene.nullable(),
  phase: short,
  entrySource: source,
  brief: z.object({ destination: text, constraint: text, success: text }).strict(),
  prediction: text,
  explanation: text,
  comparison: z.string().max(1500).optional(),
  contributionDraft: z.object({ kind: z.enum(['child', 'adult', 'ai']), text: z.string().max(1500) }).strict().optional(),
  aids,
  nextAction: short,
  selectedBlockId: id.nullable(),
  echo: z.object({ dueAt: date, prompt: text, completedAt: date.optional(), report: text.optional(), followupProjectId: id.optional() }).strict().nullable(),
  historical: z.object({
    brief: postcardText, concept: z.string().max(300_000), selectedSketch: short, actions: z.array(short).max(50),
    creationTitleFr: postcardText.optional(), adaptationReelFr: postcardText.optional(),
    projectTextFr: postcardText.optional(), rejectedDetailFr: postcardText.optional(),
    reviewedChoicesFr: z.array(postcardText).max(50).optional(),
    croquis: z.array(z.string().regex(/^[a-z]+\|M(?:[0-9.Ll M-])+$/u).max(5_000)).max(80).optional(),
  }).strict().optional(),
  dataLab: dataLab.optional(),
  hardware: hardwareDraftSchema.optional(),
  journey: journeyDraftSchema.optional(),
}).strict().superRefine((value, ctx) => {
  if (value.journey) {
    if (value.program !== null || value.scene !== null || value.historical || value.dataLab || value.hardware) ctx.addIssue({ code: 'custom', message: 'Un carnet de projet long conserve ses propres réalisations sans mélanger les autres ateliers.' });
  } else if (value.hardware) {
    if (value.program !== null || value.scene !== null || value.historical || value.dataLab) ctx.addIssue({ code: 'custom', message: 'Un atelier matériel conserve son programme lumineux sans mélanger les autres types de projet.' });
  } else if (value.dataLab) {
    if (value.program !== null || value.scene !== null || value.historical) ctx.addIssue({ code: 'custom', message: 'Un laboratoire de données ne contient ni programme de Cap ni carte historique.' });
  } else if ((value.program === null) !== (value.scene === null) || (value.program === null && !value.historical) || (value.program !== null && value.historical)) {
    ctx.addIssue({ code: 'custom', message: 'Programme et scène attendus ensemble ; les cartes historiques restent sans programme.' });
  }
});
const versionSchema = z.object({ id, parentId: id.nullable(), restoredFromId: id.optional(), draft: draftSchema, reason: short, createdAt: date }).strict();
const provenance = z.enum(['local', 'external-history']);
const world = z.object({ x: z.number().int().min(0).max(100), y: z.number().int().min(0).max(100), direction: z.enum(['north', 'east', 'south', 'west']), signal: z.boolean(), variable: z.number().int().min(-999).max(999) }).strict();
const trialSchema = z.object({
  id, versionId: id, prediction: text, expected: text,
  observed: z.object({ state: world, steps: z.number().int().min(0).max(1000), signalChanges: z.number().int().min(0).max(1000), status: z.enum(['ready', 'running', 'completed', 'error']) }).strict(),
  engineVersion: z.literal(ENGINE_VERSION), errors: z.array(text).max(20), createdAt: date, provenance,
}).strict();
const observationSchema = z.object({
  id, versionId: id, trialId: id.optional(), competenceId: z.union([z.literal('story'), z.string().regex(/^COMP-(?:0[1-9]|1[0-9]|20)$/)]), helpContributionId: id.optional(),
  context: source, taskType: z.enum(['prediction', 'execution', 'explanation', 'repair', 'variant', 'comparison']), result: text, aids,
  author: z.enum(['child', 'adult', 'application', 'external']), createdAt: date, provenance, credit: z.boolean(),
}).strict();
const contributionSchema = z.object({ id, kind: z.enum(['child', 'adult', 'ai']), part: short, description: text, createdAt: date, provenance, versionId: id.optional(), trialId: id.optional() }).strict();
export const projectSchema = z.object({
  id, ownerId: id, title: postcardText, activityId: id, contentVersion: id, status: z.enum(['active', 'historical']), revision: z.number().int().min(0),
  kind: z.enum(['data-lab', 'hardware', 'journey']).optional(),
  currentVersionId: id, draft: draftSchema, savedAt: date, createdAt: date, updatedAt: date,
  versions: z.array(versionSchema).min(1).max(PROJECT_LIMITS.versions, 'Un projet peut garder 100 versions, pas plus. Télécharge une copie, puis commence un nouveau projet.'), trials: z.array(trialSchema).max(PROJECT_LIMITS.trials, 'Ce projet contient déjà 200 essais, c’est le maximum. Télécharge une copie, puis commence un nouveau projet.'),
  observations: z.array(observationSchema).max(PROJECT_LIMITS.observations, 'Ce projet contient déjà 200 notes, c’est le maximum. Télécharge une copie, puis commence un nouveau projet.'), contributions: z.array(contributionSchema).max(PROJECT_LIMITS.contributions, 'Ce projet contient déjà 100 aides notées, c’est le maximum. Télécharge une copie, puis commence un nouveau projet.'),
  delegationDecisions: z.array(delegationDecisionSchema).min(1).max(DELEGATION_HISTORY_LIMIT).optional(),
  authorizedDelegationDecisions: z.array(authorizedDecisionSchema).min(1).max(DELEGATION_HISTORY_LIMIT).optional(),
  importedFromFile: z.literal(true).optional(),
  notebookNumber: z.number().int().positive().safe().optional(),
  rehearsalNumber: z.number().int().positive().safe().optional(),
  legacyKey: id.optional(),
  legacyEnrichedAtRevision: z.number().int().positive().optional(),
}).strict();
export const exportedProjectSchema = projectSchema.omit({ ownerId: true, notebookNumber: true, rehearsalNumber: true, legacyKey: true, legacyEnrichedAtRevision: true });
export function projectExportVersion(project: Pick<ProjectRecord, 'kind' | 'draft' | 'versions' | 'delegationDecisions' | 'authorizedDelegationDecisions'>) {
  if (project.authorizedDelegationDecisions) return PROJECT_AUTHORIZED_DELEGATION_EXPORT_VERSION;
  if (project.delegationDecisions) return PROJECT_DELEGATION_EXPORT_VERSION;
  if (project.kind === 'journey') return PROJECT_JOURNEY_EXPORT_VERSION;
  if (project.kind === 'hardware') return PROJECT_HARDWARE_EXPORT_VERSION;
  if (project.kind === 'data-lab') return PROJECT_DATA_LAB_EXPORT_VERSION;
  const enriched = [project.draft, ...project.versions.map(({ draft }) => draft)].some(({ historical }) =>
    historical && (historical.creationTitleFr !== undefined || historical.adaptationReelFr !== undefined ||
      historical.projectTextFr !== undefined || historical.rejectedDetailFr !== undefined ||
      historical.reviewedChoicesFr !== undefined || historical.croquis !== undefined));
  return enriched ? PROJECT_STUDIO_POSTCARD_EXPORT_VERSION : PROJECT_EXPORT_VERSION;
}

export const envelopeSchema = z.object({ format: z.literal(PROJECT_EXPORT_FORMAT), version: z.union([
  z.literal(PROJECT_EXPORT_VERSION), z.literal(PROJECT_DATA_LAB_EXPORT_VERSION), z.literal(PROJECT_HARDWARE_EXPORT_VERSION),
  z.literal(PROJECT_JOURNEY_EXPORT_VERSION), z.literal(PROJECT_DELEGATION_EXPORT_VERSION),
  z.literal(PROJECT_AUTHORIZED_DELEGATION_EXPORT_VERSION), z.literal(PROJECT_STUDIO_POSTCARD_EXPORT_VERSION),
]), exportedAt: date, project: exportedProjectSchema }).strict().superRefine((value, ctx) => {
  if (value.version !== projectExportVersion(value.project)) ctx.addIssue({ code: 'custom', message: 'Cette version de fichier ne correspond pas à son contenu.' });
});
export type ProjectEnvelope = z.infer<typeof envelopeSchema>;

/** Parcours itératif avant les validateurs récursifs, y compris sur les objets d'API. */
function validateJson(value: unknown): void {
  const stack: { value: unknown; depth: number }[] = [{ value, depth: 0 }];
  let visited = 0;
  while (stack.length) {
    const item = stack.pop()!;
    if (++visited > PROJECT_LIMITS.bytes || item.depth > PROJECT_LIMITS.depth) throw invalid('Ce projet est trop grand pour être gardé. Retire une partie de ton travail, puis réessaie.');
    if (item.value === null || ['string', 'boolean'].includes(typeof item.value)) continue;
    if (typeof item.value === 'number' && Number.isFinite(item.value)) continue;
    if (typeof item.value !== 'object' || (!Array.isArray(item.value) && Object.getPrototypeOf(item.value) !== Object.prototype && Object.getPrototypeOf(item.value) !== null)) throw invalid('Ce projet contient une donnée qui ne peut pas être gardée.');
    for (const [key, child] of Object.entries(item.value)) {
      if (['__proto__', 'constructor', 'prototype'].includes(key)) throw invalid('Ce projet contient une donnée qui ne peut pas être gardée.');
      stack.push({ value: child, depth: item.depth + 1 });
    }
  }
  if (new TextEncoder().encode(JSON.stringify(value)).byteLength > PROJECT_LIMITS.bytes) throw invalid('Ce projet est trop gros : il dépasse 2 Mo. Télécharge une copie, puis commence un nouveau projet.');
}
export function invalid(message: string): ProjectStorageError { return new ProjectStorageError('invalid', message); }
export function validateDraft(value: unknown): ProjectDraft {
  validateJson(value);
  const result = draftSchema.safeParse(value);
  if (!result.success) throw invalid(result.error.issues[0]?.message ?? 'Ton travail n’a pas pu être enregistré. Reviens en arrière sur ton dernier changement, puis réessaie.');
  return result.data;
}
export function validateJourneySelection(record: ProjectRecord, selection: JourneyPresentationSelection,
  versionMap = new Map(record.versions.map(v => [v.id, v]))) {
  const available = { versionIds: versionMap, testIds: new Set(record.draft.journey!.tests.map((item) => item.id)), observationIds: new Set(record.observations.map((item) => item.id)), contributionIds: new Set(record.contributions.map((item) => item.id)) };
  for (const key of ['versionIds', 'testIds', 'observationIds', 'contributionIds'] as const) if (selection[key].some((id) => !available[key].has(id)) || new Set(selection[key]).size !== selection[key].length) throw invalid('Une partie choisie pour ta présentation n’est plus dans le projet. Refais ton choix.');
  const takes = selection.rehearsalVersionIds ?? [];
  if (new Set(takes).size !== takes.length || takes.some(id => !versionMap.get(id)?.draft.journey?.rehearsal)) throw invalid('Une répétition choisie pour ta présentation n’est plus dans le projet. Refais ton choix.');
  if (new Set(selection.sections).size !== selection.sections.length) throw invalid('Une partie de ta présentation est choisie deux fois. Refais ton choix.');
}

export function validateProject(value: unknown): ProjectRecord {
  validateJson(value);
  // Réserve l'enveloppe d'export afin qu'un projet accepté localement reste exportable.
  if (new TextEncoder().encode(JSON.stringify(value)).byteLength > PROJECT_LIMITS.bytes - 1024) throw invalid('Ce projet est trop gros : il dépasse 2 Mo. Télécharge une copie, puis commence un nouveau projet.');
  const result = projectSchema.safeParse(value);
  if (!result.success) throw invalid(result.error.issues[0]?.message ?? 'Projet invalide.');
  const record = result.data;
  if (record.status !== 'historical' && !short.safeParse(record.title).success) throw invalid('Le titre du projet est trop long. Raccourcis-le.');
  const ids = new Set<string>();
  for (const item of [...record.versions, ...record.trials, ...record.observations, ...record.contributions, ...(record.delegationDecisions ?? []), ...(record.authorizedDelegationDecisions ?? [])]) {
    if (ids.has(item.id) || item.id === record.id) throw invalid('Identifiant interne répété.');
    ids.add(item.id);
  }
  for (const draft of [record.draft, ...record.versions.map((version) => version.draft)]) {
    if (!draft.hardware) continue;
    for (const trace of [...draft.hardware.simulations, ...draft.hardware.measurements, ...draft.hardware.transferReports]) {
      if (ids.has(trace.id) || trace.id === record.id) throw invalid('Un identifiant du carnet matériel est déjà utilisé par un autre artefact.');
    }
  }
  const versions = new Set(record.versions.map((item) => item.id));
  const trials = new Map(record.trials.map((item) => [item.id, item]));
  if (!versions.has(record.currentVersionId)) throw invalid('Version courante absente.');
  // L'ordre des jalons est topologique : il interdit aussi les cycles.
  const earlier = new Set<string>();
  for (const version of record.versions) {
    if ((version.parentId !== null && !earlier.has(version.parentId)) || (version.restoredFromId && !earlier.has(version.restoredFromId))) throw invalid('Parent de version absent ou cyclique.');
    earlier.add(version.id);
  }
  for (const item of [...record.trials, ...record.observations]) if (!versions.has(item.versionId)) throw invalid('Artefact lié à une version absente.');
  for (const trial of record.trials) {
    const initialScene = record.versions.find((version) => version.id === trial.versionId)?.draft.scene;
    if (!initialScene || trial.observed.state.x >= initialScene.width || trial.observed.state.y >= initialScene.height) throw invalid('État observé hors de la scène de sa version.');
  }
  for (const observation of record.observations) {
    if ((observation.competenceId === 'story' || observation.helpContributionId) && record.kind !== 'journey') throw invalid('Ce récit appartient au Carnet.');
    if (observation.helpContributionId && !record.contributions.some(c => c.id === observation.helpContributionId)) throw invalid('Aide associée absente.');
    if (observation.trialId && trials.get(observation.trialId)?.versionId !== observation.versionId) throw invalid('Observation liée à un essai absent ou à une autre version.');
    if (observation.provenance === 'external-history' && observation.credit) throw invalid('Une observation externe ne peut créditer le destinataire.');
  }
  const decisions = [...record.delegationDecisions ?? [], ...record.authorizedDelegationDecisions ?? []];
  if (decisions.length > DELEGATION_HISTORY_LIMIT) throw invalid('Maximum 20 décisions de délégation au total.');
  if (decisions.length && (record.kind || record.status !== 'active' || !record.draft.program || !record.draft.scene || !getProgrammingActivity(record.activityId))) throw invalid('La délégation de blocs est réservée aux activités de programmation autorisées.');
  const requestIds = new Set<string>();
  const delegatedContributions = new Set<string>();
  const delegatedTrials = new Set<string>();
  const versionMap = new Map(record.versions.map((version) => [version.id, version]));
  const authorizedRuns = new Set<string>(), authorizedClaims = new Set<string>();
  for (const decision of decisions) {
    if (requestIds.has(decision.requestId)) throw invalid('Une demande de délégation possède déjà une décision.');
    requestIds.add(decision.requestId);
    const sourceVersion = versionMap.get(decision.sourceVersionId);
    const resultVersion = versionMap.get(decision.versionId);
    if (!sourceVersion || !resultVersion || decision.sourceVersionId === decision.versionId) throw invalid('Une décision vise une version source ou résultante absente.');
    if (decision.provenance === 'local' && decision.sourceRevision >= record.revision) throw invalid('La révision source doit précéder la décision confirmée.');
    if (decision.decision === 'rejected') {
      if (resultVersion.parentId !== decision.sourceVersionId) throw invalid('Le refus doit conserver un nouveau jalon depuis sa version source.');
      continue;
    }
    const before = versionMap.get(decision.beforeVersionId);
    const trial = trials.get(decision.trialId);
    const contribution = record.contributions.find((item) => item.id === decision.contributionId);
    if ('receipt' in decision) {
      const payload = decision.receipt.payload;
      const runKey = JSON.stringify([payload.installationId, payload.runId]), claimKey = JSON.stringify([payload.installationId, payload.claimId]);
      if (authorizedRuns.has(runKey) || authorizedClaims.has(claimKey) || payload.activityId !== record.activityId
        || !before || authorizedCanonicalJson(before.draft) !== authorizedCanonicalJson(sourceVersion.draft)
        || !sameProgramExactly(decision.appliedProgram, resultVersion.draft.program!)) throw invalid('Reçu autorisé ou liaison de source incohérents.');
      authorizedRuns.add(runKey); authorizedClaims.add(claimKey);
    }
    if (!before || before.parentId !== decision.sourceVersionId || resultVersion.parentId !== before.id || before.id === resultVersion.id || JSON.stringify(before.draft.scene) !== JSON.stringify(resultVersion.draft.scene)) throw invalid('La décision doit préserver le programme avant et après sur la même scène.');
    if (!resultVersion.draft.program || !validateProgram(resultVersion.draft.program, DELEGATION_PROGRAM_LIMITS).valid || (decision.decision === 'accepted' ? !sameProgramExactly(resultVersion.draft.program, decision.proposal.program) : sameProgramMeaning(resultVersion.draft.program, decision.proposal.program))) throw invalid('La décision doit appliquer la proposition exacte ou conserver une adaptation réelle.');
    if (!trial || trial.versionId !== decision.versionId || trial.provenance !== decision.provenance || delegatedTrials.has(trial.id)) throw invalid('L’essai réel lié à cette décision est absent ou incohérent.');
    if (!contribution || contribution.kind !== 'ai' || contribution.versionId !== decision.versionId || contribution.trialId !== trial.id || contribution.provenance !== decision.provenance || delegatedContributions.has(contribution.id)) throw invalid('La contribution IA doit être liée à la version et à son essai.');
    delegatedContributions.add(contribution.id);
    delegatedTrials.add(trial.id);
  }
  for (const contribution of record.contributions) if ((contribution.versionId || contribution.trialId) && !delegatedContributions.has(contribution.id)) throw invalid('Une contribution liée doit appartenir à une décision de délégation cohérente.');
  if (record.kind === 'journey') {
    if (record.status !== 'active' || !record.draft.journey || record.versions.some((version) => !version.draft.journey) || record.trials.length || record.legacyKey) throw invalid('Nature du carnet de projets incohérente.');
    const versionMap = new Map(record.versions.map((version) => [version.id, version]));
    const versionOrder = new Map(record.versions.map((version, index) => [version.id, index]));
    const typedIds = new Map<string, string>();
    for (const draft of [record.draft, ...record.versions.map((version) => version.draft)]) {
      const journey = draft.journey!;
      if (journey.familyExplanation?.helpContributionId && !record.contributions.some(c => c.id === journey.familyExplanation!.helpContributionId)) throw invalid('Aide choisie absente.');
      for (const key of ['milestones', 'sessions', 'feedback', 'comparisons', 'tests', 'exports'] as const) for (const item of journey[key] ?? []) {
        if (ids.has(item.id) || item.id === record.id || (typedIds.has(item.id) && typedIds.get(item.id) !== key)) throw invalid('Un identifiant du carnet est déjà utilisé par un autre artefact.');
        typedIds.set(item.id, key);
      }
      for (const item of [...journey.sessions, ...journey.tests, ...journey.comparisons]) if (!versions.has(item.versionId)) throw invalid('Une trace du carnet vise une version absente.');
      for (const item of journey.feedback) {
        if (!versions.has(item.receivedVersionId)) throw invalid('La version montrée pour ce retour est absente.');
        if (item.decision) {
          if (!versions.has(item.decision.versionId) || versionOrder.get(item.decision.versionId)! <= versionOrder.get(item.receivedVersionId)!) throw invalid('La décision doit être liée à un nouveau jalon après le retour.');
          const before = versionMap.get(item.receivedVersionId)!.draft.journey!, after = versionMap.get(item.decision.versionId)!.draft.journey!;
          if (item.decision.choice !== 'declined' && sameJourneyRealization(before, after) && samePersonalRealization(before, after)) throw invalid('Un retour accepté ou adapté doit être lié à une réalisation modifiée.');
        }
      }
      if (journey.pendingDecision && !journey.feedback.some((item) => item.id === journey.pendingDecision!.feedbackId)) throw invalid('Le brouillon de décision vise un retour absent.');
      for (const selection of [...journey.presentationSelection ? [journey.presentationSelection] : [], ...(journey.exports ?? []).map((item) => item.selection)]) {
        validateJourneySelection(record, selection, versionMap);
      }
    }
  } else if (record.kind === 'hardware') {
    if (record.status !== 'active' || !record.draft.hardware || record.versions.some((version) => !version.draft.hardware) || record.trials.length || record.legacyKey) throw invalid('Nature de l’atelier matériel incohérente.');
  } else if (record.kind === 'data-lab') {
    if (record.status !== 'active' || !record.draft.dataLab || record.versions.some((version) => !version.draft.dataLab) || record.trials.length || record.legacyKey) throw invalid('Nature du laboratoire de données incohérente.');
  } else {
    if (record.draft.dataLab || record.versions.some((version) => version.draft.dataLab)) throw invalid('Un jeu d’exemples nécessite un projet de laboratoire de données.');
    if ((record.status === 'historical') !== (record.draft.program === null) || record.versions.some((item) => (item.draft.program === null) !== (record.status === 'historical'))) throw invalid('Nature historique incohérente.');
  }
  if (record.kind !== 'hardware' && (record.draft.hardware || record.versions.some((version) => version.draft.hardware))) throw invalid('Un programme matériel nécessite un projet de matériel.');
  if (record.kind !== 'journey' && (record.draft.journey || record.versions.some((version) => version.draft.journey))) throw invalid('Un carnet de curiosités nécessite un projet de parcours long.');
  if (record.legacyEnrichedAtRevision !== undefined &&
      (!record.legacyKey || record.status !== 'historical' || record.legacyEnrichedAtRevision > record.revision)) {
    throw invalid('Révision de la carte source incohérente.');
  }
  if (record.status === 'historical' && (record.trials.length || record.observations.length)) throw invalid('Une carte historique ne possède pas d’essai ou de preuve inventés.');
  return record;
}
/** `damaged` remplace les messages des contrôles internes, qui ne disent rien à l’enfant devant son fichier. */
export function parseProjectExport(text: string, damaged?: string): ProjectEnvelope {
  const check = (control: () => void) => { try { control(); } catch (error) { throw damaged ? invalid(damaged) : error; } };
  if (new TextEncoder().encode(text).byteLength > PROJECT_LIMITS.bytes) throw invalid('Ce fichier est trop gros : il dépasse 2 Mo.');
  let value: unknown;
  try { value = JSON.parse(text); } catch { throw invalid('Ce fichier ne peut pas être lu. Choisis une copie de projet téléchargée depuis Précepteur.'); }
  check(() => validateJson(value));
  const parsed = envelopeSchema.safeParse(value);
  if (!parsed.success) throw invalid('Ce fichier n’est pas une copie de projet, ou il est abîmé. Choisis une copie téléchargée depuis Précepteur.');
  check(() => { validateProject({ ...parsed.data.project, ownerId: 'validation-import' }); });
  return parsed.data;
}
