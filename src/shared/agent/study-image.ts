import { z } from 'zod';
import { text } from './plain-text';

export const studyImageId = z.string().regex(/^[a-f0-9]{64}$/u);
export const imageOrigin = z.enum(['document', 'collection', 'illustration']);
export const imageCredit = z
  .object({
    origin: imageOrigin,
    title: text(80),
    creator: text(120),
    source: text(180),
    rights: text(120),
    page: z.number().int().positive().max(2000).optional(),
    license_url: z
      .url({ protocol: /^https$/ })
      .max(600)
      .optional(),
    source_url: z
      .url({ protocol: /^https$/ })
      .max(600)
      .optional(),
    date: text(60).optional(),
    publication_date: text(60).optional().describe('Date de publication si elle diffère de la prise de vue.'),
    unknowns: text(200)
      .optional()
      .describe('Préciser une information importante que la source ne donne pas.'),
  })
  .strict();

export const imageContent = z
  .object({
    type: z.literal('image'),
    asset: studyImageId.describe('Identifiant immuable renvoyé par prepare_study_image.'),
    description: text(700).describe(
      'Décrire les indices observables et leur position, sans résoudre la question.'
    ),
    calibration: z
      .object({
        span_percent: z.number().min(0.1).max(100),
        value: z.number().positive().max(1e9),
        unit: z.enum(['µm', 'mm', 'cm', 'm', 'km']),
        source: text(100),
        print_width_mm: z.number().min(30).max(150).optional(),
      })
      .strict()
      .optional()
      .describe(
        'Échelle fournie par la source. span_percent est la longueur du repère horizontal en pourcentage de la largeur originale.'
      ),
    review_prompts: z
      .array(
        z
          .object({
            kind: z.enum(['point', 'circle', 'arrow', 'area', 'link', 'label']),
            criterion: text(100),
            question: text(180),
          })
          .strict()
      )
      .min(1)
      .max(6)
      .refine((entries) => new Set(entries.map((e) => e.kind)).size === entries.length, 'Une aide par forme.')
      .optional()
      .describe(
        'Questions formatives rédigées par Claude. Rattacher chacune à un geste observable et à un critère, en laissant la réponse ouverte.'
      ),
    focus: z
      .object({ x: z.number().min(0).max(100), y: z.number().min(0).max(100), label: text(80) })
      .strict()
      .optional()
      .describe(
        'Détail que l’élève peut choisir d’examiner, en pourcentage de la largeur et de la hauteur originales.'
      ),
  })
  .strict();
export type ImageContent = z.infer<typeof imageContent>;
export type ImageCredit = z.infer<typeof imageCredit>;
