/**
 * Pure selected-input boundary. Only the closed Cap/project policy is parsed as
 * a selected projection. No route, parent authority, provider or spend is opened.
 * The legacy builder retains all six help situations for fixture/manual callers.
 */
import { z } from 'zod';
import { PROGRAMMING_ACTIVITIES, validateProgram, type ProgrammingActivity } from '@/engines/programming';
import { DELEGATION_CONTRACT_VERSION, DELEGATION_PROMPT_VERSION, type HelpContract, type ProviderInput } from './types';
import { authorizedCanonicalJson, captureAuthorizedJson } from './projection-json';

export class DelegationError extends Error { constructor(public readonly code: string, message: string) { super(message); this.name = 'DelegationError'; } }
export const helpContractSchema = z.object({
  situation: z.enum(['learn', 'correct', 'access', 'project', 'verify', 'homework']),
  action: z.enum(['rephrase', 'hint', 'analogy', 'explain-correction', 'transcribe', 'read', 'organize', 'propose-program', 'solve']),
  schoolPolicy: z.enum(['allowed', 'organization-only', 'unknown']), hasAttempt: z.boolean(), correctionVerified: z.boolean(),
}).strict();

export function checkHelpContract(raw: HelpContract): { allowed: boolean; reason: string } {
  const parsed = helpContractSchema.safeParse(raw);
  if (!parsed.success) return { allowed: false, reason: 'Il manque une information sur l’aide demandée.' };
  const c = parsed.data;
  if (['transcribe', 'read', 'rephrase'].includes(c.action)) return { allowed: true, reason: 'Cette aide rend le texte plus facile à lire. Elle garde les idées sans donner de réponse.' };
  if (c.situation === 'homework' && c.schoolPolicy !== 'allowed') return { allowed: c.action === 'organize', reason: 'L’école n’a pas autorisé cette aide. On peut seulement aider à s’organiser et à lire le texte.' };
  const allowed = c.situation === 'learn' ? ['hint', 'analogy'].includes(c.action)
    : c.situation === 'correct' ? c.action === 'explain-correction' && c.hasAttempt && c.correctionVerified
      : c.situation === 'project' ? ['propose-program', 'organize', 'hint'].includes(c.action)
        : c.situation === 'homework' ? ['hint', 'analogy', 'organize'].includes(c.action) : false;
  return { allowed, reason: allowed ? 'Cette aide est autorisée pour cette activité.' : c.situation === 'correct' ? 'Pour expliquer une correction, il faut d’abord un essai de l’enfant et un corrigé vérifié.' : 'Cette aide donnerait la réponse ou sortirait de ce que l’activité autorise.' };
}
export type PreparedInput = { kind: 'ready'; input: ProviderInput } | { kind: 'clarification'; question: string } | { kind: 'refused'; reason: string };

/** Internal pure construction from already validated, selected task data. Not a parser or permission. */
export function prepareSelectedProviderInput(contract: HelpContract, c: ProviderInput['task'], activityId: string): PreparedInput {
  return constructSelectedInput(contract, c, PROGRAMMING_ACTIVITIES.find(a => a.id === activityId));
}
type ProjectionActivity = Pick<ProgrammingActivity, 'id' | 'instruction' | 'scene' | 'allowedOps'>;
function constructSelectedInput(contract: HelpContract, c: ProviderInput['task'], activity: ProjectionActivity | undefined): PreparedInput {
  const access = checkHelpContract(contract);
  if (!access.allowed) return { kind: 'refused', reason: access.reason };
  if (!activity) return { kind: 'refused', reason: 'Cette activité ne fait pas partie du laboratoire préparé.' };
  if (!c.intent.trim() || !c.expected.trim()) return { kind: 'clarification', question: 'Quel résultat précis faut-il obtenir, et comment le vérifier ?' };
  const facts = c.facts, hypotheses = c.hypotheses;
  if (new Set([...facts, ...hypotheses].map(f => f.id)).size !== facts.length + hypotheses.length) throw new DelegationError('context', 'Chaque indice choisi doit avoir un identifiant distinct.');
  const known = new Map<string, string>();
  for (const f of facts) {
    const key = f.key.trim().toLocaleLowerCase('fr');
    if (!f.text.trim() || (known.has(key) && known.get(key) !== f.text.trim())) return { kind: 'clarification', question: 'Une information choisie manque ou en contredit une autre. Il faut la vérifier avant de continuer.' };
    known.set(key, f.text.trim());
  }
  if (c.unknowns.some(u => u.trim())) return { kind: 'clarification', question: 'Une information est indiquée comme manquante. Il faut l’ajouter, ou demander une aide plus simple.' };
  if (['transcribe', 'read', 'rephrase'].includes(contract.action) && (c.sourceText === undefined || !c.sourceText.trim())) return { kind: 'clarification', question: 'Il faut choisir le texte à lire, à recopier ou à reformuler.' };
  if (contract.action === 'propose-program' && c.program === undefined) return { kind: 'clarification', question: 'Il faut choisir le programme de départ pour pouvoir comparer la proposition.' };
  const canUseTools = contract.situation === 'project' && contract.action === 'propose-program';
  return { kind: 'ready', input: {
    contractVersion: DELEGATION_CONTRACT_VERSION, promptVersion: DELEGATION_PROMPT_VERSION,
    contract: { ...contract },
    task: { intent: c.intent, expected: c.expected, facts: facts.map(({ id, key, text }) => ({ id, key, text })), hypotheses: hypotheses.map(({ id, key, text }) => ({ id, key, text })), unknowns: [], ...(c.sourceText !== undefined ? { sourceText: c.sourceText } : {}), ...(c.program !== undefined ? { program: structuredClone(c.program) } : {}) },
    activity: { id: activity.id, instruction: activity.instruction, scene: structuredClone(activity.scene), allowedOps: [...activity.allowedOps] },
    tools: canUseTools ? ['simulate_program', 'convert_measure'] : [],
  } };
}

