/** Positions NFC vers la chaîne d'origine : l'affichage conserve aussi les accents décomposés. */
export function normalizedOffsets(raw: string): { normalized: string; offsets: number[] } {
  let normalized = '';
  const offsets = [0];
  for (const match of raw.matchAll(/\P{M}\p{M}*/gu)) {
    const cluster = match[0].normalize('NFC');
    normalized += cluster;
    for (let i = 0; i < cluster.length; i++) offsets.push(match.index + match[0].length);
  }
  return { normalized, offsets };
}
