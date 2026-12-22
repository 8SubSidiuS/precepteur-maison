/**
 * Server-only foundation, not mounted by any route. No provider or gate switch.
 * Resolvers MUST read authenticated server state under the future lifecycle guard;
 * passing a request body, browser PIN or declared role to them is not authentication.
 */
import { createHash, createPublicKey, verify } from 'node:crypto';

export const CHILD_AUTHORITY_FRESHNESS_MS = 5_000;
export const CHILD_APPROVAL_MAX_MS = 15 * 60_000;
export const CHILD_CLAIM_MAX_MS = 10_000;

export type ChildAuthorizationCode = 'invalid-input' | 'unauthorized' | 'authority-expired' | 'scope' | 'invalid-permit';
export class ChildAuthorizationError extends Error {
  constructor(readonly code: ChildAuthorizationCode) {
    super(`Child delegation refused: ${code}.`);
    this.name = 'ChildAuthorizationError';
  }
}
const fail = (code: ChildAuthorizationCode): never => { throw new ChildAuthorizationError(code); };

/** Strict metadata only: rejects accessors, prototypes, symbols and unknown keys. */
export function childMetadata(raw: unknown, keys: readonly string[]): Record<string, unknown> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)
    || ![Object.prototype, null].includes(Object.getPrototypeOf(raw))
    || Object.getOwnPropertySymbols(raw).length) return fail('invalid-input');
  const fields = Object.getOwnPropertyDescriptors(raw);
  if (Object.keys(fields).length !== keys.length || keys.some(key => !Object.hasOwn(fields, key))
    || Object.values(fields).some(field => !('value' in field))) return fail('invalid-input');
  return Object.fromEntries(keys.map(key => [key, fields[key].value]));
}
export function childOpaqueId(raw: unknown): raw is string {
  return typeof raw === 'string' && /^[a-zA-Z0-9_-]{1,120}$/.test(raw);
}
export function childDigest(raw: unknown): raw is string {
  return typeof raw === 'string' && /^[a-f0-9]{64}$/.test(raw);
}
export function childTime(raw: unknown): raw is number {
  return typeof raw === 'number' && Number.isSafeInteger(raw) && raw >= 0;
}
const deviceId = (raw: unknown): raw is string => typeof raw === 'string' && /^app-[a-f0-9]{10}$/.test(raw);
const childKey = (raw: unknown): raw is string => typeof raw === 'string' && /^[a-z0-9-]{1,40}$/.test(raw);
function childKeys(raw: unknown): string[] | null {
  if (!Array.isArray(raw) || Object.getPrototypeOf(raw) !== Array.prototype || raw.length > 13
    || Object.getOwnPropertySymbols(raw).length) return null;
  const fields = Object.getOwnPropertyDescriptors(raw);
  if (Object.keys(fields).length !== raw.length + 1) return null;
  const values: string[] = [];
  for (let i = 0; i < raw.length; i++) {
    const field = fields[String(i)];
    if (!field || !('value' in field) || !childKey(field.value)) return null;
    values.push(field.value);
  }
  return new Set(values).size === values.length ? values : null;
}

export interface ChildRunBinding {
  readonly activityId: string;
  readonly projectionSha256: string;
  /** Digest of the exact confirmed LOCAL snapshot, not a server-attested IDB revision. */
  readonly bindingSha256: string;
  readonly manifestSha256: string;
}
export function parseChildRunBinding(raw: unknown): ChildRunBinding {
  const value = childMetadata(raw, ['activityId', 'projectionSha256', 'bindingSha256', 'manifestSha256']);
  if (!childOpaqueId(value.activityId) || !childDigest(value.projectionSha256)
    || !childDigest(value.bindingSha256) || !childDigest(value.manifestSha256)) return fail('invalid-input');
  return Object.freeze({ activityId: value.activityId, projectionSha256: value.projectionSha256,
    bindingSha256: value.bindingSha256, manifestSha256: value.manifestSha256 });
}

