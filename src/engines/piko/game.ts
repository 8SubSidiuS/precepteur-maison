import { z } from 'zod';
import { captionsSchema, mergeCaptions } from './captions';
import { auditionSchema, composeSelection, repeatAudition, type Audition } from './audition';
import { combineLevels, levelsSchema, saveLevel, type Layout } from './levels';
import { keepDance, mergeSchool, schoolSchema } from './fish';
import { mergeScenes, putScene, savedScenes } from './scene';
import type { Scene } from '@/shared/piko-scene';
import { friends } from './reef';
import { isIsoDay } from '@/engines/daily-life/day-clock';
import { effects, hues, matches, ideaSchema, moves, rhythms, ruleSchema, triggers, type Idea, type Rule, type Trigger } from '@/shared/piko';

export const gameKey = 'ile-piko/v1';
const date = z.string().refine(isIsoDay);
const count = z.number().int().min(0).max(9999999);
const trialSchema = z.object({ rule: ruleSchema, codex: z.boolean(), tuned: z.literal(true).optional() }).strict();
export type Trial = z.infer<typeof trialSchema>;
// The original is a snapshot, never a pointer to a mutable or pruned album entry.
const letterSchema = z.object({
  sender: z.number().int().min(0).max(friends.length - 1), original: trialSchema,
}).strict();
export type Letter = z.infer<typeof letterSchema>;
const entrySchema = trialSchema.extend({ day: date, letter: letterSchema.optional(), audition: auditionSchema.optional() })
  .refine(entry => {
    if (!entry.audition) return true;
    const final = composeSelection(entry.audition);
    return !entry.letter && !!final && final.codex === entry.codex && final.tuned === entry.tuned &&
      JSON.stringify(final.rule) === JSON.stringify(entry.rule);
  });
export const discoveries = ['prompt', 'roles', 'check', 'examples', 'bias', 'stereotype', 'private', 'experiment'] as const;
export type Discovery = typeof discoveries[number];
const showSchema = z.object({
  day: date, set: z.enum(['lagon','fete','etoiles']), blocks: z.array(ruleSchema).min(2).max(4),
}).strict();
export type Show = z.infer<typeof showSchema>;

function showsOf(items: Show[]) {
  const keys = new Set<string>();
  return [...items].sort((a, b) => b.day.localeCompare(a.day)).filter(item => {
    const key = JSON.stringify(item);
    if (keys.has(key)) return false;
    keys.add(key);
    return true;
  }).slice(0, 6);
}

const workshopSchema = z.object({
  index:z.number().int().min(0).max(3), variant:count, goal: z.enum(rhythms).optional(),
  hueGoal: z.enum(hues).optional(), audition: z.union([z.literal('prepare'), auditionSchema]).optional(),
  trial: trialSchema.optional(), letter: letterSchema.optional(),
  evidence: z.enum(['club', 'unknown', 'all', 'context']).optional(),
  previous: ruleSchema.optional(), previousCodex: z.boolean().optional(), previousTuned: z.literal(true).optional(),
}).strict();
const save = z.object({
  scenes: savedScenes.optional(),
  captions: captionsSchema.optional(),
  school: schoolSchema.optional(),
  levels: levelsSchema.optional(),
  shows: z.array(showSchema).max(6).optional(),
  discoveries: z.array(z.enum(discoveries)).max(discoveries.length)
    .refine(ids => new Set(ids).size === ids.length).optional(),
  version: z.literal(1), days: count, lastDay: date.optional(), flower: date.optional(),
  lagoon: z.object({ pearls: count, day: date, friend: z.number().int().min(0).max(friends.length - 1) })
    .strict().refine(value => (friends[value.friend]?.pearls ?? Infinity) <= value.pearls).optional(),
  wins: count, puzzles: count.optional(), visits: count, draft: ideaSchema.optional(), workshop: workshopSchema.optional(),
  rules: z.array(ruleSchema).max(triggers.length).refine(rs => new Set(rs.map(r => r.trigger)).size === rs.length),
  album: z.array(entrySchema).max(24),
  built: count, lastBuild: date.optional(),
}).strict();
export type Island = z.infer<typeof save>;
export const initial: Island = { version: 1, days: 0, wins: 0, visits: 0, rules: [], album: [], built: 0 };
export function isIsland(value: unknown): value is Island {
  const result = save.safeParse(value);
  if (!result.success) return false;
  const { draft, workshop, captions, rules } = result.data;
  if (captions?.some(line => !rules.some(rule => matches(rule, line)))) return false;
  if (!workshop) return true;
  if (!draft || (workshop.trial && (workshop.index !== 3 || !matches(workshop.trial.rule, draft)))) return false;
  if (workshop.audition) {
    if (workshop.index !== 3 || workshop.letter) return false;
    const test = workshop.audition;
    if (test !== 'prepare' && (!matches(test.A, draft) || test.wish.rhythm !== workshop.goal ||
      test.wish.hue !== workshop.hueGoal)) return false;
  }
  if (!workshop.letter) return !workshop.evidence;
  if (workshop.index !== 0 && workshop.index !== 3) return false;
  const studying = workshop.letter.sender % 3 === 1;
  if (!studying) return !workshop.evidence;
  return workshop.index === 0 || (!!workshop.trial && workshop.evidence === 'context');
}

