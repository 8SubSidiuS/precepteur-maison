/**
 * L'échéance écrite dans un devoir collé : « Pour le 14/11 », « À rendre pour le vendredi 23 octobre 2026 », « pour jeudi », « pour demain ».
 * Le découpage retire ces lignes d'en-tête : sans cette lecture, la date n'était plus nulle part et l'enfant ne savait pas pour quand.
 *
 * Prudent par construction, parce qu'une date fausse trompe plus qu'une date absente :
 * - la date doit suivre un mot d'échéance (« pour », « avant », « d'ici », « à rendre ») ; « Donné le 14/10 », « Séance du 12/10 »,
 *   « Contrôle mardi » et « pour le contrôle de jeudi » (le jour du contrôle, pas celui du devoir) n'en sont pas ;
 * - elle doit être dans un en-tête ou une consigne de travail (« Apprendre… pour jeudi »), pas dans le récit d'un problème (« Il doit livrer
 *   120 colis pour le 24/12 », « Léa met 3 € de côté pour samedi ») ;
 * - une date passée, à plus de six mois, ou deux échéances différentes dans le même texte (plusieurs devoirs collés) ne donnent rien.
 */

import { addDaysToIsoDay, daysBetweenIsoDays, isIsoDay } from '../daily-life/day-clock';
import { maskAbbreviationDots, unmaskDots } from './abbreviation-dots';
import { withoutLabels } from './statement-seeds';

/** Au-delà, une date sans année est celle d'un devoir déjà passé (« Pour le 05/10 » collé en novembre), pas d'octobre prochain. */
const MAX_DAYS_AHEAD = 180;

const WEEKDAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const MONTHS: Array<[RegExp, number]> = [
  [/^janv/iu, 1],
  [/^f[ée]v/iu, 2],
  [/^mars/iu, 3],
  [/^avr/iu, 4],
  [/^mai/iu, 5],
  [/^juin/iu, 6],
  [/^juil/iu, 7],
  [/^ao[ûu]/iu, 8],
  [/^sept/iu, 9],
  [/^oct/iu, 10],
  [/^nov/iu, 11],
  [/^d[ée]c/iu, 12],
];
const WEEKDAY_SOURCE = WEEKDAYS.join('|');
const MONTH_SOURCE =
  'janvier|janv\\.?|f[ée]vrier|f[ée]vr\\.?|mars|avril|avr\\.?|mai|juin|juillet|juil\\.?|ao[ûu]t|septembre|sept\\.?|octobre|oct\\.?|novembre|nov\\.?|d[ée]cembre|d[ée]c\\.?';

/** Un jour du mois dicté en toutes lettres : « vingt-deux octobre », « premier décembre ». */
const SPELLED_DAY_SOURCE =
  'trente(?:[- ]et[- ]un)?|vingt(?:[- ]et[- ]un|[- ](?:deux|trois|quatre|cinq|six|sept|huit|neuf))?|dix[- ](?:sept|huit|neuf)|seize|quinze|quatorze|treize|douze|onze|dix|neuf|huit|sept|six|cinq|quatre|trois|deux|premier|un';
const SPELLED_UNITS = ['', 'un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf', 'dix', 'onze', 'douze', 'treize', 'quatorze', 'quinze', 'seize'];
function spelledDay(words: string): number {
  const text = words.toLowerCase().replace(/[- ]+/gu, ' ');
  if (text === 'premier') return 1;
  if (text.startsWith('trente')) return text === 'trente' ? 30 : 31;
  if (text.startsWith('vingt')) return text === 'vingt' ? 20 : text.endsWith('et un') ? 21 : 20 + SPELLED_UNITS.indexOf(text.split(' ').pop() ?? '');
  if (text.startsWith('dix ')) return 10 + SPELLED_UNITS.indexOf(text.split(' ').pop() ?? '');
  return SPELLED_UNITS.indexOf(text);
}

