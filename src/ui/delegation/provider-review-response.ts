/** Browser-safe provider REVIEW data. Parsing and hashes recognize no server authority. */
import { z } from 'zod';
import { authorizedCanonicalJson, captureAuthorizedJson } from '@/engines/delegation/projection-json';
import { prepareProviderSelection, type ProviderSelection } from '@/engines/delegation/provider-selection';
import { SELECTED_REPLY_VERSION } from '@/engines/delegation/provider-replies';
import { SELECTED_ANTHROPIC_API_VERSION, SELECTED_ANTHROPIC_LIMITS, SELECTED_ANTHROPIC_MODEL,
  SELECTED_ANTHROPIC_PROMPT_VERSION, SELECTED_ANTHROPIC_SCHEMA_VERSION,
  SELECTED_ANTHROPIC_WIRE_VERSION } from '@/engines/delegation/provider-anthropic-wire';

export class ProviderReviewResponseError extends Error {
  constructor() { super('Cette réponse de relecture est absente, incohérente ou périmée.'); this.name = 'ProviderReviewResponseError'; }
}
function fail(): never { throw new ProviderReviewResponseError(); }
const integer = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const digest = z.string().regex(/^[a-f0-9]{64}$/);
const opaque = z.string().regex(/^[A-Za-z0-9_-]{1,120}$/);
const child = z.string().regex(/^[a-z0-9-]{1,40}$/);
const consumer = z.enum(['lesson-learning', 'mission-work', 'mission-correction', 'flash-verification', 'program-project']);
const declaration = z.enum(['school-rule-allowed', 'correction-reviewed']);
const tool = z.enum(['simulate_program', 'convert_measure']);
const text = z.string().max(1500);
const moneyText = z.string().regex(/^(0|[1-9][0-9]{0,9})(?:,[0-9]{0,5}[1-9])? USD$/);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => {
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
});
const binding = z.object({ consumer, projectionSha256: digest, bindingSha256: digest, manifestSha256: digest,
  configurationSha256: digest, installationBudgetScopeSha256: digest }).strict();
const provider = z.object({ name: z.literal('anthropic'), model: z.literal(SELECTED_ANTHROPIC_MODEL),
  apiVersion: z.literal(SELECTED_ANTHROPIC_API_VERSION), wireVersion: z.literal(SELECTED_ANTHROPIC_WIRE_VERSION),
  promptVersion: z.literal(SELECTED_ANTHROPIC_PROMPT_VERSION), schemaVersion: z.literal(SELECTED_ANTHROPIC_SCHEMA_VERSION),
  replyVersion: z.literal(SELECTED_REPLY_VERSION), systemUtf8Sha256: digest, schemaCanonicalSha256: digest,
  toolsCanonicalSha256: digest, initialBodyJsonSha256: digest }).strict();
const prices = z.object({ declaredAsOf: date, provenance: z.literal('operator-declared-unverified'), currency: z.literal('USD'),
  unit: z.literal('usd-micros-per-million-tokens'), countInput: integer.max(1_000_000_000_000),
  input: integer.max(1_000_000_000_000), output: integer.max(1_000_000_000_000), cache: z.literal('not-priced-not-permitted') }).strict();
const limits = z.object({ maxInputTokens: integer.min(1).max(1_000_000), maxOutputTokens: z.literal(SELECTED_ANTHROPIC_LIMITS.maxOutputTokens),
  maxGenerations: z.literal(2), maxTools: z.literal(2), totalDeadlineMs: integer.min(1).max(120_000),
  requestBytes: z.literal(SELECTED_ANTHROPIC_LIMITS.requestBytes), responseBytes: z.literal(SELECTED_ANTHROPIC_LIMITS.responseBytes) }).strict();
const data = z.object({ selectedOnly: z.literal(true), accountTerms: z.literal('not-verified'),
  providerRetention: z.literal('not-verified'), providerTraining: z.literal('not-verified') }).strict();
const reference = { runId: opaque, childKey: child, deliveryId: opaque, reviewSha256: digest, expiresAtMs: integer };
const options = z.object({ rpId: z.string().min(1).max(253), challenge: z.string().min(1).max(43),
  allowCredentials: z.array(z.object({ id: z.string().min(1).max(2731), type: z.literal('public-key') }).strict()).min(1).max(5),
  timeout: integer.min(1).max(90_000), userVerification: z.literal('required') }).strict();
