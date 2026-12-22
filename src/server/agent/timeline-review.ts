import { signedHistoricalDates, yearText } from '@/engines/lesson-visual/historical-date';
import { readTimelineInterval, type TimelineInterval } from '@/engines/lesson-visual/timeline-interval';
import { studyDocumentHeading, studyDocuments, supportLines, type StudySupport } from '@/shared/agent/study-support';
import { documentsForInstruction } from '@/shared/agent/support-references';

type Source = 'primary' | 'companion';
type Reading = TimelineInterval & { document: Source; heading: string };
type Timeline = Extract<StudySupport['content'], { type: 'timeline' }>;

const yearQuestion = /combien (?:d[’'](?:ans|années)|de changements d[’']années?)|(?:écart|intervalle|durée|différence) (?:en (?:ans|années)|entre (?:les années|l[’']an))|nombre d[’']années/iu;
const orderQuestion = /\b(?:en premier|en dernier|le premier|la première|plus tôt|plus tard|avant lequel|avant laquelle)\b/iu;
const words = (s: string) => s.normalize('NFC').toLocaleLowerCase('fr').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

// Use only two explicit years. A small bare number could be a day, a
// duration or part of a shared era (« 3 et 1 av. J.-C. »).
function statedYears(prompt: string) {
  const text = signedHistoricalDates(prompt.replace(/−/gu, '-').replace(/\b(?:document\s+|doc\.\s*)(?:n[°º]\s*)?\d+[a-z]?\b/giu, ''));
  const tokens = [...text.matchAll(/[+-]?\d+/gu)];
  if (tokens.length !== 2) return;
  for (const token of tokens) {
    const before = text.slice(0, token.index);
    const after = text.slice(token.index + token[0].length);
    if (/[\p{L}\d/.,]$/u.test(before) || /^[\p{L}/]|^[.,]\d/u.test(after)) return;
    if (!/^[+-]|^\d{4}$/u.test(token[0]) && !/\b(?:an|année)\s+$/iu.test(before) &&
        !/^\s+(?:apr\.?|après)\s+(?:J\.?\s*[-‑–]?\s*C\.?|Jésus[-‑– ]Christ|notre ère)/iu.test(after)) return;
  }
  return tokens.map(token => Number(token[0]));
}

function namedEvents(prompt: string, timeline: Timeline) {
  const name = (label: string) => words(label).replace(/^(?:le|la|les|l) /u, '');
  const sentence = ' ' + words(prompt) + ' ';
  const found = timeline.events.flatMap(event => {
    const label = name(event.label);
    const start = sentence.indexOf(' ' + label + ' ');
    return label.length > 1 && start >= 0 ? [{ event, start, end: start + label.length }] : [];
  });
  // « Pont neuf » alone must not count as a mention of both « Pont » and « Pont neuf ».
  if (found.length !== 2 || (found[0].start < found[1].end && found[1].start < found[0].end)) return;
  return found.map(match => match.event.year);
}

function target(prompt: string, support: StudySupport): Reading | undefined {
  const docs = documentsForInstruction(prompt, support).filter(doc => doc.content.type === 'timeline');
  if (docs.length !== 1 || docs[0].content.type !== 'timeline') return;
  const doc = docs[0], timeline = docs[0].content;
  const explicit = statedYears(prompt);
  const named = namedEvents(prompt, timeline);
  if (explicit && named && (Math.min(...named) !== Math.min(...explicit) || Math.max(...named) !== Math.max(...explicit))) return;
  const years = explicit ?? named;
  if (!years) return;
  const reading = readTimelineInterval(timeline, years[0], years[1]);
  if (reading) return { ...reading, document: doc === support.companion ? 'companion' : 'primary', heading: studyDocumentHeading(doc) };
}

function sameInterval(a: Reading, b: Reading) {
  return a.document === b.document && a.earlier.year === b.earlier.year && a.later.year === b.later.year;
}

function describe(reading: Reading) {
  return '« ' + reading.heading + ' » (' + yearText(reading.earlier.year) + ' et ' + yearText(reading.later.year) + ')';
}

export function reviewIntervalSelection(prompt: string, support: StudySupport, selected: Reading) {
  const wanted = target(prompt, support);
  if (!wanted) return;
  if (sameInterval(wanted, selected)) return { matches_reference: true };
  return { matches_reference: false, finding: {
    path: 'instruction', medium: 'timeline' as const,
    message: 'La consigne vise ' + describe(wanted) + '. Le calcul porte sur ' + describe(selected) +
      '. Refaire la lecture avec les bons repères avant de retenir cet écart.',
    suggested_lookup: { timeline_lookup: {
      document: wanted.document, first_year: wanted.earlier.year, second_year: wanted.later.year,
    } },
  } };
}

export function reviewTimelinePrecision(instruction: string, support: StudySupport | undefined, context: string) {
  const finerUnit = /\bcombien de (jours|semaines|mois)\s+(?:(?:exactement|environ)\s+)?(?:séparent|entre|se sont écoulés)|(?<!\p{L})(?:écart|intervalle|durée)\s+en (jours|semaines|mois)\b/iu.exec(instruction);
  if (!support) return;
  const documents = studyDocuments(support);
  if (!documents.some(doc => doc.content.type === 'timeline') ||
      documents.some(doc => !['timeline', 'text', 'listening'].includes(doc.content.type))) return;
  for (const prompt of instruction.split('\n')) {
    if (yearQuestion.test(prompt) && /\b(?:an|année)\s+(?:0|zéro)\b/iu.test(prompt) &&
        !/sans (?:passer par |compter )?(?:une |l[’'])?an(?:née)? (?:0|zéro)|n[’']existe pas|pas d[’']année zéro/iu.test(prompt)) {
      return 'Le calendrier historique ne comporte pas d’année zéro. Vérifier la date de départ et celle d’arrivée. L’an 1 avant Jésus-Christ est suivi de l’an 1 après Jésus-Christ.';
    }
    if (orderQuestion.test(prompt) && !/peut-on|peux-tu|impossible|pourquoi|permet-elle|suffit-elle/iu.test(prompt)) {
      const reading = target(prompt, support);
      if (reading?.year_gap === 0 && !hasDateClue([prompt, context, ...supportLines(support)], 'mois')) {
        return 'Les deux événements sont indiqués la même année. La frise seule ne donne pas leur ordre. Ajouter des dates précises ou demander ce qu’ils ont en commun.';
      }
    }
  }
  if (!finerUnit || /peut-on|impossible|permet-elle|suffit-elle/iu.test(instruction)) return;
  // Only flag year-only material. A dated passage, spoken clue or calendar convention can refine a year.
  const unit = (finerUnit[1] ?? finerUnit[2]).toLocaleLowerCase('fr');
  if (hasDateClue([instruction, context, ...supportLines(support)], unit)) return;
  return 'La frise situe les événements à l’année. Pour répondre en ' + unit +
    ', vérifier que l’élève dispose de dates assez précises ou lui demander l’écart entre les années repères.';
}

function hasDateClue(lines: string[], unit: string) {
  const months = '(?:janvier|février|mars|avril|mai|juin|juillet|août|septembre|octobre|novembre|décembre)';
  const namedDate = new RegExp((unit === 'mois' ? '\\b' : '\\b(?:\\d{1,2}(?:er)?|premier|dernier)\\s+') + months + '\\b', 'iu');
  const calendarClue = /\b(?:\d{1,2}[/.-]\d{1,2}(?:[/.-]\d{2,4})?|\d{4}-\d{2}-\d{2})\b|\b(?:début|fin|premier jour|dernier jour) (?:de l[’']année|de chaque année)|\b(?:même (?:date|jour)|\d+\s+(?:jours?|semaines?|mois))\b/iu;
  return lines.some(text => namedDate.test(text) || calendarClue.test(text));
}

// Only compare simple answers to a request for a gap in calendar years.
// Never turn an interval into a count of complete months or days.
export function reviewIntervalAnswers(path: string, instruction: string, support: StudySupport | undefined, answers: string[], short?: string) {
  const findings: { path: string; medium: 'timeline'; message: string }[] = [];
  if (!support) return findings;
  if (/années? (?:complètes?|révolues?|entières?)|anniversaire|âge|environ|approxim/iu.test(instruction)) return findings;
  const full = yearQuestion.test(instruction) ? target(instruction, support) : undefined;
  const brief = short && yearQuestion.test(short) ? target(short, support) : undefined;
  if (full && brief && !sameInterval(full, brief)) {
    findings.push({ path: path + '.instruction_short', medium: 'timeline',
      message: 'La consigne complète vise ' + describe(full) + ', la courte vise ' + describe(brief) +
        '. Vérifier que les deux indiquent les mêmes repères.' });
  }
  const reading = full ?? brief;
  if (!reading || !answers.length) return findings;
  const values = answers.map(answer => /^(\d+)(?:\s*an(?:née)?s?)?\.?$/iu.exec(answer.trim()));
  if (values.every(match => match && Number(match[1]) !== reading.year_gap)) {
    const gap = reading.year_gap + (reading.year_gap > 1 ? ' ans' : ' an');
    findings.push({ path: path + (short === undefined ? '.fog_answer' : '.answer_forms'), medium: 'timeline',
      message: 'Pour ' + describe(reading) + ', l’écart entre les années repères est de ' + gap +
        '. Vérifier le corrigé.' + (reading.method ? ' ' + reading.method : '') });
  }
  return findings;
}
