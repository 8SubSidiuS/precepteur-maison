/** Distingue une forme rédigée relue d'une notation symbolique, sans interpréter sa valeur. */
export function isAgentWrittenAnswer(value: string): boolean {
  const text = value.trim().replace(/[‘’ʼ]/gu, "'").replace(/[.!?]+$/u, '').trim();
  const words = text.match(/[\p{L}\p{M}]+/gu) ?? [];
  // Titres français avec articles/connecteurs (« LES RACINES », « DIOXYDE DE CARBONE »).
  // Les formules isolées et les noms de points/segments restent des notations.
  const links = new Set(['LE', 'LA', 'LES', 'UN', 'UNE', 'DES', 'DE', 'DU', 'ET', 'EN', 'AU', 'AUX', 'IL', 'ELLE', 'ILS', 'ELLES']);
  const uppercaseProse = text === text.toUpperCase() && words.length >= 2 &&
    words.some(word => links.has(word)) && words.every(word => word.length >= 3 || links.has(word)) &&
    !/\b(?:POINT|SEGMENT|DROITE|ANGLE|TRIANGLE|VECTEUR)\s+[A-Z]+\b/u.test(text);
  const wordOrNumber = String.raw`(?:[\p{L}\p{M}]+(?:[’'-][\p{L}\p{M}]+)*|[+−-]?\p{N}+(?:[.,]\p{N}+)?)`;
  return new RegExp(`^${wordOrNumber}(?:\\s+${wordOrNumber})*[.!?]?$`, 'u').test(text) &&
    // Une quantité et son unité (« 3 mWh ») ne constituent pas une phrase rédigée.
    (!/\p{N}/u.test(text) || (text.match(/[\p{L}\p{M}]+/gu)?.length ?? 0) >= 2) &&
    words.some(word => [...word.matchAll(/\p{L}/gu)].length >= 3) &&
    // Les flèches et autres marques mathématiques combinantes ne sont pas des accents lexicaux.
    !/[\u20d0-\u20ff]/u.test(text) &&
    !(!/\s/u.test(text) && /\p{Ll}\p{Lu}|\p{Lu}{2,}\p{Ll}/u.test(text)) &&
    (uppercaseProse || !/(?:^|\s)(?:\p{Lu}\p{M}*){2,}(?=\s|[.!?]?$)/u.test(text));
}

export function usesStrictAgentNotation(expected: string, maths: boolean): boolean {
  return !isAgentWrittenAnswer(expected) && (maths || /\p{N}/u.test(expected));
}

