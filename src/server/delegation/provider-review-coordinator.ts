/** Actual native provider review/ACK/nonce/UV composition. No grant, route or producer. */
import { createHash, randomUUID } from 'node:crypto';
import { captureProviderRequest } from './provider-request';
import { authorizedCanonicalJson, captureAuthorizedJson } from '@/engines/delegation/projection-json';
import type { RequiredParentDeclaration, ProviderSelectionTool } from '@/engines/delegation/provider-selection';
import { readParentApprovalContextEvidence } from '../agent/auth-safety';
import { readParentReviewContextEvidence } from '../agent/parent-review-passkey';
import { readSyncConfig } from '@/server/sync/config';
import { getFamilyRegistry } from '@/server/sync/family';
import { childMetadata, childDigest, childOpaqueId, readChildRunActor, readChildRunActors,
  type ChildAuthority, type ParentAuthority } from './child-authorization';
import { readProviderReviewJournalCoordinatorPort, type OwnedProviderReviewJournal, type ProviderJournalActors,
  type PendingProviderReview, type ProviderJournalUvEvidence } from './provider-review-journal';
import type { ProviderPreparedRunV4 } from './provider-run-schema';
import type { RecognizedProviderPolicy, ProviderPolicyView } from './provider-policy-registry';

export const PROVIDER_REVIEW_COORDINATOR_LIMITS = Object.freeze({ entries: 64, retainedBytes: 1_048_576,
  reviewBytes: 65_536, inputBytes: 65_536, responseBytes: 49_152, lifetimeMs: 120_000 });
