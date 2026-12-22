export const MAX_AGENT_REQUEST_BYTES = 256 * 1024;
export const MAX_KNOWN_RECEIPTS = 2000;
export const MAX_KNOWN_RECEIPT_LENGTH = 180;

/** Les accusés servent à éviter des renvois. Un historique local ancien peut dépasser les limites du serveur. */
export function deliveryPollBody(child: string, receipts: Readonly<Record<string, string>>, deferred: ReadonlySet<string>): string {
  const known: string[] = [];
  const encoder = new TextEncoder();
  let bytes = encoder.encode(JSON.stringify({ child, known })).length;
  for (const key of Object.keys(receipts).reverse()) {
    if (deferred.has(key)) continue;
    const hint = receipts[key] === "kept_started" ? `${key}@kept_started` : key;
    if (hint.length > MAX_KNOWN_RECEIPT_LENGTH) continue;
    // Inclure les guillemets, les échappements JSON et la virgule entre deux entrées.
    const addedBytes = encoder.encode(JSON.stringify(hint)).length + (known.length ? 1 : 0);
    if (bytes + addedBytes > MAX_AGENT_REQUEST_BYTES) break;
    bytes += addedBytes;
    known.push(hint);
    if (known.length === MAX_KNOWN_RECEIPTS) break;
  }
  return JSON.stringify({ child, known: known.reverse() });
}
