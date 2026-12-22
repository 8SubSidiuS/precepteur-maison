/** Browser-safe configuration syntax and ceiling arithmetic only. No recognition, balance or authority. */
import { z } from 'zod';
import { authorizedCanonicalJson, captureAuthorizedJson } from './projection-json';
import { SELECTED_REPLY_VERSION } from './provider-replies';
import { SELECTED_ANTHROPIC_WIRE_VERSION, SELECTED_ANTHROPIC_PROMPT_VERSION,
  SELECTED_ANTHROPIC_SCHEMA_VERSION, SELECTED_ANTHROPIC_MODEL, SELECTED_ANTHROPIC_API_VERSION,
  SELECTED_ANTHROPIC_LIMITS } from './provider-anthropic-wire';
export const PROVIDER_REVIEW_CONFIGURATION_MAX_BYTES = 4096;
export class ProviderReviewConfigurationError extends Error {
  constructor() { super('La configuration déclarée est invalide.'); this.name = 'ProviderReviewConfigurationError'; }
}
function refuse(_code: 'configuration'): never { throw new ProviderReviewConfigurationError(); }
const boundedInteger = (max: number) => z.number().int().min(0).max(max);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => {
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
});
const configurationSchema = z.object({
  format: z.literal('precepteur-p4-provider-review-configuration'), version: z.literal(1),
  configurationRef: z.string().regex(/^[a-z][a-z0-9-]{0,79}$/),
  provider: z.literal('anthropic'), model: z.literal(SELECTED_ANTHROPIC_MODEL),
  apiVersion: z.literal(SELECTED_ANTHROPIC_API_VERSION),
  wireVersion: z.literal(SELECTED_ANTHROPIC_WIRE_VERSION), promptVersion: z.literal(SELECTED_ANTHROPIC_PROMPT_VERSION),
  schemaVersion: z.literal(SELECTED_ANTHROPIC_SCHEMA_VERSION), replyVersion: z.literal(SELECTED_REPLY_VERSION),
  prices: z.object({ declaredAsOf: date, provenance: z.literal('operator-declared-unverified'),
    currency: z.literal('USD'), unit: z.literal('usd-micros-per-million-tokens'),
    countInput: boundedInteger(1_000_000_000_000), input: boundedInteger(1_000_000_000_000),
    output: boundedInteger(1_000_000_000_000), cache: z.literal('not-priced-not-permitted'),
  }).strict(),
  limits: z.object({ maxInputTokens: boundedInteger(1_000_000).min(1),
    maxOutputTokens: z.literal(SELECTED_ANTHROPIC_LIMITS.maxOutputTokens), maxGenerations: z.literal(2),
    maxTools: z.literal(2), totalDeadlineMs: boundedInteger(120_000).min(1),
    requestBytes: z.literal(SELECTED_ANTHROPIC_LIMITS.requestBytes),
    responseBytes: z.literal(SELECTED_ANTHROPIC_LIMITS.responseBytes),
  }).strict(),
  // A ceiling description, never a balance, reserve handle, replenishment or enable switch.
  installationBudgetUsdMicros: boundedInteger(Number.MAX_SAFE_INTEGER).default(0),
  data: z.object({ selectedOnly: z.literal(true), accountTerms: z.literal('not-verified'),
    providerRetention: z.literal('not-verified'), providerTraining: z.literal('not-verified'),
  }).strict(),
}).strict();
type Configuration = z.infer<typeof configurationSchema>;
function tokenCeiling(config: Configuration): number {
  const million = BigInt(1_000_000), ceil = (tokens: number, rate: number) =>
    (BigInt(tokens) * BigInt(rate) + million - BigInt(1)) / million;
  const perTurn = ceil(config.limits.maxInputTokens, config.prices.countInput)
    + ceil(config.limits.maxInputTokens, config.prices.input)
    + ceil(config.limits.maxOutputTokens, config.prices.output);
  const total = perTurn * BigInt(config.limits.maxGenerations);
  if (total > BigInt(Number.MAX_SAFE_INTEGER)) return refuse('configuration');
  return Number(total);
}
/** Same inert grammar/default0 and per-component BigInt rounding as the server. No hashing or IO. */
export function captureProviderConfiguration(raw: unknown) {
  try {
    const copy = captureAuthorizedJson(raw);
    if (new TextEncoder().encode(authorizedCanonicalJson(copy)).byteLength > PROVIDER_REVIEW_CONFIGURATION_MAX_BYTES) return refuse('configuration');
    const parsed = configurationSchema.safeParse(copy); if (!parsed.success) return refuse('configuration');
    const value = captureAuthorizedJson(parsed.data);
    return { value, configuredTokenCeilingUsdMicros: tokenCeiling(value) };
  } catch { return refuse('configuration'); }
}
export type ProviderReviewConfiguration = Configuration;
