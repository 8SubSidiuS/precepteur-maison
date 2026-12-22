import { z } from 'zod';
import { barFields, barSolution } from './bar-model';
import { text } from './plain-text';
import { NEEDS_THE_LESSON_ON_SCREEN } from './recall';

// Le moteur dessine la figure et calcule les valeurs intermédiaires. Le MCP
// ne fournit ni code, ni coordonnées de pixels, ni résultats intermédiaires.
const perimeter = z
  .object({
    type: z.literal('perimeter'),
    width: z.number().int().min(1).max(50).describe('Longueur du côté horizontal.'),
    height: z.number().int().min(1).max(50).describe('Longueur du côté vertical.'),
    unit: z.enum(['cm', 'm']),
    opening: z
      .number()
      .int()
      .min(1)
      .max(49)
      .optional()
      .describe('Éventuel passage à laisser libre sur le côté horizontal.'),
  })
  .strict();

const frame = z
  .object({
    label: text(32).describe('Nom court de la situation ou du geste.'),
    text: text(114).describe('Un exemple concret ou une seule action.'),
    focus: text(32).optional().describe('Fragment exact et unique de text à mettre en évidence.'),
    result: text(110).describe('Conséquence observable de ce changement.'),
  })
  .strict();

const nextCaseSchema = z
  .object({
    text: text(135).describe('Un exemple inédit, dans un autre contexte, sans nommer la réponse.'),
    question: text(100).describe('Une question dont les deux choix sont les labels des cas précédents.'),
    focus: text(32).describe('Fragment précis et unique du nouvel exemple, à souligner sur demande.'),
    answer: text(32).describe('Recopier le label qui convient à ce nouveau cas.'),
    result: text(160).describe(
      'Relier le détail décisif à la bonne méthode et expliquer pourquoi l’autre ne convient pas.'
    ),
  })
  .strict();

const challengeSchema = z
  .object({
    question: text(120).describe(
      'Une question qui permet de choisir entre les deux situations à partir de leur texte seul.'
    ),
    answer: text(32).describe(
      'Recopier le label de la seule situation qui convient. Les deux labels restent cachés jusqu’à la correction.'
    ),
    next_case: nextCaseSchema
      .optional()
      .describe(
        'Après les deux exemples corrigés, laisser choisir la méthode sur une situation nouvelle, sans note.'
      ),
    rectangle: z
      .object({
        perimeter: text(32).describe('Label du cas où on mesure le contour.'),
        area: text(32).describe('Label du cas où on mesure la surface.'),
      })
      .strict()
      .optional()
      .describe('Uniquement pour illustrer le périmètre et l’aire du même rectangle après le choix.'),
  })
  .strict()
  .describe(
    'Essai sans note. Pour chaque cas, fournir un focus différent à souligner sur demande et un result qui justifie la méthode.'
  );

const key = (s: string) =>
  s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s.!?]+/gu, ' ')
    .trim();
