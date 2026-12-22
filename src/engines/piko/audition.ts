import { z } from 'zod';
import { hues, matches, moves, rhythms, ruleSchema, type Rule } from '@/shared/piko';

export const sides = ['A', 'B'] as const;
export type Side = typeof sides[number];
export const details = ['rhythm', 'hue', 'encore'] as const;
export type Detail = typeof details[number];
const side = z.enum(sides);
const source = z.enum(['A', 'B', 'wish']);
const recipe = z.object({ rhythm: source, hue: source, encore: side }).strict();
export type Recipe = z.infer<typeof recipe>;
const wish = z.object({ rhythm: z.enum(rhythms).optional(), hue: z.enum(hues).optional() }).strict();
export type Wish = z.infer<typeof wish>;

const choiceSchema = z.enum(['A', 'B', 'neither']);
const state = z.object({
  earlier: z.object({ choice: choiceSchema, recipe }).strict().optional(),
  A: ruleSchema, B: ruleSchema, codex: z.enum(['A', 'B', 'none']), reused: z.literal(true).optional(),
  wish, seen: z.number().int().min(0).max(3),
  choice: choiceSchema.optional(), recipe: recipe.optional(),
}).strict();
export type Audition = z.infer<typeof state>;

export const auditionSchema = state.refine(show => {
  const { A, B, choice, recipe, wish } = show;
  if (!matches(A, B) || A.move === A.encore || B.move === B.encore ||
      details.some(k => A[k] === B[k]) || (show.reused && show.codex === 'none')) return false;
  const before = show.earlier?.recipe;
  if ((before?.rhythm === 'wish' && !wish.rhythm) || (before?.hue === 'wish' && !wish.hue)) return false;
  if (!choice) return !recipe;
  if (show.seen !== 3) return false;
  if (!recipe) return choice === 'neither';
  return (recipe.rhythm !== 'wish' || !!wish.rhythm) &&
    (recipe.hue !== 'wish' || !!wish.hue);
});

function another<T>(options: readonly T[], current: T, random: () => number) {
  const pool = options.filter(v => v !== current);
  return pool[Math.floor(random() * pool.length)];
}

// The local alternative and slot order are independent of the child's private wishes.
// Both versions carry the same prompt. The second is always composed on the device.
export function audition(rule: Rule, codex: boolean, wish: Wish, reused = false, random = Math.random): Audition {
  const alt: Rule = { ...rule, rhythm: another(rhythms, rule.rhythm, random),
    hue: another(hues, rule.hue, random), encore: another(moves.filter(m => m !== rule.move), rule.encore, random) };
  const first = random() < 0.5;
  return { A: first ? rule : alt, B: first ? alt : rule, seen: 0, wish,
    codex: codex ? first ? 'A' : 'B' : 'none', ...(codex && reused && { reused: true }) };
}

export function selectVersion(show: Audition, choice: NonNullable<Audition['choice']>): Audition {
  if (show.seen !== 3) return show;
  if (show.choice) return show;
  if (choice === 'neither') return { ...show, choice };
  return { ...show, choice, recipe: fromSide(choice) };
}

export const fromSide = (id: Side): Recipe => ({ rhythm: id, hue: id, encore: id });

export function composeSelection(show: Audition) {
  const r = show.recipe;
  if (!r || !show.choice) return;
  const rule: Rule = { ...show.A, rhythm: r.rhythm === 'wish' ? show.wish.rhythm! : show[r.rhythm].rhythm,
    hue: r.hue === 'wish' ? show.wish.hue! : show[r.hue].hue, encore: show[r.encore].encore };
  const codex = details.some(k => r[k] === show.codex);
  const mixed = !sides.some(id => details.every(key => r[key] === id));
  return { rule, codex, ...(mixed && { tuned: true as const }) };
}

// Remap the earlier vote, ingredients and provenance together. Only the last
// comparison is retained here. The album already holds the previous creation.
export function repeatAudition(show: Audition, swap: boolean): Audition | undefined {
  if (!show.choice || !show.recipe) return;
  const rename = (value: Side): Side => swap ? value === 'A' ? 'B' : 'A' : value;
  const ingredient = (value: Recipe['hue']) => value === 'wish' ? value : rename(value);
  const old = show.recipe;
  return { A: swap ? show.B : show.A, B: swap ? show.A : show.B, codex: show.codex === 'none' ? 'none' : rename(show.codex),
    wish: show.wish, seen: 0, ...(show.reused && { reused: true }),
    earlier: { choice: show.choice === 'neither' ? 'neither' : rename(show.choice),
      recipe: { hue: ingredient(old.hue), rhythm: ingredient(old.rhythm), encore: rename(old.encore) } } };
}

export const wishesMet = (rule: Rule, wish: Wish) =>
  (!wish.rhythm || rule.rhythm === wish.rhythm) && (!wish.hue || rule.hue === wish.hue);

const nouns = { rhythm: 'le rythme', hue: 'la couleur', encore: 'le dernier geste' };
export function recipeText(r: Recipe) {
  return 'Prends ' + details.map(k => r[k] === 'wish'
    ? (k === 'hue' ? 'ma couleur' : 'mon rythme') : nouns[k] + ' de l’essai ' + r[k]).join(', ') + '.';
}

// A small complete grammar for follow-up prompts. Unrecognised text must never
// result in a partial edit. Unmentioned fields keep the current selection.
export function readRemix(text: string, previous: Recipe, wish: Wish): { recipe?: Recipe; hint?: string } {
  const next = { ...previous };
  const used = new Set<Detail>();
  const clean = text.toLowerCase().trim().replace(/[.!]$/, '').replace(/\s+/gu, ' ');
  for (const clause of clean.split(/\s*,\s*| et /)) {
    const part = clause.replace(/^(prends|garde|mets|utilise|je veux) /, '');
    const found = /^(?:le |la )?(rythme|couleur|fin|dernier geste|geste final) (?:de (?:l[’']essai )?|d’|d')?([ab])$/.exec(part);
    const mine = part === 'ma couleur' ? 'hue' : part === 'mon rythme' ? 'rhythm' : undefined;
    if (!found && !mine) return { hint: 'Essaie « Garde la couleur de A et prends le dernier geste de B ». Tu peux aussi utiliser les boutons.' };
    const field = mine ?? (found![1] === 'rythme' ? 'rhythm' : found![1] === 'couleur' ? 'hue' : 'encore');
    if (used.has(field)) return { hint: 'Tu indiques deux fois ' + nouns[field] + '. Choisis une seule version pour ce détail.' };
    used.add(field);
    if (mine) {
      if (!wish[mine]) return { hint: 'Tu n’avais pas choisi ce détail avant le test. Précise A ou B.' };
      next[mine] = 'wish';
    } else next[field] = found![2].toUpperCase() as Side;
  }
  return { recipe: next };
}
