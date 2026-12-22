import { z } from 'zod';
import { checkBars } from './bar-model';
import { demoSpeech, demonstrationSchema, type Demonstration } from './demonstration';
import { text } from './plain-text';
import { transferSchema } from './practice';
import { NEEDS_THE_LESSON_ON_SCREEN } from './recall';

export const recallDays = [1, 7, 30] as const;
export const discoveryKey = (s: string) =>
  s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[!?.,;:]+$/u, '')
    .replace(/\s+/gu, ' ')
    .trim();
const apply = {
  application: text(145)
    .optional()
    .describe(
      'Un geste à essayer ou une question concrète à expliquer dans sa tête, sans confidence ni réponse à saisir.'
    ),
  application_example: text(170)
    .optional()
    .describe(
      'Un exemple de raisonnement pour application. Se découvre sur demande après réflexion, sans note.'
    ),
};

function checkApplication(
  d: {
    application?: string;
    application_example?: string;
    answer: string;
    question: string;
    explanation: string;
  },
  ctx: z.RefinementCtx
) {
  if (!d.application_example) return;
  const prompt = discoveryKey(d.application ?? '');
  const model = discoveryKey(d.application_example);
  if (!prompt || prompt === discoveryKey(d.question) || NEEDS_THE_LESSON_ON_SCREEN.test(prompt))
    ctx.addIssue({
      code: 'custom',
      path: ['application'],
      message: 'Préparer une situation concrète autonome et différente de la première question.',
    });
  if (
    !model ||
    NEEDS_THE_LESSON_ON_SCREEN.test(model) ||
    [prompt, discoveryKey(d.answer), discoveryKey(d.explanation)].includes(model)
  )
    ctx.addIssue({
      code: 'custom',
      path: ['application_example'],
      message: 'Donner un exemple de raisonnement différent de la consigne et du corrigé.',
    });
}

export const discoverySchema = z
  .object({
    question: text(160).describe(
      'Une situation concrète qui donne envie de deviner, compréhensible avant le cours.'
    ),
    guesses: z
      .array(text(65))
      .min(2)
      .max(3)
      .describe('Deux ou trois hypothèses plausibles, dont une seule est juste.'),
    answer: text(65).describe('Recopier exactement une des hypothèses.'),
    explanation: text(200).describe(
      'Expliquer ce que l’on observe et pourquoi. Corriger l’intuition avec bienveillance.'
    ),
    usefulness: text(145).describe('Ce que cette idée permet réellement de décider, expliquer ou faire.'),
    demonstration: demonstrationSchema.optional(),
    ...apply,
  })
  .strict()
  .superRefine((d, ctx) => {
    checkApplication(d, ctx);
    checkBars(d, ctx);
    if (
      !discoveryKey(d.question) ||
      d.guesses.some((g) => !discoveryKey(g)) ||
      new Set(d.guesses.map(discoveryKey)).size !== d.guesses.length ||
      !d.guesses.includes(d.answer)
    )
      ctx.addIssue({
        code: 'custom',
        path: ['guesses'],
        message: 'Prévoir des hypothèses distinctes et une réponse exacte parmi elles.',
      });
    if (NEEDS_THE_LESSON_ON_SCREEN.test(d.question))
      ctx.addIssue({
        code: 'custom',
        path: ['question'],
        message: 'La question doit se comprendre avant de voir la fiche.',
      });
    if (discoveryKey(d.explanation) === discoveryKey(d.usefulness))
      ctx.addIssue({
        code: 'custom',
        path: ['usefulness'],
        message: 'Donner une utilisation concrète différente de l’explication.',
      });
  })
  .describe(
    'Une seule hypothèse facultative, sans note. Pour un devoir, utiliser un autre exemple sans révéler la solution.'
  );

