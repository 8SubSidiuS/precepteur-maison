import { challengeIssue } from './question-integrity';
import { differentCalculation, fixedLengthIssue } from './geometry-data';
import type { SlicedHomeworkMission } from '@/ai/schemas/monoconsigne.schema';
import type { LessonVisual } from '@/engines/lesson-visual/recipe';
import type { MissionDraft } from './schema';
import { materialNames, materialHelp, type MaterialKind } from './material-types';
import { namedRoute, needsScale, reviewBisector, type Route } from './route-figure';
import { findStudySupport, studyDocuments, type StudySupport } from './study-support';
import {
  media, references, reviewDocumentReferences, reviewPassageReferences, reviewArrowReference, reviewTableHeadings,
} from './support-references';

type Step = {
  instruction: string;
  short?: string;
  statement?: string;
  singleStep?: boolean;
  expectedLength?: boolean;
  required?: MaterialKind[];
  support?: StudySupport;
  visual?: LessonVisual;
};

// Look for a source to consult, not an object to produce ("trace une figure",
// "rédige un texte", "construis un graphique"). The same cues apply across subjects.
const read = String.raw`(?:observe|regarde|étudie|examine|analyse|décris|consulte|utilise|lis|compare|relève|selon|sur|dans|d’après|à partir de|à l’aide de|en t’aidant de|à partir|à l’aide|en t’aidant|au moyen) (?:le |la |les |ce |cet |cette |ces |du |des |l’|de l’)`;
function source(noun: string) {
  return new RegExp(`(?:${read}(?:${noun})(?!\\p{L})|(?:${noun}) (?:ci[- ](?:dessus|dessous|contre)|fourni|joint))`, 'iu');
}
const cues: [MaterialKind, RegExp][] = [
  ['geometry', source('figure|tracé|construction géométrique')],
  ['geometry', /(?:longueur|périmètre|aire|angle|mesure|dimension|sommet|côté)s? (?:de (?:la|cette) figure|du triangle [A-Z]{3}\b)|\b(?:mesure|repère) (?:le segment|l’angle|la longueur de) \[?[A-Z]{2,3}\b/u],
  ['geometry', /(?:[Cc]alcule|[Dd]étermine|[Tt]rouve|[Mm]esure|[Dd]éduis|[Ll]is) (?:la (?:mesure|longueur|distance) (?:de |du segment |de l’angle )?|l’angle )\[?[A-Z]{2,3}\b/u],
  ['image', source('image|illustration|photographie|photo|affiche|œuvre|dessin|portrait|cliché|reproduction')],
  ['document', source('document|support|annexe|doc\\.?')],
  ['sequence', source('suite d’images|séquence|chronophotographie|étapes du mouvement')],
  ['diagram', source('schéma|organigramme|arbre généalogique|croquis|plan du circuit|réseau électrique')],
  ['text', source('texte|passage|poème|récit|article|paragraphe|programme informatique|script|code source')],
  ['text', /(?:cite|relève|recopie) .{1,40} (?:du (?:texte|poème|récit|passage)|de la lettre)\b/iu],
  ['audio', /(?:ré)?écoute[rz]? (?:le |la |les |ce |cette |ces |l’)(?:deux |trois |seconde |deuxième )?(?:extraits?|dialogues?|pistes?|chansons?|audio|interview|enregistrements?|morceau|mélodie|conversation|témoignage|bande[- ]son)\b|listen to the (?:dialogue|recording|audio|conversation)\b/iu],
  ['audio', /(?:escucha (?:el diálogo|la conversación|la grabación)|hör dir (?:den dialog|das gespräch)|ascolta (?:il dialogo|la registrazione)|écoute (?:le son|la musique|le rythme|les paroles))/iu],
  ['score', source('partition|portée musicale')],
  ['map', source('carte(?: géographique)?|planisphère|globe')],
  ['map', /(?:légende|lieux|symboles) de (?:la|cette) carte\b/iu],
  ['table', /(?:colonne|ligne|case)s? .{0,52}du tableau\b/iu],
  ['table', source('tableau(?: de données)?')],
  ['chart', source('graphique|courbe|histogramme|diagramme (?:circulaire|en barres|en bâtons)')],
  ['timeline', source('frise|chronologie')],
];

function geometryAvailable(route: Route | undefined, prompt: string, support?: StudySupport, visual?: LessonVisual) {
  const names = route ?? Array.from(prompt.matchAll(/\[([A-Z]{2})\]|(?:triangle|angle|longueur|segment) ([A-Z]{2,3})\b/gu))
    .flatMap(m => [...(m[1] ?? m[2])]);
  const matches = (labels: string[]) => names.every(name => labels.includes(name));
  if (visual?.kind === 'learning_activity' && visual.activity.type === 'geometry' && matches(visual.activity.points.map(p => p.name))) return true;
  if (visual?.kind === 'perpendicular_bisector' && matches(['A', 'B', 'M', 'I'])) return true;
  if (visual?.kind === 'plane_geometry' && !route) return true;
  return !!support && studyDocuments(support).some(({ content }) => {
    if (content.type === 'diagram') {
      const points = content.zones.map(z => z.label).filter(label => /^[A-Z]$/u.test(label));
      return points.length >= 2 && matches(points) && content.shapes.some(s => s.form === 'line' || s.form === 'arrow');
    }
    if (content.type !== 'image') return false;
    const points = [...content.description.matchAll(/\b[A-Z]\b|\[[A-Z]{2}\]|\b[A-Z]{3}\b/gu)].flatMap(m => [...m[0]]);
    return matches(points) && (names.length >= 2 || /figure|géométr|segment|triangle|médiatrice|cercle|droite|angle/iu.test(content.description));
  });
}

function paperLocation(text: string) {
  // A vague reference ("voir la fiche") or visual_output=paper is not a source.
  return text.match(/(?:sur |dans |ouvre |prends |consulte |voir )?(?:ta |ton |la |le |cette |du |de la )?(?:fiche|manuel|cahier|livre|feuille|livret)(?: d’[\p{L}]+| de [\p{L}]+)?[, ]+(?:à la )?(?:page|p\.|niveau|exercice|ex\.|n°)\s*(?:n°\s*)?[0-9]+[a-z]?\b/iu)?.[0];
}

export function inspectStepMaterial({ instruction, short, statement, singleStep, required, support, visual, expectedLength }: Step) {
  const workshop = visual?.kind === 'learning_activity' ? visual : undefined;
  const prompts = [instruction, short, singleStep ? statement : undefined, workshop?.instruction, workshop?.response?.prompt]
    .filter((p): p is string => !!p).map(p => p.normalize('NFC').replace(/'/gu, '’').replace(/\s+/gu, ' '));
  const prompt = prompts.join('\n');
  const docs = support ? studyDocuments(support) : [];
  const activity = workshop?.activity;
  const available = new Set(media(support, visual));
  const needs = new Set(required);
  const paper = paperLocation(prompt);
  const routes = prompts.map(namedRoute).filter((r): r is Route => !!r);
  const route = routes[0];
  const inconsistentRoute = routes.some(r => r.join() !== route.join());
  if (route) needs.add('geometry');
  const visible = [statement, instruction, ...docs.flatMap(d => [d.context, d.content.type === 'text' ? d.content.passage : ''])].join('\n');

  if (visual) available.add('activity');
  if (docs.length || (visual && activity?.type !== 'practice')) available.add('document');
  if (available.has('frame_sequence')) available.add('sequence');
  if (['model', 'cube_net', 'network', 'solid_net', 'perspective', 'microscope', 'sequence'].some(k => available.has(k))) available.add('diagram');
  const contents = [...docs.map(d => d.content), activity];
  const artwork = contents.some(c => c?.type === 'diagram' && !!c.image);
  if (available.has('diagram') && /dessin/iu.test(prompt) && !/photo|portrait|affiche|œuvre/iu.test(prompt)) available.add('image');
  if (artwork || available.has('sequence') || available.has('microscope')) available.add('image');
  if (contents.some(c => c?.type === 'image' && /schéma|croquis|circuit|organigramme/iu.test(c.description))) available.add('diagram');
  if (geometryAvailable(route, prompt, support, visual)) available.add('geometry');
  const bisector = route && !inconsistentRoute && !paper ? reviewBisector(route, visible) : undefined;
  const scaleRequired = !!route && !paper && !available.has('geometry') && needsScale(prompt);
  const figure = !scaleRequired && !available.has('geometry') ? bisector?.figure : undefined;
  if (figure) {
    available.add('geometry');
    available.add('diagram');
    available.add('document');
  }
  for (const promptText of prompts) {
    // A mind map or an identity card is not a request for a geographic map.
    const p = promptText.replace(/carte (?:mentale|d’identité|de visite|postale|bancaire)/giu, 'fiche');
    for (const { medium, cue } of references) if (cue.test(p)) needs.add(medium);
    for (const [kind, cue] of cues) if (cue.test(p)) needs.add(kind);
  }

  // A passage quoted in full can be read directly. Explicit requirements still
  // need an attachment. An artwork can be called a "tableau" in an art question.
  if (!required?.includes('text') && /(?:texte|passage|phrase|poème|récit|extrait)(?: suivant)?\s*[:–]?\s*(?:«[^»\n]{3,}»|“[^”\n]{3,}”)/iu.test([instruction, statement].join('\n')) &&
      !/lignes? \d|paragraphe|ci[- ](?:contre|dessous)/iu.test(prompt)) available.add('text');
  if (!required?.includes('text') && available.has('audio') && /passage [A-Z]\b/u.test(prompt) && !/\btexte\b/u.test(prompt)) needs.delete('text');
  if (!required?.includes('table') && (artwork || docs.some(d => d.content.type === 'image' && /tableau|peinture|toile/iu.test(d.content.description))) && !/colonne|ligne|case|donnée|cellule|unité|mesure/iu.test(prompt)) needs.delete('table');

  // A printed locator may cover the physical worksheet. It cannot provide an audio track.
  const missing = [...needs].filter(kind => !available.has(kind) && (!paper || kind === 'audio' || required?.includes(kind)));
  const issues = missing.map(kind => {
    if (kind === 'geometry' && bisector?.issue) return bisector.issue;
    if (kind === 'geometry' && scaleRequired) return 'Le schéma automatique n’est pas à l’échelle. Pour mesurer à la règle, indiquer la page de la fiche imprimée. Pour un calcul, donner les mesures et demander de calculer.';
    if (kind === 'geometry') return 'Joindre une figure avec ' + (route ? 'les points ' + route.join(' → ') : 'les points cités') +
      ' et les mesures connues. Ne pas inscrire le résultat.';
    return 'Il manque ' + materialNames[kind] + '. Compléter cette étape ou réutiliser un document déjà joint.';
  });
  // Un dessin libre n'impose pas une mesure unique. La clé privée ne fournit
  // aucune donnée à l'enfant, même si elle contient une longueur.
  if ((short && differentCalculation(instruction, short)) ||
      (singleStep && statement && differentCalculation(instruction, statement)))
    issues.push('Reprendre le même calcul dans l’énoncé et les deux consignes. Vérifier les signes et les nombres.');
  if (expectedLength && !route && !paper && !available.has('geometry')) {
    const issue = fixedLengthIssue(instruction, visible);
    if (issue) issues.push(issue);
  }
  if (bisector?.issue && !missing.includes('geometry')) issues.push(bisector.issue);
  if (inconsistentRoute) issues.push('Reprendre les mêmes points, dans le même ordre, dans les deux consignes et dans l’atelier.');
  if (!paper) {
    for (const ref of reviewDocumentReferences('', prompt, support)) issues.push(ref.message);
    for (const p of prompts) {
      const reading = reviewPassageReferences(p, support, visual);
      const arrows = reviewArrowReference(p, support, visual);
      const heading = (!visual || activity?.type === 'practice') && reviewTableHeadings(p, support);
      for (const issue of [reading, arrows, heading]) if (issue && !issues.includes(issue)) issues.push(issue);
    }
    if (available.has('map') && /légende de (?:la|cette) carte/iu.test(prompt) &&
        !docs.some(({ content }) => content.type === 'map' && content.legend) && visual?.kind !== 'ancient_orient_map') {
      issues.push('La consigne demande une légende. Préciser le sens des symboles dans la carte jointe.');
    }
  }
  return { required: [...needs], available: [...available], missing, issues, figure, paper,
    ...(figure && { figure_note: 'Schéma non à l’échelle. Les mesures se lisent dans l’énoncé.' }),
    ...(bisector?.issue && { geometry_issue: 'measurements' as const }),
    ...(scaleRequired && !bisector?.issue && { geometry_issue: 'scale' as const }),
    ...(missing.length && { repairs: missing.map(kind => materialHelp[kind]) }) };
}

export type StepMaterialReport = ReturnType<typeof inspectStepMaterial>;

export function reviewMissionMaterials(draft: MissionDraft) {
  const steps = draft.steps.map((s, i) => ({
    step: i + 1,
    ...inspectStepMaterial({ instruction: s.instruction, short: s.instruction_short, statement: draft.statement_for_child, singleStep: draft.steps.length === 1,
      expectedLength: s.kind === 'answer' && [...s.answer_forms.map(f=>f.value), s.parent_key].some(value =>
        /^\s*(?:\[?[A-Z]{2}\]?\s*(?:=|mesure|vaut)\s*)?\d+(?:[.,]\d+)?\s*(?:mm|cm|m|dm|km)?[.]?\s*$/u.test(value)),
      required: s.required_supports, support: s.support ?? findStudySupport(draft.steps, s.support_ref), visual: s.visual }),
  }));
  // A shared introduction may introduce a document that belongs to a later step.
  // Flag completely absent material without requiring it to be attached to every row.
  if (steps.length > 1) {
    const intro = inspectStepMaterial({ instruction: draft.statement_for_child });
    for (const kind of intro.missing) {
      if (!steps.some(s => s.available.includes(kind) || s.required.includes(kind))) {
        steps[0].issues.push('L’énoncé annonce ' + materialNames[kind] + '. Compléter l’étape qui s’en sert.');
      }
    }
  }
  for (const [i, step] of draft.steps.entries()) {
    if (!step.transfer) continue;
    const issue=challengeIssue(step.transfer);
    if (issue) steps[i].issues.push(issue);
    // The final challenge is rendered on a different screen without the exercise documents.
    const challenge = inspectStepMaterial({ instruction: step.transfer.question });
    if (challenge.issues.length || challenge.figure || challenge.paper) {
      steps[i].issues.push('Le Défi Flash s’affiche sans le document de l’étape. Écrire les données directement dans sa question.');
    }
  }
  return { ready_to_publish: steps.every(step => !step.issues.length), steps };
}

export function deliveredMaterial(mission: SlicedHomeworkMission, step: SlicedHomeworkMission['steps'][number]) {
  if (mission.observatory || mission.homeworkMode === 'organize_only') return;
  return inspectStepMaterial({ instruction: step.planAHighEnergy.instructionLine, short: step.planBBivouac.instructionLine,
    statement: mission.rawStatementText, singleStep: mission.steps.length === 1, required: step.requiredSupports, support: step.support, visual: step.visual });
}
