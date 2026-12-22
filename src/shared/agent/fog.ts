import { agentWholeExpressionBounds, isAgentWrittenAnswer, usesStrictAgentNotation } from './notation';

export interface AgentFogKeywordSpan {
  start: number;
  end: number;
}

type TableCell = { start: number; end: number };

/** Un tableau transcrit forme plusieurs lignes de même arité ; les doubles barres restent des normes. */
function tableRowCells(text: string, start: number, end: number): TableCell[] | null {
  // Les barres extérieures d’un tableau Markdown ne constituent pas deux cellules vides.
  while (start < end && /\s/u.test(text[start])) start += 1;
  while (end > start && /\s/u.test(text[end - 1])) end -= 1;
  if (text[start] === '|' && text[start + 1] !== '|' && text[end - 1] === '|' && text[end - 2] !== '|') {
    start += 1;
    end -= 1;
  }
  const cells: TableCell[] = [];
  let cellStart = start;
  for (const pipe of text.slice(start, end).matchAll(/(?<!\|)\|(?!\|)/gu)) {
    const boundary = start + pipe.index;
    cells.push({ start: cellStart, end: boundary });
    cellStart = boundary + 1;
  }
  cells.push({ start: cellStart, end });
  return cells.length >= 2 && cells.some(cell => text.slice(cell.start, cell.end).trim()) ? cells : null;
}

function wholeFogExpression(text: string, start: number, end: number): boolean {
  let offset = 0;
  const rows = text.split('\n').map(line => {
    const row = { start: offset, end: offset + line.length, cells: tableRowCells(text, offset, offset + line.length) };
    offset = row.end + 1;
    return row;
  });
  const rowIndex = rows.findIndex(row => start >= row.start && end <= row.end);
  const cells = rows[rowIndex]?.cells;
  if (cells) {
    let first = rowIndex, last = rowIndex;
    while (first > 0 && rows[first - 1].cells?.length === cells.length) first -= 1;
    while (last + 1 < rows.length && rows[last + 1].cells?.length === cells.length) last += 1;
    // L’en-tête ou une ligne complète fixe les colonnes ; les cellules encore inconnues restent vides.
    // Sans cette référence, des normes « | x | | 3 » ne deviennent pas un tableau à colonnes vides.
    const reference = rows.slice(first, last + 1).some(row => row.cells!.every(cell => text.slice(cell.start, cell.end).trim()));
    if (last > first && reference) {
      const cell = cells.find(candidate => start >= candidate.start && end <= candidate.end);
      if (cell) return !!agentWholeExpressionBounds(text.slice(cell.start, cell.end), start - cell.start, end - cell.start);
    }
  }
  return !!agentWholeExpressionBounds(text, start, end);
}

/** Repère les mots à cacher sans transformer les formules ni perdre les positions du texte original. */
export function findAgentFogKeywordSpans(text: string, keywords: string[], maths: boolean): AgentFogKeywordSpan[] {
  const normalize = (value: string, strict: boolean) => {
    const canonical = value.normalize(strict ? 'NFC' : 'NFD').replace(/[−﹣－]/gu, '-').replace(/[‘’ʼ]/gu, "'");
    return strict ? canonical : canonical.toLowerCase().replace(/\p{M}/gu, '');
  };
  const maps = new Map<boolean, { normalized: string; starts: number[]; ends: number[] }>();
  const indexed = (strict: boolean) => {
    const cached = maps.get(strict);
    if (cached) return cached;
    const value = { normalized: '', starts: [] as number[], ends: [] as number[] };
    // Une lettre et ses marques forment un seul morceau : NFC peut les composer sans décaler les indices.
    for (const match of text.matchAll(/\P{M}\p{M}*|\p{M}+/gu)) {
      const start = match.index;
      const end = start + match[0].length;
      const part = normalize(match[0], strict);
      value.normalized += part;
      for (let i = 0; i < part.length; i += 1) {
        value.starts.push(start);
        value.ends.push(end);
      }
    }
    maps.set(strict, value);
    return value;
  };
  const matches: AgentFogKeywordSpan[] = [];
  for (const keyword of new Set(keywords)) {
    for (const exact of [true, false]) {
      const escaped = normalize(keyword.trim(), exact).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/gu, '\\s+');
      if (!escaped) continue;
      const { normalized, starts, ends } = indexed(exact);
      const pattern = new RegExp(`(?<![\\p{L}\\p{M}\\p{N}])${escaped}(?![\\p{L}\\p{M}\\p{N}])`, 'gu');
      for (const match of normalized.matchAll(pattern)) {
        if (usesStrictAgentNotation(keyword, maths) && !wholeFogExpression(normalized, match.index, match.index + match[0].length)) continue;
        const span = { start: starts[match.index], end: ends[match.index + match[0].length - 1] };
        if (!exact) {
          const source = text.slice(span.start, span.end);
          // La graphie source tranche les mots tout en capitales fournis par l'agent : RACINES → racines.
          // Une formule mixte, une unité ou une lettre marquée du cours ne devient jamais de la prose.
          const writtenSource = isAgentWrittenAnswer(source);
          const writtenKeyword = !usesStrictAgentNotation(keyword, maths);
          const uppercaseWord = /^\p{Lu}{3,}$/u.test(source.normalize('NFC'));
          if (!writtenSource && !(writtenKeyword && (!usesStrictAgentNotation(source, maths) || uppercaseWord))) continue;
        }
        matches.push(span);
      }
    }
  }
  // Les mots composés priment sur leurs sous-mots, sans masquer deux fois le même morceau.
  matches.sort((a, b) => a.start - b.start || b.end - a.end);
  const spans: AgentFogKeywordSpan[] = [];
  for (const span of matches) {
    if (span.start >= (spans.at(-1)?.end ?? 0)) spans.push(span);
  }
  return spans;
}

export const FOG_BLANK = '[ ? ]';

/** Le serveur et l'écran partent des mêmes positions dans le texte de l'auteur. */
export function agentFogSegments(text: string, spans: readonly AgentFogKeywordSpan[]) {
  const segments: { text: string; keyword: boolean }[] = [];
  let cursor = 0;
  for (const { start, end } of spans) {
    if (start > cursor) segments.push({ text: text.slice(cursor, start), keyword: false });
    segments.push({ text: text.slice(start, end), keyword: true });
    cursor = end;
  }
  if (cursor < text.length || !segments.length) segments.push({ text: text.slice(cursor), keyword: false });
  return segments;
}
