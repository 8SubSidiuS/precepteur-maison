/** Public setup syntax and digest checking data. Never parent authority, credit or a grant. */
import { z } from 'zod';
import { authorizedCanonicalJson, captureAuthorizedJson } from '@/engines/delegation/projection-json';
import { captureProviderConfiguration, type ProviderReviewConfiguration } from '@/engines/delegation/provider-review-configuration';

export class ProviderSetupResponseError extends Error {
  constructor() { super('La configuration présentée doit être relue.'); this.name = 'ProviderSetupResponseError'; }
}
function fail(): never { throw new ProviderSetupResponseError(); }
const integer = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const common = { format: z.literal('precepteur-provider-setup'), version: z.literal(1), permissionToEmit: z.literal('none') };
const positive = { ...common, configuration: z.unknown(), configurationSha256: z.string().regex(/^[a-f0-9]{64}$/),
  configuredTokenCeilingUsdMicros: integer, costScope: z.literal('tokens-at-operator-declared-rates-only-not-invoice') };
const schema = z.discriminatedUnion('state', [
  z.object({ ...common, state: z.literal('disabled'), effectiveBudgetUsdMicros: z.literal(0), configurationLoaded: z.literal(false) }).strict(),
  z.object({ ...positive, state: z.literal('not-established'), view: z.object({ viewId: z.string().regex(/^[A-Za-z0-9_-]{43}$/), expiresAtMs: integer.min(1) }).strict() }).strict(),
  z.object({ ...positive, state: z.literal('ready-review-only'), view: z.null() }).strict(),
]);
type Parsed = z.infer<typeof schema>;
export type ProviderSetupDisabledResponse = Extract<Parsed, { state: 'disabled' }>;
type WithConfiguration<T> = T extends { configuration: unknown } ? Omit<T, 'configuration'> & { readonly configuration: ProviderReviewConfiguration } : T;
export type ProviderSetupResponse = WithConfiguration<Parsed>;
export type ProviderSetupReadyResponse = Extract<ProviderSetupResponse, { state: 'ready-review-only' }>;
export type ProviderSetupNotEstablishedResponse = Extract<ProviderSetupResponse, { state: 'not-established' }>;

function capture<T>(raw: T): T {
  try {
    const value = captureAuthorizedJson(raw);
    const numbers = (v: unknown): void => {
      if (typeof v === 'number' && Object.is(v, -0)) return fail();
      if (v && typeof v === 'object') for (const next of Object.values(v)) numbers(next);
    };
    numbers(value);
    if (new TextEncoder().encode(authorizedCanonicalJson(value)).byteLength > 65_536) return fail();
    return value;
  } catch { return fail(); }
}
/** Capture and correlate only. No default omitted by a server may be injected by this public parser. */
export function captureProviderSetupResponse(raw: unknown): ProviderSetupResponse {
  try {
    const parsed = schema.safeParse(capture(raw)); if (!parsed.success) return fail();
    const value = parsed.data; if (value.state === 'disabled') return capture(value);
    const configuration = captureProviderConfiguration(value.configuration);
    if (authorizedCanonicalJson(configuration.value) !== authorizedCanonicalJson(value.configuration)
      || configuration.value.installationBudgetUsdMicros <= 0
      || configuration.configuredTokenCeilingUsdMicros !== value.configuredTokenCeilingUsdMicros) return fail();
    return capture({ ...value, configuration: configuration.value });
  } catch { return fail(); }
}
/** Exact canonical configuration bytes, not recognition or permission. Capture precedes crypto await. */
export async function providerSetupConfigurationDigest(raw: unknown): Promise<string> {
  const value = capture(raw), bytes = new TextEncoder().encode(authorizedCanonicalJson(value));
  const subtle = globalThis.crypto?.subtle; if (!subtle) return fail();
  const result = await subtle.digest('SHA-256', bytes); if (result.byteLength !== 32) return fail();
  return Array.from(new Uint8Array(result), byte => byte.toString(16).padStart(2, '0')).join('');
}
