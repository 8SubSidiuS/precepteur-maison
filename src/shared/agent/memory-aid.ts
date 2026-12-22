import { z } from 'zod';
import { cardGraphic } from '@/engines/lesson-visual/activities/visual-cards';
import { text } from './plain-text';

const short = (limit: number) => text(limit).regex(/^[^\p{Cc}]+$/u);
const item = z.object({
  label: short(32),
  text: short(84),
  focus: short(32).optional().describe('Fragment exact et unique de text à souligner.'),
}).strict().refine(({ text, focus }) => !focus || (text.includes(focus) && text.indexOf(focus) === text.lastIndexOf(focus)),
  { path: ['focus'], message: 'Le fragment à souligner doit apparaître une seule fois dans le texte.' });

const sequence = z.object({
  type: z.literal('steps'),
  items: z.array(item).min(2).max(4),
}).strict();
const comparison = z.object({
  type: z.literal('compare'),
  items: z.array(item).length(2),
}).strict();

// Only bounded, declarative illustrations. No HTML, remote images or generated freehand paths.
export const memoryAidSchema = z.object({
  question: short(120).describe('Question de rappel autonome. Garder la réponse pour takeaway.'),
  takeaway: short(180).describe('Une phrase qui explique pourquoi, avec les mots du cours. Aucun corrigé privé.'),
  visual: z.discriminatedUnion('type', [...cardGraphic.options, sequence, comparison]),
}).strict().describe('Rappel facultatif montré après réponse et à la fin. Pour les étapes d’un raisonnement, choisir steps. Pour deux cas à distinguer, compare.')
  .superRefine(({ question, takeaway, visual }, ctx) => {
    const key = (s: string) => s.normalize('NFC').toLocaleLowerCase('fr').replace(/[\s.!?]+$/u, '');
    if (key(question) === key(takeaway)) {
      ctx.addIssue({ code: 'custom', path: ['takeaway'], message: 'Donner une explication différente de la question.' });
    }
    if (visual.type === 'steps' || visual.type === 'compare') {
      const labels = new Set(visual.items.map(i => key(i.label)));
      if (labels.size < visual.items.length) ctx.addIssue({
        code: 'custom', path: ['visual', 'items'], message: 'Donner un titre distinct à chaque repère.',
      });
    }
  });

export type MemoryAid = z.infer<typeof memoryAidSchema>;
