import { visualCards, graphicDescription } from '@/engines/lesson-visual/activities/visual-cards';
import {scienceModel,modelView} from '@/engines/lesson-visual/activities/science-model';
import {cubeNet,network} from '@/engines/lesson-visual/activities/spatial-model';
import {studyScore, studySequence} from '@/engines/lesson-visual/activities/temporal-support';
import { dataDisplay, dataTable } from '@/engines/lesson-visual/activities/data-display';
import { z } from 'zod';
import { studyDiagram, listening, studyMap, recordedListening, studyChart, studyChain } from '@/engines/lesson-visual/activities/schema';
import { chartReadings } from '@/engines/lesson-visual/activities/chart-reading';
import { mapReadings } from '@/engines/lesson-visual/activities/map-reading';
import { historyYear, yearInWords, yearText } from '@/engines/lesson-visual/historical-date';
import { text } from './plain-text';
import { imageContent } from './study-image';
import { studyTable } from './study-table';

const timeline = z.object({
  type: z.literal('timeline'),
  periods: z.array(z.object({start:historyYear,end:historyYear,label:text(56)}).strict()
    .refine(p=>p.start<p.end,'La fin doit suivre le début.')).min(1).max(6).optional(),
  events: z.array(z.object({
    year: historyYear.describe('Année du calendrier historique, négative avant Jésus-Christ, positive après.'),
    label: text(56).regex(/^[^\p{Cc}]+$/u).describe('Événement daté, lisible par un élève sans autre document.'),
  }).strict()).min(2).max(5),
}).strict().refine(c => new Set(c.events.map(e => e.year)).size >= 2, {
  path: ['events'], message: 'La frise doit couvrir au moins deux années différentes.',
});

const glossary = z.array(z.object({
  term: text(45),
  meaning: text(160).describe('Sens du mot, du symbole ou de l’unité dans ce document, en langage courant.'),
}).strict()).min(1).max(4);

const workedExample = z.object({
  question: text(240).describe('Un autre petit problème complet, avec ses propres données. Pour dater « hier » ou « cette semaine » dans une légende, situer aussi le jour de publication du message.'),
  steps: z.array(text(160)).min(1).max(3).describe('De un à trois gestes expliqués dans l’ordre pour résoudre cet autre problème.'),
  conclusion: text(160).describe('Ce que l’on trouve dans cet exemple. Choisir un résultat différent de celui demandé à l’élève.'),
}).strict();

const passage = z.object({
  type: z.literal('text'),
  passage: text(2400),
  language: z.string().regex(/^[A-Za-z]{2,8}(?:-[A-Za-z0-9]{1,8})*$/u).refine(tag => {
    try { return Intl.getCanonicalLocales(tag).length === 1; } catch { return false; }
  }, 'Donner un code de langue tel que en-GB, es ou la.').optional()
    .describe('Langue du passage écrit, par exemple en-GB, es, la pour le latin ou grc pour le grec ancien.'),
  numbering: z.object({
    unit: z.enum(['line', 'verse']).describe('line pour un extrait en prose, verse pour les vers d’un poème.'),
    start: z.number().int().min(1).max(99999).optional().describe('Numéro de la première ligne ou du premier vers dans la source. Par défaut 1.'),
  }).strict().optional().describe('Numéroter chaque ligne non vide du passage. Conserver les retours du texte source et les lignes vides entre strophes.'),
}).strict();

type TextPassage = z.infer<typeof passage>;

// Keep source offsets so a citation preserves the whitespace between its lines, including stanza breaks.
function sourceLines(source: string) {
  return source.matchAll(/([^\r\n\u2028\u2029]*)(?:\r\n|[\r\n\u2028\u2029]|$)/gu);
}

export function readPassageQuote(content: TextPassage, first: number, last = first) {
  if (!content.numbering || last < first || !Number.isInteger(first) || !Number.isInteger(last)) return;
  let number = content.numbering.start ?? 1;
  let from: number | undefined;
  for (const match of sourceLines(content.passage)) {
    const line = match[1];
    if (!line.trim()) continue;
    if (number === first) from = match.index;
    if (number === last && from !== undefined) {
      const unit = content.numbering.unit;
      const label = unit === 'verse' ? 'Vers' : first === last ? 'Ligne' : 'Lignes';
      return { unit, first, last, location: label + ' ' + first + (first === last ? '' : ' à ' + last),
        text: content.passage.slice(from, match.index + line.length) };
    }
    number++;
  }
}

