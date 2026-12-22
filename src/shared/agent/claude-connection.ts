/** Public app identity, never a credential. Private/manual clients keep their secrets. */
export const CLAUDE_PUBLIC_CLIENT_ID = "https://claude.ai/oauth/mcp-oauth-client-metadata";
export const CLAUDE_PUBLIC_CALLBACK = "https://claude.ai/api/mcp/auth_callback";

/** Check the URL constraints of Claude's hosted connector. DNS and firewall reachability are external. */
export function claudeEndpointIssue(address: string): string | undefined {
  let url: URL;
  try { url = new URL(address); } catch { return "L’adresse enregistrée pour relier Claude n’est pas valide."; }
  const host = url.hostname.replace(/\.$/, "");
  // URL normalizes alternative IPv4 spellings and compresses IPv6, including mapped IPv4.
  const mapped = /^\[::ffff:([\da-f]{1,4}):[\da-f]{1,4}\]$/.exec(host);
  const prefix = mapped ? parseInt(mapped[1], 16) : undefined;
  const [a, b] = prefix !== undefined ? [prefix >> 8, prefix & 255] : host.split(".").map(Number);
  const localV4 = (prefix !== undefined || /^\d+\.\d+\.\d+\.\d+$/.test(host)) &&
    (a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127));
  if (/(^|\.)(localhost|local|home\.arpa)$/.test(host) || localV4 ||
      host === "[::]" || host === "[::1]" || /^\[(?:f[cd][\da-f]{2}|fe[89ab][\da-f]):/.test(host))
    return "Cette adresse marche seulement sur votre appareil ou chez vous. Claude se connecte depuis Internet et ne peut pas la joindre.";
  if (url.protocol !== "https:") return "L’adresse doit commencer par https:// pour que Claude puisse joindre Précepteur.";
  if (url.port) return `Cette adresse utilise le port ${url.port}. Claude passe seulement par le port habituel des sites sécurisés (443).`;
}
