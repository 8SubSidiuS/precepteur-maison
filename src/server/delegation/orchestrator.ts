import {
  assertDelegationJson,
  checkHelpContract,
  executeDelegationTool,
  parseProviderReply,
  prepareProviderInput,
  validateReplyForContract,
} from '@/engines/delegation';
import type { DelegationBinding, DelegationRequest, DelegationToolResult } from '@/engines/delegation/types';
import type {
  DelegationEvent, DelegationLimits, DelegationResult, DelegationRunOptions,
  DelegationStatus, DelegationSummary,
} from './types';

export const DELEGATION_LIMITS: Readonly<DelegationLimits> = Object.freeze({
  maxCalls: 2,
  maxTools: 2,
  timeoutMs: 3_000,
  inputBytes: 12_000,
  outputBytes: 6_000,
  budgetBytes: 24_000,
});

const CLOSED_MESSAGES = {
  stopped: 'La demande a été arrêtée. Aucune proposition n’a été appliquée.',
  stale: 'Le profil, le projet ou sa version a changé. Cette réponse n’est plus utilisable.',
  timeout: 'Le délai de la demande est dépassé. Le projet reste inchangé.',
  unavailable: 'Le fournisseur de test est indisponible. Le projet reste inchangé.',
  invalid: 'La réponse ou la demande ne respecte pas le contrat de cet atelier.',
  limit: 'Une limite de volume, d’appels ou d’outils est atteinte. Le projet reste inchangé.',
} as const;

class Interrupted extends Error {
  constructor(readonly status: 'stopped' | 'stale' | 'timeout') { super(status); }
}

function bytes(value: unknown): number {
  const serialized = typeof value === 'string' ? value : JSON.stringify(value);
  if (serialized === undefined) throw new Error('Non-JSON result');
  return new TextEncoder().encode(serialized).byteLength;
}

function sameBinding(a: DelegationBinding, b: DelegationBinding | null): boolean {
  return b !== null && a.ownerId === b.ownerId && a.projectId === b.projectId
    && a.versionId === b.versionId && a.revision === b.revision && a.requestId === b.requestId;
}

function limitsFor(override: Partial<DelegationLimits> = {}): DelegationLimits {
  const result = { ...DELEGATION_LIMITS };
  for (const key of Object.keys(override) as (keyof DelegationLimits)[]) {
    const value = override[key];
    if (!(key in DELEGATION_LIMITS) || typeof value !== 'number' || !Number.isSafeInteger(value)
      || value < 0 || value > DELEGATION_LIMITS[key]) throw new Error('Invalid test limit');
    result[key] = value;
  }
  return result;
}

/**
 * Preparation and deterministic evaluation only. There is no project writer and
 * no real provider here. Even a successful proposal needs a separate explicit
 * decision and a version-bound test before it can be accepted by the application.
 */
