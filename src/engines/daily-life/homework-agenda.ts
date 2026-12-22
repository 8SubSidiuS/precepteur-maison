/**
 * Le cahier de textes d'une semaine, collé d'un bloc : « Lundi 19 octobre / Mathématiques : exercice 5 page 68 / Français : apprendre
 * la poésie / Mardi 20 octobre / Histoire : relire la leçon 1 ». Avant, tout devenait UNE mission, rangée dans UNE matière : la poésie
 * et la leçon d'histoire étaient des étapes d'un devoir de maths, et le jour de chacune était perdu.
 *
 * `readHomeworkAgenda` rend un morceau par devoir, chacun avec sa matière et son texte : l'échéance que le cahier lui donne (le jour
 * sous lequel il est noté), puis sa ligne telle qu'elle est écrite. Chaque morceau se découpe ensuite comme n'importe quel devoir.
 * Deux sortes de cahiers :
 * - par matière (« Mathématiques : … / Français : … ») : un devoir par ligne de matière ;
 * - par jour (« Lundi : ex 12 p 30 / Mardi : leçon 4 à apprendre ») : un devoir par jour, même quand le texte ne nomme aucune matière.
 *   La matière d'un tel devoir est alors celle que la personne a choisie (`subject` vaut `null`).
 *
 * Rien n'est jamais perdu en silence : un texte dont une ligne ne se rattache à aucun devoir (un énoncé avant la liste, un jour suivi
 * d'autre chose que d'un travail) n'est pas un cahier de textes pour cette fonction. Le texte reste un seul devoir, comme avant.
 *
 * Fonctions pures, sans React ni store.
 */

import type { SubjectBridgeColor } from '../../ai/schemas/monoconsigne.schema';
import { recomposePastedHomework } from '../pasted-text';
import { TO_DO_INFINITIVES } from '../scaffolding-6e/action-verbs';
import { leadingSubjectName } from './pre-onboarding-d13';

export interface AgendaPiece {
  /**
   * La matière que le texte donne à ce devoir : celle que sa ligne nomme, ou celle de l'en-tête du cahier (« Mathématiques - M. Dupont »).
   * `null` quand le texte n'en dit rien (« Lundi : ex 12 p 30 ») : c'est alors la matière que la personne a choisie.
   */
  subject: SubjectBridgeColor | null;
  /** Le texte de ce devoir : son échéance (« Pour lundi 19 octobre : ») quand le cahier la donne, puis sa ligne, comme elle est écrite. */
  text: string;
  /** Le travail seul, sans la matière ni l'échéance (« exercice 5 page 68 »), pour l'annoncer avant de créer les devoirs. */
  work: string;
  /** Le jour sous lequel le cahier note ce devoir, comme il l'écrit (« lundi 19 octobre », « mardi »), ou `null` quand il n'en donne pas. */
  day: string | null;
}

/** Un cahier de textes de plusieurs devoirs : découpé par matière, ou par jour quand ce sont les jours qui séparent ses devoirs. */
export interface HomeworkAgenda {
  by: 'matiere' | 'jour';
  pieces: AgendaPiece[];
}

const WEEKDAY = 'lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche';
const MONTH = 'janvier|f[ée]vrier|mars|avril|mai|juin|juillet|ao[ûu]t|septembre|octobre|novembre|d[ée]cembre';
const NUMERIC_DATE = '\\d{1,2}\\s*/\\s*\\d{1,2}(?:\\s*/\\s*\\d{2,4})?';
/** Un jour de la semaine, avec ou sans sa date : « lundi », « lundi 19 octobre », « lundi 26/10 ». */
const WEEKDAY_DAY = `(?:${WEEKDAY})(?:\\s+(?:\\d{1,2}(?:er)?(?:\\s+(?:${MONTH}))?|${NUMERIC_DATE}))?`;
/** Un jour, comme un cahier de textes l'écrit : « lundi », « lundi 19 octobre », « lundi 26/10 », « 19 octobre », « 26/10 », « demain ». */
const DAY = `(?:${WEEKDAY_DAY}|\\d{1,2}(?:er)?\\s+(?:${MONTH})|${NUMERIC_DATE}|apr[èe]s-demain|demain)`;
/** Ce qui annonce déjà une échéance devant le jour : la ligne se garde alors telle quelle. */
const DUE_LEAD = '(?:pour|[àa]\\s+faire\\s+pour|[àa]\\s+rendre\\s+pour|travail\\s+pour)\\s+(?:le\\s+)?';

