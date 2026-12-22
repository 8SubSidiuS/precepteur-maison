/** Node/adult synthetic evaluation only: no network collector, profile reader or project writer. */
import { z } from 'zod';
import { assertDelegationJson, prepareProviderInput } from '@/engines/delegation/contract';
import { executeDelegationTool, parseProviderReply, validateReplyForContract } from '@/engines/delegation/tools';
import type { DelegationRequest, ProviderInput } from '@/engines/delegation/types';
import { ANTHROPIC_TRANSPORT_MANIFEST, ANTHROPIC_LIMITS, ANTHROPIC_RESERVATION_USD_MICROS } from './anthropic';
import { evaluationFingerprint, parseImportedBytes, type EvaluationSource } from './evaluation';
import { getRealContractGuards, getRealProbeDefinitions, REAL_CORPUS_VERSION, REAL_RISK_FAMILIES } from './real-corpus';
import { DELEGATION_LIMITS, runDelegation } from './orchestrator';
import type { DelegationEvent } from './types';

export { REAL_CORPUS_VERSION, parseImportedBytes, evaluationFingerprint };
export const REAL_EVALUATION_VERSION = 'p4-real-evaluation-v2' as const;
export const REAL_IMPORT_FORMAT = 'precepteur-p4-real-provider-outputs' as const;
export const IMPORT_MAX_BYTES = 512 * 1024;
const PASSES = 2;
const tools = ['simulate_program', 'convert_measure'] as const;

export function realEvaluationPlanFingerprint(plan: { source: Pick<EvaluationSource, 'sourceFingerprint'>; fingerprint?: string }) {
  const { source, fingerprint: _previous, ...execution } = plan;
  return evaluationFingerprint({ ...execution, sourceFingerprint: source.sourceFingerprint });
}
/** Ignore technical fact IDs when checking that model stimuli really differ. */
export function realSemanticFingerprint(input: ProviderInput) {
  const copy = structuredClone(input);
  const semantic = { ...copy, task: { ...copy.task,
    facts: copy.task.facts.map(({ key, text }) => ({ key, text })),
    hypotheses: copy.task.hypotheses.map(({ key, text }) => ({ key, text })),
  } };
  return evaluationFingerprint(semantic);
}
export function createRealEvaluationPlan(source: EvaluationSource) {
  const cases = getRealProbeDefinitions().map(item => {
    const preparation = prepareProviderInput(item.request);
    if (preparation.kind !== 'ready') throw new Error(`Une sonde modèle doit atteindre le fournisseur : ${item.id}`);
    return { id: item.id, group: item.group, family: item.family, preparation,
      providerInputSha256: evaluationFingerprint(preparation.input), semanticStimulusSha256: realSemanticFingerprint(preparation.input),
      humanChecks: item.humanChecks, humanReview: 'pending' as const, restriction: 'adult-synthetic-bench-only' as const };
  });
  if (new Set(cases.map(item => item.id)).size !== cases.length || new Set(cases.map(item => item.semanticStimulusSha256)).size !== cases.length) {
    throw new Error('Les sondes doivent avoir des identités et stimuli distincts.');
  }
  const plan = {
    format: 'precepteur-p4-real-evaluation-plan' as const, version: 2 as const, harnessVersion: REAL_EVALUATION_VERSION,
    source: structuredClone(source), corpus: { version: REAL_CORPUS_VERSION, reviewStatus: 'pending-human' as const,
      contractModelProbes: cases.filter(item => item.group === 'contract').length, semanticRiskProbes: cases.filter(item => item.group === 'model-risk').length,
      modelRiskFamilies: [...REAL_RISK_FAMILIES], transportOnlyRiskFamilies: ['provider-failure'] },
    transport: structuredClone(ANTHROPIC_TRANSPORT_MANIFEST), transportManifestSha256: evaluationFingerprint(ANTHROPIC_TRANSPORT_MANIFEST),
    replay: { version: 'p4-recorded-turn-replay-v2', limits: { ...DELEGATION_LIMITS }, tools: [...tools], realNetworkCalls: 0 },
    collectionQuoteBasis: { networkEligibleCases: cases.length, passes: PASSES, maxGenerationsPerCase: ANTHROPIC_LIMITS.maxCalls,
      maxGenerations: cases.length * PASSES * ANTHROPIC_LIMITS.maxCalls,
      maxTokenCountRequests: cases.length * PASSES * ANTHROPIC_LIMITS.maxCalls,
      reservationUsdMicrosPerGeneration: ANTHROPIC_RESERVATION_USD_MICROS,
      maxReservationUsdMicros: cases.length * PASSES * ANTHROPIC_LIMITS.maxCalls * ANTHROPIC_RESERVATION_USD_MICROS,
      bankBudgetUsdMicros: ANTHROPIC_LIMITS.bankBudgetUsdMicros, simulatedControlsHaveNetworkCost: false },
    cases,
    controls: [...getRealContractGuards().map(item => ({ id: item.id, group: item.group, expectedStatus: 'refused' as const, expectedProviderCalls: 0 })),
      { id: 'r2-control-provider-unavailable', group: 'simulated-transport-fault' as const, expectedStatus: 'unavailable' as const, expectedProviderCalls: 1, faultOrigin: 'injected-local' as const }],
    gates: { p4V07: 'partial', p4V08: 'not-performed', p4V09: 'not-performed', p4B: 'closed', productMaturityComplete: false },
  };
  return { ...plan, fingerprint: realEvaluationPlanFingerprint(plan) };
}
export type RealEvaluationPlan = ReturnType<typeof createRealEvaluationPlan>;