/** Source line breaks determine the references, regardless of the viewport width. */
export function numberedPassage(content: TextPassage) {
  if (!content.numbering) return undefined;
  const { unit, start = 1 } = content.numbering;
  const groups: { number: number; text: string }[][] = [];
  let number = start;
  let newGroup = true;
  for (const [, line] of sourceLines(content.passage)) {
    if (!line.trim()) {
      newGroup = true;
      continue;
    }
    if (newGroup) groups.push([]);
    groups[groups.length - 1].push({ number, text: line });
    number++;
    newGroup = false;
  }
  return { unit, start, end: number - 1, groups };
}

const documentSchema = z.object({
  title: text(80),
  reference: z.string().regex(/^(?:[A-Z]|[0-9]{1,3}[a-zA-Z]?)$/u).optional()
    .describe('Repère imprimé sur la fiche, par exemple A, 3 ou 2b. Sur un exercice inventé, choisir le repère utilisé dans la consigne.'),
  context: text(320).describe('Situer le document pour un enfant qui le découvre. Donner le repère utile pour lire, regarder ou écouter.'),
  source: text(160).optional().describe('Origine connue, auteur ou mention « exemple inventé ».'),
  attribution: z.object({
    creator: text(100).optional().describe('Personne, groupe ou organisme à l’origine du document.'),
    date: text(80).optional().describe('Moment de création tel qu’il est connu, même approximatif.'),
    audience: text(100).optional().describe('Personne ou public à qui le document est destiné.'),
  }).strict().refine(a => Object.values(a).some(Boolean), 'Donner au moins un repère connu.')
    .meta({ minProperties: 1 }).optional().describe('Repères connus et utiles pour interpréter le document. Omettre toute information inconnue.'),
  glossary: glossary.optional().describe('Seulement les mots ou symboles à expliquer pour comprendre ce document.'),
  worked_example: workedExample.optional().describe('Méthode que l’enfant peut ouvrir pendant son travail. Inventer une situation voisine, distincte du document et de la question à résoudre.'),
  content: z.discriminatedUnion('type', [
    passage, visualCards, scienceModel, cubeNet, network, studyScore, studySequence, dataDisplay, imageContent, studyTable, studyChart, timeline, studyMap, studyDiagram, studyChain, listening, recordedListening,
  ]),
}).strict();
export type StudyDocumentData = z.infer<typeof documentSchema>;

/** Some existing worksheets already include the printed identifier in the title. */
function titleReference(title: string) {
  const id = /^(?:document\s+|doc\.\s*|doc\s+)(?:n[°º]\s*)?(\d+[a-z]?|[a-z])(?=$|[\s.:,–—-])/iu.exec(title)?.[1];
  return id && !/^[a-z]$/u.test(id) ? id : undefined;
}

export function studyDocumentReference(doc: StudyDocumentData) {
  return doc.reference ?? titleReference(doc.title);
}

export function studyDocumentHeading(doc: StudyDocumentData) {
  return doc.reference && doc.reference.toUpperCase() !== titleReference(doc.title)?.toUpperCase()
    ? 'Document ' + doc.reference + ' · ' + doc.title : doc.title;
}
export function workedExampleLines(example: z.infer<typeof workedExample>): string[] {
  return [example.question, ...example.steps, example.conclusion];
}

export const studySupportSchema = documentSchema.extend({
  companion: documentSchema.optional().describe('Second document consultable en même temps, si la question demande de croiser deux sources. Donner à chacun un titre distinct.'),
  comparison: z.object({
    primary: text(160).describe('Un indice à chercher dans le premier document, sans révéler ce que l’élève y trouvera.'),
    companion: text(160).describe('Un indice à chercher dans le second document.'),
    connect: text(160).describe('Comment rapprocher ces deux indices pour répondre, sans donner la solution.'),
  }).strict().optional().describe('Aide facultative pour croiser deux documents. Nécessite companion.'),
}).refine(s => !s.companion || s.title.normalize('NFC') !== s.companion.title.normalize('NFC'), {
  path: ['companion', 'title'], message: 'Utilisez des titres distincts pour que l’enfant puisse retrouver chaque document.',
}).superRefine((support, ctx) => {
  const { companion } = support;
  if (support.comparison && !companion) {
    ctx.addIssue({ code: 'custom', path: ['comparison'], message: 'Joindre le second document dans companion pour guider la comparaison.' });
  }
  if (!support.reference && !companion?.reference) return;
  const docs = companion ? [support, companion] : [support];
  for (const [i, doc] of docs.entries()) {
    const printed = titleReference(doc.title);
    if (doc.reference && printed && doc.reference.toUpperCase() !== printed.toUpperCase()) {
      ctx.addIssue({ code: 'custom', path: i ? ['companion', 'reference'] : ['reference'], message: 'Le repère doit correspondre à celui du titre.' });
    }
  }
  const first = studyDocumentReference(support);
  if (first && companion && first.toUpperCase() === studyDocumentReference(companion)?.toUpperCase()) {
    ctx.addIssue({ code: 'custom', path: ['companion', 'reference'], message: 'Donner un repère différent à chacun des deux documents.' });
  }
}).meta({ dependencies: { comparison: ['companion'] }, description: 'Document accessible à l’enfant pendant la question. Inclure les données, le texte ou le son nécessaires.' });
export type StudySupport = z.infer<typeof studySupportSchema>;

