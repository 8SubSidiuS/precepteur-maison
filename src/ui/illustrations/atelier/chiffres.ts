/**
 * Chiffres tracés (pour les objets qui en portent : règle, tableau, mètre, fraction) : des CHEMINS, jamais du texte (R11). Promus dans le
 * kit depuis `objets/shapes.tsx` (rangement d'intégration, 2026-10-21) : un tableau, une règle ou un mètre entier tiennent en UN élément.
 */

import { f } from './geometrie';

/** Chiffres 0 à 9 tracés d'un trait, dans une boîte de 6 × 10 (jamais du texte : R11). */
const DIGITS: Record<string, string> = {
  '0': 'M3 0.8 C0.9 0.8 0.7 3 0.7 5 S0.9 9.2 3 9.2 5.3 7 5.3 5 5.1 0.8 3 0.8 Z',
  '1': 'M1.2 2.6 L3.6 0.8 V9.2',
  '2': 'M0.9 2.8 C1.2 1.3 2.3 0.8 3.2 0.8 C4.8 0.8 5.4 2.1 5 3.4 C4.5 5.2 1.8 7 0.9 9.2 H5.5',
  '3': 'M0.9 1.8 C1.5 1 2.5 0.8 3.3 0.8 C4.9 0.8 5.3 2.9 3.7 4.2 C3.3 4.5 2.7 4.7 2.3 4.7 C4.3 4.7 5.6 5.7 5.3 7.3 C5 9 2.3 9.9 0.8 8.5',
  '4': 'M4.2 9.2 V0.8 L0.6 6.4 H5.6',
  '5': 'M5.1 0.8 H1.5 L1.1 4.5 C2.6 3.8 4.5 4 5.1 5.5 C5.7 7.1 4.8 9 3.1 9.2 C2 9.3 1.2 9 0.7 8.4',
  '6': 'M4.8 1.2 C2.4 0.6 0.9 3 0.8 5.6 C0.7 8 1.6 9.2 3 9.2 C4.6 9.2 5.4 7.8 5.1 6.4 C4.8 5 3.2 4.6 1.9 5.2 C1.4 5.5 1 5.9 0.8 6.4',
  '7': 'M0.8 0.8 H5.4 L2.5 9.2',
  '8': 'M3 0.8 C1.4 0.8 1.1 2.7 2.3 3.6 C3.3 4.4 4.7 4.2 5 2.9 C5.2 1.6 4.2 0.8 3 0.8 Z M2.3 4.4 C0.4 5.4 0.5 9.2 3 9.2 C5.6 9.2 5.7 5.6 3.8 4.4',
  '9': 'M5.2 3.6 C5 2 4 0.8 3 0.8 C1.6 0.8 0.7 2 0.9 3.4 C1.1 5 2.4 5.6 3.6 5.2 C4.4 5 5 4.4 5.2 3.6 C5.4 5.6 5 9.2 2.6 9.2 C2 9.2 1.4 9 1 8.6',
};

/** Déplace (`dx`, `dy`) et met à l'échelle `s` un tracé en coordonnées absolues (M, L, C, S, H, V, Z) : plusieurs chiffres tiennent dans UN seul élément. */
function transforme(d: string, dx: number, dy: number, s: number): string {
  let commande = '';
  let rang = 0;
  const sortie: string[] = [];
  for (const jeton of d.match(/[A-Za-z]|-?\d*\.?\d+/g) ?? []) {
    if (/[A-Za-z]/.test(jeton)) {
      commande = jeton;
      rang = 0;
      sortie.push(jeton);
      continue;
    }
    const n = Number(jeton);
    const abscisse = commande === 'H' || (commande !== 'V' && rang % 2 === 0);
    sortie.push(f(abscisse ? n * s + dx : n * s + dy));
    rang += 1;
  }
  return sortie.join(' ');
}

/** Le tracé d'une suite de chiffres, un seul chemin (chaque chiffre occupe 7,4 de large). À composer avec `place` ou à poser par `Digits`. */
export function tracesChiffres(text: string): string {
  return [...text].map((ch, i) => (DIGITS[ch] ? transforme(DIGITS[ch], i * 7.4, 0, 1) : '')).join(' ');
}

/**
 * Des chiffres posés chacun où l'on veut — `[texte, x, y, échelle]`, (x, y) = haut à gauche du premier chiffre — fondus dans UN seul
 * chemin : un tableau, une règle ou un mètre entier tiennent en un élément (budget). Jamais de texte, jamais une valeur porteuse (R11).
 */
export function tracesChiffresPlaces(items: ReadonlyArray<readonly [string, number, number, number?]>): string {
  return items
    .map(([text, x, y, s = 1]) => [...text].map((ch, i) => (DIGITS[ch] ? transforme(DIGITS[ch], x + i * 7.4 * s, y, s) : '')).join(' '))
    .join(' ');
}
