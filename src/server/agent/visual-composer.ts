import { z } from 'zod';
import { diagram, map, studyChart, studyChain, studyDiagram } from '@/engines/lesson-visual/activities/schema';
import { chartMeasure, chartNumber } from '@/engines/lesson-visual/activities/chart-reading';
import { bandErrors, equivalentChoices, readBand } from '@/engines/lesson-visual/activities/fraction-cards';
import { visualCards } from '@/engines/lesson-visual/activities/visual-cards';
import { historyYear } from '@/engines/lesson-visual/historical-date';
import { lessonVisualSchema } from '@/engines/lesson-visual/recipe';
import { collegeSubjects, needsSubjectName } from '@/shared/agent/college-subjects';
import { memoryAidSchema } from '@/shared/agent/memory-aid';
import { text } from '@/shared/agent/plain-text';
import { missionDraftSchema } from '@/shared/agent/schema';
import { studySupportSchema } from '@/shared/agent/study-support';
import { visualExamples } from './visual-examples';

const timeline = z.object({
  type: z.literal('timeline'),
  period: z.enum(['century', 'millennium']),
  events: z.array(z.object({ year: historyYear, label: text(56).regex(/^[^\p{Cc}]+$/u) }).strict()).min(2).max(5),
}).strict().refine(t => new Set(t.events.map(e => e.year)).size === t.events.length &&
  new Set(t.events.map(e => e.label)).size === t.events.length, 'Choisir des dates et des événements distincts.');

const chart = studyChart.safeExtend({
  task: z.enum(['read', 'plot']),
  target_x: z.number().describe('Abscisse du point à lire ou à placer, dans l’unité de l’axe horizontal.'),
}).superRefine((c, ctx) => {
  if (!c.data.some(p => p.x === c.target_x)) ctx.addIssue({
    code: 'custom', path: ['target_x'], message: 'Choisir une abscisse présente dans data.',
  });
  if (axisLabel(c).length > 48) ctx.addIssue({
    code: 'custom', path: ['x_label'], message: 'Raccourcir le titre. Avec son unité entre parenthèses, il doit tenir en 48 caractères.',
  });
});

function axisLabel(c: { x_label: string; x_unit: string }) {
  return c.x_unit ? c.x_label + ' (' + c.x_unit + ')' : c.x_label;
}

const chain = studyChain.refine(c => {
  const names = [c.start, ...c.links.map(l => l.to)];
  return names.every(n => n.length <= 48) && new Set(names.map(n => n.toLocaleLowerCase('fr'))).size === names.length;
}, 'Pour remettre les étapes dans l’ordre, donner à chaque cadre un nom distinct de 48 caractères au plus.');

const documentSchema = z.object({
  title: text(80),
  context: text(320).describe('Repère pour comprendre le document expliqué dans la leçon.'),
  source: text(160).optional(),
  memory_aid: memoryAidSchema.optional(),
  material: z.discriminatedUnion('type', [visualCards, map, studyDiagram, chart, timeline, chain]),
}).strict().superRefine(({ material }, ctx) => {
  if (material.type !== 'visual_cards') return;
  for (const { index, message } of bandErrors(material)) {
    ctx.addIssue({ code: 'custom', path: ['material', 'cards', index, 'label'], message });
  }
});
export type VisualDocument = z.infer<typeof documentSchema>;
type Material = VisualDocument['material'];

export const composeVisualRequest = z.object({
  subject: z.enum([...collegeSubjects, 'autre']),
  document: documentSchema.optional().describe('Sans document, obtenir un exemple modifiable pour cette matière.'),
  include_preview: z.boolean().optional().describe('Par défaut, joindre le document expliqué puis l’atelier avant réponse.'),
}).strict();

export function composerGuide(subject?: keyof typeof visualExamples) {
  return {
    tool: 'compose_visual_activity',
    formats: ['visual_cards', 'diagram', 'map', 'timeline', 'chart', 'chain'],
    usage: 'Appeler avec subject pour un modèle. Adapter document et rappeler avec subject et document. Chaque format est ouvert à toutes les matières.',
    examples: (subject ? [subject] : [...collegeSubjects, 'autre'] as const).map(key => {
      const doc = visualExamples[key];
      return { subject: key, title: doc.title, format: doc.material.type };
    }),
  };
}

