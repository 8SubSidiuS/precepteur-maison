import type {
  DelegationBinding,
  DelegationToolResult,
  ProgramProposal,
  ProviderInput,
} from '@/engines/delegation/types';

/** An injected test adapter, never constructed by the public HTTP endpoint. */
export interface DelegationProvider {
  complete(
    input: ProviderInput,
    toolResults: readonly DelegationToolResult[],
    options: { signal: AbortSignal; maxOutputBytes: number },
  ): Promise<unknown>;
}

export interface DelegationLimits {
  maxCalls: number;
  maxTools: number;
  timeoutMs: number;
  inputBytes: number;
  outputBytes: number;
  /** Conservative volume reservation, not a monetary or token budget. */
  budgetBytes: number;
}

export type DelegationStatus =
  | 'proposed' | 'message' | 'clarification' | 'refused'
  | 'stopped' | 'stale' | 'timeout' | 'unavailable' | 'invalid' | 'limit';

export interface DelegationSummary {
  calls: number;
  tools: number;
  inputBytes: number;
  outputBytes: number;
  reservedBytes: number;
  durationMs: number;
}

export interface DelegationResult {
  status: DelegationStatus;
  /** Remains local: never passed to the provider or minimal events. */
  binding: DelegationBinding;
  summary: DelegationSummary;
  proposal?: ProgramProposal;
  message?: string;
  question?: string;
  reason?: string;
}

/** This event deliberately has no text, identity, project or version field. */
export interface DelegationEvent {
  event: 'started' | 'provider-call' | 'tool-executed' | 'finished';
  calls: number;
  tools: number;
  durationMs: number;
  tool?: 'simulate_program' | 'convert_measure';
  status?: DelegationStatus;
}

export interface DelegationRunOptions {
  provider: DelegationProvider;
  getCurrentBinding: () => DelegationBinding | null;
  signal?: AbortSignal;
  /** Tests may lower limits; no caller can raise the application ceilings. */
  limits?: Partial<DelegationLimits>;
  onEvent?: (event: DelegationEvent) => void;
}
