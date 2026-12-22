/**
 * Où un dictionnaire d'imprimeur coupe un mot anglais (algorithme de Liang, celui de TeX), d'après les motifs de `hyphenation-en-us.ts`.
 *
 * Ce n'est pas le découpage en syllabes : la césure typographique coupe moins souvent (« cathe-dral », « dis-cov-er »), mais là où elle coupe, une syllabe finit presque toujours.
 * Elle apprend surtout au moteur de syllabes ce que les règles ne peuvent pas deviner : une voyelle brève ferme sa syllabe (« lim-it », « dam-age »), pas une voyelle longue (« pa-per »).
 */

import { HYPHEN_EN_US_PATTERNS } from './hyphenation-en-us';

/** Un motif : ses valeurs entre les lettres (la première avant la première lettre). */
let patterns: Map<string, number[]> | null = null;
let longest = 0;

function loadPatterns(): Map<string, number[]> {
  if (patterns) return patterns;
  const map = new Map<string, number[]>();
  for (const raw of HYPHEN_EN_US_PATTERNS.split(/\s+/u)) {
    if (raw === '') continue;
    const letters = raw.replace(/\d/gu, '');
    const values = new Array<number>(letters.length + 1).fill(0);
    let at = 0;
    for (const ch of raw) {
      if (ch >= '0' && ch <= '9') values[at] = Number(ch);
      else at += 1;
    }
    map.set(letters, values);
    if (letters.length > longest) longest = letters.length;
  }
  patterns = map;
  return map;
}

/**
 * Les rangs où la césure typographique coupe le mot : `[3, 6]` pour « dis-cov-er » (une coupe après la 3e lettre et la 6e). `left` et `right` : le nombre minimal de lettres qui
 * restent avant et après une coupe. Un mot de moins de 4 lettres ne se coupe pas.
 */
export function hyphenationPoints(word: string, left = 2, right = 2): number[] {
  const lower = word.toLowerCase();
  if (lower.length < left + right || !/^[a-z]+$/u.test(lower)) return [];
  const map = loadPatterns();
  const text = `.${lower}.`;
  const points = new Array<number>(text.length + 1).fill(0);
  for (let start = 0; start < text.length; start += 1) {
    const stop = Math.min(text.length, start + longest);
    for (let end = start + 1; end <= stop; end += 1) {
      const values = map.get(text.slice(start, end));
      if (!values) continue;
      for (let k = 0; k < values.length; k += 1) {
        if (values[k] > points[start + k]) points[start + k] = values[k];
      }
    }
  }
  const out: number[] = [];
  // Une coupe après la lettre `rank` (1 = après la première) tombe sur la position `rank + 1` du texte entouré de points.
  for (let rank = left; rank <= lower.length - right; rank += 1) {
    if (points[rank + 1] % 2 === 1) out.push(rank);
  }
  return out;
}
