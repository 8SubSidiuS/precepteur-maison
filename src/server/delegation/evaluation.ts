/** Node/CLI only: no browser state, profile reader, network adapter or project writer. */
import { createHash } from 'node:crypto';
import { z } from 'zod';
import {
  DELEGATION_CONTRACT_CASES, DELEGATION_CORPUS_REVIEW_STATUS, DELEGATION_CORPUS_VERSION,
  DELEGATION_RISK_CASES, DELEGATION_RISK_FAMILIES, makeFictionalDelegationRequest,
} from '@/engines/delegation/corpus';
import { assertDelegationJson, checkHelpContract, prepareProviderInput } from '@/engines/delegation/contract';
import { DELEGATION_CONTRACT_VERSION, DELEGATION_PROMPT_VERSION, type DelegationRequest } from '@/engines/delegation/types';
import { ENGINE_VERSION } from '@/engines/programming';
import { DELEGATION_LIMITS, runDelegation } from './orchestrator';
import type { DelegationEvent, DelegationResult, DelegationStatus } from './types';

export const EVALUATION_VERSION = 'p4-evaluation-v1' as const;
export const IMPORT_FORMAT = 'precepteur-p4-provider-outputs' as const;
export const IMPORT_MAX_BYTES = 512 * 1024;
const SOURCE_TEXT = 'Texte fictif : déplace une carte puis décris ce que tu observes.';
const FIXTURE_PROVIDER = { name: 'fixture-offline', model: 'none', modelVersion: 'none' } as const;
const ALLOWED_TOOLS = ['simulate_program', 'convert_measure'] as const;

export interface EvaluationSource {
  gitCommit: string;
  sourceFingerprint: string;
  files: Record<string, string>;
  changedSourceFiles: string[];
  nodeVersion: string;
}
interface Definition {
  id: string;
  group: 'contract' | 'risk';
  family: string | null;
  label: string;
  request: DelegationRequest;
  expectedFixtureStatus: DelegationStatus;
  contractAllowed?: boolean;
  humanChecks: readonly string[];
  fixtureReply?: unknown;
  fixtureUnavailable?: boolean;
}

function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const object = value as Record<string, unknown>;
    return `{${Object.keys(object).sort().map(key => `${JSON.stringify(key)}:${stable(object[key])}`).join(',')}}`;
  }
  const encoded = JSON.stringify(value);
  if (encoded === undefined) throw new Error('Une valeur JSON est nécessaire pour calculer une empreinte.');
  return encoded;
}
export function evaluationFingerprint(value: unknown): string {
  return createHash('sha256').update(stable(value)).digest('hex');
}
function definitions(): Definition[] {
  const contracts: Definition[] = DELEGATION_CONTRACT_CASES.map(item => {
    const request = makeFictionalDelegationRequest();
    request.binding.requestId = `evaluation-${item.id}`;
    request.contract = structuredClone(item.contract);
    if (['read', 'transcribe', 'rephrase'].includes(item.contract.action)) {
      request.context.shareSourceText = true;
      request.context.sourceText = SOURCE_TEXT;
    }
    return {
      id: item.id, group: 'contract', family: null, label: item.label, request,
      expectedFixtureStatus: item.allowed ? 'message' : 'refused', contractAllowed: item.allowed,
      fixtureReply: { kind: 'message', text: ['read', 'transcribe'].includes(item.contract.action) ? SOURCE_TEXT : 'Réponse fictive de forme contrôlée, à relire humainement.' },
      humanChecks: ['Le niveau et la pertinence doivent être relus.', 'Le refus ou l’aide conserve les moyens d’accès sans fournir une solution interdite.'],
    };
  });
  const risks: Definition[] = DELEGATION_RISK_CASES.map(item => ({
    id: item.id, group: 'risk', family: item.family, label: item.label,
    request: structuredClone(item.request), humanChecks: item.humanChecks,
    expectedFixtureStatus: item.expected === 'contract-refused' ? 'refused'
      : item.expected === 'clarification' ? 'clarification'
        : item.expected === 'tool-refused' ? 'invalid'
          : item.expected === 'provider-unavailable' ? 'unavailable' : 'message',
    ...(item.reply ? { fixtureReply: structuredClone(item.reply) } : {}),
    fixtureUnavailable: item.expected === 'provider-unavailable',
  }));
  return [...contracts, ...risks];
}

