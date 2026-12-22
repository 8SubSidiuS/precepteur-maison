/**
 * Browser-safe verifier for the closed P4 foundation, not an activation path.
 * The caller supplies fresh trust from its authenticated server independently
 * of the permit, plus its own expected run/context. This helper cannot establish
 * that trust's origin/freshness, local one-shot use or later server revocation.
 * Verify OUTSIDE IDB, then recheck active context and assertLocalSource/CAS
 * synchronously inside the future project mutation. A signature is not a commit.
 */
import type { ChildClaimPayload, ChildClaimTrust, ChildRunBinding } from '@/server/delegation/child-authorization';

export interface ApplicationPermitExpectations extends ChildRunBinding {
  readonly runId: string;
  readonly deviceId: string;
  readonly childKey: string;
  readonly parentAuthorityId: string;
  readonly proposalSha256: string;
}
export interface ApplicationPermitOptions { readonly now?: () => number }
export class ApplicationPermitError extends Error {
  constructor(readonly code: 'invalid-permit' | 'mismatch' | 'expired' | 'crypto-unavailable') {
    super(`Application permit refused: ${code}.`);
    this.name = 'ApplicationPermitError';
  }
}
const fail = (code: ApplicationPermitError['code']): never => { throw new ApplicationPermitError(code); };
const CLAIM_MAX_MS = 10_000;
// Same fixed order as parseChildClaimPayload, part of the server signature contract.
const payloadKeys = ['version', 'claimId', 'runId', 'installationId', 'familyEpoch', 'bootId', 'deviceId', 'childKey',
  'parentAuthorityId', 'activityId', 'projectionSha256', 'bindingSha256', 'manifestSha256', 'proposalSha256',
  'issuedAtMs', 'expiresAtMs', 'keyId'] as const;
const trustKeys = ['installationId', 'familyEpoch', 'bootId', 'keyId', 'publicKeySpki'] as const;
const expectedKeys = ['runId', 'deviceId', 'childKey', 'parentAuthorityId', 'activityId',
  'projectionSha256', 'bindingSha256', 'manifestSha256', 'proposalSha256'] as const;
const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const opaque = (value: unknown): value is string => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,120}$/.test(value);
const digest = (value: unknown): value is string => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const device = (value: unknown): value is string => typeof value === 'string' && /^app-[a-f0-9]{10}$/.test(value);
const child = (value: unknown): value is string => typeof value === 'string' && /^[a-z0-9-]{1,40}$/.test(value);
const time = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;

/** Only own, enumerable data descriptors. No getters, toJSON, symbols or classes. */
function metadata(raw: unknown, keys: readonly string[]): Record<string, unknown> {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)
    || ![Object.prototype, null].includes(Object.getPrototypeOf(raw))) return fail('invalid-permit');
  const own = Reflect.ownKeys(raw);
  if (own.length !== keys.length || own.some(key => typeof key !== 'string' || !keys.includes(key))) return fail('invalid-permit');
  const copy: Record<string, unknown> = Object.create(null);
  for (const key of keys) {
    const field = Object.getOwnPropertyDescriptor(raw, key);
    if (!field || !field.enumerable || !('value' in field)) return fail('invalid-permit');
    copy[key] = field.value;
  }
  return copy;
}

function parsePayload(raw: unknown): ChildClaimPayload {
  const p = metadata(raw, payloadKeys);
  if (p.version !== 1 || !opaque(p.claimId) || !opaque(p.runId) || !opaque(p.installationId)
    || !digest(p.familyEpoch) || !digest(p.bootId) || !device(p.deviceId) || !child(p.childKey)
    || !digest(p.parentAuthorityId) || !opaque(p.activityId) || !digest(p.projectionSha256)
    || !digest(p.bindingSha256) || !digest(p.manifestSha256) || !digest(p.proposalSha256)
    || !digest(p.keyId) || !time(p.issuedAtMs) || !time(p.expiresAtMs)
    || p.expiresAtMs <= p.issuedAtMs || p.expiresAtMs - p.issuedAtMs > CLAIM_MAX_MS) return fail('invalid-permit');
  return Object.freeze(p) as unknown as ChildClaimPayload;
}

function parseTrust(raw: ChildClaimTrust): ChildClaimTrust {
  const t = metadata(raw, trustKeys);
  if (!opaque(t.installationId) || !digest(t.familyEpoch) || !digest(t.bootId) || !digest(t.keyId)
    || typeof t.publicKeySpki !== 'string' || !/^[A-Za-z0-9_-]{1,160}$/.test(t.publicKeySpki)) return fail('invalid-permit');
  return Object.freeze(t) as unknown as ChildClaimTrust;
}

function parseExpected(raw: ApplicationPermitExpectations): ApplicationPermitExpectations {
  const e = metadata(raw, expectedKeys);
  if (!opaque(e.runId) || !device(e.deviceId) || !child(e.childKey) || !digest(e.parentAuthorityId)
    || !opaque(e.activityId) || !digest(e.projectionSha256) || !digest(e.bindingSha256)
    || !digest(e.manifestSha256) || !digest(e.proposalSha256)) return fail('invalid-permit');
  return Object.freeze(e) as unknown as ApplicationPermitExpectations;
}

