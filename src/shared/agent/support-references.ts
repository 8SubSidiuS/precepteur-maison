import type { LessonVisual } from '@/engines/lesson-visual/recipe';
import { tableAxes } from './study-table';
import { numberedPassage, studyDocumentReference, studyDocuments, type StudySupport } from './study-support';

export type Medium = 'text' | 'audio' | 'table' | 'chart' | 'timeline' | 'map' | 'diagram' | 'documents';

export const references: { medium: Medium; cue: RegExp; suggestion: string }[] = [
  { medium: 'documents', cue: /(?:les|ces|des|aux) deux (?:documents|sources)\b|(?:second|deuxième) document\b/iu,
    suggestion: 'Deux documents sont annoncés. Vérifier que chacun est consultable ici et identifiable par son titre. Joindre le second dans support.companion si nécessaire.' },
  { medium: 'text', cue: /(?:le|ce|cet) (?:texte|passage|extrait) ci[- ]dessous|(?:dans|selon|d[’']après) (?:le|ce) (?:texte|passage)\b/iu,
    suggestion: 'La consigne annonce un extrait. Vérifier que le passage complet se trouve dans l’énoncé ou joindre un support textuel.' },
  { medium: 'audio', cue: /(?<!\p{L})(?:écoute[rz]?|réécoute[rz]?)\s+(?:la phrase|(?:la|les|cette|ces)\s+(?:(?:première|seconde|deuxième|troisième|quatrième|cinquième|sixième|septième|huitième|dernière|deux|trois|\d+(?:re|ère|e|ème))\s+)?répliques?\b|(?:le|ce) dialogue|la piste|l[’'](?:extrait|annonce|enregistrement))|(?:dans|selon) l[’'](?:audio|enregistrement)/iu,
    suggestion: 'La consigne renvoie à une écoute. Joindre les phrases ou la piste, ou indiquer où l’enfant peut l’écouter.' },
  { medium: 'table', cue: /(?:dans|selon|observe|lis|d[’']après) (?:le|ce) tableau\b|(?:à l[’']aide du tableau|(?:le|ce) tableau ci[- ](?:dessus|dessous))/iu,
    suggestion: 'La consigne renvoie à un tableau. Vérifier que ses lignes, ses colonnes et ses unités sont accessibles.' },
  { medium: 'chart', cue: /(?:sur|dans|selon|observe|lis|d[’']après) (?:(?:le|ce) (?:graphique|diagramme en (?:barres|bâtons))|(?:la|cette) courbe)\b|(?:à l[’']aide|à partir) (?:du graphique|de la courbe)|(?:graphique|courbe) ci[- ](?:dessus|dessous)/iu,
    suggestion: 'La consigne renvoie à un graphique. Joindre la courbe ou les barres et nommer chaque axe avec son unité.' },
  { medium: 'timeline', cue: /(?:sur|dans|selon|observe|lis|regarde|consulte|d[’']après|à l[’']aide de|à partir de) (?:la|cette) (?:frise|chronologie)\b|(?:frise(?: chronologique)?|chronologie) ci[- ](?:dessus|dessous)/iu,
    suggestion: 'La consigne renvoie à une frise. Joindre un support timeline avec les dates et les événements, ou préciser où consulter la frise.' },
  { medium: 'map', cue: /(?:sur|observe|selon|lis|d[’']après|à l[’']aide de) (?:la|cette) carte\b/iu,
    suggestion: 'La consigne renvoie à une carte. Joindre le fond et les lieux utiles, ou situer précisément la carte à utiliser.' },
  { medium: 'diagram', cue: /(?:sur|observe|selon|lis|d[’']après) (?:le|ce) schéma\b|à l[’']aide du schéma\b|flèches? (?:du|de ce) schéma\b/iu,
    suggestion: 'La consigne renvoie à un schéma. Vérifier que le dessin et la légende sont accessibles à cette étape.' },
];

export function media(support?: StudySupport, visual?: LessonVisual): string[] {
  const workshop = visual?.kind === 'learning_activity' ? visual.activity.type : visual?.kind;
  const hasTwoSources = support?.companion || (support && workshop && workshop !== 'practice');
  const cards = [support?.content, support?.companion?.content, visual?.kind === 'learning_activity' ? visual.activity : undefined]
    .filter(c => c?.type === 'visual_cards');
  return [cards.some(c => c?.cards.some(card => card.graphic)) && 'diagram', support?.content.type, support?.companion?.content.type, workshop, hasTwoSources && 'documents']
    .flatMap(kind => {
      if (!kind) return [];
      if (['listening', 'recorded_listening', 'rhythm'].includes(kind)) return ['audio'];
      if (kind === 'score') return ['audio', 'score'];
      if (kind === 'annotation') return ['text'];
      if (kind === 'chart' || kind === 'data_display') return ['chart', 'table'];
      if (kind === 'historical_timeline') return ['timeline'];
      if (kind === 'ancient_orient_map') return ['map'];
      if (['chain', 'circuit', 'electric_lab', 'electric_meter', 'geometry', 'plane_geometry', 'perpendicular_bisector'].includes(kind)) return ['diagram'];
      return [kind];
    });
}

function citedDocuments(prompt: string) {
  const refs: { id: string; start: number; end: number; listening: boolean }[] = [];
  const mentions = /\b(?:documents?\s+|docs?\.\s*|docs?\s+)(?:n[°º]\s*)?((?:\d+[a-z]?|[a-z])\b(?:\s*(?:,|\bet\b|\bou\b)\s*(?:\d+[a-z]?|[a-z])\b)*)/giu;
  for (const match of prompt.matchAll(mentions)) {
    const listening = /(?:^|[^\p{L}])(?:ré)?écout(?:e|ez|er)\s+(?:(?:le|les|ce|ces)\s+)?$/iu.test(prompt.slice(0, match.index));
    for (const id of match[1].split(/\s*(?:,|\bet\b|\bou\b)\s*/iu)) {
      // In « le document a été signé », the lowercase verb is not a reference.
      if (!/^[a-z]$/u.test(id)) refs.push({ id: id.toUpperCase(), start: match.index, end: match.index + match[0].length, listening });
    }
  }
  return refs;
}

export function reviewDocumentReferences(path: string, instruction: string, support?: StudySupport) {
  const docs = support ? studyDocuments(support) : [];
  const refs = citedDocuments(instruction);
  const findings: { path: string; medium: Medium; message: string }[] = [];
  for (const id of new Set(refs.map(ref => ref.id))) {
    const matches = docs.filter(doc => studyDocumentReference(doc)?.toUpperCase() === id);
    if (matches.length !== 1) {
      findings.push({ path, medium: 'documents', message: (matches.length
        ? 'Plusieurs supports portent le repère « Document ' + id + ' ».'
        : 'Le repère « Document ' + id + ' » manque parmi les supports affichés.') +
        ' Vérifier le renvoi et reprendre le repère de la fiche dans reference, ou préciser où consulter le document.' });
    } else if (refs.some(ref => ref.id === id && ref.listening) && !['listening', 'recorded_listening'].includes(matches[0].content.type)) {
      findings.push({ path, medium: 'audio', message: 'La consigne demande d’écouter le document ' + id +
        '. Vérifier le repère ou joindre la piste à « ' + matches[0].title + ' ».' });
    }
  }
  return findings;
}

type PassageReference = {
  document: 'primary' | 'companion';
  numbers: string;
  cited: number[];
};

export function reviewPassageReferences(instruction: string, support?: StudySupport, visual?: LessonVisual) {
  const result = resolvePassageReference(instruction, support, visual);
  return typeof result === 'string' ? result : undefined;
}

// A unique reference can also be compared with the agent's selection. Several
// distinct references remain valid for the reader, without assuming which to cite.
export function resolvePassageReference(instruction: string, support?: StudySupport, visual?: LessonVisual): PassageReference | string | undefined {
  const references = [...instruction.matchAll(/(?:(?:\b(?:la|les?|aux?|du|des)\s+|^[ \t]*)(vers|lignes?)\s+|\b(v|l)\.\s*)(?:n[°º]\s*)?(\d+(?:\s*(?:[,–—-]|à|au|et)\s*\d+)*)\b/gimu)];
  if (!references.length) return;
  const documents = support ? studyDocuments(support) : [];
  const refs = citedDocuments(instruction);
  const prompt = instruction.normalize('NFC').toLocaleLowerCase('fr');
  for (const match of references) {
    const [reference, word, abbreviation, numbers] = match;
    const end = match.index + reference.length;
    // « Vers 8 : … » is a locator, « Vers 8 heures » is a time.
    if (/^vers\s/iu.test(reference.trimStart()) && !/^\s*[:?]/u.test(instruction.slice(end))) continue;
    // Bind each line to its own document in « la ligne 4 du doc. A et la ligne 5 du doc. B ».
    const following = refs.filter(ref => ref.start >= end && /^\s+(?:du|des)\s+$/iu.test(instruction.slice(end, ref.start)));
    const preceding = refs.filter(ref => ref.end <= match.index && /^[\s,:]*(?:(?:re)?lis(?:ez)?\s+)?$/iu.test(instruction.slice(ref.end, match.index)));
    const local = following.length ? following : preceding;
    const ids = new Set((local.length ? local : refs).map(ref => ref.id));
    const selected = local.length || ids.size === 1 ? documents.filter(doc => ids.has(studyDocumentReference(doc)?.toUpperCase() ?? '')) : [];
    const passages = (selected.length ? selected : documents).flatMap(doc => doc.content.type === 'text' ? [{ title: doc.title, content: doc.content }] : []);
    const named = passages.filter(doc => prompt.includes(doc.title.normalize('NFC').toLocaleLowerCase('fr')));
    const candidates = selected.length || !named.length ? passages : named;
    const verse = (word ?? abbreviation).toLowerCase().startsWith('v');
    // « La ligne 3 » may also refer to a bus, a table row or a place to write.
    if (!verse && /^\s+(?:du tableau|(?:du|de) (?:bus|métro|tram))\b/iu.test(instruction.slice(match.index + reference.length))) continue;
    if (!verse && !passages.length) {
      const explicitlyText = /(?:du texte|du poème|du passage|de l[’']extrait)/iu.test(instruction);
      const missingReading = !documents.length && !visual && /\b(?:relis|lisez|lis|relisez)\s*$/iu.test(instruction.slice(0, match.index));
      if (!explicitlyText && !missingReading) continue;
    }
    const cited = (numbers.match(/\d+/gu) ?? []).map(Number);
    const excerpts = candidates.flatMap(doc => {
      const excerpt = numberedPassage(doc.content);
      return excerpt && (!verse || excerpt.unit === 'verse') ? [{ ...excerpt, title: doc.title }] : [];
    });
    const matches = excerpts.filter(excerpt => cited.every(n => n >= excerpt.start && n <= excerpt.end));
    if (local.length && selected.length > 1) {
      const missing = selected.find(doc => !matches.some(excerpt => excerpt.title === doc.title));
      if (missing) return 'Vérifier « ' + reference + ' » dans « ' + missing.title + ' ». Les numéros demandés doivent être consultables dans chaque document cité.';
    }
    if (matches.length > 1 && !named.length && !local.length)
      return 'Plusieurs textes contiennent les numéros ' + numbers + '. Indiquer le titre du passage à lire dans la consigne.';
    if (matches.length) {
      if (references.length === 1 && matches.length === 1 && ids.size <= 1 && (!ids.size || selected.length === 1)) {
        const document = support?.companion?.title === matches[0].title ? 'companion' : 'primary';
        return { document, numbers, cited };
      }
      continue;
    }
    const ranges = excerpts.map(excerpt => excerpt.start + ' à ' + excerpt.end).join(' ou ');
    return 'La consigne indique « ' + reference + ' ». ' + (ranges
      ? 'Les numéros consultables vont de ' + ranges + '. Vérifier le numéro ou compléter l’extrait.'
      : 'Vérifier que ces repères sont visibles. Joindre le passage avec content.numbering et reprendre la numérotation de la source.');
  }
}

export function reviewArrowReference(instruction: string, support?: StudySupport, visual?: LessonVisual) {
  if (!support || !/\bflèches?\b/iu.test(instruction) || (visual && !(visual.kind === 'learning_activity' && visual.activity.type === 'practice'))) return;
  const diagrams = studyDocuments(support).filter(doc => doc.content.type === 'chain' || doc.content.type === 'diagram');
  if (diagrams.length !== 1) return;
  const { content, title } = diagrams[0];
  if (content.type !== 'chain') return;
  const ordinals = ['première', 'deuxième', 'troisième', 'quatrième', 'cinquième', 'sixième'];
  const numbered = /\bflèche\s+(?:n[°º]\s*)?(\d+)\b|\b(\d+)(?:re|ère|e|ème)\s+flèche\b|\b(première|seconde|deuxième|troisième|quatrième|cinquième|sixième)\s+flèche\b/giu;
  for (const match of instruction.matchAll(numbered)) {
    const word = match[3]?.toLocaleLowerCase('fr').replace('seconde', 'deuxième');
    const index = word ? ordinals.indexOf(word) + 1 : Number(match[1] ?? match[2]);
    if (index < 1 || index > content.links.length)
      return '« ' + title + ' » contient ' + content.links.length + (content.links.length === 1 ? ' flèche.' : ' flèches.') + ' Vérifier le renvoi « ' + match[0] + ' » ou compléter le schéma.';
  }
}

export function documentsForInstruction(instruction: string, support: StudySupport) {
  const ids = new Set(citedDocuments(instruction).map(ref => ref.id));
  return studyDocuments(support).filter(doc => !ids.size || ids.has(studyDocumentReference(doc)?.toUpperCase() ?? ''));
}

export function reviewTableHeadings(instruction: string, support?: StudySupport) {
  const mentions = [...instruction.matchAll(/\b(ligne|colonne)\s+(?:«\s*([^»]+?)\s*»|"([^"]+)"|“([^”]+)”)/giu)];
  if (!support || !mentions.length) return;
  const docs = documentsForInstruction(instruction, support);
  const tables = docs.filter(doc => doc.content.type === 'table' || doc.content.type === 'chart');
  if (tables.length !== 1) return;
  const { title, content } = tables[0];
  const axes = content.type === 'table' && tableAxes(content);
  if (!axes) return;
  for (const [mention, axis, french, straight, curly] of mentions) {
    const row = axis.toLocaleLowerCase('fr') === 'ligne';
    // A quoted line can belong to the companion passage instead of the table.
    if (row && docs.some(doc => doc.content.type === 'text') && !/\btableau\b/iu.test(instruction)) continue;
    const requested = (french ?? straight ?? curly).trim().normalize('NFC');
    const labels = row ? axes.row_labels : axes.column_labels;
    if (!labels.some(label => label.normalize('NFC') === requested)) {
      return 'Vérifier « ' + mention + ' » dans le tableau « ' + title + ' ». Les intitulés disponibles sont ' + labels.join(' · ') + '.';
    }
  }
}
