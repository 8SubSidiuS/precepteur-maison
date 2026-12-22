/** Flash v2.5 accepte les pauses SSML. Seul le serveur écrit les balises.
 * Quelques pauses par réplique suffisent. Pour les listes, employer plusieurs lignes. */
export function withVoicePauses(text: string, language: string, pauseMs?: number): string {
  const ms = pauseMs ?? (language === 'en-GB' ? 900 : 0);
  const plain = text.replace(/[<>]/gu, ' ');
  if (!ms) return plain;
  let count = 0;
  return plain.replace(/([.!?…]+[”’"»)]*)\s+(?=\S)/gu, (match, end: string, offset: number) => {
    if (count >= 4 || (end === '.' && /(?:^|\s)(?:Mr|Mrs|Ms|Dr|Prof|St|[A-Z]|e\.g|i\.e)$/u.test(plain.slice(0, offset)))) return match;
    count++;
    return end + ' <break time="' + ms / 1000 + 's" /> ';
  });
}
