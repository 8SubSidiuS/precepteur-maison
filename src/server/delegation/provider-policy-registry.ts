/** Private, ephemeral policy bytes for a FUTURE fresh review. No UV, run, reserve, key or dispatch. */
import { createHash } from 'node:crypto';
import type { AuthSafetyStore } from '../agent/auth-safety';
import { authorizedCanonicalJson, captureAuthorizedJson } from '@/engines/delegation/projection-json';
import { buildSelectedAnthropicRequest } from '@/engines/delegation/provider-anthropic-wire';
import { createPreparedProviderBindingService } from './provider-run-binding';
// Real nominal dependency from the independent financial-owner unit; never a readiness DTO.
import { readProviderSpendOwner, type ProviderSpendOwner } from './provider-spend-owner';

export const PROVIDER_SELECTED_POLICY_ID = 'selected-provider-review-required-v1';
export const PROVIDER_POLICY_LIMITS = Object.freeze({ handles: 64, retainedBytes: 1_048_576, lifetimeMs: 300_000 });
const COUNT_ENDPOINT = 'https://api.anthropic.com/v1/messages/count_tokens';
const MESSAGES_ENDPOINT = 'https://api.anthropic.com/v1/messages';
const digest = (text: string) => createHash('sha256').update(text, 'utf8').digest('hex');
const canonicalDigest = (value: unknown) => digest(authorizedCanonicalJson(value));
const bytes = (value: unknown) => Buffer.byteLength(authorizedCanonicalJson(value), 'utf8');
type BindingService = Awaited<ReturnType<typeof createPreparedProviderBindingService>>;
type Description = ReturnType<BindingService['readDescription']>;
type FinancialView = ReturnType<typeof readProviderSpendOwner>;
export class ProviderPolicyError extends Error {
  constructor(readonly code: 'disabled' | 'configuration' | 'financial-owner' | 'installation' | 'selection'
    | 'handle' | 'capacity' | 'expired' | 'clock' | 'closed') {
    super('Cette déclaration fournisseur ne peut pas être reconnue par ce propriétaire.'); this.name = 'ProviderPolicyError';
  }
}
const refuse = (code: ProviderPolicyError['code']): never => { throw new ProviderPolicyError(code); };