export const when = {
  calin: 'je te caresse', gouter: 'tu goûtes', sieste: 'tu te réveilles',
  memoire: 'je gagne au mémo', revision: 'je réponds au quiz',
};
export const labels = {
  calin: 'Câlin', gouter: 'Goûter', sieste: 'Réveil', memoire: 'Mémo', revision: 'Quiz',
  saute: 'Saute', danse: 'Danse', tourne: 'Tourne', flotte: 'Flotte',
  etoiles: 'Étoiles', coeurs: 'Cœurs', bulles: 'Bulles', fleurs: 'Fleurs',
  doux: 'tout doucement', vif: 'très vite', double: 'deux fois',
  soleil: 'doré', corail: 'corail', lagon: 'turquoise', lilas: 'violet',
};
export const challenges = {
  calin: 'Tu caresses Piko. Que fait-il pour te dire bonjour ?',
  gouter: 'Piko croque une cerise. Comment montre-t-il que son goûter lui plaît ?',
  sieste: 'La sieste est finie. Imagine une façon amusante de se réveiller.',
  memoire: 'Tu viens de gagner au mémo. Invente une danse de victoire avec Piko.',
  revision: 'Une fleur pousse après ton quiz. Comment Piko fête-t-il ta découverte ?',
};
const trail = { etoiles: 'des étoiles', coeurs: 'des cœurs', bulles: 'des bulles', fleurs: 'des fleurs' };
export function instruction(idea: Idea) {
  return 'Quand ' + when[idea.trigger] + ', ' + idea.move + ' et fais apparaître ' + trail[idea.effect] + '.';
}
export function choreography(rule: Rule) {
  return 'Piko ' + rule.move + ' ' + labels[rule.rhythm] + ', puis ' + rule.encore + '. L’effet est ' + labels[rule.hue] + '.';
}
const plus = (n: number) => Math.min(n + 1, 9999999);
export function suggest(s: Island): Idea {
  const turn = s.built;
  const trigger = triggers.find(t => !s.rules.some(r => r.trigger === t)) ?? triggers[turn % triggers.length];
  const old = s.rules.find(r => r.trigger === trigger);
  return { trigger, move: moves[old ? (moves.indexOf(old.move) + 1) % moves.length : turn % moves.length],
    effect: effects[(turn + Math.floor(turn / 4)) % effects.length] };
}
export function compose(idea: Idea, seed: number): Rule {
  return { ...idea, hue: hues[seed % hues.length], rhythm: rhythms[seed % rhythms.length],
    encore: moves[(moves.indexOf(idea.move) + 1 + seed % 3) % moves.length] };
}
export const defaults = {
  calin: compose({ trigger: 'calin', move: 'saute', effect: 'coeurs' }, 1),
  gouter: compose({ trigger: 'gouter', move: 'danse', effect: 'etoiles' }, 0),
  sieste: compose({ trigger: 'sieste', move: 'flotte', effect: 'bulles' }, 3),
  memoire: compose({ trigger: 'memoire', move: 'tourne', effect: 'etoiles' }, 2),
  revision: compose({ trigger: 'revision', move: 'saute', effect: 'fleurs' }, 1),
};

