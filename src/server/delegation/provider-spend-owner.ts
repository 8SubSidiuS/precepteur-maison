/** Private financial ownership only. No parent grant, producer, key, network or financial reset. */
import { createHash, randomUUID } from 'node:crypto';
import { constants, type Stats } from 'node:fs';
import { lstat, open, realpath, unlink, type FileHandle } from 'node:fs/promises';
import path from 'node:path';
import type { AuthSafetyStore } from '../agent/auth-safety';
import { captureAuthorizedJson } from '@/engines/delegation/projection-json';
import { createFileSpendLedger, SpendLedgerError, type SpendSnapshot } from './spend-ledger';

export const PROVIDER_SPEND_MARKER = 'provider-spend-established.json';
export const PROVIDER_SPEND_DIRECTORY = 'provider-spend';
export const PROVIDER_SPEND_OWNER_LOCK = '.provider-spend-owner.lock';
const MAX_MARKER_BYTES = 1024, MAX_MONEY = 1_000_000_000_000;
const roots = new Set<string>();
const ownerReaders = new WeakMap<object, () => ProviderSpendOwnerView>();
declare const ownerBrand: unique symbol;
declare const reservationBrand: unique symbol;
export interface ProviderSpendReservation { readonly [reservationBrand]: true }
export interface ProviderSpendOwnerView {
  readonly installationId: string; readonly ledgerScopeId: string; readonly installationBudgetScopeSha256: string; readonly budgetUsdMicros: number;
}
export interface ProviderSpendOwner {
  readonly [ownerBrand]: true;
  reserve(raw: unknown): Promise<ProviderSpendReservation>;
  readReservation(raw: unknown): Readonly<{ requestId: string; reservedUsdMicros: number }>;
  settle(raw: unknown, known: unknown): Promise<SpendSnapshot>;
  snapshot(): Promise<SpendSnapshot>;
  close(): Promise<void>;
}
export interface ProviderSpendOwnerOptions {
  /** Fixed private installation state root from server composition, never from a run/config/HTTP body.
   * Changing this root requires operator investigation, never automatic establishment. */
  installationDirectory: string; authStore: AuthSafetyStore; budgetUsdMicros?: number;
}
export class ProviderSpendOwnerError extends Error {
  constructor(readonly code: 'disabled' | 'invalid-input' | 'installation' | 'already-open' | 'closed' | 'storage'
    | 'unsafe-storage' | 'not-established' | 'already-established' | 'corrupt' | 'scope' | 'locked' | 'reservation') {
    super(`Provider financial owner refused: ${code}.`); this.name = 'ProviderSpendOwnerError';
  }
}
function fail(code: ProviderSpendOwnerError['code']): never { throw new ProviderSpendOwnerError(code); }
const errno = (error: unknown, code: string) => (error as NodeJS.ErrnoException)?.code === code;
const money = (value: unknown, zero = false): value is number => typeof value === 'number'
  && Number.isSafeInteger(value) && value >= (zero ? 0 : 1) && value <= MAX_MONEY;
const id = (value: unknown): value is string => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,120}$/.test(value);
function fields(raw: unknown, names: string[]): Record<string, unknown> {
  let copy: unknown; try { copy = captureAuthorizedJson(raw); } catch { return fail('invalid-input'); }
  if (!copy || typeof copy !== 'object' || Array.isArray(copy) || Object.keys(copy).length !== names.length
    || !names.every(name => Object.hasOwn(copy, name))) return fail('invalid-input');
  return copy as Record<string, unknown>;
}
const fatal = (error: unknown) => error instanceof ProviderSpendOwnerError
  ? ['storage', 'unsafe-storage', 'corrupt', 'scope', 'locked', 'installation'].includes(error.code)
  : error instanceof SpendLedgerError && ['storage', 'unsafe-storage', 'corrupt', 'scope-mismatch', 'locked', 'not-initialized'].includes(error.code);
function sameInode(a: Stats, b: Stats) { return a.dev === b.dev && a.ino === b.ino; }
function privateFile(info: Stats) { return info.isFile() && info.nlink === 1 && (info.mode & 0o777) === 0o600
  && (!process.getuid || info.uid === process.getuid()); }