/** Une ligne qui ne porte qu'un jour : « Lundi 19 octobre », « Mardi : », « Pour le lundi 26/10 : ». */
const DAY_HEADER = new RegExp(`^(${DUE_LEAD})?(${DAY})\\s*:?$`, 'iu');
/** Un jour, puis le devoir sur la même ligne : « Lundi : techno – finir la maquette. », « Lundi\tMaths\tExercice 5 page 61 ». */
const DAY_THEN_WORK = new RegExp(`^(${DUE_LEAD})?(${DAY})\\s*(?::|\\t)\\s*(\\S.*)$`, 'iu');
/** Le même, écrit avec un tiret (« mardi - lire 2 chapitres ») : derrière un jour de la semaine seulement, « 12/10 - 15/10 » n'est pas un devoir. */
const WEEKDAY_DASH_WORK = new RegExp(`^()(${WEEKDAY_DAY})\\s+[-–—]\\s+(\\S.*)$`, 'iu');
/**
 * Là où une ligne passe d'un jour au suivant : « Lundi : relire la leçon. Mardi : faire les exercices. », « mardi: eps, jeudi: musique »,
 * « mardi - lire 2 chapitres - mercredi - faire la fiche », « Pour lundi : ex 3 p 12. Pour mardi : apprendre la leçon. ». Le jour qui
 * suit doit être un jour de la semaine, suivi de « : » ou d'un tiret.
 */
const DAY_SENTENCE_BREAK = new RegExp(`(?:(?<=[.;!?,])\\s+|\\s+[-–—/]\\s+)(?=(?:${DUE_LEAD})?${WEEKDAY_DAY}\\s*(?::|[-–—]\\s))`, 'iu');
/** Derrière le nom de la matière, dans une ligne de cahier de textes : « : », un tiret ou une tabulation. */
const AFTER_SUBJECT_IN_LINE = /^\s*(?:[:–—-]|\t)\s*/u;
/** Une puce ou un numéro devant la ligne : « - », « • », « 1. », « 2) », « 👉 », « 1️⃣ ». */
const LIST_MARKER = /^(?:[-•*·–—▪◦→]\s+|\d{1,2}\s*[.)]\s+|\d️?⃣\s*|(?:\p{Extended_Pictographic}️?)+\s*)/u;
/** « Rien à faire » dans cette matière ou ce jour-là : pas de devoir. */
const NO_WORK = /^(?:rien(?:\s+[àa]\s+faire)?|r\.?\s?a\.?\s?s\.?|n[ée]ant|pas\s+de\s+(?:devoirs?|travail)|aucun\s+(?:devoir|travail)|[-–—x]|\/)[\s.!]*$/iu;
/** Les lignes d'habillage d'une impression : elles ne sont le texte d'aucun devoir. */
const PRINT_NOISE = /^(?:page\s+\d+\s*(?:\/|sur)\s*\d+|imprim[ée]\s+le\b.*)$/iu;
/** Un titre de liste, devant le premier devoir : court, et au plus deux lignes (« Cahier de textes de la semaine », « Devoirs de la semaine »). */
const TITLE_MAX_CHARS = 80;
const TITLE_MAX_LINES = 2;

/**
 * Le travail d'un jour, quand sa ligne ne nomme pas de matière, doit commencer comme une ligne de cahier de textes : un verbe de travail
 * (« relire la leçon », « fais les exercices »), un nom du cahier (« ex 12 p 30 », « leçon 4 à apprendre », « DM à rendre », « contrôle »)
 * ou une page (« p 30 ex 12 »). C'est ce qui distingue un cahier écrit par jours d'un tableau de données (« Lundi : 12 °C. Mardi : 15 °C. »),
 * d'un emploi du temps (« Lundi : piscine. Mardi : judo. ») ou d'un récit (« Lundi : je fais mes devoirs. »), qui restent un seul devoir.
 */