export const demonstrationSchema = z
  .discriminatedUnion('type', [
    perimeter,
    z
      .object({
        type: z.literal('bars'),
        ...barFields,
        items: z
          .array(frame)
          .min(2)
          .max(4)
          .optional()
          .describe(
            'Étapes facultatives avant de réunir le schéma et son calcul, par exemple pour décrire une expérience.'
          ),
      })
      .strict(),
    z
      .object({
        type: z.literal('compare'),
        items: z.array(frame).length(2),
        challenge: challengeSchema.optional(),
      })
      .strict(),
    z.object({ type: z.literal('steps'), items: z.array(frame).min(2).max(4) }).strict(),
  ])
  .superRefine((d, ctx) => {
    if (d.type === 'perimeter') {
      if (d.opening !== undefined && d.opening >= d.width)
        ctx.addIssue({
          code: 'custom',
          path: ['opening'],
          message: 'L’entrée doit être moins large que le côté horizontal.',
        });
      return;
    }
    if (!d.items) return;
    for (const field of ['label', 'text', 'result'] as const) {
      const keys = d.items.map((i) => key(i[field]));
      if (keys.includes('') || new Set(keys).size !== keys.length)
        ctx.addIssue({
          code: 'custom',
          path: ['items'],
          message: 'Distinguer chaque situation, son titre et sa conséquence.',
        });
    }
    if (d.type === 'compare' && d.challenge) {
      const { question, answer, rectangle } = d.challenge;
      const labels = d.items.map((f) => f.label);
      const next = d.challenge.next_case;
      if (next) {
        const problem = (field: keyof NextCase, message: string) =>
          ctx.addIssue({ code: 'custom', path: ['challenge', 'next_case', field], message });
        if (!labels.includes(next.answer)) problem('answer', 'Choisir l’un des deux titres déjà expliqués.');
        const used = new Set([question, ...d.items.flatMap((f) => [f.text, f.label, f.result])].map(key));
        for (const field of ['text', 'question', 'result'] as const) {
          const value = key(next[field]);
          if (!value || used.has(value) || NEEDS_THE_LESSON_ON_SCREEN.test(value))
            problem(field, 'Écrire un nouveau cas autonome, une question et une justification distinctes.');
          used.add(value);
        }
        if (
          !key(next.focus) ||
          key(next.focus) === key(next.text) ||
          !next.text.includes(next.focus) ||
          next.text.indexOf(next.focus) !== next.text.lastIndexOf(next.focus)
        )
          problem('focus', 'Souligner un seul détail du nouvel exemple.');
      }
      if (!labels.includes(answer))
        ctx.addIssue({
          code: 'custom',
          path: ['challenge', 'answer'],
          message: 'Recopier le titre du cas qui répond à la question.',
        });
      if (
        rectangle &&
        (rectangle.perimeter === rectangle.area ||
          !labels.includes(rectangle.perimeter) ||
          !labels.includes(rectangle.area))
      )
        ctx.addIssue({
          code: 'custom',
          path: ['challenge', 'rectangle'],
          message: 'Associer chacun des deux titres à son dessin, le contour ou la surface.',
        });
      if (
        !key(question) ||
        NEEDS_THE_LESSON_ON_SCREEN.test(question) ||
        d.items.some((f) => [f.text, f.label, f.result].some((t) => key(t) === key(question)))
      )
        ctx.addIssue({
          code: 'custom',
          path: ['challenge', 'question'],
          message: 'Poser une question autonome distincte des deux cas.',
        });
      d.items.forEach((f, i) => {
        const cue = key(f.focus ?? '');
        if (
          !cue ||
          cue === key(f.text) ||
          d.items.some((other, j) => j !== i && key(other.text).includes(cue))
        )
          ctx.addIssue({
            code: 'custom',
            path: ['items', i, 'focus'],
            message: 'Isoler un détail précis qui distingue les deux situations.',
          });
        if (NEEDS_THE_LESSON_ON_SCREEN.test(f.text) || labels.some((t) => key(t) === key(f.text)))
          ctx.addIssue({
            code: 'custom',
            path: ['items', i, 'text'],
            message: 'Écrire un exemple autonome que l’enfant comprend sans le titre.',
          });
      });
    }
    d.items.forEach((f, i) => {
      if (key(f.text) === key(f.result))
        ctx.addIssue({
          code: 'custom',
          path: ['items', i, 'result'],
          message: 'Faire observer une conséquence au lieu de répéter l’exemple.',
        });
      if (f.focus && (!f.text.includes(f.focus) || f.text.indexOf(f.focus) !== f.text.lastIndexOf(f.focus)))
        ctx.addIssue({
          code: 'custom',
          path: ['items', i, 'focus'],
          message: 'Surligner un seul fragment présent une fois dans l’exemple.',
        });
    });
  })
  .describe(
    'Démonstration facultative après la réponse. compare fait varier un seul élément entre deux cas, steps dévoile 2 à 4 gestes, perimeter mesure un tour de rectangle et bars relie les parties au tout.'
  );
export type Demonstration = z.infer<typeof demonstrationSchema>;
export type Perimeter = z.infer<typeof perimeter>;
export type Comparison = Extract<Demonstration, { type: 'compare' }>;
export type Challenge = z.infer<typeof challengeSchema>;
export type NextCase = z.infer<typeof nextCaseSchema>;

export function perimeterSteps({ width, height, unit, opening }: Perimeter) {
  const values = [width, height, width, height];
  const total = 2 * (width + height);
  const frames = values.map((value, i) => {
    const sides = values.slice(0, i + 1);
    const sum = sides.reduce((a, b) => a + b, 0);
    return {
      label: ['En haut', 'À droite', 'En bas', 'À gauche'][i],
      calculation: sides.join(' + ') + (i ? ' = ' + sum : '') + ' ' + unit,
      narration:
        i === 0
          ? 'Le premier côté mesure ' + value + ' ' + unit + '.'
          : 'On ajoute ' +
            value +
            ' ' +
            unit +
            '. ' +
            (i === 3 ? 'Le tour complet mesure ' : 'On arrive à ') +
            sum +
            ' ' +
            unit +
            '.',
    };
  });
  if (opening)
    frames.push({
      label: 'Le passage',
      calculation: total + ' − ' + opening + ' = ' + (total - opening) + ' ' + unit,
      narration:
        'On laisse une ouverture de ' +
        opening +
        ' ' +
        unit +
        '. Il reste ' +
        (total - opening) +
        ' ' +
        unit +
        ' à fermer.',
    });
  return frames;
}

export function demoSpeech(d?: Demonstration): string[] {
  if (!d) return [];
  if (d.type === 'perimeter') return perimeterSteps(d).map((s) => s.narration);
  if (d.type === 'bars')
    return [...(d.items ?? []).flatMap((f) => [f.text, f.result]), barSolution(d).narration];
  if (d.type === 'compare' && d.challenge) {
    const next = d.challenge.next_case;
    // Les deux labels, dont la bonne réponse, ne sont préparés qu'une fois.
    return [
      d.challenge.question,
      ...d.items.flatMap((f) => [f.text, f.label, f.result]),
      ...(next ? [next.text, next.question, next.result] : []),
    ];
  }
  return d.items.flatMap((f) => [f.text, f.result]);
}
