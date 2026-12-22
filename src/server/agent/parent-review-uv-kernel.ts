/** Internal UV algorithm shared by private facades. No activity/consumer grammar, proof map or public factory from JSON.
 * The facade captures/parses its own inputs and supplies its actual current-context guards.
 * Only its synchronous finish closure can seal its OWN nominal proof. This module mints none.
 */
import { generateAuthenticationOptions, verifyAuthenticationResponse,
  type AuthenticationResponseJSON, type PublicKeyCredentialRequestOptionsJSON } from '@simplewebauthn/server';
import { authTransaction } from './auth';
import { AUTH_CONTEXT_FRESHNESS_MS, AuthSafetyError } from './auth-safety';
import { runPasskeyWithinDeadline } from './passkey-deadline';

interface ReviewView {
  readonly parentAuthorityId: string; readonly origin: string; readonly rpId: string;
  readonly observedAtMs: number; readonly expiresAtMs: number;
}
interface ReviewNonce { readonly challenge: string; readonly expiresAtMs: number }
function denied(): never { throw new AuthSafetyError('fenced'); }

/** Closure-only server wiring, never actor-supplied callbacks or a verifier/transaction injection.
 * These are the facade's existing guards/primitive readers; the real credential transaction,
 * SimpleWebAuthn verifier, watchdog and counter update remain fixed imports in this kernel.
 */
export function createParentReviewUvKernel<Context, View extends ReviewView, Challenge extends ReviewNonce>(guards: {
  current(request: Request, context: Context): Promise<View>;
  challengeContext(challenge: Challenge, context: View): void;
  origin(request: Request): void;
  readContext(raw: unknown, at: number): View;
  now(): number;
  time(raw: unknown): raw is number;
  binary(raw: unknown, limit: number): Buffer;
  sha(value: Uint8Array | string): string;
}) {
  const { current, challengeContext, origin, readContext, now, time, binary, sha } = guards;
  return Object.freeze({
    async createOptions(req: Request, context: Context, challenge: Challenge): Promise<PublicKeyCredentialRequestOptionsJSON> {
      const before = await current(req, context); challengeContext(challenge, before);
      const credentials = await authTransaction(data => data.credentials.map(c => { binary(c.id, 2048); return { id: c.id }; }), { write: false });
      if (!credentials.length) denied(); await current(req, context); challengeContext(challenge, before);
      const result = await generateAuthenticationOptions({ rpID: before.rpId, userVerification: 'required',
        challenge: new Uint8Array(binary(challenge.challenge, 32)), allowCredentials: credentials,
        timeout: Math.min(90_000, challenge.expiresAtMs - now()) });
      await current(req, context); challengeContext(challenge, before);
      if (result.challenge !== challenge.challenge) denied(); return result;
    },
    async verify<Proof>(req: Request, context: Context, challenge: Challenge, response: AuthenticationResponseJSON,
      finish: (before: View, credentialIdSha256: string) => Proof): Promise<Proof> {
      const before = await current(req, context); challengeContext(challenge, before);
      let credentialIdSha256: string;
      try {
        credentialIdSha256 = await authTransaction(async data => {
          const check = () => { origin(req); readContext(context, now()); challengeContext(challenge, before);
            const expires = data.sessions[Buffer.from(before.parentAuthorityId, 'hex').toString('base64url')];
            if (!time(expires) || expires <= now() || expires < before.expiresAtMs) denied(); };
          check(); const credential = data.credentials.find(c => c.id === response.id); if (!credential) denied();
          const publicKey = binary(credential.publicKey, 4096), idBytes = binary(credential.id, 2048), counter = credential.counter;
          if (!time(counter)) denied();
          const result = await runPasskeyWithinDeadline(() => verifyAuthenticationResponse({ response, expectedChallenge: challenge.challenge,
            expectedOrigin: before.origin, expectedRPID: before.rpId, requireUserVerification: true,
            credential: { id: credential.id, publicKey: new Uint8Array(publicKey), counter } }),
          { deadlineMs: Math.min(challenge.expiresAtMs, before.observedAtMs + AUTH_CONTEXT_FRESHNESS_MS, before.expiresAtMs), now, signal: req.signal });
          if (!result.verified || !time(result.authenticationInfo.newCounter)) denied();
          check(); credential.counter = result.authenticationInfo.newCounter; return sha(idBytes);
        });
      } catch { return denied(); }
      await current(req, context); challengeContext(challenge, before);
      const enrolled = await authTransaction(data => data.credentials.some(c => sha(binary(c.id, 2048)) === credentialIdSha256), { write: false });
      await current(req, context); challengeContext(challenge, before); if (!enrolled) denied();
      // No await/Promise boundary here: the facade's synchronous closure performs its original
      // clock/expiry/scope checks and seals its private WeakMap proof before this method returns.
      return finish(before, credentialIdSha256);
    },
  });
}
