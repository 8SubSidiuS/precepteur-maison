/**
 * [JALON 3 — TOMES 1, 2, 6 & 7] Moteur du « Co-Pilote d'Écriture » (Zéro Pression de l'Écrit)
 * Implémente :
 * 1. La Dictée Vocale Hybride & Mode Télégraphe « Parle, je range » :
 *    - Sépare « Capturer l'idée en 5s (La Cale à Idées ⚓) » et « Rédiger au calme (Le Pont de Rédaction Assistée) ».
 *    - Traduit les abréviations phonétiques/télégraphiques d'un élève de 6e sans jamais trahir ses mots ni perdre sa ponctuation.
 *    - Pré-espace les opérateurs mathématiques collés (ex: "146-3,5=142,5" -> "146 - 3,5 = 142,5").
 *    - Extrait et nettoie tous les marqueurs d'incertitude épistémique (« peut-être », « je crois », « euh » -> Maîtrise Fragile, Tome 7).
 *    - Génère une charpente de phrase 6e à trous (Mode Cordée 50/50) et une phrase assemblée fidèle sans dupliquer l'amorce.
 * 2. L'Auto-Complétion Sémantique des Mots de l'Énoncé :
 *    - Indexe les mots complexes (>= 4 lettres) et nombres de l'énoncé actif.
 *    - Suggère le mot entier dès les 2 premières lettres tapées (même sans accent) pour éliminer la recopie lettre à lettre (touche Tab ou 1 clic).
 * 3. Le Découpeur TTS Karaoké Doux :
 *    - Tokenise n'importe quelle phrase avec synchronisation temporelle mot à mot et rôles visuels (Verbe d'action, Nombre/Unité, Concept clé).
 * 4. La Carte Complète du Clavier-Radar Visuel AZERTY (ancres tactiles F et J).
 */

import { getKeyboardRadarGuidance, type AzertyRadarGuidance } from './azerty-copilot';

export interface EpistemicUncertaintyReport {
  epistemicUncertaintyDetected: boolean;
  uncertaintyMarkers: string[];
  hesitationFillersCount: number;
  masteryConfidenceFlag: 'CONFIDENT' | 'FRAGILE_MASTERY';
}

export interface ParleJeRangeSlot {
  slotId: string;
  label: string;
  prefilledFromChild: string;
  alternatives: string[];
}

export interface ParleJeRangeResult {
  rawCapturedIdea: string;
  cleanedIdeaWords: string[];
  scaffoldedTemplateText: string;
  slots: ParleJeRangeSlot[];
  assembledSentence: string;
  epistemicReport: EpistemicUncertaintyReport;
  reassuranceBanner: string;
}

export interface SemanticAutocompleteSuggestion {
  word: string;
  normalizedPrefix: string;
  category: 'PROPER_NOUN_OR_KEY_TERM' | 'ACADEMIC_VOCABULARY' | 'NUMBER_OR_UNIT';
  matchScore: number;
}

export interface KaraokeToken {
  index: number;
  word: string;
  cleanWord: string;
  startCharIndex: number;
  endCharIndex: number;
  role: 'ACTION_VERB' | 'NUMBER_OR_UNIT' | 'KEY_CONCEPT' | 'NORMAL';
  estimatedStartMs: number;
  estimatedDurationMs: number;
}

export interface AzertyKeyCell {
  keyLabel: string;
  shiftLabel?: string;
  autoDigitLabel?: string;
  hand: 'MAIN_GAUCHE' | 'MAIN_DROITE';
  finger: 'AURICULAIRE' | 'ANNULAIRE' | 'MAJEUR' | 'INDEX' | 'POUCE';
  isTactileAnchorFJ?: boolean;
}

export const AZERTY_VISUAL_KEYBOARD_ROWS: AzertyKeyCell[][] = [
  [
    { keyLabel: '&', autoDigitLabel: '1', hand: 'MAIN_GAUCHE', finger: 'AURICULAIRE' },
    { keyLabel: 'é', autoDigitLabel: '2', hand: 'MAIN_GAUCHE', finger: 'ANNULAIRE' },
    { keyLabel: '"', autoDigitLabel: '3', hand: 'MAIN_GAUCHE', finger: 'MAJEUR' },
    { keyLabel: "'", autoDigitLabel: '4', hand: 'MAIN_GAUCHE', finger: 'INDEX' },
    { keyLabel: '(', autoDigitLabel: '5', hand: 'MAIN_GAUCHE', finger: 'INDEX' },
    { keyLabel: '-', autoDigitLabel: '6', hand: 'MAIN_DROITE', finger: 'INDEX' },
    { keyLabel: 'è', autoDigitLabel: '7', hand: 'MAIN_DROITE', finger: 'INDEX' },
    { keyLabel: '_', autoDigitLabel: '8', hand: 'MAIN_DROITE', finger: 'MAJEUR' },
    { keyLabel: 'ç', autoDigitLabel: '9', hand: 'MAIN_DROITE', finger: 'ANNULAIRE' },
    { keyLabel: 'à', autoDigitLabel: '0', hand: 'MAIN_DROITE', finger: 'AURICULAIRE' },
  ],
  [
    { keyLabel: 'A', hand: 'MAIN_GAUCHE', finger: 'AURICULAIRE' },
    { keyLabel: 'Z', hand: 'MAIN_GAUCHE', finger: 'ANNULAIRE' },
    { keyLabel: 'E', hand: 'MAIN_GAUCHE', finger: 'MAJEUR' },
    { keyLabel: 'R', hand: 'MAIN_GAUCHE', finger: 'INDEX' },
    { keyLabel: 'T', hand: 'MAIN_GAUCHE', finger: 'INDEX' },
    { keyLabel: 'Y', hand: 'MAIN_DROITE', finger: 'INDEX' },
    { keyLabel: 'U', hand: 'MAIN_DROITE', finger: 'INDEX' },
    { keyLabel: 'I', hand: 'MAIN_DROITE', finger: 'MAJEUR' },
    { keyLabel: 'O', hand: 'MAIN_DROITE', finger: 'ANNULAIRE' },
    { keyLabel: 'P', hand: 'MAIN_DROITE', finger: 'AURICULAIRE' },
  ],
  [
    { keyLabel: 'Q', hand: 'MAIN_GAUCHE', finger: 'AURICULAIRE' },
    { keyLabel: 'S', hand: 'MAIN_GAUCHE', finger: 'ANNULAIRE' },
    { keyLabel: 'D', hand: 'MAIN_GAUCHE', finger: 'MAJEUR' },
    { keyLabel: 'F', hand: 'MAIN_GAUCHE', finger: 'INDEX', isTactileAnchorFJ: true },
    { keyLabel: 'G', hand: 'MAIN_GAUCHE', finger: 'INDEX' },
    { keyLabel: 'H', hand: 'MAIN_DROITE', finger: 'INDEX' },
    { keyLabel: 'J', hand: 'MAIN_DROITE', finger: 'INDEX', isTactileAnchorFJ: true },
    { keyLabel: 'K', hand: 'MAIN_DROITE', finger: 'MAJEUR' },
    { keyLabel: 'L', hand: 'MAIN_DROITE', finger: 'ANNULAIRE' },
    { keyLabel: 'M', hand: 'MAIN_DROITE', finger: 'AURICULAIRE' },
  ],
  [
    { keyLabel: 'W', hand: 'MAIN_GAUCHE', finger: 'AURICULAIRE' },
    { keyLabel: 'X', hand: 'MAIN_GAUCHE', finger: 'ANNULAIRE' },
    { keyLabel: 'C', hand: 'MAIN_GAUCHE', finger: 'MAJEUR' },
    { keyLabel: 'V', hand: 'MAIN_GAUCHE', finger: 'INDEX' },
    { keyLabel: 'B', hand: 'MAIN_GAUCHE', finger: 'INDEX' },
    { keyLabel: 'N', hand: 'MAIN_DROITE', finger: 'INDEX' },
    { keyLabel: ',', shiftLabel: '?', hand: 'MAIN_DROITE', finger: 'INDEX' },
    { keyLabel: ';', shiftLabel: '.', hand: 'MAIN_DROITE', finger: 'MAJEUR' },
    { keyLabel: ':', shiftLabel: '/', hand: 'MAIN_DROITE', finger: 'ANNULAIRE' },
    { keyLabel: '!', shiftLabel: '§', hand: 'MAIN_DROITE', finger: 'AURICULAIRE' },
  ],
];

