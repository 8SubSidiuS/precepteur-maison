/**
 * Outils communs aux réponses libres de l'enfant (brouillard, « Inverser les rôles », Défi Flash, « Mon idée, en langue prof ») :
 * comparer sans accents ni majuscules, tolérer les fautes de frappe d'un mot attendu, lire un nombre dit en lettres ou en chiffres,
 * reconnaître une négation française ou anglaise devant un mot.
 *
 * Tout est pur et local. Aucun de ces outils ne juge une réponse : ils préparent le texte pour que le moteur du lieu la juge.
 */

/** Minuscules, sans accents, apostrophes droites, espaces simples : la forme sur laquelle toutes les comparaisons se font. */
export function foldAnswer(text: string): string {
  return text
    .toLowerCase()
    .replace(/[‘’ʼ`´]/gu, "'")
    .replace(/œ/gu, 'oe')
    .replace(/æ/gu, 'ae')
    .normalize('NFD')
    .replace(/[̀-ͯ]/gu, '')
    .replace(/\s+/gu, ' ')
    .trim();
}

/** Distance de Damerau-Levenshtein (insertion, suppression, substitution, deux lettres échangées), arrêtée dès qu'elle dépasse `max`. */
export function editDistance(a: string, b: string, max = 2): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const rows: number[][] = [];
  for (let i = 0; i <= a.length; i += 1) rows.push(new Array<number>(b.length + 1).fill(0));
  for (let i = 0; i <= a.length; i += 1) rows[i][0] = i;
  for (let j = 0; j <= b.length; j += 1) rows[0][j] = j;
  for (let i = 1; i <= a.length; i += 1) {
    let best = max + 1;
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let value = Math.min(rows[i - 1][j] + 1, rows[i][j - 1] + 1, rows[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) value = Math.min(value, rows[i - 2][j - 2] + 1);
      rows[i][j] = value;
      best = Math.min(best, value);
    }
    if (best > max) return max + 1;
  }
  return rows[a.length][b.length];
}

/** Combien de lettres d'écart on pardonne dans un mot de cette longueur : rien sous 5 lettres, une jusqu'à 10, deux au-delà. */
export function typoTolerance(length: number): number {
  if (length < 5) return 0;
  return length <= 10 ? 1 : 2;
}

/**
 * La clé de prononciation d'un mot : « métèque », « meteke » et « metèqe » se disent pareil ; « organique » et « organik », « ecclesia » et « eclesia », « usually » et « usualy » aussi.
 * Un enfant fatigué écrit comme il entend : ph = f, qu / ck / c devant a, o, u = k, c devant e, i, y = s, y = i, ch / sh = x, h muet et consonnes doublées effacés, e final muet.
 */
export function phoneticKey(word: string): string {
  return foldAnswer(word)
    .replace(/ph/gu, 'f')
    .replace(/ch|sh/gu, 'x')
    .replace(/qu|ck/gu, 'k')
    .replace(/c(?=[eiy])/gu, 's')
    .replace(/c/gu, 'k')
    .replace(/gu(?=[eiy])/gu, 'g')
    .replace(/y/gu, 'i')
    .replace(/h/gu, '')
    .replace(/(\p{L})\1+/gu, '$1')
    .replace(/(?<=\p{L}{3})e$/u, '');
}

/**
 * Corrige dans `text` les mots qui ressemblent à un mot attendu à une faute de frappe ou d'oreille près (« acropol », « ecclessia », « usualy », « dioxide », « meteke », « organik »,
 * « leau » pour « l'eau »). Le texte rendu est écrit sans accents ni majuscules, prêt à être comparé. Un mot n'est corrigé que si :
 * - il n'est pas déjà un mot attendu ;
 * - un seul mot attendu est à la distance permise, ou se prononce pareil (« ruse » et « rose » ne se confondent pas : en dessous de 5 lettres rien n'est corrigé) ;
 * - l'écart n'est pas qu'un « s » final de plus ou de moins (« check » n'est pas « checks » : c'est la réponse elle-même).
 * Un « l » ou un « d » collé à un mot attendu (« leau », « lacropole », « dair ») est l'apostrophe oubliée : il est séparé.
 * Avec `finalLetterSlip`, un mot de 4 lettres qui est un mot attendu de 5 lettres privé de sa dernière lettre (« creu » pour « creux ») est aussi corrigé : la dernière lettre
 * oubliée est la faute de frappe la plus courante, et sa seule autre lecture possible (« ceux » pour « creux ») n'en est pas une, puisqu'on ne retire que la fin du mot.
 */
export function correctTypos(text: string, expectedWords: readonly string[], options: { finalLetterSlip?: boolean } = {}): string {
  const all = [...new Set(expectedWords.map(foldAnswer).filter((w) => /^\p{L}{3,}$/u.test(w)))];
  const vocabulary = all.filter((w) => w.length >= 5);
  if (all.length === 0) return foldAnswer(text);
  const known = new Set(all);
  const keys = new Map(vocabulary.map((w) => [w, phoneticKey(w)]));

  const closest = (word: string): string | null => {
    if (known.has(word)) return word;
    if (word.length < 5) {
      if (!options.finalLetterSlip || word.length !== 4) return null;
      // « pont » n'est pas une faute pour « ponts » : un « s » de moins, c'est le singulier (même règle que pour les mots plus longs).
      const slips = vocabulary.filter((candidate) => candidate.length === 5 && candidate.startsWith(word) && candidate !== `${word}s`);
      return slips.length === 1 ? slips[0] : null;
    }
    const allowed = typoTolerance(word.length);
    const key = phoneticKey(word);
    let found: string | null = null;
    let count = 0;
    for (const candidate of vocabulary) {
      if (candidate === `${word}s` || word === `${candidate}s` || candidate === `${word}es` || word === `${candidate}es`) continue;
      const candidateKey = keys.get(candidate) ?? '';
      const close =
        (Math.abs(candidate.length - word.length) <= allowed && editDistance(word, candidate, allowed) <= allowed) ||
        key === candidateKey ||
        (key.length >= 7 && editDistance(key, candidateKey, 1) <= 1);
      if (close) {
        found = candidate;
        count += 1;
      }
    }
    return count === 1 ? found : null;
  };

  return foldAnswer(text).replace(/\p{L}{4,}/gu, (word) => {
    const direct = closest(word);
    if (direct) return direct;
    if (/^[ld]/u.test(word)) {
      const rest = closest(word.slice(1));
      if (rest) return `${word[0]} ${rest}`;
    }
    return word;
  });
}

/** Les mots-nombres que dit un enfant de 6e, de zéro à vingt. */
const NUMBER_WORDS: Record<string, number> = {
  zero: 0,
  un: 1,
  une: 1,
  deux: 2,
  trois: 3,
  quatre: 4,
  cinq: 5,
  six: 6,
  sept: 7,
  huit: 8,
  neuf: 9,
  dix: 10,
  onze: 11,
  douze: 12,
  treize: 13,
  quatorze: 14,
  quinze: 15,
  seize: 16,
  vingt: 20,
};

/**
 * Les nombres que dit l'enfant, en chiffres ou en lettres (« 1 », « une », « un seul », « deux », « 2 »), dans l'ordre, avec leur place dans le texte.
 * « seul » et « seule » juste après « un » ou « une » ne comptent pas une deuxième fois. Un décimal (« 3,5 ») est lu en entier ; les autres mots sont ignorés.
 */
export function spokenNumbers(foldedText: string): Array<{ value: number; index: number }> {
  const out: Array<{ value: number; index: number }> = [];
  let previousEnd = -10;
  for (const match of foldedText.matchAll(/\d+(?:[.,]\d+)?|\p{L}+/gu)) {
    const token = match[0];
    const index = match.index ?? 0;
    if (/^\d/u.test(token)) out.push({ value: Number(token.replace(',', '.')), index });
    else if (token in NUMBER_WORDS) out.push({ value: NUMBER_WORDS[token], index });
    else if ((token === 'seul' || token === 'seule') && index - previousEnd > 1) out.push({ value: 1, index });
    previousEnd = index + token.length;
  }
  return out;
}

const FRENCH_NEGATION_BEFORE = /(?:^|[^\p{L}\d])(?:pas|jamais|ni|sans|aucun|aucune|nullement|aucunement)(?:\s+(?:du\s+tout|vraiment))?(?:\s+(?:a|au|aux|dans|sur|en|pour|avec|de|d|du|des|le|la|les|l|un|une|matiere|besoin|d'|l'))*['\s]*$/u;
const ENGLISH_NEGATION_BEFORE = /(?:^|[^\p{L}\d])(?:not|no|never|isn't|aren't|don't|doesn't|won't|can't|without)(?:\s+(?:the|a|an|really|very|so))*\s*$/u;

/**
 * Vrai si le mot placé à `index` dans le texte (déjà passé par `foldAnswer`) est nié juste avant lui, en français (« pas du », « jamais », « sans ») ou en anglais
 * (« not usually », « never », « isn't »).
 */
export function isNegatedAt(foldedText: string, index: number): boolean {
  const prefix = foldedText.slice(Math.max(0, index - 36), index);
  return FRENCH_NEGATION_BEFORE.test(prefix) || ENGLISH_NEGATION_BEFORE.test(prefix);
}

/** Les mots de `target` (déjà passé par `foldAnswer`) présents dans le texte, avec pour chacun s'il est nié partout où il apparaît. */
export function wordOccurrences(foldedText: string, target: string): { present: boolean; affirmed: boolean } {
  const escaped = target.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
  const regex = new RegExp(`(?<![\\p{L}\\d])${escaped}(?![\\p{L}\\d])`, 'gu');
  let present = false;
  let affirmed = false;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(foldedText)) !== null) {
    present = true;
    if (!isNegatedAt(foldedText, match.index)) affirmed = true;
  }
  return { present, affirmed };
}
