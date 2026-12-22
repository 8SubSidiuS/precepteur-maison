import { agentRequest, tokenRequest } from "@/server/agent/http";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
/** Next standalone builds request.url with its loopback listener, even behind
 * HTTPS. Restore only our configured origin and only the exact proxy tuple.
 * The app stays loopback-bound; Caddy overwrites these forwarded headers.
 * Origin, fetch-site, cookies, context and parent permissions remain checked by
 * the existing handlers. No origin supplied by a client becomes a new target.
 */
function publicAgentRequest(request: Request): Request {
  const configured = process.env.PRECEPTEUR_AGENT_ORIGIN;
  if (!configured) return request;
  let external: URL;
  try { external = new URL(configured); } catch { return request; }
  const internal = new URL(request.url);
  if (external.origin !== configured || internal.origin === external.origin) return request;
  if (!['localhost', '127.0.0.1', '0.0.0.0', '[::1]', '[::]'].includes(internal.hostname)
    || internal.port !== (process.env.PORT || '3000')
    || request.headers.get('host') !== external.host
    || request.headers.get('x-forwarded-host') !== external.host
    || request.headers.get('x-forwarded-proto') !== external.protocol.slice(0, -1)) return request;
  const init: RequestInit & { duplex?: 'half' } = {
    method: request.method, headers: request.headers, signal: request.signal, body: request.body,
  };
  if (request.body) init.duplex = 'half';
  return new Request(`${external.origin}${internal.pathname}${internal.search}`, init);
}
const handle = async (incoming: Request) => {
  const request = publicAgentRequest(incoming);
  const pathname = new URL(request.url).pathname;
  if (pathname === "/api/agent/oauth/token") return tokenRequest(request);
  const response = await agentRequest(request);
  if (pathname === "/api/agent/atelier-codex") response.headers.set('Cache-Control', 'private, no-store');
  return response;
};
export { handle as GET, handle as POST, handle as PUT, handle as DELETE };