const TELEGRAPH_PHONETIC_MAP: Record<string, string> = {
  ulys: 'Ulysse',
  ulise: 'Ulysse',
  ulysse: 'Ulysse',
  polifem: 'Polyphème',
  polypheme: 'Polyphème',
  homere: 'Homère',
  athenes: 'Athènes',
  cyclop: 'le Cyclope',
  cyclope: 'Cyclope',
  cach: 'se cache',
  cache: 'se cache',
  sou: 'sous',
  mouton: 'les moutons',
  belier: 'le bélier',
  moin: '-',
  moins: '-',
  plus: '+',
  foi: '×',
  fois: '×',
  multiplie: '×',
  multiplier: '×',
  divis: '÷',
  divise: '÷',
  diviser: '÷',
  egal: '=',
  egale: '=',
  egales: '=',
  parceque: 'parce que',
  pcq: 'parce que',
  pck: 'parce que',
  voitur: 'voitures',
  passag: 'passagers',
  perp: 'perpendiculaire',
  isocel: 'isocèle',
};

/**
 * Mots complets de la table télégraphique dont l'expansion AJOUTE un mot (« cache » → « se cache », « mouton » →
 * « les moutons »). Écrits dans une vraie phrase (« il se cache sous un mouton », « au bélier »), ils ne doivent
 * pas être touchés : l'enfant a déjà tout écrit.
 */
const WHOLE_WORD_EXPANSIONS = new Set(['cache', 'mouton', 'belier']);

const NOUN_DETERMINERS = new Set([
  'le', 'la', 'les', 'l', 'un', 'une', 'des', 'du', 'de', 'd', 'au', 'aux', 'ce', 'cet', 'cette', 'ces', 'son', 'sa',
  'ses', 'mon', 'ma', 'mes', 'ton', 'ta', 'tes', 'notre', 'nos', 'votre', 'vos', 'leur', 'leurs', 'chaque', 'quel',
  'quelle', 'quelques', 'plusieurs', 'ce',
]);
const CLITICS_BEFORE_VERB = new Set([
  'se', 's', 'me', 'm', 'te', 't', 'ne', 'n', 'il', 'elle', 'on', 'ils', 'elles', 'je', 'j', 'tu', 'nous', 'vous', 'qui',
  'y', 'en', 'lui',
]);
const OBJECT_AFTER_VERB = new Set([...NOUN_DETERMINERS, 'moi', 'toi', 'lui', 'nous', 'vous', 'y']);

