/**
 * Le découpage d'un énoncé en consignes, partagé par le découpeur de devoirs (une étape par consigne) et par l'aperçu du parent
 * (« Consignes repérées » : l'indice de charge du support compte les consignes avec ce même découpage, il ne peut donc plus
 * contredire les étapes).
 * Aucun import d'autre moteur que les listes de verbes, les points d'abréviation, le texte collé et les outils d'expressions (`regexp-at`) : ce module est une base.
 */

import { recomposePastedHomework } from '../pasted-text';
import {
  ACTION_VERB_SOURCE,
  CLAUSE_START_VERB_SOURCE,
  actionVerbAt,
  breakFlatDashNumbering,
  clauseStartVerbAt,
  clauseStartVerbEnd,
  consigneVerbAt,
  consigneVerbMatchAt,
  expandInfinitiveLists,
  HOMEWORK_ENTRY,
  ENTRY_INFINITIVES,
  HOMEWORK_ENTRY_BODY,
  HOMEWORK_ENTRY_NOUNS,
  PARENTHESIZED_WORDS,
  TO_DO_INFINITIVES,
  TO_DO_TAIL_START,
} from './action-verbs';
import { maskAbbreviationDots, unmaskDots } from './abbreviation-dots';
import { lazily, plainFinder, prefixFinder, splitAtMatches, stickyMatchAt, stickyTestAt, type SplitFinder } from './regexp-at';

export function capitalizeFirst(text: string): string {
  return text.length === 0 ? text : text.charAt(0).toUpperCase() + text.slice(1);
}

/**
 * Le travail du cahier de textes écrit comme un nom : « Lecture du chapitre 2 de … », « Révision de la leçon 4 », « Préparation de l'exposé », « Calcul mental : … ».
 * C'est du travail pour l'enfant, comme « Leçon 4 à apprendre » : sans cette règle la phrase passait pour une introduction et disparaissait dès qu'une
 * autre phrase avait un verbe. Le nom ne compte que devant « de », « du », « des » ou « sur » (« Lecture : le loup et l'agneau » est un titre).
 */
const NOMINAL_WORK_SOURCE =
  "(?:lecture|relecture|r[ée]vision|apprentissage|pr[ée]paration|correction|r[ée]daction|recopiage|r[ée]citation|recherches?|observation|[ée]tude|entra[îi]nement|r[ée]sum[ée]|dissertation)(?=(?:\\s+(?:(?:de\\s+la|de\\s+l['’]|du|des|d['’]|de|sur|[àa]\\s+la|au|aux)|\\d+\\s*(?:lignes?|pages?|phrases?|mots|minutes?))|\\s*:\\s*(?:chap(?:itres?)?\\.?\\s*\\d|pages?\\s*\\d|pp?\\.?\\s*\\d))(?![\\p{L}]))|calcul\\s+mental(?![\\p{L}])";
const NOMINAL_WORK = new RegExp(
  `^(?:(?:la|le|l['’]|une?|ma|mon)\\s*(?=(?:lecture|relecture|r[ée]vision|apprentissage|pr[ée]paration|r[ée]daction|recopiage|r[ée]citation|recherches?|observation|[ée]tude|entra[îi]nement|r[ée]sum[ée]|dissertation)(?![\\p{L}])))?(${NOMINAL_WORK_SOURCE})`,
  'iu'
);
const NOMINAL_WORK_VERB: Record<string, string> = {
  lecture: 'Lire',
  relecture: 'Relire',
  revision: 'Réviser',
  apprentissage: 'Apprendre',
  preparation: 'Préparer',
  correction: 'Corriger',
  redaction: 'Rédiger',
  resume: 'Résumer',
  dissertation: 'Rédiger',
  recopiage: 'Recopier',
  recitation: 'Réciter',
  recherche: 'Rechercher',
  recherches: 'Rechercher',
  observation: 'Observer',
  etude: 'Étudier',
  entrainement: 'S’entraîner',
  'calcul mental': 'Calculer',
};
const nominalWorkVerb = (text: string): string | null => {
  const noun = NOMINAL_WORK.exec(text)?.[1];
  if (!noun) return null;
  return NOMINAL_WORK_VERB[noun.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/gu, '').replace(/\s+/gu, ' ')] ?? null;
};

/**
 * Un devoir qui n'est que le nom de son travail, sans verbe : « Leçon 4 », « Contrôle », « Dictée », « Poème ». Le découpage lui donnait l'étape « Identifie »,
 * un verbe de lecture de problème (« Identifie : Leçon 4 ») qui ne dit rien à faire. Un cahier de textes écrit ainsi veut dire ce que l'élève en fait d'habitude :
 * la leçon et le poème s'apprennent, le contrôle se révise, la dictée se prépare, le devoir maison se fait. Rien d'autre n'est deviné : dès qu'un mot s'ajoute
 * (« Leçon 4 page 12 », « Dictée du loup »), la phrase garde l'étape d'avant.
 */