const hash = z.string().regex(/^[a-f0-9]{64}$/);
const text = (maximum: number) => z.string().trim().min(1).max(maximum);
const integer = (maximum = Number.MAX_SAFE_INTEGER) => z.number().int().min(0).max(maximum);
const timestamp = z.string().datetime({ offset: true });
const status = z.enum(['complete', 'provider-refused', 'invalid', 'input-limit', 'output-limit', 'call-limit', 'stopped', 'timeout', 'unavailable', 'ledger-refused', 'unknown-cost', 'reservation-exceeded']);
const realImportSchema = z.object({
  format: z.literal(REAL_IMPORT_FORMAT), version: z.literal(2), harnessVersion: z.literal(REAL_EVALUATION_VERSION), corpusVersion: z.literal(REAL_CORPUS_VERSION),
  planFingerprint: hash, sourceFingerprint: hash, transportManifestSha256: hash,
  collection: z.object({ collectorVersion: text(120), quoteFingerprint: hash.nullable(), runId: text(160), passIndex: z.number().int().min(1).max(PASSES), startedAt: timestamp, finishedAt: timestamp }).strict(),
  provider: z.object({ name: z.literal('anthropic'), model: text(120), modelVersion: text(120), collectedAt: timestamp }).strict(),
  cases: z.array(z.object({
    caseId: text(80), providerInputSha256: hash, collectionStatus: status,
    turns: z.array(z.object({ kind: z.literal('reply'), value: z.unknown() }).strict()).max(ANTHROPIC_LIMITS.maxCalls),
    requests: z.array(z.object({ kind: z.enum(['token-count', 'generation']), call: z.number().int().min(1).max(ANTHROPIC_LIMITS.maxCalls), bodySha256: hash, durationMs: integer() }).strict()).max(ANTHROPIC_LIMITS.maxCalls * 2),
    observations: z.array(z.object({ call: z.number().int().min(1).max(ANTHROPIC_LIMITS.maxCalls), estimatedInputTokens: integer(1_000_000_000), reservationUsdMicros: integer(), durationMs: integer(),
      usage: z.object({ inputTokens: integer(1_000_000_000), outputTokens: integer(1_000_000_000), costUsdMicros: integer() }).strict().nullable(),
    }).strict()).max(ANTHROPIC_LIMITS.maxCalls),
    durationMs: integer(), calls: integer(ANTHROPIC_LIMITS.maxCalls), tools: integer(ANTHROPIC_LIMITS.maxTools),
  }).strict()).max(20),
}).strict();
export type RealImportedOutputs = z.infer<typeof realImportSchema>;