export async function runDelegation(request: DelegationRequest, options: DelegationRunOptions): Promise<DelegationResult> {
  // A wall-clock adjustment must not give a second call a fresh time allowance.
  const startedAt = performance.now();
  let binding: DelegationBinding = { ownerId: '', projectId: '', versionId: '', revision: 0, requestId: '' };
  const summary: DelegationSummary = { calls: 0, tools: 0, inputBytes: 0, outputBytes: 0, reservedBytes: 0, durationMs: 0 };
  const controller = new AbortController();
  let limits = { ...DELEGATION_LIMITS };
  const elapsed = () => Math.max(0, Math.floor(performance.now() - startedAt));
  const emit = (event: DelegationEvent['event'], extra: Pick<DelegationEvent, 'tool' | 'status'> = {}) => {
    // Observability is optional and cannot break the operation. No error text is logged.
    try { options.onEvent?.({ event, calls: summary.calls, tools: summary.tools, durationMs: elapsed(), ...extra }); } catch { /* no-op */ }
  };
  const finish = (status: DelegationStatus, fields: Pick<DelegationResult, 'message' | 'reason' | 'question' | 'proposal'> = {}): DelegationResult => {
    controller.abort();
    summary.durationMs = elapsed();
    emit('finished', { status });
    return { status, binding, summary: { ...summary }, ...fields };
  };
  const guard = () => {
    if (options.signal?.aborted) throw new Interrupted('stopped');
    if (!sameBinding(binding, options.getCurrentBinding())) throw new Interrupted('stale');
    if (elapsed() >= limits.timeoutMs) throw new Interrupted('timeout');
  };

  // Race, rather than merely forwarding an abort signal: an adapter may ignore it.
  const awaitReply = async (work: () => Promise<unknown>): Promise<unknown> => {
    guard();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let onAbort: (() => void) | undefined;
    const stop = new Promise<never>((_, reject) => {
      onAbort = () => { controller.abort(); reject(new Interrupted('stopped')); };
      options.signal?.addEventListener('abort', onAbort, { once: true });
      timer = setTimeout(() => { controller.abort(); reject(new Interrupted('timeout')); }, Math.max(0, limits.timeoutMs - elapsed()));
    });
    try {
      // Work is scheduled only after the cancellation guards and listener exist.
      const result = await Promise.race([Promise.resolve().then(() => { guard(); return work(); }), stop]);
      guard();
      return result;
    } finally {
      if (timer !== undefined) clearTimeout(timer);
      if (onAbort) options.signal?.removeEventListener('abort', onAbort);
    }
  };

  emit('started');
  try {
    limits = limitsFor(options.limits);
    // Validate descriptors before structuredClone/JSON.stringify: neither getters
    // nor a custom toJSON method may run while inspecting untrusted data.
    assertDelegationJson(request);
    // UI or adapter mutations during an await cannot change the authorized scope.
    const snapshot = structuredClone(request);
    binding = { ...snapshot.binding };
    guard();
    const allowed = checkHelpContract(snapshot.contract);
    if (!allowed.allowed) return finish('refused', { reason: allowed.reason });
    const prepared = prepareProviderInput(snapshot);
    if (prepared.kind === 'clarification') return finish('clarification', { question: prepared.question });
    if (prepared.kind === 'refused') return finish('refused', { reason: prepared.reason });
    const input = prepared.input;
    const toolResults: DelegationToolResult[] = [];

    while (true) {
      guard();
      const inputSize = bytes({ input, toolResults });
      const reservation = inputSize + limits.outputBytes;
      if (summary.calls >= limits.maxCalls || inputSize > limits.inputBytes
        || summary.reservedBytes + reservation > limits.budgetBytes) {
        return finish('limit', { reason: CLOSED_MESSAGES.limit });
      }
      // Reserve the whole bounded response before every call, including retries/tools.
      summary.reservedBytes += reservation;
      summary.inputBytes += inputSize;
      summary.calls += 1;
      emit('provider-call');
      let raw: unknown;
      try {
        raw = await awaitReply(() => options.provider.complete(
          structuredClone(input), structuredClone(toolResults),
          { signal: controller.signal, maxOutputBytes: limits.outputBytes },
        ));
      } catch (error) {
        if (error instanceof Interrupted) throw error;
        guard();
        return finish('unavailable', { reason: CLOSED_MESSAGES.unavailable });
      }
      guard();
      assertDelegationJson(raw, Number.MAX_SAFE_INTEGER);
      const outputSize = bytes(raw);
      summary.outputBytes += outputSize;
      if (outputSize > limits.outputBytes) return finish('limit', { reason: CLOSED_MESSAGES.limit });
      const reply = parseProviderReply(raw);
      validateReplyForContract(reply, input);
      guard();
      if (reply.kind === 'program-proposal') return finish('proposed', { proposal: reply });
      if (reply.kind === 'message') return finish('message', { message: reply.text });
      if (reply.kind === 'clarification') return finish('clarification', { question: reply.question });
      if (reply.kind === 'refusal') return finish('refused', { reason: reply.reason });

      if (summary.tools >= limits.maxTools) return finish('limit', { reason: CLOSED_MESSAGES.limit });
      guard();
      // executeDelegationTool owns the exact allowlist and validates schema, units,
      // activity and limits. An arbitrary name is never logged or executed.
      const toolResult = executeDelegationTool(reply, snapshot.activityId);
      guard();
      summary.tools += 1;
      toolResults.push(toolResult);
      emit('tool-executed', { tool: toolResult.name as 'simulate_program' | 'convert_measure' });
    }
  } catch (error) {
    if (error instanceof Interrupted) return finish(error.status, { reason: CLOSED_MESSAGES[error.status] });
    return finish('invalid', { reason: CLOSED_MESSAGES.invalid });
  }
}
