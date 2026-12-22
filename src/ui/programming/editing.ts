import type { Block, Program } from '@/engines/programming';

export const HEADING = { north: 'le nord', east: 'l’est', south: 'le sud', west: 'l’ouest' };

let counter = 0;
export function blockId(): string { return `bloc-${Date.now().toString(36)}-${++counter}`; }
export function freshBlock(op: Block['op']): Block {
  const id = blockId();
  switch (op) {
    case 'move': return { id, op, steps: 1 };
    case 'turn': return { id, op, angle: 90 };
    case 'signal': return { id, op, on: true };
    case 'repeat': return { id, op, count: 2, body: [freshBlock('signal')] };
    case 'if': return { id, op, condition: { kind: 'path-clear' }, then: [freshBlock('move')], else: [] };
    case 'set': return { id, op, value: 0 };
    case 'change': return { id, op, value: 1 };
  }
}

export function mapLists(blocks: Block[], edit: (list: Block[]) => Block[]): Block[] {
  return edit(blocks.map((b): Block => b.op === 'repeat' ? { ...b, body: mapLists(b.body, edit) }
    : b.op === 'if' ? { ...b, then: mapLists(b.then, edit), else: mapLists(b.else ?? [], edit) } : b));
}
export function changeBlock(program: Program, id: string, update: (block: Block) => Block): Program {
  return { ...program, blocks: mapLists(program.blocks, list => list.map(b => b.id === id ? update(b) : b)) };
}
export function removeBlock(program: Program, id: string): Program {
  return { ...program, blocks: mapLists(program.blocks, list => list.filter(b => b.id !== id)) };
}
export function moveBlock(program: Program, id: string, delta: -1 | 1): Program {
  return { ...program, blocks: mapLists(program.blocks, list => {
    const index = list.findIndex(b => b.id === id);
    if (index < 0 || index + delta < 0 || index + delta >= list.length) return list;
    const copy = [...list];
    [copy[index], copy[index + delta]] = [copy[index + delta], copy[index]];
    return copy;
  }) };
}
export function appendBlock(program: Program, destination: string, block: Block): Program {
  if (destination === 'root') return { ...program, blocks: [...program.blocks, block] };
  const separator = destination.lastIndexOf(':');
  const id = destination.slice(0, separator), branch = destination.slice(separator + 1);
  return changeBlock(program, id, b => {
    if (b.op === 'repeat' && branch === 'body') return { ...b, body: [...b.body, block] };
    if (b.op === 'if' && branch === 'then') return { ...b, then: [...b.then, block] };
    if (b.op === 'if' && branch === 'else') return { ...b, else: [...(b.else ?? []), block] };
    return b;
  });
}
export const blockNumber = (index: number, prefix: string) => `${prefix}${index + 1}`;
export const branchPrefix = (number: string, branch: 'body' | 'then' | 'else') =>
  `${number}.${branch === 'body' ? '' : branch === 'then' ? 'oui.' : 'non.'}`;

export function findNumberedBlock(blocks: Block[], id: string, prefix = ''): { block: Block; number: string } | undefined {
  for (const [index, block] of blocks.entries()) {
    const number = blockNumber(index, prefix);
    if (block.id === id) return { block, number };
    const child = block.op === 'repeat' ? findNumberedBlock(block.body, id, branchPrefix(number, 'body'))
      : block.op === 'if' ? findNumberedBlock(block.then, id, branchPrefix(number, 'then'))
        ?? findNumberedBlock(block.else ?? [], id, branchPrefix(number, 'else')) : undefined;
    if (child) return child;
  }
}

export function destinations(blocks: Block[], prefix = ''): { value: string; label: string }[] {
  return blocks.flatMap((b, i) => {
    const number = blockNumber(i, prefix);
    if (b.op === 'repeat') return [{ value: `${b.id}:body`, label: `Dans Répéter ${number}` }, ...destinations(b.body, branchPrefix(number, 'body'))];
    if (b.op === 'if') return [{ value: `${b.id}:then`, label: `Dans Si ${number}` }, ...destinations(b.then, branchPrefix(number, 'then')),
      { value: `${b.id}:else`, label: `Dans Sinon ${number}` }, ...destinations(b.else ?? [], branchPrefix(number, 'else'))];
    return [];
  });
}

export const OP_LABELS: Record<Block['op'], string> = {
  move: 'Avancer', turn: 'Tourner', signal: 'Lumière', repeat: 'Répéter', if: 'Si… sinon…', set: 'Fixer le compteur', change: 'Changer le compteur',
};

/** Une phrase par bloc, pour une enfant qui n’a jamais programmé. */
export const OP_HELP: Record<Block['op'], string> = {
  move: 'Cap avance du nombre de cases que tu choisis.',
  turn: 'Cap tourne sur place, sans avancer.',
  signal: 'la lumière s’allume ou s’éteint. On l’appelle aussi le signal.',
  repeat: 'les blocs placés dedans recommencent plusieurs fois.',
  if: 'le programme vérifie une condition. Si elle est vraie, il suit le premier groupe de blocs. Sinon, il suit l’autre groupe.',
  set: 'le compteur prend le nombre que tu choisis. Le compteur est un nombre que ton programme garde en mémoire.',
  change: 'un nombre s’ajoute au compteur.',
};

export function describeProgram(blocks: Block[], indent = ''): string[] {
  return blocks.flatMap(block => {
    const label = `${indent}${OP_LABELS[block.op]}`;
    switch (block.op) {
      case 'move': return [`${label} de ${block.steps} case${block.steps > 1 ? 's' : ''}`];
      case 'turn': return [`${label} de ${Math.abs(block.angle)}° ${block.angle > 0 ? 'à droite' : 'à gauche'}`];
      case 'signal': return [`${label} : ${block.on ? 'allumer' : 'éteindre'}`];
      case 'set': case 'change': return [`${label} : ${block.value}`];
      case 'repeat': return [`${label} ${block.count} fois :`, ...describeProgram(block.body, `${indent}  `)];
      case 'if': {
        const condition = block.condition.kind === 'variable-at-least' ? `le compteur atteint ${block.condition.value}` : block.condition.kind === 'path-clear' ? 'le passage est libre' : block.condition.kind === 'signal-on' ? 'la lumière est allumée' : 'Cap est au quai';
        return [`${indent}Si ${condition} :`, ...describeProgram(block.then, `${indent}  `), ...(block.else?.length ? [`${indent}Sinon :`, ...describeProgram(block.else, `${indent}  `)] : [])];
      }
    }
  });
}