/** Le mot d'un jeton, sans ponctuation ni accent, après une éventuelle apostrophe (« d’un » → « un »). */
function bareWordOf(token: string | undefined): string {
  if (!token) return '';
  const word = stripDiacritics(token.toLowerCase().replace(/[.,;:!?()«»"]+/g, ''));
  return word.split(/['’]/).pop() ?? '';
}

/** Vrai quand le mot est entouré de mots qui prouvent qu'il est écrit en toutes lettres, dans une vraie phrase. */
function isAlreadyWrittenInFull(tokens: string[], index: number, word: string): boolean {
  const before = bareWordOf(tokens[index - 1]);
  if (NOUN_DETERMINERS.has(before)) return true;
  if (word !== 'cache') return false;
  // « se cache », « il cache » : un verbe déjà conjugué. « cache ses hommes », « cache-moi » : un verbe qui a son objet.
  return CLITICS_BEFORE_VERB.has(before) || OBJECT_AFTER_VERB.has(bareWordOf(tokens[index + 1]));
}

const EPISTEMIC_DOUBT_PATTERNS: Array<{ regex: RegExp; label: string }> = [
  { regex: /(?<![\p{L}])peut[-\s]?[êe]tre(?![\p{L}])/iu, label: 'peut-être' },
  { regex: /(?<![\p{L}])je\s+crois(?![\p{L}])/iu, label: 'je crois' },
  { regex: /(?<![\p{L}])(?:je\s+(?:ne\s+)?|j['’]\s*)sais\s+pas(?:\s+trop)?(?![\p{L}])/iu, label: 'je ne sais pas' },
  { regex: /(?<![\p{L}])(?:je\s+ne\s+suis\s+)?pas\s+s[ûu]re?(?![\p{L}])/iu, label: 'pas sûre' },
  { regex: /(?<![\p{L}])on\s+dirait(?![\p{L}])/iu, label: 'on dirait' },
  { regex: /(?<![\p{L}])au\s+hasard(?![\p{L}])/iu, label: 'au hasard' },
  { regex: /(?<![\p{L}])[cç]a\s+doit\s+[êe]tre(?![\p{L}])/iu, label: 'ça doit être' },
];

const HESITATION_FILLER_REGEX = /(?<![\p{L}])(euh+|heu+|hum+|hmm+|ben|bah)(?![\p{L}])/giu;

const SPOKEN_FRENCH_NUMBERS_MAP: Record<string, number> = {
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
  vingts: 20,
  trente: 30,
  quarante: 40,
  cinquante: 50,
  soixante: 60,
  cent: 100,
  cents: 100,
  mille: 1000,
  milles: 1000,
};

const MATH_OPERATOR_OR_CUE_TOKENS = new Set([
  'plus',
  'moins',
  'moin',
  'fois',
  'multiplie',
  'multiplier',
  'divise',
  'diviser',
  'egal',
  'egale',
  'egales',
  'virgule',
  '+',
  '-',
  '×',
  '÷',
  '=',
  '*',
  '/',
  'x',
]);

const MATH_UNIT_TOKENS = new Set([
  'm',
  'cm',
  'mm',
  'km',
  'dm',
  'hm',
  'dam',
  'g',
  'kg',
  'mg',
  'l',
  'ml',
  'cl',
  'dl',
  's',
  'min',
  'h',
  '€',
  '%',
  '°',
  'metre',
  'metres',
  'millimetre',
  'millimetres',
  'centimetre',
  'centimetres',
  'decimetre',
  'decimetres',
  'decametre',
  'decametres',
  'hectometre',
  'hectometres',
  'kilometre',
  'kilometres',
  'gramme',
  'grammes',
  'milligramme',
  'milligrammes',
  'kilogramme',
  'kilogrammes',
  't',
  'tonne',
  'tonnes',
  'litre',
  'litres',
  'millilitre',
  'millilitres',
  'centilitre',
  'centilitres',
  'decilitre',
  'decilitres',
  'euro',
  'euros',
  'degre',
  'degres',
  'seconde',
  'secondes',
  'minute',
  'minutes',
  'heure',
  'heures',
  'pourcent',
  'pourcents',
]);

const AMBIGUOUS_FRENCH_MATH_OPERATOR_WORDS = new Set([
  'plus',
  'moins',
  'moin',
  'fois',
  'foi',
  'multiplie',
  'multiplier',
  'divis',
  'divise',
  'diviser',
  'egal',
  'egale',
  'egales',
]);

const SPOKEN_NUMBER_FOLLOWER_PATTERN =
  String.raw`(?:(?:moins|moin|plus|[+\-])\s+)?(?:\d|\(|(?<![\p{L}])(?:z[ée]ro|un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|milles?)(?![\p{L}]))`;

const SPOKEN_NUMBER_PRECEDER_PATTERN =
  String.raw`(?:\d|\)|(?<![\p{L}])(?:z[ée]ro|un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|milles?)(?![\p{L}]))(?:\s*(?:mm|cm|dm|m|dam|hm|km|mg|g|kg|t|ml|cl|dl|l|s|min|h|euros?|€|°|%|m[èe]tres?|centim[èe]tres?|kilom[èe]tres?|millim[èe]tres?|d[ée]cim[èe]tres?|d[ée]cam[èe]tres?|hectom[èe]tres?|grammes?|milligrammes?|kilogrammes?|tonnes?|litres?|millilitres?|centilitres?|d[ée]cilitres?|degr[ée]s?|secondes?|minutes?|heures?|pourcents?)(?![\p{L}]))?`;

export function convertSpokenFrenchNumbersInMathContext(input: string): string {
  // Ne fusionne "divisé par", "multiplié par", "(est) égal à" que lorsqu'ils relient deux valeurs mathématiques,
  // afin de ne jamais altérer une phrase littéraire ("Le territoire est divisé par des montagnes", "Une famille divisée par une querelle").
  const preNormalizedInput = input
    .replace(
      new RegExp(String.raw`(?<=${SPOKEN_NUMBER_PRECEDER_PATTERN}\s+)(divis(?:er|[ée]|e)?)\s+par(?=\s+${SPOKEN_NUMBER_FOLLOWER_PATTERN})`, 'giu'),
      '$1'
    )
    .replace(
      new RegExp(String.raw`(?<=${SPOKEN_NUMBER_PRECEDER_PATTERN}\s+)(multipli(?:er|[ée]|e)?)\s+par(?=\s+${SPOKEN_NUMBER_FOLLOWER_PATTERN})`, 'giu'),
      '$1'
    )
    .replace(
      new RegExp(String.raw`(?<=${SPOKEN_NUMBER_PRECEDER_PATTERN}\s+)(?:(?:c['’]\s*est|est)\s+)?([ée]gal(?:e|es)?)(?:\s+[àa])?(?=\s+${SPOKEN_NUMBER_FOLLOWER_PATTERN})`, 'giu'),
      '$1'
    );
  const strippedInput = stripDiacritics(preNormalizedInput);

  // Découpe uniquement les traits d'union qui relient des mots-nombres (ex: "quatre-vingt- quinze", "soixante-et-onze")
  // tout en préservant les mots composés français ("Au-dessus", "pont-garage", "demi-droite").
  const rawSpaceTokens = preNormalizedInput.split(/\s+/).filter(Boolean);
  const tokens: string[] = [];
  for (const rawTok of rawSpaceTokens) {
    if (rawTok.includes('-') && rawTok !== '-') {
      const trailingPunctMatch = rawTok.match(/[.,;:!?]+$/);
      const trailingPunct = trailingPunctMatch ? trailingPunctMatch[0] : '';
      const core = trailingPunct ? rawTok.slice(0, -trailingPunct.length) : rawTok;
      const subParts = core.split('-').filter(Boolean);
      const allPartsAreNumberWords =
        subParts.length > 0 &&
        subParts.every((part) => {
          const cleanPart = stripDiacritics(part.toLowerCase());
          return cleanPart === 'et' || SPOKEN_FRENCH_NUMBERS_MAP[cleanPart] !== undefined;
        });
      if (allPartsAreNumberWords) {
        subParts.forEach((part, idx) => {
          tokens.push(idx === subParts.length - 1 ? `${part}${trailingPunct}` : part);
        });
        continue;
      }
    }
    tokens.push(rawTok);
  }

  const cleanTokenAt = (idx: number): string => {
    if (idx < 0 || idx >= tokens.length) return '';
    return stripDiacritics(tokens[idx].toLowerCase().replace(/[.,;:!?]+$/g, ''));
  };

  // Distingue le chiffre "un"/"une" (1) de l'article indéfini ("une grotte", "un obstacle", "une fois un obstacle")
  const isIndefiniteArticleUnUneAt = (idx: number): boolean => {
    const clean = cleanTokenAt(idx);
    if (clean !== 'un' && clean !== 'une') return false;
    const prev = cleanTokenAt(idx - 1);
    const next = cleanTokenAt(idx + 1);
    // Précédé d'une dizaine/centaine/millier, de "et" numérique ou de "virgule" -> chiffre 1 (ex: "vingt et un", "zéro virgule un")
    if (
      (prev && SPOKEN_FRENCH_NUMBERS_MAP[prev] !== undefined && prev !== 'un' && prev !== 'une') ||
      prev === 'virgule' ||
      (prev === 'et' && idx >= 2 && SPOKEN_FRENCH_NUMBERS_MAP[cleanTokenAt(idx - 2)] !== undefined)
    ) {
      return false;
    }
    // Si suivi d'un mot ordinaire (ni nombre, ni unité mathématique, ni "virgule", ni opérateur) -> c'est un article indéfini ("une grotte", "un obstacle")
    if (
      next &&
      SPOKEN_FRENCH_NUMBERS_MAP[next] === undefined &&
      !MATH_UNIT_TOKENS.has(next) &&
      next !== 'virgule' &&
      !AMBIGUOUS_FRENCH_MATH_OPERATOR_WORDS.has(next) &&
      !/^[+×÷=*/-]$/.test(next) &&
      !/^\d+(?:[.,]\d+)?$/.test(next)
    ) {
      return true;
    }
    // Cas de la locution "une fois ..." : si ce qui suit "fois" est un article ou un mot non mathématique ("Une fois un obstacle"), c'est une locution adverbiale
    if (clean === 'une' && (next === 'fois' || next === 'foi')) {
      const afterFois = cleanTokenAt(idx + 2);
      const afterAfterFois = cleanTokenAt(idx + 3);
      const afterFoisIsOrdinaryArticle =
        (afterFois === 'un' || afterFois === 'une') &&
        Boolean(afterAfterFois) &&
        SPOKEN_FRENCH_NUMBERS_MAP[afterAfterFois] === undefined &&
        !MATH_UNIT_TOKENS.has(afterAfterFois) &&
        afterAfterFois !== 'virgule' &&
        !AMBIGUOUS_FRENCH_MATH_OPERATOR_WORDS.has(afterAfterFois);
      if (
        !afterFois ||
        afterFoisIsOrdinaryArticle ||
        (SPOKEN_FRENCH_NUMBERS_MAP[afterFois] === undefined &&
          !/^\d+(?:[.,]\d+)?$/.test(afterFois))
      ) {
        return true;
      }
    }
    return false;
  };

  let spokenNumberCount = 0;
  let hasDigitToken = false;
  let hasMathUnit = false;
  for (let idx = 0; idx < tokens.length; idx++) {
    const clean = cleanTokenAt(idx);
    if (
      SPOKEN_FRENCH_NUMBERS_MAP[clean] !== undefined &&
      !isIndefiniteArticleUnUneAt(idx)
    ) {
      spokenNumberCount += 1;
    }
    if (/^\d+(?:[.,]\d+)?(?:[a-z€%°]+)?$/.test(clean)) {
      hasDigitToken = true;
    }
    if (MATH_UNIT_TOKENS.has(clean)) {
      hasMathUnit = true;
    }
  }

  const hasExplicitSymbolOperator =
    /[+×÷=*/]|(?<!\p{L})-(?!\p{L})|(?<=\d)\s*[xX]\s*(?=\d)/u.test(strippedInput);
  const hasVerbalOperatorCue =
    /\b(?:plus|moins|moin|fois|multipli\p{L}*|divis\p{L}*|egal\p{L}*|virgule)\b/iu.test(
      strippedInput
    );
  const hasMathCue =
    hasExplicitSymbolOperator ||
    (hasVerbalOperatorCue && (spokenNumberCount >= 1 || hasDigitToken)) ||
    spokenNumberCount >= 2 ||
    (spokenNumberCount >= 1 && hasMathUnit);
  if (!hasMathCue) return preNormalizedInput;

  const isDirectNumericOrUnitTokenAt = (idx: number): boolean => {
    const cleanTok = cleanTokenAt(idx);
    if (!cleanTok) return false;
    if (isIndefiniteArticleUnUneAt(idx)) return false;
    return (
      SPOKEN_FRENCH_NUMBERS_MAP[cleanTok] !== undefined ||
      MATH_UNIT_TOKENS.has(cleanTok) ||
      cleanTok === 'virgule' ||
      /^[+×÷=*/-]$/.test(cleanTok) ||
      /^\d+(?:[.,]\d+)?$/.test(cleanTok)
    );
  };

  const isMathNeighborAt = (neighborIdx: number, selfIdx: number): boolean => {
    const cleanNeighbor = cleanTokenAt(neighborIdx);
    if (!cleanNeighbor) return false;
    if (isDirectNumericOrUnitTokenAt(neighborIdx)) return true;
    if (AMBIGUOUS_FRENCH_MATH_OPERATOR_WORDS.has(cleanNeighbor)) {
      const step = neighborIdx > selfIdx ? 1 : -1;
      if (isDirectNumericOrUnitTokenAt(neighborIdx + step)) return true;
      const secondNeighbor = cleanTokenAt(neighborIdx + step);
      if (
        (AMBIGUOUS_FRENCH_MATH_OPERATOR_WORDS.has(secondNeighbor) ||
          /^[+×÷=*/-]$/.test(secondNeighbor)) &&
        isDirectNumericOrUnitTokenAt(neighborIdx + 2 * step)
      ) {
        return true;
      }
    }
    return false;
  };

  const out: string[] = [];
  let thousandsTotal = 0;
  let currentChunk = 0;
  let hasActiveNumber = false;

  const flushAcc = (trailingPunctuation: string = '') => {
    if (hasActiveNumber) {
      out.push(`${thousandsTotal + currentChunk}${trailingPunctuation}`);
      thousandsTotal = 0;
      currentChunk = 0;
      hasActiveNumber = false;
    }
  };

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    const trailingPunctMatch = tok.match(/[.,;:!?]+$/);
    const trailingPunct = trailingPunctMatch ? trailingPunctMatch[0] : '';
    const clean = stripDiacritics(tok.toLowerCase().replace(/[.,;:!?]+$/g, ''));

    const nextClean =
      i + 1 < tokens.length
        ? stripDiacritics(tokens[i + 1].toLowerCase().replace(/[.,;:!?]+$/g, ''))
        : '';
    const tensPart = currentChunk % 100;
    const isCompoundNumericEt =
      clean === 'et' &&
      hasActiveNumber &&
      !trailingPunct &&
      ((tensPart >= 20 &&
        tensPart <= 80 &&
        tensPart % 10 === 0 &&
        (nextClean === 'un' || nextClean === 'une')) ||
        (tensPart === 60 && nextClean === 'onze'));

    if (isCompoundNumericEt) {
      continue;
    }

    const val = SPOKEN_FRENCH_NUMBERS_MAP[clean];
    const isIsolatedArticleUnUne =
      (clean === 'un' || clean === 'une') &&
      (isIndefiniteArticleUnUneAt(i) ||
        (!hasActiveNumber &&
          !isMathNeighborAt(i - 1, i) &&
          !isMathNeighborAt(i + 1, i)));

    if (val !== undefined && !isIsolatedArticleUnUne) {
      if (val === 0) {
        // Pour préserver les zéros intercalaires après "virgule" (ex: "trois virgule zéro cinq" -> "3,05")
        flushAcc();
        out.push(`0${trailingPunct}`);
      } else if (val === 1000) {
        thousandsTotal += (currentChunk === 0 ? 1 : currentChunk) * 1000;
        currentChunk = 0;
        hasActiveNumber = true;
      } else if (val === 100) {
        currentChunk = (currentChunk === 0 ? 1 : currentChunk) * 100;
        hasActiveNumber = true;
      } else if (val === 20) {
        if (currentChunk % 100 === 4) {
          currentChunk = currentChunk - 4 + 80;
        } else {
          currentChunk += 20;
        }
        hasActiveNumber = true;
      } else {
        // Deux unités < 10 dictées consécutivement (ex: "trois virgule sept cinq" -> "7" puis "5")
        if (val < 10 && currentChunk > 0 && currentChunk % 10 !== 0) {
          flushAcc();
        }
        currentChunk += val;
        hasActiveNumber = true;
      }

      if (trailingPunct && val !== 0) {
        flushAcc(trailingPunct);
      }
    } else {
      flushAcc();
      out.push(tok);
    }
  }
  flushAcc();
  return out
    .join(' ')
    .replace(
      /(\d+)\s+virgule\s+(\d+(?:\s+\d+)*)/gi,
      (_m, intPart: string, decPart: string) =>
        `${intPart},${decPart.replace(/\s+/g, '')}`
    );
}

const FRENCH_STOPWORDS_SHORT = new Set([
  'le',
  'la',
  'les',
  'de',
  'des',
  'du',
  'un',
  'une',
  'et',
  'ou',
  'dans',
  'sur',
  'sous',
  'pour',
  'avec',
  'sans',
  'par',
  'que',
  'qui',
  'est',
  'sont',
  'ont',
  'aux',
  'ces',
  'cet',
  'cette',
  'son',
  'ses',
  'leur',
  'leurs',
  'plus',
  'moins',
  'tout',
  'tous',
]);

/**
 * « que » (et « lorsque », « puisque », « quoique ») s'élide devant une voyelle ou un h muet : « qu’il », « qu’elle »,
 * « qu’on », « qu’un ». Les mots qui commencent par une voyelle mais jamais d'élision (« onze », « oui », « yaourt »,
 * « yoga »…) et ceux à h aspiré (« huit », « héros ») restent avec « que ».
 */
const ELIDABLE_CONJUNCTION = /\b(qu|lorsqu|puisqu|quoiqu)e$/iu;
const STARTS_WITH_VOWEL_SOUND =
  /^(?:[aeiouyàâäéèêëîïôöùûüœæ]|h(?:omme|eure|iver|[ôo]tel|istoire|erbe|ypoth|abit|umain|[ôo]pital))/iu;
const NEVER_ELIDED = /^(?:onz|oui|ouate|yaourt|yacht|yoga|y[ée]ti|uhlan)/iu;

/** Colle un début de phrase et la phrase de l'enfant, avec l'élision (« …montrent qu’il reste », pas « que il »). */
export function joinStarterAndPhrase(starter: string, phrase: string): string {
  const head = starter.trimEnd();
  const tail = phrase.trimStart();
  if (ELIDABLE_CONJUNCTION.test(head) && STARTS_WITH_VOWEL_SOUND.test(tail) && !NEVER_ELIDED.test(tail)) {
    return `${head.slice(0, -1)}’${tail}`;
  }
  return `${head} ${tail}`;
}

/**
 * Supprime les accents pour permettre la recherche et l'auto-complétion phonétique/sans accent.
 */
export function stripDiacritics(input: string): string {
  return input.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

/**
 * Analyse les marqueurs d'incertitude épistémique et les pauses pleines (« euh... »)
 * conformément au Tome 7 (Pilier 1 : Prosodie & Linguistique -> Maîtrise Fragile).
 */
export function analyzeEpistemicUncertainty(rawInput: string): EpistemicUncertaintyReport {
  const uncertaintyMarkers: string[] = [];
  for (const pattern of EPISTEMIC_DOUBT_PATTERNS) {
    if (pattern.regex.test(rawInput)) {
      uncertaintyMarkers.push(pattern.label);
    }
  }

  const fillerMatches = rawInput.match(HESITATION_FILLER_REGEX);
  const hesitationFillersCount = fillerMatches ? fillerMatches.length : 0;

  const epistemicUncertaintyDetected =
    uncertaintyMarkers.length > 0 || hesitationFillersCount >= 2;

  return {
    epistemicUncertaintyDetected,
    uncertaintyMarkers,
    hesitationFillersCount,
    masteryConfidenceFlag: epistemicUncertaintyDetected ? 'FRAGILE_MASTERY' : 'CONFIDENT',
  };
}

/**
 * Moteur « Parle, je range » (Tome 1 & Tome 6 Jalon 3) :
 * Prend une dictée vocale brute ou 3 mots en mode Télégraphe (ex: "ulys cach sou mouton" ou "146-3,5=142,5"),
 * sécurise l'idée dans la Cale à Idées ⚓ et la structure en charpente de phrase 6e à trous (Mode Cordée 50/50)
 * en conservant 100 % des mots et du raisonnement de l'enfant.
 */
export function organizeSpokenOrTelegraphDraft(params: {
  rawDraft: string;
  preFilledStarter50Pct?: string;
  actionVerb?: string;
  subjectBridgeColor?:
    | 'ROUGE_MATHS'
    | 'BLEU_FRANCAIS'
    | 'JAUNE_HISTOIRE_GEO'
    | 'VERT_SVT'
    | 'ORANGE_PHYSIQUE_CHIMIE'
    | 'VERT_SVT_SCIENCES'
    | 'VIOLET_ANGLAIS'
    | 'GRIS_AUTRE';
}): ParleJeRangeResult {
  const rawTrimmed = params.rawDraft.trim();
  const epistemicReport = analyzeEpistemicUncertainty(rawTrimmed);

  // 1. Nettoyage complet de tous les marqueurs d'incertitude épistémique et pauses pleines ("euh", "peut-être", "je crois", "au hasard", etc.)
  const cleanedDoubt = rawTrimmed
    .replace(/(?<![\p{L}])peut[-\s]?[êe]tre(?:\s+que)?(?![\p{L}])/giu, '')
    .replace(/(?<![\p{L}])je\s+crois(?:\s+que)?(?![\p{L}])/giu, '')
    .replace(/(?<![\p{L}])(?:je\s+(?:ne\s+)?|j['’]\s*)sais\s+pas(?:\s+trop)?(?:\s+mais)?(?![\p{L}])/giu, '')
    .replace(/(?<![\p{L}])(?:je\s+ne\s+suis\s+)?pas\s+s[ûu]re?(?:\s+mais|\s+que)?(?![\p{L}])/giu, '')
    .replace(/(?<![\p{L}])on\s+dirait(?:\s+que)?(?![\p{L}])/giu, '')
    .replace(/(?<![\p{L}])au\s+hasard(?![\p{L}])/giu, '')
    .replace(/(?<![\p{L}])[cç]a\s+doit\s+[êe]tre(?![\p{L}])/giu, '')
    .replace(HESITATION_FILLER_REGEX, '');

  const withSpokenDigits = convertSpokenFrenchNumbersInMathContext(cleanedDoubt);

  const withoutFillers = withSpokenDigits
    // Fusionne "3 virgule 5" -> "3,5"
    .replace(/(\d+)\s+virgule\s+(\d+)/gi, '$1,$2')
    // Normalise 'x'/'X' utilisé comme signe de multiplication entre nombres ou parenthèses (ex: "73x2" ou "(48+25)x2")
    .replace(/(?<=[\d)])\s*[xX]\s*(?=[\d(])/g, ' × ')
    // Normalise "est égal à" / "c'est égal à" / "égal à" entre nombres (avec unité éventuelle préservée) ou parenthèses en " = "
    .replace(
      /(?<=[\d)])(\s*(?:mm|cm|dm|m|dam|hm|km|mg|g|kg|t|ml|cl|dl|l|s|min|h|euros?|€|°|%|m[èe]tres?|centim[èe]tres?|kilom[èe]tres?|millim[èe]tres?|d[ée]cim[èe]tres?|d[ée]cam[èe]tres?|hectom[èe]tres?|grammes?|milligrammes?|kilogrammes?|tonnes?|litres?|millilitres?|centilitres?|d[ée]cilitres?|degr[ée]s?|secondes?|minutes?|heures?|pourcents?)(?![\p{L}]))?\s+(?:(?:c['’]\s*est|est)\s+)?[ée]gal(?:e|es)?(?:\s+[àa])?\s+(?=(?:(?:moins|moin|plus)\s+|[+\-]?\s*)[\d(])/giu,
      '$1 = '
    )
    // 2. Pré-espacement des opérateurs mathématiques collés aux nombres ou parenthèses (ex: "146-3,5=142,5" -> "146 - 3,5 = 142,5")
    .replace(/(\d+(?:[.,]\d+)?|\))\s*([+\-×÷=*/])\s*(?=\d|\()/g, '$1 $2 ')
    .replace(/(\d+(?:[.,]\d+)?|\))\s*=/g, '$1 = ')
    .replace(/=\s*(\d+(?:[.,]\d+)?|\()/g, ' = $1')
    // Séparation chiffre collé à un mot-opérateur (ex: "146moin3,5" -> "146 moin 3,5")
    .replace(/(\d)([a-zA-ZÀ-ÿ])/g, '$1 $2')
    .replace(/([a-zA-ZÀ-ÿ])(\d)/g, '$1 $2')
    .replace(/\s+/g, ' ')
    .trim();

  // 3. Expansion télégraphique bienveillante mot par mot en préservant la ponctuation finale (ex: "ulysse," -> "Ulysse,")
  const rawTokens = withoutFillers.split(/\s+/).filter(Boolean);
  const isMathSideRawToken = (idx: number): boolean => {
    if (idx < 0 || idx >= rawTokens.length) return false;
    const neighbor = rawTokens[idx].replace(/[.,;:!?]+$/g, '');
    const cleanNeighbor = stripDiacritics(neighbor.toLowerCase());
    return (
      /\d/.test(neighbor) ||
      /^[()+\-×÷=*/]+$/.test(neighbor) ||
      (MATH_UNIT_TOKENS.has(cleanNeighbor) && idx > 0 && /\d/.test(rawTokens[idx - 1])) ||
      ((cleanNeighbor === 'moins' || cleanNeighbor === 'moin' || cleanNeighbor === 'plus') &&
        idx + 1 < rawTokens.length &&
        /\d/.test(rawTokens[idx + 1]))
    );
  };
  const expandedTokens = rawTokens.map((tok, idx) => {
    if (tok === '*' || tok === 'x' || tok === 'X') return '×';
    if (tok === '/') return '÷';
    const trailingPunctMatch = tok.match(/([.,;:!?]+)$/);
    const trailingPunct = trailingPunctMatch ? trailingPunctMatch[1] : '';
    const coreToken = trailingPunct ? tok.slice(0, -trailingPunct.length) : tok;
    const cleanLower = stripDiacritics(coreToken.toLowerCase());
    if (AMBIGUOUS_FRENCH_MATH_OPERATOR_WORDS.has(cleanLower)) {
      const leftIsMath = isMathSideRawToken(idx - 1);
      const rightIsMath = isMathSideRawToken(idx + 1);
      const prevClean =
        idx > 0
          ? stripDiacritics(rawTokens[idx - 1].toLowerCase().replace(/[.,;:!?]+$/g, ''))
          : '';
      const isUnarySign =
        (cleanLower === 'moins' || cleanLower === 'moin' || cleanLower === 'plus') &&
        (idx === 0 ||
          /^[=(+\-×÷*/]$/.test(prevClean) ||
          AMBIGUOUS_FRENCH_MATH_OPERATOR_WORDS.has(prevClean)) &&
        rightIsMath;
      const isTrailingOrLeadingEqual =
        (cleanLower === 'egal' || cleanLower === 'egale' || cleanLower === 'egales') &&
        (leftIsMath || rightIsMath) &&
        (idx === 0 || idx === rawTokens.length - 1 || (leftIsMath && rightIsMath));
      if (!(leftIsMath && rightIsMath) && !isUnarySign && !isTrailingOrLeadingEqual) {
        return tok;
      }
    }
    if (WHOLE_WORD_EXPANSIONS.has(cleanLower) && isAlreadyWrittenInFull(rawTokens, idx, cleanLower)) {
      return tok;
    }
    const mapped = TELEGRAPH_PHONETIC_MAP[cleanLower];
    if (mapped !== undefined) {
      return `${mapped}${trailingPunct}`;
    }
    return tok;
  });

  const expandedPhrase = expandedTokens
    .join(' ')
    .replace(/(\d+)\s+virgule\s+(\d+)/gi, '$1,$2')
    .replace(/(?<=(?:^|[=(×÷+\-])\s*)([+\-])\s+(?=\d)/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();

  // 4. Détection stricte d'une vraie opération mathématique entre deux nombres (autorise une unité physique optionnelle ex: "146 m - 3,5 m = 142,5 m" ou "4,5 km = 4 500 m")
  const mathUnitInlinePattern =
    '(?:mm|cm|dm|m|dam|hm|km|mg|g|kg|t|ml|cl|dl|l|s|min|h|euros?|€|°|%|m[èe]tres?|centim[èe]tres?|kilom[èe]tres?|millim[èe]tres?|d[ée]cim[èe]tres?|d[ée]cam[èe]tres?|hectom[èe]tres?|grammes?|milligrammes?|kilogrammes?|tonnes?|litres?|millilitres?|centilitres?|d[ée]cilitres?|degr[ée]s?|secondes?|minutes?|heures?|pourcents?)';
  const hasMathNumbers = new RegExp(
    String.raw`\d+(?:[.,]\d+)?(?:\s*${mathUnitInlinePattern}(?![\p{L}]))?\s*\)?\s*[+\-×÷=*/]\s*\(?\s*[+\-]?\s*\d+(?:[.,]\d+)?`,
    'iu'
  ).test(expandedPhrase);

  const starter = (params.preFilledStarter50Pct ?? '').trim();
  const isMathResultOnlyForEquationStarter =
    !hasMathNumbers &&
    !expandedPhrase.includes('=') &&
    starter.includes('=') &&
    /^\d+(?:[.,]\d+)?\b/.test(expandedPhrase);

  let assembledSentence = expandedPhrase;
  let scaffoldedTemplateText = '';
  const slots: ParleJeRangeSlot[] = [];

  if (hasMathNumbers) {
    const cleanMathPhrase = expandedPhrase.replace(/[.!?]+$/, '').trim();
    const parts = cleanMathPhrase.split('=').map((p) => p.trim()).filter(Boolean);
    const operationPart =
      parts.length > 1 ? parts.slice(0, -1).join(' = ') : parts[0] || cleanMathPhrase;
    const resultPart = parts.length > 1 ? parts[parts.length - 1] : '...';

    slots.push(
      {
        slotId: 'slot-calc',
        label: 'Ton opération posée',
        prefilledFromChild: operationPart,
        alternatives: [operationPart],
      },
      {
        slotId: 'slot-res',
        label: 'Résultat trouvé',
        prefilledFromChild: resultPart,
        alternatives: [resultPart],
      }
    );

    // Si l'amorce pré-remplie contient déjà un signe "=" (ex: "Longueur de grillage = 146 - 3,5 = "),
    // on ne garde que l'intitulé de grandeur avant le 1er "=" pour ne jamais dupliquer l'opération !
    const cleanMathPrefix = starter.includes('=')
      ? `${starter.split('=')[0].trim()} :`
      : starter
        ? `${starter.replace(/\s*[:=]\s*$/, '').trim()} :`
        : '';

    scaffoldedTemplateText = cleanMathPrefix
      ? `${cleanMathPrefix} [Opération : ${operationPart}] = [Résultat : ${resultPart}].`
      : `Calcul : [Opération : ${operationPart}] = [Résultat : ${resultPart}].`;

    assembledSentence = cleanMathPrefix
      ? `${cleanMathPrefix} ${operationPart} = ${resultPart}.`
      : `Calcul : ${operationPart} = ${resultPart}.`;
  } else if (isMathResultOnlyForEquationStarter) {
    const cleanResult = expandedPhrase.replace(/[.!?]+$/, '').trim();
    const starterWithoutTrailingEquals = starter.replace(/\s*=\s*$/, '').trim();
    slots.push({
      slotId: 'slot-res',
      label: 'Ton résultat',
      prefilledFromChild: cleanResult,
      alternatives: [cleanResult],
    });
    scaffoldedTemplateText = `${starterWithoutTrailingEquals} = [Résultat : ${cleanResult}].`;
    assembledSentence = `${starterWithoutTrailingEquals} = ${cleanResult}.`;
  } else {
    const contentWords = expandedTokens.filter((w) => w.length >= 2);
    const midpoint = Math.max(1, Math.ceil(contentWords.length / 2));
    const ideaPart1 = contentWords.slice(0, midpoint).join(' ') || expandedPhrase;
    const ideaPart2 = contentWords.slice(midpoint).join(' ');

    slots.push({
      slotId: 'slot-idea-1',
      label: 'Idée clé n°1 (tes mots)',
      prefilledFromChild: ideaPart1,
      alternatives: [ideaPart1],
    });

    if (ideaPart2) {
      slots.push({
        slotId: 'slot-idea-2',
        label: 'Suite de ton idée',
        prefilledFromChild: ideaPart2,
        alternatives: [ideaPart2],
      });
    }

    const baseStarter =
      starter.length > 0 && !starter.includes('=')
        ? starter.replace(/\.{2,}$/, '').trim()
        : 'On observe dans cet exercice que';

    const normalizedPhrase = stripDiacritics(expandedPhrase.toLowerCase());
    const normalizedStarter = stripDiacritics(baseStarter.toLowerCase());

    const hasTrailingEllipsis = /\.\.\.$/.test(expandedPhrase);
    const terminalPunct = hasTrailingEllipsis ? '...' : '.';

    if (normalizedPhrase.startsWith(normalizedStarter.slice(0, 12))) {
      assembledSentence =
        expandedPhrase.charAt(0).toUpperCase() +
        expandedPhrase.slice(1).replace(/[.!?]*$/, terminalPunct);
      scaffoldedTemplateText = `[Idée complète : ${assembledSentence}]`;
    } else {
      assembledSentence = `${joinStarterAndPhrase(baseStarter, expandedPhrase.replace(/[.!?]*$/, ''))}${terminalPunct}`;
      assembledSentence =
        assembledSentence.charAt(0).toUpperCase() + assembledSentence.slice(1);
      scaffoldedTemplateText = `${baseStarter} [${ideaPart1}]${
        ideaPart2 ? ` [${ideaPart2}]` : ''
      }${terminalPunct}`;
    }
  }

  assembledSentence = assembledSentence
    .replace(/\s+\./g, '.')
    .replace(/\.{4,}/g, '...')
    .replace(/(?<!\.)\.\.(?!\.)/g, '.')
    .replace(/:\s*:/g, ':');

  const reassuranceBanner = epistemicReport.epistemicUncertaintyDetected
    ? '⚓ Idée mise à l’abri dans la Cale ! J’ai noté ton petit doute (« ' +
      (epistemicReport.uncertaintyMarkers[0] ?? 'hésitation') +
      ' ») : ton idée est bien rangée, on la vérifie ensemble sans pression.'
    : '⚓ Idée mise à l’abri dans la Cale ! Tes mots sont rangés dans la charpente de phrase : tu n’as plus peur de les oublier.';

  return {
    rawCapturedIdea: rawTrimmed,
    cleanedIdeaWords: expandedTokens,
    scaffoldedTemplateText,
    slots,
    assembledSentence,
    epistemicReport,
    reassuranceBanner,
  };
}

/**
 * Extrait le vocabulaire sémantique de l'énoncé actif (noms propres, termes longs >= 4 lettres, grandeurs)
 * afin d'offrir une auto-complétion en 1 clic ou touche Tab sans avoir à recopier des mots difficiles (ex: Polyphème, stationnement).
 */
export function extractStatementSemanticVocabulary(
  statementText: string,
  extraKeywords: string[] = []
): SemanticAutocompleteSuggestion[] {
  const combinedText = `${statementText} ${extraKeywords.join(' ')}`;
  const rawTokens =
    combinedText.match(/[\p{L}\p{N}]+(?:['’.,-][\p{L}\p{N}]+)*/gu) ?? [];

  const seenNormalized = new Set<string>();
  const vocabulary: SemanticAutocompleteSuggestion[] = [];

  const FIXED_ELIDED_LOCUTIONS = new Set([
    "d'abord",
    "d'accord",
    "d'apres",
    "d'ailleurs",
    "aujourd'hui",
    "presqu'ile",
    "quelqu'un",
    "quelqu'une",
    "c'est-a-dire",
  ]);
  const ELISION_STOP_RESIDUES = new Set([
    'etait',
    'etaient',
    'avait',
    'avaient',
    'elle',
    'elles',
    'abord',
    'apres',
    'ailleurs',
    'est-a-dire',
  ]);

  for (const rawTok of rawTokens) {
    const rawNorm = stripDiacritics(rawTok.toLowerCase()).replace(/’/g, "'");
    const cleaned = FIXED_ELIDED_LOCUTIONS.has(rawNorm)
      ? rawTok.replace(/’/g, "'")
      : rawTok.replace(/^(?:lorsqu|jusqu|puisqu|quoiqu|qu|[ldnsjmtc])['’]/i, '');
    const hasDigits = /\d/.test(cleaned);
    if (cleaned.length < (hasDigits ? 2 : 4)) continue;

    const lower = cleaned.toLowerCase();
    if (FRENCH_STOPWORDS_SHORT.has(lower)) continue;

    const normalized = stripDiacritics(lower);
    if (ELISION_STOP_RESIDUES.has(normalized)) continue;
    if (seenNormalized.has(normalized)) continue;
    seenNormalized.add(normalized);

    const startsUppercase = /^[A-ZÀÂÄÉÈÊËÎÏÔÖÙÛÜÇ]/.test(cleaned);

    const category: SemanticAutocompleteSuggestion['category'] = hasDigits
      ? 'NUMBER_OR_UNIT'
      : startsUppercase || cleaned.length >= 9
        ? 'PROPER_NOUN_OR_KEY_TERM'
        : 'ACADEMIC_VOCABULARY';

    vocabulary.push({
      word: cleaned,
      normalizedPrefix: normalized,
      category,
      matchScore: (startsUppercase ? 30 : 10) + Math.min(20, cleaned.length),
    });
  }

  return vocabulary.sort((a, b) => b.matchScore - a.matchScore);
}

const AUTOCOMPLETE_PREFIX_REGEX =
  /((?:aujourd|presqu|quelqu)['’][\p{L}]*|d['’](?:ab|ac|ap|ai)[\p{L}]*|c['’]est-[\p{L}-]*|\d+,\d*|[\p{L}\p{N}]+(?:-[\p{L}\p{N}]*)*)$/iu;

/**
 * Retourne les suggestions d'auto-complétion sémantique correspondant au mot en cours de frappe sous le curseur.
 */
export function getSemanticAutocompleteSuggestions(params: {
  currentInputText: string;
  cursorIndex: number;
  statementText: string;
  extraKeywords?: string[];
  maxResults?: number;
}): {
  activePrefix: string;
  prefixStartIndex: number;
  suggestions: SemanticAutocompleteSuggestion[];
} {
  const { currentInputText, cursorIndex, statementText, extraKeywords = [], maxResults = 5 } = params;
  const textBeforeCursor = currentInputText.slice(0, cursorIndex);
  const match = textBeforeCursor.match(AUTOCOMPLETE_PREFIX_REGEX);

  const vocabulary = extractStatementSemanticVocabulary(statementText, extraKeywords);

  if (!match || match[1].replace(/[-'’]/g, '').length < 2) {
    return {
      activePrefix: '',
      prefixStartIndex: cursorIndex,
      suggestions: vocabulary.slice(0, maxResults),
    };
  }

  const activePrefix = match[1];
  const prefixStartIndex = cursorIndex - activePrefix.length;
  const normalizedTyped = stripDiacritics(activePrefix.toLowerCase()).replace(/’/g, "'");

  const matching = vocabulary.filter(
    (item) =>
      item.normalizedPrefix.startsWith(normalizedTyped) &&
      item.normalizedPrefix !== normalizedTyped
  );

  return {
    activePrefix,
    prefixStartIndex,
    suggestions: matching.slice(0, maxResults),
  };
}

/**
 * Insère le mot suggéré par l'auto-complétion sémantique exactement à la position du curseur.
 */
export function applySemanticAutocompleteAtCursor(params: {
  currentInputText: string;
  cursorIndex: number;
  selectedWord: string;
}): {
  updatedText: string;
  newCursorIndex: number;
} {
  const { currentInputText, cursorIndex, selectedWord } = params;
  const textBeforeCursor = currentInputText.slice(0, cursorIndex);
  const textAfterCursor = currentInputText.slice(cursorIndex);

  const match = textBeforeCursor.match(AUTOCOMPLETE_PREFIX_REGEX);
  if (match) {
    const prefixStart = cursorIndex - match[1].length;
    const beforePrefix = currentInputText.slice(0, prefixStart);
    const needsTrailingSpace = !/^[\s.,;:!?)}\]]/.test(textAfterCursor);
    const inserted = `${selectedWord}${needsTrailingSpace ? ' ' : ''}`;
    const updatedText = `${beforePrefix}${inserted}${textAfterCursor}`;
    return {
      updatedText,
      newCursorIndex: beforePrefix.length + inserted.length,
    };
  }

  const needsLeadingSpace =
    textBeforeCursor.length > 0 && !/[\s'’]$/u.test(textBeforeCursor);
  const inserted = `${needsLeadingSpace ? ' ' : ''}${selectedWord} `;
  const updatedText = `${textBeforeCursor}${inserted}${textAfterCursor}`;
  return {
    updatedText,
    newCursorIndex: textBeforeCursor.length + inserted.length,
  };
}

const ACTION_VERBS_SET = new Set([
  'calcule',
  'calculer',
  'deduis',
  'deduire',
  'explique',
  'expliquer',
  'justifie',
  'justifier',
  'releve',
  'relever',
  'convertis',
  'convertir',
  'trace',
  'tracer',
  'construis',
  'construire',
  'compare',
  'comparer',
  'trouve',
  'trouver',
  'identifie',
  'identifier',
  'cite',
  'citer',
]);

/**
 * Découpe un texte en jetons pour la lecture TTS Karaoké Douce (synchronisation mot à mot + rôles visuels).
 */
export function tokenizeTextForKaraokeTts(
  text: string,
  speechRate: number = 0.85
): KaraokeToken[] {
  const tokens: KaraokeToken[] = [];
  const regex = /\S+/g;
  let match: RegExpExecArray | null;
  let runningMs = 0;
  let idx = 0;

  const rateFactor = Math.max(0.6, Math.min(1.5, speechRate));

  while ((match = regex.exec(text)) !== null) {
    const word = match[0];
    const startCharIndex = match.index;
    const endCharIndex = startCharIndex + word.length;
    const cleanWord = word.replace(/^[.,;:!?()"«»[\]]+|[.,;:!?()"«»[\]]+$/g, '');
    const normalized = stripDiacritics(cleanWord.toLowerCase());

    let role: KaraokeToken['role'] = 'NORMAL';
    if (ACTION_VERBS_SET.has(normalized)) {
      role = 'ACTION_VERB';
    } else if (
      /\d/.test(cleanWord) ||
      /^(km|hm|dam|m|dm|cm|mm|€|%|kg|g|h|min|s)$/i.test(cleanWord) ||
      /^[+\-×÷=*/<>]$/.test(cleanWord)
    ) {
      role = 'NUMBER_OR_UNIT';
    } else if (cleanWord.length >= 8 || /^[A-ZÀÂÄÉÈÊËÎÏÔÖÙÛÜÇ]/.test(cleanWord)) {
      role = 'KEY_CONCEPT';
    }

    const hasPunctuationPause = /[.,;:!?]$/.test(word);
    const rawDuration =
      (220 + cleanWord.length * 36 + (hasPunctuationPause ? 180 : 0)) / rateFactor;
    const estimatedDurationMs = Math.round(rawDuration);

    tokens.push({
      index: idx++,
      word,
      cleanWord,
      startCharIndex,
      endCharIndex,
      role,
      estimatedStartMs: runningMs,
      estimatedDurationMs,
    });

    runningMs += estimatedDurationMs;
  }

  return tokens;
}

/**
 * Retourne l'état du Clavier-Radar Visuel AZERTY pour guider le regard de l’enfant sans baisser la tête.
 */
export function getVisualRadarKeyState(targetChar: string): {
  guidance: AzertyRadarGuidance;
  highlightedKeyLabel: string;
} {
  const guidance = getKeyboardRadarGuidance(targetChar);
  const digitToTopRow: Record<string, string> = {
    '1': '&',
    '2': 'é',
    '3': '"',
    '4': "'",
    '5': '(',
    '6': '-',
    '7': 'è',
    '8': '_',
    '9': 'ç',
    '0': 'à',
  };

  const highlightedKeyLabel =
    digitToTopRow[targetChar] ??
    (targetChar === ' ' ? 'ESPACE' : targetChar.toUpperCase());

  return {
    guidance,
    highlightedKeyLabel,
  };
}
