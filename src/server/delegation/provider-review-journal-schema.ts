/** Provider review journal SYNTAX only. No file, owner, actor, consumed receipt, UV or grant is created. */
import { createHash } from 'node:crypto';
import { childDigest, childMetadata, childOpaqueId, childTime } from './child-authorization';
import { parseStoredProviderRunsV4, PROVIDER_RUNS_MAX, PROVIDER_RUN_FILE_MAX_BYTES,
  type ProviderPreparedRunV4 } from './provider-run-schema';

export const PROVIDER_REVIEW_JOURNAL_FORMAT = 'precepteur-provider-review-journal';
export const PROVIDER_REVIEW_NONCE_PURPOSE = 'provider-review-uv-v1';
export const PROVIDER_REVIEW_ATTEMPTS_MAX = 4;
export const PROVIDER_REVIEW_NONCES_MAX = PROVIDER_RUNS_MAX * PROVIDER_REVIEW_ATTEMPTS_MAX;
export const PROVIDER_REVIEW_NONCE_MAX_MS = 120_000;
export const PROVIDER_REVIEW_NONCE_MAX_BYTES = 8192;
export interface ProviderJournalOwnerStamp { readonly familyEpoch: string; readonly bootId: string }
export interface ProviderJournalRunRow {
  /** Historical creation capsule, not a live status once retiredAtMs is set. */
  readonly prepared: ProviderPreparedRunV4;
  readonly owner: ProviderJournalOwnerStamp;
  retiredAtMs: number | null;
}
interface ProviderReviewNonceCommon {
  readonly purpose: typeof PROVIDER_REVIEW_NONCE_PURPOSE;
  readonly challengeId: string; readonly runId: string;
  readonly challenge: string; readonly challengeSha256: string;
  readonly origin: string; readonly rpId: string;
  readonly createdAtMs: number; readonly expiresAtMs: number;
  readonly status: 'pending' | 'consumed' | 'invalidated'; readonly consumedAtMs: number | null;
  readonly contextRef: string; readonly authEpoch: number; readonly authGeneration: string;
}
export interface ProviderSharedReviewNonce extends ProviderReviewNonceCommon {
  readonly mode: 'shared-passkey';
  /** STORE-created random scoped reference. NEVER a general parent session hash. */
  readonly parentAuthorityId: string;
}
export interface ProviderSeparateReviewNonce extends ProviderReviewNonceCommon {
  readonly mode: 'separate-reviewed-passkey';
  /** Actual parent session/device references; syntax does not authenticate them. */
  readonly parentAuthorityId: string; readonly parentDeviceId: string;
}
export type ProviderReviewNonce = ProviderSharedReviewNonce | ProviderSeparateReviewNonce;
export interface StoredProviderReviewJournal {
  format: typeof PROVIDER_REVIEW_JOURNAL_FORMAT; version: 4;
  installationId: string; familyEpoch: string; bootId: string; keyId: string;
  clockMs: number; runs: ProviderJournalRunRow[]; nonces: ProviderReviewNonce[];
}
export class ProviderReviewJournalSchemaError extends Error {
  constructor() { super('Provider review journal metadata refused.'); this.name = 'ProviderReviewJournalSchemaError'; }
}
function invalid(): never { throw new ProviderReviewJournalSchemaError(); }
const id = (v: unknown): string => childOpaqueId(v) ? v : invalid();
const hex = (v: unknown): string => childDigest(v) ? v : invalid();
const time = (v: unknown): number => childTime(v) && !Object.is(v, -0) ? v : invalid();
function fields(raw: unknown, keys: readonly string[]) {
  const value = childMetadata(raw, keys);
  if (Object.values(Object.getOwnPropertyDescriptors(raw)).some(field => !field.enumerable)) invalid();
  return value;
}
/** Bounded own data descriptors only. No raw-array iteration/getter/toJSON is delegated to JSON. */
function list(raw: unknown, maximum: number): unknown[] {
  if (!Array.isArray(raw) || Object.getPrototypeOf(raw) !== Array.prototype || Object.getOwnPropertySymbols(raw).length) invalid();
  const d: Record<string, PropertyDescriptor> = Object.getOwnPropertyDescriptors(raw), length = d.length;
  const size: unknown = length && 'value' in length ? length.value : undefined;
  if (typeof size !== 'number' || !Number.isSafeInteger(size) || size < 0 || size > maximum
    || Object.keys(d).length !== size + 1) invalid();
  const result: unknown[] = [];
  for (let index = 0; index < size; index++) {
    const item = d[String(index)]; if (!item || !item.enumerable || !('value' in item)) invalid(); result.push(item.value);
  }
  return result;
}
// Called ONLY on reconstructed private primitive records/arrays, never on raw caller objects.
const jsonBytes = (value: unknown) => Buffer.byteLength(JSON.stringify(value), 'utf8');
const nonceKeys = ['purpose', 'mode', 'challengeId', 'runId', 'challenge', 'challengeSha256', 'origin', 'rpId',
  'createdAtMs', 'expiresAtMs', 'status', 'consumedAtMs', 'contextRef', 'authEpoch', 'authGeneration', 'parentAuthorityId'] as const;
