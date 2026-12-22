/** Private review description only. Never a consent, UV, grant, reservation or producer. */
import { createHash } from 'node:crypto';
import type { AuthSafetyStore } from '../agent/auth-safety';
import { authorizedCanonicalJson, captureAuthorizedJson } from '@/engines/delegation/projection-json';
import { prepareProviderSelection } from '@/engines/delegation/provider-selection';
// The real initial wire still supplies the actual description digests.
import { buildSelectedAnthropicRequest } from '@/engines/delegation/provider-anthropic-wire';
import { captureProviderConfiguration, PROVIDER_REVIEW_CONFIGURATION_MAX_BYTES } from '@/engines/delegation/provider-review-configuration';
export { PROVIDER_REVIEW_CONFIGURATION_MAX_BYTES };

export const PROVIDER_REVIEW_DESCRIPTION_POLICY = 'selected-provider-review-description-v1';
export const PROVIDER_REVIEW_DESCRIPTION_MAX_BYTES = 20_480;
export class ProviderReviewDescriptionError extends Error {
  constructor(readonly code: 'configuration' | 'selection' | 'installation' | 'description' | 'closed') {
    super('Cette description fournisseur n’est pas reconnue par ce propriétaire.'); this.name = 'ProviderReviewDescriptionError';
  }
}
function refuse(code: ProviderReviewDescriptionError['code']): never { throw new ProviderReviewDescriptionError(code); }
const digest = (text: string) => createHash('sha256').update(text, 'utf8').digest('hex');
const canonicalDigest = (value: unknown) => digest(authorizedCanonicalJson(value));
declare const descriptionBrand: unique symbol;
export interface ProviderReviewDescription { readonly [descriptionBrand]: true }

function configuration(raw: unknown) {
  try {
    const { value, configuredTokenCeilingUsdMicros } = captureProviderConfiguration(raw);
    return { value, sha256: canonicalDigest(value), configuredTokenCeilingUsdMicros };
  } catch { return refuse('configuration'); }
}
/** Same pure grammar for the private server-file producer; never recognition or authority. */
export { configuration as captureProviderReviewConfiguration };
function buildDescription(config: ReturnType<typeof configuration>, installationId: string, rawSelection: unknown) {
  const selected = prepareProviderSelection(rawSelection);
  if (selected.kind !== 'reviewable') return refuse('selection');
  // Revalidate only the already private selection copy. No raw client object is reread.
  const wire = buildSelectedAnthropicRequest(selected.selection);
  const description = captureAuthorizedJson({
    format: 'precepteur-p4-provider-review-description' as const, version: 1 as const,
    policyId: PROVIDER_REVIEW_DESCRIPTION_POLICY, purpose: 'description-only' as const,
    selection: selected.selection, selectionSha256: canonicalDigest(selected.selection),
    requiredParentDeclarations: selected.requiredParentDeclarations, tools: selected.tools,
    configurationRef: config.value.configurationRef, configurationSha256: config.sha256,
    provider: { name: config.value.provider, model: config.value.model, apiVersion: config.value.apiVersion,
      wireVersion: config.value.wireVersion, promptVersion: config.value.promptVersion,
      schemaVersion: config.value.schemaVersion, replyVersion: config.value.replyVersion,
      systemUtf8Sha256: digest(wire.body.system),
      schemaCanonicalSha256: canonicalDigest(wire.body.output_config.format.schema),
      toolsCanonicalSha256: canonicalDigest(wire.body.tools ?? []),
      initialBodyJsonSha256: digest(JSON.stringify(wire.body)),
    },
    prices: config.value.prices, limits: config.value.limits, data: config.value.data,
    budget: { installationScopeSha256: digest(`precepteur/p4/provider-budget-description/v1\n${installationId}`),
      declaredCeilingUsdMicros: config.value.installationBudgetUsdMicros,
      configuredTokenCeilingUsdMicros: config.configuredTokenCeilingUsdMicros,
      balance: 'not-read' as const, spendingAuthorization: 'none' as const,
      scope: 'installation-stable-not-family-run-boot-or-configuration' as const },
    evidence: { sourceAttested: false, parentDeclarationsAttested: false, userVerificationAttested: false,
      consentAttested: false, creditGranted: false, providerAvailableAttested: false, billingVerified: false },
  });
  const result = captureAuthorizedJson({ ...description, descriptionSha256: canonicalDigest(description) });
  if (Buffer.byteLength(authorizedCanonicalJson(result), 'utf8') > PROVIDER_REVIEW_DESCRIPTION_MAX_BYTES) return refuse('description');
  return result;
}
export type ProviderReviewDescriptionView = ReturnType<typeof buildDescription>;

/**
 * OWNER CONSTRUCTION ONLY: configuration/authStore are private dependencies, never HTTP fields.
 * Captures the single recognized configuration BEFORE any selection can be provided.
 * No env/key/account/ledger access, no marker establishment or store reset. A positive synthetic
 * ceiling still only describes bytes: it creates no credit or ability to start/count/generate.
 * Handles are meaningful only to this instance; their JSON and copied views convey no authority.
 * Future registry/UV/producer must separately bind current actors/source, approve this exact
 * description and enforce its real financial state. read() is not a current-actor attestation.
 */
export async function createProviderReviewDescriptionService(options: {
  authStore: AuthSafetyStore; configuration: unknown;
}) {
  const config = configuration(options.configuration), store = options.authStore;
  const readInstallation = store.childRunInstallation;
  let closed = false, descriptions = new WeakMap<object, ProviderReviewDescriptionView>();
  function current() { if (closed) refuse('closed'); }
  async function installation() {
    try {
      const value = await readInstallation.call(store); current();
      if (!value.established || !/^p4-[a-f0-9]{64}$/.test(value.installationId)) return refuse('installation');
      return value.installationId;
    } catch (error) { if (error instanceof ProviderReviewDescriptionError) throw error; return refuse('installation'); }
  }
  const installationId = await installation();
  return Object.freeze({
    async describe(rawSelection: unknown): Promise<ProviderReviewDescription> {
      current(); const view = buildDescription(config, installationId, rawSelection);
      if (await installation() !== installationId) return refuse('installation');
      current(); const handle = Object.freeze({}); descriptions.set(handle, view);
      return handle as ProviderReviewDescription;
    },
    read(raw: unknown): ProviderReviewDescriptionView {
      current(); if (!raw || typeof raw !== 'object') return refuse('description');
      const value = descriptions.get(raw); if (!value) return refuse('description'); return value;
    },
    forget(raw: unknown): void {
      current(); if (!raw || typeof raw !== 'object' || !descriptions.delete(raw)) return refuse('description');
    },
    close(): void { closed = true; descriptions = new WeakMap(); },
  });
}