function grow(s: Island, day: string) {
  return !s.lastDay || day > s.lastDay ? { ...s, days: plus(s.days), lastDay: day } : s;
}
export function visit(s: Island, day: string, trigger: Trigger): Island {
  return { ...grow(s, day), visits: plus(s.visits),
    ...(trigger === 'memoire' && { wins: plus(s.wins) }), ...(trigger === 'revision' && { flower: day }) };
}
export function discover(s: Island, id: Discovery): Island {
  if (s.discoveries?.includes(id)) return s;
  return { ...s, discoveries: [...(s.discoveries ?? []), id] };
}

export function asIdea({ trigger, move, effect }: Idea): Idea {
  return { trigger, move, effect };
}

export function revisit(s: Island, { rule, codex, tuned, audition }: Trial & { audition?: Audition }, swap = false): Island {
  if (s.draft) return s;
  const replay = audition && repeatAudition(audition, swap);
  return { ...s, draft: asIdea(rule), workshop: { index: 3, variant: 0, trial: { rule, codex, tuned },
    ...(replay && { audition: replay, hueGoal: replay.wish.hue, goal: replay.wish.rhythm }) } };
}

export function keep(s: Island, day: string, rule: Rule, codex: boolean, tuned?: true, letter?: Letter, audition?: Audition): Island {
  const { draft: _draft, workshop: _workshop, ...rest } = s;
  return { ...grow(rest, day), built: plus(s.built), lastBuild: day,
    ...(s.captions && { captions: s.captions.filter(c => c.trigger !== rule.trigger || matches(rule, c)) }),
    ...(s.scenes && { scenes: s.scenes.filter(scene => scene.trigger !== rule.trigger) }),
    rules: [...s.rules.filter(r => r.trigger !== rule.trigger), rule],
    album: [{ day, rule, codex, ...(tuned && { tuned }), ...(letter && { letter }), ...(audition && { audition }) }, ...s.album].slice(0, 24) };
}
export function keepSchool(s: Island, day: string): Island {
  if (!s.school) return s;
  const school = keepDance(s.school, day);
  return school === s.school ? s : { ...grow(s, day), school };
}

export function keepLevel(s: Island, day: string, plan: Layout): Island {
  const previous = { saved: s.levels?.saved ?? [], draft: plan };
  const levels = saveLevel(previous, day);
  return levels === previous ? s : { ...grow(s, day), levels };
}

/** The latest creation wins: a scene replaces the reaction for its moment, and a new reaction replaces the scene. */
export function keepScene(s: Island, day: string, scene: Scene): Island {
  return { ...grow(s, day), scenes: putScene(s.scenes, scene, day) };
}
export function dropScene(s: Island, trigger: Trigger): Island {
  return s.scenes ? { ...s, scenes: s.scenes.filter(scene => scene.trigger !== trigger) } : s;
}

export function saveShow(s: Island, show: Show): Island {
  const entry = showSchema.parse(show);
  return { ...grow(s, entry.day), shows: showsOf([entry, ...(s.shows ?? [])]) };
}
export function findPearl(s: Island, day: string): Island {
  if (s.lagoon && s.lagoon.day >= day) return s;
  const pearls = plus(s.lagoon?.pearls ?? 0);
  const newcomer = friends.findIndex(f => f.pearls === pearls);
  const friend = newcomer >= 0 ? newcomer : s.lagoon?.friend ?? 0;
  return { ...grow(s, day), lagoon: { pearls, day, friend } };
}
export function invite(s: Island, friend: number): Island {
  if (!s.lagoon || !friends[friend] || friends[friend].pearls > s.lagoon.pearls) return s;
  return { ...s, lagoon: { ...s.lagoon, friend } };
}
export function winPuzzle(s: Island, day: string) {
  return { ...grow(s, day), puzzles: plus(s.puzzles ?? 0) };
}
export function stage(days: number) {
  return days >= 14 ? 'Gardien du lagon' : days >= 7 ? 'Explorateur' : days >= 3 ? 'Petit nageur' : 'Bébé axolotl';
}
export function sequence(wins: number, random = Math.random) {
  return Array.from({ length: 3 + Math.min(4, Math.floor(wins / 3)) }, () => Math.floor(random() * 3));
}