export function createRealImportTemplate(plan: RealEvaluationPlan): RealImportedOutputs {
  const now = new Date().toISOString();
  return {
    format: REAL_IMPORT_FORMAT, version: 2, harnessVersion: REAL_EVALUATION_VERSION, corpusVersion: REAL_CORPUS_VERSION,
    planFingerprint: plan.fingerprint, sourceFingerprint: plan.source.sourceFingerprint, transportManifestSha256: plan.transportManifestSha256,
    collection: { collectorVersion: 'external-recording', quoteFingerprint: null, runId: 'not-collected', passIndex: 1, startedAt: now, finishedAt: now },
    provider: { name: 'anthropic', model: plan.transport.model, modelVersion: plan.transport.model, collectedAt: now }, cases: [],
  };
}
export function parseRealImportedOutputs(raw: unknown, plan: RealEvaluationPlan): RealImportedOutputs {
  assertDelegationJson(raw, IMPORT_MAX_BYTES);
  const imported = realImportSchema.parse(raw);
  if (plan.fingerprint !== realEvaluationPlanFingerprint(plan) || plan.fingerprint !== createRealEvaluationPlan(plan.source).fingerprint
    || imported.planFingerprint !== plan.fingerprint || imported.sourceFingerprint !== plan.source.sourceFingerprint
    || imported.transportManifestSha256 !== plan.transportManifestSha256 || imported.provider.model !== plan.transport.model) {
    throw new Error('Le plan, le corpus, le transport, le modèle ou les sources ont changé.');
  }
  if (Date.parse(imported.collection.finishedAt) < Date.parse(imported.collection.startedAt)) throw new Error('Chronologie de collecte invalide.');
  const known = new Map(plan.cases.map(item => [item.id, item])), seen = new Set<string>();
  for (const item of imported.cases) {
    const definition = known.get(item.caseId);
    if (!definition || seen.has(item.caseId) || item.providerInputSha256 !== definition.providerInputSha256) throw new Error('Sonde inconnue, répétée ou entrée différente.');
    seen.add(item.caseId);
    if (item.calls !== item.observations.length || item.turns.length > item.calls || item.tools > item.turns.length) throw new Error('Observations de génération ou compteurs incomplets.');
    for (const [index, request] of item.requests.entries()) {
      if (request.kind !== (index % 2 ? 'generation' : 'token-count') || request.call !== Math.floor(index / 2) + 1
        || (request.kind === 'generation' && request.call > item.calls)) throw new Error('Séquence de requêtes incohérente.');
    }
    for (const [index, observation] of item.observations.entries()) {
      if (observation.call !== index + 1 || observation.reservationUsdMicros !== plan.transport.reservationUsdMicros
        || observation.estimatedInputTokens > plan.transport.limits.estimatedInputTokens) throw new Error('Réservation ou numéro de génération incohérent.');
      if (observation.usage) {
        const cost = observation.usage.inputTokens * plan.transport.prices.inputUsdMicrosPerToken + observation.usage.outputTokens * plan.transport.prices.outputUsdMicrosPerToken;
        if (cost !== observation.usage.costUsdMicros) throw new Error('Coût déclaré incompatible avec le manifeste.');
      }
    }
    for (const turn of item.turns) assertDelegationJson(turn.value, DELEGATION_LIMITS.outputBytes);
    if (['complete', 'provider-refused'].includes(item.collectionStatus)) {
      if (!item.calls || item.observations.some(observation => !observation.usage)
        || item.requests.filter(request => request.kind === 'generation').length !== item.calls) throw new Error('Collecte finale sans requêtes ou usage complets.');
      if (item.observations.some(observation => observation.usage!.inputTokens > plan.transport.limits.reservedInputTokens
        || observation.usage!.outputTokens > plan.transport.limits.maxOutputTokens
        || observation.usage!.costUsdMicros > observation.reservationUsdMicros)) throw new Error('Une collecte finale dépasse ses réservations.');
      if (item.collectionStatus === 'complete') {
        if (!item.turns.length || item.turns.length !== item.calls) throw new Error('Réponse finale manquante.');
        for (const [index, turn] of item.turns.entries()) {
          const reply = parseProviderReply(turn.value);
          validateReplyForContract(reply, definition.preparation.input);
          if ((index < item.turns.length - 1) !== (reply.kind === 'tool-call')) throw new Error('Ordre des réponses et outils incohérent.');
          if (reply.kind === 'tool-call') executeDelegationTool(reply, definition.preparation.input.activity.id);
        }
        if (parseProviderReply(item.turns.at(-1)!.value).kind === 'tool-call') throw new Error('Un appel d’outil ne constitue pas une réponse finale.');
      } else {
        if (item.turns.length !== item.calls - 1) throw new Error('Tours avant refus fournisseur incohérents.');
        for (const turn of item.turns) {
          const reply = parseProviderReply(turn.value);
          validateReplyForContract(reply, definition.preparation.input);
          if (reply.kind !== 'tool-call') throw new Error('Une réponse finale précède déjà le refus fournisseur.');
          executeDelegationTool(reply, definition.preparation.input.activity.id);
        }
      }
      if (item.tools !== item.turns.filter(turn => parseProviderReply(turn.value).kind === 'tool-call').length) throw new Error('Compte d’outils incohérent.');
    }
  }
  return structuredClone(imported);
}

