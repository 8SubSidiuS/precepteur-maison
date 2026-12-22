/** Local adult evaluation only: no provider calls, child permissions or content. */
import { randomUUID } from 'node:crypto';
import { constants, type Stats } from 'node:fs';
import { lstat, mkdir, open, rename, unlink, type FileHandle } from 'node:fs/promises';
import path from 'node:path';

export const SPEND_LEDGER_FILENAME = 'ledger.json';
export const SPEND_LEDGER_LOCK_FILENAME = '.ledger.lock';
const MAX_ENTRIES = 1_000;
// Bounded records keep every cumulative integer exactly representable in JavaScript.
const MAX_AMOUNT = 1_000_000_000_000;
const MAX_FILE_BYTES = 512 * 1024;
const OPAQUE_ID = /^[a-zA-Z0-9_-]{1,120}$/;

export type SpendLedgerErrorCode =
  | 'invalid-input' | 'not-initialized' | 'already-initialized' | 'locked'
  | 'unsafe-storage' | 'corrupt' | 'scope-mismatch' | 'duplicate-request'
  | 'budget-exceeded' | 'frozen' | 'not-found' | 'settlement-conflict' | 'storage';
export class SpendLedgerError extends Error {
  constructor(readonly code: SpendLedgerErrorCode) {
    super(`Spend ledger refused: ${code}.`);
    this.name = 'SpendLedgerError';
  }
}

export interface SpendReservation {
  reservationId: string;
  requestId: string;
  reservedUsdMicros: number;
  actualUsdMicros: number | null;
}
export interface SpendSnapshot {
  runId: string;
  budgetUsdMicros: number;
  frozen: boolean;
  spentUsdMicros: number;
  reservedUsdMicros: number;
  remainingUsdMicros: number;
  reservations: SpendReservation[];
}
export interface SpendAuthorization {
  reservationId: string;
  reservedUsdMicros: number;
}
export interface FileSpendLedgerOptions {
  /** Dedicated new private directory on a local filesystem. Parent must exist. */
  directory: string;
  runId: string;
  budgetUsdMicros: number;
}
interface StoredLedger {
  version: 1;
  runId: string;
  budgetUsdMicros: number;
  frozen: boolean;
  reservations: SpendReservation[];
}

const fail = (code: SpendLedgerErrorCode): never => { throw new SpendLedgerError(code); };
const money = (value: unknown, allowZero = false): value is number => typeof value === 'number'
  && Number.isSafeInteger(value) && value >= (allowZero ? 0 : 1) && value <= MAX_AMOUNT;
const identifier = (value: unknown): value is string => typeof value === 'string' && OPAQUE_ID.test(value);
const record = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value);
const exactKeys = (value: Record<string, unknown>, expected: string[]) => {
  const keys = Object.keys(value);
  return keys.length === expected.length && expected.every(key => Object.hasOwn(value, key));
};
const errno = (error: unknown, code: string) => (error as NodeJS.ErrnoException)?.code === code;

function validateStored(value: unknown): StoredLedger {
  if (!record(value) || !exactKeys(value, ['version', 'runId', 'budgetUsdMicros', 'frozen', 'reservations'])
    || value.version !== 1 || !identifier(value.runId) || !money(value.budgetUsdMicros)
    || typeof value.frozen !== 'boolean' || !Array.isArray(value.reservations) || value.reservations.length > MAX_ENTRIES) return fail('corrupt');
  const requestIds = new Set<string>(), reservationIds = new Set<string>();
  let exposure = 0, overReservation = false;
  for (const item of value.reservations) {
    if (!record(item) || !exactKeys(item, ['reservationId', 'requestId', 'reservedUsdMicros', 'actualUsdMicros'])
      || !identifier(item.reservationId) || !identifier(item.requestId) || !money(item.reservedUsdMicros)
      || !(item.actualUsdMicros === null || money(item.actualUsdMicros, true))
      || requestIds.has(item.requestId) || reservationIds.has(item.reservationId)) return fail('corrupt');
    requestIds.add(item.requestId); reservationIds.add(item.reservationId);
    exposure += item.actualUsdMicros ?? item.reservedUsdMicros;
    overReservation ||= item.actualUsdMicros !== null && item.actualUsdMicros > item.reservedUsdMicros;
  }
  if ((overReservation || exposure > value.budgetUsdMicros) && !value.frozen) return fail('corrupt');
  return value as unknown as StoredLedger;
}

