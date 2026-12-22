import type { LessonDraft, MissionDraft } from '@/shared/agent/schema';
import { findStudySupport, studyDocuments, type StudySupport } from '@/shared/agent/study-support';
import { matchAgentLessonCorrection } from '@/shared/agent/notation';
import { gearInputIssue, gearPrompt, gearQuestion, inspectGear } from '@/engines/lesson-visual/activities/gears';
import { inspectSolid } from '@/engines/lesson-visual/activities/solid-reading';
import { scaleAnswerIssue, scaleIssue } from '@/engines/lesson-visual/activities/scale-reading';
import { inspectMeasurement } from '@/engines/lesson-visual/activities/geometry-reading';
import { bandErrors, equivalentChoices } from '@/engines/lesson-visual/activities/fraction-cards';
import { cardChoices, type VisualCards } from '@/engines/lesson-visual/activities/visual-cards';
import { dialogueRoles } from '@/engines/lesson-visual/activities/listening';
import type { LessonVisual } from '@/engines/lesson-visual/recipe';
import { artworks } from '@/engines/lesson-visual/activities/artworks';
import { diagramArrows } from '@/engines/lesson-visual/activities/diagram-reading';
import { isTablePlaceholder, tableSymbolMeaning } from '@/shared/agent/study-table';
import { reviewIntervalAnswers, reviewTimelinePrecision } from './timeline-review';
import { reviewReadings } from './reading-review';
import { inspectListening, reviewListeningPair } from './listening-review';
import { readMapQuestion, reviewMapAnswers } from './map-review';
import { reviewQuoteAnswers } from './passage-quotation';
import { nearbyMapMarkers, symbolNames } from '@/engines/lesson-visual/activities/map-reading';

import {
  documentsForInstruction, media, references, reviewDocumentReferences, reviewArrowReference, reviewPassageReferences, reviewTableHeadings, type Medium,
} from '@/shared/agent/support-references';

