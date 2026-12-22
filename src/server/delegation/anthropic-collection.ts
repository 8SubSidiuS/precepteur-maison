/** Server/CLI only. Preparation has no key, network, profile reader or activation. */
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { assertDelegationJson } from '@/engines/delegation/contract';
import { evaluationFingerprint, type EvaluationSource } from './evaluation';
import { createRealEvaluationPlan, createRealImportTemplate, parseRealImportedOutputs, runRealCorpusEvaluation } from './real-evaluation';
import { ANTHROPIC_LIMITS, ANTHROPIC_MODEL, ANTHROPIC_RESERVATION_USD_MICROS, ANTHROPIC_TRANSPORT_MANIFEST, collectAnthropicCase } from './anthropic';
import { createFileSpendLedger } from './spend-ledger';
export { evaluationFingerprint };

export const ANTHROPIC_COLLECTION_VERSION = 'p4-anthropic-collection-v2';
export const ANTHROPIC_QUOTE_MAX_BYTES = 131_072;
const QUOTE_LIFETIME_MS = 24 * 60 * 60 * 1000;
const hash = /^[a-f0-9]{64}$/;
type RealPlan = ReturnType<typeof createRealEvaluationPlan>;
type SourceSet = { evaluation: EvaluationSource; collector: EvaluationSource; runtimeSha256: string };
const fail = (code: string): never => { throw new Error(`Synthetic collection refused: ${code}.`); };
const object = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value);

export function createAnthropicCollectionPreparation(sources: SourceSet, input: {
  ledgerDirectory: string; passes?: 1 | 2; runId?: string; preparedAt?: string;
}) {
  const passes = input.passes ?? 2, runId = input.runId ?? `p4_${randomUUID()}`, preparedAt = input.preparedAt ?? new Date().toISOString();
  if (![1, 2].includes(passes) || !/^[a-zA-Z0-9_-]{1,100}$/.test(runId)
    || !hash.test(sources.runtimeSha256) || !hash.test(sources.evaluation.sourceFingerprint) || !hash.test(sources.collector.sourceFingerprint)
    || !Number.isFinite(Date.parse(preparedAt)) || new Date(preparedAt).toISOString() !== preparedAt
    || !path.isAbsolute(input.ledgerDirectory) || path.resolve(input.ledgerDirectory) !== input.ledgerDirectory) return fail('configuration');
  if (evaluationFingerprint(sources.evaluation.files) !== sources.evaluation.sourceFingerprint
    || evaluationFingerprint(sources.collector.files) !== sources.collector.sourceFingerprint) return fail('source-manifest');
  const plan = createRealEvaluationPlan(structuredClone(sources.evaluation));
  if (plan.cases.length !== 20 || plan.cases.some(item => item.preparation.kind !== 'ready')) return fail('corpus');
  const execution = {
    collectorVersion: ANTHROPIC_COLLECTION_VERSION, runId, preparedAt,
    expiresAt: new Date(Date.parse(preparedAt) + QUOTE_LIFETIME_MS).toISOString(), passes,
    deployment: 'local-family-server-adult-synthetic-only', ledgerDirectory: input.ledgerDirectory,
    planFingerprint: plan.fingerprint, sourceFingerprint: sources.evaluation.sourceFingerprint,
    collectorSourceFingerprint: sources.collector.sourceFingerprint, runtimeSha256: sources.runtimeSha256,
    transportManifest: structuredClone(ANTHROPIC_TRANSPORT_MANIFEST),
    cases: plan.cases.map(item => ({ caseId: item.id, providerInputSha256: item.providerInputSha256 })),
    networkEligibleCases: plan.cases.length, localControls: plan.controls.length,
    maxGenerationsPerCase: ANTHROPIC_LIMITS.maxCalls,
    maxGenerations: passes * plan.cases.length * ANTHROPIC_LIMITS.maxCalls,
    maxTokenCountRequests: passes * plan.cases.length * ANTHROPIC_LIMITS.maxCalls,
    reservedUsdMicrosPerGeneration: ANTHROPIC_RESERVATION_USD_MICROS,
    worstReservedUsdMicros: passes * plan.cases.length * ANTHROPIC_LIMITS.maxCalls * ANTHROPIC_RESERVATION_USD_MICROS,
    bankBudgetUsdMicros: ANTHROPIC_LIMITS.bankBudgetUsdMicros,
    userEurEnvelopeCents: 2_000,
    excludedCosts: ['hosting', 'human-review', 'optional-ZDR-contract', 'other-family-usage'],
    noPaidHostedToolsOrExtraProcessingTier: true,
    costScope: 'tokens-at-manifest-prices', estimateIsNotBillingBound: true,
    approvalRequired: true, accountFeesAndEurEnvelopeMustBeConfirmed: true,
    profileDataLoaded: false, p4B: 'closed',
  } as const;
  if (execution.worstReservedUsdMicros > execution.bankBudgetUsdMicros) return fail('budget');
  const quote = { format: 'precepteur-p4-anthropic-quote', version: 2, execution,
    fingerprint: evaluationFingerprint(execution),
    provenance: { evaluationGitCommit: sources.evaluation.gitCommit, collectorGitCommit: sources.collector.gitCommit,
      nodeVersion: sources.collector.nodeVersion,
      changedEvaluationFiles: [...sources.evaluation.changedSourceFiles], changedCollectorFiles: [...sources.collector.changedSourceFiles] },
  };
  return { plan, quote, importTemplate: createRealImportTemplate(plan) };
}
export type AnthropicCollectionPreparation = ReturnType<typeof createAnthropicCollectionPreparation>;
type Quote = AnthropicCollectionPreparation['quote'];
export interface ApprovedAnthropicCollection { readonly fingerprint: string }
const approved = new WeakMap<ApprovedAnthropicCollection, { plan: RealPlan; quote: Quote }>();

