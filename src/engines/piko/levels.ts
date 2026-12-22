import { z } from 'zod';
import { isIsoDay } from '@/engines/daily-life/day-clock';
import { briefSchema, goals, type Brief } from '@/shared/piko-level';
import { ignoredWords, negationHint } from './prompts';
import { cells, columns, position, route, type Reef } from './reef';

export const players = [{ name: 'Piko', start: 0 }, { name: 'Pince', start: 10 }] as const;
export const goalCell = (brief: Brief) => cells.find(c => position(c) === brief.goal)!;
export const fixed = (brief: Brief, at: number) => players.some(p => p.start === at) || at === goalCell(brief);
export const objective = {
  egalite: 'Même distance', detour: 'Détour pour Piko', libre: 'Deux passages libres',
} as const;
export const sample: Brief = { goal: 'E2', count: 4, challenge: 'egalite' };
export const trap = [5, 11, 15, 18];
export function phrase(brief: Brief) {
  return 'Perle en ' + brief.goal + ', ' + brief.count + ' rochers. ' + objective[brief.challenge] + '.';
}

const levelWords = [/^[a-z]\d+$/, /^\d+$/, /^(perles?|rochers?|pierres?|cases?|parcours|regles?|grille|pince|amis?|joueurs?|departs?)$/,
  /^(trois|quatre|cinq|six|deux|meme|memes|autant|nombre|distances?|longueurs?|egalite|equitable|egaux|detours?|libres?|passages?|chemins?)$/];
export const ignoredInLevel = (text: string) => ignoredWords(text, levelWords);

// A phrase stays in the editor. Ambiguous or unrecognised values never enter a request.
export function readLevel(text: string): { brief?: Brief; hint?: string } {
  // « pas » is a unit of distance here. Keep any separate negation for the check below.
  const clean = text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/gu, ' ')
    .replace(/\b(meme nombre|autant) de pas\b/g, 'meme distance');
  if (/\b(pas|sauf|aucun|sans|ni|jamais|evite|moins de|plus de)\b/.test(clean))
    return { hint: negationHint };
  const places = clean.match(/\b[a-z]\d+\b/g) ?? [];
  if (places.length !== 1 || !goals.some(goal => goal.toLowerCase() === places[0]))
    return { hint: 'Choisis une seule case pour la perle. Essaie C2, D2 ou E2.' };
  const count = clean.match(/\b([3-6]|trois|quatre|cinq|six)\s+(?:rochers?|pierres?)\b/)?.[1];
  // A pair of players or paths is not another rock count.
  const relevant = clean.replace(/\b(?:deux (?:passages libres?|amis|joueurs|departs|chemins)|pour les deux(?! rochers?| pierres?))\b/g, '').match(/\b(?:\d+|deux|trois|quatre|cinq|six|sept|huit|neuf|dix)\b/g);
  if (!count || relevant?.length !== 1) return { hint: 'Indique combien de rochers, de 3 à 6. Essaie « 4 rochers ».' };
  const rules: Brief['challenge'][] = [];
  if (/\b(egalite|equitable|egaux|meme (distance|longueur))\b/.test(clean)) rules.push('egalite');
  if (/\bdetours?\b/.test(clean)) rules.push('detour');
  if (/\blibres?\b/.test(clean)) rules.push('libre');
  if (rules.length !== 1) return { hint: 'Choisis une seule règle. Essaie « même distance », « détour pour Piko » ou « libre ».' };
  if (rules[0] === 'detour' && /\bpince\b/.test(clean)) return { hint: 'Le détour est prévu pour Piko. Essaie « détour pour Piko ».' };
  const result = briefSchema.safeParse({ goal: places[0].toUpperCase(), challenge: rules[0],
    count: Number(count) || ['trois','quatre','cinq','six'].indexOf(count) + 3 });
  return result.success ? { brief: result.data } : { hint: 'Vérifie les trois choix.' };
}

const rocks = z.array(z.number().int().min(0).max(cells.length - 1)).max(8)
  .refine(items => new Set(items).size === items.length);