/** Les travaux qu'on rend ou qu'on présente un jour dit : « à rendre vendredi », « à présenter lundi 24/11 » (sans « pour »). */
const HAND_IN = "[àa]\\s+(?:rendre|pr[ée]senter|remettre|d[ée]poser|rapporter|finir|terminer)";
/**
 * Un mot d'échéance, puis ce qui le suit : « le », « : », un jour de la semaine, une date en chiffres (« 14/11 », « 14/11/2026 ») ou en
 * lettres (« 23 octobre 2026 », « vingt-deux octobre »), ou « demain ». Groupes : 1 mot d'échéance, 2 « le » ou « : », 3 jour de la
 * semaine, 4-6 date en chiffres, 7-9 date au mois écrit, 10-11 date dictée, 12 « demain » ou « après-demain ».
 */
const DUE_EXPRESSION = new RegExp(
  `(?<![\\p{L}])(pour|pr|avant|d['’]ici|jusqu['’]\\s?[àa]|jusqu['’]\\s?au|au\\s+plus\\s+tard|${HAND_IN})` +
    `\\s*((?:(?:le|au)\\s+|:\\s*)+)?` +
    `(?:(${WEEKDAY_SOURCE})(?![\\p{L}])\\s*)?` +
    `(?:(\\d{1,2})(?:er)?\\s?[/.]\\s?(\\d{1,2})(?:\\s?[/.]\\s?(\\d{4}|\\d{2}))?(?![\\d/])` +
    `|(\\d{1,2})(?:er)?\\s+(${MONTH_SOURCE})(?![\\p{L}])(?:\\s+(20\\d{2}))?` +
    `|(${SPELLED_DAY_SOURCE})\\s+(${MONTH_SOURCE})(?![\\p{L}])` +
    `|(apr[èe]s[- ]demain|demain)(?![\\p{L}]))?`,
  'giu'
);

/** « Donné le 14/10 pour le 21/10 » : la date où le devoir a été donné précède son échéance. */
const GIVEN_ON_BEFORE = /(?:^|[\s:–—-])donn[ée]e?s?\s+le\s+[\d/.\s\p{L}–—-]{3,28}$/iu;
/** Un travail de cahier de textes, nommé avant l'échéance (« leçon 4 à apprendre », « DM », « exposé », « maquette »). */
const HOMEWORK_WORD =
  /(?<![\p{L}])(?:travail|devoirs?|dm|exercices?|exos?|ex\.?|le[çc]ons?|[ée]valuation|r[ée]daction|expos[ée]|po[ée]sie|dict[ée]e|fiches?|lecture|maquette|dessin|affiche|recherches?|autorisation)(?![\p{L}])/iu;
/**
 * Un verbe de cahier de textes, à l'infinitif (« apprendre… pour jeudi », « il faut terminer… »), ou dit à l'élève (« il faut que tu
 * apprennes », « vous me ferez », « on a »). Un verbe conjugué derrière un sujet (« Léa prépare 12 gâteaux pour samedi ») est un récit.
 */
const HOMEWORK_VERB =
  /(?<![\p{L}])(?:apprendre|r[ée]viser|revoir|relire|lire|faire|refaire|finir|terminer|pr[ée]parer|rendre|r[ée]diger|[ée]crire|compl[ée]ter|apporter|rapporter|amener|ramener|signer|recopier|chercher|m[ée]moriser|r[ée]citer|corriger|regarder|[ée]couter|savoir|conna[iî]tre|envoyer|d[ée]poser|remettre|poster|construire|il\s+faut|tu\s+dois|vous\s+devez|on\s+doit|on\s+a|vous\s+(?:me\s+)?(?:ferez|faites|pr[ée]parez|apprenez|allez)|je\s+voudrais\s+que|n['’]?\s?oublie[zs]?\s+pas)(?![\p{L}])/iu;
/** La phrase commence par un ordre de cahier de textes (« Apprends… », « Fais… », « Révise… »). */
const HOMEWORK_ORDER_START =
  /^[\s\d).•*–—-]*(?:apprends|r[ée]vise|revois|relis|lis|fais|refais|finis|termine|pr[ée]pare|rends|r[ée]dige|[ée]cris|compl[èe]te|apporte|rapporte|signe|recopie|cherche|m[ée]morise|r[ée]cite|corrige|regarde|[ée]coute)(?![\p{L}])/iu;
/** La phrase commence par un calcul ou une question d'exercice : la date qui suit est une donnée du problème (« Calcule le nombre de jours restants pour le 24/12 »). */
const EXERCISE_START =
  /^[\s\d).•*–—-]*(?:calcul|convert|trace|mesur|compar|range|arrond|simplifi|r[ée]sou|d[ée]dui|justifi|expliqu|trouv|d[ée]termin|pose|effectu|construis|place|combien|quel|que(?![\p{L}])|qui(?![\p{L}])|o[uù](?![\p{L}])|comment|pourquoi)/iu;