/** An external worksheet can be intentional. Return a specific editorial question, never a publication verdict. */
export function reviewInstruction(path: string, instruction: string, support?: StudySupport, visual?: LessonVisual, context = '',
  listeningIssues = inspectListening(instruction, support, visual).issues) {
  const available = media(support, visual);
  const artwork = support && studyDocuments(support).some(doc => doc.content.type === 'diagram' && doc.content.image && 'object' in artworks[doc.content.image]);
  const readingArtwork = artwork && !/(?<!\p{L})(?:colonnes?|lignes? (?:de données|du tableau|\d+)|cases? du tableau|cellules?|mesures?|unités?)(?!\p{L})/iu.test(instruction);
  const textReferences = available.includes('audio') ? instruction.replace(/\bpassage\s+[A-Z]\b/gu, 'extrait sonore') : instruction;
  const findings = references.filter(r => r.cue.test(r.medium === 'text' ? textReferences : instruction) && !available.includes(r.medium)
    && !(r.medium === 'table' && readingArtwork))
    .map(r => ({ path, medium: r.medium, message: r.suggestion }));
  if (!findings.some(f => f.medium === 'documents')) findings.push(...reviewDocumentReferences(path, instruction, support));
  if (!visual || (visual.kind === 'learning_activity' && visual.activity.type === 'practice')) {
    const tableIssue = reviewTableHeadings(instruction, support);
    if (tableIssue) findings.push({ path, medium: 'table', message: tableIssue });
    const precision = reviewTimelinePrecision(instruction, support, context);
    if (precision) findings.push({ path, medium: 'timeline', message: precision });
  }
  const quoteCue = /(?<!\p{L})(?:recopie|cite|relève)(?:r|z)?\s+(?:un|une|le|la|les|des|quelques)\s+(?:mots?|phrases?|vers|expressions?)\s+(?:du (?:texte|poème|récit|carnet)|de la lettre)\b/iu;
  if (quoteCue.test(instruction) && !available.includes('text') && !findings.some(f => f.medium === 'text')) {
    const canReadTranscript = [support?.content, support?.companion?.content, visual?.kind === 'learning_activity' ? visual.activity : undefined]
      .some(activity => activity?.type === 'listening');
    if (!canReadTranscript) findings.push({ path, medium: 'text',
      message: 'La consigne demande de citer des mots. Vérifier que le texte à recopier est lisible à cette étape, ou joindre son passage.' });
  }
  for (const message of listeningIssues) findings.push({ path, medium: 'audio', message });
  const trackCue = instruction.match(/(?:ré)?écout(?:e|ez|er)\s+(?:la|les|cette|ces)\s+(seconde|deuxième|troisième|deux|trois)\s+pistes?\b/iu);
  if (trackCue) {
    const required = /^(?:trois|troisième)$/iu.test(trackCue[1]) ? 3 : 2;
    const activities = [support?.content, support?.companion?.content, visual?.kind === 'learning_activity' ? visual.activity : undefined];
    if (!activities.some(a => a?.type === 'listening' || a?.type === 'rhythm')) {
      const count = activities.reduce((n, a) => n + (a?.type === 'recorded_listening' ? a.tracks.length : 0), 0);
      if (count < required) findings.push({ path, medium: 'audio',
        message: 'La consigne demande ' + required + ' pistes. Nombre de pistes jointes à cette étape : ' + count + '. Vérifier les extraits et leurs titres.' });
    }
  }
  const arrowIssue = reviewArrowReference(instruction, support, visual);
  if (arrowIssue) findings.push({ path, medium: 'diagram', message: arrowIssue });
  const mapIssue = instruction.split('\n').map(line => readMapQuestion(line, support)?.message).find(Boolean);
  if (mapIssue) findings.push({ path, medium: 'map', message: mapIssue });
  else if (/(?:selon|lis|consulte|utilise|observe|d[’']après|à l[’']aide de) (?:la|cette) légende\b|légende de (?:la|cette) carte\b/iu.test(instruction)) {
    const docs = support ? documentsForInstruction(instruction, support) : [];
    const maps = docs.flatMap(d => d.content.type === 'map' ? [d.content] : []);
    const explicitMap = /\bcarte\b/iu.test(instruction);
    if ((maps.length || explicitMap) && (explicitMap || (!visual && docs.every(d => d.content.type !== 'diagram' && d.content.type !== 'chart')))) {
      const asked = Object.entries(symbolNames).filter(([, name]) => new RegExp('\\b' + name + 's?(?!\\p{L})', 'iu').test(instruction));
      if (!maps.some(({ legend }) => legend && asked.every(([key]) => Object.hasOwn(legend, key)))) {
        findings.push({ path, medium: 'map', message: 'La consigne demande de lire une légende. Vérifier que la carte jointe contient les formes citées et leur signification dans content.legend.' });
      }
    }
  }
  const referenceIssue = reviewPassageReferences(instruction, support, visual);
  if (referenceIssue) findings.push({ path, medium: 'text', message: referenceIssue });
  if (/(?:ré)?écoute[rz]?\s+(?:le|ce) dialogue\b/iu.test(instruction)) {
    const activities = [support?.content, support?.companion?.content, visual?.kind === 'learning_activity' ? visual.activity : undefined];
    const voices = activities.filter(a => a?.type === 'listening');
    if (voices.length && !voices.some(a => dialogueRoles(a.lines).length >= 2)) {
      findings.push({ path, medium: 'audio', message: 'La consigne annonce un dialogue. Indiquer qui parle dans lines[].speaker et situer les interlocuteurs dans le contexte.' });
    }
  }
  return findings;
}