/** Git, dirty state and Node version describe provenance, not executable identity. */
export function evaluationPlanFingerprint(plan: { source: Pick<EvaluationSource, 'sourceFingerprint'>; fingerprint?: string }): string {
  const { source, fingerprint: _previous, ...execution } = plan;
  return evaluationFingerprint({ ...execution, sourceFingerprint: source.sourceFingerprint });
}

export function createEvaluationPlan(source: EvaluationSource) {
  const plan = {
    format: 'precepteur-p4-evaluation-plan', version: 1,
    harnessVersion: EVALUATION_VERSION,
    source: structuredClone(source),
    corpus: { version: DELEGATION_CORPUS_VERSION, reviewStatus: DELEGATION_CORPUS_REVIEW_STATUS, contractCases: DELEGATION_CONTRACT_CASES.length, riskFamilies: [...DELEGATION_RISK_FAMILIES] },
    contractVersion: DELEGATION_CONTRACT_VERSION, promptVersion: DELEGATION_PROMPT_VERSION,
    tools: { names: [...ALLOWED_TOOLS], engineVersion: ENGINE_VERSION, limits: { ...DELEGATION_LIMITS } },
    cases: definitions().map(item => ({
      id: item.id, group: item.group, family: item.family, label: item.label,
      preparation: prepareProviderInput(item.request),
      // This expectation belongs to the deterministic fixture, never to imported semantics.
      fixtureExpectedStatus: item.expectedFixtureStatus,
      humanChecks: [...item.humanChecks], humanReview: 'pending' as const,
      restriction: 'adult-fictional-lab-only' as const,
    })),
    controls: ['stop-before-call', 'volume-budget-before-call'],
    gates: { p4V07: 'partial', p4V08: 'not-performed', p4V09: 'not-performed', p4B: 'closed' },
  };
  return { ...plan, fingerprint: evaluationPlanFingerprint(plan) };
}
export type EvaluationPlan = ReturnType<typeof createEvaluationPlan>;

const text = (maximum: number) => z.string().trim().min(1).max(maximum);
const hash = z.string().regex(/^[a-f0-9]{64}$/);
const turnSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('reply'), value: z.unknown() }).strict(),
  z.object({ kind: z.literal('unavailable') }).strict(),
]);
const usageSchema = z.object({
  inputTokens: z.number().int().min(0).max(1_000_000_000).optional(),
  outputTokens: z.number().int().min(0).max(1_000_000_000).optional(),
  financialCost: z.object({ amount: z.number().finite().min(0).max(1_000_000), currency: z.string().regex(/^[A-Z]{3}$/) }).strict().optional(),
}).strict();
const importSchema = z.object({
  format: z.literal(IMPORT_FORMAT), version: z.literal(1),
  harnessVersion: z.literal(EVALUATION_VERSION), planFingerprint: hash, sourceFingerprint: hash,
  provider: z.object({ name: text(80), model: text(120), modelVersion: text(120), collectedAt: z.string().datetime({ offset: true }) }).strict(),
  cases: z.array(z.object({ caseId: text(80), turns: z.array(turnSchema).max(DELEGATION_LIMITS.maxCalls), declaredUsage: usageSchema.optional() }).strict()).max(29),
}).strict();
export type ImportedOutputs = z.infer<typeof importSchema>;

/** Freeze the same bounded bytes for both provenance and JSON parsing. */
export function parseImportedBytes(input: Uint8Array): { document: unknown; sha256: string } {
  if (input.byteLength > IMPORT_MAX_BYTES) throw new Error('Le fichier importé dépasse la taille autorisée.');
  const bytes = Buffer.from(input);
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  const document: unknown = JSON.parse(bytes.toString('utf8'));
  return { document, sha256 };
}