function isoDay(year: number, month: number, day: number): string | null {
  const iso = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  return isIsoDay(iso) ? iso : null;
}

/** Le jour dit, à venir : avec son année s'il en a une, sinon sa prochaine occurrence. `null` s'il est passé ou trop loin. */
function upcomingDay(day: number, month: number, year: number | null, today: string): string | null {
  const thisYear = Number(today.slice(0, 4));
  for (const candidateYear of year === null ? [thisYear, thisYear + 1] : [year]) {
    const iso = isoDay(candidateYear, month, day);
    if (iso === null) continue;
    const ahead = daysBetweenIsoDays(today, iso);
    if (ahead >= 0) return ahead <= MAX_DAYS_AHEAD ? iso : null;
  }
  return null;
}

/** Le prochain jour de la semaine dit, après aujourd'hui (« pour jeudi », dit un jeudi, c'est jeudi prochain). */
function nextWeekday(weekday: string, today: string): string {
  const [y, m, d] = today.split('-').map(Number);
  const todayIndex = new Date(Date.UTC(y, m - 1, d, 12)).getUTCDay();
  const ahead = (WEEKDAYS.indexOf(weekday.toLowerCase()) - todayIndex + 7) % 7 || 7;
  return addDaysToIsoDay(today, ahead);
}

/** « lundi 9 » : le prochain lundi qui tombe un 9, dans les deux mois ; `null` s'il n'y en a pas. */
function weekdayOfTheMonth(weekday: string, dayOfMonth: number, today: string): string | null {
  let day = nextWeekday(weekday, today);
  for (let week = 0; week < 9; week += 1) {
    if (Number(day.slice(8)) === dayOfMonth) return day;
    day = addDaysToIsoDay(day, 7);
  }
  return null;
}

/** Le texte porte-t-il un nombre qui n'est ni un numéro d'exercice ou de page ni une date (une donnée de problème) ? */
const hasData = (text: string): boolean => /\d/u.test(withoutLabels(text));

/**
 * L'échéance est-elle dite dans un en-tête ou une consigne de travail (et non dans le récit d'un problème) ?
 * `isAProblem` : l'énoncé pose une question (« Combien… ? »).
 */
function isSaidAboutTheHomework(segment: string, at: number, end: number, lead: string, isAProblem: boolean): boolean {
  // « à rendre vendredi », « à présenter lundi 24/11 » : le verbe dit lui-même que c'est le travail.
  if (/^[àa]\s/iu.test(lead)) return true;
  const before = segment.slice(0, at);
  if (GIVEN_ON_BEFORE.test(before)) return true;
  // La phrase où l'échéance est dite : le point d'une abréviation (« cahier p. 12 ») ne la commence ni ne la finit.
  const sentenceBefore = unmaskDots(maskAbbreviationDots(before).split(/(?<=[.?!])\s+/u).pop() ?? '');
  const sentenceAfter = unmaskDots(maskAbbreviationDots(segment.slice(end)).split(/(?<=[.?!])\s+/u)[0] ?? '');
  // Dans une consigne de cahier de textes (« apprendre la fable… pour vendredi », « exposé pour lundi »). Dans un problème, la même
  // tournure derrière un nombre est une donnée (« Paul doit lire 120 pages pour lundi. Combien de pages par jour ? »).
  if (HOMEWORK_VERB.test(sentenceBefore) || HOMEWORK_WORD.test(sentenceBefore) || HOMEWORK_ORDER_START.test(sentenceBefore)) {
    return !(isAProblem && hasData(sentenceBefore));
  }
  // En tête de phrase (« Pour le 14/11 », « Maths - pour mardi : … », « alors pour demain en maths on a… »), pas derrière des données
  // ni derrière un calcul…
  if (sentenceBefore.length > 45 || /\d/u.test(sentenceBefore) || EXERCISE_START.test(sentenceBefore)) return false;
  // (« Pour demain : poser les additions 345 + 278… » : le deux-points fait de l'échéance une étiquette, quoi qui suive.)
  if (/^\s*:/u.test(sentenceAfter)) return true;
  // … et la suite parle du travail, ou ne porte aucune donnée (« Pour samedi, elle en veut 30. » est le récit d'un problème).
  return !hasData(sentenceAfter) || HOMEWORK_VERB.test(sentenceAfter) || HOMEWORK_WORD.test(sentenceAfter);
}

