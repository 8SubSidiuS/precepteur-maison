/**
 * Une liste de verbes de consigne écrite comme une alternance d'expression (`calcul(?:e|er|ez)|d[ée]duis(?:ez)?|…`) se lit en JavaScript, mot par mot, sans compiler l'expression.
 *
 * Pourquoi : la liste des verbes de tête de proposition pèse 14 Ko, et V8 la compile en Unicode insensible à la casse au premier devoir — une trentaine de millisecondes, dont presque tout
 * va aux classes `\p{L}` des regards en avant de ses alternatives à regard. Or 925 de ses 1 005 alternatives sont de simples mots (`calcul(?:e|er|ez)`) : on les développe en formes
 * (« calcule », « calculer », « calculez ») gardées dans un `Set`. Les autres (`note(?!\s*:)`, `se\s+préparer`, `exerce-toi`) commencent toutes par un mot simple suivi d'un signe qui n'est
 * pas une lettre : on les groupe par ce premier mot, et l'expression de chaque groupe (quelques alternatives) n'est construite que si le texte contient ce mot.
 *
 * La réponse est celle de l'expression `(?:liste)(?![\p{L}])` lue à la même position, ce que `devoir-decoupage-identique.test.ts` vérifie mot par mot :
 * - une alternative simple ne convient que si le mot entier (la suite de lettres) est l'une de ses formes ; `(?![\p{L}])` interdit une lettre derrière, une forme plus courte ne suffit pas ;
 * - une alternative à regard commence par un mot simple que rien, dans l'alternative, n'attend à la suite d'une lettre : elle ne convient que si ce mot est le mot entier du texte ;
 * - hors des lettres que `toLowerCase` met en minuscules comme le fait l'insensibilité à la casse d'une expression Unicode (a-z, les lettres latines accentuées, œ, æ), c'est l'expression
 *   complète, construite à ce moment-là, qui répond.
 *
 * Aucun import d'autre moteur que les outils d'expressions de `regexp-at`.
 */

import { lazily, stickyMatchAt, stickyTestAt } from './regexp-at';

export interface VerbWordList {
  /** Les alternatives que la lecture mot par mot ne sait pas classer : s'il y en a, l'expression complète répond à leur place (plus lent, jamais faux). Vide pour les listes de verbes. */
  readonly ungated: readonly string[];
  /** `(?=(?:liste)(?![\p{L}]))` lu à `index`. */
  matchesAt(text: string, index: number): boolean;
  /** La fin de la première lecture de `(?:liste)(?![\p{L}])` à `index` (le texte du verbe est `text.slice(index, fin)`), ou -1. */
  endAt(text: string, index: number): number;
}