const protocol = z.object({ mode: z.enum(['shared-passkey', 'separate-reviewed-passkey']), childKey: child,
  runId: opaque, deliveryId: opaque, binding, policyId: z.literal('selected-provider-review-required-v1'),
  manifestSha256: digest, configurationSha256: digest, provider,
  configuration: z.object({ prices, limits, data }).strict(), deliveredAtMs: integer, expiresAtMs: integer,
  selectionExpiresAtMs: integer }).strict();
const parent = z.object({ recipient: z.string().min(1).max(240), selection: z.unknown(),
  tools: z.array(z.object({ name: tool, label: text }).strict()).max(2),
  declarations: z.array(z.object({ id: declaration, label: text }).strict()).max(2),
  provider: z.object({ name: z.literal('anthropic'), model: z.literal(SELECTED_ANTHROPIC_MODEL) }).strict(),
  limits: z.object({ responsesAtMost: z.literal(2), localToolsAtMost: z.literal(2), totalSecondsAtMost: integer.min(1).max(120),
    inputTokensAtMost: integer.min(1).max(1_000_000), tokensPerResponseAtMost: z.literal(SELECTED_ANTHROPIC_LIMITS.maxOutputTokens) }).strict(),
  cost: z.object({ currency: z.literal('USD'), declaredAsOf: date, countPerMillionTokens: moneyText,
    inputPerMillionTokens: moneyText, outputPerMillionTokens: moneyText, installationCeiling: moneyText,
    configuredTokenCeiling: moneyText,
    explanation: z.literal('Plafonds aux tarifs déclarés, non vérifiés. Le solde, la facture, les taxes et les frais du compte ne sont pas attestés.') }).strict(),
  data: data.extend({ transmitted: z.literal('Uniquement la sélection affichée et les résultats des outils reconnus.'),
    source: z.literal('La provenance et les déclarations de cette sélection ne sont pas attestées.') }).strict(),
  acknowledgement: z.literal('Accuser réception ne prouve ni lecture ni compréhension. Une vérification utilisateur propre à cette relecture reste nécessaire.'),
  permissions: z.object({ provider: z.literal('none'), network: z.literal(false), spendUsdMicros: z.literal(0) }).strict() }).strict();
const review = z.object({ stage: z.literal('review'), format: z.literal('precepteur-p4-provider-parent-review'),
  version: z.literal(1), protocol, parent, reviewSha256: digest }).strict();
const schema = z.discriminatedUnion('stage', [
  z.object({ stage: z.literal('prepared'), runId: opaque, childKey: child, selectionExpiresAtMs: integer, permissionToEmit: z.literal('none') }).strict(),
  review,
  z.object({ stage: z.literal('acknowledged'), ...reference, parentDeclarations: z.array(declaration).max(2), acknowledgementIsNotComprehension: z.literal(true) }).strict(),
  z.object({ stage: z.literal('options'), ...reference, challengeId: opaque, options }).strict(),
  z.object({ stage: z.literal('review-uv-completed'), ...reference, challengeId: opaque,
    permissionToEmit: z.literal('none'), providerAuthority: z.literal('not-issued') }).strict(),
]);
type Parsed = z.infer<typeof schema>;
export type ProviderPreparedResponse = Extract<Parsed, { stage: 'prepared' }>;
export type DeliveredProviderReview = Omit<z.infer<typeof review>, 'parent'> & {
  readonly parent: Omit<z.infer<typeof parent>, 'selection'> & { readonly selection: ProviderSelection };
};
export type ProviderReviewUvCompleted = Extract<Parsed, { stage: 'review-uv-completed' }>;
export type ProviderReviewResponse = Exclude<Parsed, { stage: 'review' }> | DeliveredProviderReview;