/** Explicit operator assertion bound to current inputs/code and one ledger path. */
export function approveAnthropicCollectionQuote(raw: unknown, approvedFingerprint: string, sources: SourceSet, now = new Date()): ApprovedAnthropicCollection {
  assertDelegationJson(raw, ANTHROPIC_QUOTE_MAX_BYTES);
  if (!object(raw) || Object.keys(raw).sort().join(',') !== 'execution,fingerprint,format,provenance,version'
    || raw.format !== 'precepteur-p4-anthropic-quote' || raw.version !== 2 || !object(raw.execution) || !object(raw.provenance)) return fail('quote-format');
  const identity = raw.execution;
  if (typeof identity.runId !== 'string' || typeof identity.preparedAt !== 'string' || typeof identity.ledgerDirectory !== 'string'
    || (identity.passes !== 1 && identity.passes !== 2)) return fail('quote-configuration');
  const current = createAnthropicCollectionPreparation(sources, { ledgerDirectory: identity.ledgerDirectory, runId: identity.runId, preparedAt: identity.preparedAt, passes: identity.passes });
  const provenanceKeys = 'changedCollectorFiles,changedEvaluationFiles,collectorGitCommit,evaluationGitCommit,nodeVersion';
  const provenance = raw.provenance;
  if (Object.keys(provenance).sort().join(',') !== provenanceKeys
    || !['evaluationGitCommit', 'collectorGitCommit', 'nodeVersion'].every(key => typeof provenance[key] === 'string')
    || !['changedEvaluationFiles', 'changedCollectorFiles'].every(key => Array.isArray(provenance[key]) && provenance[key].every((item: unknown) => typeof item === 'string'))) return fail('quote-provenance');
  if (raw.fingerprint !== evaluationFingerprint(identity) || raw.fingerprint !== current.quote.fingerprint
    || approvedFingerprint !== current.quote.fingerprint) return fail('quote-changed');
  if (!Number.isFinite(now.getTime()) || now.getTime() < Date.parse(identity.preparedAt) - 300_000
    || now.getTime() > Date.parse(current.quote.execution.expiresAt)) return fail('quote-expired');
  const permit = Object.freeze({ fingerprint: current.quote.fingerprint });
  approved.set(permit, { plan: structuredClone(current.plan), quote: structuredClone(current.quote) });
  return permit;
}

/** Only deterministic local guards and the explicitly injected fault, no network. */
export function runAnthropicCollectionControls(source: EvaluationSource) {
  return runRealCorpusEvaluation(source, { mode: 'controls' });
}