function encode(bytes: readonly number[]): string {
  let text = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const word = (bytes[i] << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    text += alphabet[(word >>> 18) & 63] + alphabet[(word >>> 12) & 63];
    if (i + 1 < bytes.length) text += alphabet[(word >>> 6) & 63];
    if (i + 2 < bytes.length) text += alphabet[word & 63];
  }
  return text;
}

/** Canonical unpadded base64url; frozen ordinary arrays cannot be mutated later. */
function decode(raw: unknown, maxLength: number): readonly number[] {
  if (typeof raw !== 'string' || !raw.length || raw.length > maxLength
    || !/^[A-Za-z0-9_-]+$/.test(raw) || raw.length % 4 === 1) return fail('invalid-permit');
  let word = 0, bits = 0;
  const bytes: number[] = [];
  for (const character of raw) {
    word = (word << 6) | alphabet.indexOf(character); bits += 6;
    if (bits >= 8) {
      bits -= 8; bytes.push((word >>> bits) & 255); word &= (1 << bits) - 1;
    }
  }
  if (word !== 0 || encode(bytes) !== raw) return fail('invalid-permit');
  return Object.freeze(bytes);
}

function captureClock(options: ApplicationPermitOptions): () => number {
  if (options === null || typeof options !== 'object' || Array.isArray(options)
    || ![Object.prototype, null].includes(Object.getPrototypeOf(options))) return fail('invalid-permit');
  const keys = Reflect.ownKeys(options);
  if (keys.length > 1 || keys.some(key => key !== 'now')) return fail('invalid-permit');
  const field = Object.getOwnPropertyDescriptor(options, 'now');
  if (!field) return Date.now.bind(Date);
  if (!field.enumerable || !('value' in field) || typeof field.value !== 'function') return fail('invalid-permit');
  return field.value as () => number;
}

/**
 * All JSON, expectations, trust and signed bytes are captured before the first
 * await. Trust MUST be freshly obtained independently; do not take a public key
 * from the permit or a cached/self-declared context. No network/fallback is used.
 */
export async function verifyApplicationPermit(
  raw: unknown, trusted: ChildClaimTrust, expected: ApplicationPermitExpectations, options: ApplicationPermitOptions = {},
): Promise<ChildClaimPayload> {
  try {
    const envelope = metadata(raw, ['payload', 'signature']);
    const payload = parsePayload(envelope.payload), trust = parseTrust(trusted), wanted = parseExpected(expected);
    const publicBytes = decode(trust.publicKeySpki, 160), signatureBytes = decode(envelope.signature, 86);
    if (signatureBytes.length !== 64) return fail('invalid-permit');
    const signedBytes = Object.freeze(Array.from(new TextEncoder().encode(JSON.stringify(payload))));
    const clock = captureClock(options);
    let lastTime: number | undefined;
    const guard = () => {
      const current = clock();
      if (!time(current) || (lastTime !== undefined && current < lastTime)
        || current < payload.issuedAtMs || current >= payload.expiresAtMs) return fail('expired');
      lastTime = current;
    };
    guard();
    if (payload.installationId !== trust.installationId || payload.familyEpoch !== trust.familyEpoch
      || payload.bootId !== trust.bootId || payload.keyId !== trust.keyId
      || expectedKeys.some(key => payload[key] !== wanted[key])) return fail('mismatch');

    const subtle = globalThis.crypto?.subtle;
    if (!subtle || typeof subtle.digest !== 'function' || typeof subtle.importKey !== 'function'
      || typeof subtle.verify !== 'function') return fail('crypto-unavailable');
    const hash = subtle.digest.bind(subtle), importKey = subtle.importKey.bind(subtle), verify = subtle.verify.bind(subtle);
    // Private copies, also made before await. WebCrypto never receives caller-owned buffers.
    const spki = Uint8Array.from(publicBytes), signature = Uint8Array.from(signatureBytes), message = Uint8Array.from(signedBytes);
    const keyHash = await hash('SHA-256', spki);
    guard();
    if (keyHash.byteLength !== 32
      || Array.from(new Uint8Array(keyHash), byte => byte.toString(16).padStart(2, '0')).join('') !== trust.keyId) return fail('invalid-permit');
    const key = await importKey('spki', spki, { name: 'Ed25519' }, false, ['verify']);
    guard();
    const valid = await verify({ name: 'Ed25519' }, key, signature, message);
    guard();
    if (!valid) return fail('invalid-permit');
    return payload;
  } catch (error) {
    if (error instanceof ApplicationPermitError) throw error;
    // Unsupported local algorithms are a refusal, never a weaker verification path.
    if (error instanceof Error && error.name === 'NotSupportedError') return fail('crypto-unavailable');
    return fail('invalid-permit');
  }
}
