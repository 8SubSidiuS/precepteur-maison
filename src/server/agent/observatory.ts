import { exerciseReading } from '@/engines/cosmos/exerciseModel';
import type { ObservatoryRecipe } from '@/engines/cosmos/exerciseRecipe';
import { observatoryDraftRequestSchema, observatoryMissionSchema, type MissionDraft, type ObservatoryDraftRequest } from '@/shared/agent/schema';

type Step = MissionDraft['steps'][number];

/** Older stores hashed the parsed wire request, including explicit false and null options. */
export function legacyObservatoryInputs(request: ObservatoryDraftRequest) {
  const inputs: ObservatoryDraftRequest[] = [];
  for (const due_on of request.due_on == null ? [undefined, null] : [request.due_on]) {
    for (const replaces_draft_id of request.replaces_draft_id == null ? [undefined, null] : [request.replaces_draft_id]) {
      for (const dry_run of [undefined, false]) {
        // Parsing reproduces the original schema's key order before JSON serialization.
        inputs.push(observatoryDraftRequestSchema.parse({ ...request, dry_run, due_on, replaces_draft_id }));
      }
    }
  }
  return inputs;
}

function step(kind: Step['kind'], instruction: string, short: string, hints: string[], selfCheck: string, parentKey: string): Step {
  return {
    kind, instruction, instruction_short: short, starter: '', starter_bivouac: '',
    data_tokens: [], bricks: [], hints, self_check: selfCheck,
    answer_forms: [], answer_synonyms: [], parent_key: parentKey, notebook_line_model: 'Mon idée · [ ___ ]',
  };
}

/** The original v1 galaxy drafts named the horizon without numbering the trial. */
export function galaxyStatement(recipe: Extract<ObservatoryRecipe, { scene: 'andromede' }>) {
  return `La Voie lactée et Andromède se rapprochent aujourd’hui. Tu vas suivre un futur possible pendant ${recipe.billions_of_years} milliards d’années. Sur la carte, suis leurs centres.`;
}

export function generateObservatoryMission(request: ObservatoryDraftRequest) {
  const recipe = request.observatory;
  const reading = exerciseReading(recipe);
  const common = { ...request, subject: 'physique_chimie', exercise_reference: 'Observatoire',
    homework_mode: 'exercise', parent_coaching: ['Laissez votre enfant faire une prédiction, puis rejouer la scène.'] };
  if (recipe.scene === 'ballon') {
    const world = recipe.world === 'earth' ? 'sur Terre' : 'sur la Lune';
    const measure = step('answer', 'Relève la durée de chute en secondes.', 'Lis la durée au premier contact.',
      ['Que regardes-tu au moment du lâcher ?', 'Quand le bas du ballon touche-t-il le sol ?', 'Quelle durée lis-tu au premier contact ?'],
      'As-tu lu le chronomètre quand le ballon touche le sol ?',
      `Premier contact à ${reading.value} s, au centième de seconde près dans le modèle.`);
    measure.notebook_line_model = 'Durée de la chute · [ ___ ] s';
    measure.answer_forms = [reading];
    return observatoryMissionSchema.parse({ ...common, title: 'Chronomètre la chute du ballon',
      statement_for_child: `Un ballon est lâché ${world}, à ${recipe.height_cm} cm du sol. Il part sans élan. Dans cette expérience, on enlève l’air. Les marques indiquent sa position à intervalles de temps égaux.`,
      steps: [
        step('plan_question', 'Imagine comment la vitesse du ballon va changer.', 'Imagine sa vitesse pendant la chute.',
          ['Que fait le ballon dans ta main ?', 'Que fera-t-il quand tu le lâcheras ?', 'Tombera-t-il toujours aussi vite ?'],
          'As-tu écrit ce que tu imagines avant le lâcher ?', 'Acceptez toutes les idées de départ. Comparez-les ensuite à la chute.'),
        measure,
        step('plan_question', 'Explique ce que montre l’écart entre les marques.', 'Explique l’écart entre les marques.',
          ['Où sont les premières marques ?', 'Leur écart change-t-il ?', 'Le temps entre deux marques est-il toujours le même ?'],
          'Ton explication parle-t-elle de deux marques du dessin ?',
          'Le ballon parcourt de plus en plus de distance pendant des durées égales. Il accélère.'),
      ] });
  }
  const count = step('answer', 'Compte les centres des grandes galaxies à la fin.', 'Compte les centres à la fin.',
    ['Où sont les centres au départ ?', 'Quelle date indique le film ?', 'Quels centres distingues-tu encore tout à la fin ?'],
    'As-tu compté les centres à la date demandée ?',
    `Le modèle compte ${reading.value === '1' ? 'un centre commun' : 'deux centres distincts'} à la date choisie.`);
  count.notebook_line_model = 'Centres visibles · [ ___ ]';
  count.answer_forms = [reading];
  return observatoryMissionSchema.parse({ ...common, title: 'Suis les centres des galaxies',
    statement_for_child: `${recipe.trial === 1 ? 'Premier' : 'Second'} essai. ${galaxyStatement(recipe)}`,
    steps: [
      step('plan_question', 'Imagine où seront les deux centres à la fin.', 'Imagine où seront les deux centres.',
        ['Où sont les galaxies au départ ?', 'Quels chemins imagines-tu ?', 'Que voudrais-tu vérifier ?'],
        'As-tu donné ton idée avant de voir le film ?', 'Acceptez toutes les idées de départ.'),
      count,
      step('plan_question', 'Explique si cet essai suffit pour connaître notre avenir.', 'Explique ce que cet essai nous apprend.',
        ['Ce film montre-t-il une observation ou un calcul ?', 'Sait-on exactement comment les galaxies bougent de côté ?', 'Que pourrait-on changer dans un autre essai ?'],
        'Que se passerait-il si les galaxies partaient avec une vitesse différente ?',
        'Il s’agit d’un scénario calculé. Les incertitudes sur les masses et les mouvements permettent plusieurs futurs.'),
    ] });
}
