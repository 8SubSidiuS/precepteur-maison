import { abbreviationKind, isLabelNoun, isNumberToken, opensSentence } from './abreviations';

/**
 * Préparation d'un texte pour le Lecteur : nettoyage du texte collé, découpage en paragraphes, mots et phrases,
 * et regroupement en lignes quand l'écran ne peut pas mesurer la mise en page.
 *
 * Tout est pur et local : le texte ne quitte jamais le navigateur.
 */

/** Longueur maximale d'un texte dans le Lecteur (une consigne, une page de leçon). */
export const READER_MAX_CHARS = 8000;

/**
 * Nettoie un texte collé : fins de ligne unifiées, espaces insécables et tabulations devenus des espaces,
 * caractères invisibles (césures facultatives, espaces de largeur nulle) retirés, plus de deux sauts de ligne
 * de suite. Les retours à la ligne choisis par l'enfant sont gardés.
 */
export function cleanPastedText(raw: string): string {
  return raw
    .replace(/\r\n?/g, '\n')
    .replace(/[   \t]/g, ' ')
    .replace(/[­​‌‍⁠﻿]/g, '')
    .replace(/[ ]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n');
}

/** Coupe le texte à la longueur permise ; dit s'il a fallu couper. */
export function clampReaderText(text: string, max = READER_MAX_CHARS): { text: string; truncated: boolean } {
  if (text.length <= max) return { text, truncated: false };
  // On évite de couper au milieu d'une paire de substitution (emoji).
  let cut = max;
  const code = text.charCodeAt(cut - 1);
  if (code >= 0xd800 && code <= 0xdbff) cut -= 1;
  return { text: text.slice(0, cut), truncated: true };
}

const END_OF_SENTENCE = /[.!?…]["'»”’)\]]*$/u;
// Un guillemet fermant seul, ou un émoji seul (« Bravo ! 😀 Tu as réussi. ») : il appartient à la phrase qui vient de finir.
const CLOSING_ONLY = /^(?:["'»”’)\]]+|[\p{Extended_Pictographic}\p{Emoji_Modifier}\p{Variation_Selector}\p{Join_Control}]+)$/u;
// Le point d'une abréviation, d'une initiale ou d'un sigle ne finit pas la phrase : la liste complète des abréviations scolaires et les règles générales
// (initiale, sigle à points, mot sans voyelle) vivent dans `abreviations.ts`. Ici, seul compte ce qui suit le point : une minuscule, un chiffre ou une ponctuation
// ne peut pas ouvrir une phrase ; une majuscule peut.
// Un numéro de liste (« 1. », « 12. », « II. ») ne finit pas la phrase quand il ouvre un élément : en début de ligne, juste après une phrase finie
// ou après des deux-points. Partout ailleurs, un nombre suivi d'un point finit bien sa phrase (« Paul en a 8. », « Calcule 45 + 38. ») ;
// un nombre de trois chiffres ou plus (« en 1789. ») n'est de toute façon jamais un numéro de liste.
// La lettre minuscule d'un élément (« a. Le chat. b. Le chien. ») s'écrit comme un numéro : elle ouvre l'élément, jamais une phrase d'une lettre.
const LIST_NUMBER = /^(?:\d{1,2}|[IVX]{1,4}|[a-h])\.$/u;
// Un point suivi d'une parenthèse fermante (« …Spartiates.) ») ne finit pas la phrase si elle continue en minuscule.
const PARENTHESIS_END = /[.!?…]\)$/u;
// Points de suspension (« vrai… et c'est… ») : suivis d'une minuscule, la phrase continue ; suivis d'une majuscule, elle finit.
const ELLIPSIS_END = /(?:…|\.{3})["'»”’)\]]*$/u;
// Un guillemet fermant (« Qui es-tu ? » demanda le Cyclope.) suivi d'une minuscule ferme une réplique dont l'incise continue la phrase.
const CLOSING_QUOTE_END = /[»”]$/u;
const LOWERCASE_START = /^[(\[«"'“]*\p{Ll}/u;
// « Hélas ! mes pauvres enfants… », « Ah ! dit-il » : une interjection suivie de « ! » et d'une minuscule continue la phrase.
const EXCLAMATION_WORD =
  /^(?:ah|oh|hélas|hé|eh|ô|ouf|aïe|bravo|zut|tiens|hum|bah|ben|hein|ciel|chut|allons|voyons|courage|attention|ouille|oups|hourra|miam|bof|pouah|ohé|hop|houla|fi)$/iu;

// « Quelle journée ! pensa-t-il. », « Viens vite ! cria le chef. » : sans guillemets ni tiret, « ! » ou « ? » suivi d'une incise (verbe de parole et son sujet) continue la phrase.
const SPEECH_VERBS =
  'dit|demanda|répondit|répliqua|cria|s[\'’]écria|murmura|chuchota|souffla|ajouta|reprit|lança|hurla|gémit|soupira|expliqua|annonça|proposa|suggéra|continua|insista|protesta|pensa|déclara|observa|remarqua|conclut|poursuivit|grogna|grommela|bégaya|balbutia|interrompit|rétorqua|s[\'’]exclama|s[\'’]étonna|s[\'’]inquiéta';
const DIALOGUE_TAG = new RegExp(`^(?:\\p{L}+(?:-t)?-(?:il|elle|on|ils|elles|je|tu|nous|vous)(?![\\p{L}-])|(?:${SPEECH_VERBS})$)`, 'iu');

function isDialogueTag(token: string | undefined, following?: string): boolean {
  if (token === undefined) return false;
  const bare = token.replace(/^[(\[«"'“‘]+/u, '').replace(/[.,;:!?…»”"')\]]+$/u, '');
  // « se dit-il », « se demanda-t-elle » : le pronom réfléchi précède le verbe de parole.
  if (/^se$/iu.test(bare)) return isDialogueTag(following);
  return DIALOGUE_TAG.test(bare);
}

export interface ReaderWord {
  /** Rang du mot dans le texte (0, 1, 2…). */
  i: number;
  /** Le mot tel qu'écrit, ponctuation collée comprise. */
  text: string;
  paragraph: number;
  sentence: number;
  /** Début et fin (exclue) du mot dans `ReaderText.plain`. */
  start: number;
  end: number;
}

export interface ReaderSentence {
  /** Premier et dernier mot (inclus). */
  first: number;
  last: number;
  start: number;
  end: number;
}

export interface ReaderText {
  /** Texte propre : les mots séparés par une espace, les paragraphes par un saut de ligne. */
  plain: string;
  words: ReaderWord[];
  sentences: ReaderSentence[];
  /** Rang du premier mot de chaque paragraphe. */
  paragraphStarts: number[];
}

/** Ce qui suit un point : rien (fin de ligne), un mot en majuscule, en minuscule, un chiffre, ou une ponctuation (« : », « ; », « ) »). */
type NextKind = 'fin' | 'majuscule' | 'minuscule' | 'chiffre' | 'autre';

/**
 * Le mot qui suit le point, tel qu'il décide de la suite. Un guillemet ouvrant seul (« « Viens ») laisse la parole au mot d'après ;
 * un tiret seul relie deux dates (« - 14 ap. J.-C. ») ou ouvre une réplique (« - Participer »).
 */
function afterPoint(tokens: string[], at: number): { kind: NextKind; word?: string } {
  const next = tokens[at];
  if (next === undefined) return { kind: 'fin' };
  if (/^[-–—]$/u.test(next)) {
    const after = tokens[at + 1];
    if (after === undefined) return { kind: 'fin' };
    if (/^[(\[«"'“]*\d/u.test(after)) return { kind: 'chiffre' };
    return { kind: /^[(\[«"'“]*\p{Lu}/u.test(after) ? 'majuscule' : 'minuscule', word: after };
  }
  const bare = next.replace(/^[(\[«"'“‘]+/u, '');
  if (bare === '') return afterPoint(tokens, at + 1);
  if (/^\p{Lu}/u.test(bare)) return { kind: 'majuscule', word: bare };
  if (/^\p{Ll}/u.test(bare)) return { kind: 'minuscule', word: bare };
  if (/^\d/u.test(bare)) return { kind: 'chiffre', word: bare };
  return { kind: 'autre', word: bare };
}

/**
 * Vrai si le point du mot `tokens[k]` est celui d'une abréviation, d'une initiale ou d'un sigle et que la phrase continue après lui.
 * Seul ce qui suit décide : une minuscule, un chiffre ou une ponctuation ne peut pas ouvrir une phrase ; une majuscule le peut,
 * sauf devant un nom propre (« M. Dupont », « J. Verne », « av. J.-C. »).
 */
function abbreviationContinues(tokens: string[], k: number, startsItem: boolean): boolean {
  const kind = abbreviationKind(tokens[k], tokens[k - 1], tokens[k + 1]);
  if (kind === null) return false;
  const { kind: next, word } = afterPoint(tokens, k + 1);
  if (next === 'fin') return false;
  if (kind === 'toujours') return true;
  if (kind === 'initiale') {
    // « A. Les animaux » ouvre un élément de liste ; « 48° 51′ N. » est un point cardinal, « le point A. », « la vitamine C. » le nom d'une chose.
    if (startsItem) return true;
    if (isNumberToken(tokens[k - 1]) || isLabelNoun(tokens[k - 1])) return false;
    return next !== 'majuscule' || !opensSentence(word, true);
  }
  if (next !== 'majuscule') return true;
  if (kind === 'souple') return false;
  // Titres, siècles et initiales multiples : un nom propre suit (« Mme Dupont », « J.-J. Rousseau »), sauf devant un mot qui ouvre une phrase.
  return !opensSentence(word, kind === 'initiales');
}

/** Découpe un texte en paragraphes (un par ligne non vide), mots et phrases. */
export function parseReaderText(raw: string): ReaderText {
  const lines = cleanPastedText(raw)
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  const words: ReaderWord[] = [];
  const sentences: ReaderSentence[] = [];
  const paragraphStarts: number[] = [];
  let plain = '';
  let sentence = 0;
  let sentenceFirst = 0;

  lines.forEach((line, paragraph) => {
    if (paragraph > 0) plain += '\n';
    paragraphStarts.push(words.length);
    const tokens = line.split(/\s+/);
    let previousEnded = false;
    // Les guillemets ouverts pas encore refermés : dans une citation, « ! » ou « ? » suivi d'une minuscule ne finit rien (« Hélas ! mes pauvres enfants, dit-elle… »).
    let openQuotes = 0;
    // « ARGAN. — Ah ! », « ARGAN, seul. — Il est tard. » : le nom du personnage (en capitales) et sa didascalie, suivis d'un tiret, ouvrent la réplique sans la couper.
    let speakerLabelEnd = -1;
    let inReplica = false;
    tokens.forEach((token, k) => {
      if ((k === 0 || previousEnded) && k > speakerLabelEnd && /^\p{Lu}{2,}/u.test(token)) {
        const dashAt = tokens.findIndex((candidate, at) => at > k && at <= k + 8 && /^[—–-]$/u.test(candidate));
        if (dashAt > k && /\.$/u.test(tokens[dashAt - 1])) {
          speakerLabelEnd = dashAt - 1;
          inReplica = true;
        }
      }
      if (k > 0) plain += ' ';
      const start = plain.length;
      plain += token;
      const index = words.length;
      words.push({ i: index, text: token, paragraph, sentence, start, end: plain.length });
      const closing = CLOSING_ONLY.test(token);
      const next = tokens[k + 1];
      // Un guillemet fermant seul (« Venez. ») appartient à la phrase qui vient de finir.
      const continuesInLowercase = next !== undefined && /^\p{Ll}/u.test(next) && PARENTHESIS_END.test(token);
      const lowercaseFollows = next !== undefined && LOWERCASE_START.test(next);
      const continuesAfterEllipsis = lowercaseFollows && ELLIPSIS_END.test(token) && !CLOSING_QUOTE_END.test(token);
      const continuesAfterQuote = lowercaseFollows && CLOSING_QUOTE_END.test(token) && END_OF_SENTENCE.test(token);
      // « — Qui es-tu ? demanda le Cyclope. » : dans une réplique à tiret, « ? » ou « ! » suivi d'une minuscule ouvre l'incise (demanda, dit-il).
      const dashLine = /^(?:[—–]|-$)/u.test(tokens[0]) || inReplica;
      openQuotes = Math.max(0, openQuotes + (token.match(/[«“]/gu)?.length ?? 0) - (token.match(/[»”]/gu)?.length ?? 0));
      const continuesDialogueTag =
        lowercaseFollows &&
        /[?!]$/u.test(token) &&
        (dashLine || /^(?:[—–]|-$)/u.test(words[sentenceFirst].text) || openQuotes > 0 || isDialogueTag(next, tokens[k + 2]));
      // « Hélas ! mes pauvres enfants » : l'interjection (seule, ou collée à son point d'exclamation) suivie d'une minuscule continue la phrase.
      const exclamation = /^!+$/u.test(token) ? (tokens[k - 1] ?? '') : token.replace(/!+$/u, '');
      const continuesAfterInterjection =
        lowercaseFollows && /!$/u.test(token) && EXCLAMATION_WORD.test(exclamation.replace(/^[(\[«"'“—–-]+|[)\]»”"'’]+$/gu, ''));
      // Un numéro de liste (« 1. », « II. ») ou la lettre d'un élément (« A. ») ouvre un élément : début de ligne, juste après une phrase finie ou après deux-points.
      const startsItem = k === 0 || previousEnded || /[:;]$/u.test(tokens[k - 1]);
      const opensListItem = LIST_NUMBER.test(token) && startsItem;
      const endsHere =
        END_OF_SENTENCE.test(token) &&
        !abbreviationContinues(tokens, k, startsItem) &&
        !continuesAfterEllipsis &&
        !continuesAfterQuote &&
        !continuesDialogueTag &&
        !continuesAfterInterjection &&
        !opensListItem &&
        !continuesInLowercase &&
        k !== speakerLabelEnd;
      const endsSentence =
        k === tokens.length - 1 ||
        (endsHere && !(next !== undefined && CLOSING_ONLY.test(next))) ||
        (closing && previousEnded && !lowercaseFollows);
      previousEnded = endsHere;
      if (endsSentence) {
        sentences.push({ first: sentenceFirst, last: index, start: words[sentenceFirst].start, end: plain.length });
        sentence += 1;
        sentenceFirst = index + 1;
      }
    });
  });

  return { plain, words, sentences, paragraphStarts };
}

/** Le mot qui contient `charIndex` (ou le suivant si l'indice tombe sur une espace). -1 si le texte est vide. */
export function wordAtChar(text: ReaderText, charIndex: number): number {
  const { words } = text;
  if (words.length === 0) return -1;
  let lo = 0;
  let hi = words.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (words[mid].end <= charIndex) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/**
 * Regroupe les mots en « lignes » de `perLine` mots au plus, sans jamais mélanger deux paragraphes.
 * Sert quand la mise en page ne peut pas être mesurée (écran pas encore affiché). Renvoie le rang du premier mot
 * de chaque ligne.
 */
export function fallbackLineStarts(text: ReaderText, perLine = 8): number[] {
  const starts: number[] = [];
  const n = text.words.length;
  for (let p = 0; p < text.paragraphStarts.length; p += 1) {
    const from = text.paragraphStarts[p];
    const to = p + 1 < text.paragraphStarts.length ? text.paragraphStarts[p + 1] : n;
    for (let i = from; i < to; i += perLine) starts.push(i);
  }
  return starts;
}

/** La ligne (son rang) qui contient le mot `wordIndex`, d'après le rang du premier mot de chaque ligne. */
export function lineOfWord(lineStarts: readonly number[], wordIndex: number): number {
  if (lineStarts.length === 0) return 0;
  let lo = 0;
  let hi = lineStarts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (lineStarts[mid] <= wordIndex) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

/** Le dernier mot (inclus) de la ligne `line`. */
export function lineEnd(lineStarts: readonly number[], line: number, wordCount: number): number {
  return (line + 1 < lineStarts.length ? lineStarts[line + 1] : wordCount) - 1;
}

/**
 * Vrai si le texte ressemble à un texte « coupé » par un copier-coller depuis un PDF ou une page : beaucoup de
 * retours à la ligne au milieu des phrases, sur des lignes assez longues.
 */
export function looksHardWrapped(raw: string): boolean {
  const lines = cleanPastedText(raw)
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 4) return false;
  const withoutEnd = lines.slice(0, -1).filter((l) => !/[.!?:;…»)]$/u.test(l)).length;
  const average = lines.reduce((sum, l) => sum + l.length, 0) / lines.length;
  return withoutEnd / (lines.length - 1) >= 0.6 && average >= 35;
}

/**
 * Recolle les lignes coupées au milieu d'une phrase. Les lignes vides séparent toujours deux paragraphes ;
 * un mot coupé par un tiret en bout de ligne (« exem- » puis « ple ») est recollé.
 */
export function reflowHardWrapped(raw: string): string {
  const paragraphs = cleanPastedText(raw).split(/\n[ ]*\n/);
  return paragraphs
    .map((paragraph) => {
      const lines = paragraph
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean);
      let out = '';
      lines.forEach((line, k) => {
        if (k === 0) {
          out = line;
          return;
        }
        if (/\p{L}-$/u.test(out) && /^\p{Ll}/u.test(line)) out = out.slice(0, -1) + line;
        else out += ` ${line}`;
      });
      return out;
    })
    .filter(Boolean)
    .join('\n\n');
}