export interface ChildServerPrincipal {
  installationId: string; familyEpoch: string; deviceId: string; role: 'child';
  /** Resolver has already intersected current device keys with known family recipients. */
  childKeys: string[]; expiresAtMs: number;
}
export interface ParentServerPrincipal {
  installationId: string; familyEpoch: string; deviceId: string; role: 'parent';
  /** Opaque hash/reference to a current SERVER parent session, never its cookie. */
  authorityId: string; expiresAtMs: number;
}
interface ProofBase {
  readonly installationId: string; readonly familyEpoch: string; readonly deviceId: string;
  readonly verifiedAtMs: number; readonly expiresAtMs: number;
}
declare const childBrand: unique symbol;
declare const parentBrand: unique symbol;
export interface ChildAuthority extends ProofBase { readonly kind: 'child'; readonly childKey: string; readonly [childBrand]: true }
export interface ParentAuthority extends ProofBase { readonly kind: 'parent'; readonly authorityId: string; readonly [parentBrand]: true }
export type ChildRunActor = ChildAuthority | ParentAuthority;
export interface ChildRunActors { readonly child: ChildAuthority; readonly parent: ParentAuthority }
type Proof = Omit<ChildAuthority, typeof childBrand> | Omit<ParentAuthority, typeof parentBrand>;
const issued = new WeakMap<object, Proof>();

function common(value: Record<string, unknown>, now: number) {
  if (!childOpaqueId(value.installationId) || !childDigest(value.familyEpoch) || !deviceId(value.deviceId)
    || !childTime(value.expiresAtMs) || value.expiresAtMs <= now) return fail('unauthorized');
  return { installationId: value.installationId, familyEpoch: value.familyEpoch,
    deviceId: value.deviceId, expiresAtMs: value.expiresAtMs, verifiedAtMs: now };
}

/** Injection seam for future server auth helpers and synthetic CI tests, not for HTTP JSON. */
export function createChildAuthorizationBridge<C, P>(options: {
  resolveChild(context: C): Promise<ChildServerPrincipal | null>;
  resolveParent(context: P): Promise<ParentServerPrincipal | null>;
  now?: () => number;
}) {
  const resolveChild = options.resolveChild.bind(options), resolveParent = options.resolveParent.bind(options);
  const clock = options.now ?? Date.now;
  const now = () => { const value = clock(); if (!childTime(value)) return fail('unauthorized'); return value; };
  return {
    async child(context: C, requestedChildKey: string): Promise<ChildAuthority> {
      if (!childKey(requestedChildKey)) return fail('invalid-input');
      let raw: ChildServerPrincipal | null;
      try { raw = await resolveChild(context); } catch { return fail('unauthorized'); }
      if (!raw) return fail('unauthorized');
      const value = childMetadata(raw, ['installationId', 'familyEpoch', 'deviceId', 'role', 'childKeys', 'expiresAtMs']);
      const keys = childKeys(value.childKeys);
      if (value.role !== 'child' || !keys || !keys.includes(requestedChildKey)) return fail('unauthorized');
      const proof = Object.freeze({ ...common(value, now()), kind: 'child' as const, childKey: requestedChildKey });
      issued.set(proof, proof); return proof as ChildAuthority;
    },
    async parent(context: P): Promise<ParentAuthority> {
      let raw: ParentServerPrincipal | null;
      try { raw = await resolveParent(context); } catch { return fail('unauthorized'); }
      if (!raw) return fail('unauthorized');
      const value = childMetadata(raw, ['installationId', 'familyEpoch', 'deviceId', 'role', 'authorityId', 'expiresAtMs']);
      if (value.role !== 'parent' || !childDigest(value.authorityId)) return fail('unauthorized');
      const proof = Object.freeze({ ...common(value, now()), kind: 'parent' as const, authorityId: value.authorityId });
      issued.set(proof, proof); return proof as ParentAuthority;
    },
  };
}

export function readChildRunActor(raw: ChildRunActor, now: number): ChildRunActor {
  const proof = raw && typeof raw === 'object' ? issued.get(raw) : undefined;
  if (!proof || !childTime(now)) return fail('unauthorized');
  if (now < proof.verifiedAtMs || now >= proof.expiresAtMs
    || now - proof.verifiedAtMs > CHILD_AUTHORITY_FRESHNESS_MS) return fail('authority-expired');
  return proof as ChildRunActor;
}
export function readChildRunActors(raw: ChildRunActors, now: number): ChildRunActors {
  const pair = childMetadata(raw, ['child', 'parent']);
  const child = readChildRunActor(pair.child as ChildAuthority, now);
  const parent = readChildRunActor(pair.parent as ParentAuthority, now);
  if (child.kind !== 'child' || parent.kind !== 'parent' || child.installationId !== parent.installationId
    || child.familyEpoch !== parent.familyEpoch) return fail('scope');
  return { child, parent };
}

