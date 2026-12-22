/**
 * Partagé par le découpeur de devoirs, la question d'un énoncé de problème et la bandelette de réponse : tous coupent un texte aux fins de phrase.
 */
import { ACTION_VERB_SOURCE, CLAUSE_START_VERB_SOURCE, consigneVerbAt } from './action-verbs';
import { lazily } from './regexp-at';

/**
 * LA liste des abréviations d'un devoir de 6e, tenue en un seul endroit : histoire-géographie (« 753 av. J.-C. », « 14 ap. J.-C. », « XIe s. », « 68 M d'hab. répartis »,
 * « Alt. max. : 4 806 m », « tél. : 01… », « le 12 oct. à 8 h »), mathématiques et français (« l. 3 à 8 », « q. 1 à 3 », « doc. 2 », « l'ex. 3 », « cf. p. 12 »).
 * Les autres modules qui coupent un texte en phrases (le Lecteur) peuvent l'importer au lieu de tenir la leur.
 * Les mots s'écrivent en minuscules ; une majuscule initiale est admise pour tous les mots de plus d'une lettre (« Alt. max. »), jamais pour une lettre seule
 * (« l. 3 » est une ligne, « L. 3 » peut être une initiale).
 */
export const SCHOOL_ABBREVIATIONS = {
  /** Toujours une abréviation, même devant une majuscule : « cf. Rome », « env. 12 km », « 753 av. J.-C. », « 14 ap. J.-C. ». */
  always: ['cf', 'env', 'av', 'apr', 'ap'],
  /** Devant un numéro : « l. 3 », « ll. 3 à 8 », « fig. 2 », « chap. 4 », « doc. 2 p. 62 », « q. 3 », « l'ex. 3 », « ven. 16/10 ». */
  beforeANumber: [
    'l', 'll', 'v', 'vv', 'p', 'pp', 'q', 'Q', 'fig', 'chap', 'vol', 'str', 'doc', 'docs', 'quest', 'act', 'tab', 'ann', 'art', 'ex', 'exo', 'exos', 'exerc',
    'lun', 'mar', 'mer', 'jeu', 'ven', 'sam', 'dim',
  ],
  /** Devant une minuscule ou une ponctuation de suite : « 68 M d'hab. répartis », « Alt. max. : 4 806 m », « par ex. un chat », « etc., » (« 200 hab. Ils crient. » finit sa phrase). */
  beforeLowercase: ['hab', 'alt', 'max', 'min', 'sup', 'inf', 'moy', 'auj', 'approx', 'qqch', 'qqn', 'etc', 'ex'],
  /** Devant une minuscule, un chiffre ou une ponctuation : « tél. : 01 02 », « alt. 4 806 m ». */
  beforeLowercaseOrNumber: ['tél', 'alt'],
  /** Les mois qui ne sont pas un autre mot : « le 12 oct. à 8 h » ; « avant le 12 oct. Pense… » finit sa phrase. */
  months: ['janv', 'févr', 'avr', 'juil', 'oct', 'nov', 'déc'],
  /** « sept. » est aussi le nombre sept (« Il y en a sept. ») : ce n'est un mois que derrière un quantième (« le 12 sept. à 8 h »). */
  monthAfterADay: ['sept'],
  /** Un titre est suivi d'un nom : « M. Martin », « Mme Dupont ». La casse compte (« M. » n'est pas « m. », le mètre). */
  titles: ['M', 'MM', 'Mme', 'Mmes', 'Mlle', 'Dr', 'Pr', 'St', 'Ste'],
} as const;

/** « Alt. » et « alt. » : la majuscule initiale d'un mot de plus d'une lettre est admise. */
const anyCase = (word: string): string => (word.length > 1 ? `[${word[0].toUpperCase()}${word[0]}]${word.slice(1)}` : word);
const alternation = (words: readonly string[], caseSensitive = false): string => words.map((word) => (caseSensitive ? word : anyCase(word))).join('|');

/**
 * Le point d'une abréviation ne finit pas la phrase : « (l. 3 à 8) », « M. Martin », « env. 12 km », « 753 av. J.-C. selon… ».
 * On le remplace par un signe privé le temps de découper, puis on le remet dans chaque morceau. La casse compte (« 5 m. » est
 * une unité qui finit sa phrase, « M. » un titre), donc ces motifs n'ont pas le drapeau `i`.
 */