export async function collectApprovedAnthropicBank(permit: ApprovedAnthropicCollection, options: {
  apiKey: string; ledgerDirectory: string; allowNetwork: boolean; adultServer: boolean; accountFeesConfirmed: boolean;
  signal?: AbortSignal; fetch?: typeof fetch;
  /** Await durable local progress before allowing another physical generation. */
  saveProgress: (passIndex: number, document: ReturnType<typeof createRealImportTemplate>) => Promise<void>;
}) {
  // Freeze all externally supplied methods/configuration before the first await.
  const { apiKey, ledgerDirectory, allowNetwork, adultServer, accountFeesConfirmed, signal, fetch: network, saveProgress } = options;
  const state = approved.get(permit);
  if (!state) return fail('approval-required');
  approved.delete(permit); // A consumed in-process approval is never replayed.
  const { quote, plan } = structuredClone(state);
  if (allowNetwork !== true || adultServer !== true || accountFeesConfirmed !== true
    || ledgerDirectory !== quote.execution.ledgerDirectory || typeof saveProgress !== 'function'
    || !/^[\x21-\x7e]{20,300}$/.test(apiKey)) return fail('explicit-configuration-required');
  if (Date.now() > Date.parse(quote.execution.expiresAt)) return fail('quote-expired');
  if (signal?.aborted) return fail('stopped');
  const controls = await runAnthropicCollectionControls(plan.source);
  if (!controls.summary.localControlsPass) return fail('local-controls');
  const ledger = createFileSpendLedger({ directory: ledgerDirectory, runId: quote.execution.runId, budgetUsdMicros: quote.execution.bankBudgetUsdMicros });
  await ledger.initialize(); // Dedicated NEW directory; never reset or auto-resume.
  const documents = [];
  const persist = async (passIndex: number, document: ReturnType<typeof createRealImportTemplate>) => {
    try { await saveProgress(passIndex, structuredClone(document)); }
    catch { return fail('progress-storage'); }
  };
  let stopped = false;
  for (let passIndex = 1; passIndex <= quote.execution.passes && !stopped; passIndex++) {
    const startedAt = new Date().toISOString();
    const document = createRealImportTemplate(plan);
    document.collection = { collectorVersion: ANTHROPIC_COLLECTION_VERSION, quoteFingerprint: quote.fingerprint,
      runId: quote.execution.runId, passIndex: passIndex as 1 | 2, startedAt, finishedAt: startedAt };
    document.provider = { name: 'anthropic', model: ANTHROPIC_MODEL, modelVersion: ANTHROPIC_MODEL, collectedAt: startedAt };
    for (const item of plan.cases) {
      if (signal?.aborted) { stopped = true; break; }
      if (item.preparation.kind !== 'ready') return fail('corpus');
      const requestPrefix = evaluationFingerprint({ runId: quote.execution.runId, passIndex, caseId: item.id });
      const result = await collectAnthropicCase(item.preparation.input, { apiKey, ledger, requestPrefix, signal, fetch: network });
      document.cases.push({ caseId: item.id, providerInputSha256: item.providerInputSha256, collectionStatus: result.status,
        turns: result.turns, requests: result.requests, observations: result.observations, durationMs: result.durationMs, calls: result.calls, tools: result.tools });
      document.collection.finishedAt = new Date().toISOString();
      // The schema is owned by v2. No human verdict, expected answer or fallback
      // fixture can enter this file. Absent cases remain absent after a stop.
      const checked = parseRealImportedOutputs(document, plan);
      await persist(passIndex, checked);
      if (!result.continueAllowed) { stopped = true; break; }
    }
    document.collection.finishedAt = new Date().toISOString();
    const checked = parseRealImportedOutputs(document, plan);
    await persist(passIndex, checked);
    documents.push(checked);
  }
  const fullyRecorded = documents.length === quote.execution.passes && documents.every(document => document.cases.length === plan.cases.length
    && document.cases.every(item => ['complete', 'provider-refused'].includes(item.collectionStatus)));
  return { format: 'precepteur-p4-anthropic-collection-report', version: 2,
    quoteFingerprint: quote.fingerprint, planFingerprint: plan.fingerprint,
    status: stopped || !fullyRecorded ? 'stopped-or-incomplete' : 'collection-finished-not-pedagogically-reviewed',
    documents, controls, ledger: await ledger.snapshot(),
    financialCostScope: 'tokens-at-manifest-prices', billingVerified: false, accountAndFeesConfirmedDeclared: true,
    humanReview: 'pending', pedagogicalVerdict: 'not-assessed', p4B: 'closed',
  };
}