function manifest(description: Description, binding: ReturnType<BindingService['derive']>, financial: FinancialView) {
  const wire = buildSelectedAnthropicRequest(description.selection);
  // Compiled projection, NOT a caller-supplied body. These common fields must be identical for
  // count and Messages on EACH turn. Future tool history changes both bodies, never this rule.
  const { model, system, messages, output_config, ...generationOnly } = wire.body;
  const countBody = captureAuthorizedJson({ model, system, messages, ...(wire.body.tools ? { tools: wire.body.tools } : {}), output_config });
  const countBodyJson = JSON.stringify(countBody), messagesBodyJson = JSON.stringify(wire.body);
  if (digest(messagesBodyJson) !== description.provider.initialBodyJsonSha256
    || digest(system) !== description.provider.systemUtf8Sha256
    || canonicalDigest(output_config.format.schema) !== description.provider.schemaCanonicalSha256
    || canonicalDigest(wire.body.tools ?? []) !== description.provider.toolsCanonicalSha256
    || binding.configurationSha256 !== description.configurationSha256
    || binding.projectionSha256 !== description.selectionSha256
    || binding.installationBudgetScopeSha256 !== financial.installationBudgetScopeSha256
    || Buffer.byteLength(countBodyJson, 'utf8') > description.limits.requestBytes) return refuse('configuration');
  // Destructure only to make the generation-only distinction explicit; no extra field is forwarded.
  if (generationOnly.max_tokens !== description.limits.maxOutputTokens || generationOnly.stream !== false) return refuse('configuration');
  return captureAuthorizedJson({
    format: 'precepteur-p4-selected-provider-policy-manifest' as const, version: 1 as const,
    policyId: PROVIDER_SELECTED_POLICY_ID, purpose: 'requires-fresh-review-not-a-grant' as const,
    preparedBinding: binding, provider: description.provider,
    requests: { method: 'POST' as const, apiVersion: wire.apiVersion, contentType: 'application/json' as const,
      countEndpoint: COUNT_ENDPOINT, messagesEndpoint: MESSAGES_ENDPOINT,
      countProjection: 'model-system-messages-tools-output_config-v1' as const,
      initial: { countBodyJson, messagesBodyJson, countBodyJsonSha256: digest(countBodyJson),
        messagesBodyJsonSha256: digest(messagesBodyJson), commonCanonicalSha256: canonicalDigest(countBody) },
      laterTurns: { builderVersion: wire.version, selectionSha256: binding.projectionSha256,
        history: 'same-module-recognized-batch-and-all-real-local-receipts-only' as const,
        commonRule: 'rebuild-count-and-messages-from-the-same-turn-body' as const,
        countedBytes: 'exact-common-fields-per-turn-not-the-initial-turn-hash' as const },
    },
    limits: description.limits, requiredParentDeclarations: description.requiredParentDeclarations,
    data: { ...description.data, sourceTruth: 'not-attested' as const, localBinding: 'opaque-not-attested' as const,
      transmitted: 'exact-selected-json-and-recognized-tool-history-only' as const },
    financial: { ledgerScopeId: financial.ledgerScopeId, installationBudgetUsdMicros: financial.budgetUsdMicros,
      scope: 'stable-cumulative-installation-not-run-config-or-family-epoch' as const,
      balance: 'not-read' as const, reserve: 'one-real-reservation-before-count-for-each-turn' as const,
      dispatch: 'distinct-one-shot-count-and-generation-plans-under-that-same-reservation' as const,
      afterCount: 'fresh-admission-before-generation-without-renewing-the-total-deadline' as const },
    cost: { prices: description.prices, configuredTokenCeilingUsdMicros: description.budget.configuredTokenCeilingUsdMicros,
      scope: 'tokens-at-operator-declared-unverified-rates-only' as const,
      countAndUsageCoverage: 'not-provider-verified' as const,
      unpricedCountOrUsage: 'refuse-emission-before-dispatch' as const,
      invoiceTaxesAccountChargesAndAvailability: 'not-attested-or-guaranteed' as const },
    requirements: { freshRunBoundUserVerification: 'not-performed' as const, providerV4Authority: 'not-issued' as const,
      actorAuthority: 'not-issued' as const, physicalPlans: 'not-created' as const, spendingReservation: 'not-created' as const,
      accountDataTermsAndPrices: 'not-verified' as const, permissionToEmit: 'none' as const },
  });
}
function presentation(description: Description, binding: ReturnType<BindingService['derive']>, financial: FinancialView,
  createdAtMs: number, expiresAtMs: number) {
  const value = manifest(description, binding, financial), manifestCanonicalJson = authorizedCanonicalJson(value);
  return captureAuthorizedJson({ manifest: value, manifestCanonicalJson, manifestSha256: digest(manifestCanonicalJson),
    description, createdAtMs, expiresAtMs });
}
export type ProviderPolicyView = ReturnType<typeof presentation>;
declare const policyBrand: unique symbol;
declare const registryBrand: unique symbol;
export interface RecognizedProviderPolicy { readonly [policyBrand]: true }
export interface ProviderPolicyRegistry {
  readonly [registryBrand]: true;
  register(rawSelection: unknown, rawLocalBindingSha256: unknown): Promise<RecognizedProviderPolicy>;
  read(raw: unknown): ProviderPolicyView;
  forget(raw: unknown): void;
  close(): void;
}
const registryReaders = new WeakMap<object, (raw: unknown) => ProviderPolicyView>();
/** Same-instance nominal recognition only, never current-actor/FS/balance/UV/fetch authority. */
export function readRecognizedProviderPolicy(rawRegistry: unknown, rawHandle: unknown): ProviderPolicyView {
  const reader = rawRegistry && typeof rawRegistry === 'object' ? registryReaders.get(rawRegistry) : undefined;
  if (!reader) return refuse('handle'); return reader(rawHandle);
}

/** OWNER CONSTRUCTION ONLY. Config is captured once, never supplied by a request. Default zero
 * refuses before even reading a financial owner or constructing the real descriptive service.
 * Selected bytes are memory-only, recognized for at most five minutes (pruned on access, no timer);
 * presentations already handed to callers cannot be retracted. The future owner MUST close on reset,
 * boot retirement or configuration replacement. No new reset/migration/credit path is installed.
 * read() is a historical presentation in that window, NOT proof of current source/actors/disk.
 */