/** Syntax only, not durable consumption or actual auth3/auth5 evidence. Branches stay disjoint. */
export function parseProviderReviewNonce(raw: unknown): ProviderReviewNonce {
  try {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) invalid();
    const discriminator = Object.getOwnPropertyDescriptor(raw, 'mode');
    if (!discriminator || !discriminator.enumerable || !('value' in discriminator)
      || (discriminator.value !== 'shared-passkey' && discriminator.value !== 'separate-reviewed-passkey')) invalid();
    const mode = discriminator.value === 'shared-passkey' ? 'shared-passkey' : 'separate-reviewed-passkey';
    const v = fields(raw, mode === 'shared-passkey' ? nonceKeys : [...nonceKeys, 'parentDeviceId']);
    if (v.purpose !== PROVIDER_REVIEW_NONCE_PURPOSE || typeof v.origin !== 'string' || v.origin.length > 2048
      || typeof v.rpId !== 'string' || v.rpId.length > 253 || typeof v.challenge !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(v.challenge)
      || (v.status !== 'pending' && v.status !== 'consumed' && v.status !== 'invalidated')) invalid();
    const createdAtMs = time(v.createdAtMs), expiresAtMs = time(v.expiresAtMs), consumedAtMs = v.consumedAtMs === null ? null : time(v.consumedAtMs);
    if (expiresAtMs <= createdAtMs || expiresAtMs - createdAtMs > PROVIDER_REVIEW_NONCE_MAX_MS
      || (consumedAtMs !== null && (consumedAtMs < createdAtMs || consumedAtMs >= expiresAtMs))
      || (v.status === 'pending' && consumedAtMs !== null) || (v.status === 'consumed' && consumedAtMs === null)) invalid();
    const url = new URL(v.origin);
    if (url.origin !== v.origin || url.hostname !== v.rpId
      || (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)))) invalid();
    const decoded = Buffer.from(v.challenge, 'base64url');
    if (decoded.length !== 32 || decoded.toString('base64url') !== v.challenge
      || createHash('sha256').update(decoded).digest('hex') !== hex(v.challengeSha256)) invalid();
    const common: ProviderReviewNonceCommon = { purpose: PROVIDER_REVIEW_NONCE_PURPOSE, challengeId: id(v.challengeId), runId: id(v.runId),
      challenge: v.challenge, challengeSha256: hex(v.challengeSha256), origin: v.origin, rpId: v.rpId,
      createdAtMs, expiresAtMs, status: v.status, consumedAtMs, contextRef: hex(v.contextRef), authEpoch: time(v.authEpoch), authGeneration: hex(v.authGeneration) };
    let result: ProviderReviewNonce;
    if (mode === 'shared-passkey') result = Object.freeze({ ...common, mode, parentAuthorityId: hex(v.parentAuthorityId) });
    else {
      if (typeof v.parentDeviceId !== 'string' || !/^app-[a-f0-9]{10}$/.test(v.parentDeviceId)) invalid();
      result = Object.freeze({ ...common, mode: 'separate-reviewed-passkey', parentAuthorityId: hex(v.parentAuthorityId), parentDeviceId: v.parentDeviceId });
    }
    if (jsonBytes(result) > PROVIDER_REVIEW_NONCE_MAX_BYTES) invalid(); return result;
  } catch { return invalid(); }
}

/** Per-record parsing avoids weakening captureAuthorizedJson's global262144-unit bound. The
 * final1MiB UTF8 meter includes all keys/envelope/commas and is charged BEFORE retaining each row.
 * Parsed header/scope IDs are metadata, never a substitute for the native owner's WeakSet/context.
 */