/** Les mots de vocabulaire tolèrent la casse ; une notation garde celle des briques relues. */
export function agentPuzzleReconstructsWord(word: string, bricks: readonly string[]): boolean {
  const expected = word.normalize('NFC');
  const assembled = bricks.join('').normalize('NFC');
  const notation = /\p{Ll}\p{Lu}|[\p{N}\p{Sm}\u20d0-\u20ff′″‴⁗!/*^()[\]{}]|^[−﹣－-]/u;
  // NFC composes lexical accents (où), while a remaining bar/vector belongs to the identifier (x̄).
  const markedIdentifier = (value: string) => /^(?:\p{L}\p{M}*){1,2}$/u.test(value) && /\p{M}/u.test(value);
  // La casse descendante de É/T/é peut venir des briques d’un mot ordinaire.
  // Celle du mot relu ABc porte en revanche une exigence explicite à conserver.
  return notation.test(expected) || notation.test(assembled) || /\p{Lu}{2,}\p{Ll}/u.test(expected) || markedIdentifier(expected) || markedIdentifier(assembled)
    ? expected === assembled
    : expected.toUpperCase() === assembled.toUpperCase();
}

/** Les mots rédigés tolèrent la casse ; les lettres isolées des formes mathématiques la conservent. */
export function foldAgentWrittenAnswer(value: string, preserveShortIdentifiers: boolean): string {
  // U+02BC is a Unicode letter: fold it before splitting words, like typographic apostrophes.
  const text = value.normalize('NFD').replace(/[‘’ʼ]/gu, "'").replace(/\bil\s+y\s+a\b/giu, phrase => phrase.toLowerCase());
  return text.replace(/[\p{L}\p{M}]+/gu, (word, offset: number) => {
    const afterNumber = /\p{N}\s*$/u.test(text.slice(0, offset));
    const elision = /^[ldjmnsct]$/iu.test(word) && /^['‘’ʼ]\p{L}/u.test(text.slice(offset + word.length));
    return !elision && (afterNumber || (preserveShortIdentifiers && ([...word.matchAll(/\p{L}/gu)].length === 1 || /\p{Ll}\p{Lu}|\p{Lu}{2,}\p{Ll}/u.test(word))))
      ? word
      : word.toLowerCase().replace(/(\p{L})\p{M}+/gu, '$1');
  });
}

/** Dictée d'un nombre entier/décimal seul ; aucune formule ni phrase n'est réécrite. */
export function normalizeSpokenAgentNumber(value: string): string | null {
  const match = /^(?:(moins|plus)\s+)?(\d+(?:[.,]\d+)?)(?:\s+virgule\s+(\d+))?$/iu.exec(value.trim());
  if (!match || (!match[1] && !match[3]) || (match[3] && /[.,]/u.test(match[2]))) return null;
  return `${match[1]?.toLowerCase() === 'moins' ? '-' : match[1] ? '+' : ''}${match[2]}${match[3] ? `,${match[3]}` : ''}`;
}

/** Un ! après un nombre ou un identifiant peut être une factorielle, même au milieu d'une phrase. */
export function stripAgentSentencePunctuation(value: string, declaredUnit = ''): string {
  const text = value.replace(/[.?]+$/u, '').trim();
  const body = text.replace(/(?:\s*!)+$/u, '').trim();
  if (text === body) return text;
  const word = body.match(/[\p{L}\p{M}]+$/u)?.[0];
  if (!word) return text;
  const isDeclaredUnit = declaredUnit && body.endsWith(declaredUnit) &&
    !/\p{L}$/u.test(body.slice(0, -declaredUnit.length));
  const symbolic = [...word.matchAll(/\p{L}/gu)].length === 1 || word === word.toUpperCase() || /\p{Ll}\p{Lu}|\p{Lu}{2,}\p{Ll}/u.test(word);
  return isDeclaredUnit || !symbolic ? body : text;
}

export function normalizeAgentLessonAnswer(value: string, preserveNotation: boolean, maths: boolean): string {
  const normalized = (preserveNotation ? value.normalize('NFC') : foldAgentWrittenAnswer(value, maths))
    .replace(/[−﹣－]/gu, '-').replace(/[‘’ʼ]/gu, "'").replace(/\s+/gu, ' ').trim();
  return !preserveNotation && isAgentWrittenAnswer(normalized) ? stripAgentSentencePunctuation(normalized) : normalized;
}

function isPrecededByNegation(text: string, matchStartIdx: number): boolean {
  const prefix = text.slice(Math.max(0, matchStartIdx - 36), matchStartIdx);
  return /(?:^|[^\p{L}\d])(?:pas|non\s+pas|jamais|aucun|aucune|sans|ni|nullement|aucunement)(?:\s+(?:du\s+tout|vraiment))?(?:\s+(?:a|au|aux|dans|sur|en|pour|avec|de|d|du|des|le|la|les|l|un|une|matiere))*['’\s]*$/iu.test(
    prefix
  );
}

// Les normes, crochets et primes sont de la ponctuation Unicode mais appartiennent à l’expression.
const AGENT_EXPRESSION_OPERATORS = '\\p{Sm}\\-/*^·‖⟨⟩〈〉⌈⌉⌊⌋′″‴⁗';
const AGENT_EXPRESSION_AFTER = `${AGENT_EXPRESSION_OPERATORS}!−﹣－`;

/** Vérifie les limites d’une expression sans décider si la phrase l’affirme ou la nie. */
export function agentWholeExpressionBounds(text: string, start: number, end: number): { start: number; end: number } | null {
  const rawPrefix = text.slice(0, start), rawSuffix = text.slice(end);
  // Une apostrophe attachée peut noter une dérivée : x' n’est pas x. Les guillemets
  // simples qui entourent exactement la valeur ('x', ‘x’) restent de la ponctuation.
  if (/^['‘’ʼ]/u.test(rawSuffix)) {
    const quoted = /(?:^|[^\p{L}\p{M}\p{N}])['‘’ʼ]$/u.test(rawPrefix) &&
      !/^['‘’ʼ]{2}/u.test(rawSuffix);
    if (!quoted) return null;
  }
  if (/[\p{L}\p{M}\p{N}.,]$/u.test(rawPrefix) ||
    new RegExp(`[${AGENT_EXPRESSION_OPERATORS}]\\s*$`, 'u').test(rawPrefix) ||
    new RegExp(`^[\\p{L}\\p{M}\\p{N}]|^[.,]\\d|^\\s*[${AGENT_EXPRESSION_AFTER}]`, 'u').test(rawSuffix)) return null;
  // Les parenthèses peuvent encadrer la bonne réponse, mais ne cachent pas un coefficient ou une division.
  let left: RegExpMatchArray | null, right: RegExpMatchArray | null;
  while ((left = text.slice(0, start).match(/\(\s*$/u)) && (right = text.slice(end).match(/^\s*\)/u))) {
    start -= left[0].length;
    end += right[0].length;
  }
  const prefix = text.slice(0, start), suffix = text.slice(end);
  const followingGroup = /^\s*\(([^()]*)\)/u.exec(suffix);
  if (
    new RegExp(`[${AGENT_EXPRESSION_OPERATORS}]\\s*$`, 'u').test(prefix) || /[\p{L}\p{M}\p{N}]$/u.test(prefix) || /[\p{N})\]}]\s*$/u.test(prefix) ||
    new RegExp(`^\\s*[${AGENT_EXPRESSION_AFTER}]`, 'u').test(suffix) || /^[\p{L}\p{M}\p{N}]|^[.,]\d/u.test(suffix) || /^\(/u.test(suffix) || /^\s*\(\s*\(/u.test(suffix) ||
    (followingGroup && !isAgentWrittenAnswer(followingGroup[1]))
  ) return null;
  return { start, end };
}

export function hasNonNegatedWholeWordMatch(text: string, targetWord: string, preserveCase = false, standaloneExpression = false): boolean {
  const target = targetWord.trim();
  const strippedTarget = !preserveCase && /^-*(?:s|es)-*$/u.test(target) ? target.replace(/^-+|-+$/g, '') : target;
  if (!strippedTarget) return false;
  if (!preserveCase && (strippedTarget === 's' || strippedTarget === 'es')) {
    const suffixRegex = new RegExp(
      `(?<![\\p{L}\\d])-?${strippedTarget}(?![\\p{L}\\d]|['’]\\p{L})`,
      'giu'
    );
    let sMatch: RegExpExecArray | null;
    while ((sMatch = suffixRegex.exec(text)) !== null) {
      if (!isPrecededByNegation(text, sMatch.index)) {
        return true;
      }
    }
    return false;
  }
  const escaped = strippedTarget.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const numericTarget = /^[+\-]?\d/u.test(strippedTarget);
  // Une lettre ou une formule est aussi une expression entière : x dans -x, x/2 ou x! ne vaut pas x.
  // Les virgules et points de phrase restent des séparateurs, sauf s'ils prolongent un nombre décimal.
  const expression = numericTarget || standaloneExpression;
  // Unicode mathematical symbols include fraction slashes, roots and less common operators.
  // Norm bars, mathematical brackets and primes are punctuation, but change the value or unit.
  const operators = standaloneExpression ? AGENT_EXPRESSION_OPERATORS : '+\\-/*×÷=^√′″‴⁗';
  const before = expression
    ? `(?<![\\p{L}\\p{M}\\p{N}.,])(?<![${operators}]\\s*)${standaloneExpression && !numericTarget ? '(?<!\\p{N}\\s*)' : ''}`
    : '(?<![\\p{L}\\p{M}\\p{N}])';
  const afterOperators = standaloneExpression ? AGENT_EXPRESSION_AFTER : '/+*×÷=^!−﹣－′″‴⁗-';
  const after = expression
    ? `(?![\\p{L}\\p{M}\\p{N}]|[.,]\\d|\\s*[${afterOperators}])`
    : '(?![\\p{L}\\p{M}\\p{N}])';
  const regex = new RegExp(`${before}${escaped}${after}`, preserveCase ? 'gu' : 'giu');
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    let negationStart = match.index;
    if (standaloneExpression) {
      const bounds = agentWholeExpressionBounds(text, match.index, match.index + match[0].length);
      if (!bounds) continue;
      negationStart = bounds.start;
    }
    if (!isPrecededByNegation(text, negationStart)) {
      return true;
    }
  }
  return false;
}

/** Même reconnaissance d’un mot-clé relu dans le serveur et dans l’inversion des rôles. */
export function matchAgentLessonCorrection(text: string, keyword: string, maths: boolean): boolean {
  const preserveNotation = usesStrictAgentNotation(keyword, maths);
  return hasNonNegatedWholeWordMatch(
    normalizeAgentLessonAnswer(text, preserveNotation, maths),
    normalizeAgentLessonAnswer(keyword, preserveNotation, maths),
    preserveNotation || maths,
    preserveNotation,
  );
}

/** Une équivalence de phrases relues, jamais une note sémantique attribuée à du texte libre. */
export function reviewedCorrectionText(value: string): string {
  return value.normalize('NFC').replace(/[‘’ʼ]/gu, "'").replace(/\s+/gu, ' ').trim().replace(/\.$/u, '').trimEnd();
}

export function matchesReviewedCorrection(
  answer: string,
  challenge: { precepteurHesitantClaim: string; mistakeToCorrect: string; expectedCorrectionKeywords: string[]; acceptedCorrections?: string[] },
  reveal?: string,
): boolean {
  const candidate = reviewedCorrectionText(answer);
  if (!candidate || candidate === reviewedCorrectionText(challenge.precepteurHesitantClaim)) return false;
  const references = [challenge.mistakeToCorrect, reveal, ...(challenge.acceptedCorrections ?? [])];
  if (references.some(reference => reference && candidate === reviewedCorrectionText(reference))) return true;

  // Des anciennes leçons demandent de rectifier une seule notation (« la lettre inconnue est y »).
  // Un symbole seul convient quand il remplace le seul élément erroné dans la même phrase.
  const [symbol] = challenge.expectedCorrectionKeywords;
  if (challenge.expectedCorrectionKeywords.length !== 1 || !usesStrictAgentNotation(symbol, true)) return false;
  const correction = reviewedCorrectionText(challenge.mistakeToCorrect);
  const position = correction.indexOf(symbol);
  if (position < 0 || correction.indexOf(symbol, position + symbol.length) !== -1 ||
      !matchAgentLessonCorrection(correction, symbol, true)) return false;
  const prefix = correction.slice(0, position);
  const suffix = correction.slice(position + symbol.length);
  const claim = reviewedCorrectionText(challenge.precepteurHesitantClaim);
  if (!claim.startsWith(prefix) || !claim.endsWith(suffix)) return false;
  const replacement = claim.slice(prefix.length, suffix ? -suffix.length : undefined);
  if (!replacement || /\s/u.test(replacement)) return false;
  const atom = candidate.replace(/^c'est\s+/iu, '').replace(/^'(.+)'$/u, '$1');
  return atom === symbol;
}
