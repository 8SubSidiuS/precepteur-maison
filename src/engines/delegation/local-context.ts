/**
 * Local project source, never a server-authoritative project version.
 *
 * Future callers must confirm flush -> createVersion -> capture. Fingerprinting
 * (and any server permission verification) happens OUTSIDE an IDB transaction;
 * assertLocalSource is synchronous for the transaction's final compare-and-set.
 * This module neither authorizes a provider call nor activates P4-B.
 */
import type { Program, Scene } from '@/engines/programming/types';
import { validateProgram, validateScene } from '@/engines/programming/validation';

type DeepReadonly<T> = T extends readonly (infer Item)[] ? readonly DeepReadonly<Item>[]
  : T extends object ? { readonly [Key in keyof T]: DeepReadonly<T[Key]> } : T;

/** Structural subset: other project/profile fields are never read or copied. */
export interface LocalSourceRecord {
  readonly ownerId: string;
  readonly id: string;
  readonly currentVersionId: string;
  readonly revision: number;
  readonly activityId: string;
  readonly contentVersion: string;
  readonly draft: { readonly program: Program | null; readonly scene: Scene | null };
}

export interface LocalSourceSnapshot {
  readonly format: 'precepteur-p4-local-source';
  readonly version: 1;
  readonly binding: {
    readonly ownerId: string;
    readonly projectId: string;
    readonly versionId: string;
    readonly revision: number;
    readonly requestId: string;
  };
  readonly activityId: string;
  readonly contentVersion: string;
  readonly program: DeepReadonly<Program>;
  readonly scene: DeepReadonly<Scene>;
}

export class LocalSourceError extends Error {
  constructor(readonly code: 'invalid-source' | 'stale-source' | 'fingerprint-unavailable') {
    super(code === 'stale-source'
      ? 'Le projet ou sa source locale a changé. Prépare une nouvelle demande.'
      : code === 'fingerprint-unavailable'
        ? 'L’empreinte locale ne peut pas être calculée sur cet appareil.'
        : 'La source locale doit contenir un programme, une scène et un lien valides.');
    this.name = 'LocalSourceError';
  }
}

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
const MAX_BYTES = 131_072;
const MAX_NODES = 12_000;
const MAX_DEPTH = 20;
const forbidden = new Set(['__proto__', 'prototype', 'constructor']);
const invalid = (): never => { throw new LocalSourceError('invalid-source'); };

function object(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    && [Object.prototype, null].includes(Object.getPrototypeOf(value));
}

/** Read selected data descriptors, without running getters or toJSON methods. */
function own(value: unknown, key: string): unknown {
  if (!object(value)) return invalid();
  const descriptor = Object.getOwnPropertyDescriptor(value, key);
  if (!descriptor || !descriptor.enumerable || !('value' in descriptor)) return invalid();
  return descriptor.value;
}

function identifier(value: unknown): string {
  if (typeof value !== 'string' || !value.trim() || value.length > 160 || /[\u0000-\u001f]/.test(value)) return invalid();
  return value; // Preserve spelling; identifiers are never trimmed or coerced.
}

/** Bounded JSON clone, before passing nested data to programming validators. */
function inertClone(value: unknown): Json {
  let nodes = 0;
  let textUnits = 0;
  const boundText = (text: string) => { if ((textUnits += text.length) > MAX_BYTES) return invalid(); };
  const ancestors = new Set<object>();
  function visit(item: unknown, depth: number): Json {
    if (++nodes > MAX_NODES || depth > MAX_DEPTH) return invalid();
    if (typeof item === 'string') { boundText(item); return item; }
    if (item === null || typeof item === 'boolean') return item;
    if (typeof item === 'number') return Number.isFinite(item) ? item : invalid();
    if ((!Array.isArray(item) && !object(item)) || ancestors.has(item as object)) return invalid();
    const container = item as object;
    const keys = Reflect.ownKeys(container);
    if (keys.length > MAX_NODES) return invalid();
    ancestors.add(container);
    try {
      if (Array.isArray(item)) {
        if (Object.getPrototypeOf(item) !== Array.prototype || item.length > MAX_NODES
          || keys.length !== item.length + 1) return invalid();
        const result: Json[] = [];
        for (let index = 0; index < item.length; index++) {
          const descriptor = Object.getOwnPropertyDescriptor(item, String(index));
          if (!descriptor || !descriptor.enumerable || !('value' in descriptor)) return invalid();
          result.push(visit(descriptor.value, depth + 1));
        }
        return result;
      }
      const result: Record<string, Json> = {};
      for (const key of keys) {
        if (typeof key !== 'string' || forbidden.has(key)) return invalid();
        boundText(key);
        const descriptor = Object.getOwnPropertyDescriptor(container, key)!;
        if (!descriptor.enumerable || !('value' in descriptor)) return invalid();
        result[key] = visit(descriptor.value, depth + 1);
      }
      return result;
    } finally { ancestors.delete(container); }
  }
  const result = visit(value, 0);
  if (new TextEncoder().encode(canonical(result)).byteLength > MAX_BYTES) return invalid();
  return result;
}

