import { z } from 'zod';
import { getProgrammingActivity } from '../../programming/activities';
import { validateScene } from '../../programming/validation';
import type { Block, Program, Scene } from '../../programming/types';
const move = z.object({ op: z.literal('move'), steps: z.number().int().min(1).max(10) }).strict();
const turn = z
  .object({ op: z.literal('turn'), angle: z.union([z.literal(-90), z.literal(90), z.literal(180)]) })
  .strict();
const signal = z.object({ op: z.literal('signal'), on: z.boolean() }).strict();
const atom = z.discriminatedUnion('op', [move, turn, signal]);
const repeat = z
  .object({
    op: z.literal('repeat'),
    count: z.number().int().min(1).max(12),
    body: z.array(atom).min(1).max(8),
  })
  .strict();
const commands = z
  .array(z.discriminatedUnion('op', [move, turn, signal, repeat]))
  .min(1)
  .max(8);
const coordinate = z.number().int().min(0).max(9);
const position = z.object({ x: coordinate, y: coordinate }).strict();
const direction = z.enum(['north', 'east', 'south', 'west']);
const custom = z
  .object({
    width: z.number().int().min(2).max(10),
    height: z.number().int().min(2).max(10),
    start: position.extend({ direction }).strict(),
    goal: position,
    obstacles: z.array(position).max(18),
  })
  .strict();
function customScene(layout: z.infer<typeof custom>): Scene {
  return {
    id: 'carte-lecon',
    width: layout.width,
    height: layout.height,
    initial: { ...layout.start, signal: false, variable: 0 },
    goal: layout.goal,
    obstacles: layout.obstacles,
  };
}
export const blocksSchema = z
  .object({
    type: z.literal('blocks'),
    scene: z.enum([
      'cap-quai-sequence',
      'cap-phare-repetition',
      'cap-quai-obstacle',
      'cap-quai-transfert',
      'cap-quai-sequence-transfert',
      'cap-phare-repetition-transfert',
      'custom',
    ]),
    layout: custom.optional(),
    commands: commands.optional(),
  })
  .strict()
  .refine((a) => {
    if (a.scene === 'custom') return !!a.layout && !!a.commands && validateScene(customScene(a.layout)).valid;
    return a.layout === undefined;
  }, 'Le scénario custom demande une grille valide et un programme. Les autres scénarios fournissent leur grille.');
export function programmingLesson(a: z.infer<typeof blocksSchema>) {
  const base = getProgrammingActivity(a.scene === 'custom' ? 'cap-quai-sequence' : a.scene)!;
  const program: Program = a.commands
    ? {
        version: 1,
        blocks: a.commands.map((command, i): Block => {
          const id = 'b' + i;
          return command.op === 'repeat'
            ? {
                op: 'repeat',
                count: command.count,
                id,
                body: command.body.map((child, j) => ({ ...child, id: id + '-' + j })),
              }
            : { ...command, id };
        }),
      }
    : base.exampleProgram;
  const allowedOps: Block['op'][] =
    a.scene === 'custom'
      ? ['move', 'turn', 'signal', 'repeat', 'if', 'set', 'change']
      : [...new Set([...base.allowedOps, ...program.blocks.map((b) => b.op)])];
  return { program, scene: a.layout ? customScene(a.layout) : base.scene, allowedOps };
}