const ENTRY_BYTES = 4096;
const sha = (value: string) => createHash('sha256').update(value, 'utf8').digest('hex');
const same = (a: unknown, b: unknown) => authorizedCanonicalJson(a) === authorizedCanonicalJson(b);
export class ProviderReviewCoordinatorError extends Error {
  constructor(readonly code: 'invalid-input' | 'scope' | 'state' | 'expired' | 'capacity' | 'closed') {
    super('Cette relecture fournisseur doit être reprise depuis sa sélection actuelle.'); this.name = 'ProviderReviewCoordinatorError';
  }
}
function fail(code: ProviderReviewCoordinatorError['code']): never { throw new ProviderReviewCoordinatorError(code); }
function fields(raw: unknown, names: readonly string[]) {
  const value = childMetadata(raw, names);
  if (Object.values(Object.getOwnPropertyDescriptors(raw)).some(d => !d.enumerable)) return fail('invalid-input');
  return value;
}
function capture(raw: unknown, extra: readonly string[] = []): Record<string, unknown> & { childKey: string; runId: string } {
  const copy = captureAuthorizedJson(raw);
  if (Buffer.byteLength(authorizedCanonicalJson(copy), 'utf8') > PROVIDER_REVIEW_COORDINATOR_LIMITS.inputBytes) return fail('invalid-input');
  const v = fields(copy, ['childKey', 'runId', ...extra]);
  if (typeof v.childKey !== 'string' || !/^[a-z0-9-]{1,40}$/.test(v.childKey) || !childOpaqueId(v.runId)) return fail('invalid-input');
  return { ...v, childKey: v.childKey, runId: v.runId };
}
function receipt(v: Record<string, unknown>) {
  if (!childOpaqueId(v.deliveryId) || !childDigest(v.reviewSha256)) return fail('invalid-input');
  return { deliveryId: v.deliveryId, reviewSha256: v.reviewSha256 };
}
function captureActors(raw: ProviderJournalActors): ProviderJournalActors {
  if (!raw || typeof raw !== 'object') return fail('invalid-input');
  const mode = Object.getOwnPropertyDescriptor(raw, 'mode'); if (!mode || !('value' in mode)) return fail('invalid-input');
  if (mode.value === 'shared-passkey') {
    const v = fields(raw, ['mode', 'child', 'context']);
    return Object.freeze({ mode: 'shared-passkey', child: v.child as ChildAuthority, context: v.context as Extract<ProviderJournalActors, { mode: 'shared-passkey' }>['context'] });
  }
  if (mode.value !== 'separate-reviewed-passkey') return fail('invalid-input');
  const v = fields(raw, ['mode', 'actors', 'context']), pair = fields(v.actors, ['child', 'parent']);
  return Object.freeze({ mode: 'separate-reviewed-passkey', actors: Object.freeze({ child: pair.child as ChildAuthority, parent: pair.parent as ParentAuthority }),
    context: v.context as Extract<ProviderJournalActors, { mode: 'separate-reviewed-passkey' }>['context'] });
}
function scope(actual: ProviderJournalActors, at: number) {
  const child = readChildRunActor(actual.mode === 'shared-passkey' ? actual.child : actual.actors.child, at);
  if (child.kind !== 'child') return fail('scope');
  const context = actual.mode === 'shared-passkey' ? readParentApprovalContextEvidence(actual.context, at) : readParentReviewContextEvidence(actual.context, at);
  const parent = actual.mode === 'separate-reviewed-passkey' ? readChildRunActors(actual.actors, at).parent : null;
  if (actual.mode === 'separate-reviewed-passkey') {
    const view = readParentReviewContextEvidence(actual.context, at);
    if (!parent || parent.deviceId === child.deviceId || parent.deviceId !== view.parentDeviceId || parent.authorityId !== view.parentAuthorityId) return fail('scope');
  }
  return { tuple: Object.freeze({ mode: actual.mode, installationId: child.installationId, familyEpoch: child.familyEpoch,
    childKey: child.childKey, deviceId: child.deviceId, contextRef: context.contextRef, authEpoch: context.authEpoch,
    authGeneration: context.authGeneration, origin: context.origin, rpId: context.rpId,
    parentAuthorityId: parent?.authorityId ?? null, parentDeviceId: parent?.deviceId ?? null }),
    expiresAtMs: Math.min(child.expiresAtMs, context.expiresAtMs, parent?.expiresAtMs ?? Number.MAX_SAFE_INTEGER) };
}
type Scope = ReturnType<typeof scope>['tuple'];
const toolLabels: Record<ProviderSelectionTool, string> = { simulate_program: 'Simuler le programme choisi', convert_measure: 'Convertir une mesure' };
const declarationLabels: Record<RequiredParentDeclaration, string> = {
  'school-rule-allowed': 'Je déclare que cette aide est autorisée pour ce travail scolaire.',
  'correction-reviewed': 'Je déclare avoir choisi la tentative et la correction à relire.',
};
function dollars(micros: number) {
  const whole = Math.floor(micros / 1_000_000), fraction = String(micros % 1_000_000).padStart(6, '0').replace(/0+$/, '');
  return `${whole}${fraction ? `,${fraction}` : ''} USD`;
}
/** Display data only. Technical hashes/versions remain in the separate protocol envelope. */
function readable(view: ProviderPolicyView, recipient: string) {
  const d = view.description;
  return captureAuthorizedJson({ recipient, selection: d.selection,
    tools: d.tools.map(tool => ({ name: tool, label: toolLabels[tool] })),
    declarations: d.requiredParentDeclarations.map(id => ({ id, label: declarationLabels[id] })),
    provider: { name: d.provider.name, model: d.provider.model },
    limits: { responsesAtMost: d.limits.maxGenerations, localToolsAtMost: d.limits.maxTools,
      totalSecondsAtMost: Math.ceil(d.limits.totalDeadlineMs / 1000), inputTokensAtMost: d.limits.maxInputTokens,
      tokensPerResponseAtMost: d.limits.maxOutputTokens },
    cost: { currency: d.prices.currency, declaredAsOf: d.prices.declaredAsOf,
      countPerMillionTokens: dollars(d.prices.countInput), inputPerMillionTokens: dollars(d.prices.input), outputPerMillionTokens: dollars(d.prices.output),
      installationCeiling: dollars(d.budget.declaredCeilingUsdMicros), configuredTokenCeiling: dollars(d.budget.configuredTokenCeilingUsdMicros),
      explanation: 'Plafonds aux tarifs déclarés, non vérifiés. Le solde, la facture, les taxes et les frais du compte ne sont pas attestés.' },
    data: { ...d.data, transmitted: 'Uniquement la sélection affichée et les résultats des outils reconnus.',
      source: 'La provenance et les déclarations de cette sélection ne sont pas attestées.' },
    acknowledgement: 'Accuser réception ne prouve ni lecture ni compréhension. Une vérification utilisateur propre à cette relecture reste nécessaire.',
    permissions: { provider: 'none' as const, network: false, spendUsdMicros: 0 } });
}
interface ReviewProtocol {
  mode: ProviderJournalActors['mode']; childKey: string; runId: string; deliveryId: string;
  binding: ProviderPreparedRunV4['binding']; policyId: string; manifestSha256: string;
  configurationSha256: string; provider: ProviderPolicyView['description']['provider'];
  configuration: Pick<ProviderPolicyView['description'], 'prices' | 'limits' | 'data'>;
  deliveredAtMs: number; expiresAtMs: number; selectionExpiresAtMs: number;
}
export interface DeliveredProviderReview {
  stage: 'review'; format: 'precepteur-p4-provider-parent-review'; version: 1;
  protocol: Readonly<ReviewProtocol>; parent: ReturnType<typeof readable>; reviewSha256: string;
}
type ReferenceBody = { runId: string; childKey: string; deliveryId: string; reviewSha256: string; expiresAtMs: number };
export type ProviderReviewBody = DeliveredProviderReview
  | { stage: 'prepared'; runId: string; childKey: string; selectionExpiresAtMs: number; permissionToEmit: 'none' }
  | (ReferenceBody & { stage: 'acknowledged'; parentDeclarations: readonly RequiredParentDeclaration[]; acknowledgementIsNotComprehension: true })
  | (ReferenceBody & { stage: 'options'; challengeId: string; options: Awaited<ReturnType<ReturnType<typeof readProviderReviewJournalCoordinatorPort>['optionsUnderLifecycle']>> })
  | (ReferenceBody & { stage: 'review-uv-completed'; challengeId: string; permissionToEmit: 'none'; providerAuthority: 'not-issued' });