function captured<T>(raw: T): T {
  try {
    const value = captureAuthorizedJson(raw);
    const numbers = (v: unknown): void => {
      if (typeof v === 'number' && Object.is(v, -0)) return fail();
      if (v && typeof v === 'object') for (const item of Object.values(v)) numbers(item);
    };
    numbers(value);
    if (new TextEncoder().encode(authorizedCanonicalJson(value)).byteLength > 65_536) return fail();
    return value;
  } catch { return fail(); }
}
function base64(raw: string, maximum: number): number {
  if (!/^[A-Za-z0-9_-]+$/.test(raw)) return fail();
  let binary: string;
  try { binary = atob(raw.replace(/-/g, '+').replace(/_/g, '/')); } catch { return fail(); }
  if (!binary.length || binary.length > maximum || btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') !== raw) return fail();
  return binary.length;
}
const toolLabels = { simulate_program: 'Simuler le programme choisi', convert_measure: 'Convertir une mesure' } as const;
const declarationLabels = { 'school-rule-allowed': 'Je déclare que cette aide est autorisée pour ce travail scolaire.',
  'correction-reviewed': 'Je déclare avoir choisi la tentative et la correction à relire.' } as const;
function dollars(micros: number) {
  const fraction = String(micros % 1_000_000).padStart(6, '0').replace(/0+$/, '');
  return `${Math.floor(micros / 1_000_000)}${fraction ? `,${fraction}` : ''} USD`;
}
/** Strict public syntax/correlation ONLY. No WeakMap handle or server proof is created. */
export function captureProviderReviewResponse(raw: unknown): ProviderReviewResponse {
  const result = schema.safeParse(captured(raw)); if (!result.success) return fail();
  const value = result.data;
  if (value.stage === 'options') {
    if (base64(value.options.challenge, 32) !== 32 || new Set(value.options.allowCredentials.map(c => c.id)).size !== value.options.allowCredentials.length) return fail();
    for (const credential of value.options.allowCredentials) base64(credential.id, 2048);
  }
  if (value.stage === 'acknowledged' && new Set(value.parentDeclarations).size !== value.parentDeclarations.length) return fail();
  if (value.stage !== 'review') return captured(value);
  const p = value.protocol, v = value.parent, config = p.configuration;
  const selected = prepareProviderSelection(v.selection); if (selected.kind !== 'reviewable') return fail();
  if (authorizedCanonicalJson(selected.selection) !== authorizedCanonicalJson(v.selection)
    || new TextEncoder().encode(v.recipient).byteLength > 240 || !v.recipient.trim()
    || p.binding.consumer !== selected.selection.consumer || p.binding.manifestSha256 !== p.manifestSha256
    || p.binding.configurationSha256 !== p.configurationSha256 || p.expiresAtMs <= p.deliveredAtMs
    || p.expiresAtMs > p.selectionExpiresAtMs || p.expiresAtMs - p.deliveredAtMs > 120_000
    || p.selectionExpiresAtMs - p.deliveredAtMs > 300_000
    || v.provider.name !== p.provider.name || v.provider.model !== p.provider.model
    || v.limits.totalSecondsAtMost !== Math.ceil(config.limits.totalDeadlineMs / 1000)
    || v.limits.inputTokensAtMost !== config.limits.maxInputTokens
    || v.cost.declaredAsOf !== config.prices.declaredAsOf
    || v.cost.countPerMillionTokens !== dollars(config.prices.countInput)
    || v.cost.inputPerMillionTokens !== dollars(config.prices.input)
    || v.cost.outputPerMillionTokens !== dollars(config.prices.output)) return fail();
  for (const key of ['selectedOnly', 'accountTerms', 'providerRetention', 'providerTraining'] as const) if (v.data[key] !== config.data[key]) return fail();
  if (v.tools.length !== selected.tools.length || v.tools.some((item, i) => item.name !== selected.tools[i] || item.label !== toolLabels[item.name])
    || v.declarations.length !== selected.requiredParentDeclarations.length
    || v.declarations.some((item, i) => item.id !== selected.requiredParentDeclarations[i] || item.label !== declarationLabels[item.id])) return fail();
  return captured({ ...value, parent: { ...v, selection: selected.selection } });
}
/** Canonical five-field REVIEW digest, not a manifest/configuration/consent recognizer. */
export async function providerReviewDigest(raw: DeliveredProviderReview): Promise<string> {
  const { stage, format, version, protocol, parent } = captured(raw);
  const bytes = new TextEncoder().encode(authorizedCanonicalJson({ stage, format, version, protocol, parent }));
  const subtle = globalThis.crypto?.subtle; if (!subtle) return fail();
  const result = await subtle.digest('SHA-256', bytes); if (result.byteLength !== 32) return fail();
  return Array.from(new Uint8Array(result), byte => byte.toString(16).padStart(2, '0')).join('');
}
