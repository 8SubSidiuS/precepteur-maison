/** Texte prononcé et correspondance UTF-16 avec les caractères réellement affichés. */
export function synthesisText(source: string) {
  const parts: string[] = [];
  const starts: number[] = [];
  const ends: number[] = [];
  const appendSource = (from: number, to: number) => {
    parts.push(source.slice(from, to));
    for (let i = from; i < to; i += 1) { starts.push(i); ends.push(i + 1); }
  };
  let at = 0;
  // Même prononciation que multiplicationsEnMots, sans perdre la position du signe développé.
  for (const match of source.matchAll(/(\d)(\s*)([*×])(\s*)(?=\d)|[*_`#]/gu)) {
    appendSource(at, match.index);
    if (match[1]) {
      appendSource(match.index, match.index + 1);
      const operator = match.index + 1 + match[2].length;
      parts.push(' fois ');
      for (let i = 0; i < 6; i += 1) { starts.push(operator); ends.push(operator + 1); }
    }
    at = match.index + match[0].length;
  }
  appendSource(at, source.length);
  const text = parts.join('');
  return {
    text,
    sourceRange(start: number, length = 0) {
      if (!Number.isInteger(start) || start < 0 || start >= text.length) return null;
      const wordLength = Number.isInteger(length) && length > 0 ? length : /^\S+/u.exec(text.slice(start))?.[0].length ?? 0;
      if (!wordLength) return null;
      return { start: starts[start], end: ends[Math.min(text.length, start + wordLength) - 1] };
    },
  };
}
