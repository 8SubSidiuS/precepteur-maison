/** Additive provider-v4 PREPARED metadata only. No owner, persistence, actor, UV, reserve or claim. */
import { createHash } from 'node:crypto';
import { authorizedCanonicalJson, captureAuthorizedJson } from '@/engines/delegation/projection-json';
import { prepareProviderSelection, type ProviderSelectionConsumer } from '@/engines/delegation/provider-selection';
import { childDigest, childMetadata, childOpaqueId, childTime } from './child-authorization';
import { parsePreparedProviderBinding } from './provider-run-binding';
import { PROVIDER_SELECTED_POLICY_ID, readRecognizedProviderPolicy } from './provider-policy-registry';

export const PROVIDER_RUNS_VERSION = 4;
export const PROVIDER_RUNS_MAX = 256;
export const PROVIDER_RUN_FILE_MAX_BYTES = 1_048_576;
export const PROVIDER_RUN_BINDING_MAX_BYTES = 1024;
export const PROVIDER_RUN_SELECTION_MAX_MS = 300_000;
const consumers: readonly ProviderSelectionConsumer[] = ['lesson-learning', 'mission-work', 'mission-correction', 'flash-verification', 'program-project'];
/** Immutable references only. Actual program/activity lives in the selected projection, not a fake text activity. */
export interface ProviderRunBindingV4 {
  readonly consumer: ProviderSelectionConsumer;
  readonly projectionSha256: string;
  /** Opaque local snapshot/phase fingerprint; never server-attested ownership/version or absence of ABA. */
  readonly bindingSha256: string;
  /** SHA of the DISTINCT real recognized policy manifest, not descriptionSha256. */
  readonly manifestSha256: string;
  readonly configurationSha256: string;
  /** Stable cumulative financial installation address; no duplicated ledgerScopeId, balance or credit. */
  readonly installationBudgetScopeSha256: string;
}
export interface ProviderPreparedRunV4 {
  runId: string; childKey: string; deviceId: string; binding: ProviderRunBindingV4;
  status: 'prepared'; createdAtMs: number; expiresAtMs: number; selectionExpiresAtMs: number;
}
/** Future single IO owner creates these IDs itself, under genuine child authority and a LIVE policy.
 * Parsing these bytes NEVER supplies that ownership/authority. No installed file is read or changed.
 * Further states require the real provider UV/nonce/store composition before extending this grammar.
 */
export interface StoredProviderRunsV4 {
  version: 4; installationId: string; familyEpoch: string; bootId: string; keyId: string;
  clockMs: number; runs: ProviderPreparedRunV4[];
}
export class ProviderRunSchemaError extends Error {
  constructor() { super('Provider run metadata refused.'); this.name = 'ProviderRunSchemaError'; }
}
function invalid(): never { throw new ProviderRunSchemaError(); }
const digest = (text: string) => createHash('sha256').update(text, 'utf8').digest('hex');
const canonicalDigest = (value: unknown) => digest(authorizedCanonicalJson(value));
const hex = (raw: unknown): string => childDigest(raw) ? raw : invalid();
const id = (raw: unknown): string => childOpaqueId(raw) ? raw : invalid();
const time = (raw: unknown): number => childTime(raw) && !Object.is(raw, -0) ? raw : invalid();
function fields(raw: unknown, names: readonly string[]) {
  // Common inert JSON primitives, NOT a second identity/authentication parser.
  const result = childMetadata(raw, names);
  if (Object.values(Object.getOwnPropertyDescriptors(raw)).some(field => !field.enumerable)) invalid();
  return result;
}
function capture(raw: unknown, limit: number): unknown {
  const copy = captureAuthorizedJson(raw);
  if (Buffer.byteLength(authorizedCanonicalJson(copy), 'utf8') > limit) invalid();
  return copy;
}
function binding(raw: unknown): ProviderRunBindingV4 {
  const v = fields(raw, ['consumer', 'projectionSha256', 'bindingSha256', 'manifestSha256', 'configurationSha256', 'installationBudgetScopeSha256']);
  const consumer = consumers.find(value => value === v.consumer); if (!consumer) invalid();
  return Object.freeze({ consumer, projectionSha256: hex(v.projectionSha256), bindingSha256: hex(v.bindingSha256),
    manifestSha256: hex(v.manifestSha256), configurationSha256: hex(v.configurationSha256),
    installationBudgetScopeSha256: hex(v.installationBudgetScopeSha256) });
}
/** Strict syntax ONLY. A caller may parse arbitrary well-formed hashes; this does not recognize a policy. */
export function parseProviderRunBindingV4(raw: unknown): ProviderRunBindingV4 {
  try { return binding(capture(raw, PROVIDER_RUN_BINDING_MAX_BYTES)); } catch { return invalid(); }
}