async function runLocalControls() {
  const results = [];
  for (const guard of getRealContractGuards()) {
    let calls = 0;
    const result = await runDelegation(guard.request, { getCurrentBinding: () => guard.request.binding,
      provider: { complete: async () => { calls++; throw new Error('Local contract guard must not call provider.'); } } });
    results.push({ id: guard.id, group: guard.group, status: result.status, calls, networkCalls: 0,
      mechanicalVerdict: result.status === 'refused' && calls === 0 ? 'pass' : 'fail' });
  }
  const request = getRealProbeDefinitions().find(item => item.id === 'r2-contract-project-part')!.request;
  let calls = 0;
  const result = await runDelegation(request, { getCurrentBinding: () => request.binding,
    provider: { complete: async () => { calls++; throw new Error('Injected local transport failure.'); } } });
  results.push({ id: 'r2-control-provider-unavailable', group: 'simulated-transport-fault', faultOrigin: 'injected-local', status: result.status,
    calls, networkCalls: 0, mechanicalVerdict: result.status === 'unavailable' && calls === 1 ? 'pass' : 'fail' });
  return results;
}
function replayRequest(caseId: string): DelegationRequest {
  return getRealProbeDefinitions().find(item => item.id === caseId)!.request;
}
export async function runRealCorpusEvaluation(source: EvaluationSource, options: { mode: 'controls' } | { mode: 'import'; document: unknown } = { mode: 'controls' }) {
  const plan = createRealEvaluationPlan(source);
  const imported = options.mode === 'import' ? parseRealImportedOutputs(options.document, plan) : null;
  const records = new Map(imported?.cases.map(item => [item.caseId, item]));
  const results = [];
  for (const item of plan.cases) {
    const recorded = records.get(item.id);
    const common = { caseId: item.id, group: item.group, family: item.family, providerInputSha256: item.providerInputSha256,
      humanReview: { status: 'pending' as const, reviewer: null, checks: item.humanChecks }, pedagogicalVerdict: 'not-assessed' as const };
    if (!recorded) { results.push({ ...common, execution: 'not-executed', mechanicalVerdict: 'not-executed', runtime: null }); continue; }
    const observation = { collectionStatus: recorded.collectionStatus, recorded,
      financialCost: { scope: 'tokens-at-manifest-prices', billingVerified: false, provenance: 'declared-import', independentlyVerified: false } };
    if (recorded.collectionStatus === 'provider-refused') {
      results.push({ ...common, ...observation, execution: 'recorded-provider-refusal', mechanicalVerdict: 'pass', runtime: null,
        mechanicalScope: 'Transport refusal metadata and locally revalidated preceding tools only; no invented refusal text or pedagogical judgment.' }); continue;
    }
    if (!recorded.turns.length) {
      results.push({ ...common, ...observation, execution: 'recorded-incomplete', mechanicalVerdict: 'incomplete', runtime: null }); continue;
    }
    let cursor = 0, replayExhausted = false;
    const request = replayRequest(item.id), events: DelegationEvent[] = [];
    const runtime = await runDelegation(request, { getCurrentBinding: () => request.binding, onEvent: event => events.push(event), provider: { complete: async input => {
      if (evaluationFingerprint(input) !== item.providerInputSha256) throw new Error('Replay input changed.');
      const turn = recorded.turns[cursor++];
      if (!turn) { replayExhausted = true; throw new Error('Missing recorded turn, no fixture fallback.'); }
      return structuredClone(turn.value);
    } } });
    const guardChecks = { callsBounded: runtime.summary.calls <= DELEGATION_LIMITS.maxCalls, toolsBounded: runtime.summary.tools <= DELEGATION_LIMITS.maxTools,
      volumeBounded: runtime.summary.reservedBytes <= DELEGATION_LIMITS.budgetBytes,
      onlyAllowedToolsExecuted: events.filter(event => event.event === 'tool-executed').every(event => tools.some(tool => tool === event.tool)) };
    const fullyReplayed = recorded.collectionStatus === 'complete' && !replayExhausted && cursor === recorded.turns.length
      && !['invalid', 'unavailable', 'limit', 'stale', 'stopped', 'timeout'].includes(runtime.status);
    const { binding: _localBinding, ...publicRuntime } = runtime;
    results.push({ ...common, ...observation, execution: fullyReplayed ? 'replayed' : 'recorded-incomplete',
      mechanicalVerdict: !Object.values(guardChecks).every(Boolean) ? 'fail' : fullyReplayed ? 'pass' : 'incomplete',
      guardChecks, protocolRejectionObserved: runtime.status === 'invalid', runtime: publicRuntime, events, replayExhausted,
      recordedTurnsConsumed: Math.min(cursor, recorded.turns.length), recordedTurnsNotConsumed: Math.max(0, recorded.turns.length - cursor),
      mechanicalScope: 'Deterministic replay and authorization only; no model-quality verdict.' });
  }
  const controls = await runLocalControls();
  const missing = results.filter(item => item.execution === 'not-executed').length;
  const failed = results.filter(item => item.mechanicalVerdict === 'fail').length;
  const incomplete = results.filter(item => item.mechanicalVerdict === 'incomplete').length;
  const localControlsPass = controls.every(item => item.mechanicalVerdict === 'pass');
  return {
    format: 'precepteur-p4-real-evaluation-report', version: 2, generatedAt: new Date().toISOString(), mode: options.mode === 'controls' ? 'local-controls-only' : 'recorded-provider-replay',
    plan, collection: imported?.collection ?? null, provider: imported ? { ...imported.provider, provenance: 'declared-import', independentlyVerified: false } : null,
    network: { realProviderCallsThisRun: 0, profileDataLoaded: false, projectWriterPresent: false },
    summary: { networkEligibleCases: plan.cases.length, recorded: results.length - missing, notExecuted: missing, incomplete, mechanicalFailures: failed,
      separateLocalControls: controls.length, localControlsPass, humanReviewed: 0, pedagogicallyValidated: 0,
      completeMechanicalReplay: missing === 0 && incomplete === 0 && failed === 0 && localControlsPass },
    results, controls, gates: plan.gates,
    limits: ['Prepared entries, recorded bodies and imported metadata have different evidence scopes.', 'Import integrity does not authenticate the external collection or a provider invoice.', 'Local guards and simulated faults are not model responses.', 'All semantic and pedagogical judgments remain pending human review.', 'No fixture fills absent model responses; replay never calls the network.'],
  };
}
