/**
 * CLOSED local application unit. This manifest grants NO provider, spend, route
 * or child access. A future server must independently recognize its own policy
 * and bind the actual selected bytes before any production or approval is mounted.
 * Confirm flush -> createVersion -> captureLocalSource before preparing a packet.
 */
import { ENGINE_VERSION, getProgrammingActivity, type Scene } from '@/engines/programming';
import { assertLocalSource, type LocalSourceSnapshot } from './local-context';
import { delegationRequestSchema, prepareProviderInput } from './contract';
import { parseProgramProposal, validateReplyForContract } from './tools';
import { DELEGATION_CONTRACT_VERSION, DELEGATION_PROMPT_VERSION, type DelegationRequest, type ProgramProposal, type ProviderInput } from './types';
import { AuthorizedPreparationError, authorizedCanonicalJson, captureAuthorizedJson } from './projection-json';
import { captureSelectedProjection, type SelectedProjection } from './selected-projection';
export { AuthorizedPreparationError, authorizedCanonicalJson, captureAuthorizedJson } from './projection-json';

const refuse = (): never => { throw new AuthorizedPreparationError(); };

export async function authorizedDigest(value: unknown): Promise<string> {
  const bytes = new TextEncoder().encode(authorizedCanonicalJson(value));
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) return refuse();
  const result = await subtle.digest('SHA-256', bytes);
  if (result.byteLength !== 32) return refuse();
  return Array.from(new Uint8Array(result), byte => byte.toString(16).padStart(2, '0')).join('');
}

const activity = getProgrammingActivity('cap-quai-sequence');
if (!activity) refuse();
/** Only this closed, non-networked policy is recognized by this incremental unit. */
export const CLOSED_AUTHORIZED_MANIFEST = captureAuthorizedJson({
  format: 'precepteur-p4-child-manifest', version: 1, stage: 'closed-local-application',
  policyVersion: 'local-program-application-v1', canonicalEncoding: 'code-unit-json-exact-v1',
  contractVersion: DELEGATION_CONTRACT_VERSION, promptVersion: DELEGATION_PROMPT_VERSION,
  localSourceFormat: 'precepteur-p4-local-source', localSourceVersion: 1,
  projectionFormat: 'precepteur-p4-selected-projection', projectionVersion: 1,
  proposalFormat: 'precepteur-p4-program-proposal', proposalVersion: 1, permitVersion: 1,
  situation: 'project', action: 'propose-program', providerPermission: 'none', networkPermission: false, spendUsdMicros: 0,
  activityId: activity!.id, contentVersion: String(activity!.contentVersion), engineVersion: ENGINE_VERSION,
  scene: activity!.scene, allowedOps: activity!.allowedOps,
  localToolPolicy: 'p4-project-local-tools-v1', tools: ['simulate_program', 'convert_measure'],
  maxBlocks: 40, maxDepth: 4, maxSteps: 1000, claimMaxMs: 10_000,
} as const);
export interface AuthorizedPreparation {
  readonly format: 'precepteur-p4-child-prepared'; readonly version: 1;
  readonly source: LocalSourceSnapshot;
  readonly request: DelegationRequest;
  readonly manifest: typeof CLOSED_AUTHORIZED_MANIFEST;
}
export function captureAuthorizedPreparation(raw: AuthorizedPreparation): {
  packet: AuthorizedPreparation; projection: SelectedProjection;
} {
  const packet = captureAuthorizedJson(raw);
  if (!packet || Object.keys(packet).sort().join(',') !== 'format,manifest,request,source,version'
    || packet.format !== 'precepteur-p4-child-prepared' || packet.version !== 1
    || authorizedCanonicalJson(packet.manifest) !== authorizedCanonicalJson(CLOSED_AUTHORIZED_MANIFEST)) return refuse();
  const source = packet.source;
  // The existing strict snapshot checker validates all source fields, not only
  // these reads. Reads are safe here because the whole packet is already inert.
  assertLocalSource({ ownerId: source.binding.ownerId, id: source.binding.projectId,
    currentVersionId: source.binding.versionId, revision: source.binding.revision,
    activityId: source.activityId, contentVersion: source.contentVersion,
    draft: { program: source.program as DelegationRequest['context']['program'], scene: source.scene as Scene } }, source);
  const request = delegationRequestSchema.parse(packet.request);
  if (request.contract.situation !== 'project' || request.contract.action !== 'propose-program'
    || authorizedCanonicalJson(request.binding) !== authorizedCanonicalJson(source.binding)
    || request.activityId !== source.activityId || source.activityId !== CLOSED_AUTHORIZED_MANIFEST.activityId
    || source.contentVersion !== CLOSED_AUTHORIZED_MANIFEST.contentVersion
    || authorizedCanonicalJson(source.scene) !== authorizedCanonicalJson(CLOSED_AUTHORIZED_MANIFEST.scene)
    || authorizedCanonicalJson(request.context.program) !== authorizedCanonicalJson(source.program)) return refuse();
  const prepared = prepareProviderInput(request);
  if (prepared.kind !== 'ready'
    || authorizedCanonicalJson(prepared.input.activity.scene) !== authorizedCanonicalJson(CLOSED_AUTHORIZED_MANIFEST.scene)
    || authorizedCanonicalJson(prepared.input.activity.allowedOps) !== authorizedCanonicalJson(CLOSED_AUTHORIZED_MANIFEST.allowedOps)
    || authorizedCanonicalJson(prepared.input.tools) !== authorizedCanonicalJson(CLOSED_AUTHORIZED_MANIFEST.tools)) return refuse();
  return captureAuthorizedJson({ packet, projection: captureSelectedProjection(prepared.input) });
}
export function captureAuthorizedProposal(raw: ProgramProposal, input: ProviderInput): ProgramProposal {
  const proposal = parseProgramProposal(captureAuthorizedJson(raw));
  validateReplyForContract(proposal, input);
  return captureAuthorizedJson(proposal);
}
/** Digest the envelope, never an unversioned JSON.stringify of a loose reply. */
export const authorizedProposalEnvelope = (proposal: ProgramProposal) => ({ format: 'precepteur-p4-program-proposal', version: 1, proposal });
