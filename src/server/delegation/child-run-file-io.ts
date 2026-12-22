/** Private run-file primitives, shared by server-owned formats only. No actor, grant or JSON factory.
 * Native FS/crypto are fixed imports. Codec/header references and compatibility policy are captured
 * from the owning graph; they must never be selected from an HTTP body. This module creates no identity.
 */
import { createHash, randomUUID } from 'node:crypto';
import { constants, type Stats } from 'node:fs';
import { lstat, open, rename, unlink, type FileHandle } from 'node:fs/promises';
import path from 'node:path';
import { ChildAuthorizationError, childTime } from './child-authorization';

export type ChildRunStoreCode = 'invalid-input' | 'not-initialized' | 'already-initialized' | 'already-open'
  | 'closed' | 'locked' | 'unsafe-storage' | 'corrupt' | 'storage' | 'clock' | 'scope' | 'not-found'
  | 'state' | 'altered' | 'full';
export class ChildRunStoreError extends Error {
  constructor(readonly code: ChildRunStoreCode) {
    super(`Child run store refused: ${code}.`); this.name = 'ChildRunStoreError';
  }
}
const fail = (code: ChildRunStoreCode): never => { throw new ChildRunStoreError(code); };
const digest = (bytes: string | Buffer) => createHash('sha256').update(bytes).digest('hex');
const errno = (error: unknown, code: string) => (error as NodeJS.ErrnoException)?.code === code;
interface RunFileHeader { installationId: string; familyEpoch: string; bootId: string; keyId: string; clockMs: number }
interface RunFileState {
  ready: boolean; closed: boolean; closing: boolean; poisoned: boolean;
  current: { familyEpoch: string; bootId: string } | null;
}
// Process-local ownership is intentional; the filesystem lock is a safety refusal,
// not a claim of cross-process boot/session coherence or multi-worker support.
const activeDirectories = new Set<string>();

/** Internal composition only. `strict` preserves the existing v3 closing/clock/post-unlock rules;
 * the legacy owner supplies false. It does not select a disk format or relax a supplied parser.
 * State is shared only with that owner; a snapshot never authenticates a caller.
 */