const DAY_WORK_VERB = new RegExp(
  `^(?:${TO_DO_INFINITIVES}|remplir|annoter|surligner|colorier|l[ée]gender|coller|d[ée]couper|copier|tracer|construire|calculer|conjuguer|souligner|traduire|r[ée]p[ée]ter|savoir|travailler|noter|illustrer|r[ée]soudre|penser\\s+[àa]|ne\\s+pas\\s+oublier` +
    // Les mêmes, dits à l'enfant : « apprends », « fais », « lis », « n'oublie pas ».
    `|apprends|r[ée]vise|revois|relis|lis|fais|refais|finis|termine|pr[ée]pare|rends|r[ée]dige|[ée]cris|compl[èe]te|apporte|rapporte|signe|recopie|cherche|m[ée]morise|r[ée]cite|corrige|r[ée]ponds|pense\\s+[àa]|n['’]\\s?oublie\\s+pas|entra[îi]ne-toi)(?![\\p{L}])`,
  'iu'
);
const DAY_WORK_NOUN = new RegExp(
  `^(?:(?:l[ae]s?|l['’]|mes|ma|mon|tes|ta|ton|ses|sa|son|des|du|de\\s+la|une?)\\s*)?(?:(?:\\d{1,2}\\s+)?(?:exercices?|exos?|ex)` +
    `|le[çc]ons?|po[ée]sies?|po[èe]mes?|vocabulaire|fiches?|dm|ds|dict[ée]es?|autodict[ée]es?|lectures?|r[ée]dactions?|r[ée]dacs?|expos[ée]s?|r[ée]sum[ée]s?|d[ée]finitions?` +
    `|tables?\\s+de|verbes?|conjugaisons?|grammaire|orthographe|r[èe]gles?|chapitres?|sch[ée]mas?|cartes?|frises?|dossiers?|questions?|probl[èe]mes?|activit[ée]s?` +
    `|autorisations?|carnets?|mots?|r[ée]citations?|r[ée]visions?|devoirs?|contr[ôo]les?|[ée]valuations?|[ée]vals?|interros?|interrogations?|bilans?|workbook|signatures?` +
    `|calcul\\s+mental|op[ée]rations?|textes?|cahiers?|livres?|mat[ée]riel|tenues?|affaires|refrains?|chansons?|paroles|dialogues?)(?![\\p{L}])`,
  'iu'
);
/** « p 30 ex 12 », « page 77 », « n° 5 p 42 » : la référence du manuel en tête. */
const DAY_WORK_REFERENCE = /^(?:p(?:ages?)?\.?\s*\d|n°\s*\d)/iu;
const startsLikeHomework = (work: string): boolean => DAY_WORK_VERB.test(work) || DAY_WORK_NOUN.test(work) || DAY_WORK_REFERENCE.test(work);

/**
 * Le devoir dit lui-même pour quand il est : « DM n°2 à rendre vendredi », « apprendre la poésie pour jeudi ». Le jour sous lequel il
 * est noté n'est alors pas son échéance, et l'écrire devant lui (« Pour mardi : ») en donnerait deux : aucune ne serait retenue.
 * (« pour le contrôle de jeudi » n'en est pas une : le jour doit suivre le mot d'échéance.)
 */
const OWN_DUE = new RegExp(
  `(?<![\\p{L}])(?:pour|pr|avant|d['’]ici|jusqu['’]\\s?(?:[àa]|au)|[àa]\\s+(?:rendre|pr[ée]senter|remettre|d[ée]poser|rapporter|finir|terminer))\\s+` +
    `(?:(?:(?:le|au)\\s+)?(?:${WEEKDAY_DAY}|\\d{1,2}(?:er)?\\s+(?:${MONTH})|apr[èe]s-demain|demain)|(?:le|au)\\s+${NUMERIC_DATE})(?![\\p{L}\\d])`,
  'iu'
);
/**
 * Le titre d'un cahier de textes, devant ses jours : « Cahier de textes de la semaine », « Devoirs de la semaine », « Travail à faire »,
 * « Semaine du 12 octobre », ou le mot qui l'annonce (« Bonjour, voici les devoirs de la semaine : »). Il commence par ces mots :
 * « Léa lit un roman cette semaine. » est le début d'un problème.
 */