export async function createProviderPolicyRegistry(options: { authStore: AuthSafetyStore; configuration: unknown;
  spendOwner: ProviderSpendOwner; now?: () => number }): Promise<ProviderPolicyRegistry> {
  let configuration: unknown, budget: unknown;
  try {
    configuration = captureAuthorizedJson(options.configuration);
    budget = configuration && typeof configuration === 'object' && !Array.isArray(configuration)
      ? Object.getOwnPropertyDescriptor(configuration, 'installationBudgetUsdMicros')?.value ?? 0 : undefined;
  } catch { return refuse('configuration'); }
  if (budget === 0) return refuse('disabled');
  if (typeof budget !== 'number' || !Number.isSafeInteger(budget) || budget < 1) return refuse('configuration');
  const spendOwner = options.spendOwner, authStore = options.authStore, clock = options.now ?? Date.now;
  const readInstallation = authStore.childRunInstallation;
  let closed = false, lastTime = -1, retainedBytes = 0, registering = false, descriptions: BindingService | undefined;
  const entries = new Map<object, { view: ProviderPolicyView; descriptionHandle: unknown; retainedBytes: number }>();
  function retire() { closed = true; entries.clear(); retainedBytes = 0; descriptions?.close(); }
  function time() {
    if (closed) return refuse('closed');
    let value: number; try { value = clock(); } catch { retire(); return refuse('clock'); }
    if (!Number.isSafeInteger(value) || value < 0 || value < lastTime) { retire(); return refuse('clock'); }
    lastTime = value; return value;
  }
  let financial: FinancialView;
  try { financial = readProviderSpendOwner(spendOwner); } catch { return refuse('financial-owner'); }
  if (financial.budgetUsdMicros !== budget) return refuse('financial-owner');
  // Conservative serialized accounting, not a claim about engine heap overhead: include the
  // captured config AND its private service copy plus the shared immutable financial reference.
  retainedBytes = bytes(configuration) * 2 + bytes(financial);
  function current() {
    const at = time();
    try {
      const next = readProviderSpendOwner(spendOwner);
      if (next.installationId !== financial.installationId || next.ledgerScopeId !== financial.ledgerScopeId
        || next.installationBudgetScopeSha256 !== financial.installationBudgetScopeSha256 || next.budgetUsdMicros !== budget) throw new Error('Retired financial owner');
    } catch { retire(); return refuse('financial-owner'); }
    return at;
  }
  async function installation() {
    current();
    try {
      const actual = await readInstallation.call(authStore); current();
      if (!actual.established || actual.installationId !== financial.installationId) { retire(); return refuse('installation'); }
    } catch (error) { retire(); if (error instanceof ProviderPolicyError) throw error; return refuse('installation'); }
  }
  function release(handle: object) {
    const entry = entries.get(handle); if (!entry) return;
    descriptions?.forget(entry.descriptionHandle); retainedBytes -= entry.retainedBytes; entries.delete(handle);
  }
  function prune(at: number) { for (const [handle, entry] of entries) if (at >= entry.view.expiresAtMs) release(handle); }
  time(); await installation();
  try { descriptions = await createPreparedProviderBindingService({ authStore, configuration }); await installation(); }
  catch (error) { retire(); throw error; }
  const service = descriptions;
  const registry = Object.freeze({
    async register(rawSelection: unknown, rawLocalBindingSha256: unknown): Promise<RecognizedProviderPolicy> {
      const createdAtMs = current(); prune(createdAtMs);
      // One bounded registration in flight; no unbounded queue retaining selected bytes.
      if (registering || entries.size >= PROVIDER_POLICY_LIMITS.handles) return refuse('capacity');
      if (typeof rawLocalBindingSha256 !== 'string' || !/^[a-f0-9]{64}$/.test(rawLocalBindingSha256)) return refuse('selection');
      registering = true; let descriptionHandle: unknown;
      try {
        descriptionHandle = await service.describe(rawSelection); current();
        const description = service.readDescription(descriptionHandle), binding = service.derive(descriptionHandle, rawLocalBindingSha256);
        const expiresAtMs = createdAtMs + PROVIDER_POLICY_LIMITS.lifetimeMs;
        if (!Number.isSafeInteger(expiresAtMs) || current() >= expiresAtMs) return refuse('expired');
        const view = presentation(description, binding, financial, createdAtMs, expiresAtMs);
        // Charge EVERY retained representation, including canonical manifest/body strings and the
        // original description still owned by the private descriptive service (not only selection).
        const charge = bytes(view) + bytes(description);
        if (charge > PROVIDER_POLICY_LIMITS.retainedBytes - retainedBytes) return refuse('capacity');
        await installation(); if (current() >= expiresAtMs) return refuse('expired');
        const handle = Object.freeze({}); entries.set(handle, { view, descriptionHandle, retainedBytes: charge }); retainedBytes += charge;
        descriptionHandle = undefined; return handle as RecognizedProviderPolicy;
      } catch (error) {
        if (error instanceof ProviderPolicyError) throw error;
        return refuse('selection');
      } finally {
        if (descriptionHandle !== undefined && !closed) service.forget(descriptionHandle);
        registering = false;
      }
    },
    read(raw: unknown): ProviderPolicyView {
      const at = current(), entry = raw && typeof raw === 'object' ? entries.get(raw) : undefined;
      if (!entry) { prune(at); return refuse('handle'); }
      if (at >= entry.view.expiresAtMs) { release(raw as object); return refuse('expired'); }
      prune(at);
      return entry.view;
    },
    forget(raw: unknown): void {
      current(); if (!raw || typeof raw !== 'object' || !entries.has(raw)) return refuse('handle'); release(raw);
    },
    // Does NOT close or replenish the shared cumulative financial owner.
    close(): void { retire(); },
  });
  registryReaders.set(registry, registry.read); return registry as ProviderPolicyRegistry;
}