export interface ChildClaimPayload extends ChildRunBinding {
  readonly version: 1; readonly claimId: string; readonly runId: string;
  readonly installationId: string; readonly familyEpoch: string; readonly bootId: string;
  readonly deviceId: string; readonly childKey: string; readonly parentAuthorityId: string;
  readonly proposalSha256: string; readonly issuedAtMs: number; readonly expiresAtMs: number; readonly keyId: string;
}
export interface ChildApplicationPermit { readonly payload: ChildClaimPayload; readonly signature: string }
export interface ChildClaimTrust {
  readonly installationId: string; readonly familyEpoch: string; readonly bootId: string;
  readonly keyId: string; readonly publicKeySpki: string;
}
const payloadKeys = ['version', 'claimId', 'runId', 'installationId', 'familyEpoch', 'bootId', 'deviceId', 'childKey',
  'parentAuthorityId', 'activityId', 'projectionSha256', 'bindingSha256', 'manifestSha256', 'proposalSha256', 'issuedAtMs', 'expiresAtMs', 'keyId'] as const;

/** Fixed key order is part of the signature contract; no caller-defined toJSON is run. */
export function parseChildClaimPayload(raw: unknown): ChildClaimPayload {
  const v = childMetadata(raw, payloadKeys);
  if (v.version !== 1 || !childOpaqueId(v.claimId) || !childOpaqueId(v.runId) || !childOpaqueId(v.installationId)
    || !childDigest(v.familyEpoch) || !childDigest(v.bootId) || !deviceId(v.deviceId) || !childKey(v.childKey)
    || !childDigest(v.parentAuthorityId) || !childOpaqueId(v.activityId) || !childDigest(v.projectionSha256)
    || !childDigest(v.bindingSha256) || !childDigest(v.manifestSha256) || !childDigest(v.proposalSha256)
    || !childDigest(v.keyId) || !childTime(v.issuedAtMs) || !childTime(v.expiresAtMs)
    || v.expiresAtMs <= v.issuedAtMs || v.expiresAtMs - v.issuedAtMs > CHILD_CLAIM_MAX_MS) return fail('invalid-permit');
  return Object.freeze(v) as unknown as ChildClaimPayload;
}

/**
 * Verify OUTSIDE the future IDB transaction against fresh, trusted server boot/key
 * context, never a public key taken from the permit itself. This verifies the
 * consumed authorization point, not a local commit or absence of later revocation.
 * Caller MUST compare returned run/device/child/binding/projection/proposal/manifest
 * to its own expected snapshot before the local CAS. Browser verification needs
 * a separate browser-compatible implementation; this module uses node:crypto.
 */
export function verifyChildApplicationPermit(raw: unknown, trusted: ChildClaimTrust, now: number): ChildClaimPayload {
  try {
    const v = childMetadata(raw, ['payload', 'signature']);
    const payload = parseChildClaimPayload(v.payload);
    const context = childMetadata(trusted, ['installationId', 'familyEpoch', 'bootId', 'keyId', 'publicKeySpki']);
    if (!childTime(now) || now < payload.issuedAtMs || now >= payload.expiresAtMs
      || payload.installationId !== context.installationId || payload.familyEpoch !== context.familyEpoch
      || payload.bootId !== context.bootId || payload.keyId !== context.keyId
      || typeof context.publicKeySpki !== 'string' || !/^[A-Za-z0-9_-]{1,160}$/.test(context.publicKeySpki)
      || typeof v.signature !== 'string' || !/^[A-Za-z0-9_-]{86}$/.test(v.signature)) return fail('invalid-permit');
    const der = Buffer.from(context.publicKeySpki, 'base64url');
    if (der.toString('base64url') !== context.publicKeySpki
      || createHash('sha256').update(der).digest('hex') !== context.keyId) return fail('invalid-permit');
    const key = createPublicKey({ key: der, format: 'der', type: 'spki' });
    const signature = Buffer.from(v.signature, 'base64url');
    if (key.asymmetricKeyType !== 'ed25519' || signature.length !== 64
      || signature.toString('base64url') !== v.signature
      || !verify(null, Buffer.from(JSON.stringify(payload)), key, signature)) return fail('invalid-permit');
    return payload;
  } catch { return fail('invalid-permit'); }
}
