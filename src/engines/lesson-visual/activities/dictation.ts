type Edit = { from?: string; to?: string };
function tokens(text: string) {
  return (
    text
      .normalize('NFC')
      .replace(/[’‘]/g, "'")
      .match(/[\p{L}\p{M}\p{N}]+|[^\s]/gu) ?? []
  );
}
function edits(actual: string[], expected: string[]): Edit[] {
  // Prefer aligning a misspelt accent or capital with the same word.
  const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const foldedActual = actual.map(fold),
    foldedExpected = expected.map(fold);
  const substitution = (i: number, j: number) =>
    actual[i] === expected[j] ? 0 : foldedActual[i] === foldedExpected[j] ? 0.5 : 1;
  const costs = Array.from({ length: actual.length + 1 }, (_, i) =>
    Array.from({ length: expected.length + 1 }, (_, j) => i + j)
  );
  for (let i = 1; i <= actual.length; i++)
    for (let j = 1; j <= expected.length; j++) {
      costs[i][j] = Math.min(
        costs[i - 1][j] + 1,
        costs[i][j - 1] + 1,
        costs[i - 1][j - 1] + substitution(i - 1, j - 1)
      );
    }
  const result: Edit[] = [];
  let i = actual.length,
    j = expected.length;
  while (i || j) {
    if (i && j && costs[i][j] === costs[i - 1][j - 1] + substitution(i - 1, j - 1)) {
      const from = actual[--i],
        to = expected[--j];
      if (from !== to) result.push({ from, to });
    } else if (j && costs[i][j] === costs[i][j - 1] + 1) result.push({ to: expected[--j] });
    else result.push({ from: actual[--i] });
  }
  return result.reverse();
}
export function dictationFeedback(text: string, accepted: string[]) {
  const actual = tokens(text);
  return accepted
    .map((s) => edits(actual, tokens(s)))
    .reduce((best, current) => (current.length < best.length ? current : best));
}
const ordinals = [
  'premier',
  'deuxième',
  'troisième',
  'quatrième',
  'cinquième',
  'sixième',
  'septième',
  'huitième',
  'neuvième',
  'dixième',
  'onzième',
  'douzième',
  'treizième',
  'quatorzième',
  'quinzième',
  'seizième',
  'dix-septième',
  'dix-huitième',
  'dix-neuvième',
  'vingtième',
  'vingt et unième',
];
const roman = 'I II III IV V VI VII VIII IX X XI XII XIII XIV XV XVI XVII XVIII XIX XX XXI'.split(' ');
export function spokenLine(line: { text: string; language: string; spoken_text?: string }) {
  if (line.spoken_text) return line.spoken_text;
  if (line.language !== 'fr-FR') return line.text;
  return line.text
    .replace(/\b(av|apr)\.\s*J\.\s*[-–‑]?\s*C\./gi, (_, p: string) =>
      p.toLowerCase() === 'av' ? 'avant Jésus-Christ' : 'après Jésus-Christ'
    )
    .replace(/\b([IVX]+)(?:er|ᵉʳ|e|ᵉ|ème)(?!\p{L})/gu, (s, n: string) => ordinals[roman.indexOf(n)] ?? s);
}