const BARE_WORK_LABEL_VERB: ReadonlyArray<readonly [RegExp, string]> = [
  [/^(?:le[cç]ons?|cours|po[èe]mes?|po[ée]sies?|r[ée]citations?|vocabulaire|conjugaison)$/u, 'Apprendre'],
  [/^(?:contr[ôo]les?|interrogations?|[ée]valuations?|ds|devoirs? surveill[ée]s?)$/u, 'Réviser'],
  [/^(?:dict[ée]es?|expos[ée]s?)$/u, 'Préparer'],
  [/^(?:dm|devoirs? maison)$/u, 'Faire'],
];
export function bareWorkLabelVerb(text: string): string | null {
  const label = text
    .trim()
    .replace(/[\s.:;!]+$/u, '')
    .replace(/^(?:(?:la|le|une?|ma|mon|mes)\s+|l['’]\s*)/iu, '')
    .replace(/\s+(?:n°\s*|no\s*|num[ée]ro\s*)?\d{1,2}$/iu, '')
    .toLowerCase()
    .replace(/\s+/gu, ' ');
  return BARE_WORK_LABEL_VERB.find(([pattern]) => pattern.test(label))?.[1] ?? null;
}

/** Les matières et rubriques abrégées d'un message tapé vite : « angl ex 2 p 17 », « fr conjugaison fiche 5 ». */
const SUBJECT_ABBREVIATIONS = [
  // (« hist geo lire pages 42-43 » : deux mots pour une matière.)
  'hist(?:oire)?[- ]g[ée]o(?:graphie)?', 'angl?', 'anglais', 'maths?', 'mat', 'fr', 'fran[cç]?', 'fran[cç]ais', 'hg', 'hist', 'histoire',
  'g[ée]o', 'svt', 'sci', 'sciences?', 'techno', 'tech', 'phys', 'physique', 'chimie', 'arts?', 'pla', 'mus', 'musique', 'eps', 'sport',
  'all', 'esp', 'lat', 'conj', 'conjugaisons?', 'gram', 'grammaire', 'orth', 'orthographe', 'vocab', 'vocabulaire', 'lecture', 'po[ée]sie',
  'dict[ée]e', 'r[ée]dac', 'calcul', 'g[ée]om', 'g[ée]om[ée]trie',
];
const SUBJECT_ABBREVIATION_SOURCE = SUBJECT_ABBREVIATIONS.join('|');
/** Le livre où se trouve l'exercice : « Workbook page 19 exercises 2 and 3 », « Manuel p 45 ex 3 », « Cahier d'activités ex 2 p 16 ». */
const BOOK_WORD =
  "(?:sb|wb|work\\s*book|text\\s*book|course\\s*book|student['’]?s\\s+book|activity\\s+book|manuel|livre|cahier(?:\\s+d['’](?:exercices|activit[ée]s))?|fichier|dossier|fiche)";
/** Un nombre écrit en lettres (« trois », « quarante-deux », « soixante et onze ») : ce que la dictée écrit à la place de « 3 », « 42 », « 71 ». */
const NUMBER_ATOM = 'un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille';
const NUMBER_WORD = `(?:${NUMBER_ATOM})(?:[- ](?:et[- ])?(?:${NUMBER_ATOM}))*(?![\\p{L}])`;

/** Les mots qui donnent le numéro d'un travail du manuel : « Exercice 4 », « Ex 4 », « Activité 2 », « Exercise 5 », « Activity 3 ». */
const REFERENCE_WORDS = 'exercices?|exercises?|exos?|ex|act|activit[ée]s?|activity|activities|probl[èe]mes?|fiches?|[ée]crit|oral|questions?';
/** Le début d'une référence : « exercice 4 », « ex. n° 4 », « fiche 5 », « fiche de calcul mental n° 6 ». */
const REFERENCE_HEAD = `(?:${REFERENCE_WORDS})\\.?\\s*(?:(?:de|d['’]|du)\\s*[\\p{L}'’ -]{1,30}?\\s*(?=\\d|n°))?(?:\\d|n°)`;

/** Les verbes de consigne (impératif, infinitif, « vous »), sans bornes : voir `ACTION_VERB_SOURCE` (partagé avec le TCLI), `ACTION_VERB_REGEX` et `matchActionVerb`. */
const ACTION_VERB_REGEX = new RegExp(`(?<![\\p{L}])(${ACTION_VERB_SOURCE})(?![\\p{L}])`, 'iu');
const ACTION_VERB_GLOBAL_REGEX = new RegExp(ACTION_VERB_REGEX.source, 'giu');

/**
 * Le verbe ouvre la phrase ou la proposition (« Calcule… », « …, calcule… », « …et justifie… ») : il n'a pas de sujet
 * devant lui, c'est donc un impératif. « Un rectangle mesure 12 cm » ou « Paul trouve 12 billes » disent la même forme
 * (« mesure », « trouve »), mais avec un sujet : c'est l'énoncé, pas une consigne.
 */
const IMPERATIVE_VERB_REGEX = new RegExp(
  `(?:^|(?<=[,;:(\\n]\\s*)|(?<=(?<![\\p{L}])(?:et|puis|ensuite|enfin|alors|donc)\\s+))(${ACTION_VERB_SOURCE})(?![\\p{L}])`,
  'iu'
);

const SKILL_GOAL = /(?<![\p{L}])(?:savoir|[êe]tre\s+capable\s+d[e’']|capable\s+d[e’'])\s*(\p{L}+)/giu;
/** « Rappelez-vous que mardi nous avons une sortie », « Notez bien que le contrôle est jeudi », « Retenez que… » : une annonce, pas un travail (le verbe devant « que » est masqué, mêmes positions). */
const ANNOUNCEMENT_SOURCE = '(?:rappel(?:le|ez|er)(?:-(?:toi|vous|nous))?|souviens-toi|souvenez-vous|notez|note|sachez|sache|retenez|retiens|n[’\']\\s*oublie[zr]?\\s+pas)(?:\\s+bien)?';
// (« n'oubliez pas qu'on a une sortie » : « qu' » devant une voyelle est « que » ; « n'oubliez pas de signer » reste une consigne.)
const ANNOUNCEMENT_AT_START = new RegExp(`^${ANNOUNCEMENT_SOURCE}(?=\\s+qu(?:e(?![\\p{L}])|['’]))`, 'iu');
const ANNOUNCEMENT = new RegExp(`(?<![\\p{L}])${ANNOUNCEMENT_SOURCE}(?=\\s+qu(?:e(?![\\p{L}])|['’]))`, 'giu');
/**
 * Le verbe de consigne d'un texte tel qu'il est écrit, ou `null`. Un impératif ne compte que s'il n'a pas de sujet
 * devant lui ; un infinitif ou un « vous » (« calculer », « calculez ») compte partout, car il ne se confond pas avec
 * « il mesure ».
 */
function matchActionVerb(rawText: string): { word: string; index: number } | null {
  // « Les élèves (écouter) la maîtresse » : le verbe entre parenthèses est à conjuguer, ce n'est pas la consigne (mêmes positions).
  const text = rawText
    .replace(PARENTHESIZED_WORDS, (written) => ' '.repeat(written.length))
    // « Contrôle vendredi : savoir tracer une médiatrice » : ce qu'il faut savoir faire n'est pas un travail à faire (même positions).
    .replace(SKILL_GOAL, (written: string, verb: string) => `${written.slice(0, written.length - verb.length)}${' '.repeat(verb.length)}`)
    .replace(ANNOUNCEMENT, (written: string) => ' '.repeat(written.length));
  let best: { word: string; index: number } | null = null;
  const imperative = IMPERATIVE_VERB_REGEX.exec(text);
  if (imperative) {
    best = { word: imperative[1], index: imperative.index + imperative[0].length - imperative[1].length };
  }
  for (const match of text.matchAll(ACTION_VERB_GLOBAL_REGEX)) {
    if (!/(?:er|ez)$/iu.test(match[1])) continue;
    if (!best || match.index < best.index) best = { word: match[1], index: match.index };
    break;
  }
  return best;
}

/**
 * « les écrire », « la coller », « l'envoyer » : un pronom devant un infinitif ouvre aussi une consigne (« …puis les écrire à l'infinitif »,
 * « …et l'envoyer par l'ENT »). Seul l'infinitif se lit ainsi : « la place », « le compte » ou « la mesure » sont des noms.
 */
const CLITIC_BEFORE_INFINITIVE =
  "(?:(?:la|le|les|lui|leur|y)\\s+|l['’]\\s*)(?=\\p{L}+(?:er|ir|dre|ttre|ire|uire|oir|aire|ivre)(?![\\p{L}]))";

/**
 * Un infinitif ou un « vous » qui ouvre la phrase devant son complément (« Soigner l'écriture », « Peaufinez votre texte ») est une consigne, même si la liste
 * des verbes ne le connaît pas encore : aucun nom ne s'écrit « Soigner l'… ». Chaque nouveau lot de devoirs en trouvait un de plus (« Soigner », « Disséquer »,
 * « Photographier », « Modifier »…) ; les verbes d'état (« avoir », « être », « pouvoir »…) et de goût (« aimer le chocolat ») n'en sont pas. « des » n'ouvre pas
 * cette règle (« Centre des impôts », « Cahier des charges » restent des noms) ; les autres déterminants ne suivent jamais un nom.
 */
const GENERIC_DETERMINER =
  "(?:(?:le|la|les|un|une|ton|ta|tes|mon|ma|mes|ses|son|sa|ce|cet|cette|ces|chaque|tous|toutes|leur|leurs|votre|vos|notre|nos)(?![\\p{L}])|l['’])";
const GENERIC_INFINITIVE =
  `(?!(?:avoir|pouvoir|devoir|vouloir|savoir|falloir|vivre|exister|sembler|aimer|adorer|d[ée]tester|pr[ée]f[ée]rer|esp[ée]rer|lecture|[ée]criture|nature|structure|culture|figure|aventure|peinture|sculpture|litt[ée]rature|couverture|ouverture|temp[ée]rature|signature|fracture|habiter)(?![\\p{L}]))\\p{L}{3,}(?:er|ir|re|ez)(?![\\p{L}])(?=\\s+${GENERIC_DETERMINER})`;

/**
 * Verbes de consigne qui ne comptent qu'en tête de phrase (« Donne… », « Entoure… » : « en donne un tiers » n'est pas une
 * consigne). La liste est celle du TCLI (`CLAUSE_START_VERB_SOURCE`) : un seul endroit à tenir à jour.
 */
/**
 * « Il faut que tu apprennes la leçon », « Faut que je rende le DM » : à l'oral on tourne souvent la consigne au subjonctif. Le verbe, conjugué, ne se laisse pas
 * ramener à l'infinitif : c'est la phrase entière qui ouvre la consigne (« Il faut que tu apprennes la leçon cinq »).
 */
// (« que j'apprenne » : « j' » est le « je » élidé, que l'apostrophe soit tapée ou non.)
const SUBJUNCTIVE_PRONOUN = `(?:(?:tu|vous|je|on|il|elle|élève)\\s+|j(?:['’]\\s*|\\s+))(?:(?:l|m|t|s)(?:['’]\\s*|\\s+)|(?:le|la|les|me|te|se|nous|lui|y|en)\\s+)?`;
// (Derrière « que tu répondes », « que tu fasses » vient un déterminant, un nombre, ou une préposition : « aux questions », « en classe », « pour lundi ».)
const SUBJUNCTIVE_TAIL = `${SUBJUNCTIVE_PRONOUN}\\p{L}+(?:\\s+(?:${GENERIC_DETERMINER}|\\d|(?:aux?|des|du|à|de|d['’]|en|sur|dans|pour|avec|${NUMBER_ATOM})(?![\\p{L}\\d]))|\\s*(?:$|[.,;!?]))`;
/** Celui qui demande : « veut que », « le prof d'anglais veut que », « Mme Martin demande que ». */
const SUBJUNCTIVE_ASKER =
  `(?:(?:(?:(?:le|la|mon|ma|notre|ton|ta|son|sa)\\s+|l['’]\\s*)?(?:prof(?:esseure?)?|ma[iî]tre(?:sse)?|mme|madame|monsieur|m\\.)(?:\\s+\\p{L}+(?:['’]\\p{L}+)?){0,3}?\\s+)?(?:veut|voudrait|demande|souhaite|attend|exige)|(?:je\\s+|j['’]\\s*)(?:voudrais|aimerais|souhaiterais|veux|souhaite|demande|attends|exige))`;
const SUBJUNCTIVE_HEAD =
  `(?:(?:il\\s+faut|faut|il\\s+faudra)(?:\\s+(?:aussi|encore|bien|également))*|${SUBJUNCTIVE_ASKER})(?=\\s+qu(?:e\\s+|['’]\\s*|\\s+)${SUBJUNCTIVE_TAIL})|qu(?:e)?(?=(?:\\s+|['’]\\s*)${SUBJUNCTIVE_TAIL})`;
/** Le verbe au subjonctif d'une telle consigne (« qu'elle écrive 10 phrases » : « écrive »), pour le nommer à l'enfant. */
const SUBJUNCTIVE_VERB = new RegExp(`qu(?:e\\s+|['’]\\s*|\\s+)${SUBJUNCTIVE_PRONOUN}(\\p{L}+)`, 'iu');
const SUBJUNCTIVE_ASKER_END = /(?:^qu(?:e)?|(?<![\p{L}])(?:faut|faudra|faudrait|veut|voudrait|demande|souhaite|attend|exige|voudrais|aimerais|souhaiterais|veux|attends))$/iu;
// (« Décorez-le », « Range-la », « Mets-les » : un impératif suivi de son pronom, même d'un verbe que les listes ne connaissent pas.)
const IMPERATIVE_WITH_CLITIC = '\\p{L}{3,}(?:e|es|ez|s)-(?:le|la|les)';
const SENTENCE_START_VERB_REFERENCE_SOURCE = `^(?:${CLITIC_BEFORE_INFINITIVE})?(${CLAUSE_START_VERB_SOURCE}|${GENERIC_INFINITIVE}|${SUBJUNCTIVE_HEAD}|${IMPERATIVE_WITH_CLITIC})(?![\\p{L}])`;
/** L'expression d'origine (elle recopiait la liste des verbes de tête de proposition), construite à la demande : la référence de `devoir-decoupage-identique.test.ts`. */
export const sentenceStartVerbReference = lazily(() => new RegExp(SENTENCE_START_VERB_REFERENCE_SOURCE, 'iu'));

// Les expressions lues à une position (`y`) : elles voient le texte entier, comme un regard en avant, et ne recopient aucune liste de verbes.
const GENERIC_INFINITIVE_AT = lazily(() => new RegExp(GENERIC_INFINITIVE, 'iuy'));
const REFERENCE_HEAD_AT = lazily(() => new RegExp(REFERENCE_HEAD, 'iuy'));
const HOMEWORK_ENTRY_BODY_AT = lazily(() => new RegExp(HOMEWORK_ENTRY_BODY, 'iuy'));
const CLITIC_BEFORE_INFINITIVE_AT = lazily(() => new RegExp(CLITIC_BEFORE_INFINITIVE, 'iuy'));
/** Les débuts de phrase que les listes de verbes ne disent pas : un infinitif devant son complément, un subjonctif, un impératif suivi de son pronom (dans cet ordre). */
const SENTENCE_START_OTHER_VERBS_AT = lazily(() => [
  new RegExp(`${GENERIC_INFINITIVE}(?![\\p{L}])`, 'iuy'),
  new RegExp(`(?:${SUBJUNCTIVE_HEAD})(?![\\p{L}])`, 'iuy'),
  new RegExp(`(?:${IMPERATIVE_WITH_CLITIC})(?![\\p{L}])`, 'iuy'),
]);
/** Le verbe qui ouvre `text` à `index` (groupe capturé de l'expression d'origine), ou `null`. */
function sentenceStartVerbAt(text: string, index: number): string | null {
  const clauseEnd = clauseStartVerbEnd(text, index);
  if (clauseEnd >= 0) return text.slice(index, clauseEnd);
  for (const other of SENTENCE_START_OTHER_VERBS_AT()) {
    const match = stickyMatchAt(other, text, index);
    if (match !== null) return match[0];
  }
  return null;
}
/**
 * Le verbe qui ouvre la phrase (précédé ou non d'un pronom devant un infinitif : « les écrire »), tel que l'écrit le texte, ou `null` : le groupe capturé de l'expression
 * d'origine, qui essayait d'abord le pronom puis, à défaut, le verbe seul.
 */
export function sentenceStartVerb(text: string): string | null {
  const clitic = stickyMatchAt(CLITIC_BEFORE_INFINITIVE_AT(), text, 0);
  if (clitic !== null) {
    const verb = sentenceStartVerbAt(text, clitic[0].length);
    if (verb !== null) return verb;
  }
  return sentenceStartVerbAt(text, 0);
}

/**
 * Verbes coordonnés qui ouvrent une nouvelle étape (« …, déduis… », « …et justifie… », « …puis simplifie… »). Tous les verbes
 * de consigne du TCLI en font partie (« …puis écris la réponse ») : les deux listes ne divergent plus.
 */
const COORDINATED_VERB_SOURCE = `(?:(?:simplifi|v[ée]rifi|d[ée]termin|d[ée]montr)(?:e|er|ez)|${ACTION_VERB_SOURCE})(?=$|[^\\p{L}])`;

/** Marqueurs de liste : « 1) », « 1°) », « 1. », « 1- », « a) », « (a) », « ① », « 1/ » (suivi d'un mot : « 3/4 » est une fraction). */
const LIST_MARKER_SOURCE =
  '(?:[1-9]\\s*(?:\\.(?!\\d)|°?\\s*\\))|[1-9]\\/(?=\\s+\\p{L})|\\(\\s*[a-d1-9]\\s*\\)|[a-d]\\s*\\)' +
  // « Réponds : a. Où se passe la scène ? b. Que cherche le personnage ? » : une lettre suivie d'un point, devant un mot, ouvre un élément (au début d'une phrase seulement : `AFTER_BOUNDARY`). Devant un nombre (« a. 12 + 8 »), elle reste ce qu'elle était.
  '|[a-d]\\.(?=\\s+\\p{L})' +
  // « 1- Lire le texte », « 2 – Répondre aux questions » (un tiret derrière le numéro, puis un mot : « 5 - 3 » est une soustraction) et « ① Lire… ».
  '|[1-9]\\s*[-–—](?=\\s+\\p{L}{2})|[\\u2460-\\u2473\\u2776-\\u277F])';
/**
 * Un marqueur n'en est un qu'en début de texte ou de phrase : « 4. » dans « Calcule 3 + 4. Puis… » est un opérande. Un « ; » entre
 * parenthèses n'est pas une fin de phrase : « A(2 ; 3) et B(5 ; 1) » (le regard en arrière est borné, il ne parcourt pas tout l'énoncé).
 */
const AFTER_BOUNDARY = '(?<=^\\s*|[.?!:]\\s+|\\n\\s*|(?<!\\([^()]{0,120});\\s+)';
/** « 4) » dans « (5 + 4) × 2 » ferme une parenthèse : ce n'est pas un marqueur. */
const OUTSIDE_PARENS = '(?<!\\([^()]*)';

/**
 * Les puces d'une liste collée depuis un document : « - », « – », « • », « * », « ● », « ➢ », « ✓ »… et celles qu'un document Word ou un PDF
 * colle sous forme de signe privé (zone U+F000 à U+F0FF des polices Symbol et Wingdings : la puce ronde de Word devient U+F0B7 et s'affiche
 * en carré vide). Les cases « □ » et « ☐ » n'en sont pas : « Complète : □ + 4 = 9 » les emploie comme trou à remplir.
 */
const PRIVATE_USE_BULLETS = `${String.fromCharCode(0xf000)}-${String.fromCharCode(0xf0ff)}`;
/** Les flèches d'un cahier de textes tapé à la main (« → Apprendre la leçon », « -> Faire l'exercice », « => Relire ») ouvrent aussi un élément de liste. */
const ARROW_BULLETS = '→⇒⇨➔➜➝➞➡⟶⮕';
const BULLET = `(?:[-–—•*▪◦‣⁃●○✓✔➢➤►▸☐☑☒${PRIVATE_USE_BULLETS}${ARROW_BULLETS}]|-+>|=+>|>)`;
const LEADING_BULLET = new RegExp(`^${BULLET}\\s+`, 'u');
/** Un morceau d'énoncé qui ouvre un élément de liste : « 1) », « a) », « - », « • ». */
const startsAsListItem = (segment: string): boolean => LEADING_LIST_MARKER.test(segment) || LEADING_BULLET.test(segment);
/** Les retours à la ligne d'un énoncé collé deviennent des espaces dans ce qu'on montre à l'enfant. */
export const flattenLines = (text: string): string => text.replace(/\s*\n\s*/gu, ' ');

/**
 * Les mots qui ouvrent un complément de tête de phrase : « Pour chaque phrase, … », « Dans le texte, … », « Sur ton cahier, … »,
 * « Après avoir lu le texte, … », « Une fois le texte lu, … », « Quand tu as fini, … » (« Si… » et « Quand Léa… » portent des données du
 * problème : ils ne sont pas coupés).
 */
const LEADING_COMPLEMENT =
  "(?:pour|dans|sur|avec|en|à|au|aux|selon|d['’]après|grâce|par|chez|sous|entre|apr[èe]s|avant|pendant|durant|une\\s+fois|(?:quand|lorsque|d[èe]s\\s+que)\\s+tu)";

/**
 * Une alternative de la découpe qui porte un verbe de consigne. L'expression d'origine la recopiait avec les listes de verbes dans un regard en avant
 * (`reference`, qui reste la définition de ce qu'elle veut dire) ; `find` la cherche avec un préfixe court et lit le verbe avec `consigneVerbAt`
 * (`action-verbs` : une seule liste compilée pour tout le moteur). Les deux disent la même chose : `devoir-decoupage-identique.test.ts` le vérifie sur le banc des devoirs.
 */
interface VerbAlternative {
  reference: string;
  find: SplitFinder;
}

/** Où une coupure laisse la suite des blancs derrière elle : le regard en avant d'une alternative commence toujours par autre chose qu'un blanc. */
const afterLeadingBlanks = (match: RegExpExecArray): number => match.index + (match[0].length - match[0].trimStart().length) + 1;

// Un retour à la ligne devant une puce (« - Calcule… », « • Calcule… »), devant un verbe de consigne ou devant une référence d'exercice
// (« Ex 12 p 85⏎Ex 14 p 86 ») ouvre une consigne : une liste collée sans point (« Calcule le périmètre⏎Calcule son aire ») n'est pas
// une seule phrase.
// Une courte étiquette suivie d'une consigne (« Contenu du travail : Réaliser… », « Exercise A: Put… », « Travail à rendre pour le 19/10 : dessiner… »)
// ouvre aussi une consigne : sans cela le verbe, au milieu de la phrase, n'est plus reconnu et toute la ligne passe pour une introduction.
const LINE_BREAK_BULLET = `(?:${BULLET}\\s+)`;
const LINE_BREAK_VERB = `(?:(?:${ACTION_VERB_SOURCE}|${CLAUSE_START_VERB_SOURCE}|${GENERIC_INFINITIVE})(?![\\p{L}]))`;
const LINE_BREAK_REFERENCE = `(?:(?:${BOOK_WORD}\\s*)?(?:(?:pp?\\.?|pages?)\\s*\\d+\\s*)?${REFERENCE_HEAD})`;
const LINE_BREAK_QUESTION = '(?:questions?\\s*(?:n°\\s*)?\\d{1,2}\\s*[:.)\\-–—])';
const LINE_BREAK_ENTRY = `(?:${HOMEWORK_ENTRY_BODY})`;
const LINE_BREAK_NOMINAL = `(?:${NOMINAL_WORK_SOURCE})`;
const LINE_BREAK_LABEL = '[^\\n:.?!]{2,40}:[^\\S\\n]*';
const LINE_BREAK_LABELLED_VERB = `(?:${LINE_BREAK_LABEL}(?:${ACTION_VERB_SOURCE}|${CLAUSE_START_VERB_SOURCE})(?![\\p{L}]))`;
const LINE_BREAK_LABELLED_REFERENCE = `(?:${LINE_BREAK_LABEL}${REFERENCE_HEAD})`;
const LINE_BREAK_LABEL_AT = lazily(() => new RegExp(LINE_BREAK_LABEL, 'iuy'));
/** Ce qui ouvre une consigne sans être un verbe : une puce, une référence d'exercice, un numéro de question, un nom de travail (le verbe, le travail du cahier et l'étiquette sont lus à part). */
const LINE_BREAK_OPENERS = lazily(() => [
  new RegExp(LINE_BREAK_BULLET, 'iuy'),
  new RegExp(LINE_BREAK_REFERENCE, 'iuy'),
  new RegExp(LINE_BREAK_QUESTION, 'iuy'),
  new RegExp(LINE_BREAK_NOMINAL, 'iuy'),
]);
/**
 * La ligne qui suit un retour à la ligne ouvre-t-elle une consigne ? `afterAllBlanks` : `at` est derrière tous les blancs ; plus tôt (le regard en avant
 * d'une étiquette courte peut commencer par un blanc : « ⏎ x: Réalise… »), seule l'étiquette peut réussir, les autres débuts commençant par une lettre ou un signe.
 */
function opensAfterALineBreak(text: string, at: number, afterAllBlanks: boolean): boolean {
  if (afterAllBlanks) {
    if (consigneVerbAt(text, at) || stickyTestAt(GENERIC_INFINITIVE_AT(), text, at) || stickyTestAt(HOMEWORK_ENTRY_BODY_AT(), text, at)) return true;
    for (const opener of LINE_BREAK_OPENERS()) if (stickyTestAt(opener, text, at)) return true;
  }
  const label = stickyMatchAt(LINE_BREAK_LABEL_AT(), text, at);
  if (label === null) return false;
  const afterLabel = at + label[0].length;
  return consigneVerbAt(text, afterLabel) || stickyTestAt(REFERENCE_HEAD_AT(), text, afterLabel);
}
const LINE_BREAK_ALTERNATIVE: VerbAlternative = {
  reference: `\\s*\\n+\\s*(?=${LINE_BREAK_BULLET}|${LINE_BREAK_VERB}|${LINE_BREAK_REFERENCE}|${LINE_BREAK_QUESTION}|${LINE_BREAK_ENTRY}|${LINE_BREAK_NOMINAL}|${LINE_BREAK_LABELLED_VERB}|${LINE_BREAK_LABELLED_REFERENCE})`,
  // `\s*` est avide, puis rend ses blancs un à un : la coupure finit à la fin la plus lointaine dont le regard en avant réussit, entre le premier retour à la ligne
  // et la fin des blancs. Les départs suivants dans les mêmes blancs n'ont que moins de fins possibles : la recherche reprend derrière eux.
  find: prefixFinder(
    '\\s*\\n+\\s*',
    (text, match) => {
      const blanksEnd = match.index + match[0].length;
      const firstBreak = match.index + match[0].indexOf('\n');
      // (L'étiquette fait 40 signes au plus : plus loin que 40 blancs avant la fin, son regard en avant ne peut plus réussir.)
      for (let end = blanksEnd; end > firstBreak && end >= blanksEnd - 40; end -= 1) {
        if (opensAfterALineBreak(text, end, end === blanksEnd)) return end;
      }
      return -1;
    },
    (match) => match.index + match[0].length
  ),
};

// Verbes coordonnés au sein d'une même phrase (« …, puis déduis… », « …; enfin calcule… »).
const COORDINATED_COMMA_FILLER_AT = lazily(() => new RegExp('(?:puis|enfin|ensuite)\\s+', 'iuy'));
const COORDINATED_AND_FILLER_AT = lazily(() => new RegExp('(?:aussi|également|encore)\\s+', 'iuy'));
const COORDINATED_REVISION_VERB_AT = lazily(() => new RegExp('(?:simplifi|v[ée]rifi|d[ée]termin|d[ée]montr)(?:e|er|ez)(?![\\p{L}])', 'iuy'));
const coordinatedVerbAt = (text: string, index: number): boolean => stickyTestAt(COORDINATED_REVISION_VERB_AT(), text, index) || actionVerbAt(text, index);
const COORDINATED_ALTERNATIVE: VerbAlternative = {
  reference: `(?:\\s*[,;]\\s*(?:(?:puis|enfin|ensuite)\\s+)?|\\s+(?:et|puis|enfin|ensuite)\\s+(?:(?:aussi|également|encore)\\s+)?)(?=${COORDINATED_VERB_SOURCE})`,
  // Le mot de liaison facultatif est pris s'il y est, puis laissé : le verbe peut le suivre ou non (la liste ne le contient pas, mais l'ordre est celui de l'expression).
  find: prefixFinder(
    '\\s*[,;]\\s*|\\s+(?:et|puis|enfin|ensuite)\\s+',
    (text, match) => {
      const base = match.index + match[0].length;
      const filler = stickyMatchAt(/[,;]/u.test(match[0]) ? COORDINATED_COMMA_FILLER_AT() : COORDINATED_AND_FILLER_AT(), text, base);
      if (filler !== null && coordinatedVerbAt(text, base + filler[0].length)) return base + filler[0].length;
      return coordinatedVerbAt(text, base) ? base : -1;
    },
    afterLeadingBlanks
  ),
};

// Le « + » et les flèches du cahier de textes (« Apprendre la leçon 3 + faire l'exercice 4 », « Lire le texte → répondre aux questions », « Leçon 3 à apprendre +
// ex 4 p 12 ») veulent dire « et » : ils coupent devant un verbe de consigne, une référence d'exercice ou un travail « à + infinitif ».
// « Calcule 3 + 4 » ne coupe pas (un nombre suit le « + »), même quand la ligne d'après ouvre sur « Exercice 2 » : « 8⏎Exercice » n'est pas « 8 exercices ».
const PLUS_REFERENCE = `(?:(?:(?:le|la|les|l['’]\\s*|un|une|mon|ma|mes)\\s*)?(?:${BOOK_WORD}\\s*)?(?:(?:pp?\\.?|pages?)\\s*\\d+\\s*)?${REFERENCE_HEAD})`;
const PLUS_COUNTED_EXERCISES = '(?:\\d+[^\\S\\n]+(?:exos?|exercices?)(?![\\p{L}]))';
const PLUS_AFTER_A_NOUN =
  '(?<!(?<![\\p{L}])(?:le[çc]ons?|po[ée]sies?|frises?|cartes?|fiches?|textes?|r[ée]sum[ée]s?|expos[ée]s?|d[ée]finitions?|chapitres?|cours)\\s*\\+\\s+)';
const PLUS_ALTERNATIVE: VerbAlternative = {
  reference: `\\s+(?:\\+|&|-+>|=+>|[${ARROW_BULLETS}])\\s+(?=(?:(?:${ACTION_VERB_SOURCE}|${CLAUSE_START_VERB_SOURCE})(?![\\p{L}]))|(?:${GENERIC_INFINITIVE})|${PLUS_REFERENCE}|${PLUS_COUNTED_EXERCISES}|(?:${PLUS_AFTER_A_NOUN}${HOMEWORK_ENTRY_BODY})|${LINE_BREAK_NOMINAL})`,
  find: prefixFinder(
    `\\s+(?:\\+|&|-+>|=+>|[${ARROW_BULLETS}])\\s+`,
    (text, match) => {
      const end = match.index + match[0].length;
      if (consigneVerbAt(text, end) || stickyTestAt(GENERIC_INFINITIVE_AT(), text, end)) return end;
      for (const opener of PLUS_OPENERS()) if (stickyTestAt(opener, text, end)) return end;
      return stickyTestAt(PLUS_AFTER_A_NOUN_AT(), text, end) && stickyTestAt(HOMEWORK_ENTRY_BODY_AT(), text, end) ? end : -1;
    },
    afterLeadingBlanks
  ),
};
const PLUS_OPENERS = lazily(() => [new RegExp(PLUS_REFERENCE, 'iuy'), new RegExp(PLUS_COUNTED_EXERCISES, 'iuy'), new RegExp(LINE_BREAK_NOMINAL, 'iuy')]);
const PLUS_AFTER_A_NOUN_AT = lazily(() => new RegExp(PLUS_AFTER_A_NOUN, 'iuy'));

// « WB p. 12 ex 1, 2 / learn the numbers 1-20 / bring a blue pen » : la barre oblique sépare deux travaux quand un verbe de consigne ou une référence la suit
// (« is / name / my / Tom », des mots à remettre en ordre, n'est pas coupée : « name » y est suivi d'une autre barre).
const SLASH_AHEAD_AT = lazily(() => new RegExp('\\s*\\/', 'iuy'));
const VERB_NOT_BEFORE_A_SLASH_AT = lazily(() => new RegExp(`(?:${ACTION_VERB_SOURCE}|${CLAUSE_START_VERB_SOURCE})(?![\\p{L}])(?!\\s*\\/)`, 'iuy'));
/** `(?:A|C)(?![\p{L}])(?!\s*\/)` lu à `index`. La première lecture du verbe suffit quand elle n'est pas suivie d'une barre ; sinon une autre lecture (un verbe plus court ou plus long) peut convenir. */
function verbNotBeforeASlashAt(text: string, index: number): boolean {
  const verb = consigneVerbMatchAt(text, index);
  if (verb === null) return false;
  if (!stickyTestAt(SLASH_AHEAD_AT(), text, verb.end)) return true;
  return stickyTestAt(VERB_NOT_BEFORE_A_SLASH_AT(), text, index);
}
const SLASH_ALTERNATIVE: VerbAlternative = {
  reference: `\\s+\\/\\s+(?=(?:(?:${ACTION_VERB_SOURCE}|${CLAUSE_START_VERB_SOURCE})(?![\\p{L}])(?!\\s*\\/))|(?:${REFERENCE_HEAD})|(?:${HOMEWORK_ENTRY_BODY}))`,
  find: prefixFinder(
    '\\s+\\/\\s+',
    (text, match) => {
      const end = match.index + match[0].length;
      return verbNotBeforeASlashAt(text, end) || stickyTestAt(REFERENCE_HEAD_AT(), text, end) || stickyTestAt(HOMEWORK_ENTRY_BODY_AT(), text, end) ? end : -1;
    },
    afterLeadingBlanks
  ),
};

// « sortie au musée jeudi apporter 8 euros », « contrôle lundi réviser la leçon » : un parent qui tape vite n'écrit ni point ni virgule. Un jour (ou « demain »,
// « ce soir ») suivi d'un verbe de consigne ouvre une nouvelle consigne ; ce qui précède reste une information.
const DAY_ALTERNATIVE: VerbAlternative = {
  reference: `(?<=(?<![\\p{L}])(?:lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|demain|ce\\s+soir|aujourd['’]hui)),?\\s+(?=(?:${CLAUSE_START_VERB_SOURCE})(?![\\p{L}]))`,
  find: prefixFinder(
    "(?<=(?<![\\p{L}])(?:lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|demain|ce\\s+soir|aujourd['’]hui)),?\\s+",
    (text, match) => {
      const end = match.index + match[0].length;
      return clauseStartVerbAt(text, end) ? end : -1;
    }
  ),
};

// « maths ex 3 p 41 / francais relire le texte / anglais workbook p 14 » : une barre oblique ou un point-virgule suivi d'une matière (abrégée ou non) puis d'un verbe de
// consigne ou d'une référence d'exercice sépare deux travaux.
const SUBJECT_LEADING_REFERENCE = `(?:${BOOK_WORD}\\s*)?(?:(?:pp?\\.?|pages?)\\s*\\d+\\s*)?${REFERENCE_HEAD}`;
const SUBJECT_BOOK_PAGE = `${BOOK_WORD}\\s*(?:pp?\\.?|pages?)\\s*\\d+`;
const SUBJECT_THEN_WORK = `(?:${SUBJECT_ABBREVIATION_SOURCE})\\.?\\s+(?:(?:${ACTION_VERB_SOURCE}|${CLAUSE_START_VERB_SOURCE})(?![\\p{L}])|${SUBJECT_LEADING_REFERENCE}|${SUBJECT_BOOK_PAGE})`;
const SUBJECT_ALTERNATIVE: VerbAlternative = {
  reference: `\\s*[/;]\\s*(?=${SUBJECT_THEN_WORK})`,
  // La matière peut se lire de plusieurs façons (« hist » ou « hist geo », « fr » ou « français ») : une façon qui mène au verbe ou à la référence suffit.
  find: prefixFinder(
    `\\s*[/;]\\s*(?=(?:${SUBJECT_ABBREVIATION_SOURCE})\\.?\\s+)`,
    (text, match) => {
      const end = match.index + match[0].length;
      return subjectWorkEnd(text, end, true) >= 0 ? end : -1;
    },
    afterLeadingBlanks
  ),
};

// Un complément en tête de phrase, puis une consigne au « tu » qui n'est pas dans la liste ci-dessus (« Pour chaque phrase,
// dis si elle est vraie ou fausse », « Dans chaque phrase, souligne le verbe ») : sans cette coupure la phrase commence par
// « Pour », « Dans »… et passe pour une introduction, la consigne disparaît. Le regard en arrière vient en dernier : il n'est
// lancé que sur une virgule suivie d'un verbe de consigne.
const AFTER_A_LEADING_COMPLEMENT = `(?<=(?:^|[.?!:]\\s+|\\n\\s*)${LEADING_COMPLEMENT}\\s[^,;.?!:\\n]*,\\s*)`;
const AFTER_A_LEADING_COMPLEMENT_AT = lazily(() => new RegExp(AFTER_A_LEADING_COMPLEMENT, 'iuy'));
const LEADING_COMPLEMENT_ALTERNATIVE: VerbAlternative = {
  reference: `\\s*,\\s*(?=(?:${CLAUSE_START_VERB_SOURCE})(?![\\p{L}]))${AFTER_A_LEADING_COMPLEMENT}`,
  find: prefixFinder(
    '\\s*,\\s*',
    (text, match) => {
      const end = match.index + match[0].length;
      return clauseStartVerbAt(text, end) && stickyTestAt(AFTER_A_LEADING_COMPLEMENT_AT(), text, end) ? end : -1;
    },
    afterLeadingBlanks
  ),
};
const STATEMENT_SPLIT_ALTERNATIVES: ReadonlyArray<string | VerbAlternative> = [
  // Un marqueur de liste en début de phrase (« 1) », « 2. », « a) »)…
  // (Le marqueur est vérifié avant le regard en arrière : sinon ce regard, non borné, est lancé à chaque caractère et un
  // énoncé de 60 000 signes met plusieurs secondes à se découper.)
  `(?=(?<![\\p{L}\\d])${LIST_MARKER_SOURCE}\\s+)${AFTER_BOUNDARY}`,
  // …ou une liste mise à plat par un copier-coller (« 1) … 2) … ») : « N) » hors parenthèses.
  `(?=\\b[1-9]\\s*°?\\s*\\)\\s+)${OUTSIDE_PARENS}`,
  // …ou « ① … ② … » mis à plat (« 1- … 2- … » est mis en lignes avant le découpage : `breakFlatDashNumbering`).
  `(?<=\\s)(?=(?:[\\u2461-\\u2473\\u2777-\\u277F]\\s))${OUTSIDE_PARENS}`,
  // …ou « 1/ … 2/ … » (la barre suivie d'un mot : « 3/4 » est une fraction).
  '(?=(?<![\\p{L}\\d])[1-9]\\/\\s+\\p{L})',
  // Fin de phrase.
  '(?<=[.?!])\\s+',
  // …« Contrôle d'histoire lundi chapitre 2 les romains : leçon à connaître » : un « : » devant un travail « nom à + verbe » ferme l'introduction.
  `(?<=:)(?<!(?<![\\p{L}])(?:lecture|relecture|r[ée]vision|apprentissage|pr[ée]paration|r[ée]daction|recopiage|r[ée]citation|recherches?|observation|[ée]tude|entra[îi]nement|r[ée]sum[ée])\\s*:)\\s+(?=${HOMEWORK_ENTRY_BODY})`,
  LINE_BREAK_ALTERNATIVE,
  // « Contrôle d'histoire mardi, réviser la leçon » : un infinitif et son complément derrière une virgule ouvrent une consigne ; « angl ex 2 p 17, maths ex 1 3 p 40 » :
  // une référence (avec sa matière abrégée) aussi ; « …recopie sa poésie et qu'elle l'apprenne » : une seconde consigne au subjonctif.
  `\\s*[,;]\\s*(?=${GENERIC_INFINITIVE})(?<!(?:^|[.?!:]\\s+|\\n\\s*)${LEADING_COMPLEMENT}\\s[^,;.?!:\\n]*,\\s*)`,
  // …« sortie mercredi, prevoir pique-nique + gourde » : un verbe du cahier de textes (sans déterminant derrière lui) ouvre aussi un travail.
  `\\s*[,;]\\s*(?=(?:${TO_DO_INFINITIVES})(?![\\p{L}]))(?<!(?:^|[.?!:]\\s+|\\n\\s*)${LEADING_COMPLEMENT}\\s[^,;.?!:\\n]*,\\s*)`,
  `(?<!(?:^|[.?!:\\n])\\s*(?:${BOOK_WORD}(?:\\s*(?:pp?\\.?|pages?)\\s*\\d+)?|(?:pp?\\.?|pages?)\\s*\\d+))\\s*[,;]\\s*(?=(?!(?:puis|enfin|ensuite|et)\\s)(?:[\\p{L}.]{2,14}\\s+){0,2}${REFERENCE_HEAD})`,
  // (« …l'exercice 3 et ensuite que tu relises la leçon » : le mot de liaison part avec le « et ».)
  `\\s+(?:et|puis)\\s+(?:(?:ensuite|apr[èe]s|aussi|enfin|encore)\\s+)?(?=qu(?:e\\s+|['’]\\s*|\\s+)${SUBJUNCTIVE_TAIL})`,
  // « …(strophe 1 et 2) et ex 3 p 45 » : « et » devant une référence d'exercice ouvre un autre travail ; « (unit 4) reviser les mots » : un infinitif et son complément
  // derrière une parenthèse aussi ; « ex 7 p 51 + leçon 3 » : le « + » derrière une référence sépare deux travaux, quel que soit le second.
  `\\s+(?:et|puis)\\s+(?=(?:ex|exos?|exercices?)\\.?\\s*(?:n°\\s*)?\\d)`,
  // « demain jai eps donc apporter mon survet », « on a un controle jeudi donc apprendre la lecon 4 » : « donc », « alors » ou « du coup » devant un infinitif de consigne ouvrent le travail.
  `\\s+(?:donc|alors|du\\s+coup)\\s+(?=(?:${TO_DO_INFINITIVES})(?![\\p{L}]))`,
  // « exercice trois page soixante-sept et exercice cinq page soixante-huit » : un numéro dicté en lettres.
  `\\s+(?:et|puis)\\s+(?=(?:ex|exos?|exercices?|probl[èe]mes?|questions?|fiches?|activit[ée]s?)\\.?\\s*(?:n°\\s*)?${NUMBER_WORD})`,
  // (« controle de francais jeudi (conjugaison futur) reviser avec la fiche » : un verbe du cahier de textes derrière la parenthèse ouvre le travail même sans déterminant derrière lui.)
  `(?<=\\))\\s+(?=${GENERIC_INFINITIVE}|(?:${TO_DO_INFINITIVES})(?![\\p{L}]))`,
  `(?<=(?<![\\p{L}\\d])(?:${REFERENCE_WORDS})\\.?\\s*(?:n°\\s*)?\\d[\\d\\s,.età-]*(?:(?:pp?\\.?|pages?)\\s*\\d+)?)\\s+\\+\\s+(?=\\p{L}{3,})`,
  COORDINATED_ALTERNATIVE,
  PLUS_ALTERNATIVE,
  SLASH_ALTERNATIVE,
  DAY_ALTERNATIVE,
  SUBJECT_ALTERNATIVE,
  // « demain jai un controle de maths faut que je revise ma lecon et que je refasse… » : « il faut que » au milieu d'une phrase ouvre une consigne.
  `\\s+(?=(?:il\\s+(?:faut|faudra)|(?<![\\p{L}])(?<!il\\s)(?:faut|faudra))(?:\\s+(?:aussi|encore|bien|également))*\\s+qu(?:e\\s+|['’]\\s*)${SUBJUNCTIVE_TAIL})`,
  // « mardi - lire 2 chapitres - mercredi - faire la fiche - jeudi - rendre le dm » : une semaine tapée d'une traite, un tiret entre chaque jour et son travail.
  `(?<=(?<![\\p{L}])(?:lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche))\\s+[-–—]\\s+|\\s+[-–—]\\s+(?=(?:lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)(?![\\p{L}]))`,
  LEADING_COMPLEMENT_ALTERNATIVE,
];

/**
 * Les chercheurs de coupures, dans l'ordre des alternatives : les alternatives sans verbe qui se suivent restent UNE expression (comme avant), chaque alternative
 * à verbe a le sien. Chacun trouve la coupure la plus à gauche de son alternative ; `splitAtMatches` garde la plus à gauche de toutes, la première alternative à égalité.
 */
const statementSplitFinders = lazily((): SplitFinder[] => {
  const finders: SplitFinder[] = [];
  let plain: string[] = [];
  const flush = (): void => {
    if (plain.length > 0) finders.push(plainFinder(plain.join('|')));
    plain = [];
  };
  for (const alternative of STATEMENT_SPLIT_ALTERNATIVES) {
    if (typeof alternative === 'string') {
      plain.push(alternative);
      continue;
    }
    flush();
    finders.push(alternative.find);
  }
  flush();
  return finders;
});
/** `statement.split(l'expression unique d'origine)` : l'énoncé coupé là où une consigne commence. */
export const splitStatement = (statement: string): string[] => splitAtMatches(statement, statementSplitFinders());
/** L'expression unique d'origine, construite à la demande : elle sert de référence aux tests (`devoir-decoupage-identique.test.ts`), le découpage n'en dépend plus. */
export const statementSplitReference = lazily(
  () => new RegExp(STATEMENT_SPLIT_ALTERNATIVES.map((alternative) => (typeof alternative === 'string' ? alternative : alternative.reference)).join('|'), 'iu')
);

const LEADING_LIST_MARKER = new RegExp(`^${LIST_MARKER_SOURCE}\\s+`, 'iu');
const ANY_LIST_MARKER = new RegExp(
  `(?:(?=(?<![\\p{L}\\d])${LIST_MARKER_SOURCE})${AFTER_BOUNDARY}(?<![\\p{L}\\d])${LIST_MARKER_SOURCE}|(?=[1-9]\\s*°?\\s*\\))${OUTSIDE_PARENS}\\b[1-9]\\s*°?\\s*\\)|(?<![\\p{L}\\d])[1-9]\\/(?=\\s+\\p{L})|[\\u2460-\\u2473\\u2776-\\u277F])(?=\\s)`,
  'giu'
);
/**
 * « Exercice 4 : », « Exercice n° 4 : », « Ex. 4 - », « Ex 4 p 52 », « Question 3) » en tête de phrase, mais aussi « Faire l'exercice 5 p 120 : »,
 * « Exercices 14 et 15 page 87 » et « Exercice 2 (voir manuel p. 56) : » ; « n° 4 » est toujours un numéro, avec ou sans signe après lui.
 */
const EXERCISE_REFERENCE_CORE =
  `(?:exercices?|exercises?|exos?|ex\\.?|act\\.?|[ée]crit|questions?|probl[èe]mes?|activit[ée]s?|activity|activities|missions?|ateliers?|tp|situations?|d[ée]fis?|projets?)\\s*(?:n°\\s*)?(?:\\d+(?:[a-d](?![\\p{L}\\d]))?|${NUMBER_WORD})(?:\\s*(?:,|et|and|&|\\+|à|to|-|–)\\s*(?:\\d+(?:[a-d](?![\\p{L}\\d]))?|${NUMBER_WORD})|\\s+\\d{1,2}(?=\\s*(?:,|et|and|&|\\+|à)\\s*\\d))*(?:(?:\\s+\\d{1,2}(?![\\d\\p{L}.,/])){2,}|\\s+\\d{1,2}(?![\\d\\p{L}.,/])(?=\\s*(?:pp?\\.?|pages?)\\s*\\d))?(?:\\s*\\([^()]{0,40}\\))?`;
export const EXERCISE_LABEL_SOURCE =
  // « Faire l'exercice 5 p 120 : Trace… » : l'étiquette ne part que si la consigne suit après « : » (« Terminer l'exercice 4. » est une consigne).
  `(?:(?:faire|refaire|terminer|finir|traiter)\\s+(?:l[’']\\s*|les?\\s+|la\\s+)?${EXERCISE_REFERENCE_CORE}(?:\\s*:\\s*|(?=\\s+(?:pp?\\.?|pages?)\\s*\\d+(?:\\s*(?:à|-|–)\\s*\\d+)?\\s*:))` +
  `|${EXERCISE_REFERENCE_CORE}\\s*(?:[:.)\\-–—]\\s*|(?=\\s+(?:pp?\\.?|pages?)\\s*\\d))` +
  `|n°\\s*\\d+(?:\\s*(?:,|et|à|-|–)\\s*\\d+)*\\s*[:.)\\-–—]?\\s*)`;
/**
 * « p. 63 », « p 63 », « page 12 », « l. 3 à 8 », « lignes 3 à 8 », « v. 12 », « fig. 2 », « unit 2 », « lesson 3 » : une page, une ligne, un vers ou une
 * figure du manuel n'est pas une donnée du calcul. Le point de « l. », « v. », « fig. » doit être écrit, sinon « l 3 » ne dit rien.
 */
const PAGE_REFERENCE = new RegExp(
  `(?<![\\p{L}\\d])(?:(?:pp?\\.?|pages?|lignes?|documents?|docs?\\.?|figures?|annexes?|textes?|texts?|le[çc]ons?|cours|chapitres?|chap|unit[ée]s?|s[ée]quences?|fiches?|tp|td|th[èe]mes?|listes?|parties?|units?|lessons?|chapters?|modules?|exercises?|worksheets?|sections?|parts?|strophes?|paragraphes?|couplets?|pistes?|tracks?|[ée]tapes?|steps?|tasks?|t[âa]ches?|activity|activities|ateliers?|phrases?|images?|photos?|photographies?|dessins?|sch[ée]mas?|tableaux?|graphiques?|propositions?|affirmations?|r[èe]gles?|exemples?|sc[èe]nes?|passages?|extraits?|mots?|s[ée]ances?|num[ée]ros?|s[ée]ries?|[ée]pisodes?|vid[ée]os?|po[èe]mes?|colonnes?|cases?|consignes?|dossiers?|planches?|groupes?|niveaux|niveau|cartes?|lists?)\\s*|(?:ll?|vv?|fig|chap)\\.\\s*|§\\s*)(?:n°\\s*)?(?:\\d+(?!\\d)|${NUMBER_WORD})(?:\\s*(?:,|à|a|et|and|to|-|–)\\s*(?:\\d+(?![\\d,.]\\d)|${NUMBER_WORD}))*(?!\\s*(?:fois|min(?:utes?)?|heures?|km|tours?)(?![\\p{L}]))`,
  'giu'
);
/**
 * La classe de l'enfant, écrite collée : « 6eB », « 6e3 », « 6ème2 », « 6°3 » ou « 6B » (« 6e B » avec une espace est déjà lu comme un rang). Le « 6 » n'est pas une
 * quantité : « La classe de 6eB compte 28 élèves » surlignait « 6 » à côté de « 28 élèves ». Les chiffres ne se collent qu'à « e », « ème » ou « ° » : « 6e 28 élèves » garde son « 28 », et « 5°C » reste une température.
 */
const CLASS_NAME = /(?<![\p{L}\d.,/])[3-6](?:(?:e|ème|eme|ᵉ)(?:\s?[A-H]|[1-9]\d?)|°[1-9]\d?|[ABDEGH])(?![\p{L}\d])/gu;
/** « Étape 1 : », « Step 2 - », « Task 3. » : le numéro d'une étape de la fiche, qui n'est ni une donnée ni une consigne. Ce n'est pas la référence de l'exercice. */
const STEP_LABEL_SOURCE = '(?:[ée]tapes?|steps?|tasks?|t[âa]ches?)\\s*\\d+\\s*[:.)\\-–—]\\s*';
/** « n°3, 4 et 5 » : une suite de numéros d'exercices ou de questions (le signe « n° » dit que ce sont des numéros, pas des quantités). */
const NUMBER_SIGN_REFERENCE = /(?<![\p{L}\d])n°\s*\d+(?:\s*(?:,|à|et|-|–)\s*\d+)*/giu;
/**
 * Le point de « p. 52 », « pp. 52-53 », « Ex. 4 » ne finit pas une phrase : on le retire avant de découper l'énoncé,
 * sinon « Ex. 4 p. 52 : Calcule… » donnerait une consigne qui commence par « 52 : ».
 */
const ABBREVIATION_DOT = /(?<![\p{L}\d])(pp?|exos?|ex|act)\.(\s*)(?=\d|n°)/giu;
export function withoutAbbreviationDots(text: string): string {
  // « p.120 » devient « p 120 » (et non « p120 », qui se lit comme un code).
  return text.replace(ABBREVIATION_DOT, (_match, abbreviation: string, space: string) => `${abbreviation}${space.length > 0 ? space : ' '}`);
}

/**
 * Les mots d'un en-tête de cahier de textes : « Pour le 18/10 », « À faire pour demain : », « Devoirs : », « Mathématiques », « Lundi 12 octobre ».
 * Un en-tête ne dit rien du travail à faire : seul, sur sa ligne, il est retiré ; devant « : », il est retiré aussi (« À faire pour demain :
 * Exercice 12 p. 87 : Calcule… » devenait une étape « À faire pour demain : Exercice 12 p 87 : Calcule »).
 */
const HEADER_WORD =
  '(?:d[\'’]accord|[àa]\\s+faire|travail|devoirs?|pour|avant|le|la|du|demain|prochain|s[ée]ance|semaine|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche' +
  '|janvier|f[ée]vrier|mars|avril|mai|juin|juillet|ao[ûu]t|septembre|octobre|novembre|d[ée]cembre|\\d{1,2}(?:er)?(?:\\/\\d{1,2}(?:\\/\\d{2,4})?)?' +
  // Le jour du mois dicté en lettres (« jeudi vingt-deux octobre », « le premier novembre ») : il ne part que devant un nom de mois, « trois exercices » garde son « trois ».
  `|(?:premier|(?:vingt|trente)(?:[- ](?:et[- ])?(?:un|deux|trois|quatre|cinq|six|sept|huit|neuf))?|dix[- ](?:sept|huit|neuf)|onze|douze|treize|quatorze|quinze|seize|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|un)(?=\\s+(?:janvier|f[ée]vrier|mars|avril|mai|juin|juillet|ao[ûu]t|septembre|octobre|novembre|d[ée]cembre)(?![\\p{L}]))` +
  '|math[ée]matiques|maths?|fran[çc]ais|anglais|histoire(?:[- ]g[ée]o(?:graphie)?)?|g[ée]ographie|svt|sciences?|technologie|musique|eps|sport' +
  // Les disciplines et les petits mots d'un « devoir de maths » tapé sans « : » (« devoir d anglais », « arts plastiques », « physique-chimie »).
  '|grammaire|conjugaison|orthographe|vocabulaire|g[ée]om[ée]trie|num[ée]ration|physiques?(?:[- ]chimie)?|chimie|techno|arts?(?:\\s+plastiques)?|[ée]ducation\\s+(?:musicale|civique(?:\\s+et\\s+morale)?|physique(?:\\s+et\\s+sportive)?)' +
  // (« Sciences de la Vie et de la Terre », « Enseignement Moral et Civique » : le nom entier de la matière, tel que Pronote l'écrit.)
  '|enseignement\\s+moral\\s+et\\s+civique|vie|terre' +
  // Le nom du professeur que Pronote met derrière la matière (« Sciences de la Vie et de la Terre – Mme Lopez ») fait partie de l'en-tête.
  '|(?:mmes?|mlles?|mrs?|ms|madame|monsieur|mademoiselle)\\.?\\s+\\p{Lu}[\\p{L}-]{2,}' +
  '|latin|allemand|espagnol|italien|emc|de|d|en' +
  // « dm n°2 pour jeudi ex 8 9 et 12 p 54 », « ce soir fiche de grammaire à finir », « pour le prochain cours en anglais préparez… » : le devoir maison, le soir et le cours dont on parle.
  '|dm(?:\\s+n°\\s*\\d{1,3})?(?=\\s+(?:pour|de|d[\'’])(?![\\p{L}]))|ce|cette|soir|matin|week-?end|aujourd[\'’]hui|cours|classe|\\d{1,2}\\s?h(?:\\s?\\d{2})?(?=\\s*$)' +
  // Les petits mots d'un devoir dicté (« alors euh pour la prochaine fois apprendre… »).
  '|prochaine|fois|alors|euh|ben|bon|donc|voil[àa]|ensuite|puis|et|pr|pdt|ds|qd|apr|donn[ée]e?s?' +
  // (« ok donc pour lundi les exercices 5 et 6 », « ah oui et pour lundi la leçon 4 à apprendre », « du coup pour lundi… » : les petits mots de la voix devant le travail.)
  '|ok|okay|ah|oh|hein|bah|bref|allez|oui|eh|h[ée]|tiens|super|parfait|coup' +
  // L'en-tête d'une séance ou d'un devoir exporté par un ENT : « Sujet : », « lundi 19 octobre 2026 (durée estimée : 30 min) », « Séance du 12/10 de 10h00 à 11h00 ».
  '|sujets?|consignes?|r[ée]daction|20\\d{2}|\\d{1,2}\\s?h(?:\\s?\\d{2})?\\s*(?:[-–—]|à)\\s*\\d{1,2}\\s?h(?:\\s?\\d{2})?|\\((?:s[ée]ance|dur[ée]e|temps)[^)]{0,40}\\))(?![\\p{L}\\d])';
const HEADER_WORD_AT = new RegExp(HEADER_WORD, 'iuy');
/** Ce qui sépare les mots d'un en-tête (le « : » compris). */
const HEADER_SEPARATOR = /[\s:,.;–—'’-]/u;

/**
 * Lit les mots d'un en-tête au début de `line`, un par un (sans retour arrière : un énoncé collé peut compter des milliers d'espaces).
 * Renvoie la position où l'en-tête s'arrête, et si un « : » l'a fermé.
 */
function readHeader(line: string): { end: number; words: number; closedByColon: boolean } {
  let index = 0;
  let words = 0;
  while (index < line.length) {
    const char = line[index];
    if (char === ':') return { end: index + 1, words, closedByColon: true };
    if (HEADER_SEPARATOR.test(char)) {
      index += 1;
      continue;
    }
    HEADER_WORD_AT.lastIndex = index;
    const match = HEADER_WORD_AT.exec(line);
    if (!match) return { end: index, words, closedByColon: false };
    if (/\p{L}/u.test(match[0])) words += 1;
    index = HEADER_WORD_AT.lastIndex;
  }
  return { end: index, words, closedByColon: false };
}

/** Les mots d'un en-tête qui disent de quel travail il s'agit : une matière, un jour, « devoir ». « pour » ou « le » seuls ne suffisent pas à reconnaître un en-tête. */
const STRONG_HEADER_WORD =
  /(?<![\p{L}])(?:devoirs?|travail|dm|demain|soir|matin|week-?end|aujourd['’]hui|prochaine?|fois|semaine|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|janvier|f[ée]vrier|mars|avril|mai|juin|juillet|ao[ûu]t|septembre|octobre|novembre|d[ée]cembre|math\p{L}*|fran[çc]ais|anglais|histoire|g[ée]ographie|svt|sciences?|technologie|techno|musique|eps|grammaire|conjugaison|orthographe|vocabulaire|g[ée]om[ée]trie|num[ée]ration|physiques?|chimie|arts?|[ée]ducation|latin|allemand|espagnol|italien|emc|enseignement)(?![\p{L}])/iu;
/** Une ligne qui annonce qu'il n'y a rien à faire (« Vendredi : rien ») : elle ne s'accroche à aucune consigne. */
const NO_HOMEWORK_LINE = /^[\s.–—-]*(?:rien|ras|n[ée]ant|aucun(?:e)?(?:\s+(?:devoirs?|travail))?|pas\s+de\s+(?:devoirs?|travail)(?:\s+[^.\n]{0,30})?)[\s.]*$/iu;
/** Une ligne qui ne porte qu'une date (« 14/10 » : ce qui reste de « Pour le : 14/10 » une fois l'en-tête retiré) : elle ne dit rien du travail. */
const DATE_ONLY_LINE =
  /^[^\S\n]*(?:\d{1,2}(?:er)?[/.]\d{1,2}(?:[/.]\d{2,4})?|\d{1,2}(?:er)?[^\S\n]+(?:janvier|f[ée]vrier|mars|avril|mai|juin|juillet|ao[ûu]t|septembre|octobre|novembre|d[ée]cembre)(?:[^\S\n]+20\d{2})?)[^\S\n]*$/iu;
/** Un titre de rubrique seul sur sa ligne (« Questions : », « Consignes : ») : il ne dit rien du travail. */
/** « Je réfléchis », « Je m'entraîne », « Je retiens » : la rubrique du manuel, seule sur sa ligne (avec ou sans numéro d'exercice devant). */
const MANUAL_RUBRIC_LINE =
  /^\s*(?:\d{1,3}\s+)?(?:je\s+(?:r[ée]fl[ée]chis|cherche|m['’]entra[îi]ne|m['’]exerce|retiens|comprends|d[ée]couvre|r[ée]vise|v[ée]rifie(?:\s+(?:ce\s+que\s+je\s+sais|mes\s+(?:connaissances|acquis)))?|teste(?:\s+mes\s+connaissances)?|applique|m['’][ée]value|fais\s+le\s+point|r[ée]sous(?:\s+(?:un|des)\s+probl[èe]mes?)?|calcule|construis|lis|[ée]cris|r[ée]dige|conjugue|accorde|classe|range|mesure|trace|dessine|raconte|d[ée]cris|analyse|compare|parle|pr[ée]sente|joue|chante)|j['’]\s*(?:observe|applique|apprends|v[ée]rifie)|le\s+saviez[- ]vous|savais[- ]tu|[àa]\s+toi\s+de\s+jouer|pour\s+aller\s+plus\s+loin|zoom\s+sur|(?:le\s+)?coup\s+de\s+pouce|bilan|questions?\s+(?:sur|de|du)\s+(?:le|la|les|l['’])?\s*\p{L}+(?:\s+\p{L}+){0,2}|m[ée]mo|astuce|(?:bon\s+)?[àa]\s+savoir|[àa]\s+retenir|compr[ée]hension(?:\s+(?:de\s+l['’]\s*[ée]crit|de\s+texte|orale|[ée]crite))?|m[ée]thode|[ée]tude\s+de\s+la\s+langue|ce\s+qu['’]il\s+faut\s+retenir|ce\s+que\s+je\s+dois\s+savoir|remarques?|remember|practice|think\s+about\s+it|look\s+and\s+say|try\s+it|did\s+you\s+know|watch\s+out|be\s+careful|v[ée]rifier\s+(?:ses|mes)\s+(?:connaissances|acquis)|exercices?\s+d['’](?:application|entra[îi]nement))(?:\s+(?:pp?\.?|pages?)\s*\d+)?\s*[.:?!]?\s*$/iu;
/** « Lire et dire p 62 », « Observer et décrire » : la rubrique d'un manuel (deux infinitifs, sans objet, seuls sur leur ligne) devant les consignes qui la détaillent. */
const INFINITIVE_PAIR_RUBRIC = /^\s*\p{Lu}\p{Ll}+(?:er|ir|re)\s+et\s+\p{Ll}+(?:er|ir|re)(?:\s+(?:pp?\.?|pages?)\s*\d+)?\s*[.:]?\s*$/u;
const BARE_SECTION_LABEL = /^\s*(?:questions?|consignes?|exercices?|activit[ée]s?|t[âa]ches?|travail(?:\s+[àa]\s+faire)?|[àa]\s+faire|devoirs?|tasks?|homework)\s*:?\s*$/iu;

export function withoutHeaders(text: string): string {
  /** La ligne commence par un en-tête qui dit une matière ou un jour (« Mathématiques : », « Lundi 12 octobre : ») : un nouveau travail commence. */
  const startsASection: boolean[] = [];
  const hadAHeader: boolean[] = [];
  const stripped = text.split('\n').map((line, index) => {
    let current = line;
    let section = false;
    hadAHeader[index] = false;
    // « À faire pour demain : Pour le mardi 20 octobre : réalise… » : plusieurs en-têtes de suite.
    for (let pass = 0; pass < 3; pass += 1) {
      const header = readHeader(current);
      const rest = current.slice(header.end);
      if (!header.closedByColon || header.words === 0 || !/^\s+\S/u.test(rest)) break;
      if (STRONG_HEADER_WORD.test(current.slice(0, header.end))) section = true;
      hadAHeader[index] = true;
      current = rest.trimStart();
    }
    startsASection[index] = section;
    // « devoir de svt apprendre la leçon », « Pour mardi relire le texte », « SVT – préparer un exposé » : l'en-tête sans « : » devant le verbe
    // (un parent tape vite, un document met un tiret) part aussi. Il faut qu'il dise un jour ou une matière : « Pour calculer… » reste entier.
    // « 9 Je calcule⏎Calcule mentalement : … », « 12 Je m'entraîne » : le numéro d'exercice d'un manuel devant son titre (sans point, sans chiffre derrière) n'est pas une donnée.
    current = current.replace(/^(\d{1,3})[^\S\n]+(?=\p{Lu}[^\d.!?:;\n]{2,40}$)/u, '');
    const lead = readHeader(current);
    if (!lead.closedByColon && lead.words > 0 && lead.end > 0 && STRONG_HEADER_WORD.test(current.slice(0, lead.end))) {
      const rest = current.slice(lead.end).trimStart();
      const namesItsNumber = /^n°\s*\d/iu.test(rest) && /(?<![\p{L}])dm(?![\p{L}])/iu.test(current.slice(0, lead.end));
      if (rest.length > 0 && !namesItsNumber && (segmentStartsWithVerb(rest) || NOMINAL_WORK.test(rest) || HOMEWORK_ENTRY.test(rest) || REFERENCE_AT_START.test(rest))) {
        // Une ligne qui ouvre sur un jour ou une matière (« Lundi Maths Exercice 5 page 61 », une ligne de tableau copiée) est un nouveau travail, comme « Maths : … ».
        startsASection[index] = true;
        current = rest;
      } else if (rest.length > 0) {
        // « pour vendredi rédaction 15 lignes sur mes vacances » : « rédaction » est aussi un mot d'en-tête (« Rédaction : … »), mais ici il nomme le travail.
        // (Les derniers mots de l'en-tête peuvent être « rédaction 15 » : le « 15 » se lit aussi comme un jour du mois ; on rend jusqu'à trois mots.)
        const headerWords = current.slice(0, lead.end).trim().split(/\s+/u);
        for (let give = 1; give <= Math.min(3, headerWords.length - 1); give += 1) {
          const kept = headerWords.slice(0, headerWords.length - give).join(' ');
          const withBack = `${headerWords.slice(headerWords.length - give).join(' ')} ${rest}`;
          if (STRONG_HEADER_WORD.test(kept) && (NOMINAL_WORK.test(withBack) || HOMEWORK_ENTRY.test(withBack))) {
            startsASection[index] = true;
            current = withBack;
            break;
          }
        }
      }
    }
    return current;
  });
  // Un jour ou une matière seul sur sa ligne (« Lundi⏎Maths⏎Exercice 5 page 61 », un tableau copié cellule par cellule) ouvre le travail de la ligne d'après.
  let sectionWordPending = false;
  const keptIndexes = stripped
    .map((_line, index) => index)
    .filter((index) => {
      const line = stripped[index];
      // (« 14/10 » seul n'est retiré que s'il reste d'un « Pour le : 14/10 » : « 3/12 » seul sur sa ligne est une fraction.)
      if (NO_HOMEWORK_LINE.test(line) || BARE_SECTION_LABEL.test(line) || MANUAL_RUBRIC_LINE.test(line) || (hadAHeader[index] && DATE_ONLY_LINE.test(line))) return false;
      if (INFINITIVE_PAIR_RUBRIC.test(line)) {
        const following = stripped.slice(index + 1).find((candidate) => candidate.trim() !== '');
        if (following !== undefined && (segmentStartsWithVerb(following.trim()) || startsAsListItem(following.trim()))) return false;
      }
      const header = readHeader(line);
      if (header.words > 0 && line.slice(header.end).trim() === '') {
        if (STRONG_HEADER_WORD.test(line.slice(0, header.end))) sectionWordPending = true;
        return false;
      }
      if (sectionWordPending) startsASection[index] = true;
      sectionWordPending = false;
      return true;
    });
  if (keptIndexes.length === 0) return stripped.join('\n');
  // « Mathématiques : exercice 5 page 61⏎Français : lire les pages 30 à 33 » : une liste de matières. Une référence seule derrière sa matière est un travail à
  // faire (« Fais l'exercice 5 page 61 »), pas l'en-tête des questions qui suivraient : la ligne d'après est une autre matière.
  // (Les lignes vides entre deux matières — un message aéré, un tableau collé — ne comptent pas : « Mathématiques : exercice 7 page 66⏎⏎Français : lire… » est la même liste.)
  const contentIndexes = keptIndexes.filter((index) => stripped[index].trim() !== '');
  contentIndexes.forEach((lineIndex, position) => {
    if (!startsASection[lineIndex]) return;
    const nextIndex = contentIndexes[position + 1];
    if (nextIndex !== undefined && !startsASection[nextIndex]) return;
    const instruction = referenceOnlyInstruction(stripped[lineIndex]);
    if (instruction) stripped[lineIndex] = instruction;
  });
  // …et le travail d'une matière finit où la matière suivante commence, même sans point : « …page 61⏎Français : conjugaison – fiche 3 » sont deux phrases.
  contentIndexes.forEach((lineIndex, position) => {
    if (!startsASection[lineIndex] || position === 0) return;
    const previousIndex = contentIndexes[position - 1];
    const previous = stripped[previousIndex].trimEnd();
    if (!/[.?!:;,]$/u.test(previous)) stripped[previousIndex] = `${previous}.`;
  });
  return keptIndexes.map((index) => stripped[index]).join('\n');
}

/**
 * Une date n'est pas une donnée du calcul : « 15/10/2026 », « 15/10 » après « pour le », « avant le », « à rendre le »
 * (« 3/4 » ou « 7/10 » ailleurs restent des fractions), « 15/10 » derrière un jour de la semaine (« Contrôle vendredi 16/10 »,
 * « Pour le ven. 16/10 » : le cahier de textes l'écrit ainsi), et « 20 octobre » (« pour le mardi 20 octobre »).
 */
export const DATE_REFERENCE =
  /(?<![\p{L}\d/])\d{1,2}\/\d{1,2}\/\d{2,4}(?![\d/])|(?<=(?:^|[^\p{L}])(?:le|du|au|pour|avant|jusqu['’]au|(?:lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|lun\.|mar\.|mer\.|jeu\.|ven\.|sam\.|dim\.))\s)\d{1,2}\/\d{1,2}(?![\d/])|(?<![\p{L}\d/])\d{1,2}(?:er)?(?:\s+(?:au|à|et|-|–)\s+\d{1,2}(?:er)?)?\s+(?:janvier|février|mars|avril|mai|juin|juillet|août|septembre|octobre|novembre|décembre)(?![\p{L}])(?:\s+20\d{2}(?!\d))?|(?<=(?<![\p{L}])(?:lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|lun\.|mar\.|mer\.|jeu\.|ven\.|sam\.|dim\.)\s)\d{1,2}(?:er)?(?![\d\p{L}/:]|[.,]\d|\s*(?:h|%|€)(?![\p{L}]))(?=\s*(?:$|[.,;:!?)\n+&]|\s(?:et|puis|sur|svp|stp|merci|pour|avant|a|à)(?![\p{L}])))/giu;

/** L'énoncé sans marqueurs de liste ni « Exercice 4 : » : seuls restent les mots et les données. */
/**
 * Ce que l'ENT ajoute autour du devoir et qui n'est pas une donnée du calcul : l'heure d'une échéance (« avant le dimanche 18 octobre à 20h »), la salle
 * (« salle 12 »), la durée estimée (« (durée estimée : 30 min) »). Une heure seule (« Léa part à 8 h 15 ») reste une donnée.
 */
const SCHEDULE_NOISE = new RegExp(
  [
    "(?<=(?:avant|pour|jusqu['’]au?|d['’]ici|rendre|d[ée]poser|remettre)\\s+(?:le\\s+)?(?:(?:lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)\\s+)?(?:\\d{1,2}(?:er)?(?:\\/\\d{1,2})?\\s*)?(?:(?:janvier|f[ée]vrier|mars|avril|mai|juin|juillet|ao[ûu]t|septembre|octobre|novembre|d[ée]cembre)\\s+)?(?:20\\d{2}\\s+)?)(?:(?:à|vers)\\s*|(?<=(?:lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)\\s))\\d{1,2}\\s?h(?:\\s?\\d{2})?",
    "(?<![\\p{L}])(?:salle|bureau|local|amphi(?:th[ée][âa]tre)?|b[âa]timent|gymnase)\\s*(?:n°\\s*)?[A-Za-z]?\\d+[A-Za-z]?",
    // « À rendre sur l'ENT avant 20 h » : l'heure limite d'un dépôt n'est pas une donnée de l'exercice.
    "(?<=(?<![\\p{L}])(?:rendre|d[ée]poser|remettre|envoyer|poster|rapporter|ENT|Pronote|Classroom|Moodle)(?![\\p{L}])[^.\\n]{0,40}?(?<![\\p{L}])(?:avant|pour|jusqu['’]à)\\s+(?:(?:lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)\\s+)?)\\d{1,2}\\s?h(?:\\s?\\d{2})?(?![\\p{L}\\d])",
    '\\(?\\s*dur[ée]e(?:\\s+(?:estim[ée]e|pr[ée]vue))?\\s*:\\s*\\d+\\s*(?:min(?:utes?)?|h(?:eures?)?)\\s*\\)?',
  ].join('|'),
  'giu'
);
export function withoutLabels(text: string): string {
  return withListedNumbers(text)
    .replace(SCHEDULE_NOISE, ' ')
    .replace(PAGE_REFERENCE, ' ')
    .replace(CLASS_NAME, ' ')
    .replace(new RegExp(`(?<![\\p{L}\\d])(?:exercices?|exos?|ex|questions?|probl[èe]mes?|activit[ée]s?|fiches?)\\.?\\s*n°\\s*\\d+[a-d]?(?:\\s*(?:,|et|à|-|–)\\s*\\d+[a-d]?)*`, 'giu'), ' ')
    .replace(NUMBER_SIGN_REFERENCE, ' ')
    .replace(DATE_REFERENCE, ' ')
    // « (1 à 6) » derrière « questions du fichier » : des numéros de questions, pas des données.
    .replace(/\(\s*\d+\s*(?:à|et|-|–)\s*\d+\s*\)/gu, ' ')
    .replace(new RegExp(`(?<![\\p{L}\\d])${EXERCISE_REFERENCE_CORE}`, 'giu'), ' ')
    .replace(ANY_EXERCISE_LABEL, ' ')
    .replace(ANY_LIST_MARKER, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}


/** « francais relire le texte », « maths ex 3 p 41 » : la matière tapée devant le travail part (elle sert à la couleur, lue sur le texte d'origine). */
const LEADING_SUBJECT_WORD_REFERENCE_SOURCE = `^(?:${SUBJECT_ABBREVIATION_SOURCE})\\.?\\s+(?=(?:(?:${ACTION_VERB_SOURCE}|${CLAUSE_START_VERB_SOURCE})(?![\\p{L}])|${SUBJECT_LEADING_REFERENCE}))`;
/** L'expression d'origine (elle recopiait les deux listes de verbes), construite à la demande : la référence de `devoir-decoupage-identique.test.ts`. */
export const leadingSubjectWordReference = lazily(() => new RegExp(LEADING_SUBJECT_WORD_REFERENCE_SOURCE, 'iu'));
/** Chaque matière avec le point et les blancs qui la suivent, dans l'ordre des alternatives : l'expression d'origine les essayait une à une. */
const SUBJECT_WITH_BLANKS_AT = lazily(() => SUBJECT_ABBREVIATIONS.map((subject) => new RegExp(`(?:${subject})\\.?\\s+`, 'iuy')));
const ANY_SUBJECT_WITH_BLANKS_AT = lazily(() => new RegExp(`(?:${SUBJECT_ABBREVIATION_SOURCE})\\.?\\s+`, 'iuy'));
const SUBJECT_LEADING_REFERENCE_AT = lazily(() => new RegExp(SUBJECT_LEADING_REFERENCE, 'iuy'));
const SUBJECT_BOOK_PAGE_AT = lazily(() => new RegExp(SUBJECT_BOOK_PAGE, 'iuy'));
/**
 * Où finit « matière + blancs » à `at` quand un verbe de consigne ou une référence d'exercice (avec `orBookPage`, ou un livre et sa page) la suit : la fin de la première matière
 * dont la suite convient, ou -1. Une matière ne se lit que d'une façon devant ses blancs (« angl » ou « anglais », « hist geo » ou « hist »), chacune est donc essayée une fois.
 */
function subjectWorkEnd(text: string, at: number, orBookPage: boolean): number {
  // (Presque toujours aucune matière ne commence là : une seule lecture le dit avant d'essayer les alternatives une à une.)
  if (!stickyTestAt(ANY_SUBJECT_WITH_BLANKS_AT(), text, at)) return -1;
  for (const subject of SUBJECT_WITH_BLANKS_AT()) {
    const match = stickyMatchAt(subject, text, at);
    if (match === null) continue;
    const after = at + match[0].length;
    if (consigneVerbAt(text, after) || stickyTestAt(SUBJECT_LEADING_REFERENCE_AT(), text, after) || (orBookPage && stickyTestAt(SUBJECT_BOOK_PAGE_AT(), text, after))) return after;
  }
  return -1;
}
export const withoutLeadingSubjectWord = (text: string): string => {
  const end = subjectWorkEnd(text, 0, false);
  return end >= 0 ? text.slice(end) : text;
};
const STEP_LABEL_AT_START = new RegExp(`^${STEP_LABEL_SOURCE}`, 'iu');
/**
 * « Ex. 1 Souligne les adjectifs. », « Exercice 12 Trace un carré » : les manuels et les PDF collés mettent le numéro en gras sans rien derrière. L'étiquette devant un verbe de consigne part
 * comme celle de « Exercice 1 : Souligne… » : sans cela la phrase de leçon ou l'énoncé qui précède (« Un rectangle mesure 5 cm sur 3 cm. ») ne s'accrochait pas à l'exercice 1 mais se collait au
 * bout du dernier.
 */
const EXERCISE_LABEL_BEFORE_A_VERB = `${EXERCISE_REFERENCE_CORE}\\s+(?=(?:${ACTION_VERB_SOURCE}|${CLAUSE_START_VERB_SOURCE})(?![\\p{L}]))`;
const LEADING_EXERCISE_LABEL_REFERENCE_SOURCE = `^(?:${EXERCISE_LABEL_SOURCE}|${STEP_LABEL_SOURCE}|${EXERCISE_LABEL_BEFORE_A_VERB})`;
/** L'expression d'origine (elle recopiait les deux listes de verbes), construite à la demande : la référence de `devoir-decoupage-identique.test.ts`. */
export const leadingExerciseLabelReference = lazily(() => new RegExp(LEADING_EXERCISE_LABEL_REFERENCE_SOURCE, 'iu'));
// Première lecture : les deux premières étiquettes, puis « Exercice 4 » suivi d'un mot QUELCONQUE (le groupe vide `()` dit que c'est la troisième qui a lu).
const LEADING_EXERCISE_LABEL_FIRST_READING = lazily(
  () => new RegExp(`^(?:${EXERCISE_LABEL_SOURCE}|${STEP_LABEL_SOURCE}|${EXERCISE_REFERENCE_CORE}\\s+(?=\\p{L})())`, 'iu')
);
/**
 * Retire l'étiquette d'exercice du début (`replace(LEADING_EXERCISE_LABEL, '')`). Les deux premières étiquettes décident seules. La troisième (« Exercice 4 Trace un carré ») ne vaut que
 * devant un verbe de consigne : si le mot qui suit en est un, la première lecture est celle de l'expression d'origine ; sinon l'étiquette a pu se lire d'une autre façon (un nombre de plus,
 * une parenthèse), et l'expression d'origine, construite à ce moment-là, tranche.
 */
export function withoutLeadingExerciseLabel(text: string): string {
  const first = LEADING_EXERCISE_LABEL_FIRST_READING().exec(text);
  if (first === null) return text;
  if (first[1] === undefined || consigneVerbAt(text, first[0].length)) return text.slice(first[0].length);
  const exact = leadingExerciseLabelReference().exec(text);
  return exact === null ? text : text.slice(exact[0].length);
}
const ANY_EXERCISE_LABEL = new RegExp(`(?:${AFTER_BOUNDARY})(?:${EXERCISE_LABEL_SOURCE}|${STEP_LABEL_SOURCE})`, 'giu');
const LEADING_CONNECTOR =
  /^(?:puis|ensuite|enfin|et|alors|maintenant|donc|d['’]abord|pour\s+finir|then|next|now|finally|first|lastly|also|after\s+that|please)\s*,?\s+/iu;
/** « Merci de signer le carnet », « Merci d'apporter ton maillot », « Veuillez signer… », « Prière de rendre… », « S'il te plaît, range… » : la formule de politesse devant l'ordre. */
const LEADING_POLITE = /^(?:merci\s+(?:de\s+|d['’]\s*)(?:bien\s+vouloir\s+)?|veuillez(?:\s+bien)?\s+|pri[èe]re\s+(?:de\s+|d['’]\s*)|s['’]il\s+(?:te|vous)\s+pla[iî]t\s*,?\s*|svp\s*,?\s*|stp\s*,?\s*)(?=\p{L})/iu;
/**
 * « Après, simplifie » ou « Après simplifie… » : « après » enchaîne avec la consigne qui précède. « Après avoir lu le texte, réponds… »
 * garde son « Après » : « Avoir lu le texte, réponds… » n'est plus une phrase.
 */
const LEADING_AFTER_REFERENCE_SOURCE = `^apr[èe]s(?:\\s*,\\s+|\\s+(?=(?:${ACTION_VERB_SOURCE}|${CLAUSE_START_VERB_SOURCE})(?![\\p{L}])))`;
/** L'expression d'origine (elle recopiait les deux listes de verbes), construite à la demande : la référence de `devoir-decoupage-identique.test.ts`. */
export const leadingAfterReference = lazily(() => new RegExp(LEADING_AFTER_REFERENCE_SOURCE, 'iu'));
const LEADING_AFTER_COMMA = /^apr[èe]s\s*,\s+/iu;
const LEADING_AFTER_BLANKS = /^apr[èe]s\s+/iu;
/** `replace(LEADING_AFTER, '')` : « Après, » part toujours ; « Après » seul part devant un verbe de consigne (les blancs sont avides, le verbe commence par une lettre). */
export function withoutLeadingAfter(text: string): string {
  const comma = LEADING_AFTER_COMMA.exec(text);
  if (comma !== null) return text.slice(comma[0].length);
  const blanks = LEADING_AFTER_BLANKS.exec(text);
  return blanks !== null && consigneVerbAt(text, blanks[0].length) ? text.slice(blanks[0].length) : text;
}

const RUBRIC_ONLY_SEGMENT = /^(?:questions?|consignes?)(?:\s+(?:sur|de|du)\s+(?:le|la|les|l['’])?\s*\p{L}+(?:\s+\p{L}+){0,2})?\s*:?$/iu;
const RECAP_LABEL = /(?<![\p{L}])[àa]\s+(?:retenir|savoir)\s*:\s*(?=\S)/iu;
const DECLARATIVE_CONTEXT_START =
  /^(?:(?:un|une|le|la|les|ce|cet|cette|ces|dans|sur|pour|au|aux|il|elle|on)\s+|l['’]\s*\p{L})/iu;

/** Le titre d'une fiche (« Fiche d'exercices n°3 – Les décimaux ») et un exercice qui a son énoncé (« Exercice 1 : Complète… »). */
const SHEET_TITLE_START = /^(?:la\s+|une\s+|ma\s+)?fiches?(?![\p{L}])/iu;
const BARE_EXERCISE_LABEL = /^(?:exercices?|exos?|ex|activit[ée]s?|probl[èe]mes?|questions?)\.?\s*(?:n°\s*)?\d+\s*[:.)\-–—]?$/iu;
const EXERCISE_WITH_CONTENT = /^(?:exercices?|exos?|ex|activit[ée]s?|probl[èe]mes?|questions?)\.?\s*(?:n°\s*)?\d+\s*[:.)\-–—]\s*\S/iu;
/** « La colorier », « Les relire », « L'apprendre » : un pronom complément devant l'infinitif est un ordre (« puis la colorier »), pas une phrase d'énoncé qui commence par « la ». */
function startsWithObjectPronounAndInfinitive(tidy: string): boolean {
  const pronoun = /^(?:la|le|les)\s+|^l['’]\s*/iu.exec(tidy);
  if (pronoun === null) return false;
  const verb = matchActionVerb(tidy.slice(pronoun[0].length));
  return verb !== null && verb.index === 0 && /(?:er|ir|re)$/iu.test(verb.word);
}
/** Les débuts de phrase qui annoncent la consigne qui suit (« Ensuite, … », « Pour le cours de maths, … », « Après, … ») : derrière une puce, ils restent le contexte de cette consigne. */
const BULLET_LEAD_IN = new RegExp(`^(?:ensuite|puis|enfin|alors|maintenant|donc|d['’]abord|apr[èe]s|${LEADING_COMPLEMENT})(?![\\p{L}])`, 'iu');
/** Une subordonnée sans verbe de consigne (« Sachant que… ») donne un contexte à la consigne qui suit, ce n'est pas une étape. */
const SUBORDINATE_START =
  /^(?:sachant|si|quand|lorsque|en\s+utilisant|en\s+prenant|[àa]\s+l['’]aide)(?![\p{L}])/iu;


/**
 * Une étiquette courte devant la consigne : « À la maison : relire le chapitre… », « Dictée : apprendre les mots… », « Exercise 3 p. 25 :
 * Complete… », « Pour demain : faire… ». Elle part quand ce qui la suit commence par un verbe de consigne (et que l'étiquette n'en est
 * pas un : « Calcule : a) … » garde son verbe) ; « Rappel : 1 km = 1 000 m » n'est pas touché.
 */
const LEADING_SHORT_LABEL = /^([^:.?!\n]{2,40}):\s+/u;
const INFORMATION_LABEL =
  /^(?:vocabulary|vocabulaire|words|mots|key\s+words|mots-cl[ée]s|useful\s+(?:language|expressions)|expressions|lexique|word\s*bank|rappel|remember|reminder|examples?|exemples?)$/iu;
/** « arts plastiques – apporter des feutres », « Techno - finir la maquette » : la matière (ou le jour) et un tiret devant le travail. */
const DASHED_HEADER = /^([^:.?!\n–—]{2,40}?)\s+[–—-]\s+(?=\S)/u;
const NUMBERED_SECTION_DASH = /^(?:unit|lesson|module|chapter|chapitre|part|partie|section|task|step|level|week|day|s[ée]ance|session|le[çc]on|exercise|activity)\s*(?:n°\s*)?(?:\d{1,3}|[A-D])\s+[–—-]\s+(?=\S)/iu;
function withoutDashedHeader(text: string): string {
  const numbered = NUMBERED_SECTION_DASH.exec(text);
  if (numbered && segmentStartsWithVerb(text.slice(numbered[0].length))) return text.slice(numbered[0].length);
  const match = DASHED_HEADER.exec(text);
  if (!match) return text;
  const header = readHeader(match[1]);
  if (header.words === 0 || header.end < match[1].trimEnd().length || !STRONG_HEADER_WORD.test(match[1])) return text;
  const rest = text.slice(match[0].length);
  return segmentStartsWithVerb(rest) || HOMEWORK_ENTRY.test(rest) || NOMINAL_WORK.test(rest) || REFERENCE_AT_START.test(rest) ? rest : text;
}
/**
 * Devant le deux-points, une phrase qui porte une donnée (« Le grillage coûte 10 € le mètre : calcule… », « On donne AB = 5 cm : trace… »,
 * « Un sac contient 24 pommes : calcule… ») n'est pas une simple étiquette : retirée devant la consigne comme les autres, elle en devient
 * l'introduction (`onDatum`), sinon la consigne n'a plus de quoi calculer.
 * Une donnée, c'est un nombre qui n'est ni un numéro d'exercice ou de page ni une date (`withoutLabels`), et qui a son unité, est pris dans
 * une égalité, ou se lit dans une phrase d'au moins quatre mots (« Semaine 12 », « Séance 3 » restent des étiquettes).
 */
const NUMBER_WITH_ITS_UNIT =
  /\d\s?(?:[€$%°]|(?:km\/h|km|hm|dam|dm|cm|mm|m|kg|mg|g|hl|dl|cl|ml|l|h|min|s|ans?|euros?|centimes?|m[èe]tres?|litres?|grammes?|kilos?|kilogrammes?|heures?|minutes?|secondes?|degr[ée]s?)(?![\p{L}]))/iu;
/** « Vrai ou faux ? » (ou « True or false? ») seul, et le « Justifie (ta réponse) » qui peut le suivre : la question de chaque affirmation numérotée qui vient après. */
const TRUE_OR_FALSE_HEAD = /^(?:vrai\s+ou\s+faux|true\s+or\s+false)\s*\?$/iu;
const JUSTIFY_ALONE = /^justifi(?:e|ez|er)(?:\s+(?:ta|ton|tes|votre|vos|chaque)\s+(?:r[ée]ponses?|choix))?$/iu;
/** Un trou à compléter (« She has 2 cats and ___ dog », « Il ... mangé ») ou un verbe à conjuguer (« Nous (manger) 3 pommes ») : la phrase est un élément d'exercice, pas une donnée. */
const BLANK_TO_FILL = /_{2,}|\.{3}|…|\(\s*\p{L}+(?:er|ir|re|oir)\s*\)/u;
function statesADatum(label: string): boolean {
  const text = withoutLabels(label);
  if (!/\d/u.test(text)) return false;
  return NUMBER_WITH_ITS_UNIT.test(text) || text.includes('=') || text.split(/\s+/u).filter(Boolean).length >= 4;
}
function withoutLeadingLabel(text: string, onDatum?: (datum: string) => void): string {
  const dashed = withoutDashedHeader(text);
  if (dashed !== text) return dashed;
  const match = LEADING_SHORT_LABEL.exec(text);
  if (!match) return text;
  const rest = withoutDashedHeader(text.slice(match[0].length));
  const restIsWork = segmentStartsWithVerb(rest) || HOMEWORK_ENTRY.test(rest) || NOMINAL_WORK.test(rest) || REFERENCE_AT_START.test(rest);
  if (!restIsWork || segmentStartsWithVerb(match[1].trim())) return text;
  // « Vocabulary: play football, listen to music, watch TV » : une liste de mots à connaître, avec des verbes dedans, n'est pas une suite de consignes.
  if (INFORMATION_LABEL.test(match[1].trim()) && (rest.match(/[,;]/gu)?.length ?? 0) >= 2) return text;
  if (statesADatum(match[1])) onDatum?.(match[1].trim());
  return rest;
}

/**
 * Une ligne de Pronote qui ne donne qu'une référence : « Exercice 5 p.120 n°3, 4 et 5 », « Exercices 14 et 15 page 87 », « Ex. 4 p. 52 ».
 * Sans verbe, elle disparaissait derrière l'étiquette retirée ; c'est pourtant le travail du soir : « Fais l'exercice 5 p 120 n° 3, 4 et 5 ».
 * `null` quand la ligne dit autre chose que la référence.
 */
/** Ce qui peut précéder la référence sur la même ligne : « Pour le 18/10 », « À faire pour demain : », « Devoirs : », « Workbook page 19 ». */
const WORK_PREFIX = new RegExp(
  `^(?:\\s|[:,.;-]|(?:à\\s+faire|pour|avant|devoirs?|travail|le|du|demain|prochain|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|\\d{1,2}(?:\\/\\d{1,2}(?:\\/\\d{2,4})?)?|${BOOK_WORD}|(?:pp?\\.?|pages?)\\s*\\d+(?:\\s*(?:à|-|–)\\s*\\d+)?|in|dans)(?![\\p{L}\\d]))*$`,
  'iu'
);
/** Une rubrique devant la référence (« Grammaire : exercices 2 et 3 page 56 ») : elle ne change pas le travail. */
const SECTION_LABEL_PREFIX = /^[^:.?!\n]{1,30}:\s*/u;
/** Où est l'exercice, quand la ligne le dit : « Workbook page 19 », « page 85 ». */
const WHERE_IS_THE_EXERCISE = new RegExp(`${BOOK_WORD}(?:\\s*(?:pp?\\.?|pages?)\\s*\\d+)?|(?:pp?\\.?|pages?)\\s*\\d+`, 'iu');
/** Ce qui suit la référence sans être un travail de plus : « du livre », « de la fiche », « du cahier d'exercices », « en entier ». */
const REFERENCE_TAIL =
  /(?:\s+(?:recto(?:[\s-]+verso)?|verso|(?:du|de\s+la|de\s+l['’]|des|dans\s+(?:le|la|les|l['’])|sur\s+(?:le|la|les|l['’])|au|aux|à\s+la)\s+[\p{L}'’-]+(?:\s+[\p{L}'’-]+){0,3}(?:\s+\d{1,3})?|en\s+entier|en\s+classe|à\s+la\s+maison|(?:sans|avec)\s+(?:la\s+)?(?:calculatrice|aide|r[èe]gle|compas|[ée]querre)))?(?:\s+(?:svp|stp|merci|s['’]il\s+(?:te|vous)\s+pla[iî]t|[àa]\s+rendre\s+(?:au|en|sur|par|via|dans)\s+[\p{L}'’ \d/]{1,40}|(?:pour|avant|d['’]ici)\s+(?:demain|apr[èe]s-demain|(?:lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)(?:\s+\d{1,2}(?:er)?(?![\d\p{L}/]))?|ce\s+soir|le\s+\d{1,2}(?:\/\d{1,2}(?:\/\d{2,4})?)?|\d{1,2}\s?h(?:\s?\d{2})?|la\s+semaine\s+prochaine|la\s+prochaine\s+(?:fois|s[ée]ance))))*(?:\s*\([^()]{0,60}\))*$/iu;

/** Les travaux à la maison qui ne décrivent pas le contenu d'un exercice : une référence placée devant eux est elle-même du travail. */
const HOMEWORK_VERB_SOURCE =
  'apprendre|apprends|apprenez|réviser|révise|revoir|revois|terminer|termine|finir|finis|préparer|prépare|mémoriser|mémorise|relire|relis|rendre|rends|apporter|apporte|réciter|récite' +
  '|learn|revise|study|prepare|finish|bring|memori[sz]e|review';
const HOMEWORK_VERB_START = new RegExp(`^(?:${HOMEWORK_VERB_SOURCE})(?![\\p{L}])`, 'iu');
/**
 * Une référence suivie d'un travail à la maison sur la même ligne (« Ex 12 p 85 Apprendre la leçon », un collage qui a perdu ses retours à la ligne) :
 * les deux sont du travail, la référence ne disparaît pas derrière son étiquette.
 */
export const REFERENCE_THEN_HOMEWORK = new RegExp(
  `(?<![\\p{L}\\d])((?:exercices?|exos?|ex)\\s*(?:n°\\s*)?\\d+(?:\\s*(?:,|et|à)\\s*\\d+)*(?:\\s*(?:pp?|pages?)\\s*\\d+(?:\\s*(?:à|-|–)\\s*\\d+)?)?(?:\\s*n°\\s*\\d+(?:\\s*(?:,|et|à)\\s*\\d+)*)?)(?:[^\\S\\n]*[,;+&][^\\S\\n]*|[^\\S\\n]+(?:et|puis|ensuite)[^\\S\\n]+|[^\\S\\n]+)(?=(?:${HOMEWORK_VERB_SOURCE})(?![\\p{L}]))`,
  'giu'
);

function withoutListMarker(segment: string): string {
  return segment.replace(LEADING_LIST_MARKER, '').replace(LEADING_BULLET, '').trim();
}

/**
 * Une référence seule (« Ex 12 p 85 ») est du travail quand rien ne la suit, ou quand ce qui la suit est une autre référence ou un travail
 * à la maison (« Apprendre la leçon »). Quand ses questions suivent (« Exercice 7 page 91. » puis « 1) Calcule… »), c'est un en-tête.
 */
function referenceStandsAlone(next: string | undefined): boolean {
  if (next === undefined) return true;
  // « ex 12 p 85. Ensuite lire le chapitre 3 » : un mot de liaison (ensuite, puis, enfin, et…) enchaîne deux travaux, la référence n'est pas l'en-tête de ce qui suit.
  if (/^(?:ensuite|puis|enfin|et|apr[èe]s|then|next|and)(?![\p{L}])/iu.test(next.trimStart())) return true;
  const bare = withoutListMarker(next);
  const tidy = tidyQuestion(bare);
  // « ex 12 p 85⏎rédaction 15 lignes sur mes vacances » : un nom de travail (rédaction, lecture, résumé…) n'est pas une consigne de l'exercice.
  if (NOMINAL_WORK.test(tidy)) return true;
  // « Ex 12 p 30 » puis « Leçon 4 à apprendre » : un autre travail du cahier de textes, pas les questions de l'exercice.
  return referenceOnlyInstruction(bare) !== null || HOMEWORK_VERB_START.test(tidy) || HOMEWORK_ENTRY.test(tidy) || WORK_PREFIX.test(tidy);
}

/** Ce qui précède une référence sans la changer : un en-tête, un livre, une rubrique, ou un ou deux mots sans verbe (« angl ex 2 p 17 », « fr conjugaison fiche 5 »). */
function isWorkPrefix(prefix: string): boolean {
  if (WORK_PREFIX.test(prefix)) return true;
  const header = readHeader(prefix);
  if (header.words > 0 && header.end >= prefix.trimEnd().length) return true;
  // « ce soir workbook p 14 » : des mots d'en-tête, puis le livre et la page.
  if (header.words > 0 && header.end > 0 && WORK_PREFIX.test(prefix.slice(header.end))) return true;
  const words = prefix.trim().split(/\s+/u);
  return words.length >= 1 && words.length <= 2 && words.every((word) => SUBJECT_ABBREVIATION.test(word));
}
const SUBJECT_ABBREVIATION = new RegExp(`^(?:${SUBJECT_ABBREVIATION_SOURCE})\\.?$`, 'iu');

/**
 * « maths ex 1 3 p 40 », « ex 14 15 16 p 92 » : un parent tape les numéros des exercices sans « et » ni virgule. Devant la page, ils se lisent comme une liste
 * (« ex 1 et 3 p 40 ») ; sans la page, « ex 5 62 » reste tel quel (le 62 peut être une page).
 */
const SPACED_EXERCISE_NUMBERS = new RegExp(
  `(?<![\\p{L}\\d])((?:${REFERENCE_WORDS})\\.?\\s*(?:n°\\s*)?)(\\d{1,2}(?:\\s+(?:et\\s+)?\\d{1,2})+)(?=\\s*(?:pp?\\.?|pages?)\\s*\\d)`,
  'giu'
);
/** « ex 8 9 et 12 p 54 pas la 10 », « ex 3 et 4 sauf le 4 » : l'exercice que l'on ne fait pas se garde entre parenthèses, comme « (pas le 10) » (sans cela « 10 » restait une donnée et la référence n'était plus un travail). */
const EXCLUDED_ITEM = /[\s,;]+((?:pas(?:\s+besoin\s+de\s+(?:re)?faire)?|sauf|except[ée]|hors)\s+(?:l['’]\s*|(?:le|la|les)\s+)?(?:(?:exercices?|exos?|ex\.?)\s*)?\d+[a-d]?(?:\s*(?:,|et)\s*\d+[a-d]?)*)$/iu;
const withExcludedItem = (text: string): string => text.replace(EXCLUDED_ITEM, ' ($1)');
/**
 * La même mise entre parenthèses, dans le texte entier et avant tout le reste : « …exercices 5 6 et 7 page 74 pas le 6 + carte à compléter ». Sans elle le « 6 » de « pas le 6 » était
 * lu comme une donnée du calcul (surligné) tant que la référence n'avait pas été réécrite. Seul un « pas le N » derrière une référence d'exercice est touché.
 */
const EXCLUDED_ITEM_IN_TEXT = /(?<=\d)([^\S\n]+(?:pas(?:[^\S\n]+besoin[^\S\n]+de[^\S\n]+(?:re)?faire)?|sauf|except[ée]|hors)[^\S\n]+(?:l['’][^\S\n]*|(?:le|la|les)[^\S\n]+)?(?:(?:exercices?|exos?|ex\.?)[^\S\n]*)?\d+[a-d]?(?:[^\S\n]*(?:,|et)[^\S\n]*\d+[a-d]?)*)(?=[^\S\n]*(?:$|[.;!?\n+&,(]|[^\S\n](?:et|puis|svp|stp|merci|pour|avant)[^\S\n]|[^\S\n](?:svp|stp|merci)$))/gimu;
const withExcludedItemsInText = (text: string): string =>
  text.replace(EXCLUDED_ITEM_IN_TEXT, (match: string, item: string, offset: number, whole: string) =>
    /(?<![\p{L}\d])(?:exercices?|exos?|ex|probl[èe]mes?|fiches?)\.?\s*(?:n°\s*)?\d/iu.test(whole.slice(Math.max(0, offset - 90), offset + 1)) ? ` (${item.trim()})` : match
  );
/** « workbook p 20 ex 1 2 », « livre page 45 exercices 6 7 8 » : la page est dite avant, les numéros qui suivent « ex » sont des exercices (« 1 et 2 »), pas une page. */
const SPACED_EXERCISE_NUMBERS_AFTER_A_PAGE = new RegExp(
  `(?<=(?<![\\p{L}\\d])(?:pp?\\.?|pages?)\\s*\\d{1,3}\\s+(?:${REFERENCE_WORDS})\\.?\\s*(?:n°\\s*)?)(\\d{1,2}(?:\\s+(?:et\\s+)?\\d{1,2})+)(?=\\s*(?:$|[+&,;.!?)\\n]|\\s(?:et|puis|pour|avant|svp|stp|merci)(?![\\p{L}])))`,
  'giu'
);
const toNumberList = (numbers: string): string => {
  const list = numbers.split(/\s+(?:et\s+)?/u);
  return `${list.slice(0, -1).join(', ')} et ${list[list.length - 1]}`;
};
const SPACED_PAGE_NUMBERS = /(?<![\p{L}\d])((?:pages|pp\.?)\s*)(\d{1,3}(?:\s+\d{1,3}){1,3})(?![\p{L}\d.,/])/giu;
const withListedNumbers = (text: string): string =>
  text
    .replace(SPACED_EXERCISE_NUMBERS, (_match: string, word: string, numbers: string) => `${word}${toNumberList(numbers)}`)
    .replace(SPACED_PAGE_NUMBERS, (_match: string, word: string, numbers: string) => `${word}${toNumberList(numbers)}`)
    .replace(SPACED_EXERCISE_NUMBERS_AFTER_A_PAGE, (_match: string, numbers: string) => toNumberList(numbers));

function referenceOnlyInstruction(segment: string, next?: string, bookPageAllowed = true): string | null {
  // Un en-tête (« Exercice 7 page 91 : ») n'est pas du travail ; une référence précise (« n°3, 4 et 5 »), plusieurs exercices (« Exercices 14 et 15 »)
  // ou une référence que ses questions ne suivent pas (« Ex 12 p 85 » seul) en est un.
  if (/:\s*$/u.test(segment)) return null;
  const text = withExcludedItem(withListedNumbers(segment.trim().replace(/[\s.:;!]+$/u, '').replace(/\s+(?:svp|stp|merci)$/iu, '')));
  // « fiche 3, verbes du 1er groupe à l'imparfait » : la référence et, après une virgule ou un tiret, ce qu'elle contient (sans verbe de consigne).
  const described = DESCRIBED_REFERENCE.exec(text);
  if (described && matchActionVerb(described[2]) === null && !segmentStartsWithVerb(described[2])) {
    const inner = referenceOnlyInstruction(described[1], next, false);
    if (inner) return `${inner}, ${described[2]}`;
  }
  // (« il y a un problème 14 page 91 et une poésie à apprendre » : un problème est un travail comme un exercice.)
  if (new RegExp(`^(?:\\d+|${NUMBER_WORD})\\s+(?:exos?|exercices?|probl[èe]mes?(?=[^\\n]*\\d))(?![\\p{L}])`, 'iu').test(text) && !/[?!]/u.test(text) && text.split(/\s+/u).length <= 8) return `Fais ${text}`;
  // « pr demain : fiche d'exercices de maths recto verso » : une fiche d'exercices sans verbe est le travail (« Fais la fiche d'exercices… »).
  const sheet = SHEET_ONLY.exec(text);
  if (bookPageAllowed && sheet && isWorkPrefix(sheet[1]) && matchActionVerb(sheet[2]) === null && !/[:?!]/u.test(sheet[2])) return `Fais la ${sheet[2].replace(/^(?:la|une|ma)\s+/iu, '')}`;
  // « anglais workbook p 14 », « manuel p 45 à 47 » : une page du livre, sans numéro d'exercice, est le travail.
  const bookPage = BOOK_PAGE_ONLY.exec(text);
  if (bookPageAllowed && bookPage && isWorkPrefix(bookPage[1]) && referenceStandsAlone(next)) {
    const [, , book, from, to] = bookPage;
    return `Fais ${to ? `les pages ${from} à ${to}` : `la page ${from}`} (${book.toLowerCase()})`;
  }
  const match = new RegExp(`(?<![\\p{L}\\d])(${REFERENCE_WORDS})\\.?(\\s+(?:de|d['’]|du)\\s*[\\p{L}'’ -]{1,30}?)?\\s*(?=\\d|n°|${NUMBER_WORD})`, 'iu').exec(text);
  if (!match) return null;
  // « fiche de calcul mental n° 6 » : ce que dit la fiche se garde entre « fiche » et son numéro.
  const descriptor = (match[2] ?? '').trim();
  const rawPrefix = text.slice(0, match.index).replace(/(?:l['’]|(?<![\p{L}])(?:les?|la|des|mes|ma)\s+)$/iu, '');
  const prefix = WORK_PREFIX.test(rawPrefix) ? rawPrefix : rawPrefix.replace(SECTION_LABEL_PREFIX, '');
  if (!isWorkPrefix(prefix)) return null;
  const reference = descriptor ? `${match[1]} ${text.slice(match.index + match[0].length)}` : text.slice(match.index);
  const plural = /s$/iu.test(match[1]) || /^\p{L}+\.?\s*(?:n°\s*)?\d+[a-d]?\s*(?:,|et|and|&|\+)\s*\d/u.test(reference);
  if (!(plural || /n°/u.test(reference) || referenceStandsAlone(next))) return null;
  const core = reference.replace(REFERENCE_TAIL, '');
  const rest = withoutLabels(core).replace(/(?<![\p{L}\d])(?:et|and|à)(?![\p{L}\d])|[\s,.;:()-]/giu, '');
  if (rest.length > 0) return null;
  // Le livre et la page dits devant la référence ne se perdent pas : « Fais les exercices 2 and 3 (Workbook page 19) ».
  const where = WHERE_IS_THE_EXERCISE.exec(prefix)?.[0];
  // (« questions 1 à 3 p 112 » se répond : « Réponds aux questions 1 à 3 p 112 ».)
  const answers = /^quest/iu.test(match[1]);
  const [one, many] = answers
    ? ['à la question', 'aux questions']
    : /^activ/iu.test(match[1])
      ? ['l’activité', 'les activités']
      : /^probl/iu.test(match[1])
        ? ['le problème', 'les problèmes']
        : /^fiche/iu.test(match[1])
          ? ['la fiche', 'les fiches']
          : ['l’exercice', 'les exercices'];
  const named = descriptor ? `${descriptor} ${text.slice(match.index + match[0].length).trim()}` : reference.slice(match[0].length).trim();
  return `${answers ? 'Réponds' : 'Fais'} ${plural ? many : one} ${named}${where ? ` (${where.trim()})` : ''}`;
}
const SHEET_ONLY =
  /^(.*?)((?:la\s+|une\s+|ma\s+)?fiches?\s+(?:d['’]\s*(?:exercices|activit[ée]s|entra[îi]nement)|de\s+(?:r[ée]vision|calcul(?:\s+mental)?|lecture|conjugaison|grammaire|vocabulaire|orthographe|g[ée]om[ée]trie|probl[èe]mes))(?:\s+[\p{L}'’-]+){0,4}(?:\s*\([^()]{0,40}\))?)$/iu;
const BOOK_PAGE_ONLY = new RegExp(`^(.*?)(?<![\\p{L}])(${BOOK_WORD})\\s*(?:pp?\\.?|pages?)\\s*(\\d+)(?:\\s*(?:à|-|–)\\s*(\\d+))?$`, 'iu');
/** « fiche 3, verbes du 1er groupe à l'imparfait » : une référence (qui finit par son numéro), puis ce qu'elle contient. */
const DESCRIBED_REFERENCE = /^(.+?\d)\s*[,–-]\s+(\p{L}[\p{L}\d'’ ]{2,60})$/u;


/**
 * Nettoie une phrase de consigne : sans marqueur, sans « Exercice 4 : », sans « Puis », sans point final.
 * `data` reçoit les phrases de données retirées devant un deux-points (« Le grillage coûte 10 € le mètre ») : elles introduisent la consigne.
 */
export function tidyQuestion(segment: string, keepEnd = false, data?: string[]): string {
  let text = segment.trim();
  for (let pass = 0; pass < 3; pass += 1) {
    const before = text;
    const removed: string[] = [];
    const withoutMarker = text.replace(LEADING_LIST_MARKER, '').replace(LEADING_BULLET, '');
    const afterLabel = withoutLeadingLabel(withoutLeadingExerciseLabel(withoutLeadingSubjectWord(withoutMarker)), (datum) => removed.push(datum)).trimStart();
    const withoutReference = afterLabel.replace(/^(?:pp?\.?|pages?)\s*\d+(?:\s*(?:à|-|–)\s*\d+)?\s*[:.]?\s*/iu, '');
    // « Exercice 5 p 45 à finir » : si l'étiquette partait, il ne resterait que « à finir », sans dire quel exercice ; « Page 85 exercices 12 et 13
    // à terminer » perdrait de même sa page.
    const keepsItsReference = TO_DO_TAIL_START.test(withoutReference) || (withoutReference !== afterLabel && HOMEWORK_ENTRY.test(withoutReference));
    if (!keepsItsReference) data?.push(...removed);
    text = withoutLeadingAfter((keepsItsReference ? withoutMarker : withoutReference).replace(LEADING_CONNECTOR, ''))
      // « Merci de signer le carnet », « Veuillez signer… », « Prière de rendre… » : la politesse part devant l'infinitif, la consigne commence par son verbe.
      .replace(LEADING_POLITE, (lead: string, offset: number, whole: string) => (startsWithAnOrderedInfinitive(whole.slice(offset + lead.length)) ? '' : lead))
      .trim();
    if (text === before) break;
  }
  // Le point final de la phrase part ; des points de suspension (« Nous allons à la ... ») sont la place à remplir : ils restent.
  // Le point d'une abréviation en fait partie : « …en 753 av. J.-C. », « …pomme, poire, etc. ».
  if (!keepEnd) text = text.replace(/[\s,;]+(?:puis|ensuite|enfin|et|alors)\s*:\s*$/iu, '').replace(/[\s,;:]+$/u, '').replace(/(?<!\.|(?<![\p{L}\d])(?:J\.-C|etc))\.$/u, '').trim();
  return capitalizeFirst(text);
}

/**
 * La phrase raccourcie à une ligne : la 1re phrase, 18 mots au plus. Le point d'une abréviation ne la finit pas
 * (« Calcule l'âge de M. Dupont… » ne s'arrête pas à « M. »).
 */
export function shortenToOneLine(text: string, maxWords = 18): string {
  const masked = maskAbbreviationDots(text);
  const firstSentence = unmaskDots((masked.split(/(?<=[.!?])\s+/u)[0] ?? masked).trim());
  const words = firstSentence.split(/\s+/u);
  return words.length <= maxWords ? firstSentence : `${words.slice(0, maxWords).join(' ')}…`;
}

/**
 * La consigne du plan Bivouac. Une seule phrase : raccourcie à une ligne (`shortenToOneLine`). Plusieurs phrases (les consignes réunies
 * dans la cinquième étape par `capSeeds`, ou deux phrases que le découpage n'a pas séparées) : gardées toutes. La première phrase seule
 * faisait disparaître les autres de l'écran d'une soirée difficile, et l'enfant croyait le devoir fini.
 */
export function shortenForBivouac(text: string): { line: string; oneAction: boolean } {
  const sentences = maskAbbreviationDots(text).split(/(?<=[.!?])\s+/u).filter((sentence) => sentence.trim().length > 0);
  return sentences.length > 1 ? { line: text, oneAction: false } : { line: shortenToOneLine(text), oneAction: true };
}

/** « Sachant que… » + « Calcule… » → « Sachant que…, calcule… » ; une phrase complète garde son point. */
export function joinContext(context: string, question: string): string {
  // (« Protocole : » + « Remplis le verre » ne devient pas « Protocole :, remplis le verre » : après un « : » ou une virgule, la consigne suit telle quelle.)
  if (/[.?!…:;,]$/u.test(context)) return `${context} ${question}`;
  const lowered = question.charAt(0).toLowerCase() + question.slice(1);
  return `${context}, ${lowered}`;
}

const NOUN_LOOKING_LIKE_A_VERB = /^(?:expos[ée]s?|r[ée]sum[ée]s?)$/iu;
/** Détecte le verbe de consigne d'une phrase (forme de l'énoncé, 1re lettre en majuscule), sinon `null`. */
export function findActionVerb(question: string): string | null {
  const main = matchActionVerb(question);
  const start = sentenceStartVerb(question);
  // « expose sur les dinosaures a preparer », « resume du chapitre 3 a faire » : sans accent, le nom du cahier de textes s'écrit comme un verbe de consigne ;
  // c'est le travail « à préparer », « à faire » qui nomme l'étape (pas « Expose »).
  const entryVerb = HOMEWORK_ENTRY.exec(question)?.[1];
  const leadWord = main && main.index === 0 ? main.word : (start ?? undefined);
  if (entryVerb && leadWord && NOUN_LOOKING_LIKE_A_VERB.test(leadWord)) {
    return entryVerb.charAt(0).toUpperCase() + entryVerb.slice(1).toLowerCase();
  }
  // « Dis si l'affirmation est vraie ou fausse et justifie » : la consigne est « Dis », pas le verbe qui vient après.
  let raw = start && (!main || main.index > 0) ? start : (main?.word ?? start) ?? HOMEWORK_ENTRY.exec(question)?.[1] ?? nominalWorkVerb(question);
  // « Le prof d'anglais veut qu'elle écrive 10 phrases » : le travail s'appelle « écrive », pas « le prof d'anglais veut ».
  if (raw && start && raw === start && SUBJUNCTIVE_ASKER_END.test(raw)) raw = SUBJUNCTIVE_VERB.exec(question)?.[1] ?? raw;
  return raw ? raw.charAt(0).toUpperCase() + raw.slice(1).toLowerCase() : null;
}

/** Une opération sans mot (« 3/4 + 5/6 », « 12 × 3 ») : il n'y a rien à estimer « à vue de nez ». */
export function isBareExpression(question: string): boolean {
  const body = question.replace(ACTION_VERB_REGEX, '').trim();
  return /\d/u.test(body) && /^[\s\d.,+\-−×÷*/:()x%=]+$/u.test(body);
}
/** Une étape avant sa mise en forme : la consigne, et ce qui la précède dans l'énoncé (le contexte). */
export interface StepSeed {
  question: string;
  context: string;
  /** Le verbe de la consigne qui gouverne cet élément de liste (« Simplifie les fractions suivantes. a) 6/8 ») : l'élément n'en a pas à lui. */
  verb?: string;
  /** L'introduction vient de la question elle-même (« 2) Le grillage coûte 10 € le mètre. Calcule… ») : elle ne vaut pas pour les suivantes, contrairement à l'introduction d'un problème. */
  contextOfItsItem?: true;
}

/**
 * Une consigne qui suit une phrase citée sans point entre les deux (« Lis : « Bonjour ! dit Léa. » Souligne les verbes de parole. ») : la ponctuation de
 * la citation est masquée, la phrase finit à « » ». Seul un verbe de consigne ouvre alors une nouvelle phrase (« » dit Léa » reste attaché à sa citation).
 */
const QUOTE_END_BOUNDARY_REFERENCE_SOURCE = `(?<=[.?!\\uE000-\\uE002]\\s*[»”])\\s+(?=(?:${ACTION_VERB_SOURCE}|${CLAUSE_START_VERB_SOURCE})(?![\\p{L}]))`;
/** L'expression d'origine (le regard en avant recopiait les listes de verbes), construite à la demande : la référence de `devoir-decoupage-identique.test.ts`. */
export const quoteEndBoundaryReference = lazily(() => new RegExp(QUOTE_END_BOUNDARY_REFERENCE_SOURCE, 'iu'));
// Les blancs derrière la citation se lisent d'un bloc (le verbe ne peut pas commencer par un blanc) : le préfixe court, puis le verbe lu par `consigneVerbAt`.
const QUOTE_END_BOUNDARY_FINDER = prefixFinder('(?<=[.?!\\uE000-\\uE002]\\s*[»”])\\s+', (text, match) => {
  const end = match.index + match[0].length;
  return consigneVerbAt(text, end) ? end : -1;
});
export const splitAtQuoteEnds = (piece: string): string[] => splitAtMatches(piece, [QUOTE_END_BOUNDARY_FINDER]);

/**
 * La phrase pose-t-elle une question à l'enfant ? Le « ? » d'une phrase citée (« Comment t'appelles-tu ? » demande le Cyclope.) n'en est pas une,
 * sauf si la phrase n'est que cette citation.
 */
export function asksQuestion(text: string): boolean {
  const outside = text.replace(/«[^»]{0,800}»/gu, ' ');
  return /[\p{L}\p{N}]/u.test(outside) ? outside.includes('?') : text.includes('?');
}

/**
 * Une consigne de choix (« Coche… », « Entoure la bonne réponse… ») introduit des propositions, pas des sous-questions :
 * « a) 12 b) 14 » n'y est pas une liste d'étapes.
 */
const SELECTION_HEAD =
  /(?<![\p{L}])(?:choisis|choisir|choisissez|coche|cocher|cochez|entoure|entourer|entourez|souligne|souligner|soulignez|relie|relier|reliez|associe|associer|associez|parmi|bonnes?\s+r[ée]ponses?|propositions?)(?![\p{L}])/iu;

/** Le début d'un indice : « Indice : », « Astuce : », « Coup de pouce : », « Conseil : ». Le texte derrière aide la consigne qui précède. */
const HINT_LABEL = /^(?:indices?|astuces?|conseils?|coups?\s+de\s+pouce|aide|petite\s+aide)\s*:\s*\S/iu;

/** Une suite d'au moins trois éléments courts séparés par « ; » ou « , », dont un nombre : « 18 ; 25 ; 42 ; 56 ; 60. » */
function isBareDataList(tidy: string): boolean {
  const parts = tidy.replace(/\.+$/u, '').split(/\s*[;,]\s*/u).filter((part) => part.length > 0);
  return parts.length >= 3 && parts.every((part) => part.split(/\s+/u).length <= 4) && parts.some((part) => /\d/u.test(part));
}
/** La consigne renvoie à une liste qui suit : « Parmi ces nombres, lesquels… ? », « Range les nombres suivants : ». */
const POINTS_TO_A_LIST = /(?<![\p{L}])(?:parmi|ces\s+\p{L}+|ceux|celles|lesquel\p{L}*|suivant\p{L}*|ci-dessous|ci-dessus)(?![\p{L}])/iu;
/** Les sous-questions « a) … b) … c) … » collées sur une même ligne (minuscules seulement : « A) B) C) » sont des propositions). */
const FLAT_LETTER_ITEM_SPLIT = /(?<!\([^()]*)\s+(?=[b-d]\)\s|[b-d]\.\s+\p{L})/u;

const SEGMENT_STARTS_WITH_VERB_REFERENCE_SOURCE = `^(?:${CLITIC_BEFORE_INFINITIVE})?(?:${ACTION_VERB_SOURCE}|${CLAUSE_START_VERB_SOURCE}|${GENERIC_INFINITIVE}|${SUBJUNCTIVE_HEAD})(?![\\p{L}])`;
/** L'expression d'origine (elle recopiait les deux listes de verbes), construite à la demande : la référence de `devoir-decoupage-identique.test.ts`. */
export const segmentStartsWithVerbReference = lazily(() => new RegExp(SEGMENT_STARTS_WITH_VERB_REFERENCE_SOURCE, 'iu'));
const SEGMENT_START_OTHER_VERBS_AT = lazily(() => new RegExp(`(?:${GENERIC_INFINITIVE}|${SUBJUNCTIVE_HEAD})(?![\\p{L}])`, 'iuy'));
const readsAsAVerbAt = (text: string, index: number): boolean => consigneVerbAt(text, index) || stickyTestAt(SEGMENT_START_OTHER_VERBS_AT(), text, index);
/** Le morceau commence-t-il par un verbe de consigne (avec ou sans pronom devant un infinitif) ? */
export function segmentStartsWithVerb(text: string): boolean {
  const clitic = stickyMatchAt(CLITIC_BEFORE_INFINITIVE_AT(), text, 0);
  return (clitic !== null && readsAsAVerbAt(text, clitic[0].length)) || readsAsAVerbAt(text, 0);
}
// Après « , », « et » ou « puis », les verbes de tête de proposition ouvrent une étape (les autres verbes sont coupés par `splitStatement`) ; après un signe
// (« & », « / », « – », « — »), tous les verbes de consigne le font : « Lis le texte – écris un résumé ».
const CLAUSE_START_VERB_COORDINATION_REFERENCE_SOURCE =
  `(?:(?:\\s*[,;]\\s*(?:(?:puis|enfin|ensuite|then|aussi|[ée]galement)\\s+)*|\\s+(?:et|puis|enfin|ensuite|and|then)\\s+(?:(?:aussi|[ée]galement|encore)\\s+)?(?:(?:[àa]|de)\\s+|d['’])?)(?=(?:${CLITIC_BEFORE_INFINITIVE})(?:${ACTION_VERB_SOURCE}|${CLAUSE_START_VERB_SOURCE})(?![\\p{L}])|(?:${CLAUSE_START_VERB_SOURCE}|${GENERIC_INFINITIVE}|(?=\\p{L}+(?:er|ir|re)(?![\\p{L}]))(?:${ACTION_VERB_SOURCE}))(?![\\p{L}]))|(?<!(?:suivante?s?|ci-dessous|ci-dessus|mots?|verbes?|noms?|adjectifs?)\\s*:[^.?!\\n:]{0,120})\\s+(?:&|/|[—–-])\\s+(?=(?:${CLITIC_BEFORE_INFINITIVE})?(?:${ACTION_VERB_SOURCE}|${CLAUSE_START_VERB_SOURCE}|${GENERIC_INFINITIVE})(?![\\p{L}])))`;
/** L'expression d'origine (les regards en avant recopiaient les listes de verbes), construite à la demande : la référence de `devoir-decoupage-identique.test.ts`. */
export const coordinationReference = lazily(() => new RegExp(CLAUSE_START_VERB_COORDINATION_REFERENCE_SOURCE, 'iu'));
const COORDINATION_CLITIC_AT = lazily(() => new RegExp(CLITIC_BEFORE_INFINITIVE, 'iuy'));
const COORDINATION_INFINITIVE_SHAPE_AT = lazily(() => new RegExp('\\p{L}+(?:er|ir|re)(?![\\p{L}])', 'iuy'));
const COORDINATION_COMMA_FILLER_AT = lazily(() => new RegExp('(?:puis|enfin|ensuite|then|aussi|[ée]galement)\\s+', 'iuy'));
const COORDINATION_AND_FILLER_AT = lazily(() => new RegExp('(?:aussi|[ée]galement|encore)\\s+', 'iuy'));
const COORDINATION_PREPOSITION_AT = lazily(() => new RegExp("(?:(?:[àa]|de)\\s+|d['’])", 'iuy'));
/** Le verbe qui ouvre l'étape après « , » ou « et » : un pronom et un verbe de consigne, un verbe de tête de proposition, un infinitif devant son complément, ou un verbe de consigne à l'infinitif. */
function opensAfterACoordination(text: string, at: number): boolean {
  const clitic = stickyMatchAt(COORDINATION_CLITIC_AT(), text, at);
  if (clitic !== null && consigneVerbAt(text, at + clitic[0].length)) return true;
  return clauseStartVerbAt(text, at) || stickyTestAt(GENERIC_INFINITIVE_AT(), text, at) || (stickyTestAt(COORDINATION_INFINITIVE_SHAPE_AT(), text, at) && actionVerbAt(text, at));
}
/** Le verbe qui ouvre l'étape après un signe (« & », « / », « – ») : le pronom est facultatif, la liste des verbes est complète. */
function opensAfterASign(text: string, at: number): boolean {
  const clitic = stickyMatchAt(COORDINATION_CLITIC_AT(), text, at);
  if (clitic !== null && (consigneVerbAt(text, at + clitic[0].length) || stickyTestAt(GENERIC_INFINITIVE_AT(), text, at + clitic[0].length))) return true;
  return consigneVerbAt(text, at) || stickyTestAt(GENERIC_INFINITIVE_AT(), text, at);
}
const COORDINATION_FINDERS: SplitFinder[] = [
  // « , », « ; » ou « et », « puis »… : les mots de liaison facultatifs sont pris s'ils y sont, puis laissés un à un (le verbe peut les suivre ou non).
  prefixFinder(
    '\\s*[,;]\\s*|\\s+(?:et|puis|enfin|ensuite|and|then)\\s+',
    (text, match) => {
      const base = match.index + match[0].length;
      const ends = [base];
      if (/[,;]/u.test(match[0])) {
        for (let filler = stickyMatchAt(COORDINATION_COMMA_FILLER_AT(), text, ends[0]); filler !== null; filler = stickyMatchAt(COORDINATION_COMMA_FILLER_AT(), text, ends[0])) {
          ends.unshift(ends[0] + filler[0].length);
        }
      } else {
        // (Le mot de liaison puis la préposition, chacun facultatif : on essaie, dans l'ordre de l'expression, avec le mot et la préposition, le mot seul, la préposition seule, ni l'un ni l'autre.)
        ends.length = 0;
        const withFiller = stickyMatchAt(COORDINATION_AND_FILLER_AT(), text, base);
        for (const from of withFiller !== null ? [base + withFiller[0].length, base] : [base]) {
          const preposition = stickyMatchAt(COORDINATION_PREPOSITION_AT(), text, from);
          if (preposition !== null) ends.push(from + preposition[0].length);
          ends.push(from);
        }
      }
      for (const end of ends) if (opensAfterACoordination(text, end)) return end;
      return -1;
    },
    afterLeadingBlanks
  ),
  // « Lis le texte – écris un résumé » : un signe entre deux consignes (sauf derrière « les mots suivants : »).
  prefixFinder(
    '(?<!(?:suivante?s?|ci-dessous|ci-dessus|mots?|verbes?|noms?|adjectifs?)\\s*:[^.?!\\n:]{0,120})\\s+(?:&|/|[—–-])\\s+',
    (text, match) => {
      const end = match.index + match[0].length;
      return opensAfterASign(text, end) ? end : -1;
    },
    afterLeadingBlanks
  ),
];
export const splitAtCoordination = (text: string): string[] => splitAtMatches(text, COORDINATION_FINDERS);

/**
 * Dans une phrase qui commence par un verbe de consigne, « …et réponds… », « …, puis donne… », « …et place… » ouvrent une nouvelle
 * étape (« Lis le texte et réponds aux questions » : deux actions). Un récit n'est pas touché : « Léa a 24 billes et donne un
 * tiers à Paul » ne commence pas par un verbe, « donne » y est à l'indicatif. C'est la règle de l'indice de charge du support.
 */
/** Ce qui précède un infinitif sans en faire une nouvelle consigne : une préposition, un pronom, un auxiliaire, un adverbe, un verbe qui en appelle un autre. */
const RUN_ON_STOP = new Set(
  'à a de d du des ton ta tes mon ma mes son sa ses notre nos votre vos leur leurs ce cet cette ces chaque quelques plusieurs deux trois quatre cinq six sept huit neuf dix tout toute tous toutes autre autres pour sans par en avant après apres afin et ou puis ni que qu peut peux veut veux doit dois va vais vas sait sais faut fallait savoir pouvoir vouloir devoir aller laisser faire commencer continuer essayer cesser aimer préférer preferer adorer détester detester oublier penser bien mal vite tout aussi encore déjà deja toujours jamais ne pas plus jusqu comme si quand lorsque dès pendant durant vers chez sur sous dans avec entre selon contre malgré lui leur me te se nous vous y le la les l un une quoi comment où qui dont'.split(
    ' '
  )
);
/** Les noms de l'école qui ont la forme d'un infinitif (« ton cahier la leçon », « le dictionnaire le mot ») : ils n'ouvrent jamais une consigne. */
const NOUN_LOOKING_LIKE_AN_INFINITIVE = new Set(
  'cahier cahiers dictionnaire dictionnaires livre livres dossier dossiers papier papiers chapitre chapitres mètre mètres metre metres litre litres arbre arbres lettre lettres ordre sucre cadre cadres calendrier calendriers premier dernier entier entière quartier'.split(' ')
);
const RUN_ON_CANDIDATE = new RegExp(
  `(?<=\\p{L}\\s)(?=\\p{L}+(?:er|ir|dre|ttre|ire|uire|oir|aire|ivre)(?![\\p{L}])\\s+(?:${GENERIC_DETERMINER}|\\d|${NUMBER_WORD}(?![\\p{L}])|des(?![\\p{L}])|du(?![\\p{L}])))`,
  'giu'
);
/** Une consigne qui commence par un infinitif et en contient un autre sans connecteur (« finir la carte de l'Europe mettre les capitales ») : la coupure se fait devant le second. */
function splitRunOnInfinitives(piece: string): string[] {
  const cuts: number[] = [];
  for (const match of piece.matchAll(RUN_ON_CANDIDATE)) {
    const before = piece.slice(0, match.index).trimEnd();
    const previous = /([\p{L}'’-]+)$/u.exec(before)?.[1]?.toLowerCase().split(/['’]/u).pop();
    // (« francais relire le texte » : la matière tapée devant le verbe n'est pas un travail qui s'arrête là.)
    // (Derrière « et » ou « puis », dans une consigne qui commence elle-même par un infinitif, un infinitif suivi de son complément ouvre une étape : « Écouter le morceau et retrouver trois animaux ».)
    const afterAnd = (previous === 'et' || previous === 'puis') && /^\s*\p{L}{3,}(?:er|ir|re|oir)(?![\p{L}])/u.test(piece);
    if (!previous || (RUN_ON_STOP.has(previous) && !afterAnd) || SUBJECT_ABBREVIATION.test(previous)) continue;
    // « dans ton cahier la leçon », « dans ton dictionnaire le sens » : un nom en -er ou -re derrière un déterminant n'est pas un infinitif.
    const candidate = /^\p{L}+/u.exec(piece.slice(match.index))?.[0]?.toLowerCase() ?? '';
    if (NOUN_LOOKING_LIKE_AN_INFINITIVE.has(candidate)) continue;
    if (!afterAnd && !segmentStartsWithVerb(piece.slice(match.index))) continue;
    cuts.push(match.index);
  }
  if (cuts.length === 0) return [piece];
  return [0, ...cuts].map((from, i) => piece.slice(from, cuts[i]).trim().replace(/\s+(?:et|puis)$/iu, '')).filter((part) => part.length > 0);
}

function splitCoordinatedImperatives(segment: string): string[] {
  if (!segmentStartsWithVerb(tidyQuestion(segment, true))) return [segment];
  // Le tiret d'un numéro (« 1 – Lire le texte ») n'est pas un séparateur entre deux consignes : le marqueur reste avec sa consigne.
  const marker = LEADING_LIST_MARKER.exec(segment)?.[0] ?? '';
  const pieces = splitAtCoordination(segment.slice(marker.length))
    .map((piece) => piece.trim())
    .filter((piece) => piece.length > 0);
  if (marker && pieces.length > 0) pieces[0] = `${marker}${pieces[0]}`;
  return pieces.flatMap(splitRunOnInfinitives);
}

/** Ce qui sépare deux travaux du cahier de textes dans une même phrase : « Leçon 3 à apprendre, ex 4 p 12 à faire », « Apprendre la leçon 3 et l'exercice 4 à faire ». */
const ENTRY_SEPARATOR = /\s*[,;]\s+(?:(?:puis|et|enfin|ensuite)\s+)?|\s+(?:et|puis|enfin|ensuite)\s+|\s+(?:&|[-–—]|\/)\s+/giu;

/**
 * « Leçon 3 à apprendre, ex 4 p 12 à faire » : un travail « à + infinitif » après une virgule ou « et » est un autre travail, que la phrase commence par un
 * verbe de consigne (« Apprendre la leçon 3, l'exercice 4 p 12 à faire ») ou par un travail de ce genre. Après un travail « à + infinitif », un verbe de consigne
 * ouvre de même une nouvelle étape (« Poésie à réciter mardi, relire le texte »). Un énoncé de problème n'est pas touché : il ne commence ni par l'un ni par l'autre.
 */
function splitAfterHomeworkEntries(segment: string): string[] {
  const head = tidyQuestion(segment, true);
  const verbLed = segmentStartsWithVerb(head);
  const entryLed = HOMEWORK_ENTRY.test(head) || NOMINAL_WORK.test(head);
  if (!verbLed && !entryLed) return [segment];
  const pieces: string[] = [];
  let start = 0;
  // « Verbes à apprendre : aller, venir, prendre » : derrière le « : » d'un travail « à + infinitif », ce sont les mots à apprendre, pas d'autres travaux.
  // (Le « : » d'une étiquette retirée — « ce soir : dictee n°6 a preparer, lecon… a relire » — n'est pas celui de « Verbes à apprendre : aller, venir ».)
  const bodyAt = head.length > 1 ? segment.indexOf(head.slice(1)) : -1;
  // (« lecture: chap 7-8 du roman, fiche à remplir » : le « : » de « lecture: » nomme le travail, ce n'est pas celui d'une liste de mots.)
  const nominalColon = /^\s*(?:lecture|relecture|r[ée]vision|apprentissage|pr[ée]paration|r[ée]daction|recopiage|r[ée]citation|recherches?|observation|[ée]tude|entra[îi]nement|r[ée]sum[ée])\s*:/iu.exec(head);
  const searchFrom = bodyAt >= 0 ? bodyAt + (nominalColon ? nominalColon[0].length : 0) : -1;
  const colon = searchFrom >= 0 ? segment.indexOf(':', searchFrom) : segment.indexOf(':');
  for (const match of segment.matchAll(ENTRY_SEPARATOR)) {
    if (entryLed && colon >= 0 && match.index > colon) break;
    const cut = match.index + match[0].length;
    const rest = segment.slice(cut, cut + 160);
    // (Derrière un travail, une référence d'exercice (« lire le chapitre 3 et workbook p 14 ex 2 ») ou un nom de travail (« lire le chapitre 3, rédaction 15 lignes ») est un autre travail.)
    if (HOMEWORK_ENTRY.test(rest) || NOMINAL_WORK.test(rest) || REFERENCE_WITH_BOOK_AT_START.test(rest) || SPOKEN_REFERENCE_AT_START.test(rest) || (entryLed && segmentStartsWithVerb(rest))) {
      pieces.push(segment.slice(start, match.index));
      start = cut;
    }
  }
  pieces.push(segment.slice(start));
  return pieces.map((piece) => piece.trim()).filter((piece) => piece.length > 0);
}

/**
 * « 1. Mon frère… » : le point du marqueur finit une « phrase » à lui seul quand l'énoncé est découpé aux fins de phrase.
 * Le marqueur « 2. » reste avec son élément, sinon l'élément n'est plus reconnu comme tel (et disparaît s'il est suivi d'une consigne).
 */
function withListMarkersKept(pieces: string[]): string[] {
  const kept: string[] = [];
  for (let index = 0; index < pieces.length; index += 1) {
    const piece = pieces[index];
    if (/^\s*[1-9]\.\s*$/u.test(piece) && index + 1 < pieces.length) {
      pieces[index + 1] = `${piece.trim()} ${pieces[index + 1]}`;
      continue;
    }
    kept.push(piece);
  }
  return kept;
}

const hasVerbIn = (tidy: string): boolean =>
  matchActionVerb(tidy) !== null || sentenceStartVerb(tidy) !== null || HOMEWORK_ENTRY.test(tidy) || NOMINAL_WORK.test(tidy);
/** Une sous-question sans verbe ni point d'interrogation : « a) 12 + 8 », « 2) (12 + 8) × 2 ». */
const SCRAMBLED_WORDS = /\S\s+\/\s+\S+\s+\/\s+\S/u;
const isBareListItem = (segment: string): boolean =>
  startsAsListItem(segment) && (!asksQuestion(segment) || SCRAMBLED_WORDS.test(segment)) && !hasVerbIn(tidyQuestion(segment));

/**
 * « Calcule et justifie : a) 12 + 8 b) 30 − 9 », « Réponds par vrai ou faux et justifie : 1) … 2) … » : la consigne qui finit par « : »
 * devant des éléments nus s'applique à chacun d'eux, avec TOUS ses verbes. Coupée à « et justifie », elle laissait une étape « Calcule »
 * sans rien à calculer et des étapes « Justifie : 12 + 8 » sans calcul. Les morceaux de la même phrase (le coup de ciseaux de « et »,
 * « puis » ou de la virgule n'a laissé aucun point derrière eux) sont recollés, et ne sont plus recoupés ensuite.
 */
function joinCoordinatedListHeads(pieces: string[]): Array<{ text: string; whole: boolean }> {
  const out: Array<{ text: string; whole: boolean }> = [];
  for (let index = 0; index < pieces.length; index += 1) {
    out.push({ text: pieces[index], whole: false });
    const next = pieces[index + 1];
    if (next === undefined || !/:\s*$/u.test(pieces[index]) || !isBareListItem(next)) continue;
    const headText = tidyQuestion(pieces[index], true);
    if (!segmentStartsWithVerb(headText)) continue;
    // Une consigne de choix (« Souligne… », « Coche… ») prend ses éléments comme propositions : ses verbes restent des étapes séparées.
    if (SELECTION_HEAD.test(headText)) continue;
    let first = out.length - 1;
    while (first > 0) {
      const before = out[first - 1];
      const stops =
        before.whole ||
        startsAsListItem(before.text) ||
        /[.?!:;]\s*$/u.test(before.text) ||
        !segmentStartsWithVerb(tidyQuestion(before.text, true));
      if (stops) break;
      first -= 1;
    }
    const group = out.splice(first);
    out.push({ text: group.map((piece) => piece.text).join(' et '), whole: true });
  }
  return out;
}

/** « a) 12 + 8 b) 30 − 9 » collés sur une même ligne, après un point : une sous-question chacune (sinon « b) » se perd dans la première). */
function splitFlatLetterItems(segment: string): string[] {
  return /^\(?\s*a\s*[).]\s/u.test(segment) ? segment.split(FLAT_LETTER_ITEM_SPLIT).filter((item) => item.trim().length > 0) : [segment];
}

/**
 * « Écris dans l'ordre les étapes suivantes : fabriquer le prototype, imaginer l'objet, tester. », « Trouve le contraire de ces mots : lent, triste, ouvrir. » :
 * derrière le « : » d'une consigne qui parle de mots, de verbes ou d'étapes à ranger, les virgules séparent des ÉLÉMENTS, pas des consignes. Sans cela
 * « imaginer l'objet » et « ouvrir » devenaient des étapes que l'enfant croyait devoir faire. Les virgules et les « et » sont masqués le temps de découper.
 */
const MASKED_COMMA = '\uE003';
const MASKED_SEMICOLON = '\uE004';
const MASKED_AND = '\uE005';
const OBJECT_LIST_HEAD =
  /(?:suivant|ci-dessous|ci-dessus|dans\s+l['’]ordre|dans\s+le\s+bon\s+ordre|parmi|(?:ces|les|des)\s+(?:mots|verbes|noms|adjectifs|phrases|[ée]tapes|expressions|propositions|actions|termes|syllabes|lettres|nombres))/iu;
const OBJECT_LIST = /(^|[.?!]\s+|\n\s*)((?:[^\n:.?!]{1,40}:[^\S\n]*)?[^\n:.?!]{4,160}):([^\S\n]*)([^\n.?!]*[,;][^\n.?!]*)/gu;
function maskObjectLists(statement: string): string {
  return statement.replace(OBJECT_LIST, (whole: string, start: string, head: string, space: string, list: string) => {
    if (!OBJECT_LIST_HEAD.test(head) || !segmentStartsWithVerb(tidyQuestion(head.replace(/^[^\n:.?!]{1,40}:[^\S\n]*/u, ''), true))) return whole;
    const masked = list.replaceAll(',', MASKED_COMMA).replaceAll(';', MASKED_SEMICOLON).replace(/\s+et\s+/giu, (and) => `${and.trimEnd()}${MASKED_AND}`);
    return `${start}${head}:${space}${masked}`;
  });
}
const unmaskLists = (text: string): string => text.replaceAll(MASKED_COMMA, ',').replaceAll(MASKED_SEMICOLON, ';').replaceAll(MASKED_AND, ' ');

/**
 * « Il faut apprendre la leçon et faire l'exercice 3 », « Tu dois relire le chapitre », « L’élève doit lire le chapitre 4 et faire la fiche » : le verbe modal
 * disparaît devant l'infinitif, qui ouvre alors la consigne comme dans « Apprendre la leçon et faire l'exercice 3 ». Sans cette règle toute la phrase,
 * sans verbe de consigne en tête, restait une seule étape (« Identifie ») où le travail suivant se fondait dans le premier.
 * « Il faut », « tu dois » et « vous devez » parlent à l'enfant, comme « L’élève doit », « elle doit » en tête de message, « je dois » et « j'ai à » (`CHILD_MODAL`, `SPEAKER_MODAL` :
 * lus partout). « Il doit », « on doit » ou « Léa doit » parlent aussi à l'enfant, mais un récit de problème s'écrit de même (« Léa doit ranger 24 livres… ») :
 * ils ne sont lus ainsi que si le texte n'a aucune autre consigne ni question, ou si une consigne commence encore par eux (`THIRD_PERSON_LEAD`).
 */
// Le pronom se lit en mot entier : « me », « te », « se », « le », « la », « les » exigent une espace derrière eux (seul « l' » colle son verbe). Sans cela
// « Il faut terminer la maquette » perdait son « te » (« Rminer la maquette ») et « Tu dois mesurer… » son « me ».
const AFTER_A_MODAL = "(?:\\s+|(?<=['’]))(?:(?:me|nous|te|se)\\s+|(le|la|les|l['’])(?:(?<=['’])\\s*|\\s+))?";
const INFINITIVE_AHEAD = `(?:(?=(?:${CLAUSE_START_VERB_SOURCE})(?![\\p{L}]))(?=(?:s['’]\\s*|s\\s+|se\\s+)?\\p{L}+(?:er|ir|dre|ttre|ire|uire|oir|aire|ivre)(?![\\p{L}]))|(?=${GENERIC_INFINITIVE}))`;
/**
 * Derrière « il faut », « tu dois », « vous devez », « L’élève doit » l'ordre est sûr : un infinitif inconnu des listes est lu même devant un nombre ou une préposition
 * (« Il faut convertir 3,5 km en mètres », « Tu dois tracer 3 segments »), pas seulement devant un déterminant comme dans un récit.
 */
const SURE_ORDER_INFINITIVE_AHEAD = `(?:${INFINITIVE_AHEAD}|(?=(?:${ACTION_VERB_SOURCE})(?![\\p{L}]))(?=\\p{L}+(?:er|ir|re)(?![\\p{L}]))|(?=(?!(?:avoir|pouvoir|devoir|vouloir|savoir|falloir|vivre|exister|sembler|aimer|adorer|d[ée]tester|pr[ée]f[ée]rer|esp[ée]rer)(?![\\p{L}]))\\p{L}{3,}(?:er|ir|re)(?![\\p{L}])(?=\\s+(?:(?:\\d|des|du|aux?|à|en|sur|dans|pour|avec|chaque|tous|toutes|pourquoi|comment|quel|quelle|quels|quelles|où|si|${NUMBER_ATOM})(?![\\p{L}\\d])|[ld]\\s+\\p{L}))))`;
/** Derrière « Merci de », « Veuillez », « Prière de » : un verbe de consigne, ou un infinitif sûr (« signer le carnet », « rendre le DM »), est un ordre. */
const POLITE_ORDER_INFINITIVE =
  /^(?!(?:avoir|pouvoir|devoir|vouloir|savoir|falloir|vivre|exister|sembler|aimer|adorer|d[ée]tester|pr[ée]f[ée]rer|esp[ée]rer)(?![\p{L}]))(?:s['’]\s*|se\s+)?\p{L}{3,}(?:er|ir|re)(?=\s+(?:le|la|les|l['’]|un|une|des|ton|ta|tes|mon|ma|mes|son|sa|ses|ce|cet|cette|ces|votre|vos|notre|nos|[àa]|au|aux|en|sur|dans|pour|avec|chez|\d)(?![\p{L}]))/iu;
function startsWithAnOrderedInfinitive(rest: string): boolean {
  return segmentStartsWithVerb(rest) || POLITE_ORDER_INFINITIVE.test(rest);
}
const MODAL_ADVERBS = "(?:\\s+(?:aussi|encore|bien|également|absolument|d['’]abord|ensuite|toujours|déjà|euh|ben|donc|alors|en\\s+fait|bien\\s+sûr))*";
/** Ce qui peut précéder un modal : le début, une fin de phrase, une virgule, « et », « puis », « mais » ou simplement un mot (« pour demain il faut apprendre… »). */
const BEFORE_A_MODAL = '(^|[.?!;:]\\s+|\\n\\s*|\\s(?:et|puis|mais)\\s+|,\\s*|\\s)';
const IMPERSONAL_MODAL = modalPattern(
  () => new RegExp(`${BEFORE_A_MODAL}(?:(?:il|tu|vous|on)\\s+(?:faut|faudra|faudrait|fallait|dois|devras|devez|devrez)|(?:tu\\s+(?:vas|devras)|vous\\s+(?:allez|devrez))(?:\\s+devoir)?|(?:m['’]|t['’])?(?:a|ont|avait)\\s+(?:dit|demand[ée])(?:\\s+(?:à\\s+\\p{L}+|aux\\s+élèves|de\\s+nous|à\\s+tout\\s+le\\s+monde))?\\s+d(?:e|(?=['’]))|(?:je|on)\\s+(?:te|vous)\\s+(?:demande|prie|conseille|recommande)\\s+d(?:e|(?=['’]))|(?<=(?<![\\p{L}])(?:(?:prof|professeure?|ma[iî]tresse|ma[iî]tre|institutrice?|enseignante?|elle|il|on)|(?:mme|madame|monsieur|m\\.)\\s+\\p{L}+)\\s+)(?:dit|demande)(?:\\s+(?:aux\\s+élèves|de\\s+nous))?\\s+d(?:e|(?=['’]))|qu['’](?:il|on)\\s+(?:faut|fallait|faudra|faudrait|doit|devait|devra)|c['’]est\\s+d(?:e|(?=['’]))|c['’]est|faut|faudra|fallait)${MODAL_ADVERBS}${AFTER_A_MODAL}${SURE_ORDER_INFINITIVE_AHEAD}`, 'giu'),
  // (Un des mots que l'expression lit, entier : sans eux, elle ne peut convenir nulle part et n'est pas construite.)
  /(?<![\p{L}])(?:faut|faudra|faudrait|fallait|dois|devras|devez|devrez|vas|allez|dit|demand[ée]e?|prie|conseille|recommande|doit|devait|devra|c['’]est)(?![\p{L}])/iu
);
const THIRD_PERSON_MODAL_SOURCE = `${BEFORE_A_MODAL}(?:(?:(?:il|elle|élève|ils|elles|on|nous|je|[A-ZÉ][\\p{L}-]{2,})\\s+)?(?:doit|doivent|devra|devront|devrait|devons|va|vont|allons|dois|vais|devrai|devais))${MODAL_ADVERBS}${AFTER_A_MODAL}${INFINITIVE_AHEAD}`;
const THIRD_PERSON_MODAL = modalPattern(() => new RegExp(THIRD_PERSON_MODAL_SOURCE, 'gu'), /(?<![\p{L}])(?:doit|doivent|devra|devront|devrait|devons|va|vont|allons|dois|vais|devrai|devais)(?![\p{L}])/u);
/** La même lecture quand une consigne commence encore par « on doit… » : le verbe qui suit est alors sûr, connu des listes ou non (« On doit écouter « Le Boléro » et compter… »). */
const THIRD_PERSON_MODAL_SURE = modalPattern(
  () => new RegExp(new RegExp(THIRD_PERSON_MODAL_SOURCE, 'u').source.replace(INFINITIVE_AHEAD, () => SURE_ORDER_INFINITIVE_AHEAD), 'gu'),
  /(?<![\p{L}])(?:doit|doivent|devra|devront|devrait|devons|va|vont|allons|dois|vais|devrai|devais)(?![\p{L}])/u
);
/** Une consigne qui commence encore par son sujet et « doit » (« On doit observer le tableau… ») : le modal n'a pas été lu. */
const THIRD_PERSON_LEAD = /^(?:(?:[Ii]l|[Ee]lle|[Ee]lena|[Ii]ls|[Ee]lles|[Oo]n|[Nn]ous|[Jj]e|\p{Lu}[\p{Ll}-]{2,})\s+)?(?:doit|doivent|devra|devront|devrait|devons)(?![\p{L}])/u;
/**
 * « L’élève doit observer le tableau et noter 5 mots », « elle doit finir son dm. Apprendre aussi la poésie » : un parent parle de l'enfant par son prénom, ou par « elle »
 * quand la phrase ouvre le message (« elle » n'a alors aucun personnage devant lui, ce n'est pas un récit de problème). L'enfant qui tape son propre devoir parle de
 * lui à la première personne (« je dois apprendre mon cours », « j'ai à finir la fiche »). Ces ordres se lisent comme « tu dois… » même quand une autre consigne
 * suit : sans cela le travail derrière « L’élève doit » se fondait dans l'étape d'à côté, ou disparaissait.
 */
const CHILD_MODAL = modalPattern(
  () => new RegExp(`${BEFORE_A_MODAL}(?:élève\\s+(?:doit|devra|devrait)|(?<=^\\s*(?:(?:alors|euh|ben|donc|bon|oui|et|aussi)[\\s,]+)*)elle\\s+(?:doit|devra|devrait))${MODAL_ADVERBS}${AFTER_A_MODAL}${SURE_ORDER_INFINITIVE_AHEAD}`, 'giu'),
  /(?<![\p{L}])(?:doit|devra|devrait)(?![\p{L}])/iu
);
/**
 * « Je dois apprendre mon cours », « j'ai à finir la fiche » : l'enfant qui tape son propre devoir. Seuls les verbes du travail à la maison sont lus ainsi (un problème
 * écrit à la première personne, « Je dois ranger 24 livres en 4 piles égales. Calcule… », garde son récit).
 */
const SPEAKER_TO_DO = `${TO_DO_INFINITIVES}|apporter|ramener|dessiner|colorier|copier|l[ée]gender|calculer|[ée]tudier|observer|[ée]couter|rechercher`;
/** « On doit faire l'exercice 8 page 70 et apprendre la poésie » : la 1re consigne, sans verbe de consigne en tête, restait en introduction de la 2e. Seuls les travaux de la maison sont lus ainsi. */
const CONTEXT_ORDER_LEAD = new RegExp(`^(?:on|nous)\\s+(?:doit|devons|devrons)\\s+(?:${SPEAKER_TO_DO})(?![\\p{L}])`, 'iu');
const SPEAKER_MODAL = modalPattern(() => new RegExp(`${BEFORE_A_MODAL}(?:(?:je\\s+|j['’]?\\s?)(?:dois|doit|devrai|devrais)|j['’]\\s?ai\\s+[àa])${MODAL_ADVERBS}${AFTER_A_MODAL}(?=(?:${SPEAKER_TO_DO})(?![\\p{L}]))`, 'giu'), /[\s\S]/u);
/**
 * Une expression de modal, construite à la demande : elles recopiaient la liste des verbes de tête de proposition (14 Ko chacune) et V8 les compilait toutes au premier devoir,
 * alors que presque aucun énoncé n'a de « il faut » ni de « tu dois ». `mayMatch` est un mot que l'expression lit, entier : sans lui elle ne convient nulle part (`replace` rendrait le texte tel quel).
 */
interface ModalPattern {
  regex: () => RegExp;
  mayMatch: RegExp;
}
function modalPattern(build: () => RegExp, mayMatch: RegExp): ModalPattern {
  return { regex: lazily(build), mayMatch };
}
/** Les expressions d'origine des modals, construites à la demande : la référence de `devoir-decoupage-identique.test.ts`. */
export const modalReferences = (): Record<string, { reference: RegExp; mayMatch: RegExp }> => ({
  impersonal: { reference: IMPERSONAL_MODAL.regex(), mayMatch: IMPERSONAL_MODAL.mayMatch },
  thirdPerson: { reference: THIRD_PERSON_MODAL.regex(), mayMatch: THIRD_PERSON_MODAL.mayMatch },
  thirdPersonSure: { reference: THIRD_PERSON_MODAL_SURE.regex(), mayMatch: THIRD_PERSON_MODAL_SURE.mayMatch },
  child: { reference: CHILD_MODAL.regex(), mayMatch: CHILD_MODAL.mayMatch },
});
function withoutModals(text: string, modal: ModalPattern, newSentenceAfterAnd = false): string {
  if (!modal.mayMatch.test(text)) return text;
  return text.replace(modal.regex(), (_match: string, before: string, object?: string) => {
    const kept = object ? `${object}${/['’]$/u.test(object) ? '' : ' '}` : '';
    // « …jeudi mais doit apporter… » : après « mais », une nouvelle phrase (le découpage ne coordonne que « et », « puis »). Après un simple mot
    // (« pour demain il faut apprendre… »), ce qui précède devient sa propre phrase, sans consigne : l'infinitif ouvre la consigne.
    const connector = before.trim().toLowerCase();
    if (connector === 'mais') return `. ${kept}`;
    // « on a un contrôle lundi sur les fractions et faut faire la fiche et apprendre la leçon » : « et faut… » ouvre une nouvelle phrase (l'infinitif qui suit ne se coordonne pas à « fractions »).
    // (« …lundi et on doit faire… », « …et elle doit faire… », « …et je dois faire… » : la personne dont on parle est celle de l'enfant, le modal ouvre aussi une phrase ; « Paul a 12 billes et doit en donner 3 » reste un récit.)
    if ((connector === 'et' || connector === 'puis') && (newSentenceAfterAnd || /^\s*(?:et|puis)\s+(?:on|elle|élève|je|j['’]?\s?)(?![\p{L}])/iu.test(_match))) return `. ${kept}`;
    return `${connector === '' && before.length > 0 && !before.includes('\n') ? '. ' : before}${kept}`;
  });
}

/**
 * Un devoir dicté à l'oral puis retranscrit se dit au « tu » ou au « vous » : « tu fais l'exercice 3 et tu apprends la poésie », « vous apprendrez la leçon et
 * vous ferez l'exercice 4 ». Le pronom part et le verbe ouvre la consigne (« tu recopies » devient « recopie », « vous ferez » devient « faire »). Comme pour
 * « L’élève doit… », un récit de problème peut s'écrire de même (« Tu prends le bus… ») : cette lecture n'a lieu que si le texte n'a aucune autre consigne ni question.
 */
const SPOKEN_ORDER = new RegExp(
  `${BEFORE_A_MODAL}(?:tu|vous)\\s+(?:(?:me|nous)\\s+)?(?:(?:aussi|encore|déjà|d['’]abord|ensuite|bien|euh|ben|donc)\\s+)*(?:(le|la|les|l['’])(?:(?<=['’])\\s*|\\s+))?(\\p{L}{3,})(?:\\s+(?:(?:aussi|encore|bien|également)\\s+)?(?=${GENERIC_DETERMINER}|aux?(?![\\p{L}])|des(?![\\p{L}])|du(?![\\p{L}])|de\\s+la(?![\\p{L}])|\\d|${NUMBER_WORD}|[àa]\\s|sur\\s|dans\\s|pour\\s|avec\\s|en\\s|par\\s|chez\\s|vers\\s|sous\\s)|(?<=(?<![\\p{L}])(?:le|la|les|l['’])\\s*\\p{L}{3,})(?=\\s+(?:et|puis)\\s+(?:tu|vous)(?![\\p{L}])|\\s*(?:[.,;!?]|$)))`,
  'giu'
);
const NOT_A_SPOKEN_ORDER = new Set(
  'as es êtes etes avez peux peut pouvez veux veut voulez sais savez dois devez vas allez vois voyez crois croyez connais connaissez aimes aimez préfères préférez seras serez auras aurez pourras pourrez voudras voudrez sauras saurez devras devrez iras irez'.split(' ')
);
const IRREGULAR_FUTURE: Record<string, string> = {
  fer: 'faire',
  verr: 'voir',
  enverr: 'envoyer',
  dir: 'dire',
  lir: 'lire',
  relir: 'relire',
  écrir: 'écrire',
  ecrir: 'écrire',
  décrir: 'décrire',
  decrir: 'décrire',
  réécrir: 'réécrire',
  inscrir: 'inscrire',
};
/** « vous apprendrez » → « apprendre », « tu feras » → « faire » : le futur est l'infinitif suivi de « ez » ou « as » (sans son « e » final pour les verbes en « -re »). */
function futureToInfinitive(word: string): string | null {
  const base = word.slice(0, -2);
  const irregular = IRREGULAR_FUTURE[base.toLowerCase()];
  if (irregular) return irregular;
  if (/(?:er|ir)$/iu.test(base)) return base;
  if (/[dtp]r$/iu.test(base)) return `${base}e`;
  return null;
}
/**
 * « tu fais l'exercice 3 ensuite tu apprends la poésie », « …page 45 et ensuite tu relis la leçon, puis enfin vous rangez » : à l'oral, « ensuite », « après » ou « enfin » enchaîne
 * l'ordre suivant comme « puis ». Sans cela le mot restait au bout de la consigne d'avant (« Fais l'exercice 3 ensuite ») et un « il faut que tu fasses… ensuite tu apprends… » ne se coupait pas.
 * (Derrière un point, « Fais l'exercice 3. Ensuite tu apprends la poésie » : « Tu apprends… » seul, après une consigne, peut être un récit ; avec « ensuite » devant, c'est la suite des ordres.)
 */
const SEQUENCER_BEFORE_A_SPOKEN_ORDER = /(?<=[\p{L}\d)])([.!?]?)(?:\s*,)?[^\S\n]+(?:et[^\S\n]+)?(?:ensuite|apr[èe]s|enfin)(?:\s*,)?[^\S\n]+(?=(?:tu|vous)[^\S\n]+(?:(?:me|nous)[^\S\n]+)?\p{L}{3,})/giu;
function withoutSpokenPronouns(text: string, onlyAfterAConnector = false): string {
  return text.replace(SPOKEN_ORDER, (match: string, before: string, object: string | undefined, verb: string, offset: number, whole: string) => {
    const lower = verb.toLowerCase();
    if (NOT_A_SPOKEN_ORDER.has(lower)) return match;
    // « il faut que tu fasses l'exercice 3 puis tu apprends la poésie » : derrière « que », « tu fasses » est le subjonctif de la consigne, pas un ordre dit au « tu ».
    if (/(?<![\p{L}])qu(?:e|['’])\s*$/iu.test(whole.slice(0, offset + before.length))) return match;
    const connector = before.trim().toLowerCase();
    // Quand une autre consigne a déjà été lue, seul « …puis tu réponds… » (après un connecteur) est lu : « Tu prends le bus… » seul peut être un récit.
    if (onlyAfterAConnector && !['et', 'puis', 'ensuite', 'alors', 'donc', ','].includes(connector)) return match;
    const glued = object ? (/['’]$/u.test(object) ? object : `${object} `) : '';
    let order = verb;
    // (« vous préparez », « vous mesurez » : un verbe en -rer au présent finit comme un futur ; si le mot n'est le futur d'aucun verbe, c'est le présent.)
    const future = /(?:ras|rez)$/iu.test(lower) ? futureToInfinitive(verb) : null;
    if (/ras$/iu.test(lower) && !future) return match;
    if (future) {
      order = `${glued}${future}`;
    } else {
      // « tu recopies » → « recopie » (les verbes en « -er » ; « tu fais », « tu apprends », « vous faites » sont déjà des ordres).
      const imperative = /[^e]es$/iu.test(lower) && lower.length >= 6 && !/^[^\p{L}]*vous(?![\p{L}])|\svous\s/iu.test(match) ? verb.slice(0, -1) : verb;
      order = object ? `${imperative}-${/^l['’]$/iu.test(object) ? 'le' : object.toLowerCase()}` : imperative;
    }
    // (« …et vous le décorez » : « décorez-le » n'est dans aucune liste, le « et » ne le coordonnerait pas à ce qui précède — une nouvelle phrase l'ouvre.)
    const unknownVerb = (connector === 'et' || connector === 'puis') && matchActionVerb(order) === null;
    const opening = connector === 'mais' || unknownVerb || (connector === '' && before.length > 0 && !before.includes('\n')) ? '. ' : before;
    // (« …l'exercice 3. puis tu apprends… » : le point est déjà là.)
    return `${opening === '. ' && /[.!?][^\S\n]*$/u.test(whole.slice(0, offset)) ? ' ' : opening}${order} `;
  });
}

/** Découpe l'énoncé en consignes, chacune avec le contexte (phrases d'introduction) qui la précède. */
const DANGLING_CONNECTOR = /(?<=[\p{L}\d)])[^\S\n]+(?:apr[èe]s|ensuite|puis|alors|donc|enfin)[^\S\n]*\.(?=[^\S\n]|$)/giu;
function seedStepsFromStatementUncached(rawStatement: string): StepSeed[] {
  const seedsOf = (text: string): StepSeed[] =>
    seedStepsFromMaskedStatement(maskObjectLists(maskAbbreviationDots(expandInfinitiveLists(text.replace(REFERENCE_THEN_HOMEWORK, '$1\n'))))).map((seed) => ({
      ...seed,
      question: unmaskLists(seed.question),
      context: unmaskLists(seed.context),
    }));
  // (« …p 112 apres il faut apprendre la poesie » : le modal parti laisse « apres. » en bout de phrase ; le mot de liaison part avec lui.)
  const modal = withoutModals(withoutModals(withoutModals(rawStatement, IMPERSONAL_MODAL, true), CHILD_MODAL), SPEAKER_MODAL)
    .replace(DANGLING_CONNECTOR, '.')
    // « vous n'oubliez pas de réviser » : le « vous » d'un rappel dicté part, comme celui de « n'oubliez pas de… » seul.
    .replace(/(^|[.?!;:,]\s+|\n\s*|\s(?:et|puis|mais|donc|alors)\s+)(?:tu|vous)\s+(?=n['’]\s*oubli(?:e|es|ez)\s+pas(?![\p{L}]))/giu, '$1');
  // « Lis le texte puis tu réponds aux questions » : un ordre dit au « tu » derrière un connecteur est lu même après une consigne ; un récit à question (« ? ») n'est jamais touché.
  // (Dès qu'un ordre coordonné est lu, le texte est bien de la parole : « tu fais l'exercice 3 et tu apprends ta poésie » se lit en entier.)
  const sequenced = rawStatement.includes('?') ? modal : modal.replace(SEQUENCER_BEFORE_A_SPOKEN_ORDER, '$1 puis ');
  const addressed = rawStatement.includes('?') || withoutSpokenPronouns(sequenced, true) === sequenced ? modal : withoutSpokenPronouns(sequenced);
  const seeds = seedsOf(addressed);
  // « On doit observer le tableau et noter 5 mots » : quand une consigne commence encore par « on doit » / « elle doit » (le verbe qui la suit est un vrai verbe de
  // consigne), c'est un ordre et non un récit : le modal part, et « …et noter 5 mots » ouvre sa propre étape (un récit comme « Léa doit ranger 24 livres… »
  // n'a pas de verbe de consigne, il ne devient jamais une consigne de lui-même).
  if (seeds.some((seed) => THIRD_PERSON_LEAD.test(seed.question) || CONTEXT_ORDER_LEAD.test(seed.context))) {
    const reread = seedsOf(withoutModals(addressed, THIRD_PERSON_MODAL_SURE));
    if (reread.length > 0) return reread;
  }
  if (seeds.length > 0 || rawStatement.includes('?')) return seeds;
  const narrated = withoutSpokenPronouns(withoutModals(addressed, THIRD_PERSON_MODAL));
  return narrated === addressed ? seeds : seedsOf(narrated);
}

/** « Pour tracer un cercle » devant « , utilise un compas » : le but de la consigne qui suit. */
const PURPOSE_CLAUSE = /^(?:pour|afin\s+d(?:e|['’]))\s+(?:ne\s+pas\s+)?\p{L}{3,}(?:er|ir|re|oir)(?![\p{L}])(?:\s+[\p{L}'’-]+){0,5}$/iu;
const ACTIVITY_LABEL_WORDS = 'activit[ée]s?|activity|exercice|exercise|atelier|tp|projet|mission|d[ée]fi|[ée]tude|situation';
const ACTIVITY_TITLE_LABEL = new RegExp(`^(?:${ACTIVITY_LABEL_WORDS})\\s*(?:n°\\s*)?\\d*\\s*[–—-]\\s+(\\S.*)$`, 'iu');
const BARE_ACTIVITY_LABEL = new RegExp(`^(?:${ACTIVITY_LABEL_WORDS})\\s*(?:n°\\s*)?\\d*\\s*[–—:.-]?$`, 'iu');
const INFINITIVE_TITLE = /^\p{L}{3,}(?:er|ir|re|oir)(?![\p{L}])/iu;
/** Après la référence, une phrase pourrait-elle être le contenu de l'exercice (une question, un verbe de consigne, un élément de liste) avant la référence suivante ? */
function bodyFollowsReference(segments: string[], from: number): boolean {
  for (let j = from + 1; j < segments.length; j += 1) {
    const candidate = segments[j];
    if (referenceOnlyInstruction(withoutListMarker(candidate).replace(LEADING_CONNECTOR, '')) !== null) return false;
    // (« Pensez à bien lire la consigne », « Soyez soigneux », « Attention : travail noté » : un rappel n'est pas le contenu de l'exercice.)
    if (REMINDER_AFTER_A_REFERENCE.test(tidyQuestion(candidate))) continue;
    if (startsAsListItem(candidate) || asksQuestion(candidate) || hasVerbIn(tidyQuestion(candidate))) return true;
  }
  return false;
}
const REMINDER_AFTER_A_REFERENCE = /^(?:pense[zr]?\s+[àa]|n['’]\s*oublie[zr]?\s+pas|soyez|sois|attention|rappel)(?![\p{L}])/iu;

/**
 * « Exercice 14 page 133 Soyez soigneux » (la référence et sa note sur deux lignes sans point) : la plus longue tête du segment qui est elle-même une référence d'exercice. Sans elle,
 * quand rien d'autre n'était une consigne, l'étiquette « Exercice 14 page 133 » partait avec le reste et l'étape ne gardait que la note.
 */
function leadingReference(segment: string): { instruction: string; rest: string; separated: boolean } | null {
  const words = withoutListMarker(segment).replace(LEADING_CONNECTOR, '').split(/\s+/u);
  for (let take = Math.min(words.length - 1, 14); take >= 1; take -= 1) {
    // (Une tête qui finit par « à » ou « et » coupe une liaison : « …exercices 12 et 13 à » + « terminer ».)
    if (/^(?:à|a|et|and|ou|puis|de|du|des|d['’])$/iu.test(words[take - 1])) continue;
    const instruction = referenceOnlyInstruction(words.slice(0, take).join(' ').replace(/[\s,;]+$/u, ''));
    const rest = words.slice(take).join(' ');
    // (« Page 85 exercices 12 et 13 à terminer » : le « à terminer » est le travail de la référence, elle garde sa lecture d'origine.)
    if (instruction && TO_DO_TAIL_START.test(rest)) return null;
    if (instruction) return { instruction, rest, separated: /[,;–—-]$/u.test(words[take - 1]) };
  }
  return null;
}

/**
 * « Exemple : Paul mange une pomme. → Paul la mange. », « Ex : le chat dort. ⇒ Il dort. » : la flèche d'un exemple montre le résultat de l'exemple. Prise pour une puce, elle ouvrait une consigne
 * de plus (« Paul la mange » comptait pour une étape, le parent lisait une consigne en trop). Le résultat reste avec son exemple.
 */
const EXAMPLE_LABEL = /(?:^|[\s.;])(?:par\s+)?(?:exemples?|ex\.?|mod[èe]les?)\s*:/iu;
const LEADING_ARROW = new RegExp(`^[${ARROW_BULLETS}]\\s*`, 'u');
function withExampleResults(segments: string[]): string[] {
  const merged: string[] = [];
  for (const segment of segments) {
    const previous = merged[merged.length - 1];
    if (previous !== undefined && LEADING_ARROW.test(segment.trim()) && EXAMPLE_LABEL.test(previous)) merged[merged.length - 1] = `${previous} ${segment.trim()}`;
    else merged.push(segment);
  }
  return merged;
}
function seedStepsFromMaskedStatement(statement: string): StepSeed[] {
  const pieces = withListMarkersKept(splitStatement(statement).flatMap(splitAtQuoteEnds))
    .map((s) => flattenLines(unmaskDots(s)).trim())
    // « Pose et effectue… » : « Pose » seul n'est pas une étape, avec ou sans numéro devant (« 3) Pose et effectue… »).
    // Un morceau de moins de 5 signes n'est pas une consigne (« 1) », « a. »), sauf une référence d'exercice (« Ex 5 »).
    .filter((s) => (s.length > 4 || new RegExp(`^(?:${REFERENCE_WORDS})\\s*\\d`, 'iu').test(s)) && !/^pos(?:e|er|ez)$/iu.test(tidyQuestion(s)));
  const rawSegments = withExampleResults(
    joinCoordinatedListHeads(pieces)
      .flatMap((piece) => (piece.whole ? [piece.text] : splitCoordinatedImperatives(piece.text).flatMap(splitAfterHomeworkEntries)))
      .flatMap(splitFlatLetterItems)
  );

  const hasExplicitQuestionsOrNumbering =
    new RegExp(`${AFTER_BOUNDARY}${LIST_MARKER_SOURCE}\\s`, 'iu').test(statement) ||
    rawSegments.some((seg) => startsAsListItem(seg) || asksQuestion(seg));

  /**
   * Les segments qui suivent, jusqu'au prochain élément de liste, contiennent-ils la question de cet élément ?
   * `dataIntroduceAnOrder` : l'élément est une phrase de données dans une liste de questions ; la consigne qui le suit est alors la sienne.
   */
  const leadsToItsOwnQuestion = (from: number, dataIntroduceAnOrder: boolean): boolean => {
    for (let j = from + 1; j < rawSegments.length; j += 1) {
      const next = rawSegments[j];
      // Une suite de phrases numérotées (« 1. Léa a 5 billes. 2. Paul en a 3. Combien… ? ») précède une seule question.
      if (startsAsListItem(next)) {
        if (isBareListItem(next)) continue;
        return false;
      }
      // Une consigne (« Then answer: Do you have a pet? ») ouvre sa propre étape : les phrases d'avant restent à la consigne précédente.
      // Sauf derrière une phrase de données (« 2) Le grillage coûte 10 € le mètre. Calcule le prix. ») : la consigne, sans « Puis », calcule avec elle.
      if (hasVerbIn(tidyQuestion(next))) return dataIntroduceAnOrder && !LEADING_CONNECTOR.test(next.trim());
      if (asksQuestion(next)) return true;
    }
    return false;
  };

  const seeds: StepSeed[] = [];
  let pendingContext: string[] = [];
  /** « Calcule : a) 12 + 8 b) 30 − 9 » : la consigne qui finit par « : » se répète devant chaque sous-question. */
  let listHead = null as { head: string; context: string } | null;
  /** Les propositions d'un QCM (« A) 80 B) 100 C) 120 ») s'ajoutent à la question qu'elles suivent : ce ne sont pas des étapes. */
  let proposalsOpen = false;
  let lastSeedFromListItem = false;
  /** L'introduction en attente vient d'un élément numéroté (« 2) Le grillage coûte 10 € le mètre. ») ; la dernière étape appartient à la liste, par elle-même ou par son introduction. */
  let contextFromListItem = false;
  let lastSeedInTheList = false;
  /**
   * Le verbe de la consigne en cours (le premier, pour « Souligne… puis donne… ») : les éléments de liste sans verbe qui la suivent le portent.
   * `verbSentenceOpen` : la dernière consigne a été coupée dans sa phrase (pas de point), la suivante est de la même phrase.
   */
  let governingVerb: string | null = null;
  let verbSentenceOpen = false;
  for (let index = 0; index < rawSegments.length; index += 1) {
    const segment = rawSegments[index];
    // « Indice : utilise ton équerre. » aide la consigne d'avant, ce n'est pas un travail de plus : l'indice reste avec elle (et ne s'ajoute pas au compte des consignes).
    if (HINT_LABEL.test(segment.trim()) && seeds.length > 0 && pendingContext.length === 0 && listHead === null) {
      const last = seeds[seeds.length - 1];
      last.question = `${last.question.replace(/[.?!…]+$/u, '')}. ${segment.trim().replace(/[.]+$/u, '')}`;
      continue;
    }
    // « Fiche d'exercices n°3 – Les décimaux⏎Exercice 1 : Complète… » : le titre de la fiche devant ses exercices n'est pas un travail de plus (« Fais la fiche d'exercices » avant chacun des exercices).
    const titlesItsExercises =
      rawSegments[index + 1] !== undefined &&
      SHEET_TITLE_START.test(withoutListMarker(segment)) &&
      (EXERCISE_WITH_CONTENT.test(rawSegments[index + 1]) || (BARE_EXERCISE_LABEL.test(rawSegments[index + 1].trim()) && rawSegments[index + 2] !== undefined));
    // « - ex 12 p 85⏎- lire le chapitre 3 » : deux éléments à puces de suite sont deux travaux ; « Exercice 18 p. 112⏎• Trace… » : les puces suivent leur titre.
    const bulletedReferenceThenBullet = LEADING_BULLET.test(segment.trimStart()) && rawSegments[index + 1] !== undefined && LEADING_BULLET.test(rawSegments[index + 1].trimStart());
    const referenceText = withoutListMarker(segment).replace(LEADING_CONNECTOR, '');
    let referenceInstruction = titlesItsExercises ? null : referenceOnlyInstruction(referenceText, bulletedReferenceThenBullet ? undefined : rawSegments[index + 1]);
    // « Exercice 14 page 133 du manuel. Corrigé sur l'ENT. » : ce qui suit la référence ne contient ni question, ni consigne, ni élément de liste — il n'y a rien dont elle serait l'en-tête.
    if (!referenceInstruction && !titlesItsExercises && rawSegments[index + 1] !== undefined) {
      // (Seule une référence cherche son contenu plus loin : les autres phrases ne parcourent pas la suite du texte — un énoncé de 60 000 signes resterait linéaire.)
      const alone = referenceOnlyInstruction(referenceText);
      if (alone !== null && !bodyFollowsReference(rawSegments, index)) referenceInstruction = alone;
    }
    if (referenceInstruction) {
      listHead = null;
      proposalsOpen = false;
      seeds.push({ question: referenceInstruction, context: '' });
      pendingContext = [];
      lastSeedFromListItem = false;
      contextFromListItem = false;
      lastSeedInTheList = false;
      governingVerb = null;
      verbSentenceOpen = false;
      continue;
    }
    // Une phrase de données retirée devant le deux-points de la consigne (« Le grillage coûte 10 € le mètre : calcule… ») l'introduira.
    const dataBeforeColon: string[] = [];
    const tidy = tidyQuestion(segment, false, dataBeforeColon);
    // « Questions : 1) Qui sont les deux personnages ? 2) Que reproche le loup ? » : la rubrique seule n'est pas un travail.
    if (RUBRIC_ONLY_SEGMENT.test(tidy)) continue;
    // « Vrai ou faux ? Justifie. a) 3,50 = 3,5 b) … » : la question vaut pour chaque affirmation numérotée, elle se répète devant chacune
    // (comme « Réponds par vrai ou faux et justifie : 1) … 2) … »). Sans cela, « Vrai ou faux ? » et « Justifie » étaient deux étapes sans
    // rien à juger, et les affirmations suivaient sans leur question.
    if (TRUE_OR_FALSE_HEAD.test(tidy)) {
      const after = rawSegments[index + 1];
      const justify = after !== undefined && !startsAsListItem(after) && JUSTIFY_ALONE.test(tidyQuestion(after)) ? tidyQuestion(after) : '';
      const firstStatement = rawSegments[index + (justify ? 2 : 1)];
      if (firstStatement !== undefined && isBareListItem(firstStatement)) {
        const context = pendingContext.slice(-2).map((sentence) => tidyQuestion(sentence, true)).join(' ').trim();
        listHead = { head: justify ? `${tidy} ${justify}` : tidy, context };
        pendingContext = [];
        contextFromListItem = false;
        proposalsOpen = false;
        if (justify) index += 1;
        continue;
      }
    }
    if (listHead && isBareListItem(segment)) {
      // Derrière une question (« Vrai ou faux ? »), l'affirmation suit telle quelle ; derrière une consigne, un deux-points.
      const joint = /\?$/u.test(listHead.head) ? ' ' : ' : ';
      for (const item of segment.split(FLAT_LETTER_ITEM_SPLIT)) {
        // La phrase d'introduction accompagne la première sous-question seulement.
        seeds.push({ question: `${listHead.head}${joint}${tidyQuestion(item)}`, context: listHead.context });
        listHead.context = '';
      }
      lastSeedFromListItem = true;
      lastSeedInTheList = true;
      governingVerb = null;
      verbSentenceOpen = false;
      continue;
    }
    listHead = null;
    if (isBareListItem(segment)) {
      // Une phrase de données dans une liste de questions (la première étape, ou après une étape de la liste) introduit la consigne qui la suit.
      // Les éléments d'un exercice (« Conjugue. 1. Nous (manger) 3 pommes. », « 1. She has 2 cats and ___ dog. ») suivent une consigne hors de
      // la liste, ou portent un trou : ils gardent leur étape.
      const dataIntroduceAnOrder =
        (seeds.length === 0 || lastSeedInTheList) && !BLANK_TO_FILL.test(segment) && statesADatum(withoutListMarker(segment));
      if (leadsToItsOwnQuestion(index, dataIntroduceAnOrder)) {
        // « 2) Il se repose 1 h. Quelle distance parcourt-il ? » : la phrase est le contexte de la question de l'élément.
        pendingContext.push(segment);
        contextFromListItem = true;
        proposalsOpen = false;
        continue;
      }
      const previous = seeds[seeds.length - 1];
      const isShort = tidy.split(/\s+/u).length <= 14;
      if (
        previous !== undefined &&
        isShort &&
        pendingContext.length === 0 &&
        (proposalsOpen || (!lastSeedFromListItem && (SELECTION_HEAD.test(previous.question) || /\?$/u.test(previous.question))))
      ) {
        // « Coche la bonne réponse » + « a) 12 » : le « : » de la consigne, retiré avec le point final, est remis.
        const colon = proposalsOpen || /[?:]$/u.test(previous.question) ? '' : ' :';
        previous.question = `${previous.question}${colon} ${segment}`;
        proposalsOpen = true;
        continue;
      }
    }
    proposalsOpen = false;
    // « Étude de document : la ville de Rome au temps d'Auguste » suivi de « a) … b) … » : le titre d'un encadré du manuel, pas un travail de plus. Sans verbe de consigne
    // et devant ses sous-questions numérotées, il reste avec elles (comme tout titre) au lieu d'être compté comme une étape.
    const next = rawSegments[index + 1];
    const isNominalHeading =
      NOMINAL_WORK.test(tidy) &&
      matchActionVerb(tidy) === null &&
      !sentenceStartVerb(tidy) !== null &&
      !HOMEWORK_ENTRY.test(tidy) &&
      !startsAsListItem(segment) &&
      next !== undefined &&
      // (« Calcul mental : tables… à connaître » : un titre court, de trois mots au plus, devant un travail « nom à + verbe » ; « Rédaction 15 lignes sur mes vacances » en est un autre.)
      (startsAsListItem(next) || (tidy.split(/\s+/u).length <= 3 && HOMEWORK_ENTRY.test(tidyQuestion(next))));
    // « Activité 1 – Mesurer une masse⏎Étape 1 : Place l'objet… » : un titre à l'infinitif devant ses « Étape 1 », « Étape 2 » n'est pas une étape de plus.
    const isStepsTitle =
      next !== undefined &&
      STEP_LABEL_AT_START.test(next) &&
      !STEP_LABEL_AT_START.test(segment) &&
      !startsAsListItem(segment) &&
      !/[:\d?!]/u.test(tidy) &&
      tidy.split(/\s+/u).length <= 7;
    // « Rappelez-vous que mardi nous avons une sortie » : une annonce, elle reste le contexte de la consigne d'après.
    const isAnnouncement = ANNOUNCEMENT_AT_START.test(tidy) && !asksQuestion(segment);
    // « Activité 2 – Observer un insecte⏎• Observe l'insecte… » : le titre (infinitif) d'une activité devant ses consignes (impératif, à puces ou numérotées) n'est pas une étape de plus.
    // (« Activité 2 – Observer un insecte » : l'étiquette est dans le segment, ou — découpée avant le verbe — seule dans le segment d'avant.)
    const activityTitleBody = startsAsListItem(segment)
      ? ''
      : (ACTIVITY_TITLE_LABEL.exec(segment)?.[1] ?? (index > 0 && BARE_ACTIVITY_LABEL.test(rawSegments[index - 1].trim()) ? tidy : ''));
    const isActivityTitle = activityTitleBody !== '' && INFINITIVE_TITLE.test(activityTitleBody) && next !== undefined && startsAsListItem(next) && hasVerbIn(tidyQuestion(next));
    const isPurposeClause = PURPOSE_CLAUSE.test(tidy) && !asksQuestion(segment) && next !== undefined && !startsAsListItem(segment) && hasVerbIn(tidyQuestion(next));
    // « Leçon 5 – Le cycle de l'eau⏎À retenir : l'eau change d'état. » : l'encadré « À retenir » du manuel dit la leçon, son « retenir » n'est pas une consigne tant qu'aucun verbe ne suit le deux-points.
    const isRecapBox = RECAP_LABEL.test(tidy) && !hasVerbIn(tidy.replace(RECAP_LABEL, ' '));
    const hasVerb = hasVerbIn(tidy) && !isNominalHeading && !isStepsTitle && !isAnnouncement && !isActivityTitle && !isPurposeClause && !isRecapBox;
    // « - Ensuite, recopie le texte » / « - Pour le cours de maths, apporter la calculatrice » : le début de phrase coupé à sa virgule, derrière une puce, annonce la consigne
    // qui le suit (il en est le contexte, comme sans puce) : ce n'est pas une étape « Ensuite ». Une puce sans suite verbale reste une ligne à part.
    const isBulletLeadIn =
      !hasVerb &&
      LEADING_BULLET.test(segment) &&
      !LEADING_LIST_MARKER.test(segment) &&
      BULLET_LEAD_IN.test(tidy) &&
      tidy.split(/\s+/u).length <= 8 &&
      next !== undefined &&
      !startsAsListItem(next) &&
      hasVerbIn(tidyQuestion(next));
    const isSubordinateContext = !asksQuestion(segment) && !hasVerb && (SUBORDINATE_START.test(tidy) || isBulletLeadIn);
    const isQuestion =
      !isSubordinateContext &&
      (startsAsListItem(segment) ||
        asksQuestion(segment) ||
        (hasVerb && !(hasExplicitQuestionsOrNumbering && DECLARATIVE_CONTEXT_START.test(segment) && !startsWithObjectPronounAndInfinitive(tidy))));
    if (isQuestion && tidy.length > 0) {
      // Au plus les 2 dernières phrases d'introduction, avec leur ponctuation, puis la donnée retirée devant le deux-points de la consigne.
      const context = [
        ...pendingContext.slice(-2).map((sentence) => tidyQuestion(sentence, true)),
        ...dataBeforeColon.map((datum) => `${capitalizeFirst(datum)}.`),
      ]
        .join(' ')
        .trim();
      if (hasVerb && /:\s*$/u.test(segment) && !SELECTION_HEAD.test(tidy) && next !== undefined && isBareListItem(next)) {
        listHead = { head: tidy, context };
      } else {
        // Un élément de liste sans verbe ni question (« a) 6/8 ») porte le verbe de la consigne qui le gouverne (« Simplifie les fractions suivantes. »).
        const governed = startsAsListItem(segment) && !hasVerb && !asksQuestion(segment);
        seeds.push({
          question: tidy,
          context,
          ...(governed && governingVerb ? { verb: governingVerb } : {}),
          ...(context && (contextFromListItem || dataBeforeColon.length > 0) ? { contextOfItsItem: true } : {}),
        });
        if (hasVerb) {
          // « Souligne… puis donne… » : deux consignes de la même phrase (la première, coupée à « puis », n'a pas de point) ; les éléments
          // portent la première. Une nouvelle phrase ou une nouvelle question numérotée (« 3) Simplifie… ») est une nouvelle consigne.
          if (!verbSentenceOpen || startsAsListItem(segment)) governingVerb = findActionVerb(tidy);
          verbSentenceOpen = !/[.?!:;…]\s*$/u.test(segment.trim());
        } else {
          verbSentenceOpen = false;
          if (!governed) governingVerb = null;
        }
        lastSeedFromListItem = startsAsListItem(segment);
        // (Un élément d'exercice devenu une étape — « 1. Nous (manger) 3 pommes. » — n'est pas une question de la liste.)
        lastSeedInTheList = (lastSeedFromListItem && (hasVerb || asksQuestion(segment))) || contextFromListItem;
      }
      pendingContext = [];
      contextFromListItem = false;
    } else if (tidy.length > 0) {
      // « Parmi ces nombres, lesquels sont des multiples de 6 ? 18 ; 25 ; 42 ; 56 ; 60. » : la liste derrière la question est ce dont elle parle, elle reste avec elle
      // (et non en introduction de la consigne d'après).
      const previousSeed = seeds[seeds.length - 1];
      if (previousSeed !== undefined && pendingContext.length === 0 && !hasVerb && !asksQuestion(segment) && isBareDataList(tidy) && POINTS_TO_A_LIST.test(previousSeed.question)) {
        previousSeed.question = `${previousSeed.question} ${tidy.replace(/(?<!\.)\.$/u, '')}`;
        continue;
      }
      // (Le titre d'une activité ne garde que son texte : ni « Mission 3 – » ni le « 3 », qui n'est pas une donnée ; l'étiquette seule du segment d'avant part avec lui.)
      if (isActivityTitle) pendingContext = [...pendingContext.filter((sentence) => !BARE_ACTIVITY_LABEL.test(sentence.trim())), activityTitleBody];
      else pendingContext.push(segment);
    }
  }
  // Rien n'est une consigne, mais un segment commence par une référence suivie d'une note (« Exercice 14 page 133⏎Soyez soigneux ») : la référence est le travail, la note reste avec elle.
  if (seeds.length === 0) {
    const leftovers: string[] = [];
    rawSegments.forEach((segment, position) => {
      const head = position < 30 ? leadingReference(segment) : null;
      if (head && !head.separated && segmentStartsWithVerb(head.rest)) {
        // « Exercice 12 Trace un carré de 4 cm » (le deux-points perdu d'un PDF) : la référence est l'étiquette de la consigne qui la suit ;
        // « exercices 3 et 4 page 56, lis le texte » (une virgule) : deux travaux.
        seeds.push({ question: tidyQuestion(head.rest), context: '' });
      } else if (head) {
        seeds.push({ question: head.instruction, context: '' });
        if (head.rest) leftovers.push(head.rest);
      } else {
        leftovers.push(segment);
      }
    });
    if (seeds.length > 0) pendingContext = leftovers;
  }
  // Une phrase qui suit la dernière consigne (« Exprime-la… », « Rappel : 1 km = 1 000 m. ») reste avec elle : elle ne disparaît pas.
  if (pendingContext.length > 0 && seeds.length > 0) {
    const trailing = pendingContext.map((sentence) => tidyQuestion(sentence, true)).join(' ').trim();
    const last = seeds[seeds.length - 1];
    if (trailing) {
      const joined = `${last.question}${/[.?!…]$/u.test(last.question) ? '' : '.'} ${trailing}`;
      last.question = joined.replace(/(?<!\.)\.$/u, '').trim();
    }
  }
  return seeds;
}

/** Un devoir est découpé en 5 étapes au plus (une seule consigne à la fois à l'écran). */
const MAX_STEPS = 5;

/**
 * Au-delà de 5 consignes, celles qui restent s'ajoutent à la dernière étape : aucune question du devoir ne disparaît
 * en silence (l'enfant et le parent croiraient le devoir fini).
 */
export function capSeeds(seeds: StepSeed[]): StepSeed[] {
  if (seeds.length <= MAX_STEPS) return seeds;
  const kept = seeds.slice(0, MAX_STEPS);
  const last = kept[MAX_STEPS - 1];
  const rest = seeds.slice(MAX_STEPS).map((seed) => seed.question);
  const closing = (text: string): string => (/[.?!…]$/u.test(text) ? text : `${text}.`);
  kept[MAX_STEPS - 1] = {
    ...last,
    question: [last.question, ...rest].map(closing).join(' ').replace(/(?<!\.)\.$/u, '').trim(),
  };
  return kept;
}

/**
 * « À rendre pour le mardi 27/10 : la rédaction commencée en classe », « À apporter : le compas et l'équerre », « À apprendre : la poésie » : le verbe est
 * dans l'étiquette, le travail derrière le « : ». Sans cette règle l'étiquette partait avec son verbe et le travail, sans verbe, disparaissait (ou se collait
 * à la dernière consigne). Ce qui suit un « : » qui commence déjà par un verbe (« À faire : lire le texte ») est laissé tel quel.
 */
const TO_DO_LABEL =
  /(^|[.?!][^\S\n]+|\n)([^\S\n]*)[àa]\s+(rendre|apporter|apprendre|r[ée]viser|lire|relire|pr[ée]parer|finir|terminer|faire|refaire|chercher|signer|compl[ée]ter|corriger|recopier|copier|r[ée]citer|r[ée]diger|revoir|ramener|pr[ée]voir|fournir|envoyer|montrer|ramasser)(?:\s+[^:\n]{0,40})?\s*:[^\S\n]*(?=\S)/giu;
/** « N'oublie pas : leçon 4 à apprendre », « Pense à : … » : un rappel devant « : » est une étiquette, le travail est derrière. */
const REMINDER_LABEL = /(^|[.?!][^\S\n]+|\n)[^\S\n]*(?:n(?:['’]\s*|\s+)oublie(?:z)?\s+pas|pense(?:z)?\s+[àa])[^\S\n]*:[^\S\n]*(?=\S)/giu;
function withoutToDoLabels(text: string): string {
  return text.replace(REMINDER_LABEL, '$1').replace(TO_DO_LABEL, (match: string, before: string, space: string, verb: string, offset: number, whole: string) => {
    if (segmentStartsWithVerb(whole.slice(offset + match.length))) return match;
    return `${before}${space}${capitalizeFirst(verb.toLowerCase())} `;
  });
}

/**
 * « Salut, L’élève a un DM à rendre lundi », « Léa a une poésie à apprendre » : un parent dit le travail en phrase, avec « a » devant le nom du cahier de
 * textes. Le début (« L’élève a ») part et le travail reste, comme « Un DM à rendre lundi ». « Paul a 24 exercices à faire » (un énoncé) ne perd rien :
 * le chiffre n'est pas le nom d'un travail.
 */
const POSSESSION_LEAD =
  /(^|[.?!][^\S\n]+|\n|(?<=\S)[^\S\n]+(?:mais|et|donc|alors)[^\S\n]+)[^\S\n]*(?:(?:salut|bonjour|bonsoir|coucou|hello|alors|euh|ben|donc|voilà|bon)\b[\s,!.]*)*(?:(?:en|pour)[^\S\n]+[\p{L}-]+[^\S\n]+)*(?:[\p{L}-]{2,20}[^\S\n]+(?:a|ont)|y[^\S\n]?a|j['’]ai|il[^\S\n]+y[^\S\n]+a|il[^\S\n]+(?:(?:lui|leur)[^\S\n]+)?reste|nous[^\S\n]+avons|c['’]est|ce[^\S\n]+sont)[^\S\n]+(?=(?:(?:un|une|des|du|de[^\S\n]+la|le|la|les|mon|ma|mes)[^\S\n]+\p{L}|l['’]\p{L}))/giu;
/** Une référence d'exercice en tête (« l'exercice 12 page 85 », « les exercices trois et quatre », « un exercice 5 page 40 » derrière « j'ai » ou « il y a ») : un travail même sans « à faire ». */
const REFERENCE_AT_START = new RegExp(`^(?:l['’]|(?:les?|la|un|une|des|mon|ma|mes)[^\\S\\n]+)?(?:${REFERENCE_WORDS})\\.?[^\\S\\n]*(?:n°[^\\S\\n]*)?(?:\\d|${NUMBER_WORD})`, 'iu');
/** Une référence d'exercice en tête, avec le livre et la page devant (« workbook p 14 ex 2 », « cahier d'activités page 22 ex 3 », « le problème 5 page 130 »). */
const REFERENCE_WITH_BOOK_AT_START = new RegExp(
  `^(?:(?:le|la|les|l['’]\\s*|un|une|mon|ma|mes)\\s*)?(?:${BOOK_WORD}\\s*)?(?:(?:pp?\\.?|pages?)\\s*\\d+\\s*)?${REFERENCE_HEAD}`,
  'iu'
);
/** « j'ai des maths : les ex 5 6 7 p 99 et une poésie à apprendre », « elle a du français : … » : la matière dite avec « j'ai » ouvre le travail, comme « Maths : ». */
const SUBJECT_POSSESSION_LABEL =
  /(^|[.?!][^\S\n]+|\n)[^\S\n]*(?:j['’]ai|elle\s+a|élève\s+a|on\s+a|il\s+y\s+a)[^\S\n]+(?:des?|du|de\s+la|de\s+l['’]|d['’])[^\S\n]*(?:maths?|math[ée]matiques|fran[çc]ais|anglais|histoire|g[ée]o\p{L}*|svt|sciences?|techno\p{L}*|physique|musique|eps|sport|arts?)[^\S\n]*:[^\S\n]*/giu;
function withoutPossessionLead(text: string): string {
  text = text.replace(SUBJECT_POSSESSION_LABEL, '$1');
  return text.replace(POSSESSION_LEAD, (match: string, before: string, offset: number, whole: string) => {
    const rest = whole.slice(offset + match.length);
    // (« j ai oublie mon cahier mais on a les exos 3 et 4 page 25 » : le « mais » ferme la phrase d'avant.)
    return HOMEWORK_ENTRY.test(rest) || REFERENCE_AT_START.test(rest) ? (/^[^\S\n]*(?:mais|et|donc|alors)[^\S\n]*$/iu.test(before) ? '. ' : before) : match;
  });
}

/**
 * « leçon 3 par cœur », « poésie par coeur » : un nom suivi de « par cœur » dit « à apprendre » sans le dire ; sans verbe, la phrase passait pour une
 * introduction. Avec un verbe devant (« Apprendre la leçon 3 par cœur », « Réciter la poésie par cœur ») la règle n'agit pas.
 */
const BARE_BY_HEART =
  /(?<![\p{L}])((?:le[çc]ons?|po[ée]sies?|textes?|cours|fables?|chansons?|r[èe]gles?|tables?|verbes?|d[ée]finitions?|formules?|vocabulaire)(?:[^\S\n]+(?:n°[^\S\n]*)?\d+)?)[^\S\n]+(par[^\S\n]+c(?:o|œ|oe)ur)/giu;
const VERB_BEFORE_BY_HEART = /(?<![\p{L}])(?:appren\p{L}*|r[ée]cit\p{L}*|savoir|sais|sache\p{L}*|conna[iî]\p{L}*|m[ée]moris\p{L}*|retenir|retiens|dire|dis)[^\S\n]+(?:[\p{L}'’]+[^\S\n]+){0,3}$/iu;
function withBareByHeart(text: string): string {
  return text.replace(BARE_BY_HEART, (match: string, noun: string, tail: string, offset: number, whole: string) =>
    VERB_BEFORE_BY_HEART.test(whole.slice(Math.max(0, offset - 40), offset)) ? match : `${noun} à apprendre ${tail}`
  );
}

/**
 * Le pied de page d'un PDF collé (« Page 3 sur 12 », « Page 3/12 », « - 3 - ») n'est pas du devoir : sans cela il restait au bout de la dernière
 * étape (« … Sur 12 ») et son « 12 » était surligné comme une donnée.
 */
const PAGINATION_LINE = /^[^\S\n]*(?:(?:page|p\.?)[^\S\n]*\d{1,3}[^\S\n]*(?:\/|sur|de|of)[^\S\n]*\d{1,3}|[-–—][^\S\n]*\d{1,3}[^\S\n]*[-–—])[^\S\n]*$/gimu;
/**
 * « …Compare avec le document 2.⏎12 » : le numéro de page seul sur la dernière ligne d'un PDF collé (le pied de page sans le mot « Page ») n'est ni du devoir ni une donnée : il était surligné
 * sur chaque étape. Seule la dernière ligne, derrière une phrase finie, est lue ainsi : « Calcule :⏎12 » ou « Calcule 7 x⏎8 » gardent leur nombre.
 */
const LONE_LAST_NUMBER = /^([\s\S]*?[.?!…»”")])[^\S\n]*\n+[^\S\n]*\d{1,3}[^\S\n]*$/u;
function withoutPagination(text: string): string {
  let cleaned = text.replace(PAGINATION_LINE, '');
  const lastLine = LONE_LAST_NUMBER.exec(cleaned);
  if (lastLine && lastLine[1].length >= 12 && /\p{L}{3}/u.test(lastLine[1])) cleaned = lastLine[1];
  return cleaned === text ? text : cleaned.replace(/\n{2,}/gu, '\n').trim();
}

/**
 * Ce que l'ENT, le PDF et le courriel du professeur ajoutent autour du devoir sans en faire partie :
 * - la pièce jointe (« Documents joints : fiche_ex.pdf (240 Ko) » : sa taille était surlignée) et les lignes d'impression (« Cahier de textes de L’élève P. – 6e B »,
 *   « Imprimé le 12/10/2026 ») ;
 * - le bonjour et le au revoir (« Bonjour à tous, », « Cordialement, M. Roussel ») ;
 * - ce qui s'est fait en classe (« Contenu de la séance : correction de l'exercice 4, cours sur les fractions. » : sans cela « correction de l'exercice 4 » passait pour du travail) ;
 * - la liste des compétences visées (« Compétences évaluées : • Calculer… • Comparer… ») : ce sont des savoir-faire, pas des étapes ;
 * - l'aide aux devoirs et ses horaires (« Aide aux devoirs : jeudi 17h–18h salle 12 »).
 * « Merci de rendre le DM lundi » reste entier : c'est une consigne.
 */
const ATTACHMENT_LINE = /^[^\S\n]*(?:(?:voir|cf\.?|regarder)[^\S\n]+)?(?:pi[èe]ces?|documents?|fiches?|fichiers?|annexes?)[^\S\n]+jointe?s?[^\S\n]*:[^\n]*$/gimu;
/** « See the attached audio file. », « Find the attached worksheet. » : la pièce jointe d'un devoir d'anglais, seule sur sa ligne (« Listen to the attached file » est une consigne : elle reste). */
const ATTACHED_ENGLISH_LINE = /^[^\S\n]*(?:please[^\S\n]+)?(?:see|find|check|open)[^\S\n]+the[^\S\n]+attach(?:ed|ment)[^\n]{0,40}$/gimu;
const DOCUMENT_PRINT_LINE =
  /^[^\S\n]*(?:cahier[^\S\n]+de[^\S\n]+textes(?![^\S\n]*:[^\S\n]*\S)|(?:imprim|[ée]dit|g[ée]n[ée]r|export)[ée]e?s?[^\S\n]+(?:le|du|à)(?![\p{L}]))[^\n]*$/gimu;
const MAIL_GREETING_LINE =
  /^[^\S\n]*(?:bonjour|bonsoir|salut|chers?[^\S\n]+(?:[ée]l[èe]ves|parents|tous)|madame,?[^\S\n]+monsieur)(?:[^\S\n]+(?:[àa]|aux)[^\S\n]+(?:tous|toutes|les[^\S\n]+[ée]l[èe]ves|les[^\S\n]+parents))?[^\S\n]*[,!.]?[^\S\n]*$/gimu;
const GREETING_BEFORE_WORK = /(^|\n)[^\S\n]*(?:salut|bonjour|bonsoir|coucou|hello|hey)(?![\p{L}])[^\S\n]*[,!.]*[^\S\n]+(?=\p{L})/giu;
const MAIL_CLOSING_LINE =
  /^[^\S\n]*(?:cordialement|bien[^\S\n]+cordialement|bien[^\S\n]+[àa][^\S\n]+vous|bonne[^\S\n]+(?:soir[ée]e|journ[ée]e|semaine|fin[^\S\n]+de[^\S\n]+semaine)|bon[^\S\n]+courage|[àa][^\S\n]+(?:bient[ôo]t|demain|lundi)|merci[^\S\n]+(?:d['’]avance|beaucoup|[àa][^\S\n]+tous))(?![\p{L}])[^\n]{0,40}$/gimu;
/**
 * « Merci ! », « Merci et bonne soirée ! », « Thank you! », « Bisous », « A demain » : la formule de politesse qu'un parent ajoute sous les devoirs. Elle ne dit rien du travail, mais restée
 * derrière une référence (« demain : maths ex 14 15 16 p 92⏎Merci ! »), elle empêchait de lire cette référence comme un travail : l'étape devenait « Merci ! » et les exercices disparaissaient.
 * (« Merci de signer le carnet » reste : « de » n'est pas un mot de politesse.)
 */
const MAIL_THANKS_LINE =
  /^[^\S\n]*(?:merci|thanks?|thank[^\S\n]+you|bisous?|bises?|gros[^\S\n]+bisous|[àa][^\S\n]+demain|[àa][^\S\n]+bient[ôo]t|[àa][^\S\n]+tout[^\S\n]+[àa][^\S\n]+l['’]heure|bonne[^\S\n]+(?:soir[ée]e|journ[ée]e|continuation)|bon[^\S\n]+courage)(?:[^\S\n]+(?:et|pour|[àa]|d['’]avance|beaucoup|bien|encore|mille|tous|toutes|toi|vous|votre|ton|tout|aide|soir[ée]e|journ[ée]e|bonne|bon|courage|vite|demain|bient[ôo]t|very|much|for|your|help|all|everyone))*[^\S\n]*[!.…,;]*[^\S\n]*$/gimu;
/**
 * « Salut ! voila le travail de ce soir : », « Bonjour, voici les devoirs de demain : » : l'introduction d'un parent, seule sur sa ligne et finie par « : », annonce la liste qui suit sans rien en dire.
 * Restée en tête, elle empêchait les règles qui lisent le début du texte (« elle doit terminer son dm » après elle n'était plus une consigne).
 */
const PARENT_PREAMBLE_LINE =
  /^[^\S\n]*(?:(?:salut|bonjour|bonsoir|coucou|hello|hey|hi)(?![\p{L}])[^\n:\d]{0,80}|(?:voici|voil[àa])(?![\p{L}])[^\n:\d]{0,80}):[^\S\n]*$/gimu;
const STUDY_HOUR_LINE =
  /^[^\S\n]*(?:[\p{L}-]+[^\S\n]*[-–—:][^\S\n]*)?(?:aide[^\S\n]+aux[^\S\n]+devoirs|permanence|[ée]tude[^\S\n]+dirig[ée]e|soutien|rattrapage)(?![\p{L}])[^\n]*\d{1,2}[^\S\n]?h[^\n]*$/gimu;
const CLASS_CONTENT_SENTENCE =
  /(^|\n)[^\S\n]*(?:(?:contenu|d[ée]roul[ée]|compte[- ]rendu|r[ée]sum[ée]|bilan)[^\S\n]+(?:de[^\S\n]+la[^\S\n]+s[ée]ance|du[^\S\n]+cours|de[^\S\n]+cours)|(?:vu|fait|trait[ée]|corrig[ée]|r[ée]alis[ée])[^\S\n]+en[^\S\n]+(?:classe|cours))[^\S\n]*:[^\n.!?]*(?:[.!?]+[^\S\n]*)?/giu;
/** « Salle 14, durée estimée : 45 min », « (durée estimée : 30 min) » : la salle et la durée que l'ENT ajoute sous le devoir, seules sur leur ligne. */
const ROOM_AND_DURATION_LINE =
  /^[^\S\n]*(?:(?:salle|bureau|local|amphi(?:th[ée][âa]tre)?|b[âa]timent|gymnase)[^\S\n]*(?:n°[^\S\n]*)?[A-Za-z]?\d+[A-Za-z]?[^\S\n]*(?:[,;–—-][^\S\n]*)?)?\(?[^\S\n]*(?:dur[ée]e(?:[^\S\n]+(?:estim[ée]e|pr[ée]vue))?[^\S\n]*:[^\S\n]*\d+[^\S\n]*(?:min(?:utes?)?|h(?:eures?)?)[^\S\n]*)?\)?[^\S\n]*$/gimu;
/** « Compétence : écrire un texte descriptif », « Compétences : calculer, comparer », « Objectif : apprendre les tables de 6 » : le but de la fiche, sur sa ligne, n'est pas un travail de plus. */
const SKILL_LINE_WITH_CONTENT = /^[^\S\n]*(?:comp[ée]tences?|objectifs?|capacit[ée]s?)(?:[^\S\n]+(?:travaill[ée]e?s?|vis[ée]e?s?|[ée]valu[ée]e?s?|principale?s?))?[^\S\n]*:[^\S\n]*\S[^\n]*$/gimu;
const SKILL_LABEL_LINE =
  /^[^\S\n]*(?:comp[ée]tences?|objectifs?|capacit[ée]s?|savoir-faire|connaissances?)(?:[^\S\n]+(?:[ée]valu[ée]es?|travaill[ée]es?|vis[ée]es?|attendues?|du[^\S\n]+chapitre|de[^\S\n]+la[^\S\n]+(?:s[ée]quence|s[ée]ance)))?[^\S\n]*:?[^\S\n]*$/iu;
/**
 * « Mathématiques - M. Dupont », « Anglais – Mrs Walker » : la ligne d'en-tête de Pronote qui nomme la matière et le professeur. Elle ne dit rien du travail ; restée en tête,
 * elle cachait le début de ce qui suit aux règles qui ne lisent que le début du texte (« elle doit terminer son dm » derrière elle n'était plus une consigne). La matière
 * se lit sur le texte d'origine.
 */
const TEACHER_HEADER_LINE =
  /^[^\S\n]*(?:math[ée]matiques|maths?|fran[çc]ais|anglais|histoire(?:[-–— ]*g[ée]o\p{L}*)?|g[ée]ographie|svt|sciences?(?:[^\S\n]+et[^\S\n]+(?:vie|technologie)[^\S\n]+\p{L}+)?|technologie|techno|musique|[ée]ducation[^\S\n]+(?:musicale|physique(?:[^\S\n]+et[^\S\n]+sportive)?)|eps|arts?[^\S\n]+plastiques|physique(?:[-– ]*chimie)?|latin|allemand|espagnol|italien)[^\S\n]*[-–—][^\S\n]*(?:M\.|Mme|Mlle|Mr|Mrs|Ms|Madame|Monsieur|Mister)[^\S\n]*\p{L}[\p{L}'’-]*(?:[^\S\n]+\p{L}[\p{L}'’-]*)?[^\S\n]*$/gimu;
/**
 * Le courriel dont le devoir est tiré : ses lignes « De : … », « Date : … », « Objet : … » (au moins deux, en tête), la signature de l'appareil (« Envoyé de mon iPhone »), le trait
 * « -- » qui ouvre une signature, et le nom signé derrière la formule de politesse (« Cordialement,⏎Mme Martin »). Ils restaient collés à la dernière consigne
 * (« Réponds aux questions. Envoyé de mon iPhone »), ou, en tête, devenaient le début de la première (« M. Dupont <exemple@college.invalid> Date : lundi… Objet : … lis le texte »).
 */
const MAIL_HEADER_LABEL = /^[^\S\n]*(?:de|from|à|to|cc|cci|bcc|envoy[ée]|sent|date|objet|subject)[^\S\n]*:[^\n]*$/iu;
const DEVICE_SIGNATURE_LINE =
  /^[^\S\n]*(?:envoy[ée]e?[^\S\n]+(?:de|depuis|[àa][^\S\n]+partir[^\S\n]+de)[^\S\n]+(?:mon|ma|l['’])[^\S\n]*\p{L}[^\n]{0,40}|sent[^\S\n]+from[^\S\n]+(?:my|the)[^\S\n]+[^\n]{0,40}|(?:obtenez|get|t[ée]l[ée]charger)[^\S\n]+outlook[^\n]{0,40})$/iu;
const SIGNATURE_DELIMITER = /^[^\S\n]*-{2,}[^\S\n]*$/u;
const CLOSING_LINE_ONE = new RegExp(`(?:${MAIL_CLOSING_LINE.source})|(?:${MAIL_THANKS_LINE.source})`, 'imu');
function isSignatureLike(line: string): boolean {
  const trimmed = line.trim();
  if (trimmed === '') return true;
  if (trimmed.split(/\s+/u).length > 10 || matchActionVerb(trimmed) !== null) return false;
  return !/\d/u.test(trimmed) || /(?:t[ée]l|mob|port|gsm|fax)/iu.test(trimmed);
}
/** Une ligne de politesse, de salutation ou d'appareil qui porte une puce (« - Merci ! », « - Cordialement, » : un émoji répété devant chaque ligne) perd sa puce, pour être reconnue comme telle. */
let envelopeLineTests: RegExp[] | null = null;
function withoutBulletOnEnvelopeLines(lines: string[]): string[] {
  envelopeLineTests ??= [MAIL_GREETING_LINE, MAIL_CLOSING_LINE, MAIL_THANKS_LINE, PARENT_PREAMBLE_LINE, DEVICE_SIGNATURE_LINE, ATTACHMENT_LINE, DOCUMENT_PRINT_LINE].map(
    (pattern) => new RegExp(pattern.source, pattern.flags.replace('g', ''))
  );
  const tests = envelopeLineTests;
  return lines.map((line) => {
    const bare = line.replace(/^[^\S\n]*[-–—•*▪◦‣][^\S\n]+/u, '');
    return bare !== line && tests.some((test) => test.test(bare)) ? bare : line;
  });
}
function withoutMailEnvelope(allLines: string[]): string[] {
  const lines = withoutBulletOnEnvelopeLines(allLines);
  const head = lines.slice(0, 10);
  const dropHeaders = head.filter((line) => MAIL_HEADER_LABEL.test(line)).length >= 2 && head.some((line) => /^[^\S\n]*(?:de|from|objet|subject)[^\S\n]*:/iu.test(line));
  let kept = lines.filter((line, index) => !(dropHeaders && index < 10 && MAIL_HEADER_LABEL.test(line)) && !DEVICE_SIGNATURE_LINE.test(line));
  const delimiter = kept.findIndex((line) => SIGNATURE_DELIMITER.test(line));
  if (delimiter > 0) kept = kept.slice(0, delimiter);
  const closing = kept.findIndex((line) => CLOSING_LINE_ONE.test(line));
  if (closing >= 0 && closing < kept.length - 1 && kept.slice(closing + 1).every(isSignatureLike)) kept = kept.slice(0, closing + 1);
  return kept;
}
/**
 * « Le corrigé est disponible sur l'ENT. », « Pas de nouveau devoir cette semaine. », « Rien d'autre pour jeudi. », « Ce travail sera ramassé jeudi. » : la note d'un ENT ou d'un professeur qui ne
 * demande rien. Restée derrière « Exercice 14 page 133 du manuel. », elle faisait prendre la référence pour l'en-tête de ce qui la suit (l'exercice disparaissait, l'étape devenait la note) ;
 * restée derrière une consigne, elle se collait à l'étape (« Refaire les exercices de la fiche. Pas de nouveau devoir cette semaine »). Seule une phrase entière est retirée.
 */
const ADMIN_NOTE_BODY = [
  String.raw`(?:le\s+|la\s+)?(?:corrig[ée]s?|correction)(?:\s+de\s+(?:l['’]\s*)?(?:exercices?|devoirs?|dm|fiche)s?(?:\s*(?:n°\s*)?\d+)?)?\s+(?:(?:est|sera|seront|sont)\s+)?(?:disponibles?|en\s+ligne|d[ée]pos[ée]e?s?|distribu[ée]e?s?|donn[ée]e?s?|fai(?:t|te)s?|vu(?:e)?s?|projet[ée]e?s?|mis(?:e)?s?\s+en\s+ligne|en\s+(?:classe|cours)|au\s+tableau|demain|sur\s+(?:l['’]\s*)?(?:ENT|Pronote|Classroom|Moodle|Teams|le\s+site))`,
  String.raw`voir\s+(?:le\s+|la\s+)?(?:corrig[ée]s?|correction)`,
  String.raw`pas\s+d(?:e|['’])\s*(?:nouveau(?:x)?\s+|nouvelles?\s+|autres?\s+)?(?:devoirs?|travail|travaux|exercices?|le[çc]ons?)(?:\s+(?:suppl[ée]mentaires?|en\s+plus|[àa]\s+(?:faire|apprendre|rendre|pr[ée]parer)))?`,
  String.raw`aucun(?:e)?\s+(?:autre\s+|nouveau\s+|nouvelle\s+)?(?:devoirs?|travail|travaux|exercices?|le[çc]ons?)(?:\s+(?:suppl[ée]mentaires?|demand[ée]e?s?))?`,
  String.raw`rien\s+(?:d['’]\s*(?:autre|plus|nouveau)|de\s+(?:plus|nouveau|pr[ée]vu))`,
  String.raw`(?:ce\s+(?:travail|devoir|dm|exercice)|cet\s+exercice|le\s+(?:travail|devoir|dm))\s+(?:sera|va\s+[êe]tre|est)\s+(?:ramass[ée]|not[ée]|relev[ée]|[ée]valu[ée]|v[ée]rifi[ée]|corrig[ée])`,
  String.raw`travail\s+(?:not[ée]|[ée]valu[ée]|ramass[ée])`,
  String.raw`bar[èe]me(?:\s+sur\s+\d+)?`,
  String.raw`(?:not[ée]e?|[ée]valu[ée]e?)\s+sur\s+\d+`,
  String.raw`[ée]valuation\s+sur\s+\d+(?:\s+points)?`,
].join('|');
const ADMIN_NOTE_SENTENCE = new RegExp(String.raw`(^|\n|[.!?;)][^\S\n]+)[^\S\n]*(?:${ADMIN_NOTE_BODY})(?![\p{L}\d])[^\n.!?;]{0,50}(?:[.!?]+[^\S\n]*|(?=\n)|$)`, 'giu');
/** « Le saviez-vous ? Le Mont Blanc mesure 4 806 m. » : le titre d'un encadré d'information, en tête de ligne, devant le texte qui le suit. */
const TRIVIA_LABEL = /(^|\n)[^\S\n]*(?:le\s+saviez[- ]vous|savais[- ]tu)[^\S\n]*\?[^\S\n]*(?=\S)/giu;
/** « Bon courage ! », « Merci d'avance », « À demain » en fin de ligne, derrière une phrase : la politesse ne dit rien du travail. */
const COURTESY_AFTER_SENTENCE =
  /(?<=[.!?…)][^\S\n]{1,4})(?:bon[^\S\n]+courage|merci(?:[^\S\n]+(?:beaucoup|d['’]avance|[àa][^\S\n]+tous))?|bonne[^\S\n]+(?:soir[ée]e|journ[ée]e|continuation)|bises?|bisous?|[àa][^\S\n]+demain)[^\S\n]*[!.…]*[^\S\n]*(?=\n|$)/giu;
/** « © Éditions Exemple », « Copyright Nathan 2022. Tous droits réservés. », « Reproduction interdite » : la mention légale d'un PDF collé n'est pas du devoir (son année était surlignée). */
const COPYRIGHT_LINE = /^[^\S\n]*(?:©|copyright(?![\p{L}])|tous[^\S\n]+droits[^\S\n]+r[ée]serv[ée]s|reproduction[^\S\n]+(?:interdite|autoris[ée]e))[^\n]*$/gimu;
/** « Texte © Gallimard, 1999. » au milieu d'une phrase : la source d'un texte (cherchée à partir du signe « © », pas à chaque espace : un énoncé de 30 000 espaces reste rapide). */
const COPYRIGHT_CREDIT = /©[^\S\n]*\p{Lu}[\p{L}'’.&-]*(?:[^\S\n]+\p{Lu}[\p{L}'’.&-]*){0,3}(?:,?[^\S\n]*(?:19|20)\d{2})?\.?/uy;
const CREDIT_LABEL = /(?:^|[^\p{L}])(?:[Tt]exte|[Ii]llustrations?|[Pp]hotos?|[Ii]mages?|[Ee]xtrait)[^\S\n]*$/u;
function withoutInlineCopyright(text: string): string {
  if (!text.includes('©')) return text;
  let out = '';
  let from = 0;
  for (let at = text.indexOf('©'); at !== -1; at = text.indexOf('©', from)) {
    COPYRIGHT_CREDIT.lastIndex = at;
    const credit = COPYRIGHT_CREDIT.exec(text);
    if (!credit) {
      out += text.slice(from, at + 1);
      from = at + 1;
      continue;
    }
    // (« Lis le texte. Texte © Gallimard, 1999. » : le mot qui annonce la source part avec elle.)
    let before = text.slice(from, at).replace(/[^\S\n]+$/u, '');
    const tail = before.slice(-24);
    const label = CREDIT_LABEL.exec(tail);
    if (label) before = before.slice(0, before.length - tail.length + label.index).replace(/[^\S\n]+$/u, '');
    out += before;
    from = at + credit[0].length;
  }
  return out + text.slice(from);
}
function withoutDocumentFrame(text: string): string {
  let skippingSkills = false;
  const lines = withoutMailEnvelope(text.split('\n')).filter((line) => {
    if (SKILL_LABEL_LINE.test(line)) {
      skippingSkills = true;
      return false;
    }
    if (skippingSkills && LEADING_BULLET.test(line.trimStart())) return false;
    // (Une ligne vide entre deux puces de la liste ne la ferme pas.)
    if (skippingSkills && line.trim() === '') return true;
    skippingSkills = false;
    return true;
  });
  const cleaned = withoutInlineCopyright(lines.join('\n').replace(COPYRIGHT_LINE, ''))
    .replace(ATTACHMENT_LINE, '')
    .replace(ATTACHED_ENGLISH_LINE, '')
    .replace(DOCUMENT_PRINT_LINE, '')
    .replace(TEACHER_HEADER_LINE, '')
    .replace(MAIL_GREETING_LINE, '')
    // « Bonjour, leçon 4 à apprendre », « Salut ! lis le texte » : le bonjour dit en tête de ligne, sur la même ligne que le travail.
    .replace(GREETING_BEFORE_WORK, '$1')
    .replace(MAIL_CLOSING_LINE, '')
    .replace(MAIL_THANKS_LINE, '')
    .replace(PARENT_PREAMBLE_LINE, '')
    .replace(STUDY_HOUR_LINE, '')
    .replace(ROOM_AND_DURATION_LINE, (line: string) => (line.trim().length > 0 ? '' : line))
    .replace(CLASS_CONTENT_SENTENCE, '$1')
    .replace(SKILL_LINE_WITH_CONTENT, '')
    .replace(ADMIN_NOTE_SENTENCE, '$1')
    .replace(TRIVIA_LABEL, '$1')
    .replace(COURTESY_AFTER_SENTENCE, '');
  if (cleaned === text) return text;
  const compact = cleaned.replace(/\n[^\S\n]*(?=\n)/gu, '').replace(/^\n+|\n+$/gu, '');
  // Si rien ne reste, le texte d'origine est gardé : mieux vaut un étage de trop qu'un devoir vide.
  return compact.trim().length > 0 ? compact : text;
}

/**
 * Un enfant de 11 ans (ou un parent qui tape vite) écrit sans apostrophe et se trompe sur les mots les plus courants du cahier de textes : « lexercice 8 », « jai un dm »,
 * « aprendre la poesie », « apprendr mon cour », « fer la fiche », « je doi finir ». Les mots tels quels ne se reconnaissaient pas : le verbe manquait (la phrase
 * restait en une seule étape, avec le travail d'après dedans) et « lexercice 8 » laissait son « 8 » surligné comme une donnée. Seuls les mots les plus courants sont
 * remis en état, jamais un mot qui pourrait en être un autre (« fer » ne devient « faire » que devant son complément).
 */
const GLUED_ELISION_NOUN =
  'exercices?|exos?|[ée]coles?|histoire|anglais|interro\\p{L}*|[ée]valuations?|ordinateur|article|activit[ée]s?|atlas|[ée]nonc[ée]|expos[ée]s?|[ée]tude|oral|orthographe|atelier|appareil|album|animal|[ée]l[èe]ves?';
const GLUED_ELISION = new RegExp(`(?<![\\p{L}\\d])([ld])(?=(?:${GLUED_ELISION_NOUN})(?![\\p{L}]))`, 'giu');
const CHILD_SPELLING: Array<[RegExp, string]> = [
  // « faut que jfasse… et que jlis… » : le « j' » de « que j'aille » collé à son verbe (en minuscules : « que Jean… » est un prénom).
  [/(?<![\p{L}])(que|qu['’])(\s*)j(?=[aeiouyàâäéèêëîïôöùûüÿœ][a-zàâäçéèêëîïôöùûüÿœ]{2,}(?![\p{L}]))/gu, "$1$2j'"],
  [/(?<![\p{L}])(que|qu['’])(\s*)j(?=[bcdfghjklmnpqrstvwxzç][a-zàâäçéèêëîïôöùûüÿœ]{2,}(?![\p{L}]))/gu, '$1$2je '],
  // « ecrir 5 phrase… » : les verbes du cahier de textes les plus souvent mal écrits.
  [/(?<![\p{L}])(?:ecrir|écrir)(?![\p{L}])/giu, 'ecrire'],
  [/(?<![\p{L}])(?:lir)(?=\s+(?:le|la|les|l['’]|un|une|des|ton|ta|tes|ce|cette|ces|\d))/giu, 'lire'],
  [/(?<![\p{L}])(?:finire|finnir)(?![\p{L}])/giu, 'finir'],
  [/(?<![\p{L}\d])jai(?![\p{L}])/giu, "j'ai"],
  // « il faut quon apprenne », « cest a rendre », « sil vous plait » : l'élision collée de l'enfant (aucun de ces mots n'existe sans son apostrophe ; « son », « cils » restent).
  [/(?<![\p{L}\d])(qu)(on|ils?)(?![\p{L}])/giu, "$1'$2"],
  [/(?<![\p{L}\d])([cs])(est)(?![\p{L}])/giu, "$1'$2"],
  [/(?<![\p{L}\d])(s)(ils?)(?![\p{L}])/giu, "$1'$2"],
  // « une affiche a fer » : « fer » au bout d'un « à + verbe » est « faire ». Le mot est cherché avant le « à » qui le précède : un regard en arrière
  // placé en tête était refait à chaque position d'une suite d'espaces, sur toute la suite (Node 22 : 30 000 espaces collés, plus d'une seconde).
  [/(?:fer|fair)(?<=(?<![\p{L}])[àa]\s+(?:fer|fair))(?![\p{L}'’])/giu, 'faire'],
  // « …p 112 apres jai la poesie a apprendre » : « après » enchaîne un autre travail, la phrase d'avant finit là (sans cela le « j'ai » ne se lit qu'en tête de phrase).
  [/(?<=[\p{L}\d)])[^\S\n]+(?:(?:et[^\S\n]+)?(?:apr[èe]s|ensuite|puis)|et)[^\S\n]+(?=(?:j['’]ai|il[^\S\n]+y[^\S\n]+a|y[^\S\n]+a)[^\S\n]+(?:(?:aussi|encore|également)[^\S\n]+)?(?:(?:un|une|des|du|de[^\S\n]+la|le|la|les|mon|ma|mes)[^\S\n]+\p{L}|l['’]\p{L}))/giu, '. '],
  // « …un controle de conjugaison mardi jai la fiche a reviser » : « j'ai la fiche à réviser » derrière un jour est un travail, la phrase d'avant finit au jour.
  [/(?<=(?<![\p{L}])(?:lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|demain|soir|matin))[^\S\n]+(?=(?:j['’]ai|il[^\S\n]+y[^\S\n]+a|y[^\S\n]+a)[^\S\n]+(?:(?:aussi|encore|également)[^\S\n]+)?(?:(?:un|une|des|du|de[^\S\n]+la|le|la|les|mon|ma|mes)[^\S\n]+\p{L}|l['’]\p{L}))/giu, '. '],
  [/(?<![\p{L}])(?:aprendre|aprandre|apprandre|aprendr|apprendr)(?![\p{L}])/giu, 'apprendre'],
  [/(?<![\p{L}])doi(?![\p{L}'’])/giu, 'dois'],
  [/(?<![\p{L}])(?:fer|fair|fère|fére)(?=\s+(?:le|la|les|l['’]|un|une|des|mon|ma|mes|ton|ta|tes|son|sa|ses|ce|cet|cette|ces|\d))/giu, 'faire'],
];
/**
 * Une ligne copiée d'un tableau de l'ENT ou de Pronote sépare ses cellules par une tabulation : devant un verbe de consigne ou une référence d'exercice, elle vaut un
 * retour à la ligne (sinon deux travaux de deux cellules se lisaient d'une traite, dans la même étape). Le parcours est linéaire : une suite de milliers de tabulations
 * ne fige pas le découpage.
 */
const AFTER_A_TAB_REFERENCE_SOURCE = `(?:(?:${ACTION_VERB_SOURCE}|${CLAUSE_START_VERB_SOURCE}|${GENERIC_INFINITIVE})(?![\\p{L}])|${REFERENCE_HEAD}|${BULLET}[^\\S\\n]+|${LIST_MARKER_SOURCE}[^\\S\\n]+)`;
/** L'expression d'origine (elle recopiait les deux listes de verbes), construite à la demande : la référence de `devoir-decoupage-identique.test.ts`. */
export const afterATabReference = lazily(() => new RegExp(AFTER_A_TAB_REFERENCE_SOURCE, 'iuy'));
const AFTER_A_TAB_OTHER_STARTS_AT = lazily(
  () => new RegExp(`(?:${GENERIC_INFINITIVE}(?![\\p{L}])|${REFERENCE_HEAD}|${BULLET}[^\\S\\n]+|${LIST_MARKER_SOURCE}[^\\S\\n]+)`, 'iuy')
);
/** Ce qui suit une tabulation ouvre-t-il une autre cellule du tableau (un verbe de consigne, une référence d'exercice, une puce, un marqueur de liste) ? */
export const opensACell = (text: string, index: number): boolean => consigneVerbAt(text, index) || stickyTestAt(AFTER_A_TAB_OTHER_STARTS_AT(), text, index);
export function withTabsAsBreaks(text: string): string {
  if (!text.includes('\t')) return text;
  let out = '';
  let index = 0;
  while (index < text.length) {
    if (text[index] !== '\t') {
      out += text[index];
      index += 1;
      continue;
    }
    let after = index;
    while (after < text.length && text[after] !== '\n' && /[^\S\n]/u.test(text[after])) after += 1;
    // Une cellule qui commence par une majuscule (« Jeudi 15 octobre », « Donné le 12/10 », « Workbook page 27 ») ou par une puce ouvre une autre cellule ; une minuscule
    // (« aigu,⇥obtus ») continue la phrase. (Le drapeau « i » de l'expression rend `\p{Lu}` insensible à la casse : la majuscule est donc vérifiée à part.)
    const startsACell = (after < text.length && /\p{Lu}/u.test(text[after])) || opensACell(text, after);
    // Au début d'une ligne, la tabulation n'est qu'une marge : pas de ligne vide en plus.
    out += startsACell ? (out === '' || out.endsWith('\n') ? '' : '\n') : text.slice(index, after);
    index = after;
  }
  return out;
}
/**
 * Des centaines de lignes vides de suite (une page de PDF ou de tableau collée) ne servent à rien et ralentissaient le découpage de façon explosive (100 retours à la
 * ligne : plus de deux secondes, 200 : près de trente) : une seule ligne vide reste.
 */
function withoutBlankLineRuns(text: string): string {
  if (!text.includes('\n\n') && !/\n[^\S\n]+\n/u.test(text) && !LONE_BULLET_IN_TEXT.test(text)) return text;
  const kept: string[] = [];
  let blanks = 0;
  for (const line of text.split('\n')) {
    // Une puce seule sur sa ligne (l'élément vide d'une liste de Word : « •⇥ ») est une ligne vide : sans cela elle restait collée à la fin de la consigne d'avant (« Relire la leçon 1 • »).
    const isBlank = line.trim() === '' || LONE_BULLET_LINE.test(line);
    if (isBlank) {
      blanks += 1;
      if (blanks > 1) continue;
    } else {
      blanks = 0;
    }
    kept.push(isBlank ? '' : line);
  }
  return kept.join('\n');
}
const LONE_BULLET_LINE = new RegExp(`^[^\\S\\n]*${BULLET}[^\\S\\n]*$`, 'u');
const LONE_BULLET_IN_TEXT = new RegExp(`(?:^|\\n)[^\\S\\n]*${BULLET}[^\\S\\n]*(?=\\n|$)`, 'u');
/**
 * « lecon + frise a connaitre » : un seul verbe pour deux travaux du cahier de textes. Le verbe se répète devant chacun (« lecon a connaitre + frise a connaitre ») : sans cela la coupe
 * au « + » laissait « lecon » seule, sans verbe, et le travail disparaissait.
 */
// (Jusqu'à deux mots de plus derrière le nom — « leçon 3 », « fiche de maths » — mais ni « à », ni un verbe : « leçon à apprendre + frise à connaître » a déjà son verbe devant chacun.)
const SHARED_EXTRA_WORDS = `(?:\\s+(?![àa](?![\\p{L}]))(?!(?:${ENTRY_INFINITIVES})(?![\\p{L}]))[\\p{L}\\d]+){0,2}?`;
const SHARED_TO_DO_VERB = lazily(
  () =>
    new RegExp(
      `(?<=(?:^|[:.;,!?\\n])[^\\S\\n]*)((?:(?:la|une|ma|mes|les|l['’])\\s*)?(?:${HOMEWORK_ENTRY_NOUNS})${SHARED_EXTRA_WORDS})\\s*\\+\\s*((?:(?:la|une|ma|mes|les|l['’])\\s*)?(?:${HOMEWORK_ENTRY_NOUNS})${SHARED_EXTRA_WORDS})\\s+[àa]\\s+(${ENTRY_INFINITIVES})(?![\\p{L}])`,
      'giu'
    )
);
// (L'expression est longue et ne lit qu'un « + » : sans lui dans le texte, elle ne peut pas convenir, on ne la construit pas.)
const withSharedToDoVerb = (text: string): string => (text.includes('+') ? text.replace(SHARED_TO_DO_VERB(), '$1 à $3 + $2 à $3') : text);
/**
 * « en techno jai un dessin a finir et en arts plastiques une affiche a faire » : « et en arts plastiques » (ou « , en arts plastiques ») ouvre le travail d'une autre matière. Il passe à la ligne, avec sa matière
 * comme en-tête (« arts plastiques : une affiche a faire »), sans quoi les deux travaux restaient fondus en une étape. (« …a 12 en maths et en français elle a 14 » n'est pas touché :
 * il faut un nom de travail derrière la matière.)
 */
const SUBJECT_SWITCH = new RegExp(
  `(?<=[\\p{L}\\d)])(?:[^\\S\\n]*,|[^\\S\\n]+et)[^\\S\\n]+en[^\\S\\n]+((?:${SUBJECT_ABBREVIATION_SOURCE})(?:[^\\S\\n]+plastiques)?)(?=[^\\S\\n]+(?:(?:un|une|le|la|les|des|l['’])[^\\S\\n]*)?(?:${HOMEWORK_ENTRY_NOUNS})(?![\\p{L}]))`,
  'giu'
);
// « lundi : ex 12 p 85. mardi : lis le texte » : un jour et son « : » ouvrent une ligne, comme dans un tableau (la référence qui précède n'est plus l'en-tête de ce qui suit).
const DAY_SWITCH = /(?<=[.;!?])[^\S\n]+(?=(?:lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)[^\S\n]*:)/giu;
const withSubjectSwitch = (text: string): string => text.replace(SUBJECT_SWITCH, '\n$1 :').replace(DAY_SWITCH, '\n');
/**
 * « ex 12 p 85 + lire le chapitre 3 », « exercices 3 et 4 page 56 ; leçon 4 à apprendre », « ex 12 p 85 et rédaction 15 lignes » : une référence d'exercice seule devant « + », « ; », « et », « puis »
 * ou une flèche est un travail (« Fais l'exercice 12 p 85 »). Sans cela elle passait pour l'en-tête de ce qui la suit (« Exercice 12 p 85⏎Calcule… ») et disparaissait. Derrière une simple virgule
 * elle reste un en-tête (« Exercice 12 p 85, calcule le périmètre »).
 */
const INLINE_REFERENCE = new RegExp(
  '(?<=(?:^|[.;:!?]\\s+|\\n\\s*|\\s(?:-+>|=+>|→|[+&/–—-])\\s+|\\s(?:et|puis|enfin|ensuite)\\s+|[,;]\\s*))([^.;:!?\\n+&]{3,80}?)(\\s*(?:\\+|&|;|,\\s*(?:puis|et|enfin|ensuite)|,|\\s(?:et|puis|enfin|ensuite)|\\s[–—-]|\\s\\/|-+>|=+>|→)\\s+)(?=(\\p{L}[^\\n]{0,100}))',
  'giu'
);
/** « l'exercice cinq », « le problème quatre » : la référence dont le numéro est dit en lettres. */
const SPOKEN_REFERENCE_AT_START = new RegExp(`^(?:(?:le|la|les|l['’]\\s*|un|une|mon|ma|mes)\\s*)?(?:ex|exos?|exercices?|probl[èe]mes?|questions?|fiches?|activit[ée]s?)\\.?\\s*(?:n°\\s*)?${NUMBER_WORD}`, 'iu');
const withInlineReferences = (text: string): string =>
  text.replace(INLINE_REFERENCE, (match: string, rawCandidate: string, connector: string, follow: string) => {
    // (La puce ou le numéro qui précède la référence — « - Fiche 3 ; workbook p 14 ex 2 » — ne l'empêche pas d'être lue.)
    const candidate = rawCandidate.replace(/^[^\S\n]+/u, '').replace(/^[-–—•*▪◦‣][^\S\n]+|^[1-9][.)][^\S\n]+/u, '');
    // (« exercices deux et trois page douze » : tant que la suite est encore un numéro ou une page, la référence n'est pas finie.)
    const spokenReference = SPOKEN_REFERENCE_AT_START.test(candidate) && !new RegExp(`^(?:\\d|${NUMBER_WORD}|pages?(?![\\p{L}])|pp?\\.?\\s*\\d)`, 'iu').test(follow);
    if (!REFERENCE_WITH_BOOK_AT_START.test(candidate) && !spokenReference && !new RegExp(`^(?:[\\p{L}.-]{2,14}\\s+){1,4}${REFERENCE_HEAD}`, 'iu').test(candidate)) return match;
    // Une simple virgule ou un tiret garde le sens d'un en-tête (« Exercice 12 p 85, calcule… », « Exercice 5 page 211 – Reproduis… ») sauf devant un autre travail du cahier de textes.
    const plainComma = /^\s*(?:,|[–—-])\s+$/u.test(connector);
    if (plainComma && !(HOMEWORK_ENTRY.test(follow) || NOMINAL_WORK.test(follow) || REFERENCE_WITH_BOOK_AT_START.test(follow) || HOMEWORK_VERB_START.test(follow))) return match;
    const instruction = referenceOnlyInstruction(candidate);
    return instruction ? `${instruction}. ` : match;
  });
/** « exercices 10 a 14 », « pages 20 a 25 » : sans accent, le « à » d'une suite de numéros se lit comme le verbe « a » (« dm n°3 (exos 1 a 4) a rendre » perdait son travail). */
const DIGIT_RANGE_WITHOUT_ACCENT = /(?<=\d)([^\S\n]+)a(?=[^\S\n]+\d)/gu;
/** « ex 12 p 85 de maths » : la matière dite derrière la référence ne change pas le travail (elle sert à repérer la couleur, lue sur le texte d'origine). */
const SUBJECT_TAG_AFTER_REFERENCE = new RegExp(
  `(?<=(?<![\\p{L}\\d])(?:exercices?|exos?|ex|probl[èe]mes?|activit[ée]s?|fiches?)\\.?\\s*(?:n°\\s*)?\\d+[a-d]?(?:\\s*(?:,|et|à)\\s*\\d+)*(?:\\s*(?:pp?\\.?|pages?)\\s*\\d+)?)[^\\S\\n]+(?:de|d['’])\\s*(?:maths?|math[ée]matiques|fran[çc]ais|anglais|histoire|g[ée]o\\p{L}*|svt|sciences?|techno\\p{L}*|physique|musique|eps|arts?)(?![\\p{L}])`,
  'giu'
);
/**
 * « c est de lire », « fiche d exercices », « que tu fasses l exercice », « madame laurent m a dit de lire » : un parent qui tape vite, sans accents ni ponctuation, perd
 * aussi les apostrophes, et chaque expression du découpage attend « c'est », « d'exercices », « l'exercice » (« c est de lire … et de répondre » restait en une seule étape,
 * « fiche d exercices de maths » disparaissait). Seules les élisions sans équivoque sont remises : une lettre minuscule seule devant un mot qui commence par une voyelle,
 * jamais après un nombre ou un signe (« 12 m et 8 m », « 5 s »), jamais devant « et », « ou », « est » ou un petit mot anglais (« option d is correct »).
 */
const MISSING_APOSTROPHE = /(?<![\p{L}\p{N}'’/\-])(\p{L}*[qQ]u|[cdjlmnst])[^\S\n]+(?=(\p{L}{2,}))/gu;
const VOWEL_START = /^[aeiouyàâäéèêëîïôöùûüœh]/u;
const SMALL_WORD_NOT_ELIDED = /^(?:et|ou|a|à|y|is|are|and|or|in|at|of|if|it|as|an|all|any|also|up|each|us)$/u;
const AFTER_A_NUMBER_OR_SIGN = /[\p{N})\]°%\p{Lu}][^\S\n]*$/u;
/**
 * Les apostrophes ne sont remises que pour DÉCOUPER : les consignes montrées à l'enfant gardent le texte tel qu'il est écrit (`undo` remet l'espace d'origine dans les
 * morceaux rendus : « Fais 2 exos d anglais » reste « d anglais »). Un mot déjà écrit avec son apostrophe ailleurs dans le texte n'est pas défait.
 */
export function withRestoredApostrophes(text: string): { text: string; undo: (shown: string) => string } {
  const restored = new Map<string, [string, string]>();
  const noUndo = (shown: string): string => shown;
  if (!/(?:^|[^\p{L}\p{N}'’])(?:\p{L}*[qQ]u|[cdjlmnst])[^\S\n]+\p{L}/u.test(text)) return { text, undo: noUndo };
  const withApostrophes = text.replace(MISSING_APOSTROPHE, (match: string, letter: string, next: string, offset: number, whole: string) => {
    const keep = (): string => {
      restored.set(`${letter.toLowerCase()}|${next.toLowerCase()}`, [letter, next]);
      return `${letter}'`;
    };
    if (!VOWEL_START.test(next)) return match;
    if (/[qQ]u$/u.test(letter)) return keep();
    if (AFTER_A_NUMBER_OR_SIGN.test(whole.slice(Math.max(0, offset - 12), offset))) return match;
    if (letter === 'c') return /^(?:est|était|etait|étaient|etaient)$/u.test(next) ? keep() : match;
    if (letter === 'm' || letter === 't') return /^(?:a|as|avait|ont)$/u.test(next) ? keep() : match;
    if (letter === 'n' && next === 'a') return keep();
    if (letter === 'j') return /^(?:et|ou)$/u.test(next) ? match : keep();
    // « ce n est pas », « il s est trompé » s'élident devant « est » ; « la droite d est parallèle » (le point d) ne s'élide pas.
    if (letter === 'n' || letter === 's') return next === 'est' || !SMALL_WORD_NOT_ELIDED.test(next) ? keep() : match;
    return SMALL_WORD_NOT_ELIDED.test(next) || next === 'est' ? match : keep();
  });
  if (restored.size === 0) return { text, undo: noUndo };
  const undoable = [...restored.values()].filter(([letter, next]) => !new RegExp(`(?<![\\p{L}\\p{N}])${letter}['’]${next}(?![\\p{L}])`, 'iu').test(text));
  return {
    text: withApostrophes,
    undo: (shown: string): string =>
      undoable.reduce((acc, [letter, next]) => acc.replace(new RegExp(`(?<![\\p{L}\\p{N}'’])(${letter})'(${next})(?![\\p{L}])`, 'giu'), '$1 $2'), shown),
  };
}
/** « dapprendre », « dapporter » : le « d' » de « il a dit d'apprendre » collé à son verbe. */
const GLUED_D_VERB =
  /(?<![\p{L}\d])d(?=(?:apprendre|apporter|ajouter|expliquer|observer|organiser|utiliser|imprimer|identifier|inventer|imaginer|envoyer|effectuer|entourer|encadrer|essayer)(?![\p{L}]))/giu;
function withChildSpelling(text: string): string {
  return CHILD_SPELLING.reduce(
    (acc, [pattern, correct]) => acc.replace(pattern, correct),
    text.replace(GLUED_ELISION, "$1'").replace(GLUED_D_VERB, "d'").replace(DIGIT_RANGE_WITHOUT_ACCENT, '$1à').replace(SUBJECT_TAG_AFTER_REFERENCE, '')
  );
}

/**
 * Le texte tel que le découpage le lit : sans les points d'abréviation (« p. 52 », « Ex. 4 »), qui ne finissent aucune phrase, sans les suites
 * d'espaces ni les tabulations d'une mise en page collée (le retour à la ligne est gardé), sans les en-têtes du cahier de textes. Il part d'un texte
 * déjà remis en état par `recomposePastedHomework`.
 * (Les espaces en trop partent avant tout le reste : une suite de milliers d'espaces ralentit les expressions qui suivent.)
 */
/** « Mercredi : rien. », « Techno : rien. » au milieu d'une phrase (une semaine tapée sur une seule ligne) : ce n'est pas du travail. */
const NOTHING_TO_DO_SENTENCE = /(?<=^|[.!?;][^\S\n]{1,4})[\p{L}'’ -]{2,30}[^\S\n]*:[^\S\n]*(?:rien|ras|n[ée]ant|aucun(?:e)?(?:[^\S\n]+devoirs?)?|pas[^\S\n]+de[^\S\n]+(?:devoirs?|travail))[^\S\n]*(?:[.!;]|$)[^\S\n]*/giu;
/**
 * « mercredi pas de devoirs, jeudi poésie à réciter et fiche de lecture à compléter », « mercredi rien, jeudi leçon 3 à apprendre » : un parent qui tape la semaine d'une traite dit qu'un jour est vide
 * avant de donner le travail du suivant. Le jour vide, devant lui, se lisait comme le début d'une phrase sans verbe : le travail du jour d'après tombait avec elle (une seule étape « Identifie »,
 * zéro consigne annoncée, ou la leçon perdue). Si rien d'autre ne reste, le texte est gardé tel quel.
 */
const NOTHING_FOR_A_DAY = new RegExp(
  String.raw`(?<=^|[.!?;\n][^\S\n]{0,4})(?:pour[^\S\n]+)?(?:lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)(?:[^\S\n]+(?:soir|matin))?[^\S\n]*[:,–—-]?[^\S\n]*(?:pas[^\S\n]+de[^\S\n]+(?:nouveau[^\S\n]+)?(?:devoirs?|travail|travaux)|rien(?:[^\S\n]+[àa][^\S\n]+(?:faire|rendre))?|aucun(?:e)?[^\S\n]+(?:devoirs?|travail)|ras|n[ée]ant)[^\S\n]*(?:[,;.]|(?=\n)|$)[^\S\n]*` +
    String.raw`|(?<=^|[.!?;\n][^\S\n]{0,4})(?:pas[^\S\n]+de[^\S\n]+(?:devoirs?|travail)|rien)[^\S\n]+pour[^\S\n]+(?:lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)[^\S\n]*(?:[,;.]|(?=\n)|$)[^\S\n]*`,
  'giu'
);
const withoutEmptyDays = (text: string): string => {
  const kept = text.replace(NOTHING_FOR_A_DAY, '');
  return /\S/u.test(kept) ? kept : text;
};
/**
 * « jai pas compris le devoir de maths cest les ex 3 et 4 de la page 101 », « le devoir de maths c'est l'exercice 5 p 12 » : l'enfant (ou le parent) annonce son devoir avant de le dire. L'annonce
 * n'est pas un travail ; restée en tête, elle faisait de toute la phrase un récit sans verbe de consigne (« Identifie », zéro consigne, exercices non reconnus).
 */
const DEVOIR_LEAD_IN =
  /(^|[.!?][^\S\n]+|\n)[^\S\n]*(?:(?:j['’]ai|je[^\S\n]+n['’]ai)[^\S\n]+(?:pas|rien)[^\S\n]+compris[^\S\n]+|je[^\S\n]+(?:ne[^\S\n]+)?comprends[^\S\n]+pas[^\S\n]+)?(?:le|mon|ce|notre)[^\S\n]+(?:devoir|travail|dm)(?:[^\S\n]+(?:de|d['’])[^\S\n]*\p{L}+)?[^\S\n]*,?[^\S\n]*c['’]est[^\S\n]+(?!d(?:e|['’])\s*\p{L})(?=\S)/giu;
/**
 * « j ai oublie mon cahier mais je crois que cest les exos 3 et 4 de la page 25 », « il me semble que c'est l'exercice 12 page 85 », « normalement c'est la leçon 4 à apprendre » : l'enfant hésite avant de dire son
 * devoir. L'hésitation n'est pas un travail ; restée en tête, elle faisait de la phrase un récit sans verbe de consigne (zéro consigne annoncée, « Identifie », exercices non reconnus).
 */
const HEDGED_C_EST =
  /(^|[.!?][^\S\n]+|\n|(?<=\S)[^\S\n]+(?:mais|et|donc|alors)[^\S\n]+)(?:je[^\S\n]+(?:crois|pense|suppose|dirais)(?:[^\S\n]+bien)?|il[^\S\n]+me[^\S\n]+semble|je[^\S\n]+(?:ne[^\S\n]+)?sais[^\S\n]+(?:plus|pas)|normalement|en[^\S\n]+principe|d['’]apr[èe]s[^\S\n]+moi)(?:[^\S\n]+que)?[^\S\n]*,?[^\S\n]*(?:mais[^\S\n]+)?c['’]est(?:[^\S\n]+peut[- ]?[êe]tre)?[^\S\n]+(?!d(?:e|['’])[^\S\n]*\p{L})(?=\S)/giu;
const withoutDevoirLeadIn = (text: string): string => {
  const kept = text
    .replace(DEVOIR_LEAD_IN, '$1')
    .replace(HEDGED_C_EST, (_match: string, before: string) => (/^[^\S\n]*(?:mais|et|donc|alors)[^\S\n]*$/iu.test(before) ? '. ' : before));
  return /\S/u.test(kept) ? kept : text;
};
/**
 * « 4 Écris en chiffres : trois cent douze. ⏎ 5 Range du plus petit au plus grand : 405 ; 450 », « 12 Trace un carré de 4 cm de côté. » : les manuels numérotent leurs exercices sans point.
 * Collé tel quel, le numéro cachait le verbe en tête de ligne (une seule étape « Identifie », zéro consigne, des exercices fondus) et se lisait comme une donnée. Devant un verbe de
 * consigne, au début d'une ligne, il part (le retour à la ligne devant un verbe de consigne ouvre déjà l'étape suivante ; les numéros à deux chiffres ne sont pas des marqueurs de liste).
 */
const MANUAL_EXERCISE_NUMBER_START = '^([^\\S\\n]*)(?:\\d{1,2}|\\d{2}[.)])(?:[^\\S\\n]*[★☆✪✦•●○◆▪*]+)?[^\\S\\n]+';
const MANUAL_EXERCISE_NUMBER_QUESTION_WORDS = "o[ùu]|qui|que|qu['’]|quel(?:le)?s?|quand|comment|pourquoi|combien|est-ce|lequel|laquelle|lesquel(?:le)?s";
/** L'expression d'origine (elle recopiait les deux listes de verbes), construite à la demande : la référence de `devoir-decoupage-identique.test.ts`. */
export const manualExerciseNumberReference = lazily(
  () =>
    new RegExp(
      `${MANUAL_EXERCISE_NUMBER_START}(?=(?:${ACTION_VERB_SOURCE}|${CLAUSE_START_VERB_SOURCE}|${MANUAL_EXERCISE_NUMBER_QUESTION_WORDS})(?![\\p{L}]))`,
      'gimu'
    )
);
// Le numéro, ses étoiles et les blancs qui suivent n'ont qu'une fin possible (le mot derrière commence par une lettre) : le préfixe court, puis le verbe lu à cet endroit.
const MANUAL_EXERCISE_NUMBER = lazily(() => new RegExp(`${MANUAL_EXERCISE_NUMBER_START}(?=\\p{L})`, 'gimu'));
const MANUAL_EXERCISE_NUMBER_QUESTION_WORDS_AT = lazily(() => new RegExp(`(?:${MANUAL_EXERCISE_NUMBER_QUESTION_WORDS})(?![\\p{L}])`, 'iuy'));
/** `replace(expression d'origine, '$1')` : le numéro d'exercice d'un manuel part devant un verbe de consigne ou un mot de question. */
export const withoutManualNumbers = (text: string): string =>
  text.replace(MANUAL_EXERCISE_NUMBER(), (match: string, indent: string, offset: number, whole: string) => {
    const word = offset + match.length;
    return consigneVerbAt(whole, word) || stickyTestAt(MANUAL_EXERCISE_NUMBER_QUESTION_WORDS_AT(), whole, word) ? indent : match;
  });
// (« Exercice 12 ★ Trace… » : les étoiles de difficulté derrière un numéro ne sont pas du travail.)
const DIFFICULTY_STARS = /(\d)[^\S\n]*[★☆✪✦]+(?=[^\S\n]|$)/gmu;
/**
 * « Je résous un problème⏎3 Léa mange 1/4 d'une pizza et Max 2/8. Qui en mange le plus ? » : le numéro d'un énoncé de problème (il n'a pas de verbe de consigne en tête) devant une phrase qui commence par un prénom
 * ou un nom propre. Il n'est pas une donnée. Ni un mois (« 12 Octobre 2026 »), ni une phrase courte : cinq mots au moins, et elle finit par un point ou un point d'interrogation.
 */
const NUMBER_BEFORE_A_STORY = /^([^\S\n]*)\d{1,2}[^\S\n]+(?=(?!(?:Janvier|Février|Mars|Avril|Mai|Juin|Juillet|Août|Septembre|Octobre|Novembre|Décembre)(?![\p{L}]))\p{Lu}\p{Ll}+(?:[^\S\n]+[\p{L}\d'’,/-]+){4,}[^\n]*[.?!]$)/gmu;
export const withManualExerciseNumbers = (text: string): string =>
  withoutManualNumbers(text.replace(DIFFICULTY_STARS, '$1')).replace(NUMBER_BEFORE_A_STORY, '$1');
/**
 * « exposé vendredi sur les volcans prévoir une affiche et s'entraîner à l'oral », « contrôle vendredi sur les fractions réviser la leçon 4 », « sortie jeudi au musée apporter 8 euros » : un parent
 * qui tape vite n'écrit ni point ni virgule. Un jour, quelques mots de complément, puis un verbe du cahier de textes à l'infinitif : le verbe ouvre le travail (ce qui précède reste l'information).
 * Le mot qui précède le verbe ne doit pas le gouverner (« pour apprendre », « veut finir », « à réviser » ne coupent pas).
 */
const DAY_THEN_TASK = new RegExp(
  String.raw`((?:lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|demain|ce[^\S\n]+soir)(?:[^\S\n]+[\p{L}\d'’-]+){1,8}?)[^\S\n]+(?=(?:${TO_DO_INFINITIVES})(?![\p{L}]))`,
  'giu'
);
const NOT_BEFORE_A_TASK = new Set(
  ("pour de d du des à a au aux sans avant après apres afin par en qui que qu ne pas plus jamais déjà deja tout tous toute toutes y lui leur me te se s l le la les vous tu il elle on nous je j ils elles " +
    'doit dois doivent devons devez peut peux peuvent veut veux veulent vais va vas vont allons allez faut fallait faudra sait sais savent aime aiment aimer préfère adore déteste essaie essayer oublie commence ' +
    'continue finit pense espère compte laisse vient viens fait fais font demande dit et ou puis mais donc alors ensuite aussi encore bien ni si quand comme où dont sur dans avec chez entre vers sous').split(' ')
);
const withTaskAfterDayPhrase = (text: string): string =>
  text.replace(DAY_THEN_TASK, (match: string, head: string) => {
    const words = head.trim().split(/\s+/u).map((word) => word.toLowerCase().replace(/['’]$/u, ''));
    return words.slice(1).some((word) => NOT_BEFORE_A_TASK.has(word) && /^(?:doit|dois|doivent|peut|veut|va|vont|faut|aime|vais|vas)$/u.test(word)) || NOT_BEFORE_A_TASK.has(words[words.length - 1])
      ? match
      : `${head}. `;
  });
/** « faites signer le carnet », « vous ferez signer le carnet », « vous la ferez signer par vos parents » : « faire signer », « faire lire »… sont un seul verbe (« Faites » seul n'est pas une consigne). */
const CAUSATIVE_FAIRE = /(?<![\p{L}])(?:(?:vous|tu)[^\S\n]+)?(?:(le|la|les|l['’])[^\S\n]*)?(?:faites|ferez|feras|fais)[^\S\n]+(?=(?:signer|parapher|tamponner|valider|v[ée]rifier|corriger|relire|lire|r[ée]citer|[ée]couter)(?![\p{L}]))/giu;
const withCausativeFaire = (text: string): string => text.replace(CAUSATIVE_FAIRE, (_match: string, clitic?: string) => (clitic ? `${clitic}${/['’]$/u.test(clitic) ? '' : ' '}faire ` : 'faire '));
/**
 * « mardi: eps (prevoir short et baskets), jeudi: musique (flute) » : derrière une matière, un verbe à l'infinitif entre parenthèses est la consigne (les parenthèses, lues comme une remarque,
 * cachaient le verbe : une étape « Identifie », zéro consigne).
 */
const SUBJECT_THEN_PARENTHESIZED_TASK = new RegExp(`(^|[\\n,;:.]\\s*|\\s)((?:${SUBJECT_ABBREVIATION_SOURCE})[^\\S\\n]*)\\([^\\S\\n]*((?:${TO_DO_INFINITIVES})(?![\\p{L}])[^()\\n]{1,60})\\)`, 'giu');
const withSubjectParenthesizedTask = (text: string): string => text.replace(SUBJECT_THEN_PARENTHESIZED_TASK, '$1$2: $3');
/**
 * « Travail sur le texte p.34 : lire, souligner les verbes, répondre aux questions 1 à 3 » : l'objet du travail est dans l'étiquette. Retirée avec son deux-points, elle laissait « Lire »
 * sans dire quoi lire. Le premier verbe reprend l'objet : « lire le texte p.34, souligner les verbes… ».
 */
const LABEL_WITH_THE_OBJECT =
  /(^|\n|[.;][^\S\n]+)(?:travail|devoirs?|exercices?|activit[ée]s?)[^\S\n]+(?:sur|autour[^\S\n]+(?:du|de[^\S\n]+la|de[^\S\n]+l['’])|[àa][^\S\n]+partir[^\S\n]+(?:du|de[^\S\n]+la|de[^\S\n]+l['’]))[^\S\n]+((?:le|la|les|l['’]|un|une|du|des)[^\S\n]*(?:[^:\n;.]|\.(?=\S)){2,40}?)[^\S\n]*:[^\S\n]*(\p{L}{2,}(?:er|ir|re))(?=[^\S\n]*(?:,|[^\S\n]+et[^\S\n]|[^\S\n]+puis[^\S\n]))/giu;
/** « Personnage | Qualité | .................... » : la ligne à remplir d'une fiche est la place de la réponse, pas une suite de points à lire (une seule suite de trois points ; « ___ » reste tel quel). */
const withShortBlanks = (text: string): string => text.replace(/\.{4,}/gu, '...').replace(/…{2,}/gu, '…');
const withLabelObject = (text: string): string => text.replace(LABEL_WITH_THE_OBJECT, (_match: string, lead: string, object: string, verb: string) => `${lead}${verb} ${object.trim()}`);
/**
 * « page 91 numéro 14 », « exercice page 91 n°14 », « problème de maths page 91 numéro 14 », « problème numéro 14 page 91 », « le numéro 14 page 91 » : on dit le numéro de l'exercice avec
 * « numéro », ou on le met derrière la page. La référence que les règles lisent partout est « exercice 14 page 91 » : sans elle, la phrase passait pour une introduction (zéro consigne annoncée,
 * « Identifie » pour toute étape, la page perdue ou le travail suivant fondu dedans) et le « 14 » était surligné comme une donnée.
 */
const EXERCISE_NOUN = 'exercices?|exos?|ex|probl[èe]mes?|questions?|activit[ée]s?';
const EXERCISE_NUMBERS = '\\d{1,3}(?:\\s*(?:,|et|à)\\s*(?:n°\\s*)?\\d{1,3})*';
const EXERCISE_DESCRIPTOR = "(?:\\s+(?:de|d['’]|du)\\s*[\\p{L}'’ -]{1,30}?)?";
const LABEL_PAGE_NUMBER_WORD = new RegExp(
  `(?<![\\p{L}\\d])(${EXERCISE_NOUN})\\.?(${EXERCISE_DESCRIPTOR})\\s+(pp?\\.?|pages?)\\s*(\\d{1,3})\\s*[,:]?\\s*(num[ée]ros?|n°)\\s*(${EXERCISE_NUMBERS})(?![\\p{L}\\d])`,
  'giu'
);
const PAGE_NUMBER_WORD = new RegExp(`(?<![\\p{L}\\d])(pp?\\.?|pages?)\\s*(\\d{1,3})\\s*[,:]?\\s*(?:num[ée]ros?|n°)\\s*(${EXERCISE_NUMBERS})(?![\\p{L}\\d])`, 'giu');
const AFTER_AN_EXERCISE_LABEL = new RegExp(`(?:${EXERCISE_NOUN})\\.?${EXERCISE_DESCRIPTOR}\\s*(?:n°\\s*)?(?:\\d[\\d\\s,.età-]*)?$`, 'iu');
const LABEL_NUMBER_WORD = new RegExp(`(?<![\\p{L}\\d])(${EXERCISE_NOUN})\\.?(${EXERCISE_DESCRIPTOR})\\s+num[ée]ros?\\s*(?=\\d)`, 'giu');
const NUMBER_WORD_PAGE = new RegExp(`(?<![\\p{L}\\d])(?:(?:le|les|l['’])\\s*)?num[ée]ros?\\s*(${EXERCISE_NUMBERS})\\s*,?\\s*(pp?\\.?|pages?)\\s*(\\d{1,3})(?![\\p{L}\\d])`, 'giu');
function withExerciseNumberWord(text: string): string {
  if (!/num[ée]ro|n°/iu.test(text)) return text;
  const isList = (numbers: string): boolean => /[^\d\s]/u.test(numbers);
  const bare = (numbers: string): string => numbers.replace(/n°\s*/giu, '');
  const reference = (numbers: string): string => (isList(numbers) ? 'les exercices' : 'l’exercice');
  // (« problème de maths page 91 numéro 14 » : la matière dite devant la page ne change pas le travail — elle sert à repérer la couleur, lue sur le texte d'origine ; une autre précision, « de logique », reste.)
  const keptDescriptor = (descriptor: string): string => (new RegExp(`^\\s+(?:de|d['’]|du)\\s*(?:${SUBJECT_ABBREVIATION_SOURCE}|math[ée]matiques|fran[çc]ais|anglais|histoire|g[ée]ographie|sciences?|technologie|physique|musique|arts?)\\s*$`, 'iu').test(descriptor) ? '' : descriptor);
  return text
    .replace(LABEL_PAGE_NUMBER_WORD, (match: string, label: string, descriptor: string, pageWord: string, page: string, marker: string, numbers: string) =>
      // (« exercice du livre p. 80 n°2 » : avec un « n° », le livre dit devant la page reste en place.)
      /^n°/iu.test(marker) && descriptor.trim() !== ''
        ? match
        : `${isList(numbers) && !/s$|^ex$/iu.test(label) ? `${label}s` : label}${keptDescriptor(descriptor)} ${keptDescriptor(descriptor) ? 'n°' : ''}${bare(numbers)} ${pageWord} ${page}`
    )
    .replace(PAGE_NUMBER_WORD, (match: string, pageWord: string, page: string, numbers: string, offset: number, whole: string) =>
      // (Derrière un exercice et sa page — « Exercice 5 p.120 n°3, 4 et 5 » — le « n° » donne les questions de l'exercice, pas son numéro.)
      AFTER_AN_EXERCISE_LABEL.test(whole.slice(Math.max(0, offset - 90), offset)) ? match : `${reference(numbers)} ${bare(numbers)} ${pageWord} ${page}`
    )
    .replace(LABEL_NUMBER_WORD, (_match: string, label: string, descriptor: string) => `${label}${keptDescriptor(descriptor)} ${keptDescriptor(descriptor) ? 'n°' : ''}`)
    .replace(NUMBER_WORD_PAGE, (_match: string, numbers: string, pageWord: string, page: string) => `${reference(numbers)} ${bare(numbers)} ${pageWord} ${page}`);
}
function prepareStatementTextUncached(cleanText: string): string {
  return breakFlatDashNumbering(withBareByHeart(withoutToDoLabels(withInlineReferences(withoutPossessionLead(withoutHeaders(withManualExerciseNumbers(withoutDocumentFrame(withoutPagination(withExerciseNumberWord(withoutAbbreviationDots(withTabsAsBreaks(withSharedToDoVerb(withSubjectSwitch(withExcludedItemsInText(withoutEmptyDays(withTaskAfterDayPhrase(withSubjectParenthesizedTask(withCausativeFaire(withoutDevoirLeadIn(withLabelObject(withChildSpelling(withShortBlanks(withoutBlankLineRuns(cleanText))))))))))))).replace(NOTHING_TO_DO_SENTENCE, '')).replace(/[^\S\n]{2,}|[\t\r\f\v]/gu, ' ')))))))))))
    .replace(REFERENCE_THEN_HOMEWORK, '$1\n')
    // « rec-⏎tangle » : un mot coupé en fin de ligne par une photo ou un PDF est recollé.
    .replace(/(\p{L})-[^\S\n]*\n[^\S\n]*(\p{Ll})/gu, '$1$2');
}

/**
 * Un devoir est lu deux fois de suite dans un même appel : l'indice de charge (`countStatementInstructions`) compte ses consignes, puis le découpeur relit le même texte préparé pour
 * en faire des étapes. `prepareStatementText` et `seedStepsFromStatement` ne dépendent que de leur argument (ni horloge, ni tirage, ni expression qui garde un état d'un appel à l'autre) :
 * les dernières réponses sont gardées et la seconde lecture ne refait pas le travail — ni ne paie la compilation native que la première a déclenchée dans chaque expression.
 * Chaque réponse rendue est une copie : un appelant qui modifie ses étapes ne change pas la suivante.
 */
const RECENT_READINGS_KEPT = 4;
const LARGEST_READING_KEPT = 400_000;
function rememberRecentReadings<Reading>(read: (text: string) => Reading, copy: (reading: Reading) => Reading): (text: string) => Reading {
  const recent: Array<{ text: string; reading: Reading }> = [];
  return (text) => {
    const known = recent.find((entry) => entry.text === text);
    if (known !== undefined) return copy(known.reading);
    const reading = read(text);
    if (text.length <= LARGEST_READING_KEPT) {
      recent.push({ text, reading: copy(reading) });
      if (recent.length > RECENT_READINGS_KEPT) recent.shift();
    }
    return reading;
  };
}
/** L'énoncé préparé pour le découpage (étiquettes, en-têtes, numéros de manuel, références retirés ou réécrits). */
export const prepareStatementText = rememberRecentReadings(prepareStatementTextUncached, (text) => text);
/** Découpe l'énoncé en consignes, chacune avec le contexte (phrases d'introduction) qui la précède. */
export const seedStepsFromStatement = rememberRecentReadings(seedStepsFromStatementUncached, (seeds) => seeds.map((seed) => ({ ...seed })));

/**
 * Le nombre de consignes d'un énoncé, tel que le découpeur de devoirs les voit : l'aperçu du parent (« Consignes repérées ») annonce ce que
 * l'enfant trouvera, sans plafond de cinq étapes (les consignes au-delà de la cinquième s'ajoutent à la dernière étape).
 */
export function countStatementInstructions(statementAsPasted: string): number {
  const apostrophes = withRestoredApostrophes(recomposePastedHomework(statementAsPasted).trim());
  return seedStepsFromStatement(prepareStatementText(apostrophes.text)).length;
}
