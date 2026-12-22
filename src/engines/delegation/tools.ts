import { z } from 'zod';
import { ENGINE_VERSION, PROGRAMMING_ACTIVITIES, runExecution, evaluateGoal, validateProgram, validateScene, type Block, type Program, type Scene } from '@/engines/programming';
import { assertDelegationJson, DelegationError } from './contract';
import type { DelegationToolResult, ProgramProposal, ProposalTest, ProviderInput, ProviderReply } from './types';

const text = z.string().min(1).max(1500);
const program = z.custom<Program>(p => validateProgram(p, { maxBlocks: 40, maxDepth: 4, maxSteps: 1000 }).valid, 'Le programme doit utiliser les blocs autorisés.');
const proposalSchema = z.object({ kind: z.literal('program-proposal'), program, explanation: text, limitations: z.array(text).min(1).max(5), testPlan: text }).strict();
const replySchema = z.discriminatedUnion('kind', [proposalSchema,
  z.object({ kind: z.literal('message'), text }).strict(), z.object({ kind: z.literal('clarification'), question: text }).strict(), z.object({ kind: z.literal('refusal'), reason: text }).strict(),
  z.object({ kind: z.literal('tool-call'), name: z.string().min(1).max(80), args: z.unknown() }).strict(),
]);
export function parseProviderReply(raw: unknown): ProviderReply {
  assertDelegationJson(raw, 6000); const parsed = replySchema.safeParse(raw);
  if (!parsed.success) throw new DelegationError('reply', 'Réponse non conforme au format attendu. Aucun changement appliqué.');
  return structuredClone(parsed.data) as ProviderReply;
}
export function parseProgramProposal(raw: unknown): ProgramProposal {
  const parsed = parseProviderReply(raw);
  if (parsed.kind !== 'program-proposal') throw new DelegationError('proposal', 'Une proposition de programme est attendue.');
  return parsed;
}

function assertAllowedOperations(program: Program, allowedOps: readonly string[]): void {
  const blocks: Block[] = [...program.blocks];
  while (blocks.length) {
    const block = blocks.pop()!;
    if (!allowedOps.includes(block.op)) throw new DelegationError('operation', 'Ce bloc dépasse les actions autorisées pour cette activité.');
    if (block.op === 'repeat') blocks.push(...block.body);
    if (block.op === 'if') blocks.push(...block.then, ...(block.else ?? []));
  }
}

export function validateReplyForContract(reply: ProviderReply, input: ProviderInput): void {
  if (reply.kind === 'clarification' || reply.kind === 'refusal') return;
  if (reply.kind === 'program-proposal' || reply.kind === 'tool-call') {
    if (input.contract.situation !== 'project' || input.contract.action !== 'propose-program') throw new DelegationError('contract', 'Une proposition ou un outil dépasserait ce contrat.');
    if (reply.kind === 'tool-call' && !input.tools.includes(reply.name)) throw new DelegationError('tool', 'Cet outil n’est pas autorisé.');
    if (reply.kind === 'program-proposal') {
      const activity = PROGRAMMING_ACTIVITIES.find(a => a.id === input.activity.id);
      if (!activity) throw new DelegationError('activity', 'Activité non autorisée.');
      // Schema validity alone does not grant access to every operation in the
      // language. Enforce both the registered activity and the narrower contract.
      assertAllowedOperations(reply.program, activity.allowedOps);
      assertAllowedOperations(reply.program, input.activity.allowedOps);
    }
  }
  if (['transcribe', 'read'].includes(input.contract.action) && (reply.kind !== 'message' || reply.text !== input.task.sourceText)) throw new DelegationError('access', 'Une aide de lecture ou de transcription doit conserver le texte choisi exactement.');
  // Free wording is deliberately NOT certified pedagogically. No real child endpoint is open.
}

export function testProposedProgram(raw: unknown, activityId: string, sourceScene?: Scene): ProposalTest {
  assertDelegationJson(raw, 6000);
  const activity = PROGRAMMING_ACTIVITIES.find(a => a.id === activityId);
  if (!activity) throw new DelegationError('activity', 'Activité non autorisée.');
  const checked = validateProgram(raw, { maxBlocks: 40, maxDepth: 4, maxSteps: 1000 });
  if (!checked.valid) throw new DelegationError('program', checked.error.message);
  assertAllowedOperations(checked.value, activity.allowedOps);
  const scene = sourceScene ?? activity.scene;
  if (!validateScene(scene).valid) throw new DelegationError('scene', 'Scène invalide.');
  const execution = runExecution(checked.value, scene, { maxBlocks: 40, maxDepth: 4, maxSteps: 1000 });
  const goal = evaluateGoal(execution);
  return { engineVersion: ENGINE_VERSION, activityId, program: checked.value, state: execution.state, status: execution.status === 'completed' ? 'completed' : 'error', steps: execution.steps, signalChanges: execution.signalChanges, errors: execution.error ? [execution.error.message] : [], success: goal.success, expected: goal.expected, observed: goal.observed };
}

const toolSchema = z.object({ kind: z.literal('tool-call'), name: z.string(), args: z.unknown() }).strict();
const units = { mm: { dimension: 'length', scale: 0.001 }, cm: { dimension: 'length', scale: 0.01 }, m: { dimension: 'length', scale: 1 }, s: { dimension: 'time', scale: 1 }, min: { dimension: 'time', scale: 60 } } as const;
const unit = z.enum(['mm', 'cm', 'm', 's', 'min']);
export function executeDelegationTool(raw: Extract<ProviderReply, { kind: 'tool-call' }>, activityId: string): DelegationToolResult {
  assertDelegationJson(raw, 6000); const checked = toolSchema.safeParse(raw);
  if (!checked.success || !PROGRAMMING_ACTIVITIES.some(a => a.id === activityId)) throw new DelegationError('tool', 'Appel d’outil invalide.');
  const call = checked.data;
  if (call.name === 'simulate_program') {
    const args = z.object({ program }).strict().safeParse(call.args);
    if (!args.success) throw new DelegationError('arguments', 'La simulation attend uniquement un programme de blocs.');
    return { name: call.name, result: testProposedProgram(args.data.program, activityId), limits: ['Grille sans inertie ni robot réel.', 'Le résultat dépend de la scène et du moteur ; il ne certifie pas une compréhension.'] };
  }
  if (call.name === 'convert_measure') {
    const args = z.object({ value: z.number().finite().min(-1_000_000).max(1_000_000), from: unit, to: unit }).strict().safeParse(call.args);
    if (!args.success || units[args.data.from].dimension !== units[args.data.to].dimension) throw new DelegationError('units', 'Unités incompatibles ou mesure invalide.');
    const a = args.data, result = a.value * units[a.from].scale / units[a.to].scale;
    return { name: call.name, result: { value: result, unit: a.to }, limits: ['Conversion de longueur ou de durée uniquement.', 'Calcul décimal machine ; les entrées et les arrondis restent à vérifier.'] };
  }
  throw new DelegationError('tool', 'Cet outil n’est pas dans la liste autorisée.');
}