// Un repère est une citation de la question, jamais un deuxième texte à
// dicter. Le dessin ne peut reprendre que les mesures de ce même énoncé.
function checkHintFocus(
  card: {
    question: string;
    hint?: string;
    hint_focus?: string;
    demonstration?: Demonstration;
    answer: string;
    distractors: { answer: string }[];
  },
  ctx: z.RefinementCtx
) {
  const { question, hint_focus: cue, demonstration: d } = card;
  if (cue === undefined) return;
  const report = (message: string) => ctx.addIssue({ code: 'custom', path: ['hint_focus'], message });
  const at = question.indexOf(cue);
  const word = /[\p{L}\p{M}\p{N}]/u;
  if (
    !card.hint ||
    at < 0 ||
    !word.test(cue) ||
    at !== question.lastIndexOf(cue) ||
    discoveryKey(cue) === discoveryKey(question) ||
    (word.test(cue[0]) && word.test(question[at - 1] ?? '')) ||
    (word.test(cue.at(-1)!) && word.test(question[at + cue.length] ?? ''))
  ) {
    report('Avec hint, recopier un court passage exact et unique de la question, sans couper les mots.');
  }
  const tokens = (s: string) => ' ' + (discoveryKey(s).match(/[\p{L}\p{M}\p{N}]+/gu) ?? []).join(' ') + ' ';
  const highlighted = tokens(cue);
  if (
    [card.answer, ...card.distractors.map((o) => o.answer)].some((label) =>
      highlighted.includes(tokens(label))
    )
  ) {
    report('Souligner ce qui aide à réfléchir sans désigner un des choix.');
  }
  if (d?.type === 'perimeter') {
    const expected = [d.width, d.height, ...(d.opening ? [d.opening] : [])];
    const lengths = [...question.matchAll(/(?<![\p{L}\p{N}.,])(\d+)\s*(cm|m)(?![\p{L}\p{N}])/gu)];
    if (
      lengths.length !== expected.length ||
      lengths.some(([, n, u], i) => Number(n) !== expected[i] || u !== d.unit)
    )
      report(
        'Pour tracer le rectangle dans l’indice, indiquer dans la question la largeur, la hauteur puis l’éventuelle ouverture, chaque fois avec son unité.'
      );
  }
}

const situation = transferSchema
  .safeExtend({
    hint: text(130)
      .optional()
      .describe(
        'Une piste à la demande avant les choix. Évoquer un premier geste sans donner de solution, sans renvoyer à un document.'
      ),
    hint_focus: text(42)
      .optional()
      .describe(
        'Avec hint, court fragment exact et unique de question à souligner uniquement sur demande. Pour perimeter, les mesures suivies de leur unité doivent figurer dans l’ordre du dessin.'
      ),
    demonstration: demonstrationSchema.optional(),
    ...apply,
  })
  .superRefine(checkHintFocus)
  .superRefine(checkBars)
  .superRefine(checkApplication)
  .describe('Un rappel autonome. Garder la démonstration pour la correction.');

const retrySchema = situation.safeExtend({
  link: text(150).describe(
    'Une phrase sur le raisonnement commun aux deux exemples, à découvrir après le nouvel essai.'
  ),
});

const revisitCard = situation.safeExtend({
  bridge: text(160)
    .optional()
    .describe(
      'À J+7 ou J+30 seulement. Quel geste ou quelle idée relie la question principale précédente à celle-ci ? Donner une méthode réutilisable après comparaison, sans dévoiler la suite.'
    ),
  retry: retrySchema
    .optional()
    .describe(
      'Un autre exemple de même difficulté pour réessayer après une erreur ou une aide. Changer les données ou le contexte en gardant la méthode. Aucun rappel supplémentaire.'
    ),
});

export type RevisitSituation = z.infer<typeof situation>;
export type Retry = z.infer<typeof retrySchema>;