export function createChildRunFileIo<Data extends RunFileHeader>(options: {
  directory: string; installationId: string; filename: string; lockFilename: string;
  temporaryPrefix: string; maximumBytes: number; strict: boolean;
  parse(raw: unknown): Data; readKeyId(): string; now?: () => number;
}) {
  const { directory, installationId, filename, lockFilename, temporaryPrefix, maximumBytes, strict, parse, readKeyId } = options;
  if (activeDirectories.has(directory)) return fail('already-open');
  activeDirectories.add(directory);
  const file = path.join(directory, filename), lockFile = path.join(directory, lockFilename);
  const clock = options.now ?? Date.now;
  const state: RunFileState = { ready: false, closed: false, closing: false, poisoned: false, current: null };
  let highWaterMs = 0, expectedTextDigest: string | null = null;
  let queue: Promise<unknown> = Promise.resolve();
  let postUnlockChecks: Array<() => unknown> | null = null;
  const now = () => {
    const value = clock();
    if (!childTime(value) || value < highWaterMs) return fail('clock');
    highWaterMs = value; return value;
  };
  async function syncDirectory(target = directory) {
    const handle = await open(target, constants.O_RDONLY);
    try { await handle.sync(); } finally { await handle.close(); }
  }
  async function privateDirectory() {
    let stat;
    try { stat = await lstat(directory); }
    catch (error) { if (errno(error, 'ENOENT')) return fail('not-initialized'); throw error; }
    if (!stat.isDirectory() || (stat.mode & 0o777) !== 0o700 || (process.getuid && stat.uid !== process.getuid())) return fail('unsafe-storage');
  }
  async function readStored() {
    let handle: FileHandle;
    try { handle = await open(file, constants.O_RDONLY | constants.O_NOFOLLOW); }
    catch (error) { if (errno(error, 'ENOENT')) return fail('not-initialized'); if (errno(error, 'ELOOP')) return fail('unsafe-storage'); throw error; }
    try {
      const stat = await handle.stat();
      if (!stat.isFile() || stat.nlink !== 1 || (stat.mode & 0o777) !== 0o600 || (process.getuid && stat.uid !== process.getuid())) return fail('unsafe-storage');
      if (stat.size > maximumBytes) return fail('corrupt');
      const buffer = Buffer.alloc(maximumBytes + 1); let size = 0;
      while (size < buffer.length) {
        const part = await handle.read(buffer, size, buffer.length - size, size);
        if (!part.bytesRead) break; size += part.bytesRead;
      }
      if (size > maximumBytes) return fail('corrupt');
      const text = buffer.subarray(0, size).toString('utf8');
      let raw: unknown; try { raw = JSON.parse(text); } catch { return fail('corrupt'); }
      const data = parse(raw);
      if (data.installationId !== installationId) return fail('scope');
      if (expectedTextDigest !== null && digest(text) !== expectedTextDigest) return fail('corrupt');
      if (state.ready && (!state.current || data.familyEpoch !== state.current.familyEpoch || data.bootId !== state.current.bootId || data.keyId !== readKeyId())) return fail('corrupt');
      highWaterMs = Math.max(highWaterMs, data.clockMs);
      return { data, text };
    } finally { await handle.close(); }
  }
  async function locked<T>(operation: (save: (data: Data) => Promise<void>) => Promise<T>): Promise<T> {
    const checks: Array<() => unknown> = []; postUnlockChecks = checks;
    let handle: FileHandle | undefined, identity: Stats | undefined, uncertain = false;
    const owner = JSON.stringify({ nonce: randomUUID() });
    try {
      await privateDirectory();
      try { handle = await open(lockFile, 'wx', 0o600); }
      catch (error) { if (errno(error, 'EEXIST')) return fail('locked'); throw error; }
      uncertain = true;
      await handle.writeFile(owner); await handle.sync(); await syncDirectory();
      identity = await handle.stat(); uncertain = false;
      const save = async (data: Data) => {
        if (strict && Buffer.byteLength(JSON.stringify(data)) > maximumBytes) return fail('full');
        const text = JSON.stringify(parse(data));
        if (Buffer.byteLength(text) > maximumBytes) return fail('full');
        const temporary = path.join(directory, `${temporaryPrefix}${randomUUID()}.tmp`);
        let target: FileHandle | undefined;
        uncertain = true;
        try {
          target = await open(temporary, 'wx', 0o600);
          await target.writeFile(text); await target.sync(); await target.close(); target = undefined;
          await rename(temporary, file); await syncDirectory();
          const prior = expectedTextDigest; expectedTextDigest = null;
          // Check exactly the committed bytes. Boot/reset may intentionally change context.
          const priorReady = state.ready; state.ready = false;
          try { if ((await readStored()).text !== text) return fail('storage'); }
          finally { state.ready = priorReady; expectedTextDigest = prior; }
          expectedTextDigest = digest(text);
        } finally {
          await target?.close();
          await unlink(temporary).catch(error => { if (!errno(error, 'ENOENT')) throw error; });
        }
        uncertain = false;
      };
      return await operation(save);
    } catch (error) {
      if (!(error instanceof ChildRunStoreError) && !(error instanceof ChildAuthorizationError)) { uncertain = true; state.poisoned = true; throw new ChildRunStoreError('storage'); }
      if (uncertain || (error instanceof ChildRunStoreError && (['corrupt', 'unsafe-storage', 'storage'].includes(error.code)
        || (strict && error.code === 'clock')))) state.poisoned = true;
      throw error;
    } finally {
      try {
        await handle?.close();
        if (handle && !uncertain) {
          const present = await lstat(lockFile);
          if (!identity || !present.isFile() || present.dev !== identity.dev || present.ino !== identity.ino
            || present.size !== Buffer.byteLength(owner) || (present.mode & 0o777) !== 0o600) return fail('locked');
          const check = await open(lockFile, constants.O_RDONLY | constants.O_NOFOLLOW);
          try {
            const stat = await check.stat();
            if (stat.dev !== identity.dev || stat.ino !== identity.ino || await check.readFile('utf8') !== owner) return fail('locked');
          } finally { await check.close(); }
          await unlink(lockFile); await syncDirectory();
        }
      } catch { state.poisoned = true; throw new ChildRunStoreError('storage'); }
      finally { postUnlockChecks = null; }
      if (strict && checks.length) {
        try { if (state.closed || state.closing) return fail('closed'); for (const check of checks) check(); }
        catch (error) { state.poisoned = true; throw error; }
      }
    }
  }
  function serial<T>(work: () => Promise<T>, opening = false): Promise<T> {
    const task = queue.then(async () => {
      if (state.closed || (strict && state.closing)) return fail('closed');
      if (state.poisoned) return fail('storage');
      if (!opening && !state.ready) return fail('not-initialized');
      if (opening && state.ready) return fail('already-initialized');
      return work();
    });
    queue = task.catch(() => undefined); return task;
  }
  function afterCommit<T>(work: () => T, poisonLegacy = false): T {
    try { if (strict && state.closing) return fail('closed'); const result = work(); if (strict) postUnlockChecks?.push(work); return result; }
    catch (error) { if (strict || poisonLegacy) state.poisoned = true; throw error; }
  }
  async function close(): Promise<void> {
      if (state.closed) return;
      if (strict) state.closing = true;
      const task = queue.then(() => { state.closed = true; activeDirectories.delete(directory); });
      queue = task.catch(() => undefined); await task;
  }
  return Object.freeze({ state, now, syncDirectory, readStored, locked, serial, afterCommit, close });
}