function snapshotOf(data: StoredLedger): SpendSnapshot {
  const spentUsdMicros = data.reservations.reduce((sum, item) => sum + (item.actualUsdMicros ?? 0), 0);
  const reservedUsdMicros = data.reservations.reduce((sum, item) => sum + (item.actualUsdMicros === null ? item.reservedUsdMicros : 0), 0);
  return {
    runId: data.runId, budgetUsdMicros: data.budgetUsdMicros, frozen: data.frozen,
    spentUsdMicros, reservedUsdMicros,
    remainingUsdMicros: Math.max(0, data.budgetUsdMicros - spentUsdMicros - reservedUsdMicros),
    reservations: data.reservations.map(item => ({ ...item })),
  };
}

/**
 * One reserve success grants one physical attempt. Never recover authorization from a snapshot.
 * Unknown usage/abort needs no settlement: the full reservation remains held indefinitely.
 * Existing locks are never expired, stolen or recovered automatically, even after a crash.
 * Any uncertain write keeps its lock; recovery requires explicit operator investigation.
 */
export function createFileSpendLedger(options: FileSpendLedgerOptions) {
  if (!identifier(options.runId) || !money(options.budgetUsdMicros)
    || typeof options.directory !== 'string' || !options.directory.trim()) return fail('invalid-input');
  const directory = path.resolve(options.directory);
  const runId = options.runId, budgetUsdMicros = options.budgetUsdMicros;
  const file = path.join(directory, SPEND_LEDGER_FILENAME);
  const lockFile = path.join(directory, SPEND_LEDGER_LOCK_FILENAME);

  async function privateDirectory() {
    let info;
    try { info = await lstat(directory); }
    catch (error) { if (errno(error, 'ENOENT')) return fail('not-initialized'); throw error; }
    if (!info.isDirectory() || (info.mode & 0o777) !== 0o700
      || (process.getuid && info.uid !== process.getuid())) return fail('unsafe-storage');
  }
  async function syncDirectory(target = directory) {
    const handle = await open(target, constants.O_RDONLY);
    try { await handle.sync(); } finally { await handle.close(); }
  }
  async function readStored(): Promise<{ data: StoredLedger; text: string }> {
    let handle: FileHandle;
    try { handle = await open(file, constants.O_RDONLY | constants.O_NOFOLLOW); }
    catch (error) {
      if (errno(error, 'ENOENT')) return fail('not-initialized');
      if (errno(error, 'ELOOP')) return fail('unsafe-storage');
      throw error;
    }
    try {
      const info = await handle.stat();
      if (!info.isFile() || info.nlink !== 1 || (info.mode & 0o777) !== 0o600
        || (process.getuid && info.uid !== process.getuid())) return fail('unsafe-storage');
      if (info.size > MAX_FILE_BYTES) return fail('corrupt');
      const buffer = Buffer.alloc(MAX_FILE_BYTES + 1);
      let size = 0;
      while (size < buffer.length) {
        const read = await handle.read(buffer, size, buffer.length - size, size);
        if (read.bytesRead === 0) break;
        size += read.bytesRead;
      }
      if (size > MAX_FILE_BYTES) return fail('corrupt');
      const text = buffer.subarray(0, size).toString('utf8');
      let parsed: unknown;
      try { parsed = JSON.parse(text); } catch { return fail('corrupt'); }
      const data = validateStored(parsed);
      if (data.runId !== runId || data.budgetUsdMicros !== budgetUsdMicros) return fail('scope-mismatch');
      return { data, text };
    } finally { await handle.close(); }
  }

  async function exclusive<T>(operation: (save: (data: StoredLedger) => Promise<void>) => Promise<T>): Promise<T> {
    let lock: FileHandle | undefined;
    let identity: Stats | undefined;
    let keepLock = false;
    const owner = JSON.stringify({ version: 1, nonce: randomUUID(), pid: process.pid });
    try {
      await privateDirectory();
      try { lock = await open(lockFile, 'wx', 0o600); }
      catch (error) { if (errno(error, 'EEXIST')) return fail('locked'); throw error; }
      // A partial lock is deliberately ambiguous, so never remove it after an I/O error.
      keepLock = true;
      await lock.writeFile(owner, 'utf8');
      await lock.sync();
      // Persist the lock directory entry before even observing a settlement.
      await syncDirectory();
      identity = await lock.stat();
      keepLock = false;

      const save = async (data: StoredLedger) => {
        const text = JSON.stringify(validateStored(data));
        if (Buffer.byteLength(text) > MAX_FILE_BYTES) return fail('budget-exceeded');
        const temporary = path.join(directory, `.ledger-${randomUUID()}.tmp`);
        let temporaryHandle: FileHandle | undefined;
        keepLock = true;
        try {
          temporaryHandle = await open(temporary, 'wx', 0o600);
          await temporaryHandle.writeFile(text, 'utf8');
          await temporaryHandle.sync();
          await temporaryHandle.close(); temporaryHandle = undefined;
          await rename(temporary, file);
          await syncDirectory();
          if ((await readStored()).text !== text) return fail('storage');
        } finally {
          await temporaryHandle?.close();
          await unlink(temporary).catch(error => { if (!errno(error, 'ENOENT')) throw error; });
        }
        keepLock = false;
      };
      return await operation(save);
    } catch (error) {
      if (error instanceof SpendLedgerError) throw error;
      throw new SpendLedgerError('storage');
    } finally {
      try {
        await lock?.close();
        if (lock && !keepLock) {
          // Verify ownership on success AND refusal. Never unlink a replaced/ambiguous lock.
          const present = await lstat(lockFile);
          if (!identity || !present.isFile() || present.dev !== identity.dev || present.ino !== identity.ino
            || present.size !== Buffer.byteLength(owner) || (present.mode & 0o777) !== 0o600) return fail('locked');
          const current = await open(lockFile, constants.O_RDONLY | constants.O_NOFOLLOW);
          try {
            const opened = await current.stat();
            if (opened.dev !== identity.dev || opened.ino !== identity.ino || await current.readFile('utf8') !== owner) return fail('locked');
          } finally { await current.close(); }
          await unlink(lockFile);
        }
      } catch (error) {
        if (error instanceof SpendLedgerError) throw error;
        throw new SpendLedgerError('storage');
      }
    }
  }

  return {
    /** Explicit creation only. An existing directory is never reused or reset by initialize. */
    async initialize(): Promise<SpendSnapshot> {
      try {
        await mkdir(directory, { mode: 0o700 });
        await syncDirectory(path.dirname(directory));
      }
      catch (error) {
        if (errno(error, 'EEXIST')) return fail('already-initialized');
        throw new SpendLedgerError('storage');
      }
      return exclusive(async save => {
        const data: StoredLedger = { version: 1, runId, budgetUsdMicros, frozen: false, reservations: [] };
        await save(data);
        return snapshotOf(data);
      });
    },
    async reserve(input: { requestId: string; reserveUsdMicros: number }): Promise<SpendAuthorization> {
      if (!identifier(input.requestId) || !money(input.reserveUsdMicros)) return fail('invalid-input');
      const requestId = input.requestId, reserveUsdMicros = input.reserveUsdMicros;
      return exclusive(async save => {
        const { data } = await readStored();
        if (data.frozen) return fail('frozen');
        if (data.reservations.some(item => item.requestId === requestId)) return fail('duplicate-request');
        if (data.reservations.length >= MAX_ENTRIES || reserveUsdMicros > snapshotOf(data).remainingUsdMicros) return fail('budget-exceeded');
        const reservation: SpendReservation = { reservationId: randomUUID(), requestId, reservedUsdMicros: reserveUsdMicros, actualUsdMicros: null };
        data.reservations.push(reservation);
        await save(data);
        return { reservationId: reservation.reservationId, reservedUsdMicros: reserveUsdMicros };
      });
    },
    async settle(reservationId: string, input: { actualUsdMicros: number }): Promise<SpendSnapshot> {
      if (!identifier(reservationId) || !money(input.actualUsdMicros, true)) return fail('invalid-input');
      const actualUsdMicros = input.actualUsdMicros;
      return exclusive(async save => {
        const { data } = await readStored();
        const item = data.reservations.find(entry => entry.reservationId === reservationId);
        if (!item) return fail('not-found');
        if (item.actualUsdMicros !== null) {
          if (item.actualUsdMicros !== actualUsdMicros) return fail('settlement-conflict');
          return snapshotOf(data);
        }
        item.actualUsdMicros = actualUsdMicros;
        if (actualUsdMicros > item.reservedUsdMicros) data.frozen = true;
        await save(data);
        return snapshotOf(data);
      });
    },
    async snapshot(): Promise<SpendSnapshot> {
      return exclusive(async () => snapshotOf((await readStored()).data));
    },
  };
}