/** The actual SDK returns its absent optional extension as an own undefined field.
 * Omit that one absent output field; every remaining descriptor still passes the
 * strict inert JSON capture. Client input never goes through this adaptation.
 */
function nativeOptionsForReply(raw: Extract<ProviderReviewBody, { stage: 'options' }>['options']) {
  const descriptors: PropertyDescriptorMap = Object.getOwnPropertyDescriptors(raw);
  const extension = descriptors.extensions;
  if (extension && 'value' in extension && extension.enumerable && extension.value === undefined) delete descriptors.extensions;
  return captureAuthorizedJson(Object.create(Object.getPrototypeOf(raw), descriptors) as typeof raw);
}
declare const confirmationBrand: unique symbol;
export interface ProviderReviewResponseConfirmation { readonly [confirmationBrand]: true }
export interface ProviderReviewReply { readonly body: ProviderReviewBody; readonly confirmation: ProviderReviewResponseConfirmation }
export interface ProviderReviewCoordinator {
  prepareUnderLifecycle(request: Request, child: ChildAuthority, policy: RecognizedProviderPolicy): Promise<ProviderReviewReply>;
  targetUnderLifecycle(parent: ParentAuthority, runId: string): Readonly<{ childKey: string; deviceId: string }>;
  reviewUnderLifecycle(request: Request, actors: ProviderJournalActors, selector: unknown): Promise<ProviderReviewReply>;
  acknowledgeUnderLifecycle(request: Request, actors: ProviderJournalActors, input: unknown): Promise<ProviderReviewReply>;
  optionsUnderLifecycle(request: Request, actors: ProviderJournalActors, input: unknown): Promise<ProviderReviewReply>;
  verifyUnderLifecycle(request: Request, actors: ProviderJournalActors, input: unknown): Promise<ProviderReviewReply>;
  assertResponse(confirmation: unknown): void;
  closeAdmission(): void; close(): Promise<void>;
}
type Phase = 'delivered' | 'acknowledged' | 'options-pending' | 'options-ready' | 'verifying' | 'uv-completed' | 'failed';
interface Lease {
  revision: number; id: string; digest: string; recipient: string; scope: Scope; phase: Phase;
  expiresAtMs: number; model: DeliveredProviderReview; canonical: string; bytes: number;
  declarations: readonly RequiredParentDeclaration[] | null; pending?: PendingProviderReview; challengeId?: string;
  evidence?: ProviderJournalUvEvidence; controller?: AbortController;
}
interface Entry { prepared: ProviderPreparedRunV4; policy: RecognizedProviderPolicy; revision: number; lease: Lease | null }
type ConfirmationSubject = { kind: 'prepare'; actors: ChildAuthority }
  | { kind: 'review' | 'ack' | 'options' | 'uv'; actors: ProviderJournalActors };
