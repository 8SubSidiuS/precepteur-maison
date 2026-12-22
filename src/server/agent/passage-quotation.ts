import { z } from 'zod';
import { numberedPassage, readPassageQuote, studyDocumentHeading, type StudySupport } from '@/shared/agent/study-support';
import { resolvePassageReference } from '@/shared/agent/support-references';
import { AgentError } from './storage';

const documentKey = z.enum(['primary', 'companion']).optional().describe('Par défaut primary.');
const maxSeparate = 12;
const lineNumber = z.number().int().positive();
export const quoteLookup = z.union([
  z.object({
    document: documentKey,
    first: lineNumber.describe('Numéro de la première ligne ou du premier vers à citer.'),
    last: lineNumber.optional().describe('Dernier numéro inclus. Omettre pour une seule ligne.'),
    expected_text: z.string().min(1).max(2400).optional().describe('Texte intégral des lignes choisies à comparer, sans guillemets ajoutés.'),
  }).strict(),
  z.object({
    document: documentKey,
    numbers: z.array(lineNumber).min(2).max(maxSeparate).meta({ uniqueItems: true })
      .describe('Numéros distincts dans l’ordre du texte, par exemple [6, 8] pour les vers 6 et 8 sans le vers 7.'),
  }).strict(),
]);
type Lookup = z.infer<typeof quoteLookup>;

function requestedQuote(instruction: string, support: StudySupport): Lookup | undefined {
  const ref = resolvePassageReference(instruction, support);
  if (!ref || typeof ref === 'string') return;
  const { document, numbers, cited } = ref;
  // Do not turn a choice or a mixed range/list into one mandatory quotation.
  if (/\bou\s+(?:le |la |les )?\d|\bparmi\b|au choix/iu.test(instruction)) return;
  const first = cited[0];
  if (cited.length === 1) return { document, first };
  if (cited.some((n, i) => i > 0 && n <= cited[i - 1])) return;
  if (/[–—à-]|au/iu.test(numbers)) {
    if (cited.length === 2) return { document, first, last: cited[1] };
    return;
  }
  if (cited.length <= maxSeparate) return { document, numbers: cited };
}

function sameLines(a: Lookup, b: Lookup): boolean {
  if ('numbers' in a && 'numbers' in b) return a.numbers.length === b.numbers.length && a.numbers.every((n, i) => n === b.numbers[i]);
  if ('numbers' in b) return sameLines(b, a);
  if ('numbers' in a) return a.numbers.length === (b.last ?? b.first) - b.first + 1 && a.numbers.every((n, i) => n === b.first + i);
  return a.first === b.first && (a.last ?? a.first) === (b.last ?? b.first);
}

function location(support: StudySupport, lookup: Lookup) {
  const doc = lookup.document === 'companion' ? support.companion! : support;
  const separate = 'numbers' in lookup;
  const label = doc.content.type === 'text' && doc.content.numbering?.unit === 'verse' ? 'vers'
    : separate || (lookup.last && lookup.first !== lookup.last) ? 'lignes' : 'ligne';
  const range = separate ? lookup.numbers.slice(0, -1).join(', ') + ' et ' + lookup.numbers.at(-1)
    : lookup.first + (lookup.last && lookup.last !== lookup.first ? ' à ' + lookup.last : '');
  return '« ' + studyDocumentHeading(doc) + ' », ' + label + ' ' + range;
}

const comparable = (text: string) => text.normalize('NFC').replace(/\r\n|[\r\u2028\u2029]/gu, '\n');

