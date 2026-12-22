import { PROGRAMMING_ACTIVITIES, validateProgram, type Program } from '@/engines/programming';
import { DelegationError } from './contract';
import { parseProgramProposal, testProposedProgram } from './tools';
import type { ProgramProposal, ProposalTest } from './types';

export type LabOrigin = 'fixture' | 'manual-claude' | 'local-claude-code';
export interface LabConnection { requestId: string; model: 'claude-opus-5-5' }
export interface LabDecision { choice: 'accepted' | 'adapted' | 'rejected'; reason: string; origin: LabOrigin; connection?: LabConnection; sourceVersion: number; version: number; proposal: ProgramProposal; prediction: string; test: ProposalTest | null }
export interface DelegationLabState {
  activityId: string; revision: number; program: Program;
  versions: { number: number; program: Program; reason: string }[];
  decisions: LabDecision[];
  pending: { sourceRevision: number; proposal: ProgramProposal; candidate: Program; origin: LabOrigin; connection?: LabConnection; test: ProposalTest | null; prediction: string } | null;
}
export const LAB_LIMITS = { versions: 20, decisions: 20 } as const;
export function createDelegationLab(activityId = 'cap-quai-sequence'): DelegationLabState {
  const activity = PROGRAMMING_ACTIVITIES.find(a => a.id === activityId);
  if (!activity) throw new DelegationError('activity', 'Activité fictive inconnue.');
  const program = structuredClone(activity.starterProgram);
  return { activityId, revision: 0, program, versions: [{ number: 0, program: structuredClone(program), reason: 'Programme fictif de départ' }], decisions: [], pending: null };
}
export function stageLabProposal(state: DelegationLabState, raw: unknown, origin: LabOrigin, sourceRevision = state.revision, connection?: LabConnection): DelegationLabState {
  if (sourceRevision !== state.revision) throw new DelegationError('stale', 'Cette proposition concerne une ancienne version. Préparez un nouveau cas.');
  const proposal = parseProgramProposal(raw);
  // Validate allowed operations now, without declaring the proposal tested by its author.
  testProposedProgram(proposal.program, state.activityId);
  return { ...state, pending: { sourceRevision, proposal, candidate: structuredClone(proposal.program), origin, ...(connection ? { connection: { ...connection } } : {}), test: null, prediction: '' } };
}
export function editLabCandidate(state: DelegationLabState, candidate: Program): DelegationLabState {
  if (!state.pending) throw new DelegationError('missing', 'Préparez d’abord une proposition.');
  testProposedProgram(candidate, state.activityId);
  return { ...state, pending: { ...state.pending, candidate: structuredClone(candidate), test: null } };
}
export function testLabCandidate(state: DelegationLabState, prediction: string): DelegationLabState {
  if (!state.pending || state.pending.sourceRevision !== state.revision) throw new DelegationError('stale', 'Le programme a changé depuis cette proposition. Préparez-en une nouvelle.');
  if (!prediction.trim() || prediction.length > 500) throw new DelegationError('prediction', 'Avant le test, écrivez en quelques mots ce qui devrait se passer.');
  return { ...state, pending: { ...state.pending, prediction, test: testProposedProgram(state.pending.candidate, state.activityId) } };
}
const programKey = (p: Program) => {
  const result = validateProgram(p);
  if (!result.valid) throw new DelegationError('program', result.error.message);
  return JSON.stringify(result.value, (key, value) => key === 'id' ? undefined : value);
};
export function decideLabProposal(state: DelegationLabState, choice: LabDecision['choice'], reason: string): DelegationLabState {
  const p = state.pending;
  if (!p || p.sourceRevision !== state.revision) throw new DelegationError('stale', 'Le programme a changé depuis cette proposition. Préparez-en une nouvelle.');
  if (!reason.trim() || reason.length > 1500) throw new DelegationError('reason', 'Expliquez ce choix en quelques mots.');
  if (state.decisions.length >= LAB_LIMITS.decisions) throw new DelegationError('limit', 'Cet essai contient déjà 20 décisions, le maximum. Téléchargez le compte rendu, puis recommencez un cas.');
  if (choice !== 'rejected') {
    if (!p.test || programKey(p.test.program) !== programKey(p.candidate)) throw new DelegationError('test', 'Testez cette version de la proposition avant de la garder.');
    const same = programKey(p.proposal.program) === programKey(p.candidate);
    if ((choice === 'accepted' && !same) || (choice === 'adapted' && same)) throw new DelegationError('decision', same ? 'Modifiez une instruction pour garder une adaptation.' : 'La proposition a changé : choisissez de garder votre adaptation.');
    if (state.versions.length >= LAB_LIMITS.versions) throw new DelegationError('limit', 'Cet essai contient déjà 20 versions, le maximum. Téléchargez le compte rendu, puis recommencez un cas.');
  }
  const revision = state.revision + 1;
  // A rejection advances the stale-response guard without creating a program
  // version. The audit link must name the actual last preserved version.
  const sourceVersion = state.versions.at(-1)!.number;
  return {
    ...state, revision, program: choice === 'rejected' ? state.program : structuredClone(p.candidate), pending: null,
    versions: choice === 'rejected' ? state.versions : [...state.versions, { number: revision, program: structuredClone(p.candidate), reason }],
    decisions: [...state.decisions, { choice, reason, origin: p.origin, ...(p.connection ? { connection: { ...p.connection } } : {}), sourceVersion, version: choice === 'rejected' ? sourceVersion : revision, proposal: structuredClone(p.proposal), prediction: p.prediction, test: p.test ? structuredClone(p.test) : null }],
  };
}
export function restoreLabVersion(state: DelegationLabState, version: number): DelegationLabState {
  const found = state.versions.find(v => v.number === version);
  if (!found || state.versions.length >= LAB_LIMITS.versions) throw new DelegationError('version', 'Cette version n’existe plus, ou la limite de 20 versions est atteinte.');
  const program = structuredClone(found.program), revision = state.revision + 1;
  return { ...state, program, revision, pending: null, versions: [...state.versions, { number: revision, program: structuredClone(program), reason: `Reprise de la version ${version}` }] };
}
export function exportLabReport(state: DelegationLabState): string {
  return JSON.stringify({ format: 'precepteur-p4-fictional-lab', version: 1, reviewedByHuman: false, realModelEvaluated: false, localClaudeResponsesPresent: state.decisions.some(d => d.origin === 'local-claude-code'), note: 'Essai adulte fictif. Une réponse locale conserve son identifiant et le modèle demandé ; elle ne constitue pas une évaluation du modèle. Une origine manuelle reste déclarative. Les textes peuvent contenir des informations saisies : relire avant partage.', activityId: state.activityId, versions: state.versions, decisions: state.decisions }, null, 2);
}
