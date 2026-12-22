import { z } from 'zod';
import { text } from './plain-text';

export const collegeLevels = ['6e', '5e', '4e', '3e'] as const;
export const curriculumYear = '2026-2027';
export const programmeReference = z
  .object({
    school_year: z.literal(curriculumYear),
    level: z.enum(collegeLevels),
    section: text(90).describe(
      'Identifiant exact retourné par get_curriculum pour cette matière et cette classe.',
    ),
    page: z
      .number()
      .int()
      .positive()
      .optional()
      .describe('Page obligatoire pour un PDF. Omettre pour les annexes LSF en ligne.'),
    objective: text(250).describe('Objectif précis de cette séance, reformulé fidèlement.'),
    prerequisites: text(280).describe('Ce que l’élève doit savoir et où la fiche le lui rappelle.'),
    evidence: text(280).describe(
      'Production observable que l’élève peut réaliser à partir de la consigne et du support.',
    ),
  })
  .strict();
export type ProgrammeReference = z.infer<typeof programmeReference>;