const AGENDA_TITLE =
  /^(?:(?:cahier\s+de\s+textes?|agenda|devoirs?|travail|[àa]\s+faire|semaine\s+du|programme|le[çc]ons?|r[ée]visions?)(?![\p{L}])|(?:bonjour|bonsoir|voici|voil[àa])(?![\p{L}]).*(?<![\p{L}])(?:devoirs?|travail|le[çc]ons?|cahier\s+de\s+textes?)(?![\p{L}]))/iu;
/** Derrière le nom de la matière, dans l'en-tête d'un cahier : rien, un tiret, un « : », une parenthèse ou le nom du professeur. */
const AFTER_SUBJECT_IN_TITLE = /^(?:\s*$|\s*[-–—:,(/]|\s+(?:M\.|Mme|Mlle|Mrs|Mr|Ms|Prof)(?![\p{L}]))/u;
/** « M. Dupont », « Mme Martin » : ce qui suit la matière dans l'en-tête d'un cahier, et qui n'est pas un travail. */
const TEACHER_NAME = /^(?:M\.|Mme|Mlle|Mrs?\.?|Ms\.?|Prof\.?)\s+\S/u;

const lowerFirst = (text: string): string => text.charAt(0).toLowerCase() + text.slice(1);
const upperFirst = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);
/** Le jour tel qu'on le redit : « Lundi  19 octobre » donne « lundi 19 octobre ». */
const shownDay = (day: string): string => lowerFirst(day.trim().replace(/\s+/gu, ' '));

/** La ligne d'échéance d'un devoir noté sous ce jour : « Lundi 19 octobre » donne « Pour lundi 19 octobre : », « 26/10 » « Pour le 26/10 : ». */
function dueLine(lead: string | undefined, day: string): string {
  if (lead) return `${lead.trim().replace(/\s+/gu, ' ')} ${day.trim()} :`.replace(/^./u, (first) => first.toUpperCase());
  const shown = lowerFirst(day.trim());
  return /^\d/u.test(shown) ? `Pour le ${shown} :` : `Pour ${shown} :`;
}

/** Le devoir d'une ligne « Matière : travail » (le séparateur est exigé), ou `null`. */
function subjectLine(line: string): { subject: SubjectBridgeColor; work: string } | null {
  const named = leadingSubjectName(line);
  if (!named) return null;
  const separator = AFTER_SUBJECT_IN_LINE.exec(named.rest);
  if (!separator) return null;
  return { subject: named.subject, work: named.rest.slice(separator[0].length).trim() };
}

/**
 * Le travail noté sous un jour, sans « Matière : » devant lui : `null` quand ce n'en est pas un (« piscine », « 12 °C »). La matière est
 * celle que le travail nomme en tête (« maths ex 5 p 30 », « eps (prévoir short et baskets) », « dictée de mots »), sinon aucune.
 */
