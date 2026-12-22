import type { ChildProcessWithoutNullStreams, SpawnOptionsWithoutStdio } from 'node:child_process';
import type { ProviderReply } from '@/engines/delegation/types';
import type { ParentPreparationReply, PARENT_PREPARATION_PROMPT_VERSION } from '@/engines/parent-preparation/contract';

export const PARENT_CLAUDE_MODEL = 'claude-opus-5-5' as const;
export type ParentClaudeStatus =
  | 'proposed' | 'message' | 'clarification' | 'refused'
  | 'stopped' | 'timeout' | 'quota' | 'unauthenticated'
  | 'subscription-required' | 'unsupported-cli' | 'unavailable' | 'invalid' | 'limit';

/** Contains no CLI diagnostics, account information, session IDs or billing details. */
export interface ParentClaudeBaseResult<TReply> {
  status: ParentClaudeStatus;
  model: typeof PARENT_CLAUDE_MODEL;
  reply?: TReply;
}
export type ParentClaudeResult = ParentClaudeBaseResult<ProviderReply>;
export interface ParentClaudePreparationResult extends ParentClaudeBaseResult<ParentPreparationReply> {
  promptVersion: typeof PARENT_PREPARATION_PROMPT_VERSION;
}

export type ParentClaudeSpawn = (
  executable: string, args: string[], options: SpawnOptionsWithoutStdio,
) => ChildProcessWithoutNullStreams;

export interface ParentClaudeRunOptions {
  signal?: AbortSignal;
  /** Injection for process-level tests. Never populated from an HTTP request. */
  spawn?: ParentClaudeSpawn;
  /** Trusted local launcher configuration; never a browser-controlled executable. */
  executable?: string;
  /** Tests may lower the total deadline; application maximum is 120 seconds. */
  timeoutMs?: number;
}
