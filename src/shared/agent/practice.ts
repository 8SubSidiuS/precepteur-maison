import { z } from 'zod';
import { text } from './plain-text';

export const notionSchema = text(60).describe('Nom court et précis de la notion, identique dans la leçon et le devoir. Exemple : Périmètre du rectangle.');
export const feedbackSchema = text(180).describe('Explique la différence et donne une piste adaptée à ce choix. Ne révèle pas la réponse.');
export const transferSchema = z.object({
  question: text(180).describe('Un problème autonome dans un autre contexte, sans document ni donnée privée.'),
  answer: text(80),
  explanation: text(180),
  distractors: z.array(z.object({ answer: text(80), feedback: feedbackSchema }).strict()).min(1).max(2),
}).strict().superRefine((item, ctx) => {
  const values = [item.answer, ...item.distractors.map(d => d.answer)];
  const words = values.map(value => value.normalize('NFC').toLocaleLowerCase('fr').replace(/\s+/gu, ' '));
  if (new Set(words).size !== values.length)
    ctx.addIssue({ code: 'custom', path: ['distractors'], message: 'Chaque réponse doit être différente.' });
}).describe('Défi Flash : une question sur une seule étape answer avec notion. Le parent vérifie aussi cette question avant publication.');
export type Transfer = z.infer<typeof transferSchema>;
