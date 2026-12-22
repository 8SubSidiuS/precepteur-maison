import { z } from 'zod';
import { moves, type Rule } from '@/shared/piko';
import { daysBetweenIsoDays, isIsoDay } from '@/engines/daily-life/day-clock';

export const fish = {
  Lio:   { color: 'jaune', mark: 'étoile', tail: 'ronde' },
  Iris:  { color: 'bleu', mark: 'rayures', tail: 'fourchue' },
  // These two can be shown to the model. The child supplies the gesture.
  Moka:  { color: 'jaune', mark: 'rayures', tail: 'ronde' },
  Bulle: { color: 'jaune', mark: 'étoile', tail: 'fourchue' },
  // Probes used to improve the model never get added to training.
  Nami:  { color: 'bleu', mark: 'étoile', tail: 'ronde' },
  Plume: { color: 'bleu', mark: 'rayures', tail: 'ronde' },
  // Reserved for the final test and the live show.
  Suki:  { color: 'jaune', mark: 'rayures', tail: 'fourchue' },
  Zazou: { color: 'bleu', mark: 'étoile', tail: 'fourchue' },
} as const;
export type Guest = keyof typeof fish;
export type Gesture = Rule['move'];
export const visitors = Object.keys(fish) as Guest[];
export const candidates = ['Moka', 'Bulle'] as const;
export const probes = ['Nami', 'Plume'] as const;
export const cues = ['color', 'mark', 'tail'] as const;
export const cueNames = { color: 'la couleur', mark: 'le motif', tail: 'la forme de la queue' };
export type Cue = typeof cues[number];

// All eight combinations exist, so a change can be checked against a real visitor.
export function changeOne(guest: Guest, cue: Cue): Guest {
  return visitors.find(other => cues.every(key =>
    (fish[guest][key] !== fish[other][key]) === (key === cue)))!;
}

// The difference rotates independently of the visitor. No streak or deadline.
export function dailyPair(start: string, day: string) {
  const offset = Math.max(0, daysBetweenIsoDays(start, day) - 1);
  const a = visitors[offset % visitors.length];
  const cue = cues[offset % cues.length];
  return { guests: [a, changeOne(a, cue)] as const, cue };
}

const gesture = z.enum(moves);
const prompt = z.object({ cue: z.enum(['mark', 'tail']), yes: gesture, no: gesture }).strict()
  .refine(g => g.yes !== g.no);
const addition = z.object({ guest: z.enum(candidates), move: gesture }).strict();
export type Goal = z.infer<typeof prompt>;
export type Addition = z.infer<typeof addition>;
export const firstGoal: Goal = { cue: 'mark', yes: 'saute', no: 'danse' };

export function sentence(g: Goal) {
  return 'Si le poisson ' + (g.cue === 'mark' ? 'porte une étoile' : 'a la queue ronde') +
    ', ' + g.yes + '. Sinon, ' + g.no + '.';
}

export function expected(g: Goal, guest: Guest): Gesture {
  return fish[guest][g.cue] === fish.Lio[g.cue] ? g.yes : g.no;
}

type Data = [{ guest: 'Lio'; move: Gesture }, { guest: 'Iris'; move: Gesture }, ...Addition[]];
export function examples(g: Goal, extra?: Addition): Data {
  return [{ guest: 'Lio', move: g.yes }, { guest: 'Iris', move: g.no }, ...(extra ? [extra] : [])];
}

// Fit a one-split classifier using the two labelled prototypes and an optional
// counterexample. No prompt, test label, or target feature enters this function.
export function train(data: Data) {
  const options = cues.map(cue => {
    const predict = (name: Guest) => fish[name][cue] === fish[data[0].guest][cue] ? data[0].move : data[1].move;
    return { cue, predict, correct: data.filter(e => predict(e.guest) === e.move).length };
  });
  const best = Math.max(...options.map(option => option.correct));
  const matches = options.filter(option => option.correct === best);
  return { ...matches[0], matches: matches.map(option => option.cue) };
}

export function audit(goal: Goal, extra?: Addition) {
  const data = examples(goal, extra);
  const model = train(data);
  const tests = probes.map(guest => ({
    guest, wanted: expected(goal, guest), actual: model.predict(guest),
  }));
  return { data, model, tests, passed: tests.every(t => t.wanted === t.actual) };
}

const progress = z.object({
  goal: prompt,
  step: z.enum(['brief', 'train', 'report', 'choose', 'final', 'reveal']),
  extra: addition.optional(),
}).strict().refine(({ goal, step, extra }) => {
  if (extra && (step === 'brief' || step === 'train' || ![goal.yes, goal.no].includes(extra.move))) return false;
  return step !== 'final' && step !== 'reveal' || audit(goal, extra).passed;
});
export type Lesson = z.infer<typeof progress>;
const dance = z.object({ goal: prompt, extra: addition, day: z.string().refine(isIsoDay) }).strict()
  .refine(({ goal, extra }) => {
    const model = train(examples(goal, extra));
    return extra.move === expected(goal, extra.guest) && visitors.every(name => model.predict(name) === expected(goal, name));
  });
export const schoolSchema = z.object({ draft: progress.optional(), saved: dance.optional() }).strict();
export type School = z.infer<typeof schoolSchema>;

export function keepDance(school: School, day: string): School {
  const d = school.draft;
  if (d?.step !== 'reveal' || !d.extra) return school;
  const parsed = dance.safeParse({ goal: d.goal, extra: d.extra, day });
  return parsed.success ? { saved: parsed.data } : school;
}

export function mergeSchool(a?: School, b?: School, base?: School): School {
  const draft = JSON.stringify(a?.draft) === JSON.stringify(base?.draft) ? b?.draft : a?.draft;
  const saved = !a?.saved || (b?.saved && (b.saved.day > a.saved.day ||
    JSON.stringify(a.saved) === JSON.stringify(base?.saved))) ? b?.saved ?? a?.saved : a.saved;
  return { ...(draft && { draft }), ...(saved && { saved }) };
}

// Read only the small sentence the game can perform. Never store the input text.
export function readDance(text: string): { goal?: Goal; hint?: string } {
  const clean = text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
    .replace(/[,.!?…:;]+/g, ' ').trim().replace(/\s+/gu, ' ');
  const [yes, no, more] = clean.split(/\bsinon\b/).map(x => x.trim());
  if (!yes.startsWith('si ')) return { hint: 'Commence par « Si le poisson porte une étoile… » ou « Si le poisson a la queue ronde… ».' };
  const condition = /^si (?:le poisson |il )?(?:(?:porte|a) une etoile|a (?:la|une) queue ronde) /.exec(yes);
  if (!condition) return { hint: 'Choisis un seul indice. Essaie « Si le poisson porte une étoile, saute. »' };
  const verb = (s: string) => moves.find(move => s.replace(/^(?:alors )?(?:piko |il )?/, '') === move);
  const a = verb(yes.slice(condition[0].length));
  const b = no && verb(no);
  if (!a || more !== undefined || (no && !b)) return { hint: 'Un seul geste à chaque fois. Choisis « saute », « danse », « tourne » ou « flotte ».' };
  if (!b) return { hint: 'Et pour les autres poissons ? Ajoute « Sinon, ' + (a === 'danse' ? 'saute' : 'danse') + '. »' };
  if (a === b) return { hint: 'Choisis deux gestes différents. On verra ainsi si Piko a compris.' };
  return { goal: { cue: condition[0].includes('etoile') ? 'mark' : 'tail', yes: a, no: b } };
}