/** Les alternatives de premier niveau d'une alternance (les `|` dans un groupe ou une classe n'en sont pas). */
export function splitAlternatives(source: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let inClass = false;
  let start = 0;
  for (let i = 0; i < source.length; i += 1) {
    const char = source[i];
    if (char === '\\') {
      i += 1;
    } else if (inClass) {
      if (char === ']') inClass = false;
    } else if (char === '[') {
      inClass = true;
    } else if (char === '(') {
      depth += 1;
    } else if (char === ')') {
      depth -= 1;
    } else if (char === '|' && depth === 0) {
      parts.push(source.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(source.slice(start));
  return parts;
}

const PLAIN_LETTER = /^[a-zàâäçéèêëîïôöùûüÿœæ]$/u;
const MOST_FORMS = 200;

/**
 * Développe le début « simple » d'une alternative (lettres, classes de lettres `[ée]`, groupes `(?:a|b)`, `?` et `{m,n}`) en formes en minuscules. `rest` est ce qui suit ce début
 * (vide si l'alternative est entièrement simple). `forms` vaut `null` quand l'alternative ne commence pas par un mot simple.
 */
function expandPlainStart(source: string): { forms: string[] | null; rest: string } {
  let at = 0;
  // Une suite d'atomes simples jusqu'à `|` ou `)` (ou la fin) ; `stopped` quand un atome n'est pas simple (`stopAt` : où).
  const readSequence = (): { forms: string[]; stopped: boolean; stopAt: number } => {
    let forms = [''];
    while (at < source.length && source[at] !== '|' && source[at] !== ')') {
      const atomStart = at;
      let atom: string[];
      const char = source[at].toLowerCase();
      if (PLAIN_LETTER.test(char)) {
        atom = [char];
        at += 1;
      } else if (source[at] === '[') {
        const close = source.indexOf(']', at);
        const inner = close < 0 ? '' : source.slice(at + 1, close).toLowerCase();
        if (inner === '' || ![...inner].every((letter) => PLAIN_LETTER.test(letter))) return { forms, stopped: true, stopAt: atomStart };
        atom = [...new Set(inner)];
        at = close + 1;
      } else if (source.startsWith('(?:', at)) {
        at += 3;
        const branches: string[] = [];
        for (;;) {
          const branch = readSequence();
          if (branch.stopped) {
            at = atomStart;
            return { forms, stopped: true, stopAt: atomStart };
          }
          branches.push(...branch.forms);
          if (source[at] === '|') {
            at += 1;
            continue;
          }
          if (source[at] === ')') {
            at += 1;
            break;
          }
          at = atomStart;
          return { forms, stopped: true, stopAt: atomStart };
        }
        atom = [...new Set(branches)];
      } else {
        return { forms, stopped: true, stopAt: atomStart };
      }
      let optional = false;
      if (source[at] === '?') {
        optional = true;
        at += 1;
      } else if (source[at] === '{') {
        const repeat = /^\{(\d+),(\d+)\}/u.exec(source.slice(at));
        if (repeat === null) return { forms, stopped: true, stopAt: atomStart };
        const min = Number(repeat[1]);
        const max = Number(repeat[2]);
        at += repeat[0].length;
        const repeated: string[] = min === 0 ? [''] : [];
        let current = [''];
        for (let count = 1; count <= max; count += 1) {
          current = current.flatMap((head) => atom.map((tail) => head + tail));
          if (count >= min) repeated.push(...current);
        }
        atom = [...new Set(repeated)];
      } else if (source[at] === '*' || source[at] === '+') {
        return { forms, stopped: true, stopAt: atomStart };
      }
      const next: string[] = [];
      for (const head of forms) {
        for (const tail of atom) next.push(head + tail);
        if (optional) next.push(head);
      }
      forms = [...new Set(next)];
      if (forms.length > MOST_FORMS) return { forms, stopped: true, stopAt: atomStart };
    }
    return { forms, stopped: false, stopAt: at };
  };
  const sequence = readSequence();
  if (!sequence.stopped) return { forms: sequence.forms, rest: '' };
  return { forms: sequence.forms.length === 1 && sequence.forms[0] === '' ? null : sequence.forms, rest: source.slice(sequence.stopAt) };
}

/**
 * Ce qui peut suivre le mot de tête d'une alternative à regard sans pouvoir consommer une lettre : un regard (`(?=`, `(?!`), un blanc, un trait d'union, une apostrophe, ou un groupe
 * qui commence ainsi. Le mot de tête est alors le mot entier du texte (la suite de lettres), jamais le début d'un mot plus long.
 */
const NEVER_A_LETTER = ['(?=', '(?!', '\\s', '-', "'", '’', "['’]", "[’']", "(?:['’]", "(?:[’']", '(?:\\s', '(?:-'];

/** Les lettres que `toLowerCase` traite comme l'insensibilité à la casse d'une expression Unicode : a-z, les lettres latines accentuées (sauf × et ÷), œ, æ. */
function isSafeLetter(code: number): boolean {
  return (code >= 97 && code <= 122) || (code >= 65 && code <= 90) || (code >= 0xc0 && code <= 0xff && code !== 0xd7 && code !== 0xf7) || code === 0x152 || code === 0x153;
}

export function compileVerbWords(source: string): VerbWordList {
  const plain = new Set<string>();
  const groups = new Map<string, string[]>();
  const ungated: string[] = [];
  for (const alternative of splitAlternatives(source)) {
    const { forms, rest } = expandPlainStart(alternative);
    if (forms !== null && rest === '') {
      forms.forEach((form) => plain.add(form));
    } else if (forms !== null && NEVER_A_LETTER.some((start) => rest.startsWith(start))) {
      for (const lead of forms) groups.set(lead, [...(groups.get(lead) ?? []), alternative]);
    } else {
      ungated.push(alternative);
    }
  }
  // L'expression complète, pour ce que les mots ne tranchent pas : une lettre rare (Unicode hors du jeu latin), un mot à la fois simple et début d'une alternative à regard.
  const whole = lazily(() => new RegExp(`(?:${source})(?![\\p{L}])`, 'iuy'));
  const groupRegexes = new Map<string, RegExp>();
  const groupRegex = (lead: string): RegExp | null => {
    const alternatives = groups.get(lead);
    if (alternatives === undefined) return null;
    let regex = groupRegexes.get(lead);
    if (regex === undefined) {
      regex = new RegExp(`(?:${alternatives.join('|')})(?![\\p{L}])`, 'iuy');
      groupRegexes.set(lead, regex);
    }
    return regex;
  };
  const ungatedRegex = lazily(() => new RegExp(`(?:${ungated.join('|')})(?![\\p{L}])`, 'iuy'));
  const anyLetter = /\p{L}/uy;

  /** La fin de la suite de lettres qui commence à `index` ; -1 quand une lettre rare s'y trouve (l'expression complète répond alors). */
  function wordEnd(text: string, index: number): number {
    let end = index;
    while (end < text.length) {
      const code = text.charCodeAt(end);
      if (isSafeLetter(code)) {
        end += 1;
        continue;
      }
      if (code < 0x80) break;
      anyLetter.lastIndex = end;
      if (anyLetter.test(text)) return -1;
      break;
    }
    return end;
  }

  return {
    ungated,
    matchesAt(text, index) {
      const end = wordEnd(text, index);
      if (end < 0) return stickyTestAt(whole(), text, index);
      if (end > index) {
        const word = text.slice(index, end).toLowerCase();
        if (plain.has(word)) return true;
        const group = groupRegex(word);
        if (group !== null && stickyTestAt(group, text, index)) return true;
      }
      return ungated.length > 0 && stickyTestAt(ungatedRegex(), text, index);
    },
    endAt(text, index) {
      const wholeEnd = (): number => {
        const match = stickyMatchAt(whole(), text, index);
        return match === null ? -1 : index + match[0].length;
      };
      const end = wordEnd(text, index);
      if (end < 0 || ungated.length > 0) return wholeEnd();
      if (end === index) return -1;
      const word = text.slice(index, end).toLowerCase();
      const group = groupRegex(word);
      // Le mot est à la fois une forme simple et le début d'une alternative à regard (« exerce » et « exerce-toi ») : laquelle vient d'abord dans la liste ? l'expression complète le dit.
      if (plain.has(word)) return group === null ? end : wholeEnd();
      if (group === null) return -1;
      const match = stickyMatchAt(group, text, index);
      return match === null ? -1 : index + match[0].length;
    },
  };
}