/** Code-unit key order, exact arrays/strings/numbers; no locale or text folding. */
function canonical(value: Json): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${canonical(value[key])}`).join(',')}}`;
  }
  // Keep -0 distinct from 0, rather than silently merging local numeric values.
  return typeof value === 'number' && Object.is(value, -0) ? '-0' : JSON.stringify(value);
}

function freeze<T extends object>(value: T): T {
  for (const child of Object.values(value)) if (child !== null && typeof child === 'object') freeze(child);
  return Object.freeze(value);
}

function strictKeys(value: unknown, keys: readonly string[]): void {
  if (!object(value) || Object.keys(value).length !== keys.length || keys.some(key => !Object.hasOwn(value, key))) return invalid();
}

function source(record: unknown, requestId: unknown): LocalSourceSnapshot {
  const revision = own(record, 'revision');
  if (typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision < 0 || Object.is(revision, -0)) return invalid();
  const draft = own(record, 'draft');
  const program = validateProgram(inertClone(own(draft, 'program')));
  const scene = validateScene(inertClone(own(draft, 'scene')));
  if (!program.valid || !scene.valid) return invalid();
  return freeze({
    format: 'precepteur-p4-local-source', version: 1,
    binding: {
      ownerId: identifier(own(record, 'ownerId')), projectId: identifier(own(record, 'id')),
      versionId: identifier(own(record, 'currentVersionId')), revision, requestId: identifier(requestId),
    },
    activityId: identifier(own(record, 'activityId')), contentVersion: identifier(own(record, 'contentVersion')),
    program: program.value, scene: scene.value,
  } as const);
}

function checkedSnapshot(snapshot: LocalSourceSnapshot): LocalSourceSnapshot {
  const copy = inertClone(snapshot);
  strictKeys(copy, ['format', 'version', 'binding', 'activityId', 'contentVersion', 'program', 'scene']);
  if (own(copy, 'format') !== 'precepteur-p4-local-source' || own(copy, 'version') !== 1) return invalid();
  const binding = own(copy, 'binding');
  strictKeys(binding, ['ownerId', 'projectId', 'versionId', 'revision', 'requestId']);
  return source({
    ownerId: own(binding, 'ownerId'), id: own(binding, 'projectId'), currentVersionId: own(binding, 'versionId'),
    revision: own(binding, 'revision'), activityId: own(copy, 'activityId'), contentVersion: own(copy, 'contentVersion'),
    draft: { program: own(copy, 'program'), scene: own(copy, 'scene') },
  }, own(binding, 'requestId'));
}

/** Capture only after a confirmed flush and new version. Does not do either IO. */
export function captureLocalSource(record: LocalSourceRecord, requestId: string): LocalSourceSnapshot {
  return source(record, requestId);
}

/**
 * Domain-separated SHA-256, using browser WebCrypto, outside any IDB transaction.
 * The digest may be bound by a future server permission as bindingSha256. It
 * proves neither ownership/authentication nor a server-known project revision.
 * The snapshot envelope stays local; only a separately chosen projection may
 * reach a provider. This does not enforce activity policy, grants or billing.
 */
export async function fingerprintLocalSource(snapshot: LocalSourceSnapshot): Promise<string> {
  const copy = checkedSnapshot(snapshot); // Capture before the first await.
  const bytes = new TextEncoder().encode(canonical(copy as unknown as Json));
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) throw new LocalSourceError('fingerprint-unavailable');
  try {
    const hash = await subtle.digest('SHA-256', bytes);
    if (hash.byteLength !== 32) throw new LocalSourceError('fingerprint-unavailable');
    return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
  } catch { throw new LocalSourceError('fingerprint-unavailable'); }
}

/**
 * Synchronous final guard INSIDE the future repository mutation. The caller
 * must already have verified the permission and its digest against this exact
 * snapshot outside IDB. No digest/network await belongs in this guard.
 * Request ID is local correlation, not a field the project record can attest.
 * Active-profile/unmount/revocation/deadline checks remain caller responsibilities.
 */
export function assertLocalSource(record: LocalSourceRecord, snapshot: LocalSourceSnapshot): void {
  const expected = checkedSnapshot(snapshot);
  const current = source(record, expected.binding.requestId);
  if (canonical(current as unknown as Json) !== canonical(expected as unknown as Json)) {
    throw new LocalSourceError('stale-source');
  }
}