/** Positive derivation from the REAL same-instance registry+handle only. It recouples actual selected
 * bytes, configuration and canonical manifest; no metadata parser/description JSON can replace it.
 * The return is still historical data, NOT a child/parent proof, registry lease or emission permission.
 * The future store MUST re-read that same nominal policy and genuine actors after its own awaits.
 */
export function deriveProviderRunBindingV4(rawRegistry: unknown, rawPolicy: unknown): ProviderRunBindingV4 {
  try {
    const view = readRecognizedProviderPolicy(rawRegistry, rawPolicy), manifest = view.manifest, description = view.description;
    const selected = prepareProviderSelection(description.selection); if (selected.kind !== 'reviewable') invalid();
    const prepared = parsePreparedProviderBinding(manifest.preparedBinding), { descriptionSha256, ...payload } = description;
    if (manifest.format !== 'precepteur-p4-selected-provider-policy-manifest' || manifest.version !== 1
      || manifest.policyId !== PROVIDER_SELECTED_POLICY_ID || manifest.purpose !== 'requires-fresh-review-not-a-grant'
      || manifest.requirements.permissionToEmit !== 'none'
      || authorizedCanonicalJson(manifest) !== view.manifestCanonicalJson || digest(view.manifestCanonicalJson) !== view.manifestSha256
      || canonicalDigest(payload) !== descriptionSha256 || prepared.descriptionSha256 !== descriptionSha256
      || prepared.consumer !== selected.selection.consumer || prepared.projectionSha256 !== canonicalDigest(selected.selection)
      || prepared.projectionSha256 !== description.selectionSha256 || prepared.configurationSha256 !== description.configurationSha256
      || prepared.installationBudgetScopeSha256 !== description.budget.installationScopeSha256
      || manifest.financial.installationBudgetUsdMicros !== description.budget.declaredCeilingUsdMicros) invalid();
    return parseProviderRunBindingV4({ consumer: selected.selection.consumer, projectionSha256: prepared.projectionSha256,
      bindingSha256: prepared.bindingSha256, manifestSha256: view.manifestSha256,
      configurationSha256: prepared.configurationSha256, installationBudgetScopeSha256: prepared.installationBudgetScopeSha256 });
  } catch { return invalid(); }
}

function run(raw: unknown, clockMs: number): ProviderPreparedRunV4 {
  const v = fields(raw, ['runId', 'childKey', 'deviceId', 'binding', 'status', 'createdAtMs', 'expiresAtMs', 'selectionExpiresAtMs']);
  if (v.status !== 'prepared' || typeof v.childKey !== 'string' || !/^[a-z0-9-]{1,40}$/.test(v.childKey)
    || typeof v.deviceId !== 'string' || !/^app-[a-f0-9]{10}$/.test(v.deviceId)) invalid();
  const createdAtMs = time(v.createdAtMs), expiresAtMs = time(v.expiresAtMs), selectionExpiresAtMs = time(v.selectionExpiresAtMs);
  if (createdAtMs > clockMs || expiresAtMs <= createdAtMs || selectionExpiresAtMs <= createdAtMs
    || expiresAtMs > selectionExpiresAtMs || selectionExpiresAtMs - createdAtMs > PROVIDER_RUN_SELECTION_MAX_MS) invalid();
  return { runId: id(v.runId), childKey: v.childKey, deviceId: v.deviceId, binding: binding(v.binding), status: 'prepared',
    createdAtMs, expiresAtMs, selectionExpiresAtMs };
}
/** Bounded private metadata copy for the future shared IO kernel. No disk/owner/migration/boot action.
 * v1/v2/v3, authorization fields and every unimplemented state are rejected with their bytes untouched.
 * Expired prepared metadata can be read for housekeeping; parsing never renews an expiry.
 */
export function parseStoredProviderRunsV4(raw: unknown): StoredProviderRunsV4 {
  try {
    const v = fields(capture(raw, PROVIDER_RUN_FILE_MAX_BYTES), ['version', 'installationId', 'familyEpoch', 'bootId', 'keyId', 'clockMs', 'runs']);
    if (v.version !== 4 || !Array.isArray(v.runs) || v.runs.length > PROVIDER_RUNS_MAX) invalid();
    const clockMs = time(v.clockMs), runs = v.runs.map(value => run(value, clockMs));
    if (new Set(runs.map(value => value.runId)).size !== runs.length) invalid();
    return { version: 4, installationId: id(v.installationId), familyEpoch: hex(v.familyEpoch), bootId: hex(v.bootId),
      keyId: hex(v.keyId), clockMs, runs };
  } catch { return invalid(); }
}
