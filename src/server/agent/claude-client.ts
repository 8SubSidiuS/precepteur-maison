import { CLAUDE_PUBLIC_CALLBACK, CLAUDE_PUBLIC_CLIENT_ID } from "@/shared/agent/claude-connection";
import { OAuthClientInformationFullSchema } from "@modelcontextprotocol/core";
import { AgentError } from "./storage";

const MAX_BYTES = 16384;
let verifiedUntil = 0;
let pending: Promise<void> | undefined;

// Only reuse explicitly fresh public metadata, for at most five minutes.
function verifiedExpiry(headers: Headers, requestedAt: number): number {
  if (headers.get("vary")?.split(",").some(field => field.trim() === "*")) return 0;
  const directives = (headers.get("cache-control") ?? "").toLowerCase().split(",").map(value => value.trim());
  if (directives.some(value => /^(no-store|no-cache|private)(?:\s*=|$)/.test(value))) return 0;
  const date = Date.parse(headers.get("date") ?? "");
  const issued = Number.isFinite(date) ? Math.min(date, requestedAt) : requestedAt;
  const age = headers.get("age") ?? "0";
  if (!/^\d+$/.test(age)) return 0;
  const ageBase = Math.min(issued, requestedAt - Number(age) * 1000);
  const shared = directives.filter(value => /^s-maxage\b/.test(value));
  const lifetime = shared.length ? shared : directives.filter(value => /^max-age\b/.test(value));
  let expiry = Date.parse(headers.get("expires") ?? "") - issued + ageBase;
  if (lifetime.length) {
    const seconds = /^(?:s-maxage|max-age)\s*=\s*(\d+|"(\d+)")$/.exec(lifetime[0]);
    if (lifetime.length !== 1 || !seconds) return 0;
    expiry = ageBase + Number(seconds[2] ?? seconds[1]) * 1000;
  }
  return Number.isFinite(expiry) ? Math.min(expiry, requestedAt + 300000) : 0;
}

/** A deliberately closed trust policy: no URL supplied by an arbitrary client
 * is ever fetched. No redirects, private addresses, credentials or callback
 * inferred from a name. Only the hosted Claude app is supported here.
 */
export async function verifyClaudeIdentity(clientId: string, redirect: string): Promise<boolean> {
  if (clientId !== CLAUDE_PUBLIC_CLIENT_ID) return false;
  if (redirect !== CLAUDE_PUBLIC_CALLBACK) throw new AgentError("Précepteur ne reconnaît pas l’adresse de retour vers Claude. Par sécurité, la connexion est refusée. Relancez-la depuis Claude.");
  if (verifiedUntil > Date.now()) return true;
  if (!pending) pending = (async () => {
    try {
      const requestedAt = Date.now();
      const response = await fetch(CLAUDE_PUBLIC_CLIENT_ID, {
        redirect: "error", cache: "no-store", signal: AbortSignal.timeout(5000), headers: { accept: "application/json" },
      });
      if (!response.ok || response.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json"
        || Number(response.headers.get("content-length")) > MAX_BYTES || !response.body) throw new Error("Metadata unavailable");
      const reader = response.body.getReader();
      const chunks: Uint8Array[] = [];
      let size = 0;
      try {
        for (;;) {
          const part = await reader.read();
          if (part.done) break;
          size += part.value.byteLength;
          if (size > MAX_BYTES) throw new Error("Metadata too large");
          chunks.push(part.value);
        }
      } finally { await reader.cancel().catch(() => undefined); reader.releaseLock(); }
      const json = new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks));
      const metadata = OAuthClientInformationFullSchema.parse(JSON.parse(json));
      if (metadata.client_id !== CLAUDE_PUBLIC_CLIENT_ID || !metadata.client_name?.trim()
        || metadata.token_endpoint_auth_method !== "none"
        || !metadata.redirect_uris.includes(CLAUDE_PUBLIC_CALLBACK)
        || !metadata.grant_types?.includes("authorization_code") || !metadata.grant_types.includes("refresh_token")
        || (metadata.response_types && !metadata.response_types.includes("code"))) throw new Error("Metadata mismatch");
      verifiedUntil = verifiedExpiry(response.headers, requestedAt);
    } catch {
      // No arbitrary remote body or network details enter the public error.
      throw new AgentError("L’identité de Claude n’a pas pu être vérifiée. Réessayez dans un instant.", 503);
    }
  })().finally(() => { pending = undefined; });
  await pending;
  return true;
}
