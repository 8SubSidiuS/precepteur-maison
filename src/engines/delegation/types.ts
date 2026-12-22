import type { Program, Scene } from '@/engines/programming';

export const DELEGATION_CONTRACT_VERSION = 'p4-help-v1' as const;
export const DELEGATION_PROMPT_VERSION = 'p4-fictional-v1' as const;
export type HelpSituation = 'learn' | 'correct' | 'access' | 'project' | 'verify' | 'homework';
export type HelpAction = 'rephrase' | 'hint' | 'analogy' | 'explain-correction' | 'transcribe' | 'read' | 'organize' | 'propose-program' | 'solve';
export interface HelpContract { situation: HelpSituation; action: HelpAction; schoolPolicy: 'allowed' | 'organization-only' | 'unknown'; hasAttempt: boolean; correctionVerified: boolean }
export interface ContextItem { id: string; key: string; text: string; selected: boolean }
export interface DelegationContext { intent: string; expected: string; facts: ContextItem[]; hypotheses: ContextItem[]; unknowns: string[]; sourceText: string; shareSourceText: boolean; program: Program; shareProgram: boolean }
/** Local binding only. These identifiers never enter the provider projection. */
export interface DelegationBinding { ownerId: string; projectId: string; versionId: string; revision: number; requestId: string }
export interface DelegationRequest { binding: DelegationBinding; contract: HelpContract; context: DelegationContext; activityId: string }
export interface ProviderInput {
  contractVersion: typeof DELEGATION_CONTRACT_VERSION;
  promptVersion: typeof DELEGATION_PROMPT_VERSION;
  contract: HelpContract;
  task: { intent: string; expected: string; facts: { id: string; key: string; text: string }[]; hypotheses: { id: string; key: string; text: string }[]; unknowns: string[]; sourceText?: string; program?: Program };
  activity: { id: string; instruction: string; scene: Scene; allowedOps: string[] };
  tools: readonly string[];
}
export interface ProgramProposal { kind: 'program-proposal'; program: Program; explanation: string; limitations: string[]; testPlan: string }
export type ProviderReply = ProgramProposal
  | { kind: 'message'; text: string }
  | { kind: 'clarification'; question: string }
  | { kind: 'refusal'; reason: string }
  | { kind: 'tool-call'; name: string; args: unknown };
export interface DelegationToolResult { name: string; result: unknown; limits: string[] }
export interface ProposalTest {
  engineVersion: string; activityId: string; program: Program;
  state: { x: number; y: number; direction: 'north' | 'east' | 'south' | 'west'; signal: boolean; variable: number };
  status: 'completed' | 'error'; steps: number; signalChanges: number; errors: string[]; success: boolean; expected: string; observed: string;
}
export interface AcceptedDelegationInput {
  requestId: string; sourceVersionId: string; sourceRevision: number;
  proposal: ProgramProposal; decision: 'accepted' | 'adapted'; appliedProgram: Program;
  reason: string; prediction: string; provider: 'fixture' | 'manual-claude';
}
