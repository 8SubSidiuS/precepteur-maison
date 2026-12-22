/** Empreinte courte et stable d'un texte (FNV-1a), pour identifier un contenu sans dépendre d'un identifiant régénéré. */
export function contentKey(text: string): string {
  let hash = 0x811c9dc5;
  const normalized = text.trim().toLowerCase();
  for (let i = 0; i < normalized.length; i += 1) {
    hash ^= normalized.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(36);
}
