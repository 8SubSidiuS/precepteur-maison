import { daysBetweenIsoDays } from '@/engines/daily-life/day-clock';

export const columns = 5;
export const rows = 4;
export const cells = Array.from({ length: columns * rows }, (_, i) => i);
export const directions = [
  { key: 'ArrowLeft', name: 'Gauche', symbol: '←', delta: -1 },
  { key: 'ArrowUp', name: 'Haut', symbol: '↑', delta: -columns },
  { key: 'ArrowDown', name: 'Bas', symbol: '↓', delta: columns },
  { key: 'ArrowRight', name: 'Droite', symbol: '→', delta: 1 },
] as const;
export type Reef = { start: number; goal: number; rocks: number[] };

export const position = (i: number) => String.fromCharCode(65 + i % columns) + (1 + Math.floor(i / columns));
export function canSwim(board: Reef, from: number, to: number) {
  return cells.includes(to) && !board.rocks.includes(to) &&
    (Math.abs(to - from) === columns ||
      (Math.abs(to - from) === 1 && Math.floor(from / columns) === Math.floor(to / columns)));
}

// La recherche parcourt au plus 20 cases. Elle permet aussi de conseiller le prochain pas depuis une impasse.
export function route(board: Reef, from = board.start): number[] {
  const paths = [[from]];
  const seen = new Set([from]);
  for (const path of paths) {
    const current = path.at(-1)!;
    if (current === board.goal) return path;
    for (const dir of directions) {
      const next = current + dir.delta;
      if (seen.has(next) || !canSwim(board, current, next)) continue;
      seen.add(next);
      paths.push([...path, next]);
    }
  }
  return [];
}

export function reefOfDay(day: string, round = 0): Reef {
  let seed = (daysBetweenIsoDays('2020-01-01', day) + 1) ^ Math.imul(round, 0x9e3779b1);
  function draw(limit: number) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor(limit * seed / 4294967296);
  }
  for (let attempt = 0; attempt < 16; attempt++) {
    const start = draw(rows) * columns;
    const goal = draw(rows) * columns + columns - 1;
    const options = cells.filter(i => i !== start && i !== goal);
    const rocks = Array.from({ length: 5 + Math.min(round, 2) }, () => options.splice(draw(options.length), 1)[0]);
    const board = { start, goal, rocks };
    const solution = route(board);
    if (solution.length >= 6 && solution.length <= 11) return board;
  }
  return { start: 15, goal: 4, rocks: [1, 7, 10, 14, 17, 18] };
}

export const friends = [
  { name: 'Pince', kind: 'crabe', pearls: 1 },
  { name: 'Lune', kind: 'méduse', pearls: 2 },
  { name: 'Kiwi', kind: 'tortue', pearls: 4 },
  { name: 'Corail', kind: 'poisson', pearls: 7 },
  { name: 'Nova', kind: 'étoile de mer', pearls: 12 },
  { name: 'Brume', kind: 'baleine', pearls: 20 },
] as const;
