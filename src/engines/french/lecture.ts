/**
 * Repères de lecture locaux, tirés de prononciations Lexique alignées hors ligne.
 * Un masque ne garde que les repères communs à toutes les prononciations alignées d'un mot.
 * Pas d'analyse grammaticale approximative, pas de règle « consonne finale = muette ».
 * Attribution, licence et protocole de génération : data/NOTICE-Lexique.md.
 */
import lexicon from './data/lexique-lecture.json';
import { normalizedOffsets } from './normalisation';

export type LetterGroupFamily = 'tous' | 'voyelles' | 'consonnes' | 'nasales';
export interface ReadingMark {
  /** Indices UTF-16 dans le texte ORIGINAL, y compris quand ses accents sont décomposés. */
  start: number;
  end: number;
  kind: 'groupe' | 'muette';
  family?: Exclude<LetterGroupFamily, 'tous'>;
}

const dictionary: Readonly<Record<string, string>> = lexicon.entries;
const NASALS = new Set(['an', 'am', 'en', 'em', 'on', 'om', 'in', 'im', 'ain', 'aim', 'ein', 'eim', 'un', 'um', 'yn', 'ym', 'oin']);
const CONSONANTS = new Set(['ch', 'ph', 'gn', 'th', 'qu', 'gu', 'ge', 'ill', 'bb', 'cc', 'dd', 'ff', 'gg', 'll', 'mm', 'nn', 'pp', 'rr', 'ss', 'tt', 'zz']);
const LETTER_RUN = /\p{L}[\p{L}\p{M}]*/gu;

export function readingMarks(text: string): ReadingMark[] {
  const result: ReadingMark[] = [];
  const runs = [...text.matchAll(LETTER_RUN)];
  const excluded = [...text.matchAll(/\S+/gu)].filter((token) => /(?:[a-z][a-z0-9+.-]*:\/\/|www\.|@)/iu.test(token[0]));
  let excludedIndex = 0;
  runs.forEach((match, index) => {
    while (excluded[excludedIndex] && excluded[excludedIndex].index + excluded[excludedIndex][0].length <= match.index) excludedIndex++;
    const blocked = excluded[excludedIndex];
    if (blocked && match.index >= blocked.index && match.index < blocked.index + blocked[0].length) return;
    const raw = match[0];
    const { normalized, offsets } = normalizedOffsets(raw);
    const word = normalized.toLowerCase();
    // Ne pas lire un sigle ou une casse mêlée comme un mot commun du lexique.
    if (normalized.length !== word.length || (normalized !== word && normalized !== word[0]?.toUpperCase() + word.slice(1))) return;
    // Ne pas analyser des fragments d'un nom composé, d'un lien, d'un identifiant ou d'une forme avec tiret.
    const before = text[match.index - 1] ?? '';
    const after = text[match.index + raw.length] ?? '';
    if (/[\p{L}\p{N}_/@.\-‐‑]/u.test(before) || /[\p{L}\p{N}_/@\-‐‑]/u.test(after)) return;
    const mask = word === 'qu' && /['’]/u.test(after) ? '12' : Object.hasOwn(dictionary, word) ? dictionary[word] : undefined;
    if (!mask) return;
    const next = runs[index + 1];
    const between = next ? text.slice(match.index + raw.length, next.index) : '';
    // Vowel/h/y : une liaison, un enchaînement ou une dénasalisation est possible.
    // En l'absence de modèle de liaison, ne pas déclarer muette une terminaison susceptible de se prononcer.
    const liaisonPossible = next && /^[\s«»“”"‘’(),]+$/u.test(between) && /^[aàâäeéèêëiîïoôöuùûüœhy]/iu.test(next[0]);
    const finalConsonants = /[bcdfghjklmnpqrstvwxz]+$/u.exec(word)?.index ?? word.length;
    for (let at = 0; at < mask.length;) {
      const kind = mask[at];
      if (kind !== '1' && kind !== '3') { at++; continue; }
      let end = at + 1;
      while (mask[end] === (kind === '1' ? '2' : '3')) end++;
      // Les e finals atténués ne doivent pas cacher la consonne de liaison qui les suit (« petites amies »).
      const stop = kind === '3' && liaisonPossible ? Math.min(end, finalConsonants) : end;
      if (stop > at && !(kind === '1' && liaisonPossible && end === word.length && NASALS.has(word.slice(at, end)))) {
        const group = word.slice(at, stop);
        result.push({
          start: match.index + offsets[at], end: match.index + offsets[stop],
          kind: kind === '1' ? 'groupe' : 'muette',
          ...(kind === '1' ? { family: NASALS.has(group) ? 'nasales' : CONSONANTS.has(group) ? 'consonnes' : 'voyelles' } : {}),
        });
      }
      at = end;
    }
  });
  return result;
}