function dayWork(body: string): { subject: SubjectBridgeColor | null } | null {
  const named = leadingSubjectName(body);
  if (!named) return startsLikeHomework(body) ? { subject: null } : null;
  // Le nom d'une matière seul (« Lundi : sport ») est un emploi du temps, pas un devoir : il faut un travail, derrière lui ou dans son nom (« dictée »).
  return startsLikeHomework(body) || startsLikeHomework(named.rest.replace(/^[\s(]+/u, '')) ? { subject: named.subject } : null;
}

/** Une ligne qui passe d'un jour au suivant donne une ligne par jour (voir `DAY_SENTENCE_BREAK`). */
function splitDaySentences(line: string): string[] {
  const parts = line.split(DAY_SENTENCE_BREAK);
  return parts.length > 1 ? parts.map((part) => part.trim().replace(/[,;]+$/u, '').trim()) : [line];
}

/**
 * Les devoirs écrits à la file sur une ligne : « devoirs du lundi : maths ex 3 p 41 / francais relire le texte / anglais workbook p 14 »,
 * « devoirs : angl ex 2 p 17, maths ex 1 3 p 40, fr conjugaison fiche 5 ». Chaque morceau doit commencer par le nom d'une matière : une
 * virgule ou une barre dans un énoncé ordinaire n'en fait pas une liste.
 */
function inlinePieces(text: string): AgendaPiece[] {
  const lines = text.split('\n').map((line) => line.trim()).filter(Boolean);
  if (lines.length !== 1) return [];
  let line = lines[0];
  // « devoirs du lundi : », « devoirs : » : une annonce devant la liste, sans matière.
  const intro = /^([^:\n]{1,40}):\s+(?=\S)/u.exec(line);
  if (intro && !leadingSubjectName(intro[1].trim()) && /^(?:devoirs?|travail|[àa]\s+faire|pour)\b/iu.test(intro[1].trim())) line = line.slice(intro[0].length);
  for (const separator of [/\s+\/\s+/u, /\s*;\s+/u, /,\s+/u, /\s+\+\s+/u]) {
    const segments = line.split(separator).map((segment) => segment.trim().replace(/[.;,]+$/u, '').trim()).filter(Boolean);
    if (segments.length < 2) continue;
    const pieces = segments.map((segment): AgendaPiece | null => {
      const named = leadingSubjectName(segment);
      if (!named || !/^\s+\S|^\s*[:–—-]\s*\S/u.test(named.rest)) return null;
      const work = named.rest.replace(AFTER_SUBJECT_IN_LINE, '').trim();
      return NO_WORK.test(work) ? null : { subject: named.subject, text: segment, work, day: null };
    });
    if (pieces.every((piece): piece is AgendaPiece => piece !== null)) return pieces;
  }
  return [];
}

/** Un devoir en cours de lecture : ses lignes, et le jour sous lequel le cahier le note. */
interface PieceDraft {
  subject: SubjectBridgeColor | null;
  work: string;
  lines: string[];
  due: string | null;
  day: string | null;
}

/** Le morceau d'un devoir lu : son échéance devant ses lignes, sauf s'il dit lui-même pour quand il est (voir `OWN_DUE`). */
function finishPiece(draft: PieceDraft): AgendaPiece {
  const saysItsOwnDue = draft.lines.some((line) => OWN_DUE.test(line));
  const body = draft.lines.join('\n');
  // Le chapitre précis d’un devoir de « Sciences » peut être sur la ligne suivante.
  const subject = draft.subject === 'VERT_SVT' ? leadingSubjectName(body)?.subject ?? draft.subject : draft.subject;
  return {
    subject,
    text: [saysItsOwnDue ? null : draft.due, body].filter(Boolean).join('\n'),
    work: draft.work,
    day: draft.day,
  };
}

/**
 * Les devoirs d'un cahier écrit ligne par ligne, sous ses jours, et les lignes de titre qui les précèdent. `null` si une ligne ne se
 * rattache à aucun devoir. Un devoir commence à une ligne « Matière : travail », à une ligne « Jour : travail », ou à la première ligne
 * de travail sous un jour qui vient d'être annoncé ; les lignes qui suivent sont sa suite.
 */
function linePieces(text: string): { pieces: PieceDraft[]; titles: string[] } | null {
  const pieces: PieceDraft[] = [];
  const titles: string[] = [];
  let due: string | null = null;
  let day: string | null = null;
  // Un jour vient d'être annoncé sur sa ligne (« Mardi 20 octobre »), et aucun devoir n'est encore noté dessous.
  let dayJustAnnounced = false;
  for (const rawLine of text.split('\n').flatMap(splitDaySentences)) {
    const line = rawLine.trim().replace(LIST_MARKER, '').trim();
    if (!line || PRINT_NOISE.test(line)) continue;

    const header = DAY_HEADER.exec(line);
    if (header) {
      due = dueLine(header[1], header[2]);
      day = shownDay(header[2]);
      dayJustAnnounced = true;
      continue;
    }

    // « Lundi : techno – finir la maquette. », « Lundi	Maths	Exercice 5 page 61 », « mardi - lire 2 chapitres » : le jour ne vaut que pour cette ligne.
    const dayThenWork = DAY_THEN_WORK.exec(line) ?? WEEKDAY_DASH_WORK.exec(line);
    const lineDue = dayThenWork ? dueLine(dayThenWork[1], dayThenWork[2]) : due;
    const lineDay = dayThenWork ? shownDay(dayThenWork[2]) : day;
    const body = dayThenWork ? dayThenWork[3].trim() : line;
    const found = subjectLine(body);
    if (found) {
      dayJustAnnounced = false;
      if (!NO_WORK.test(found.work) && found.work) {
        // Une tabulation entre la matière et le travail devient « : » : le découpeur lit alors la matière en tête, comme dans les autres lignes.
        const shown = body.replace(/^([^\t]+)\t\s*/u, '$1 : ');
        pieces.push({ subject: found.subject, work: found.work, lines: [shown], due: lineDue, day: lineDay });
      } else {
        // « SVT : rien » : pas de devoir, et les lignes qui suivraient ne sont à personne.
        pieces.push({ subject: found.subject, work: '', lines: [], due: null, day: null });
      }
      continue;
    }
    if (dayThenWork) {
      // « Vendredi : rien » : pas de devoir ce jour-là.
      if (NO_WORK.test(body)) continue;
      // Un jour suivi d'autre chose que d'un travail (« Lundi : piscine », « Lundi : 12 °C ») : ce texte n'est pas un cahier de textes.
      const work = dayWork(body);
      if (!work) return null;
      pieces.push({ subject: work.subject, work: body, lines: [body], due: lineDue, day: lineDay });
      dayJustAnnounced = false;
      continue;
    }
    if (dayJustAnnounced) {
      // Sous un jour annoncé sur sa ligne : « rien » n'est pas un devoir, un travail en ouvre un (« Mardi 20 octobre / relire la leçon 1 »).
      if (NO_WORK.test(line)) {
        dayJustAnnounced = false;
        continue;
      }
      const work = dayWork(line);
      if (work) {
        pieces.push({ subject: work.subject, work: line, lines: [line], due, day });
        dayJustAnnounced = false;
        continue;
      }
    }
    const current = pieces[pieces.length - 1];
    if (current) {
      // La suite d'un devoir, sur la ligne d'après (« (strophes 1 et 2) »). Sous « SVT : rien », une suite n'a pas de devoir où aller.
      if (current.lines.length === 0) return null;
      current.lines.push(line);
      continue;
    }
    titles.push(line);
    if (titles.length > TITLE_MAX_LINES || line.length > TITLE_MAX_CHARS) return null;
  }
  return { pieces: pieces.filter((piece) => piece.lines.length > 0), titles };
}

/** Le nom de matière qui ouvre l'en-tête d'un cahier (« Mathématiques - M. Dupont », « Espagnol »), ou `null`. */
function subjectOfTitle(title: string): { subject: SubjectBridgeColor; name: string } | null {
  const named = leadingSubjectName(title);
  return named && AFTER_SUBJECT_IN_TITLE.test(named.rest) ? { subject: named.subject, name: named.name } : null;
}

/**
 * Un cahier écrit par jours : au moins deux devoirs, chacun sous son jour, sur au moins deux jours différents. Prudent, parce qu'un
 * énoncé ordinaire peut citer des jours : les jours sont nommés (« lundi », « 19 octobre », pas « 1/2 »), le titre est celui d'un cahier
 * de textes ou le nom d'une matière, et le texte ne pose pas de question (« Lundi : lire 25 pages. Mardi : lire 32 pages. Combien de
 * pages en tout ? » est un problème). Le nom de matière de l'en-tête vaut pour les devoirs qui n'en nomment pas, et s'écrit devant eux.
 */
function dayPieces(text: string, read: { pieces: PieceDraft[]; titles: string[] }): AgendaPiece[] {
  if (text.includes('?')) return [];
  let drafts = read.pieces;
  // « Mathématiques - M. Dupont », lu comme une ligne de matière dont le « travail » est le nom du professeur : c'est l'en-tête du cahier.
  let headerSubject: { subject: SubjectBridgeColor; name: string } | null = null;
  const first = drafts[0];
  if (first && first.day === null && first.subject !== null && first.lines.length === 1 && TEACHER_NAME.test(first.work)) {
    headerSubject = subjectOfTitle(first.lines[0]);
    if (!headerSubject) return [];
    drafts = drafts.slice(1);
  }
  for (const title of read.titles) {
    const named = subjectOfTitle(title);
    if (named) headerSubject ??= named;
    else if (!AGENDA_TITLE.test(title)) return [];
  }
  if (drafts.length < 2 || drafts.some((draft) => draft.day === null || !/\p{L}/u.test(draft.day))) return [];
  if (new Set(drafts.map((draft) => draft.day)).size < 2) return [];
  return drafts.map((draft) => {
    if (draft.subject !== null || headerSubject === null) return finishPiece(draft);
    return finishPiece({ ...draft, subject: headerSubject.subject, lines: [`${headerSubject.name} : ${draft.lines[0]}`, ...draft.lines.slice(1)] });
  });
}

/**
 * Le cahier de textes que ce texte contient, ou `null` quand il n'en est pas un : moins de deux devoirs, une seule matière sans jours
 * pour séparer ses devoirs, ou une ligne qui ne se rattache à aucun devoir.
 * - `by: 'matiere'` : chaque devoir a sa matière, et il y en a au moins deux différentes ;
 * - `by: 'jour'` : les devoirs sont notés sous au moins deux jours différents (une matière y est `null` quand le texte ne la nomme pas).
 */
export function readHomeworkAgenda(rawText: string): HomeworkAgenda | null {
  const text = recomposePastedHomework(rawText ?? '').replace(/\r\n?/gu, '\n').trim();
  if (!text) return null;
  const read = linePieces(text);
  if (read && read.pieces.length >= 2) {
    const pieces = read.pieces.map(finishPiece);
    if (pieces.every((piece) => piece.subject !== null) && new Set(pieces.map((piece) => piece.subject)).size >= 2) {
      return { by: 'matiere', pieces };
    }
    const byDay = dayPieces(text, read);
    return byDay.length >= 2 ? { by: 'jour', pieces: byDay } : null;
  }
  const inline = inlinePieces(text);
  return inline.length >= 2 && new Set(inline.map((piece) => piece.subject)).size >= 2 ? { by: 'matiere', pieces: inline } : null;
}

/** Les devoirs d'un cahier de textes, dans l'ordre du texte ; une liste vide quand le texte n'en est pas un (voir `readHomeworkAgenda`). */
export function splitHomeworkAgenda(rawText: string): AgendaPiece[] {
  return readHomeworkAgenda(rawText)?.pieces ?? [];
}

/**
 * Le texte d'une liste de devoirs tel que `readHomeworkAgenda` le redécoupe à l'identique : ce qui reste d'un cahier de textes dont
 * seuls les premiers devoirs ont été préparés (un envoi interrompu) se remet ainsi dans le champ de saisie. Un devoir écrit à la file
 * (« maths ex 3 p 41 ») y prend la forme d'une ligne de cahier (« maths : ex 3 p 41 ») ; un devoir qui dit lui-même son échéance y
 * retrouve le jour sous lequel il était noté (« Mardi : »), que son texte ne porte plus.
 */
export function joinAgendaPieces(pieces: readonly AgendaPiece[]): string {
  return pieces
    .map((piece) => {
      const lines = piece.text.split('\n');
      if (piece.day !== null) return (DAY_HEADER.test(lines[0]) ? lines : [`${upperFirst(piece.day)} :`, ...lines]).join('\n');
      return lines
        .map((line) => {
          if (DAY_HEADER.test(line) || subjectLine(line)) return line;
          const named = leadingSubjectName(line);
          return named && named.rest.trim() ? `${named.name} : ${named.rest.trim()}` : line;
        })
        .join('\n');
    })
    .join('\n\n');
}
