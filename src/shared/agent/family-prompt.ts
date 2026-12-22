import { z } from 'zod';

const cue = z
  .string()
  .trim()
  .min(3)
  .max(160)
  .regex(/^(?!.*(?:https?:\/\/|www\.|mailto:))[^<>\r\n]+$/iu);
/** Le créateur propose du contenu. L'horaire, les destinataires et l'envoi appartiennent à la famille. */
export const familyPrompt = z
  .object({
    curiosity: cue.optional().describe("Question d'éveil liée à la notion, sans donner la solution."),
    first_action: cue.optional().describe('Un premier geste concret et réalisable, sans corriger ni évaluer.'),
    parent_question: cue
      .optional()
      .describe("Une question à poser à l'enfant pour démarrer, sans révéler la réponse."),
    offline: cue.optional().describe('Petit défi facultatif sans écran, sans risque et sans preuve à fournir.'),
    materials: cue.optional().describe('Matériel indispensable annoncé dans la consigne.'),
    dinner: cue.optional().describe('Une idée pour discuter en famille de son utilité au quotidien.'),
  })
  .strict()
  .describe("Pistes facultatives dans l'application. Ni ordre d'envoi, ni donnée personnelle, ni lien.");
export type FamilyPrompt = z.infer<typeof familyPrompt>;