const layout = z.object({
  brief: briefSchema, rocks, original: rocks, source: z.enum(['example','hand','local','codex']),
}).strict().refine(value => ![...value.rocks, ...value.original].some(cell => fixed(value.brief, cell)));
export type Layout = z.infer<typeof layout>;

export function boardOf(plan: Layout, player: number): Reef {
  return { rocks: plan.rocks, goal: goalCell(plan.brief), start: players[player].start };
}

export function inspect(plan: Layout) {
  const paths = players.map((_, i) => route(boardOf(plan, i)));
  const [a, b] = paths.map(p => p.length - 1);
  const { challenge, count } = plan.brief;
  const direct = goalCell(plan.brief) % columns + 1;
  const hint = !paths[0].length || !paths[1].length
    ? 'Le passage de ' + players[!paths[0].length ? 0 : 1].name + ' est bloqué. Déplace un rocher.'
    : count !== plan.rocks.length ? 'Ton prompt demande ' + count + ' rochers. Il y en a ' + plan.rocks.length + ' sur la grille.'
    : challenge === 'egalite' && a !== b ? 'Les deux peuvent passer, mais ' + (a > b ? 'Piko' : 'Pince') + ' a un chemin plus long. Essaie de le raccourcir.'
    : challenge === 'detour' && a <= direct ? 'Piko peut encore arriver en ' + direct + ' pas. Mets un rocher sur son chemin.' : undefined;
  return { paths, hint, direct };
}

export function layoutOf(brief: Brief, source: Layout['source'], cells: number[]): Layout {
  const sorted = [...cells].sort((a,b) => a - b);
  return layout.parse({ brief, source, rocks: sorted, original: sorted });
}

export function localPlan(brief: Brief, random = Math.random): Layout {
  const allowed = cells.filter(cell => !fixed(brief, cell));
  for (let i = 0; i < 32; i++) {
    const pool = [...allowed];
    const candidate = layoutOf(brief, 'local', Array.from({ length: brief.count },
      () => pool.splice(Math.floor(random() * pool.length), 1)[0]));
    if (!inspect(candidate).hint) return candidate;
  }
  // B1 and B2 force Piko through row 3. Bottom-row rocks leave that path open.
  const safe = brief.challenge === 'detour' ? [1,6,15,16,17,18] : [15,16,17,18,19,4];
  return layoutOf(brief, 'local', safe.slice(0, brief.count));
}

export function toggleRock(plan: Layout, cell: number): Layout {
  if (fixed(plan.brief, cell) || !cells.includes(cell)) return plan;
  if (plan.rocks.includes(cell)) return { ...plan, rocks: plan.rocks.filter(x => x !== cell) };
  return plan.rocks.length >= 8 ? plan : { ...plan, rocks: [...plan.rocks, cell].sort((a,b) => a-b) };
}

const saved = z.object({ day: z.string().refine(isIsoDay), plan: layout.refine(p => !inspect(p).hint) }).strict();
export const levelsSchema = z.object({ draft: layout.optional(), saved: z.array(saved).max(6) }).strict();
export type Levels = z.infer<typeof levelsSchema>;
export const sameRocks = (a: number[], b: number[]) => a.length === b.length && a.every(cell => b.includes(cell));

function history(items: Levels['saved']) {
  const seen = new Set<string>();
  return [...items].sort((a,b) => b.day.localeCompare(a.day)).filter(({ plan }) => {
    const key = phrase(plan.brief) + '/' + plan.rocks.join(',');
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).slice(0, 6);
}

export function saveLevel(levels: Levels, day: string): Levels {
  if (!levels.draft || inspect(levels.draft).hint) return levels;
  return { saved: history([{ day, plan: levels.draft }, ...levels.saved]) };
}

export function combineLevels(a?: Levels, b?: Levels, base?: Levels): Levels {
  const draft = JSON.stringify(a?.draft) === JSON.stringify(base?.draft) ? b?.draft : a?.draft;
  return { saved: history([...(a?.saved ?? []), ...(b?.saved ?? [])]), ...(draft && { draft }) };
}