export const CLOSED_SELECTED_POLICY_ID = 'local-program-application-v1' as const;
export const SELECTED_PROJECTION_MAX_BYTES = 12_000;
// Private compiled-policy copy. Legacy mutable catalog exports cannot silently
// replace the recognized instruction/scene/operations after this module loads.
const registeredCap = PROGRAMMING_ACTIVITIES.find(a => a.id === 'cap-quai-sequence');
const closedCap = registeredCap && captureAuthorizedJson({ id: registeredCap.id,
  instruction: registeredCap.instruction, scene: registeredCap.scene, allowedOps: registeredCap.allowedOps });
export interface SelectedProjection {
  readonly format: 'precepteur-p4-selected-projection';
  readonly version: 1;
  readonly input: ProviderInput;
}
const selectedItem = z.object({
  id: z.string().min(1).max(160), key: z.string().min(1).max(80), text: z.string().max(500),
}).strict();
const selectedInputSchema = z.object({
  contractVersion: z.literal(DELEGATION_CONTRACT_VERSION),
  promptVersion: z.literal(DELEGATION_PROMPT_VERSION),
  contract: helpContractSchema,
  task: z.object({
    intent: z.string().max(1500), expected: z.string().max(1500),
    facts: z.array(selectedItem).max(8), hypotheses: z.array(selectedItem).max(8),
    unknowns: z.array(z.string().max(500)).max(8),
    sourceText: z.string().max(1500).optional(), program: z.unknown().optional(),
  }).strict(),
  activity: z.object({
    id: z.string().min(1).max(160), instruction: z.string().max(1500),
    scene: z.unknown(), allowedOps: z.array(z.string().max(80)).max(7),
  }).strict(),
  tools: z.array(z.string().max(80)).max(2),
}).strict();
const selectedRefusal = (): never => { throw new DelegationError('projection', 'La sélection ne correspond pas à la politique fermée de cet atelier.'); };

/**
 * Standalone strict parser: never fabricates local owner/project/version IDs.
 * Copies and freezes BEFORE schema/encoding work; no await, IO or caller method.
 * All activity bytes and tools are reconstructed from the compiled registry.
 * 1000 is the simulator's execution ceiling, not a static expansion proof.
 */
export function parseSelectedProviderInput(raw: unknown, policyId: unknown = CLOSED_SELECTED_POLICY_ID): ProviderInput {
  if (policyId !== CLOSED_SELECTED_POLICY_ID) return selectedRefusal();
  let copy: unknown;
  try { copy = captureAuthorizedJson(raw); } catch { return selectedRefusal(); }
  // Bound the exact versioned encoding, including the envelope, before Zod.
  const encoded = authorizedCanonicalJson({ format: 'precepteur-p4-selected-projection', version: 1, input: copy });
  if (new TextEncoder().encode(encoded).byteLength > SELECTED_PROJECTION_MAX_BYTES) return selectedRefusal();
  const parsed = selectedInputSchema.safeParse(copy);
  if (!parsed.success) return selectedRefusal();
  const candidate = parsed.data;
  if (candidate.contract.situation !== 'project' || candidate.contract.action !== 'propose-program'
    || candidate.activity.id !== 'cap-quai-sequence' || candidate.task.unknowns.length !== 0) return selectedRefusal();
  const program = validateProgram(candidate.task.program, { maxBlocks: 40, maxDepth: 4, maxSteps: 1000 });
  if (!program.valid || authorizedCanonicalJson(program.value) !== authorizedCanonicalJson(candidate.task.program)) return selectedRefusal();
  const activity = closedCap;
  if (!activity || program.value.blocks.some(block => !activity.allowedOps.includes(block.op))) return selectedRefusal();
  const ready = constructSelectedInput(candidate.contract, { ...candidate.task, program: program.value }, activity);
  if (ready.kind !== 'ready' || authorizedCanonicalJson(ready.input) !== authorizedCanonicalJson(copy)) return selectedRefusal();
  return captureAuthorizedJson(ready.input);
}

/** Same envelope/bytes as the existing closed local application preparation. */
export function captureSelectedProjection(rawInput: unknown, policyId: unknown = CLOSED_SELECTED_POLICY_ID): SelectedProjection {
  return captureAuthorizedJson({ format: 'precepteur-p4-selected-projection' as const, version: 1 as const,
    input: parseSelectedProviderInput(rawInput, policyId) });
}