export function comparisonGuide({ comparison, companion, ...primary }: StudySupport) {
  if (!comparison || !companion) return;
  return {
    steps: [
      { heading: studyDocumentHeading(primary), prompt: comparison.primary },
      { heading: studyDocumentHeading(companion), prompt: comparison.companion },
    ],
    connect: comparison.connect,
  };
}

export type StudySupportSource = { support?: StudySupport };

/** Match one primary title in this draft, even when accents use a different Unicode composition. */
export function findStudySupport(sources: readonly StudySupportSource[], title: string | undefined) {
  if (!title) return undefined;
  const key = title.normalize('NFC');
  const matches = sources.filter(item => item.support?.title.normalize('NFC') === key);
  return matches.length === 1 ? matches[0].support : undefined;
}

export function studyDocuments(support: StudySupport): StudyDocumentData[] {
  return support.companion ? [support, support.companion] : [support];
}

/** Source material for the exercise. A separate worked example cannot supply a missing datum. */
export function documentLines(s: StudyDocumentData): string[] {
  const c = s.content;
  const heading = [s.title, s.context, ...(s.source ? [s.source] : []),
    ...Object.values(s.attribution ?? {}).filter((value): value is string => value !== undefined),
    ...(s.glossary ?? []).flatMap(entry => [entry.term, entry.meaning])];
  switch (c.type) {
    case 'text': return [...heading, c.passage];
    case 'visual_cards': return [...heading, ...c.cards.flatMap(card =>
      [card.clue, ...(card.graphic ? [graphicDescription(card.graphic)] : []), card.label, card.explanation])];
    case 'image': return [...heading, c.description, ...(c.focus ? [c.focus.label] : [])];
    case 'model': return [...heading,...modelView(c.recipe,c.recipe.model==='mirror'?c.recipe.angle:0).observations];
    case 'network': return [...heading,c.arrow_meaning,...c.nodes.map(n=>n.label),...c.links.map(l=>l.label)];
    case 'cube_net': return [...heading,...c.faces.map(f=>f.label)];
    case 'score': return [...heading,String(c.bpm),...c.voices.flatMap(v=>[v.name,...v.notes.flatMap(n=>[n.pitch,n.beats,n.syllable??''])])];
    case 'frame_sequence': return [...heading,...c.frames.flatMap(f=>[String(f.time),f.caption,f.description])];
    case 'data_display': return [...heading, c.x_label,c.y_label,c.x_unit,c.unit,...dataTable(c).columns,...dataTable(c).rows.flat()];
    case 'timeline': return [...heading,...(c.periods??[]).flatMap(p=>[p.label,yearText(p.start),yearText(p.end)]), ...c.events.flatMap(e => [yearText(e.year), yearInWords(e.year), e.label])];
    case 'table': return [...heading, ...(c.double_entry ? [c.double_entry.column_axis, c.double_entry.value_label] : []), ...c.columns, ...c.rows.flat()];
    case 'chart': {
      const { columns, rows } = chartReadings(c);
      return [...heading, ...columns, ...rows.flat()];
    }
    case 'map': return [...heading, ...(mapReadings(c).regions??[]), ...(mapReadings(c).flows??[]), ...c.places.map(p => p.label), ...mapReadings(c).symbols.flatMap(s => [s.name, s.meaning])];
    case 'diagram': return [...heading, ...c.zones.map(p => p.label), ...(c.description ? [c.description] : [])];
    case 'chain': return [...heading, c.arrow_meaning, c.start, ...c.links.flatMap(link => [link.label, link.to])];
    case 'listening': return [...heading, ...c.lines.flatMap(l => [l.speaker, l.text, l.spoken_text].filter((s): s is string => s !== undefined))];
    case 'recorded_listening': return [...heading, ...(c.listening_focus ? [c.listening_focus] : []),
      ...c.tracks.flatMap(t => [t.caption, ...(t.sound_description ? [t.sound_description] : []), ...(t.markers ?? []).map(m => m.label)])];
  }
}

export function supportLines(support: StudySupport): string[] {
  return studyDocuments(support).flatMap(documentLines);
}
