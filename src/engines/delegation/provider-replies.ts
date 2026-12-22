/** Pure structural checks and bounded local tools for selected provider bytes. No grant, IO or application. */
import { z } from 'zod';
import { ENGINE_VERSION, evaluateGoal, runExecution, validateProgram, type Block, type Program } from '@/engines/programming';
import type { DelegationToolResult, ProposalTest, ProviderReply } from './types';
import { parseProviderReply } from './tools';
import { authorizedCanonicalJson, captureAuthorizedJson } from './projection-json';
import { getProviderArtifactPolicy, prepareProviderSelection, PROVIDER_PROGRAM_LIMITS,
  type PreparedProviderSelection, type ProviderSelection } from './provider-selection';

export const SELECTED_REPLY_VERSION = 'p4-selected-reply-v1';
export class SelectedProviderReplyError extends Error {
  constructor(readonly code: 'selection' | 'reply' | 'contract' | 'tool' | 'arguments') {
    super('Cette réponse ne respecte pas le contrat de la sélection.'); this.name = 'SelectedProviderReplyError';
  }
}
function refuse(code: SelectedProviderReplyError['code']): never { throw new SelectedProviderReplyError(code); }
type Reviewable = Extract<PreparedProviderSelection, { kind: 'reviewable' }>;
function reviewable(raw: unknown): Reviewable {
  const result = prepareProviderSelection(raw);
  if (result.kind !== 'reviewable') return refuse('selection');
  return result;
}
function project(selection: ProviderSelection) {
  const artifact = selection.task.artifact;
  if (selection.consumer !== 'program-project' || selection.contract.situation !== 'project'
    || selection.contract.action !== 'propose-program' || !artifact) return refuse('contract');
  const policy = getProviderArtifactPolicy({ activityId: artifact.activityId,
    contentVersion: artifact.contentVersion, engineVersion: artifact.engineVersion });
  if (!policy) return refuse('selection');
  return { artifact, policy };
}
function program(raw: unknown, selection: ProviderSelection): Program {
  const { policy } = project(selection), checked = validateProgram(raw, PROVIDER_PROGRAM_LIMITS);
  if (!checked.valid || authorizedCanonicalJson(checked.value) !== authorizedCanonicalJson(raw)) return refuse('arguments');
  const blocks: Block[] = [...checked.value.blocks];
  while (blocks.length) {
    const block = blocks.pop(); if (!block) return refuse('arguments');
    if (!policy.allowedOps.includes(block.op)) return refuse('contract');
    if (block.op === 'repeat') blocks.push(...block.body);
    if (block.op === 'if') blocks.push(...block.then, ...(block.else ?? []));
  }
  return checked.value;
}
const units = Object.freeze({ mm: { dimension: 'length', scale: 0.001 }, cm: { dimension: 'length', scale: 0.01 },
  m: { dimension: 'length', scale: 1 }, s: { dimension: 'time', scale: 1 }, min: { dimension: 'time', scale: 60 } });
const unit = z.enum(['mm', 'cm', 'm', 's', 'min']);
const measureSchema = z.object({ value: z.number().finite().min(-1_000_000).max(1_000_000), from: unit, to: unit }).strict();
const simulationSchema = z.object({ program: z.unknown() }).strict();
type ToolReply = Extract<ProviderReply, { kind: 'tool-call' }>;
function argumentsFor(call: ToolReply, selection: ProviderSelection) {
  if (call.name === 'simulate_program') {
    const args = simulationSchema.safeParse(call.args);
    if (!args.success) return refuse('arguments');
    return { kind: 'simulation' as const, program: program(args.data.program, selection) };
  }
  if (call.name === 'convert_measure') {
    const args = measureSchema.safeParse(call.args);
    if (!args.success || units[args.data.from].dimension !== units[args.data.to].dimension) return refuse('arguments');
    return { kind: 'measure' as const, ...args.data };
  }
  return refuse('tool');
}
function checkedReply(raw: unknown, selected: Reviewable): ProviderReply {
  let reply: ProviderReply;
  try { reply = parseProviderReply(captureAuthorizedJson(raw)); }
  catch { return refuse('reply'); }
  if (reply.kind === 'clarification' || reply.kind === 'refusal') return captureAuthorizedJson(reply);
  if (reply.kind === 'program-proposal') program(reply.program, selected.selection);
  if (reply.kind === 'tool-call') {
    project(selected.selection);
    if (!selected.tools.some(name => name === reply.name)) return refuse('tool');
    argumentsFor(reply, selected.selection);
  }
  const { action } = selected.selection.contract;
  if ((action === 'read' || action === 'transcribe')
    && (reply.kind !== 'message' || reply.text !== selected.selection.task.sourceText)) return refuse('contract');
  return captureAuthorizedJson(reply);
}

/**
 * A structurally accepted text is NOT certified correct, safe or pedagogical.
 * The real producer must still supply current approval/declarations and bounds.
 * Nothing in this function starts a provider, writes work or supplies a claim.
 */
export function captureSelectedProviderReply(raw: unknown, rawSelection: unknown): ProviderReply {
  return checkedReply(raw, reviewable(rawSelection));
}

/** Pure calculation only. Caller enforces the real run's authority, total deadline and tool count. */
export function executeSelectedProviderTool(raw: unknown, rawSelection: unknown): DelegationToolResult {
  const selected = reviewable(rawSelection), reply = checkedReply(raw, selected);
  if (reply.kind !== 'tool-call') return refuse('tool');
  const { artifact } = project(selected.selection), args = argumentsFor(reply, selected.selection);
  if (args.kind === 'measure') {
    const value = args.value * units[args.from].scale / units[args.to].scale;
    return captureAuthorizedJson({ name: reply.name, result: { value, unit: args.to },
      limits: ['Conversion de longueur ou de durée uniquement.', 'Calcul décimal machine ; entrées et arrondis à vérifier.'] });
  }
  // Use the exact selected scene. The mutable catalog's default scene is never
  // a replacement for these reviewed bytes or for the child's independent test.
  const execution = runExecution(args.program, artifact.scene, PROVIDER_PROGRAM_LIMITS), goal = evaluateGoal(execution);
  const result: ProposalTest = { engineVersion: ENGINE_VERSION, activityId: artifact.activityId, program: args.program,
    state: execution.state, status: execution.status === 'completed' ? 'completed' : 'error',
    steps: execution.steps, signalChanges: execution.signalChanges, errors: execution.error ? [execution.error.message] : [],
    success: goal.success, expected: goal.expected, observed: goal.observed };
  return captureAuthorizedJson({ name: reply.name, result,
    limits: ['Scène sélectionnée et moteur borné à 1 000 pas, sans robot réel.', 'Le résultat ne certifie aucune compréhension.'] });
}