const MASKED_DOT = '';
const MASKED_QUESTION = '';
const MASKED_EXCLAMATION = '';
const NOT_INSIDE_A_WORD = '(?<![\\p{L}\\d])';
const ABBREVIATION_DOT_PATTERNS: RegExp[] = [
  // Toujours une abréviation.
  new RegExp(`${NOT_INSIDE_A_WORD}(${alternation(SCHOOL_ABBREVIATIONS.always)})\\.`, 'gu'),
  // Une abréviation de référence est suivie d'un numéro : « l. 3 », « ll. 3 à 8 », « v. 12 », « fig. 2 », « chap. 4 ».
  // (« doc. 2 p. 62 », « Doc. 3 : », « docs. 1 et 2 », « q. 3 », « act. 2 », « tab. 1 », « l'ex. 3 »)
  new RegExp(`${NOT_INSIDE_A_WORD}(${alternation(SCHOOL_ABBREVIATIONS.beforeANumber)})\\.(?=\\s*(?:\\d|n°))`, 'gu'),
  // Un titre est suivi d'un nom : « M. Martin », « Mme Dupont ».
  new RegExp(`${NOT_INSIDE_A_WORD}(${alternation(SCHOOL_ABBREVIATIONS.titles, true)})\\.(?=\\s+\\p{Lu})`, 'gu'),
  // « 753 av. J.-C. selon la légende » : le dernier point appartient au mot si la phrase continue en minuscule, ou par une parenthèse, une virgule,
  // un point-virgule ou un tiret (« 3300 av. J.-C. (invention de l'écriture) ; 800 av. J.-C. (naissance d'Athènes) », « (27 av. J.-C. - 14 ap. J.-C.) »).
  new RegExp(`${NOT_INSIDE_A_WORD}(J\\.-C)\\.(?=\\s+\\p{Ll}|\\s*[(,;)\\-–—])`, 'gu'),
  // « le 12 oct. à 8 h », « en janv. 1789 », « avant le 12 oct. Pense… » (la majuscule derrière finit la phrase).
  new RegExp(`${NOT_INSIDE_A_WORD}(${alternation(SCHOOL_ABBREVIATIONS.months)})\\.(?=\\s+(?:\\p{Ll}|\\d)|\\s*[(,;:])`, 'gu'),
  new RegExp(`(?<=\\d(?:er)?\\s)(${alternation(SCHOOL_ABBREVIATIONS.monthAfterADay)})\\.(?=\\s+(?:\\p{Ll}|\\d)|\\s*[(,;:])`, 'gu'),
  // « 68 M d'hab. répartis », « Alt. max. : 4 806 m », « par ex. un chat », « etc., » : devant une minuscule ou une ponctuation de suite.
  new RegExp(`${NOT_INSIDE_A_WORD}(${alternation(SCHOOL_ABBREVIATIONS.beforeLowercase)})\\.(?=\\s+\\p{Ll}|\\s*[:,;)])`, 'gu'),
  new RegExp(`${NOT_INSIDE_A_WORD}(${alternation(SCHOOL_ABBREVIATIONS.beforeLowercaseOrNumber)})\\.(?=\\s+(?:\\p{Ll}|\\d)|\\s*[:,;)])`, 'gu'),
  // « XIe s. av. J.-C. » : « s. » (siècle) derrière un numéro en chiffres romains (« Il court pendant 5 s. » finit sa phrase).
  /(?<=(?<![\p{L}\d])[IVXLC]{1,6}(?:e|er|ème)\s)(s)\.(?=\s)/gu,
];
/** L'expression d'origine (elle recopiait les deux listes de verbes), construite à la demande : la référence de `devoir-decoupage-identique.test.ts`. */
export const pointNameBeforeInstructionReference = lazily(() => new RegExp(`^\\s+(?:${ACTION_VERB_SOURCE}|${CLAUSE_START_VERB_SOURCE})(?![\\p{L}])`, 'iu'));
const LEADING_BLANKS = /^\s+/u;
/**
 * « Place le milieu M. Mesure AM. » : « M. » est ici le nom d'un point, il finit la phrase. Un titre est suivi d'un nom
 * (« M. Dupont »), pas d'une consigne (« M. Mesure… »). Les blancs sont avides et le verbe commence par une lettre : il n'y a qu'une fin possible.
 */
export function blanksThenInstruction(rest: string): boolean {
  const blanks = LEADING_BLANKS.exec(rest);
  return blanks !== null && consigneVerbAt(rest, blanks[0].length);
}
export function maskAbbreviationDots(text: string, maskQuotes = true): string {
  const masked = ABBREVIATION_DOT_PATTERNS.reduce(
    (acc, pattern) =>
      acc.replace(pattern, (match: string, abbreviation: string, offset: number, whole: string) =>
        abbreviation === 'M' && blanksThenInstruction(whole.slice(offset + match.length))
          ? match
          : `${abbreviation}${MASKED_DOT}`
      ),
    text
  );
  // Les points de suspension (« Il ... faim. ») sont la place à remplir, pas une fin de phrase.
  const withoutEllipsis = masked.replace(/\.{2,}/gu, (dots) => MASKED_DOT.repeat(dots.length));
  // Une phrase citée (« Comment t'appelles-tu ? » demande le Cyclope.) ne finit pas à l'intérieur des guillemets : sinon « « Comment t'appelles-tu ? »
  // devient une étape de l'enfant.
  if (!maskQuotes) return withoutEllipsis;
  return withoutEllipsis.replace(/«[^»]{0,800}»/gu, (quote) =>
    quote.replaceAll('.', MASKED_DOT).replaceAll('?', MASKED_QUESTION).replaceAll('!', MASKED_EXCLAMATION)
  );
}

export const unmaskDots = (text: string): string =>
  text.replaceAll(MASKED_DOT, '.').replaceAll(MASKED_QUESTION, '?').replaceAll(MASKED_EXCLAMATION, '!');