export function reviewStudyAids(path: string, prompts: string[], support?: StudySupport, answers: string[] = [], maths = false) {
  if (!support) return [];
  const normalize = (s: string) => s.normalize('NFC').replace(/[’‘]/gu, "'").replace(/\s+/gu, ' ').trim().replace(/\s*\?$/u, '');
  const questions = prompts.map(normalize);
  const examples = studyDocuments(support).flatMap(({ title, worked_example: example }) => {
    if (!example) return [];
    const where = 'Dans « ' + title + ' », ';
    if (questions.includes(normalize(example.question))) {
      return [{ path, medium: 'worked_example' as const, message: where + 'l’exemple reprend la question de l’élève. Montrer la méthode dans une autre situation.' }];
    }
    if (answers.some(answer => matchAgentLessonCorrection(example.conclusion, answer, maths))) {
      return [{ path, medium: 'worked_example' as const, message: where + 'la conclusion de l’exemple reprend une réponse attendue. Vérifier que l’enfant doit encore raisonner.' }];
    }
    return [];
  });
  const cues = Object.entries(support.comparison ?? {}).flatMap(([step, prompt]) =>
    answers.some(answer => matchAgentLessonCorrection(prompt, answer, maths))
      ? [{ path, medium: 'comparison' as const, message: 'L’aide comparison.' + step + ' contient une réponse attendue. Indiquer comment chercher l’indice.' }]
      : []);
  return [...examples, ...cues];
}

// Check authoring and publication without making already stored lessons unreadable.
type VisualPage = { support?: StudySupport; visual?: LessonVisual } &
  Partial<Pick<MissionDraft['steps'][number], 'kind' | 'instruction' | 'answer_forms' | 'multiple_results'>>;

export function checkVisualAnswers({ support, visual, kind, instruction, answer_forms, multiple_results }: VisualPage) {
  const issues = (prefix: string, activity: VisualCards) => bandErrors(activity).map(({ index, message }) => ({
    path: prefix + '.cards[' + index + '].label', medium: 'diagram' as const, message,
  }));
  const docs = support ? studyDocuments(support) : [];
  const workshop = visual?.kind === 'learning_activity' ? visual : undefined;
  const measurement = workshop && inspectMeasurement(workshop);
  const scale = workshop?.activity.type === 'graduated_reading' ? workshop.activity : undefined;
  const instrumentError = scale && scaleIssue(scale);
  if (instrumentError) return [{ path: 'visual.activity', medium: 'diagram' as const, message: instrumentError }];
  const scaleError = scale && workshop?.response?.type === 'number' && scaleAnswerIssue(scale, workshop.response);
  const solid = workshop?.activity.type === 'solid_net' ? workshop.activity : undefined;
  const solidError = solid && workshop?.response?.type === 'number' && inspectSolid(solid, workshop.response)?.error;
  const gears = workshop?.activity.type === 'simulation' && workshop.activity.model === 'gears' ? workshop.activity : undefined;
  const gearTarget = gears && workshop && gearQuestion(workshop.instruction);
  const gearError = gears && workshop?.response?.type === 'number' && inspectGear(gears, {
    ...workshop.response, prompt: gearPrompt(workshop.instruction, workshop.response),
  })?.error;
  const gearIssue = gearTarget !== undefined && gearInputIssue(gearTarget);
  if (gears && (gears.factor ?? 2) < 20 / 100000) {
    return [{ path: 'visual.activity.factor', medium: 'diagram' as const,
      message: 'Utiliser un rapport de 0,0002 à 100 pour rester dans la plage des réponses numériques jusqu’à 20 tours.' }];
  }
  const written = workshop && (scale || solid || gears || workshop.activity.type === 'geometry') && kind === 'answer' && instruction && !multiple_results
    ? (answer_forms ?? []).flatMap(({ value, unit }, index) => {
        if (!/^[+−-]?(?:\d+(?:[.,]\d+)?|[.,]\d+)$/u.test(value)) return [];
        const key = { prompt: instruction, unit, value: Number(value.replace('−', '-').replace(',', '.')), tolerance: 0 };
        const activity = workshop.activity;
        if (activity.type !== 'geometry') {
          const message = solid ? inspectSolid(solid, { type: 'number', ...key })?.error
            : gears ? inspectGear(gears, { type: 'number', ...key })?.error
            : scale && scaleAnswerIssue(scale, key);
          return message ? [{ path: 'answer_forms[' + index + ']', medium: 'diagram' as const, message }] : [];
        }
        const result = inspectMeasurement({ ...workshop, activity: measurement?.initial ?? workshop.activity }, key);
        if (result?.error) return [{ path: 'answer_forms[' + index + ']', medium: 'diagram' as const, message: result.error }];
        if (result?.check?.hidden && /^mesure(?:r|z)? /iu.test(instruction)) {
          return [{ path: 'visual.activity', medium: 'diagram' as const,
            message: 'La figure donne déjà la mesure de ' + result.check.target + '. Retirer cette mesure de lengths ou angles.' }];
        }
        return [];
      }) : [];
  return [
    ...written,
    ...(gearIssue ? [{ path: 'visual.instruction', medium: 'diagram' as const, message: gearIssue }] : []),
    ...(gearError ? [{ path: 'visual.response', medium: 'diagram' as const, message: gearError }] : []),
    ...(solidError ? [{ path: 'visual.response', medium: 'diagram' as const, message: solidError }] : []),
    ...(scaleError ? [{ path: 'visual.response', medium: 'diagram' as const,
      message: scaleError + ' Pour une simple lecture, omettre response.' }] : []),
    ...(measurement && measurement.error
      ? [{ path: 'visual.response', medium: 'diagram' as const, message: measurement.error }] : []),
    ...docs.flatMap((doc, index) => doc.content.type === 'visual_cards'
      ? issues(index ? 'support.companion.content' : 'support.content', doc.content) : []),
    ...(visual?.kind === 'learning_activity' && visual.activity.type === 'visual_cards'
      ? issues('visual.activity', visual.activity) : []),
  ];
}