/** Nominal live instance metadata only; does not attest current disk balance or authorize emission. */
export function readProviderSpendOwner(raw: unknown): ProviderSpendOwnerView {
  const reader = raw && typeof raw === 'object' ? ownerReaders.get(raw) : undefined;
  if (!reader) return fail('installation'); return reader();
}
async function openOwner(options: ProviderSpendOwnerOptions, establish: boolean): Promise<ProviderSpendOwner> {
  const budget = options.budgetUsdMicros ?? 0;
  // Must precede even the real ledger factory, AuthSafety/financial IO and all future producer effects.
  if (budget === 0) return fail('disabled');
  if (!money(budget) || typeof options.installationDirectory !== 'string' || !options.installationDirectory.trim()) return fail('invalid-input');
  const root = path.resolve(options.installationDirectory), store = options.authStore;
  const readInstallation = store.childRunInstallation, createLedger = createFileSpendLedger;
  if (roots.has(root)) return fail('already-open'); roots.add(root);
  const marker = path.join(root, PROVIDER_SPEND_MARKER), lockPath = path.join(root, PROVIDER_SPEND_OWNER_LOCK);
  let closed = false, poisoned = false, ready = false, queue: Promise<unknown> = Promise.resolve();
  let ledger: ReturnType<typeof createFileSpendLedger> | null = null, closing: Promise<void> | null = null;
  const reservations = new WeakMap<object, { requestId: string; reservationId: string; reservedUsdMicros: number; settled: number | null }>();
  function current() { if (closed) fail('closed'); if (poisoned) fail('storage'); }
  async function syncRoot() {
    const handle = await open(root, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW);
    try { await handle.sync(); } finally { await handle.close(); }
  }
  async function privateRoot() {
    const info = await lstat(root);
    if (!info.isDirectory() || (info.mode & 0o777) !== 0o700 || (process.getuid && info.uid !== process.getuid())
      || await realpath(root) !== root) return fail('unsafe-storage');
  }
  async function fixedIdentity() {
    try { const value = await readInstallation.call(store); current();
      if (!value.established || !/^p4-[a-f0-9]{64}$/.test(value.installationId)) return fail('installation'); return value.installationId;
    } catch (error) { if (error instanceof ProviderSpendOwnerError) throw error; return fail('installation'); }
  }
  async function locked<T>(work: (ambiguous: () => void, certain: () => void) => Promise<T>): Promise<T> {
    let lock: FileHandle | undefined, identity: Stats | undefined, keep = false;
    const text = JSON.stringify({ version: 1, nonce: randomUUID() });
    try {
      current(); await privateRoot(); current();
      try { lock = await open(lockPath, 'wx', 0o600); }
      catch (error) { if (errno(error, 'EEXIST')) return fail('locked'); throw error; }
      keep = true; await lock.writeFile(text, 'utf8'); await lock.sync(); await syncRoot(); identity = await lock.stat();
      keep = false; current(); return await work(() => { keep = true; }, () => { keep = false; });
    } catch (error) {
      if (!(error instanceof ProviderSpendOwnerError) && !(error instanceof SpendLedgerError)) { poisoned = true; keep = true; return fail('storage'); }
      if (fatal(error) || (ready && error instanceof ProviderSpendOwnerError && error.code === 'not-established')) {
        poisoned = true; if (lock) keep = true;
      }
      throw error;
    } finally {
      try {
        await lock?.close();
        if (lock && !keep) {
          const present = await lstat(lockPath);
          if (!identity || !privateFile(present) || !sameInode(identity, present) || present.size !== Buffer.byteLength(text)) return fail('locked');
          const check = await open(lockPath, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
          try { const opened = await check.stat(); if (!privateFile(opened) || !sameInode(opened, identity)
            || await check.readFile('utf8') !== text) return fail('locked'); } finally { await check.close(); }
          await unlink(lockPath); await syncRoot();
        }
      } catch (error) { poisoned = true; if (error instanceof ProviderSpendOwnerError) throw error; return fail('storage'); }
    }
  }
  try {
    const installationId = await fixedIdentity();
    // Exact same versioned domain as provider-review-description; not a config/run/epoch address.
    const installationBudgetScopeSha256 = createHash('sha256').update('precepteur/p4/provider-budget-description/v1\n').update(installationId).digest('hex');
    const ledgerScopeId = `p4-child-spend-${installationBudgetScopeSha256}`;
    const view = Object.freeze({ installationId, ledgerScopeId, installationBudgetScopeSha256, budgetUsdMicros: budget });
    const expectedMarker = Buffer.from(JSON.stringify({ version: 1, installationId, ledgerScopeId, budgetUsdMicros: budget }), 'utf8');
    async function readMarker() {
      let handle: FileHandle | undefined;
      try {
        const before = await lstat(marker); if (!privateFile(before) || before.size > MAX_MARKER_BYTES) return fail('unsafe-storage');
        handle = await open(marker, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
        const opened = await handle.stat(); if (!privateFile(opened) || !sameInode(before, opened)) return fail('unsafe-storage');
        const buffer = Buffer.alloc(MAX_MARKER_BYTES + 1); let size = 0;
        while (size < buffer.length) { const read = await handle.read(buffer, size, buffer.length - size, size); if (!read.bytesRead) break; size += read.bytesRead; }
        if (size > MAX_MARKER_BYTES) return fail('corrupt');
        const bytes = buffer.subarray(0, size); let value: unknown;
        try { value = JSON.parse(bytes.toString('utf8')); } catch { return fail('corrupt'); }
        let object: Record<string, unknown>;
        try { object = fields(value, ['version', 'installationId', 'ledgerScopeId', 'budgetUsdMicros']); } catch { return fail('corrupt'); }
        if (object.version !== 1 || typeof object.installationId !== 'string' || !/^p4-[a-f0-9]{64}$/.test(object.installationId)
          || !id(object.ledgerScopeId) || !money(object.budgetUsdMicros)) return fail('corrupt');
        if (object.installationId !== installationId || object.ledgerScopeId !== ledgerScopeId || object.budgetUsdMicros !== budget) return fail('scope');
        if (!bytes.equals(expectedMarker)) return fail('corrupt');
        const after = await lstat(marker); if (!privateFile(after) || !sameInode(after, opened) || after.size !== size) return fail('unsafe-storage');
      } catch (error) { if (errno(error, 'ENOENT')) return fail('not-established'); if (errno(error, 'ELOOP')) return fail('unsafe-storage'); throw error; }
      finally { await handle?.close(); }
    }
    const ledgerDirectory = path.join(root, PROVIDER_SPEND_DIRECTORY);
    await locked(async (ambiguous, certain) => {
      if (establish) {
        for (const target of [marker, ledgerDirectory]) {
          try { await lstat(target); return fail('already-established'); } catch (error) { if (!errno(error, 'ENOENT')) throw error; }
        }
        ambiguous(); const handle = await open(marker, 'wx', 0o600);
        try { await handle.writeFile(expectedMarker); await handle.sync(); } finally { await handle.close(); }
        await syncRoot(); await readMarker();
        ledger = createLedger({ directory: ledgerDirectory, runId: ledgerScopeId, budgetUsdMicros: budget });
        await ledger.initialize(); await ledger.snapshot(); await readMarker(); certain();
      } else {
        await readMarker();
        ledger = createLedger({ directory: ledgerDirectory, runId: ledgerScopeId, budgetUsdMicros: budget });
        await ledger.snapshot();
      }
    });
    if (await fixedIdentity() !== installationId) return fail('installation'); ready = true;
    // AuthSafety read completes before owner -> ledger locks; no nested AuthQueue.
    // One private owner/process, no idle file lock. Caller awaits finance outside
    // the family lifecycle. Already engaged FS is not cancelled/rolled back by close.
    function serial<T>(work: () => Promise<T>): Promise<T> {
      const task = queue.then(async () => { current(); if (!ready) fail('storage');
        if (await fixedIdentity() !== installationId) return fail('installation'); current();
        return locked(async () => { await readMarker(); current(); return work(); });
      });
      const guarded = task.catch(error => { if (fatal(error) || (error instanceof ProviderSpendOwnerError && error.code === 'not-established')) poisoned = true; throw error; });
      queue = guarded.catch(() => undefined); return guarded;
    }
    function currentLedger() { current(); const value = ledger; if (!value) return fail('storage'); return value; }
    function reservation(raw: unknown) {
      current(); const value = raw && typeof raw === 'object' ? reservations.get(raw) : undefined;
      if (!value) return fail('reservation'); return value;
    }
    const owner = Object.freeze({
      async reserve(raw: unknown): Promise<ProviderSpendReservation> {
        const input = fields(raw, ['requestId', 'reserveUsdMicros']);
        if (!id(input.requestId) || !money(input.reserveUsdMicros)) return fail('invalid-input');
        const requestId = input.requestId, reserveUsdMicros = input.reserveUsdMicros;
        const result = await serial(async () => { current(); const value = await currentLedger().reserve({ requestId, reserveUsdMicros }); current(); return value; });
        current(); const handle = Object.freeze({}); reservations.set(handle, { requestId, reservationId: result.reservationId, reservedUsdMicros: result.reservedUsdMicros, settled: null });
        return handle as ProviderSpendReservation;
      },
      readReservation(raw: unknown) { const value = reservation(raw); if (value.settled !== null) return fail('reservation');
        return Object.freeze({ requestId: value.requestId, reservedUsdMicros: value.reservedUsdMicros }); },
      async settle(raw: unknown, known: unknown): Promise<SpendSnapshot> {
        const value = reservation(raw), input = fields(known, ['actualUsdMicros']);
        if (!money(input.actualUsdMicros, true)) return fail('invalid-input'); const actualUsdMicros = input.actualUsdMicros;
        const result = await serial(async () => { current(); const snapshot = await currentLedger().settle(value.reservationId, { actualUsdMicros }); current(); value.settled = actualUsdMicros; return snapshot; });
        current(); return captureAuthorizedJson(result);
      },
      async snapshot(): Promise<SpendSnapshot> { const result = await serial(async () => { const snapshot = await currentLedger().snapshot(); current(); return snapshot; });
        current(); return captureAuthorizedJson(result); },
      close(): Promise<void> { if (!closing) { closed = true; ready = false; closing = queue.then(() => { roots.delete(root); }); } return closing; },
    });
    ownerReaders.set(owner, () => { current(); if (!ready) return fail('storage'); return view; });
    return owner as ProviderSpendOwner;
  } catch (error) { closed = true; roots.delete(root); throw error; }
}

/** Default and only automatic path: existing marker and existing ledger are mandatory. */
export function createProviderSpendOwner(options: ProviderSpendOwnerOptions): Promise<ProviderSpendOwner> { return openOwner(options, false); }
/** Explicit server maintenance only; never a request option, parent/session grant or recovery path. */
export function establishProviderSpendOwner(options: ProviderSpendOwnerOptions): Promise<ProviderSpendOwner> { return openOwner(options, true); }