/** Deux compositions pour le même geste sont deux versions. Garder les deux dans l’album.
 * À date égale, la version de l’appareil qui envoie reste active. Les compteurs de jours et
 * de perles ne sont pas cumulés car deux appareils peuvent avoir servi le même jour. */
export function combineIslands(left: Island, right: Island, base?: Island): Island {
  const later = (a?: string, b?: string) => !b || (a && a >= b) ? a : b;
  const stamp = (rule: Rule) => triggers.indexOf(rule.trigger) + '/' + [rule.move, rule.effect, rule.hue, rule.rhythm, rule.encore].join('/');
  const seen = new Set<string>();
  const album = [...left.album, ...right.album].sort((a, b) => b.day.localeCompare(a.day)).filter(entry => {
    const key = entry.day + stamp(entry.rule) + entry.codex + Boolean(entry.tuned) +
      (entry.letter ? '/' + entry.letter.sender + '/' + stamp(entry.letter.original.rule) : '') +
      (entry.audition ? JSON.stringify(entry.audition) : '');
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).slice(0, 24);
  const rules = triggers.flatMap(trigger => {
    const find = (island?: Island) => island?.rules.find(r => r.trigger === trigger);
    const a = find(left), b = find(right), old = find(base);
    if (!a || !b) return a ?? b ?? [];
    if (old && stamp(a) === stamp(old)) return b;
    if (old && stamp(b) === stamp(old)) return a;
    const date = (island: Island, rule: Rule) => island.album.find(e => stamp(e.rule) === stamp(rule))?.day ?? '';
    return date(left, a) >= date(right, b) ? a : b;
  });
  const lagoon = [left.lagoon, right.lagoon].filter((l): l is NonNullable<Island['lagoon']> => !!l)
    .sort((a, b) => b.pearls - a.pearls || b.day.localeCompare(a.day))[0];
  // La consigne et son essai forment un seul brouillon, même si seul le rythme a changé.
  const snapshot = (i?:Island) => JSON.stringify([i?.draft,i?.workshop]);
  const {draft,workshop} = snapshot(left) === snapshot(base) ? right : left;
  const days = Math.max(left.days, right.days);
  return {
    ...(left.scenes || right.scenes ? { scenes: mergeScenes(left.scenes, right.scenes, base?.scenes) } : {}),
    ...mergeCaptions(left, right, rules, base),
    ...(left.school || right.school ? { school: mergeSchool(left.school, right.school, base?.school) } : {}),
    ...(left.levels || right.levels ? { levels: combineLevels(left.levels, right.levels, base?.levels) } : {}),
    ...(left.discoveries || right.discoveries ? { discoveries: discoveries.filter(id =>
      left.discoveries?.includes(id) || right.discoveries?.includes(id)) } : {}),
    ...(left.shows || right.shows ? { shows: showsOf([...(left.shows ?? []), ...(right.shows ?? [])]) } : {}),
    version: 1, days, rules, album, lastDay: later(left.lastDay, right.lastDay), flower: later(left.flower, right.flower),
    built: Math.max(left.built, right.built, album.length), lastBuild: later(left.lastBuild, right.lastBuild),
    visits: Math.max(left.visits, right.visits), wins: Math.max(left.wins, right.wins),
    puzzles: Math.max(left.puzzles ?? 0, right.puzzles ?? 0), draft, workshop, lagoon,
  };
}

// Une ancienne fusion pouvait juxtaposer deux albums valides. Ne réparer que ce cas
// structurel. Une commande inconnue ou une sauvegarde incomplète doit rester signalée.
const joined = save.extend({ rules: z.array(ruleSchema).max(10), album: z.array(entrySchema).max(48) });
export function recoverIsland(value: unknown): Island | null {
  if (isIsland(value)) return value;
  const parsed = joined.safeParse(value);
  if (!parsed.success) return null;
  const before = parsed.data;
  const fixed = combineIslands(before, before);
  return isIsland(fixed) ? fixed : null;
}