function cardHints(material: Extract<Material, { type: 'visual_cards' }>) {
  const motif = material.cards[0].graphic?.type;
  if (motif && material.cards.every(card => card.graphic?.type === motif)) {
    switch (motif) {
      case 'fraction': return ['Compte toutes les parts égales.', 'Compte les parts hachurées.', 'Explique à quoi correspondent les deux nombres.'];
      case 'clock': return ['Repère la petite aiguille.', 'Regarde où pointe la grande aiguille.', 'Explique comment tu lis les heures et les minutes.'];
      case 'angle': return ['Regarde la partie colorée.', 'Compare son ouverture au coin d’une feuille.', 'Explique ce que tu remarques.'];
      case 'rhythm': return ['Suis les ronds de gauche à droite.', 'Distingue les sons des silences.', 'Indique les temps qui t’ont guidé.'];
      case 'route': return ['Repère le départ.', 'Suis chaque flèche dans son sens.', 'Décris le déplacement qui t’a aidé.'];
      case 'composition': return ['Repère la ligne d’horizon.', 'Observe la place du ciel et du soleil.', 'Décris le détail qui t’a guidé.'];
    }
  }
  return ['Choisis une fiche.', 'Repère un détail qui la distingue.', 'Explique le lien avec ton étiquette.'];
}

function pair(material: Material) {
  const workshop = (instruction: string, activity: unknown) =>
    lessonVisualSchema.parse({ version: 1, kind: 'learning_activity', instruction, activity });
  switch (material.type) {
    case 'chain':
      return {
        content: material,
        visual: lessonVisualSchema.parse({
          version: 1, kind: 'learning_activity', instruction: 'Déplace les étiquettes avec les flèches.',
          activity: { type: 'practice' },
          response: { type: 'order', prompt: 'Remets les étapes dans l’ordre.', items: [material.start, ...material.links.map(l => l.to)] },
        }),
        question: 'Pourquoi cette étape vient-elle avant la suivante ?',
        hints: ['Choisis deux étapes voisines.', 'Imagine leur ordre inversé.', 'Explique ce qui doit arriver en premier.'],
      };
    case 'timeline': {
      const { period, ...content } = material;
      return { content, visual: lessonVisualSchema.parse({
        version: 1, kind: 'historical_timeline', events: content.events, period,
      }), question: 'Comment as-tu classé les événements ?',
        hints: ['Choisis deux événements.', 'Compare leurs dates.', 'Explique lequel vient avant l’autre.'] };
    }
    case 'chart': {
      const { task, target_x, ...content } = material;
      const { x_unit, ...series } = content;
      const target = series.data.findIndex(p => p.x === target_x);
      const activity = { ...series, x_label: axisLabel(content), target, task };
      const { x, y } = series.data[target];
      const bottom = chartMeasure(x, x_unit), height = chartMeasure(y, series.unit);
      const inUnit = series.unit ? ' en ' + series.unit : '';
      const start = 'Repère ' + bottom + ' en bas du graphique.';
      if (task === 'read') {
        // When x and y coincide, refer to the highlighted tick without printing the answer in a hint.
        const locator = x === y ? 'le repère encadré' : bottom;
        return { content, visual: workshop(start + ' Lis la hauteur du point' + inUnit + '.', activity),
          exercise: {
            kind: 'answer', instruction: 'Pour ' + locator + ', quelle valeur lis-tu' + inUnit + ' ?',
            instruction_short: 'Lis la valeur pour ' + locator + '.',
            hints: ['Cherche ' + locator + ' en bas.', 'Remonte jusqu’au point.', 'Va vers la gauche sans changer de hauteur.'],
            self_check: 'As-tu lu la hauteur du bon point ?',
            answer_forms: [{ value: chartNumber(y), unit: series.unit }],
            parent_key: 'Le point indique ' + height + ' pour ' + bottom + ' sur l’axe du bas.',
            notebook_line_model: 'Pour ' + locator + ', je lis …' + (series.unit ? ' ' + series.unit : '') + '.',
          } };
      }
      return { content, visual: workshop('Place le point avec ' + bottom + ' en bas et ' + height + ' à gauche.', activity),
        exercise: {
          kind: 'plan_question', instruction: 'Comment as-tu placé le point sur le graphique ?',
          instruction_short: 'Comment as-tu placé le point ?',
          hints: [start, 'Repère ' + height + ' à gauche.', 'Cherche où la verticale et l’horizontale se croisent.'],
          review_criteria: ['Je nomme les deux repères.', 'J’explique comment trouver leur croisement.'],
          self_check: 'Mon point est-il au croisement des deux lignes ?',
          answer_forms: [],
          parent_key: 'Le point est au croisement de la verticale qui passe par ' + bottom +
            ' et de l’horizontale qui passe par ' + height + '. Accepter une explication avec les mots de l’élève.',
          notebook_line_model: 'Je pars de … en bas et de … à gauche. Je place le point …',
        } };
    }
    case 'diagram': {
      const { description: _description, ...activity } = material;
      return { content: material, visual: workshop('Associe chaque étiquette à sa place sur le dessin.', diagram.parse(activity)),
        question: 'Quel détail justifie ton placement ?',
        hints: ['Choisis une étiquette.', 'Observe la forme autour du repère.', 'Explique le lien avec le nom choisi.'] };
    }
    case 'map':
      return { content: material, visual: workshop('Place chaque nom sur la carte.', material),
        question: 'Comment as-tu repéré un lieu ?',
        hints: ['Choisis un lieu.', 'Cherche un autre repère proche.', 'Décris leur position l’un par rapport à l’autre.'] };
    case 'visual_cards': {
      const equivalents = equivalentChoices(material, '');
      const instruction = equivalents ? 'Choisis une étiquette juste. Plusieurs réponses peuvent convenir.'
        : 'Choisis l’étiquette qui convient à chaque fiche.';
      const visual = workshop(instruction, material);
      const readings = material.cards.map(readBand);
      if (readings.every(r => r && r.blank === readings[0]?.blank)) {
        const part = readings[0]?.blank ? 'non hachurées' : 'hachurées';
        const expected = readings.map(r => r?.expected).join(', ');
        return { content: material, visual, exercise: {
          kind: 'plan_question', instruction: 'Choisis une bande. Comment as-tu trouvé sa fraction ?',
          instruction_short: 'Comment as-tu trouvé la fraction ?',
          hints: ['Compte toutes les parts égales.', 'Compte les parts ' + part + '.',
            'Quel nombre va en haut de la fraction ? Et en bas ?'],
          review_criteria: ['Je donne le nombre total de parts.', 'Je dis combien de parts sont ' + part + '.'],
          self_check: 'Ai-je expliqué les deux nombres de ma fraction ?',
          answer_forms: [],
          parent_key: 'Dans l’ordre des bandes, les parts ' + part + ' donnent ' + expected +
            '. Accepter les fractions équivalentes. Vérifier que l’élève distingue le nombre de parts retenues du total.',
          notebook_line_model: 'Je compte … parts ' + part + ' sur … parts égales. Cela donne …',
        } };
      }
      return { content: material, visual, question: 'Pourquoi as-tu choisi cette étiquette ?', hints: cardHints(material) };
    }
  }
}

