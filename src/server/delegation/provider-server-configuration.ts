/** Actual private server configuration. No injectable reader, provider key, account or IO dispatch. */
import { constants, type Stats } from 'node:fs';
import { open, lstat, realpath, type FileHandle } from 'node:fs/promises';
import path from 'node:path';
import { readSyncConfig } from '@/server/sync/config';
import { serverProviderBudget } from './server-composition';
import { captureProviderReviewConfiguration, ProviderReviewDescriptionError, PROVIDER_REVIEW_CONFIGURATION_MAX_BYTES } from './provider-review-description';

export const PROVIDER_SERVER_CONFIGURATION_FILENAME = 'provider-review-configuration.json';
export class ProviderServerConfigurationError extends Error {
  constructor(readonly code: 'disabled' | 'configuration' | 'unsafe-storage' | 'storage') {
    super('La configuration privée de relecture fournisseur est indisponible.'); this.name = 'ProviderServerConfigurationError';
  }
}
function fail(code: ProviderServerConfigurationError['code']): never { throw new ProviderServerConfigurationError(code); }
const safeFile = (s: Stats) => s.isFile() && s.nlink === 1 && (s.mode & 0o777) === 0o600 && (!process.getuid || s.uid === process.getuid());
const sameFile = (a: Stats, b: Stats) => a.dev === b.dev && a.ino === b.ino && a.size === b.size;
export type ServerProviderConfiguration = ReturnType<typeof captureProviderReviewConfiguration>;

/** Caller has already passed the existing graph's zero gate BEFORE importing this module. */
export async function readServerProviderConfiguration(): Promise<ServerProviderConfiguration> {
  const gate = serverProviderBudget(); if (gate.kind === 'disabled') return fail('disabled');
  if (gate.kind !== 'configured') return fail('configuration');
  const sync = readSyncConfig(); if (!sync.enabled) return fail('configuration');
  const root = path.join(path.resolve(sync.dataDir), 'agent'), file = path.join(root, PROVIDER_SERVER_CONFIGURATION_FILENAME);
  let handle: FileHandle | undefined;
  try {
    const parent = await lstat(root);
    if (!parent.isDirectory() || (parent.mode & 0o777) !== 0o700 || (process.getuid && parent.uid !== process.getuid())
      || await realpath(root) !== root) return fail('unsafe-storage');
    const before = await lstat(file); if (!safeFile(before) || before.size > PROVIDER_REVIEW_CONFIGURATION_MAX_BYTES) return fail('unsafe-storage');
    handle = await open(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    const initial = await handle.stat(); if (!safeFile(initial) || !sameFile(before, initial)) return fail('unsafe-storage');
    const buffer = Buffer.alloc(PROVIDER_REVIEW_CONFIGURATION_MAX_BYTES + 1); let size = 0;
    while (size < buffer.length) { const part = await handle.read(buffer, size, buffer.length - size, size); if (!part.bytesRead) break; size += part.bytesRead; }
    const after = await handle.stat(), present = await lstat(file);
    if (size > PROVIDER_REVIEW_CONFIGURATION_MAX_BYTES || size !== initial.size || !safeFile(after) || !safeFile(present)
      || !sameFile(initial, after) || !sameFile(initial, present)) return fail('unsafe-storage');
    const raw: unknown = JSON.parse(buffer.subarray(0, size).toString('utf8'));
    const configuration = captureProviderReviewConfiguration(raw), current = serverProviderBudget(), next = readSyncConfig();
    if (current.kind !== 'configured' || current.budgetUsdMicros !== gate.budgetUsdMicros
      || configuration.value.installationBudgetUsdMicros !== gate.budgetUsdMicros || !next.enabled || next.code !== sync.code
      || path.resolve(next.dataDir) !== path.resolve(sync.dataDir)) return fail('configuration');
    return configuration;
  } catch (error) {
    if (error instanceof ProviderServerConfigurationError) throw error;
    if ((error as NodeJS.ErrnoException)?.code === 'ELOOP') return fail('unsafe-storage');
    if (error instanceof SyntaxError || error instanceof ProviderReviewDescriptionError) return fail('configuration');
    return fail('storage');
  } finally { await handle?.close(); }
}