export function parseStoredProviderReviewJournal(raw: unknown): StoredProviderReviewJournal {
  try {
    const v = fields(raw, ['format', 'version', 'installationId', 'familyEpoch', 'bootId', 'keyId', 'clockMs', 'runs', 'nonces']);
    if (v.format !== PROVIDER_REVIEW_JOURNAL_FORMAT || v.version !== 4) invalid();
    const header = { version: 4 as const, installationId: id(v.installationId), familyEpoch: hex(v.familyEpoch), bootId: hex(v.bootId), keyId: hex(v.keyId), clockMs: time(v.clockMs) };
    const result: StoredProviderReviewJournal = { format: PROVIDER_REVIEW_JOURNAL_FORMAT, ...header, runs: [], nonces: [] };
    let totalBytes = jsonBytes(result);
    function charge(value: unknown, comma: boolean) { totalBytes += jsonBytes(value) + (comma ? 1 : 0); if (totalBytes > PROVIDER_RUN_FILE_MAX_BYTES) invalid(); }
    for (const rawRow of list(v.runs, PROVIDER_RUNS_MAX)) {
      const row = fields(rawRow, ['prepared', 'owner', 'retiredAtMs']), owner = fields(row.owner, ['familyEpoch', 'bootId']);
      const parsed = parseStoredProviderRunsV4({ ...header, runs: [row.prepared] }), prepared = Object.freeze(parsed.runs[0]);
      const stamp = Object.freeze({ familyEpoch: hex(owner.familyEpoch), bootId: hex(owner.bootId) });
      const retiredAtMs = row.retiredAtMs === null ? null : time(row.retiredAtMs);
      if (retiredAtMs !== null && (retiredAtMs < prepared.createdAtMs || retiredAtMs > header.clockMs)) invalid();
      if (retiredAtMs === null && (stamp.familyEpoch !== header.familyEpoch || stamp.bootId !== header.bootId)) invalid();
      const copy: ProviderJournalRunRow = { prepared, owner: stamp, retiredAtMs }; charge(copy, result.runs.length > 0); result.runs.push(copy);
    }
    const runs = new Map(result.runs.map(row => [row.prepared.runId, row])); if (runs.size !== result.runs.length) invalid();
    const challengeIds = new Set<string>(), challenges = new Set<string>(), sharedAuthorities = new Set<string>();
    const groups = new Map<string, ProviderReviewNonce[]>();
    for (const rawNonce of list(v.nonces, PROVIDER_REVIEW_NONCES_MAX)) {
      const nonce = parseProviderReviewNonce(rawNonce), row = runs.get(nonce.runId); if (!row) invalid();
      const prior = groups.get(nonce.runId) ?? [];
      const previousConsumedAt = prior.length ? prior[prior.length - 1].consumedAtMs : null;
      if (previousConsumedAt !== null && previousConsumedAt > nonce.createdAtMs) invalid();
      if (challengeIds.has(nonce.challengeId) || challenges.has(nonce.challenge) || prior.length >= PROVIDER_REVIEW_ATTEMPTS_MAX
        || nonce.createdAtMs < row.prepared.createdAtMs || nonce.createdAtMs > header.clockMs
        || nonce.expiresAtMs > row.prepared.expiresAtMs || nonce.expiresAtMs > row.prepared.selectionExpiresAtMs
        || (nonce.consumedAtMs !== null && nonce.consumedAtMs > header.clockMs)
        || (prior.length && nonce.createdAtMs < prior[prior.length - 1].createdAtMs)
        || (row.retiredAtMs !== null && (nonce.status !== 'invalidated' || nonce.createdAtMs > row.retiredAtMs
          || (nonce.consumedAtMs !== null && nonce.consumedAtMs > row.retiredAtMs)))) invalid();
      if (nonce.mode === 'separate-reviewed-passkey' && nonce.parentDeviceId === row.prepared.deviceId) invalid();
      if (nonce.mode === 'shared-passkey') { if (sharedAuthorities.has(nonce.parentAuthorityId)) invalid(); sharedAuthorities.add(nonce.parentAuthorityId); }
      charge(nonce, result.nonces.length > 0); result.nonces.push(nonce); prior.push(nonce); groups.set(nonce.runId, prior);
      challengeIds.add(nonce.challengeId); challenges.add(nonce.challenge);
    }
    for (const nonces of groups.values()) {
      const active = nonces.filter(nonce => nonce.status !== 'invalidated');
      if (active.length > 1 || (active.length === 1 && active[0] !== nonces[nonces.length - 1])) invalid();
    }
    if (jsonBytes(result) !== totalBytes) invalid(); return result;
  } catch { return invalid(); }
}

