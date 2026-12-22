import { z } from 'zod';
import type { Demonstration } from './demonstration';
import { text } from './plain-text';

// Le modèle ne contient que les données du problème. Le moteur déduit la
// taille des parts, la valeur cherchée, le calcul et sa lecture.
const measure = z.number().int().min(1).max(999);
const count = z.number().int().min(2).max(8);
const part = z
  .object({
    value: measure,
    name: text(22).optional().describe('Nom exact après la mesure dans la question, par exemple sucre.'),
  })
  .strict();
const model = z
  .discriminatedUnion('kind', [
    z.object({ kind: z.literal('sum'), parts: z.array(part).min(2).max(4) }).strict(),
    z.object({ kind: z.literal('missing'), total: measure, known: measure }).strict(),
    z.object({ kind: z.literal('groups'), count, each: measure }).strict(),
    z.object({ kind: z.literal('share'), count, total: measure }).strict(),
  ])
  .superRefine((item, ctx) => {
    if (item.kind === 'share' && item.total % item.count !== 0)
      ctx.addIssue({
        code: 'custom',
        path: ['total'],
        message: 'Prévoir un partage exact en parts entières.',
      });
    if (item.kind === 'missing' && item.known >= item.total)
      ctx.addIssue({
        code: 'custom',
        path: ['known'],
        message: 'La partie connue doit être plus petite que le tout.',
      });
  });
export const barFields = {
  unit: z.enum(['cm', 'm', 'km', 'g', 'kg', 'mL', 'cL', 'L', 's', 'secondes', 'min', '€']),
  model: model.describe(
    'sum additionne 2 à 4 parts, missing cherche le complément, groups répète une mesure et share partage un total à parts égales.'
  ),
};
const definition = z.object(barFields);
export type Bars = z.infer<typeof definition>;

export function quantity(value: number, unit: Bars['unit']) {
  return value + ' ' + (value === 1 && unit === 'secondes' ? 'seconde' : unit);
}

function solve(m: Bars['model']) {
  switch (m.kind) {
    case 'sum': {
      const values = m.parts.map((p) => p.value);
      const total = values.reduce((a, b) => a + b, 0);
      return {
        values,
        total,
        answer: total,
        expression: values.join(' + '),
        speech: values.join(' plus '),
        reason: 'Chaque partie compte dans le total.',
      };
    }
    case 'missing': {
      const answer = m.total - m.known;
      return {
        values: [m.known, answer],
        total: m.total,
        answer,
        expression: m.total + ' − ' + m.known,
        speech: m.total + ' moins ' + m.known,
        reason: 'Pour trouver ce qui manque, enlève la partie connue du total.',
      };
    }
    case 'groups': {
      const total = m.count * m.each;
      return {
        values: Array.from({ length: Math.min(8, m.count) }, () => m.each),
        total,
        answer: total,
        expression: m.count + ' × ' + m.each,
        speech: m.count + ' fois ' + m.each,
        reason: 'Les parts sont égales. Multiplie le nombre de parts par la valeur d’une part.',
      };
    }
    case 'share': {
      const answer = m.total / m.count;
      return {
        values: Array.from({ length: Math.min(8, m.count) }, () => answer),
        total: m.total,
        answer,
        expression: m.total + ' ÷ ' + m.count,
        speech: m.total + ' divisé par ' + m.count,
        reason: 'Le total est partagé en parts égales. On cherche la valeur d’une seule part.',
      };
    }
  }
}

export function barSolution({ model, unit }: Bars) {
  const data = solve(model);
  const answer = quantity(data.answer, unit);
  return {
    ...data,
    answer,
    calculation: data.expression + ' = ' + answer,
    narration: data.reason + ' ' + data.speech + ', cela fait ' + answer + '.',
  };
}

// Les quantités doivent être littéralement présentes et avec leur unité.
// Le nombre de groupes est un entier sans unité, quelle que soit sa place.
export function checkBars(
  item: {
    question: string;
    answer: string;
    guesses?: string[];
    distractors?: { answer: string }[];
    demonstration?: Demonstration;
  },
  ctx: z.RefinementCtx
) {
  if (item.demonstration?.type !== 'bars') return;
  const { model, unit } = item.demonstration;
  const issue = (field: string, message: string) => ctx.addIssue({ code: 'custom', path: [field], message });
  const data = barSolution({ model, unit });
  const asMeasure = (s: string) => s.trim().replace(/^(\d+)\s*/u, '$1 ');
  const choices = (item.guesses ?? [item.answer, ...(item.distractors ?? []).map((d) => d.answer)]).map(
    asMeasure
  );
  if (
    new Set(choices).size !== choices.length ||
    choices.some((choice) => {
      const value = Number(choice.split(' ')[0]);
      return !Number.isSafeInteger(value) || value < 0 || choice !== quantity(value, unit);
    })
  )
    issue(
      item.guesses ? 'guesses' : 'distractors',
      'Donner des choix entiers distincts dans la même unité que le schéma.'
    );
  if (asMeasure(item.answer) !== data.answer)
    issue('answer', 'Faire correspondre la réponse et son unité au calcul du schéma en barres.');
  const question = item.question.normalize('NFC').replace(/\s+/gu, ' ');
  const quantities = [
    ...question.matchAll(
      /(?<![\p{L}\p{N}])(\d+)\s*(secondes?|min|cm|km|kg|mL|cL|L|m|g|s|€)?(?![\p{L}\p{N}])/gu
    ),
  ];
  const amounts = quantities.filter((q) => q[2]);
  const counts = quantities.filter((q) => !q[2]);
  const expected =
    model.kind === 'sum'
      ? model.parts.map((p) => p.value)
      : model.kind === 'missing'
        ? [model.total, model.known]
        : [model.kind === 'share' ? model.total : model.each];
  const repeated = model.kind === 'groups' || model.kind === 'share';
  if (
    /\d[.,]\d|[-−]\s*\d/u.test(question) ||
    (question.match(/\d+/gu) ?? []).length !== quantities.length ||
    (repeated ? counts.length !== 1 || Number(counts[0][1]) !== model.count : counts.length !== 0) ||
    amounts.length !== expected.length ||
    expected.some((n, i) => amounts[i][0].replace(/\s/g, '') !== quantity(n, unit).replace(/\s/g, ''))
  ) {
    issue(
      'demonstration',
      'Reprendre exactement les mesures de la question dans l’ordre, chaque fois avec l’unité. Écrire aussi le nombre de parts en chiffres.'
    );
    return;
  }
  if (model.kind === 'sum') {
    model.parts.forEach(({ name }, i) => {
      if (!name) return;
      const after = question.slice(amounts[i].index! + amounts[i][0].length, amounts[i + 1]?.index);
      const at = after.indexOf(name);
      if (
        at < 0 ||
        !/\p{L}/u.test(name) ||
        /[\p{L}\p{N}]/u.test((after[at - 1] ?? '') + (after[at + name.length] ?? '')) ||
        /\d|[?!]/u.test(name)
      )
        issue('demonstration', 'Recopier le nom de chaque part juste après sa mesure dans la question.');
    });
  }
}
