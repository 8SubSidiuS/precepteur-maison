import { z } from 'zod';

const parts = z.enum(['L1', 'L2', 'L3', 'D1', 'D2', 'M1', 'K1', 'K2']);
export type LabPart = z.infer<typeof parts>;
const switchable = z.enum(['K1', 'K2', 'L1', 'L2', 'L3']);
const position = z.enum(['wire', 'series', 'parallel']);
export type ResistancePosition = z.infer<typeof position>;
const setup = z
  .object({
    title: z.string().trim().min(1).max(60),
    branches: z.array(z.array(parts).min(1).max(4)).min(1).max(3),
    initially_open: z.array(switchable).max(5).default([]),
    initially_reversed: z
      .array(z.enum(['D1', 'D2']))
      .max(2)
      .default([]),
    resistor: z.object({ near: parts, start: position }).strict().optional(),
    controls: z
      .array(z.enum([...switchable.options, 'D1', 'D2', 'R1']))
      .min(1)
      .max(4),
    observe: z.enum(['L1', 'L2', 'L3', 'D1', 'D2', 'M1']),
  })
  .strict()
  .superRefine((s, ctx) => {
    const components = s.branches.flat();
    const present = new Set<string>(components);
    if (s.resistor) present.add('R1');
    const invalid = (message: string) => ctx.addIssue({ code: 'custom', message });
    if (
      new Set(components).size !== components.length ||
      s.branches.some((b) => b.every((p) => p.startsWith('K')))
    )
      invalid('Chaque composant a une place unique et chaque branche contient un récepteur.');
    if (s.resistor && !present.has(s.resistor.near))
      invalid('Placez la résistance auprès d’un composant du montage.');
    if ([s.observe, ...s.controls, ...s.initially_open, ...s.initially_reversed].some((p) => !present.has(p)))
      invalid('La manipulation doit porter sur un composant du montage.');
    if (
      [s.controls, s.initially_open, s.initially_reversed].some(
        (ids) => new Set<string>(ids).size !== ids.length,
      )
    )
      invalid('Chaque identifiant apparaît une seule fois par liste.');
  });
export type LabSetup = z.infer<typeof setup>;
export type Control = LabSetup['controls'][number];
export const electricLab = z
  .object({ kind: z.literal('electric_lab'), version: z.literal(1), setups: z.array(setup).min(1).max(3) })
  .strict();

export const places = z.enum([
  'mesopotamie',
  'egypte',
  'mediterranee',
  'mer_rouge',
  'tigre',
  'euphrate',
  'nil',
]);
export type Place = z.infer<typeof places>;
export const historyMap = z
  .object({
    kind: z.literal('ancient_orient_map'),
    version: z.literal(1),
    places: z
      .array(places)
      .min(1)
      .max(7)
      .refine((ids) => new Set(ids).size === ids.length, 'Choisissez des lieux différents.'),
  })
  .strict();