export function reviewStudyDocuments(path: string, support?: StudySupport) {
  if (!support) return [];
  const findings = studyDocuments(support).flatMap<{ path: string; medium: Medium; message: string }>((doc, i) => {
    const where = path + (i ? '.companion' : '');
    if (doc.content.type === 'table' && doc.content.double_entry) {
      const values = new Set(doc.content.rows.flatMap(row => row.slice(1)));
      const unexplained = [...values].filter(value =>
        isTablePlaceholder(value) && !tableSymbolMeaning(value, doc.glossary) && !doc.context.includes(value) &&
        !(/^[-–—]$/u.test(value) && /\btiret/iu.test(doc.context)));
      if (unexplained.length) return [{ path: where + '.glossary', medium: 'table',
        message: 'Dans « ' + doc.title + ' », préciser ce que signifie « ' + unexplained.join(' », « ') +
          ' » dans le contexte ou le lexique. L’élève doit pouvoir distinguer ces cases d’une valeur nulle.' }];
    }
    if (doc.content.type === 'diagram' && !doc.content.description && diagramArrows(doc.content).unmatched) {
      return [{ path: where + '.content.description', medium: 'diagram',
        message: 'Sur « ' + doc.title + ' », les extrémités d’au moins une flèche restent à identifier. Vérifier que le contexte précise ce trajet ou le décrire dans content.description.' }];
    }
    if (doc.content.type !== 'map') return [];
    const pairs = nearbyMapMarkers(doc.content);
    if (!pairs.length) return [];
    return [{ path: where, medium: 'map',
      message: 'Sur « ' + doc.title + ' », ces repères sont très proches sur le dessin : ' + pairs.map(pair => pair.join(' et ')).join(', ') +
        '. Sur le globe, toucher le nom d’un lieu pour agrandir la zone. Vérifier aussi la carte à plat ou utiliser la version texte.' }];
  });
  // The worked example is a separate scenario. Dates on the child's actual documents
  // cannot anchor "hier" in the example's caption.
  const exampleFindings = studyDocuments(support).flatMap((doc, i) => {
    const example = doc.worked_example;
    if (!example) return [];
    const scenario = [example.question, ...example.steps].join(' ').normalize('NFC');
    const relative = scenario.match(/\b(?:hier|aujourd[’']hui|cette semaine|ce week[- ]end)\b/iu)?.[0];
    if (!relative || !/\b(?:photo|image|légende|message)\b/iu.test(scenario)) return [];
    const assertsMismatch = /ne (?:vont|correspondent|coïncident) pas|contredit|incompatible|(?:photo|image) est (?:plus ancienne|trop vieille)|ne date pas/iu.test(example.conclusion);
    if (!assertsMismatch) return [];
    if (/(?:on ne (?:peut pas|sait pas)|impossible de) (?:dire|savoir|conclure|dater)|on ignore/iu.test(example.conclusion)) return [];
    const days = scenario.match(/\b(?:\d{4}-\d{2}-\d{2}|\d{1,2}[/.\-]\d{1,2}[/.\-]\d{2,4}|\d{1,2}(?:er)?\s+(?:janvier|février|mars|avril|mai|juin|juillet|août|septembre|octobre|novembre|décembre))\b/giu) ?? [];
    const years = new Set(scenario.match(/\b\d{4}\b/gu));
    if (days.length !== 1 || years.size > 1 || /(?:le même jour|le lendemain|le surlendemain|(?:jours?|mois|ans?|années?) (?:après|plus tard))/iu.test(scenario)) return [];
    return [{ path: path + (i ? '.companion' : '') + '.worked_example', medium: 'worked_example' as const,
      message: 'Dans l’exemple de « ' + doc.title + ' », à quel jour du message se rapporte « ' + relative +
        ' » ? Avant de conclure que les dates ne concordent pas, donner les deux repères dans cet exemple ou expliquer ce qui reste inconnu.' }];
  });
  const { comparison, companion, ...primary } = support;
  if (comparison && companion) {
    findings.push(...reviewInstruction(path + '.comparison.primary', comparison.primary, primary),
      ...reviewInstruction(path + '.comparison.companion', comparison.companion, companion),
      ...reviewInstruction(path + '.comparison.connect', comparison.connect, support));
  }
  return [...findings, ...exampleFindings];
}

function reviewListeningClue(path: string, support: StudySupport | undefined, tokens: string[], prompt: string) {
  if (!support?.companion || !tokens.length) return [];
  const contents = studyDocuments(support).map(doc => doc.content);
  const figure = contents.find(content => content.type === 'map' || content.type === 'chain' || content.type === 'table');
  const audio = contents.find(content => content.type === 'listening');
  if (!figure || !audio || (figure.type === 'table' && !figure.double_entry)) return [];
  const key = (s: string) => ' ' + (s.normalize('NFC').toLocaleLowerCase('fr').match(/[\p{L}\p{N}]+/gu) ?? []).join(' ') + ' ';
  const groups = figure.type === 'table' ? [figure.rows.map(row => row[0]), figure.columns.slice(1)]
    : [figure.type === 'chain' ? [figure.start, ...figure.links.map(link => link.to)] : Object.values(figure.legend ?? {})];
  const visible = tokens.map(key);
  // Listing every option of an axis leaves the child a choice. A lone spoken label can reveal it.
  const meanings = groups.map(group => group.map(key)).filter(group => group.some(label => !visible.includes(label))).flat();
  const script = audio.lines.map(line => key(line.text));
  const clue = tokens.find((_, i) => visible[i].trim() && meanings.includes(visible[i]) && !key(prompt).includes(visible[i]) && script.some(line => line.includes(visible[i])));
  const what = figure.type === 'table' ? 'un repère du tableau cité' : figure.type === 'chain' ? 'un élément du schéma cité' : 'une catégorie de la carte citée';
  return clue ? [{ path, medium: 'audio' as const, message: 'L’étiquette « ' + clue +
    ' » affiche avant l’écoute ' + what + ' dans la réplique. Si l’élève doit le retrouver à l’oreille, retirer cette étiquette.' }] : [];
}

/** Dans un tableau de flux, « reçoit » seul peut désigner une autre pièce que « reçoit X et envoie Y ». */
function reviewFlowInstruction(full: string, short: string, support?: StudySupport) {
  if (!support) return;
  const input = /(?<!\p{L})(?:reçoit|reçoivent|reçus?|reçues?|entrées?)(?!\p{L})/iu;
  const output = /(?<!\p{L})(?:envoie(?:nt)?|envoyée?s?|transmet(?:tent)?|sorties?)(?!\p{L})/iu;
  if (!input.test(full) || !output.test(full) || (input.test(short) && output.test(short))) return;
  for (const doc of studyDocuments(support)) {
    if (doc.content.type !== 'table') continue;
    const received = doc.content.columns.find(label => input.test(label));
    const sent = doc.content.columns.find(label => output.test(label));
    if (received && sent && sent !== received) {
      return 'La consigne complète relie « ' + received + ' » et « ' + sent +
        ' ». Vérifier que la consigne courte permet de choisir la ligne en tenant compte des deux colonnes.';
    }
  }
}

// Compare the solved document actually visible at this step, including reused sources.
// Guided practice is legitimate, so this is advisory and never blocks publication.
function revealsSolution(content: StudySupport['content'], visual: LessonVisual) {
  const key = (s: string) => s.normalize('NFC').trim().toLocaleLowerCase('fr');
  if (visual.kind === 'historical_timeline') {
    return content.type === 'timeline' && content.events.some(e =>
      visual.events.some(v => v.year === e.year && key(v.label) === key(e.label)));
  }
  if (visual.kind !== 'learning_activity') return false;
  const a = visual.activity;
  if (content.type === 'chain' && visual.response?.type === 'order') {
    const nodes = [content.start, ...content.links.map(l => l.to)];
    return nodes.length === visual.response.items.length &&
      visual.response.items.every((name, i) => key(name) === key(nodes[i]));
  }
  switch (a.type) {
    case 'visual_cards':
      return content.type === a.type && content.cards.some(c => a.cards.some(v =>
        key(c.label) === key(v.label) && key(c.clue) === key(v.clue) && c.focus === v.focus &&
        JSON.stringify(c.graphic) === JSON.stringify(v.graphic)));
    case 'chart': {
      const target = a.data[a.target];
      return content.type === a.type && content.unit === a.unit &&
        content.data.some(p => p.x === target.x && p.y === target.y) &&
        (a.task === 'read' || a.data.every(p => content.data.some(v => p.x === v.x && p.y === v.y)));
    }
    case 'map':
      return content.type === a.type && content.places.some(p => a.places.some(v =>
        p.lon === v.lon && p.lat === v.lat && key(p.label) === key(v.label)));
    case 'diagram':
      return content.type === a.type && content.image === a.image &&
        JSON.stringify(content.shapes) === JSON.stringify(a.shapes) &&
        content.zones.some(p => a.zones.some(v => p.x === v.x && p.y === v.y && key(p.label) === key(v.label)));
    default: return false;
  }
}

export function reviewWorkshop(path: string, support?: StudySupport, visual?: LessonVisual, maths = false) {
  if (!visual) return [];
  const findings = [];
  if (support && studyDocuments(support).some(doc => revealsSolution(doc.content, visual))) {
    findings.push({ path: path + '.visual', medium: 'documents' as const,
      message: 'Une réponse de l’atelier apparaît dans le document visible à cette étape. Pour un essai autonome, séparer la fiche expliquée de l’exercice ou changer les données.' });
  }
  if (visual.kind === 'learning_activity') {
    const activity = visual.activity;
    const measurement = inspectMeasurement(visual);
    if (measurement?.check?.hidden) findings.push({
      path: path + '.visual.activity.' + (measurement.check.vertex ? 'angles' : 'lengths'), medium: 'diagram' as const,
      message: 'La mesure de ' + measurement.check.target + ' est masquée au départ pour laisser l’élève la trouver. Elle figure dans le corrigé.',
    });
    if (activity.type === 'visual_cards') {
      const group = equivalentChoices(activity, visual.instruction);
      if (group) findings.push({
        path: path + '.visual.activity.cards', medium: 'diagram' as const,
        message: 'Plusieurs étiquettes donnent la même quantité (' + group.join(' = ') + '). Elles sont toutes acceptées pour cette valeur.' +
          (cardChoices(activity).length === group.length
            ? ' Tous les choix sont justes pour cette bande. Ajouter une bande d’une autre valeur pour faire comparer.'
            : ' Demander à l’élève d’expliquer son choix.'),
      });
      activity.cards.forEach((card, i) => {
        const words = (s: string) => ' ' + s.normalize('NFC').toLocaleLowerCase('fr').replace(/[^\p{L}\p{N}]+/gu, ' ').trim() + ' ';
        const answer = words(card.label);
        if (answer.trim() && words(card.clue).includes(answer)) findings.push({
          path: path + '.visual.activity.cards[' + i + '].clue', medium: 'text' as const,
          message: 'L’indice reprend l’étiquette attendue. Vérifier que la fiche demande encore une observation.',
        });
      });
    }
    if (activity.type === 'diagram') {
      activity.zones.forEach((z, i) => {
        const near = activity.zones.findIndex((other, j) => j < i &&
          Math.abs(other.x - z.x) * 3.36 < 44 && Math.abs(other.y - z.y) * 1.96 < 44);
        if (near >= 0) findings.push({
          path: path + '.visual.activity.zones[' + i + ']', medium: 'diagram' as const,
          message: 'Les repères ' + (near + 1) + ' et ' + (i + 1) + ' risquent de se chevaucher sur un petit écran. Espacer les zones ou découper le schéma.',
        });
      });
    }
    findings.push(...reviewInstruction(path + '.visual.instruction', visual.instruction, support, visual));
    const task = visual.response;
    findings.push(...reviewStudyAids(path + '.visual', task ? [visual.instruction, task.prompt] : [visual.instruction], support,
      task?.type === 'short_text' ? task.accepted : [], maths));
    if (task) findings.push(...reviewInstruction(path + '.visual.response.prompt', task.prompt, support, visual));
  }
  return findings;
}

export function contextReview(draft: LessonDraft | MissionDraft) {
  if ('steps' in draft) {
    return draft.steps.flatMap((step, index) => {
      const path = 'steps[' + index + ']';
      const support = step.support ?? findStudySupport(draft.steps, step.support_ref);
      const listening = reviewListeningPair(path, step.instruction, step.instruction_short, support, step.visual);
      const flowInstruction = reviewFlowInstruction(step.instruction, step.instruction_short, support);
      const readings = reviewReadings(path + '.instruction', step.instruction, support);
      const shortReadings = reviewReadings(path + '.instruction_short', step.instruction_short, support);
      const forms = step.answer_forms.map(form => [form.value, form.unit].filter(Boolean).join(' '));
      const answers = [...forms, ...step.answer_synonyms];
      const comparativeAnswer = step.answer_forms.some(form => /^(?:plus|moins|aussi)\s/iu.test(form.value.trim()));
      const comparisonCue = /(?<!\p{L})(?:compar(?:e|er|ez|aison)|plus|moins|aussi|différen(?:ce|te?)s?|écart|évolue|change|variation|monte|descend|par rapport|entre .+ et)(?!\p{L})/iu;
      return [
        ...(flowInstruction ? [{ path: path + '.instruction_short', medium: 'instruction', message: flowInstruction }] : []),
        ...(comparativeAnswer && /\bcompar(?:e|er|ez)\b/iu.test(step.instruction) && !comparisonCue.test(step.instruction_short)
          ? [{ path: path + '.instruction_short', medium: 'instruction', message: 'La réponse attendue est comparative. Vérifier que la consigne courte dit quels éléments comparer et dans quel sens.' }]
          : []),
        ...reviewStudyDocuments(path + '.support', step.support),
        ...reviewMapAnswers(path, step.instruction, support, forms, step.instruction_short, step.answer_synonyms),
        ...reviewQuoteAnswers(path, step.instruction, support, answers, step.instruction_short),
        ...reviewIntervalAnswers(path, step.instruction, support, answers, step.instruction_short),
        ...readings, ...shortReadings.filter(issue => !readings.some(other => other.message === issue.message)),
        ...reviewWorkshop(path, support, step.visual),
        ...reviewListeningClue(path + '.data_tokens', support, step.data_tokens, [draft.statement_for_child, step.instruction, step.instruction_short].join(' ')),
        ...listening.findings,
        ...reviewInstruction(path, step.instruction + '\n' + step.instruction_short, support, step.visual, draft.statement_for_child, listening.issues),
        ...reviewStudyAids(path, [step.instruction, step.instruction_short], support),
        ...step.hints.flatMap((hint, i) => reviewInstruction(path + '.hints[' + i + ']', hint, support, step.visual, draft.statement_for_child + '\n' + step.instruction)),
        ...(step.review_criteria ?? []).flatMap((criterion, i) =>
          reviewInstruction(path + '.review_criteria[' + i + ']', criterion, support, step.visual, draft.statement_for_child + '\n' + step.instruction)),
        ...reviewInstruction(path + '.self_check', step.self_check, support, step.visual, draft.statement_for_child + '\n' + step.instruction),
      ];
    });
  }
  const sources = draft.stopovers;
  const maths = ['maths', 'svt', 'physique_chimie'].includes(draft.subject);
  const stopovers = sources.flatMap((stop, index) => {
    const path = 'stopovers[' + index + ']';
    const answers = [stop.fog_answer].flat();
    const findings = [
      ...reviewStudyDocuments(path + '.support', stop.support),
      ...reviewMapAnswers(path, stop.fog_question, stop.support, answers),
      ...reviewQuoteAnswers(path, stop.fog_question, stop.support, answers),
      ...reviewIntervalAnswers(path, stop.fog_question, stop.support, answers),
      ...reviewReadings(path + '.fog_question', stop.fog_question, stop.support),
      ...reviewInstruction(path + '.fog_question', stop.fog_question, stop.support, undefined, stop.summary),
      ...reviewStudyAids(path + '.fog_question', [stop.fog_question], stop.support, answers, maths),
      ...reviewInstruction(path + '.fog_hint', stop.fog_hint, stop.support, undefined, stop.fog_question + '\n' + stop.summary),
    ];
    findings.push(...reviewWorkshop(path, stop.support, stop.visual, maths));
    return findings;
  });
  function reviewFinal(path: string, title: string | undefined, fields: Record<string, string>) {
    const support = findStudySupport(sources, title);
    return Object.entries(fields).flatMap(([field, text]) => {
      const fieldPath = path + '.' + field;
      const findings = reviewInstruction(fieldPath, text, support);
      if (!support && field === 'hint_level_2' && !findings.length &&
          /(?:sur|dans) (?:le |la |ce |cette |un |une )(?:nouveau |nouvelle |premier |première |second |seconde )?(?:panneau|tableau|chaîne|dessin|partition)\b/iu.test(text)) {
        findings.push({ path: fieldPath, medium: 'documents', message: 'L’indice demande de retrouver un repère sur un document.' });
      }
      return findings.map(finding => ({ ...finding, message: support
        ? 'Vérifier le document choisi dans support_ref. ' + finding.message
        : finding.message + ' Pour afficher le document à côté de la phrase, donner son titre principal dans support_ref. Pour un rappel de mémoire, reformuler la consigne.' }));
    });
  }
  const statements = draft.true_or_trap.flatMap(({ statement, explanation, support_ref }, i) => {
    const path = 'true_or_trap[' + i + ']';
    return [...reviewFinal(path, support_ref, { statement, explanation }),
      ...reviewStudyAids(path + '.statement', [statement], findStudySupport(sources, support_ref))];
  });
  const { wrong_claim, hint_level_2, reveal, victory_reply, support_ref, correction_keywords } = draft.role_reversal;
  return [...stopovers, ...statements, ...reviewFinal('role_reversal', support_ref, { wrong_claim, hint_level_2, reveal, victory_reply }),
    ...reviewStudyAids('role_reversal.wrong_claim', [wrong_claim], findStudySupport(sources, support_ref), correction_keywords, maths)];
}
