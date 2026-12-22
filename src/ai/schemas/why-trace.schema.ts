import { z } from 'zod';

/**
 * Jalon 6 — Schémas Zod d'Explicabilité « Glass-Box AI » (`WhyTrace`),
 * Replay PEPS Nocturne & Propositions RFC de Nouveaux Widgets (Tome 7 §4.2, §4.3 & §5.1)
 */

export const WhyTraceGlassBoxSchema = z.object({
  traceId: z.string().min(1),
  timestampIso: z.string().min(1),
  decisionCategory: z.enum([
    'INTRA_SESSION_MODALITY_SHIFT',
    'FADING_TIER_ADJUSTMENT',
    'METAPHOR_ROTATION_DVI',
    'NIGHTLY_GENOME_MUTATION',
    'TOOLING_GAP_RFC_PROPOSAL',
    'STATISTICAL_QUARANTINE_SHIELD',
  ]),
  triggerTitleFr: z.string().min(3),
  situationalContextSummaryFr: z.string().min(3),
  parentGlassBoxExplanationFr: z.string().min(10),
  childMetacognitiveMirrorFr: z.string().min(10),
  supportingMetrics: z.record(z.string(), z.union([z.number(), z.string(), z.boolean()])),
  reversibleOneClick: z.boolean().default(true),
});

export const PromptPepsEvaluationSchema = z.object({
  promptTurnId: z.string().min(1),
  subject: z.string().min(1),
  promptExcerptFr: z.string().min(3),
  metaphorUsed: z.string().nullable(),
  didUnlockChildWithin30s: z.boolean(),
  nextTurnContextualTtfkZScore: z.number(),
  didTriggerF2ReformulateClick: z.boolean(),
  pepsScore: z.number().min(-2).max(2),
  verdict: z.enum([
    'HIGH_LEVERAGE_KEEP',
    'NEUTRAL_ACCEPTABLE',
    'COUNTER_PRODUCTIVE_DEPRECATE',
  ]),
});

/**
 * État des tests unitaires d'un outil proposé. À la création, aucun test n'est écrit : « réussis » comme « en échec »
 * seraient faux. Un enregistrement plus ancien portait `unitTestsPassing: true` (posé d'office, jamais vrai) : la clé est
 * ignorée à la lecture et l'état retombe sur « pas encore écrits » (voir `readToolingRfcTestsStatus`).
 */
export const ToolingRfcTestsStatusSchema = z.enum(['NOT_WRITTEN', 'PASSING', 'FAILING']);
export type ToolingRfcTestsStatus = z.infer<typeof ToolingRfcTestsStatusSchema>;

/** L'état des tests d'une proposition lue du disque : tout ce qui n'est pas explicitement « réussis » ou « en échec » est « pas encore écrits ». */
export function readToolingRfcTestsStatus(rfc: { unitTestsStatus?: unknown }): ToolingRfcTestsStatus {
  return rfc.unitTestsStatus === 'PASSING' || rfc.unitTestsStatus === 'FAILING' ? rfc.unitTestsStatus : 'NOT_WRITTEN';
}

export const ToolingGapRfcProposalSchema = z.object({
  rfcId: z.string().min(1),
  titleFr: z.string().min(3),
  targetSubject6e: z.string().min(2),
  contextualDataFindingFr: z.string().min(10),
  proposedWidgetName: z.string().min(3),
  proposedWidgetSpecFr: z.string().min(10),
  gitBranchName: z.string().min(3),
  unitTestsStatus: ToolingRfcTestsStatusSchema.default('NOT_WRITTEN'),
  status: z.enum(['PENDING_PARENT_APPROVAL', 'APPROVED_ACTIVE', 'REJECTED']),
  /**
   * D'où vient la proposition : le détecteur de la nuit, le Studio où l'enfant invente un outil, ou le formulaire du
   * parent (« Soumettre une nouvelle proposition »). `PARENT_SUBMISSION` est la plus récente : les propositions du
   * parent enregistrées avant elle portent `NIGHTLY_GAP_DETECTOR` et un identifiant `rfc-auto-…` (voir
   * `ui/parents/labo/toolingText.ts`, `rfcOriginOf`, qui les relit pour ce qu'elles sont).
   */
  sourceOrigin: z.enum(['NIGHTLY_GAP_DETECTOR', 'CHILD_CO_DESIGN_STUDIO', 'PARENT_SUBMISSION']),
});

export type WhyTraceGlassBox = z.infer<typeof WhyTraceGlassBoxSchema>;
export type PromptPepsEvaluation = z.infer<typeof PromptPepsEvaluationSchema>;
export type ToolingGapRfcProposal = z.infer<typeof ToolingGapRfcProposalSchema>;