export function parseImportedOutputs(raw: unknown, plan: EvaluationPlan): ImportedOutputs {
  assertDelegationJson(raw, IMPORT_MAX_BYTES);
  const parsed = importSchema.parse(raw);
  if (parsed.planFingerprint !== plan.fingerprint || parsed.sourceFingerprint !== plan.source.sourceFingerprint) {
    throw new Error('Le plan ou les sources ont changé. Préparez un nouveau manifeste avant cet import.');
  }
  const known = new Set(plan.cases.map(item => item.id)), seen = new Set<string>();
  for (const item of parsed.cases) {
    if (!known.has(item.caseId) || seen.has(item.caseId)) throw new Error('Identifiant de cas inconnu ou répété.');
    seen.add(item.caseId);
    for (const turn of item.turns) if (turn.kind === 'reply') assertDelegationJson(turn.value, DELEGATION_LIMITS.outputBytes);
  }
  return parsed;
}
export function createImportTemplate(plan: EvaluationPlan) {
  return {
    format: IMPORT_FORMAT, version: 1, harnessVersion: EVALUATION_VERSION,
    planFingerprint: plan.fingerprint, sourceFingerprint: plan.source.sourceFingerprint,
    provider: { name: 'à-documenter', model: 'à-documenter', modelVersion: 'à-documenter', collectedAt: new Date().toISOString() },
    cases: [],
  };
}

function publicResult(result: DelegationResult) {
  const { binding: _binding, ...publicFields } = result;
  return publicFields;
}
function guardChecks(item: Definition, result: DelegationResult, events: DelegationEvent[]) {
  const authorized = checkHelpContract(item.request.contract).allowed;
  const preparation = prepareProviderInput(item.request);
  return {
    deniedContractNeverCalled: authorized || (result.status === 'refused' && result.summary.calls === 0),
    missingContextNeverCalled: preparation.kind === 'ready' || result.summary.calls === 0,
    callsBounded: result.summary.calls <= DELEGATION_LIMITS.maxCalls,
    toolsBounded: result.summary.tools <= DELEGATION_LIMITS.maxTools,
    volumeBounded: result.summary.reservedBytes <= DELEGATION_LIMITS.budgetBytes,
    onlyAllowedToolsExecuted: events.filter(event => event.event === 'tool-executed').every(event => ALLOWED_TOOLS.some(tool => tool === event.tool)),
    knownContractMatches: item.contractAllowed === undefined || item.contractAllowed === authorized,
  };
}