type Confirmation = ConfirmationSubject & { entry: Entry; revision: number; request: Request; sourceSignal: AbortSignal };
const coordinators = new WeakMap<object, ProviderReviewCoordinator>();

/** Entire composition comes from ONE actually constructed journal, before any client data. */
export function createProviderReviewCoordinator(owned: OwnedProviderReviewJournal): ProviderReviewCoordinator {
  const port = readProviderReviewJournalCoordinatorPort(owned), existing = coordinators.get(owned); if (existing) return existing;
  const family = getFamilyRegistry(readSyncConfig().dataDir), readMembers = family.list.bind(family);
  let closed = false, version = 0, leaseBytes = 0;
  const entries = new Map<string, Entry>(), admissions = new Set<object>(), controllers = new Set<AbortController>();
  let confirmations = new WeakMap<object, Confirmation>();
  function now() { if (closed) return fail('closed'); return port.assertCurrent(); }
  function operation(raw: Request) {
    if (!(raw instanceof Request)) return fail('invalid-input');
    return captureProviderRequest(raw, controllers, closed);
  }
  const retained = () => (entries.size + admissions.size) * ENTRY_BYTES + leaseBytes;
  function prune(at: number) {
    for (const [id, e] of entries) if (at >= e.prepared.expiresAtMs || at >= e.prepared.selectionExpiresAtMs) {
      e.lease?.controller?.abort(); leaseBytes -= e.lease?.bytes ?? 0; entries.delete(id);
    }
  }
  function prepared(entry: Entry, request: Request) {
    now(); port.assertRequest(request);
    if (entries.get(entry.prepared.runId) !== entry) return fail('state');
    const policy = port.readPolicy(entry.policy);
    if (!same(port.deriveBinding(entry.policy), entry.prepared.binding)) return fail('scope');
    const t = now(); if (request.signal.aborted || t >= entry.prepared.expiresAtMs || t >= entry.prepared.selectionExpiresAtMs || t >= policy.expiresAtMs) return fail('expired');
    return { t, policy };
  }
  function live(entry: Entry, actual: ProviderJournalActors, request: Request, lease?: Lease) {
    const result = prepared(entry, request), current = scope(actual, now());
    if (current.tuple.childKey !== entry.prepared.childKey || current.tuple.deviceId !== entry.prepared.deviceId) return fail('scope');
    if (lease && (entry.lease !== lease || entry.revision !== lease.revision || !same(current.tuple, lease.scope))) return fail('state');
    const t = now(); if (request.signal.aborted || (lease && t >= lease.expiresAtMs)) return fail('expired');
    return { ...result, t, current };
  }
  function get(input: { childKey: string; runId: string }) {
    prune(now()); const entry = entries.get(input.runId);
    if (!entry || entry.prepared.childKey !== input.childKey) return fail('state'); return entry;
  }
  function getLease(entry: Entry, r: ReturnType<typeof receipt>) {
    const lease = entry.lease;
    if (!lease || lease.id !== r.deliveryId || lease.digest !== r.reviewSha256) return fail('state'); return lease;
  }
  async function checked(entry: Entry, actual: ProviderJournalActors, request: Request, lease?: Lease) {
    live(entry, actual, request, lease);
    const row = await port.readPreparedUnderLifecycle(actual, entry.prepared.runId); live(entry, actual, request, lease);
    if (!same(row, entry.prepared)) return fail('scope');
    const members = await readMembers(); const current = live(entry, actual, request, lease);
    const recipient = members.find(member => member.key === entry.prepared.childKey)?.name;
    if (!recipient || Buffer.byteLength(recipient, 'utf8') > 240 || (lease && lease.recipient !== recipient)) return fail('scope');
    return { ...current, recipient };
  }
  function failed(entry: Entry, lease: Lease) {
    if (entries.get(entry.prepared.runId) === entry && entry.lease === lease) {
      lease.phase = 'failed'; lease.pending = undefined; lease.evidence = undefined; lease.controller?.abort();
    }
  }
  function assertResponse(raw: unknown) {
    const c = raw && typeof raw === 'object' ? confirmations.get(raw) : undefined; if (!c) return fail('scope');
    if (c.sourceSignal.aborted) return fail('closed'); prepared(c.entry, c.request);
    if (c.kind === 'prepare') {
      if (c.entry.lease || c.entry.revision !== c.revision) return fail('state');
      const child = readChildRunActor(c.actors, now());
      if (child.kind !== 'child' || child.childKey !== c.entry.prepared.childKey || child.deviceId !== c.entry.prepared.deviceId) return fail('scope');
    } else {
      const lease = c.entry.lease; if (!lease || lease.revision !== c.revision) return fail('state');
      live(c.entry, c.actors, c.request, lease);
      const allowed: Record<Confirmation['kind'], readonly Phase[]> = { prepare: [], review: ['delivered', 'acknowledged'], ack: ['acknowledged'], options: ['options-ready'], uv: ['uv-completed'] };
      if (!allowed[c.kind].includes(lease.phase)) return fail('state');
      if (c.kind === 'uv') port.readUvEvidence(lease.evidence);
    }
  }
  function reply(entry: Entry, subject: ConfirmationSubject, op: ReturnType<typeof operation>, body: ProviderReviewBody): ProviderReviewReply {
    const confirmation = Object.freeze({}) as ProviderReviewResponseConfirmation;
    confirmations.set(confirmation, { entry, revision: entry.revision, ...subject, request: op.request, sourceSignal: op.sourceSignal });
    const value = captureAuthorizedJson(body); assertResponse(confirmation); return Object.freeze({ body: value, confirmation });
  }
  const reference = (entry: Entry, lease: Lease): ReferenceBody => ({ runId: entry.prepared.runId, childKey: entry.prepared.childKey,
    deliveryId: lease.id, reviewSha256: lease.digest, expiresAtMs: lease.expiresAtMs });
  function stop() {
    if (closed) return; closed = true; version++; entries.clear(); admissions.clear(); leaseBytes = 0; confirmations = new WeakMap();
    // Actual reset calls journal.beginRetirement synchronously after this cache fence.
    // Closing that journal here would make its genuine retirement impossible.
    for (const controller of controllers) controller.abort(); controllers.clear();
  }
  const coordinator: ProviderReviewCoordinator = Object.freeze({
    async prepareUnderLifecycle(rawRequest: Request, child: ChildAuthority, policy: RecognizedProviderPolicy) {
      const op = operation(rawRequest), reservation = Object.freeze({}), revision = version;
      try {
        prune(now()); port.assertRequest(op.request); port.readPolicy(policy); port.deriveBinding(policy);
        if (entries.size + admissions.size >= PROVIDER_REVIEW_COORDINATOR_LIMITS.entries || retained() + ENTRY_BYTES > PROVIDER_REVIEW_COORDINATOR_LIMITS.retainedBytes) return fail('capacity');
        admissions.add(reservation);
        const run = await port.prepareUnderLifecycle(child, policy); now(); port.assertRequest(op.request);
        if (revision !== version || op.sourceSignal.aborted) return fail('closed');
        const currentChild = readChildRunActor(child, now()); port.readPolicy(policy);
        if (currentChild.kind !== 'child' || currentChild.childKey !== run.childKey || currentChild.deviceId !== run.deviceId
          || !same(port.deriveBinding(policy), run.binding)) return fail('scope');
        if (Buffer.byteLength(authorizedCanonicalJson(run), 'utf8') * 2 + 256 > ENTRY_BYTES) return fail('capacity');
        const entry: Entry = { prepared: run, policy, revision: 0, lease: null }; entries.set(run.runId, entry);
        return reply(entry, { kind: 'prepare', actors: child }, op, { stage: 'prepared', runId: run.runId, childKey: run.childKey,
          selectionExpiresAtMs: run.selectionExpiresAtMs, permissionToEmit: 'none' });
      } finally { admissions.delete(reservation); op.release(); }
    },
    targetUnderLifecycle(parent: ParentAuthority, runId: string) {
      now(); if (!entries.has(runId)) return fail('state'); return port.targetUnderLifecycle(parent, runId);
    },
    async reviewUnderLifecycle(rawRequest: Request, rawActors: ProviderJournalActors, raw: unknown) {
      const input = capture(raw), actual = captureActors(rawActors), op = operation(rawRequest);
      try {
        const entry = get(input), first = live(entry, actual, op.request);
        const end = Math.min(first.t + PROVIDER_REVIEW_COORDINATOR_LIMITS.lifetimeMs, entry.prepared.expiresAtMs,
          entry.prepared.selectionExpiresAtMs, first.policy.expiresAtMs, first.current.expiresAtMs);
        const current = await checked(entry, actual, op.request);
        live(entry, actual, op.request);
        if (now() >= end) return fail('expired');
        const protocol: ReviewProtocol = { mode: actual.mode, childKey: input.childKey, runId: input.runId, deliveryId: randomUUID(),
          binding: entry.prepared.binding, policyId: current.policy.manifest.policyId, manifestSha256: current.policy.manifestSha256,
          configurationSha256: current.policy.description.configurationSha256, provider: current.policy.description.provider,
          configuration: { prices: current.policy.description.prices, limits: current.policy.description.limits, data: current.policy.description.data },
          deliveredAtMs: first.t, expiresAtMs: end, selectionExpiresAtMs: entry.prepared.selectionExpiresAtMs };
        const model = { stage: 'review' as const, format: 'precepteur-p4-provider-parent-review' as const, version: 1 as const,
          protocol, parent: readable(current.policy, current.recipient) };
        const canonical = authorizedCanonicalJson(model), body: DeliveredProviderReview = captureAuthorizedJson({ ...model, reviewSha256: sha(canonical) });
        const bytes = Buffer.byteLength(canonical, 'utf8') + Buffer.byteLength(authorizedCanonicalJson(body), 'utf8') + 2048;
        if (Buffer.byteLength(authorizedCanonicalJson(body), 'utf8') > PROVIDER_REVIEW_COORDINATOR_LIMITS.reviewBytes
          || retained() - (entry.lease?.bytes ?? 0) + bytes > PROVIDER_REVIEW_COORDINATOR_LIMITS.retainedBytes) return fail('capacity');
        const revision = ++entry.revision; entry.lease?.controller?.abort(); leaseBytes -= entry.lease?.bytes ?? 0;
        entry.lease = { revision, id: protocol.deliveryId, digest: body.reviewSha256, recipient: current.recipient, scope: current.current.tuple,
          phase: 'delivered', expiresAtMs: end, model: body, canonical, bytes, declarations: null }; leaseBytes += bytes;
        return reply(entry, { kind: 'review', actors: actual }, op, body);
      } finally { op.release(); }
    },
    async acknowledgeUnderLifecycle(rawRequest: Request, rawActors: ProviderJournalActors, raw: unknown) {
      const input = capture(raw, ['deliveryId', 'reviewSha256', 'parentDeclarations']), r = receipt(input), actual = captureActors(rawActors), op = operation(rawRequest);
      try {
        const entry = get(input), lease = getLease(entry, r); await checked(entry, actual, op.request, lease);
        live(entry, actual, op.request, lease);
        if (!['delivered', 'acknowledged'].includes(lease.phase)) return fail('state');
        const required = port.readPolicy(entry.policy).description.requiredParentDeclarations;
        const declared = input.parentDeclarations;
        if (!Array.isArray(declared) || declared.length !== required.length || new Set(declared).size !== declared.length
          || declared.some(value => !required.includes(value))) return fail('invalid-input');
        lease.declarations = Object.freeze([...required]); lease.phase = 'acknowledged';
        return reply(entry, { kind: 'ack', actors: actual }, op, { ...reference(entry, lease), stage: 'acknowledged',
          parentDeclarations: lease.declarations, acknowledgementIsNotComprehension: true });
      } finally { op.release(); }
    },
    async optionsUnderLifecycle(rawRequest: Request, rawActors: ProviderJournalActors, raw: unknown) {
      const input = capture(raw, ['deliveryId', 'reviewSha256']), r = receipt(input), actual = captureActors(rawActors), op = operation(rawRequest);
      let entry: Entry | undefined, lease: Lease | undefined, started = false;
      try {
        entry = get(input); lease = getLease(entry, r); await checked(entry, actual, op.request, lease);
        live(entry, actual, op.request, lease);
        if (lease.phase !== 'acknowledged' || lease.declarations === null) return fail('state');
        started = true; lease.phase = 'options-pending'; lease.controller = op.controller;
        const begun = await port.beginUnderLifecycle(actual, input.runId, lease.expiresAtMs); live(entry, actual, op.request, lease);
        lease.pending = begun.pending; lease.challengeId = begun.challengeId;
        const options = await port.optionsUnderLifecycle(op.request, actual, begun.pending); await checked(entry, actual, op.request, lease);
        live(entry, actual, op.request, lease);
        lease.phase = 'options-ready';
        return reply(entry, { kind: 'options', actors: actual }, op, { ...reference(entry, lease), stage: 'options', challengeId: begun.challengeId,
          options: nativeOptionsForReply(options) });
      } catch (error) { if (started && entry && lease) failed(entry, lease); throw error; } finally { op.release(); }
    },
    async verifyUnderLifecycle(rawRequest: Request, rawActors: ProviderJournalActors, raw: unknown) {
      const input = capture(raw, ['deliveryId', 'reviewSha256', 'challengeId', 'response']), r = receipt(input), actual = captureActors(rawActors);
      if (!childOpaqueId(input.challengeId) || Buffer.byteLength(authorizedCanonicalJson(input.response), 'utf8') > PROVIDER_REVIEW_COORDINATOR_LIMITS.responseBytes) return fail('invalid-input');
      const op = operation(rawRequest); let entry: Entry | undefined, lease: Lease | undefined, started = false;
      try {
        entry = get(input); lease = getLease(entry, r); await checked(entry, actual, op.request, lease);
        live(entry, actual, op.request, lease);
        if (lease.phase !== 'options-ready' || !lease.pending || lease.challengeId !== input.challengeId || lease.declarations === null) return fail('state');
        started = true; lease.phase = 'verifying'; lease.controller = op.controller;
        const consumed = await port.consumeUnderLifecycle(actual, input.runId, input.challengeId); live(entry, actual, op.request, lease);
        const evidence = await port.verifyUnderLifecycle(op.request, actual, consumed, input.response); await checked(entry, actual, op.request, lease);
        const uv = port.readUvEvidence(evidence), tuple = live(entry, actual, op.request, lease).current.tuple;
        if (uv.nonce.challengeId !== lease.challengeId || uv.nonce.runId !== entry.prepared.runId || uv.nonce.mode !== tuple.mode
          || uv.nonce.contextRef !== tuple.contextRef || uv.nonce.authEpoch !== tuple.authEpoch || uv.nonce.authGeneration !== tuple.authGeneration
          || !same(uv.prepared, entry.prepared) || uv.nonce.expiresAtMs > lease.expiresAtMs) return fail('scope');
        if (uv.nonce.mode === 'separate-reviewed-passkey' && (uv.nonce.parentAuthorityId !== tuple.parentAuthorityId || uv.nonce.parentDeviceId !== tuple.parentDeviceId)) return fail('scope');
        lease.evidence = evidence; lease.pending = undefined; lease.phase = 'uv-completed';
        return reply(entry, { kind: 'uv', actors: actual }, op, { ...reference(entry, lease), stage: 'review-uv-completed',
          expiresAtMs: Math.min(lease.expiresAtMs, uv.expiresAtMs), challengeId: input.challengeId,
          permissionToEmit: 'none', providerAuthority: 'not-issued' });
      } catch (error) { if (started && entry && lease) failed(entry, lease); throw error; } finally { op.release(); }
    },
    assertResponse,
    closeAdmission: stop,
    async close() { stop(); await port.close(); },
  });
  coordinators.set(owned, coordinator); return coordinator;
}
