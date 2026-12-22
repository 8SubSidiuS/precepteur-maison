/** Prepared descriptive run metadata only. Separate from ChildRunBinding/v3 CLOSED and every grant. */
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { authorizedCanonicalJson, captureAuthorizedJson } from '@/engines/delegation/projection-json';
import { prepareProviderSelection, type ProviderSelectionConsumer } from '@/engines/delegation/provider-selection';
import { createProviderReviewDescriptionService } from './provider-review-description';

export const PREPARED_PROVIDER_BINDING_FORMAT = 'precepteur-p4-prepared-provider-binding';
export const PREPARED_PROVIDER_BINDING_MAX_BYTES = 1024;
const consumers = ['lesson-learning', 'mission-work', 'mission-correction', 'flash-verification', 'program-project'] as const satisfies readonly ProviderSelectionConsumer[];
const hex = z.string().regex(/^[a-f0-9]{64}$/);
const schema = z.object({ format: z.literal(PREPARED_PROVIDER_BINDING_FORMAT), version: z.literal(1), purpose: z.literal('description-only'),
  consumer: z.enum(consumers), projectionSha256: hex, bindingSha256: hex, descriptionSha256: hex,
  configurationSha256: hex, installationBudgetScopeSha256: hex,
}).strict();
export type PreparedProviderBinding = Readonly<z.infer<typeof schema>>;
export class PreparedProviderBindingError extends Error {
  constructor(readonly code: 'metadata' | 'size' | 'description') {
    super('La liaison descriptive du fournisseur est invalide.'); this.name = 'PreparedProviderBindingError';
  }
}
const refuse = (code: PreparedProviderBindingError['code']): never => { throw new PreparedProviderBindingError(code); };
const digest = (value: unknown) => createHash('sha256').update(authorizedCanonicalJson(value), 'utf8').digest('hex');

/** Strict durable-format syntax ONLY. Parsed hashes never register a description, source or authority. */
export function parsePreparedProviderBinding(raw: unknown): PreparedProviderBinding {
  try {
    const copy = captureAuthorizedJson(raw);
    if (Buffer.byteLength(authorizedCanonicalJson(copy), 'utf8') > PREPARED_PROVIDER_BINDING_MAX_BYTES) return refuse('size');
    const parsed = schema.safeParse(copy); if (!parsed.success) return refuse('metadata');
    return captureAuthorizedJson(parsed.data);
  } catch (error) { if (error instanceof PreparedProviderBindingError) throw error; return refuse('metadata'); }
}

/** Owner construction only. This closure constructs ONE REAL description service, never an injected
 * {read} object or client JSON. Description and binding ports share that exact instance/configuration.
 * This prepares metadata for a future provider-run kernel; it is NOT that kernel or a current-actor check.
 * No manifestSha256 exists here: the future recognized authorizing manifest/UV must be distinct.
 */
export async function createPreparedProviderBindingService(options: Parameters<typeof createProviderReviewDescriptionService>[0]) {
  const descriptions = await createProviderReviewDescriptionService(options);
  return Object.freeze({
    describe: descriptions.describe,
    readDescription: descriptions.read,
    derive(rawHandle: unknown, rawLocalBindingSha256: unknown): PreparedProviderBinding {
      // Capture the opaque local digest itself. Its ownership/IDB version/phase is NOT server-attested.
      let local: string;
      try { local = hex.parse(captureAuthorizedJson(rawLocalBindingSha256)); } catch { return refuse('metadata'); }
      try {
        const view = descriptions.read(rawHandle), selected = prepareProviderSelection(view.selection);
        if (selected.kind !== 'reviewable') return refuse('description');
        const projectionSha256 = digest(selected.selection), { descriptionSha256, ...payload } = view;
        if (projectionSha256 !== view.selectionSha256 || digest(payload) !== descriptionSha256) return refuse('description');
        return parsePreparedProviderBinding({ format: PREPARED_PROVIDER_BINDING_FORMAT, version: 1, purpose: 'description-only',
          consumer: selected.selection.consumer, projectionSha256, bindingSha256: local, descriptionSha256,
          configurationSha256: view.configurationSha256, installationBudgetScopeSha256: view.budget.installationScopeSha256 });
      } catch { return refuse('description'); }
    },
    forget: descriptions.forget,
    close: descriptions.close,
  });
}
