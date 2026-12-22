/**
 * Des expressions lues à une position, et une découpe qui n'a pas besoin d'une seule expression géante.
 *
 * Les moteurs de découpage du devoir recopiaient les listes de verbes de consigne (près de 16 Ko) au fond de regards en avant, dans une vingtaine
 * d'expressions dont la plus longue comptait 130 000 signes. V8 compile chaque expression à son premier emploi, en Unicode insensible à la casse :
 * ce premier emploi coûtait près d'une seconde, payée à chaque session par le premier devoir de l'enfant et la première frappe du parent.
 * Une expression collante (`y`) lue à `index` voit le texte entier, comme un regard en avant : la liste de verbes se compile une fois (voir `action-verbs`),
 * et les grandes expressions se réduisent à un préfixe court suivi de ce test, écrit en JavaScript.
 *
 * Aucun import : ce module est une base, comme `action-verbs`.
 */

/** Construit à la première utilisation : une expression que personne n'emploie ne coûte ni analyse ni compilation. */
export function lazily<T>(build: () => T): () => T {
  let value: T | undefined;
  let built = false;
  return () => {
    if (!built) {
      value = build();
      built = true;
    }
    return value as T;
  };
}

/** L'expression collante (`y`) lue à `index`, ou `null` : `lastIndex` est posé à chaque appel, personne ne s'en sert entre deux. */
export function stickyMatchAt(regex: RegExp, text: string, index: number): RegExpExecArray | null {
  regex.lastIndex = index;
  return regex.exec(text);
}
export function stickyTestAt(regex: RegExp, text: string, index: number): boolean {
  regex.lastIndex = index;
  return regex.test(text);
}

/** L'indice qui suit le caractère (ou la paire de substitution) lu à `index` : `AdvanceStringIndex` d'une expression Unicode. */
export function nextIndex(text: string, index: number): number {
  const high = text.charCodeAt(index);
  if (high >= 0xd800 && high <= 0xdbff && index + 1 < text.length) {
    const low = text.charCodeAt(index + 1);
    if (low >= 0xdc00 && low <= 0xdfff) return index + 2;
  }
  return index + 1;
}

/** Une coupure trouvée : de `index` (début du séparateur) à `end` (début du morceau suivant). */
export interface SplitMatch {
  index: number;
  end: number;
}
/** Cherche, à partir de `from`, la première coupure d'une alternative (la plus à gauche). */
export type SplitFinder = (text: string, from: number) => SplitMatch | null;

/**
 * `text.split(expression)` pour une expression sans groupe capturant qui est l'alternance de `finders`, dans cet ordre : à chaque position, c'est la
 * première alternative qui convient qui décide (comme dans l'alternance d'origine), et la coupure la plus à gauche l'emporte. Le parcours est celui de
 * la spécification de `RegExp.prototype[@@split]` : une coupure vide au début du morceau en cours est sautée, le reste de la chaîne est le dernier morceau.
 * Chaque chercheur garde sa dernière trouvaille tant qu'elle reste devant le parcours : le coût total reste linéaire.
 */
export function splitAtMatches(text: string, finders: readonly SplitFinder[]): string[] {
  const size = text.length;
  const pieces: string[] = [];
  const searchedFrom = new Array<number>(finders.length).fill(-1);
  const found = new Array<SplitMatch | null>(finders.length).fill(null);
  let pieceStart = 0;
  let cursor = 0;
  while (cursor < size) {
    let best: SplitMatch | null = null;
    for (let k = 0; k < finders.length; k += 1) {
      const known = found[k];
      if (searchedFrom[k] < 0 || (known !== null && known.index < cursor)) {
        searchedFrom[k] = cursor;
        found[k] = finders[k](text, cursor);
      }
      const candidate = found[k];
      if (candidate !== null && (best === null || candidate.index < best.index)) best = candidate;
    }
    if (best === null || best.index >= size) break;
    if (best.end === pieceStart) {
      cursor = nextIndex(text, best.index);
      continue;
    }
    pieces.push(text.slice(pieceStart, best.index));
    pieceStart = best.end;
    cursor = pieceStart;
  }
  pieces.push(text.slice(pieceStart));
  return pieces;
}

/**
 * Un chercheur de coupures fait d'un préfixe court (sans verbe) et d'un test : `verifiedEnd` reçoit chaque occurrence du préfixe et renvoie la fin de la coupure,
 * ou -1 quand le regard en avant d'origine échouait. Après un échec la recherche reprend à `resumeAt` (par défaut, un cran après le début).
 */
export function prefixFinder(
  source: string,
  verifiedEnd: (text: string, match: RegExpExecArray) => number,
  resumeAt: (match: RegExpExecArray) => number = (match) => match.index + 1
): SplitFinder {
  const regex = lazily(() => new RegExp(source, 'giu'));
  return (text, from) => {
    const re = regex();
    re.lastIndex = from;
    for (let match = re.exec(text); match !== null; match = re.exec(text)) {
      const end = verifiedEnd(text, match);
      if (end >= 0) return { index: match.index, end };
      re.lastIndex = Math.max(resumeAt(match), nextIndex(text, match.index));
    }
    return null;
  };
}

/** Une alternative sans verbe : la recherche à partir de `from` est celle de l'expression elle-même. */
export function plainFinder(source: string): SplitFinder {
  const regex = lazily(() => new RegExp(source, 'giu'));
  return (text, from) => {
    const re = regex();
    re.lastIndex = from;
    const match = re.exec(text);
    return match ? { index: match.index, end: match.index + match[0].length } : null;
  };
}
