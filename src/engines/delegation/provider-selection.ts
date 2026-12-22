/** Pure selected bytes for a FUTURE provider policy. No source attestation, grant, network or budget. */
import { z } from 'zod';
import { ENGINE_VERSION, PROGRAMMING_ACTIVITIES, validateProgram, validateScene, type Block, type Program, type Scene } from '@/engines/programming';
import type { HelpAction, HelpContract, HelpSituation } from './types';
import { authorizedCanonicalJson, captureAuthorizedJson } from './projection-json';

export const PROVIDER_SELECTION_MAX_BYTES = 12_000;
/** Execution ceiling for the future simulator, not a static expansion proof. */
export const PROVIDER_PROGRAM_LIMITS = Object.freeze({ maxBlocks: 40, maxDepth: 4, maxSteps: 1000 });
export type ProviderSelectionConsumer = 'lesson-learning' | 'mission-work' | 'mission-correction' | 'flash-verification' | 'program-project';
export interface ProviderSelectionArtifact {
  readonly activityId: string; readonly contentVersion: string; readonly engineVersion: typeof ENGINE_VERSION;
  readonly program: Program; readonly scene: Scene;
}
export interface ProviderArtifactPolicy {
  readonly activityId: string; readonly contentVersion: string; readonly engineVersion: typeof ENGINE_VERSION;
  readonly allowedOps: readonly Block['op'][];
}
export interface ProviderSelectionTask {
  readonly intent?: string; readonly expected?: string;
  readonly facts: readonly { readonly key: string; readonly text: string }[];
  readonly hypotheses: readonly { readonly key: string; readonly text: string }[];
  readonly unknowns: readonly string[];
  readonly instruction?: string; readonly sourceText?: string; readonly attempt?: string; readonly correction?: string;
  readonly artifact?: ProviderSelectionArtifact;
}
export interface ProviderSelection {
  readonly format: 'precepteur-p4-provider-selection'; readonly version: 1;
  readonly consumer: ProviderSelectionConsumer;
  readonly contract: Readonly<Pick<HelpContract, 'situation' | 'action' | 'schoolPolicy'>>;
  readonly task: ProviderSelectionTask;
}
export type ProviderSelectionTool = 'simulate_program' | 'convert_measure';
export type RequiredParentDeclaration = 'school-rule-allowed' | 'correction-reviewed';
export type PreparedProviderSelection =
  | { readonly kind: 'reviewable'; readonly selection: ProviderSelection; readonly tools: readonly ProviderSelectionTool[];
      readonly requiredParentDeclarations: readonly RequiredParentDeclaration[] }
  | { readonly kind: 'clarification'; readonly question: string }
  | { readonly kind: 'refused'; readonly reason: string };
export class ProviderSelectionError extends Error {
  constructor() { super('La sélection ne correspond pas au format fournisseur préparé.'); this.name = 'ProviderSelectionError'; }
}
function invalid(): never { throw new ProviderSelectionError(); }
const text = z.string().max(1500), fragment = z.object({ key: z.string().max(80), text: z.string().max(500) }).strict();
const artifactSelectorSchema = z.object({ activityId: z.string().min(1).max(160), contentVersion: z.string().min(1).max(160),
  engineVersion: z.literal(ENGINE_VERSION) }).strict();
