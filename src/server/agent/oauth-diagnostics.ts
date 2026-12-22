import { createHash, randomUUID } from 'node:crypto';
import { AgentError } from './storage';

type Reason = 'credentials_missing' | 'client_unknown' | 'client_secret_rejected'
  | 'client_authentication_conflict' | 'basic_authentication_invalid'
  | 'code_unknown_or_expired' | 'code_client_mismatch' | 'redirect_mismatch'
  | 'resource_mismatch' | 'pkce_verifier_invalid' | 'pkce_mismatch'
  | 'refresh_token_unknown_or_expired' | 'connector_unavailable';
/** Detailed server-only reason; the public OAuth error/status remain unchanged. */
export class OAuthDiagnosticError extends AgentError {
  constructor(code: string, readonly diagnosticReason: Reason, status = 400) { super(code, status); }
}
const protocolErrors = new Set(['invalid_request', 'invalid_client', 'invalid_grant', 'invalid_target',
  'invalid_scope', 'unsupported_grant_type', 'temporarily_unavailable']);
const fingerprint = (value: string) => value && value.length <= 256
  ? createHash('sha256').update(value).digest('hex').slice(0, 16) : undefined;

/** Fixed metadata only: never log URLs, state, codes, PKCE, secrets, tokens,
 * cookies, child names, request/response bodies or an arbitrary error message.
 */
export function oauthDiagnostics(stage: 'authorization' | 'token', request: Request) {
  const requestId = randomUUID(), started = performance.now();
  let completed = false, failure: unknown;
  let metadata: { client_ref?: string; grant_type?: string; auth_method?: string } = {};
  return {
    parameters(params: URLSearchParams) {
      let client = params.get('client_id') || '';
      if (stage === 'token') {
        const authorization = request.headers.get('authorization');
        const basic = authorization?.match(/^Basic +([A-Za-z0-9+/]+={0,2})$/i)?.[1];
        if (basic) {
          try {
            const decoded = new TextDecoder('utf-8', { fatal: true }).decode(Buffer.from(basic, 'base64'));
            const colon = decoded.indexOf(':');
            if (colon >= 0) client = decodeURIComponent(decoded.slice(0, colon).replace(/\+/g, ' '));
          } catch { /* Diagnostic decoding never participates in authentication. */ }
        }
        const grant = params.get('grant_type');
        metadata = {
          grant_type: grant === 'authorization_code' || grant === 'refresh_token' ? grant : grant ? 'other' : 'missing',
          auth_method: authorization
            ? (basic ? (params.get('client_secret') ? 'mixed' : 'client_secret_basic') : 'unsupported')
            : params.get('client_secret') ? 'client_secret_post' : 'none',
        };
      }
      metadata.client_ref = fingerprint(client);
    },
    failed(error: unknown) { failure = error; },
    complete(response: Response): Response {
      response.headers.set('X-Precepteur-Request-Id', requestId);
      if (completed) return response;
      completed = true;
      const error = failure instanceof AgentError && protocolErrors.has(failure.message)
        ? failure.message : response.ok ? undefined : response.status >= 500 ? 'server_error' : 'request_rejected';
      const record = { event: stage === 'authorization' ? 'oauth_authorization' : 'oauth_token_exchange',
        request_id: requestId, status: response.status, duration_ms: Math.max(0, Math.round(performance.now() - started)),
        ...metadata, outcome: response.ok ? 'success' : 'rejected', error_code: error,
        reason: failure instanceof OAuthDiagnosticError ? failure.diagnosticReason : undefined };
      try { console.info('[precepteur.oauth]', JSON.stringify(record)); }
      catch { /* Logging availability cannot change an authorization decision. */ }
      return response;
    },
  };
}
export type OAuthDiagnostics = ReturnType<typeof oauthDiagnostics>;