export function composeVisualActivity(args: z.infer<typeof composeVisualRequest>) {
  const document = documentSchema.parse(args.document ?? visualExamples[args.subject]);
  const { material, memory_aid, ...heading } = document;
  const paired = pair(material);
  const { content, visual } = paired;
  const support = studySupportSchema.parse({ ...heading, content });
  const step = missionDraftSchema.shape.steps.element.parse({
    required_supports: ['activity', ...(['map', 'timeline', 'diagram', 'chart'].includes(material.type) ? [material.type] : [])],
    ...(memory_aid && { memory_aid }), visual, starter: '', starter_bivouac: '', data_tokens: [], bricks: [], answer_synonyms: [],
    ...('exercise' in paired ? paired.exercise : {
      kind: 'plan_question', instruction: paired.question, instruction_short: paired.question, hints: paired.hints,
      review_criteria: ['Je cite un détail précis.', 'Je relie ce détail à mon choix.'],
      self_check: 'Mon indice explique-t-il mon choix ?', answer_forms: [],
      parent_key: 'Accepter toute justification qui cite un détail observable et explique le choix. Vérifier ce détail sur la fiche expliquée.',
      notebook_line_model: 'J’ai choisi … parce que j’ai remarqué …',
    }),
  });
  return {
    subject: args.subject, example: !args.document, document, lesson: { support, ...(memory_aid && { memory_aid }) }, mission_step: { ...step, visual },
    draft_guidance: [
      'Vérifier la matière autorisée avec list_subjects pour cet enfant et ce type de brouillon.',
      ...(args.subject === 'autre' ? ['La catégorie autre est réservée aux devoirs. Pour une leçon, choisir la matière du catalogue correspondante.'] : []),
      ...(needsSubjectName(args.subject) ? ['Préciser la langue ou l’enseignement dans subject_name du brouillon.'] : []),
      ...(args.subject === 'cultures_europeennes' ? ['Préciser subject_name pour une référence au programme.'] : []),
    ],
    usage: 'Utiliser lesson.support dans une escale de découverte. Pour l’entraînement, utiliser mission_step dans steps ou son visual dans une autre escale. Séparer la fiche expliquée de la question. Un éventuel document.memory_aid accompagne le bilan et la correction. Adapter les indices et essayer le brouillon en dry_run.',
  };
}