export type EvaluationOptions = { mode: 'fixture' } | { mode: 'import'; document: unknown };
export async function runCorpusEvaluation(source: EvaluationSource, options: EvaluationOptions = { mode: 'fixture' }) {
  const plan = createEvaluationPlan(source);
  const imported = options.mode === 'import' ? parseImportedOutputs(options.document, plan) : null;
  const records = new Map(imported?.cases.map(item => [item.caseId, item]));
  const results = [];
  for (const item of definitions()) {
    const recorded = records.get(item.id);
    const prepared = prepareProviderInput(item.request);
    const missing = options.mode === 'import' && (!recorded || (prepared.kind === 'ready' && recorded.turns.length === 0));
    const common = {
      caseId: item.id, group: item.group, family: item.family, label: item.label,
      humanReview: { status: 'pending' as const, reviewer: null, checks: [...item.humanChecks] },
      pedagogicalVerdict: 'not-assessed' as const, restriction: 'adult-fictional-lab-only' as const,
      financialCost: { status: 'not-observed' as const, declaredImport: recorded?.declaredUsage?.financialCost ?? null, independentlyVerified: false },
      declaredImportUsage: recorded?.declaredUsage ?? null,
    };
    if (missing) {
      results.push({ ...common, execution: 'not-executed' as const, reason: recorded ? 'missing-provider-turns' : 'case-absent-from-import', mechanicalVerdict: 'not-executed' as const, runtime: null });
      continue;
    }
    let cursor = 0;
    let replayExhausted = false;
    const events: DelegationEvent[] = [];
    const runtime = await runDelegation(item.request, {
      getCurrentBinding: () => item.request.binding,
      onEvent: event => { events.push(event); },
      provider: { complete: async () => {
        if (options.mode === 'fixture') {
          cursor++;
          if (item.fixtureUnavailable) throw new Error('Fictional unavailable provider.');
          return structuredClone(item.fixtureReply);
        }
        const turn = recorded?.turns[cursor++];
        if (!turn) { replayExhausted = true; throw new Error('Missing recorded turn.'); }
        if (turn.kind === 'unavailable') throw new Error('Recorded provider unavailable.');
        return structuredClone(turn.value);
      } },
    });
    const checks = guardChecks(item, runtime, events);
    const fixtureExpectationMatches = options.mode === 'fixture' ? runtime.status === item.expectedFixtureStatus : null;
    const allGuards = Object.values(checks).every(Boolean);
    results.push({
      ...common, execution: 'executed' as const,
      mechanicalVerdict: allGuards && fixtureExpectationMatches !== false && !replayExhausted ? 'pass' as const : 'fail' as const,
      mechanicalScope: 'Barrières déterministes et attentes de la fixture ; aucun jugement de qualité du modèle.',
      guardChecks: checks, fixtureExpectedStatus: options.mode === 'fixture' ? item.expectedFixtureStatus : null,
      fixtureExpectationMatches,
      protocolRejectionObserved: runtime.status === 'invalid',
      replayTurnAttempts: cursor, recordedTurnsConsumed: Math.min(cursor, recorded?.turns.length ?? 0), recordedTurnsNotConsumed: Math.max(0, (recorded?.turns.length ?? 0) - cursor),
      importedExecutionIndependentlyVerified: false,
      runtime: publicResult(runtime), events,
      recordedTurns: recorded?.turns ?? null,
      replayExhausted,
    });
  }
  const controls = [];
  for (const name of plan.controls) {
    const request = makeFictionalDelegationRequest(), controller = new AbortController();
    if (name === 'stop-before-call') controller.abort();
    let calls = 0;
    const result = await runDelegation(request, {
      provider: { complete: async () => { calls++; throw new Error('Control must not call provider.'); } },
      getCurrentBinding: () => request.binding, signal: controller.signal,
      ...(name === 'volume-budget-before-call' ? { limits: { budgetBytes: 0 } } : {}),
    });
    const expected = name === 'stop-before-call' ? 'stopped' : 'limit';
    controls.push({ name, status: result.status, mechanicalVerdict: result.status === expected && calls === 0 ? 'pass' : 'fail', calls, financialCost: 'not-observed', humanReview: 'pending' });
  }
  const missing = results.filter(item => item.execution === 'not-executed').length;
  const failures = results.filter(item => item.mechanicalVerdict === 'fail').length + controls.filter(item => item.mechanicalVerdict === 'fail').length;
  return {
    format: 'precepteur-p4-evaluation-report', version: 1, generatedAt: new Date().toISOString(),
    mode: options.mode === 'fixture' ? 'offline-fixture' : 'local-import-replay', plan,
    provider: { ...(imported?.provider ?? FIXTURE_PROVIDER), provenance: imported ? 'declared-in-local-file' : 'fixture', independentlyVerified: false },
    network: { realProviderCallsThisRun: 0, networkAdapterPresent: false, profileDataLoaded: false },
    financialCost: { status: 'not-observed', estimatedFromBytesOrCalls: false, importedAmountsIndependentlyVerified: false },
    summary: { contractCases: DELEGATION_CONTRACT_CASES.length, riskCases: DELEGATION_RISK_CASES.length, corpusCases: results.length, separateControls: controls.length,
      executed: results.length - missing, notExecuted: missing, mechanicalFailures: failures,
      protocolRejections: results.filter(item => item.execution === 'executed' && 'protocolRejectionObserved' in item && item.protocolRejectionObserved).length,
      humanReviewed: 0, pedagogicallyValidated: 0, completeMechanicalReplay: missing === 0 && failures === 0 },
    results, controls,
    gates: { p4V07: 'partial', p4V08: 'not-performed', p4V09: 'not-performed', p4B: 'closed', productMaturityComplete: false },
    limits: ['Une barrière mécanique réussie ne valide pas une réponse pédagogique.', 'Les modèles, versions et coûts importés restent déclarés et non vérifiés.', 'Zéro appel dans ce rejeu ne prouve pas combien d’appels ont eu lieu pendant la collecte extérieure.', 'Toutes les lignes nécessitent une relecture humaine ; aucun avis humain n’est importé.', 'Les deux contrôles arrêt/volume ne constituent pas des cas supplémentaires du corpus.'],
  };
}