/** Paid purpose is a separate grammar. The historical v4 parsers above stay strict. */
export const PROVIDER_PAID_INTENT_PURPOSE = 'provider-paid-intent-v1';
export type ProviderPaidReviewNonce =
  | (Omit<ProviderSharedReviewNonce, 'purpose'> & { readonly purpose: typeof PROVIDER_PAID_INTENT_PURPOSE; readonly intentId: string; readonly intentSha256: string })
  | (Omit<ProviderSeparateReviewNonce, 'purpose'> & { readonly purpose: typeof PROVIDER_PAID_INTENT_PURPOSE; readonly intentId: string; readonly intentSha256: string });
export type ProviderJournalNonce = ProviderReviewNonce | ProviderPaidReviewNonce;
export interface ProviderPaidAuthorization {
  readonly purpose: typeof PROVIDER_PAID_INTENT_PURPOSE;
  readonly intentId: string; readonly intentSha256: string; readonly challengeId: string;
  readonly credentialIdSha256: string; readonly authorizedAtMs: number; readonly expiresAtMs: number;
  readonly status: 'authorized' | 'running'; readonly startedAtMs: number | null; readonly executionId: string | null;
}
export interface ProviderPaidJournalRunRow extends ProviderJournalRunRow { authorization: ProviderPaidAuthorization | null }
export interface StoredProviderPaidJournal extends Omit<StoredProviderReviewJournal, 'version' | 'runs' | 'nonces'> {
  version: 5; runs: ProviderPaidJournalRunRow[]; nonces: ProviderJournalNonce[];
}
/** Mutable IO view only. A v5 parser requires authorization on EVERY row; v4 forbids it. */
export interface ProviderJournalData extends Omit<StoredProviderReviewJournal, 'version' | 'runs' | 'nonces'> {
  version: 4 | 5; runs: Array<ProviderJournalRunRow & { authorization?: ProviderPaidAuthorization | null }>;
  nonces: ProviderJournalNonce[];
}
export function parseProviderPaidReviewNonce(raw: unknown): ProviderPaidReviewNonce {
  try {
    const mode = raw && typeof raw === 'object' ? Object.getOwnPropertyDescriptor(raw, 'mode') : undefined;
    if (!mode || !('value' in mode)) invalid();
    const v = fields(raw, [...nonceKeys, ...(mode.value === 'separate-reviewed-passkey' ? ['parentDeviceId'] : []), 'intentId', 'intentSha256']);
    if (v.purpose !== PROVIDER_PAID_INTENT_PURPOSE) invalid();
    const { intentId, intentSha256, ...common } = v;
    const parsed = parseProviderReviewNonce({ ...common, purpose: PROVIDER_REVIEW_NONCE_PURPOSE });
    const result: ProviderPaidReviewNonce = Object.freeze({ ...parsed, purpose: PROVIDER_PAID_INTENT_PURPOSE, intentId: id(intentId), intentSha256: hex(intentSha256) });
    if (jsonBytes(result) > PROVIDER_REVIEW_NONCE_MAX_BYTES) invalid(); return result;
  } catch { return invalid(); }
}
export function parseProviderJournalNonce(raw: unknown): ProviderJournalNonce {
  const purpose = raw && typeof raw === 'object' ? Object.getOwnPropertyDescriptor(raw, 'purpose') : undefined;
  return purpose && 'value' in purpose && purpose.value === PROVIDER_PAID_INTENT_PURPOSE
    ? parseProviderPaidReviewNonce(raw) : parseProviderReviewNonce(raw);
}
function authorization(raw: unknown, row: ProviderJournalRunRow, nonces: readonly ProviderJournalNonce[], clockMs: number): ProviderPaidAuthorization {
  const v = fields(raw, ['purpose', 'intentId', 'intentSha256', 'challengeId', 'credentialIdSha256', 'authorizedAtMs', 'expiresAtMs', 'status', 'startedAtMs', 'executionId']);
  if (v.purpose !== PROVIDER_PAID_INTENT_PURPOSE || (v.status !== 'authorized' && v.status !== 'running')) invalid();
  const authorizedAtMs = time(v.authorizedAtMs), expiresAtMs = time(v.expiresAtMs);
  const startedAtMs = v.startedAtMs === null ? null : time(v.startedAtMs), executionId = v.executionId === null ? null : id(v.executionId);
  const nonce = nonces.find(n => n.runId === row.prepared.runId && n.challengeId === v.challengeId);
  if (!nonce || nonce.purpose !== PROVIDER_PAID_INTENT_PURPOSE || nonce.intentId !== v.intentId || nonce.intentSha256 !== v.intentSha256
    || nonce.consumedAtMs === null || nonce.status === 'pending' || (row.retiredAtMs === null && nonce.status !== 'consumed')
    || authorizedAtMs < nonce.consumedAtMs || authorizedAtMs >= nonce.expiresAtMs
    || authorizedAtMs > clockMs || expiresAtMs <= authorizedAtMs || expiresAtMs > row.prepared.expiresAtMs
    || (row.retiredAtMs !== null && authorizedAtMs > row.retiredAtMs)
    || (v.status === 'authorized' && (startedAtMs !== null || executionId !== null))
    || (v.status === 'running' && (startedAtMs === null || executionId === null || startedAtMs < authorizedAtMs
      || startedAtMs >= expiresAtMs || expiresAtMs - startedAtMs > 120_000 || startedAtMs > clockMs
      || (row.retiredAtMs !== null && startedAtMs > row.retiredAtMs)))) invalid();
  return Object.freeze({ purpose: PROVIDER_PAID_INTENT_PURPOSE, intentId: id(v.intentId), intentSha256: hex(v.intentSha256),
    challengeId: id(v.challengeId), credentialIdSha256: hex(v.credentialIdSha256), authorizedAtMs, expiresAtMs,
    status: v.status, startedAtMs, executionId });
}
/** v4 remains review-only. No version, parsed row or durable state is a live grant. */
export function parseStoredProviderJournal(raw: unknown): ProviderJournalData {
  try {
    const version = raw && typeof raw === 'object' ? Object.getOwnPropertyDescriptor(raw, 'version') : undefined;
    if (version && 'value' in version && version.value === 4) return parseStoredProviderReviewJournal(raw);
    const v = fields(raw, ['format', 'version', 'installationId', 'familyEpoch', 'bootId', 'keyId', 'clockMs', 'runs', 'nonces']);
    if (v.version !== 5) invalid();
    const rows = list(v.runs, PROVIDER_RUNS_MAX).map(value => fields(value, ['prepared', 'owner', 'retiredAtMs', 'authorization']));
    const nonces: ProviderJournalNonce[] = [], intentIds = new Set<string>(); let nonceBytes = 0;
    for (const value of list(v.nonces, PROVIDER_REVIEW_NONCES_MAX)) {
      const nonce = parseProviderJournalNonce(value); nonceBytes += jsonBytes(nonce) + (nonces.length ? 1 : 0);
      if (nonceBytes > PROVIDER_RUN_FILE_MAX_BYTES) invalid();
      if (nonce.purpose === PROVIDER_PAID_INTENT_PURPOSE) {
        if (intentIds.has(nonce.intentId)) invalid(); intentIds.add(nonce.intentId);
      }
      nonces.push(nonce);
    }
    // Reuse the WHOLE v4 chronology, identity, attempt, retirement and byte checks,
    // without teaching its public nonce parser to accept a paid purpose.
    const legacy = parseStoredProviderReviewJournal({ ...v, version: 4,
      runs: rows.map(({ authorization: ignored, ...row }) => { void ignored; return row; }),
      nonces: nonces.map(n => { if (n.purpose === PROVIDER_REVIEW_NONCE_PURPOSE) return n;
        const { intentId: ignoredId, intentSha256: ignoredSha, ...common } = n; void ignoredId; void ignoredSha;
        return { ...common, purpose: PROVIDER_REVIEW_NONCE_PURPOSE }; }) });
    const result: StoredProviderPaidJournal = { ...legacy, version: 5, nonces, runs: [] }, executionIds = new Set<string>();
    let totalBytes = jsonBytes(result); if (totalBytes > PROVIDER_RUN_FILE_MAX_BYTES) invalid();
    for (const [i, row] of legacy.runs.entries()) {
      const copy: ProviderPaidJournalRunRow = { ...row, authorization: rows[i].authorization === null ? null
        : authorization(rows[i].authorization, row, nonces, legacy.clockMs) };
      if (copy.authorization?.executionId) {
        if (executionIds.has(copy.authorization.executionId)) invalid(); executionIds.add(copy.authorization.executionId);
      }
      totalBytes += jsonBytes(copy) + (result.runs.length ? 1 : 0);
      if (totalBytes > PROVIDER_RUN_FILE_MAX_BYTES) invalid(); result.runs.push(copy);
    }
    if (jsonBytes(result) !== totalBytes) invalid(); return result;
  } catch { return invalid(); }
}