/**
 * Le jour d'échéance (« AAAA-MM-JJ ») que le devoir annonce, ou `null`. `todayIsoDay` est le jour local de la personne qui saisit le
 * devoir : « demain » et « jeudi » se comptent à partir de lui.
 */
export function dueDayFromStatement(statement: string, todayIsoDay: string): string | null {
  if (!isIsoDay(todayIsoDay)) return null;
  const found = new Set<string>();
  const isAProblem = statement.includes('?');
  // (Un cahier de textes copié d'un tableau sépare ses cases par des tabulations : chacune est une ligne.)
  for (const line of statement.split(/[\n\t]/u)) {
    for (const match of line.matchAll(DUE_EXPRESSION)) {
      const [, lead, article, weekday, numDay, numMonth, numYear, longDay, longMonth, longYear, dictatedDay, dictatedMonth, relative] = match;
      let day: string | null = null;
      if (numDay !== undefined) {
        // « pour 4/5 du gâteau » est une fraction : une date en chiffres suit « le », « : » ou un jour de la semaine.
        if (article === undefined && weekday === undefined && !/^(?:jusqu['’]\s?au)$/iu.test(lead)) continue;
        const year = numYear === undefined ? null : numYear.length === 2 ? 2000 + Number(numYear) : Number(numYear);
        day = upcomingDay(Number(numDay), Number(numMonth), year, todayIsoDay);
      } else if (longDay !== undefined) {
        const month = MONTHS.find(([pattern]) => pattern.test(longMonth))?.[1];
        day = month === undefined ? null : upcomingDay(Number(longDay), month, longYear === undefined ? null : Number(longYear), todayIsoDay);
      } else if (dictatedDay !== undefined) {
        const month = MONTHS.find(([pattern]) => pattern.test(dictatedMonth))?.[1];
        day = month === undefined ? null : upcomingDay(spelledDay(dictatedDay), month, null, todayIsoDay);
      } else if (relative !== undefined) {
        day = addDaysToIsoDay(todayIsoDay, /^apr/iu.test(relative) ? 2 : 1);
      } else if (weekday !== undefined) {
        // « pour lundi 9 : » : le jour du mois précise de quel lundi il s'agit (« pour jeudi 3 images de portraits » n'en dit pas).
        const dayOfMonth = /^\s*(\d{1,2})(?=\s*(?:[:,.;)]|$))/u.exec(line.slice((match.index ?? 0) + match[0].length))?.[1];
        day = dayOfMonth === undefined ? nextWeekday(weekday, todayIsoDay) : weekdayOfTheMonth(weekday, Number(dayOfMonth), todayIsoDay);
      } else {
        continue;
      }
      if (day !== null && isSaidAboutTheHomework(line, match.index ?? 0, (match.index ?? 0) + match[0].length, lead, isAProblem)) found.add(day);
    }
  }
  // Deux échéances différentes : plusieurs devoirs collés ensemble, aucune date ne vaut pour tous.
  return found.size === 1 ? [...found][0] : null;
}