const schema = z.object({
  format: z.literal('precepteur-p4-provider-selection'), version: z.literal(1),
  consumer: z.enum(['lesson-learning', 'mission-work', 'mission-correction', 'flash-verification', 'program-project']),
  contract: z.object({
    situation: z.enum(['learn', 'correct', 'access', 'project', 'verify', 'homework']),
    action: z.enum(['rephrase', 'hint', 'analogy', 'explain-correction', 'transcribe', 'read', 'organize', 'propose-program', 'solve']),
    schoolPolicy: z.enum(['allowed', 'organization-only', 'unknown']),
  }).strict(),
  task: z.object({
    intent: text.optional(), expected: text.optional(), facts: z.array(fragment).max(8), hypotheses: z.array(fragment).max(8),
    unknowns: z.array(z.string().max(500)).max(8), instruction: text.optional(), sourceText: text.optional(),
    attempt: text.optional(), correction: text.optional(),
    artifact: z.object({ activityId: z.string().min(1).max(160), contentVersion: z.string().min(1).max(160),
      engineVersion: z.literal(ENGINE_VERSION), program: z.unknown(), scene: z.unknown() }).strict().optional(),
  }).strict(),
}).strict();
// Snapshot once: exported mutable activity objects must not expand the recognized
// versions or nested operations after this pure parser has been imported.
const activities = captureAuthorizedJson(PROGRAMMING_ACTIVITIES.map(activity => ({
  id: activity.id, contentVersion: String(activity.contentVersion), engineVersion: activity.engineVersion, allowedOps: activity.allowedOps,
})));
function artifact(raw: { activityId: string; contentVersion: string; engineVersion: typeof ENGINE_VERSION; program?: unknown; scene?: unknown }): ProviderSelectionArtifact {
  const activity = activities.find(value => value.id === raw.activityId);
  if (!activity || activity.contentVersion !== raw.contentVersion || activity.engineVersion !== raw.engineVersion) invalid();
  const program = validateProgram(raw.program, PROVIDER_PROGRAM_LIMITS), scene = validateScene(raw.scene);
  if (!program.valid || !scene.valid) invalid();
  if (authorizedCanonicalJson(program.value) !== authorizedCanonicalJson(raw.program)
    || authorizedCanonicalJson(scene.value) !== authorizedCanonicalJson(raw.scene)) invalid();
  const blocks: Block[] = [...program.value.blocks];
  while (blocks.length) {
    const block = blocks.pop(); if (!block) invalid();
    if (!activity.allowedOps.includes(block.op)) invalid();
    if (block.op === 'repeat') blocks.push(...block.body);
    if (block.op === 'if') blocks.push(...block.then, ...(block.else ?? []));
  }
  return captureAuthorizedJson({ activityId: activity.id, contentVersion: activity.contentVersion,
    engineVersion: activity.engineVersion, program: program.value, scene: scene.value });
}

/**
 * Describe a strict inert {activityId,contentVersion,engineVersion} selector from
 * the private compiled snapshot. Callers validate the complete selection first;
 * this metadata is neither artifact/source validation nor an authority or grant.
 */
export function getProviderArtifactPolicy(rawSelector: unknown): ProviderArtifactPolicy | null {
  try {
    const copy = captureAuthorizedJson(rawSelector), parsed = artifactSelectorSchema.safeParse(copy);
    if (!parsed.success) return null;
    const selected = parsed.data, activity = activities.find(value => value.id === selected.activityId
      && value.contentVersion === selected.contentVersion && value.engineVersion === selected.engineVersion);
    if (!activity) return null;
    return captureAuthorizedJson({ activityId: activity.id, contentVersion: activity.contentVersion,
      engineVersion: activity.engineVersion, allowedOps: activity.allowedOps });
  } catch { return null; }
}