export const revisitsSchema = z
  .array(revisitCard)
  .length(3)
  .superRefine((cards, ctx) => {
    const seen = new Set<string>();
    function check(card: RevisitSituation, path: (string | number)[]) {
      const question = discoveryKey(card.question);
      if (!question || seen.has(question) || NEEDS_THE_LESSON_ON_SCREEN.test(card.question))
        ctx.addIssue({
          code: 'custom',
          path: [...path, 'question'],
          message: 'Chaque rappel doit être inédit et se comprendre sans le document initial.',
        });
      const choices = [card.answer, ...card.distractors.map((o) => o.answer)].map(discoveryKey);
      if (new Set(choices).size !== choices.length || choices.some((v) => !v))
        ctx.addIssue({
          code: 'custom',
          path: [...path, 'distractors'],
          message: 'Proposer des réponses distinctes.',
        });
      seen.add(question);
    }
    cards.forEach((card, i) => {
      check(card, [i]);
      if (card.bridge !== undefined) {
        const idea = discoveryKey(card.bridge);
        const previous = cards[i - 1];
        if (
          !previous ||
          !idea ||
          NEEDS_THE_LESSON_ON_SCREEN.test(idea) ||
          [previous, card].some((q) =>
            [q.question, q.answer, q.explanation, q.hint, q.retry?.link].some(
              (t) => t && discoveryKey(t) === idea
            )
          )
        )
          ctx.addIssue({
            code: 'custom',
            path: [i, 'bridge'],
            message:
              'Relier deux rappels successifs à partir du deuxième, sans recopier une réponse, une piste ou une correction.',
          });
      }
      if (!card.retry) return;
      check(card.retry, [i, 'retry']);
      const link = discoveryKey(card.retry.link);
      if (
        !link ||
        NEEDS_THE_LESSON_ON_SCREEN.test(card.retry.link) ||
        [card, card.retry].some((q) =>
          [q.question, q.explanation, q.answer, q.hint].some((t) => t && discoveryKey(t) === link)
        )
      )
        ctx.addIssue({
          code: 'custom',
          path: [i, 'retry', 'link'],
          message: 'Expliquer le point commun sans recopier la question, l’indice ou la correction.',
        });
    });
  })
  .describe(
    'Trois questions autonomes sur la même notion. Dans l’ordre, rappel à J+1, application à J+7, nouvelle situation à J+30. Un seul choix juste par question.'
  );
export type Discovery = z.infer<typeof discoverySchema>;
export type Revisits = z.infer<typeof revisitsSchema>;

export function previewSequence({ discovery: d, revisits }: { discovery?: Discovery; revisits?: Revisits }) {
  return {
    ...(d && {
      before: { question: d.question, guesses: d.guesses, graded: false },
      after: {
        answer: d.answer,
        explanation: d.explanation,
        usefulness: d.usefulness,
        application: d.application,
        ...(d.application_example && { application_example: d.application_example }),
        ...(d.demonstration && { demonstration: d.demonstration }),
      },
    }),
    ...(revisits && { reviews: revisits.map((card, i) => ({ target_day: recallDays[i], ...card })) }),
  };
}

export function sequenceSpeech({ discovery: d, revisits }: { discovery?: Discovery; revisits?: Revisits }) {
  function speech(q: RevisitSituation) {
    return [
      q.question,
      q.answer,
      q.explanation,
      ...(q.hint ? [q.hint] : []),
      ...(q.application ? [q.application] : []),
      ...(q.application_example ? [q.application_example] : []),
      ...demoSpeech(q.demonstration),
      ...q.distractors.flatMap((o) => [o.answer, o.feedback]),
    ];
  }
  return [
    ...(d
      ? [
          d.question,
          ...d.guesses,
          d.explanation,
          d.usefulness,
          ...demoSpeech(d.demonstration),
          ...(d.application ? [d.application] : []),
          ...(d.application_example ? [d.application_example] : []),
        ]
      : []),
    ...(revisits ?? []).flatMap((q) => [
      ...speech(q),
      ...(q.bridge ? [q.bridge] : []),
      ...(q.retry ? [...speech(q.retry), q.retry.link] : []),
    ]),
  ];
}