export function previewQuote(support: StudySupport, instruction: string, lookup: Lookup) {
  const document = lookup.document ?? 'primary';
  const doc = document === 'primary' ? support : support.companion;
  if (!doc) throw new AgentError('Le second document demandé est absent.');
  const content = doc.content;
  if (content.type !== 'text' || !content.numbering) {
    throw new AgentError('Pour vérifier une citation, choisir un texte avec content.numbering.');
  }
  const read = (first: number, last?: number) => {
    const quote = readPassageQuote(content, first, last);
    if (quote) return quote;
    const range = numberedPassage(content)!;
    throw new AgentError('Dans « ' + doc.title + ' », choisir les numéros dans l’ordre entre ' + range.start + ' et ' + range.end + '.');
  };
  if ('numbers' in lookup && lookup.numbers.some((n, i) => i > 0 && n <= lookup.numbers[i - 1])) {
    throw new AgentError('Dans numbers, choisir des numéros distincts dans l’ordre du texte.');
  }
  // Never join disjoint excerpts into a passage that did not occur in the source.
  const source = 'numbers' in lookup ? { excerpts: lookup.numbers.map(n => read(n)) } : read(lookup.first, lookup.last);
  const target = requestedQuote(instruction, support);
  const matches = target && target.document === document && sameLines(lookup, target);
  const expected = 'expected_text' in lookup ? lookup.expected_text : undefined;
  const quotation = {
    document, title: doc.title, heading: studyDocumentHeading(doc), ...source,
    ...(expected !== undefined && 'text' in source && { matches_expected: comparable(source.text) === comparable(expected) }),
    ...(target && { matches_reference: matches }),
  };
  if (!target || matches) return { quotation };
  const retry = 'first' in target && expected !== undefined ? { ...target, expected_text: expected } : target;
  return { quotation, finding: {
    path: 'instruction', medium: 'text' as const,
    message: 'La consigne vise ' + location(support, target) + '. La lecture porte sur ' + location(support, lookup) +
      '. Vérifier les repères avant de retenir la citation.' +
      ('numbers' in target ? ' Lire chaque extrait séparément dans quotation.excerpts.' : ''),
    suggested_lookup: { quote_lookup: retry },
  } };
}

// Only a verbatim copy of an entire passage has a known answer. Explaining
// a line or selecting a few words from it is a different task.
function literalCopy(instruction: string, support: StudySupport) {
  if (!/^(?:recopie|copie|cite)(?:r|z)?\s+(?:exactement\s+)?(?:la|les?)\s+(?:lignes?|vers)\s+(?:n[°º]\s*)?\d+(?:(?:\s*[,–—-]\s*|\s+(?:à|au|et)\s+)\d+)*(?:\s+du\s+(?:document\s+|doc\.?\s*)[a-z0-9]+)?\s*[.!]?$/iu.test(instruction.trim())) return;
  return requestedQuote(instruction, support);
}

export function reviewQuoteAnswers(path: string, instruction: string, support: StudySupport | undefined, answers: string[], short?: string) {
  const findings: { path: string; medium: 'text'; message: string }[] = [];
  if (!support) return findings;
  const full = literalCopy(instruction, support);
  const brief = short ? literalCopy(short, support) : undefined;
  if (full && brief && (full.document !== brief.document || !sameLines(full, brief))) {
    findings.push({ path: path + '.instruction_short', medium: 'text',
      message: 'La consigne complète vise ' + location(support, full) + ', la courte vise ' + location(support, brief) +
        '. Garder les mêmes repères dans les deux consignes.' });
  }
  const target = full ?? brief;
  if (!target || !answers.length || 'numbers' in target) return findings;
  const doc = target.document === 'companion' ? support.companion : support;
  const quote = doc?.content.type === 'text' && readPassageQuote(doc.content, target.first, target.last);
  if (quote && !answers.some(answer => comparable(answer) === comparable(quote.text))) {
    findings.push({ path: path + (short === undefined ? '.fog_answer' : '.answer_forms'), medium: 'text',
      message: 'La consigne demande de recopier ' + location(support, target) +
        '. Aucune réponse prévue ne reprend ce passage à l’identique. Vérifier les mots et la ponctuation du corrigé.' });
  }
  return findings;
}