/** Inert strict copy before schema/canonical work; exact strings, no inferred source/authority. */
export function captureProviderSelection(raw: unknown): ProviderSelection {
  try {
    const copy = captureAuthorizedJson(raw);
    if (new TextEncoder().encode(authorizedCanonicalJson(copy)).byteLength > PROVIDER_SELECTION_MAX_BYTES) invalid();
    const parsed = schema.safeParse(copy); if (!parsed.success) invalid();
    const value = parsed.data, { artifact: selectedArtifact, ...task } = value.task;
    const mission = value.consumer === 'mission-work' || value.consumer === 'mission-correction';
    if (task.attempt !== undefined && !mission) invalid();
    if (task.correction !== undefined && value.consumer !== 'mission-correction') invalid();
    if (value.consumer === 'flash-verification' && (task.facts.length || task.hypotheses.length)) invalid();
    if (selectedArtifact !== undefined && value.consumer !== 'program-project') invalid();
    return captureAuthorizedJson({ ...value, task: { ...task, ...(selectedArtifact === undefined ? {} : { artifact: artifact(selectedArtifact) }) } });
  } catch { return invalid(); }
}
function clarify(question: string): PreparedProviderSelection { return Object.freeze({ kind: 'clarification', question }); }
function refuse(reason: string): PreparedProviderSelection { return Object.freeze({ kind: 'refused', reason }); }
const situations: Readonly<Record<ProviderSelectionConsumer, readonly HelpSituation[]>> = Object.freeze({
  'lesson-learning': ['learn', 'access'], 'mission-work': ['homework', 'access'],
  'mission-correction': ['correct', 'access'], 'flash-verification': ['verify'], 'program-project': ['project', 'access'],
});
const access: readonly HelpAction[] = ['read', 'transcribe', 'rephrase'];
/**
 * Eligibility for a future parent review only. Presence of text is NOT proof of
 * source authenticity or human verification; the future real UV must enforce
 * every derived declaration, never a client verified/hasAttempt boolean.
 */
export function prepareProviderSelection(raw: unknown): PreparedProviderSelection {
  let selection: ProviderSelection;
  try { selection = captureProviderSelection(raw); }
  catch { return refuse('Le format de cette sélection est invalide.'); }
  const { consumer, contract, task } = selection, action = contract.action;
  if (!situations[consumer].includes(contract.situation) || action === 'solve') return refuse('Cette aide dépasse le contrat du support choisi.');
  const isAccess = access.includes(action), mission = consumer === 'mission-work' || consumer === 'mission-correction';
  if (!isAccess) {
    const allowed = contract.situation === 'learn' ? action === 'hint' || action === 'analogy'
      : contract.situation === 'homework' ? action === 'organize' || (contract.schoolPolicy === 'allowed' && (action === 'hint' || action === 'analogy'))
        : contract.situation === 'correct' ? action === 'explain-correction' && contract.schoolPolicy === 'allowed'
          : contract.situation === 'project' ? action === 'propose-program' || action === 'organize' || action === 'hint' : false;
    if (!allowed) return refuse('Cette aide ne respecte pas la vérification ou la règle scolaire annoncée.');
  }
  if (!task.intent?.trim() || !task.expected?.trim()) return clarify('Précise la tâche choisie et le résultat que tu veux vérifier.');
  if (task.unknowns.some(value => value.trim())) return clarify('Une information manque. Précise-la ou réduis la tâche choisie.');
  const known = new Map<string, string>();
  for (const item of task.facts) {
    const key = item.key.trim().toLocaleLowerCase('fr'), value = item.text.trim();
    if (!key || !value || (known.has(key) && known.get(key) !== value)) return clarify('Un fait choisi manque ou contredit un autre fait.');
    known.set(key, value);
  }
  if (task.hypotheses.some(item => !item.key.trim() || !item.text.trim())) return clarify('Précise les hypothèses choisies ou retire-les.');
  if (isAccess && !task.sourceText?.trim()) return clarify('Choisis le texte à lire, transcrire ou reformuler.');
  if (action === 'explain-correction' && (!task.attempt?.trim() || !task.correction?.trim())) return clarify('Choisis la tentative et la correction à faire relire au parent.');
  if (action === 'propose-program' && !task.artifact) return clarify('Choisis le programme enregistré et sa scène réelle.');
  const requiredParentDeclarations: RequiredParentDeclaration[] = [];
  if (mission && contract.schoolPolicy === 'allowed' && ['hint', 'analogy', 'explain-correction'].includes(action)) requiredParentDeclarations.push('school-rule-allowed');
  if (action === 'explain-correction') requiredParentDeclarations.push('correction-reviewed');
  const tools: ProviderSelectionTool[] = action === 'propose-program' ? ['simulate_program', 'convert_measure'] : [];
  const result: PreparedProviderSelection = { kind: 'reviewable', selection, tools, requiredParentDeclarations };
  return captureAuthorizedJson(result);
}
