import { z } from 'zod';
import { studyImageId } from './study-image';
export const markKinds = z.enum(['point', 'circle', 'arrow', 'area', 'link', 'label']);
const position = z.number().min(0).max(100);
export const imageMarks = z
  .array(
    z
      .object({
        kind: markKinds,
        x: position,
        y: position,
        endX: position,
        endY: position,
        note: z.string().min(1).max(220),
      })
      .strict()
  )
  .max(12);
export type ImageMark = z.infer<typeof imageMarks>[number];
export const workTarget = z
  .object({
    work: z.string().regex(/^(?:devoir\/mission_agent_|lecon-agent-)[a-zA-Z0-9_-]{1,100}\/[1-9][0-9]?$/),
    asset: studyImageId,
  })
  .strict();
export const imageAnswer = z
  .object({
    marks: imageMarks,
    reason: z.string().max(1800),
    paper: z
      .string()
      .max(500000)
      .regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/)
      .optional(),
  })
  .strict();
export type ImageAnswer = z.infer<typeof imageAnswer>;
export const imageWork = z
  .object({
    version: z.number().int().positive(),
    first: imageAnswer,
    current: imageAnswer,
    feedback: z
      .object({ version: z.number().int().positive(), comment: z.string().min(1).max(900) })
      .optional(),
  })
  .strict();
