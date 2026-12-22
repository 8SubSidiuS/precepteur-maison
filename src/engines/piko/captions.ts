import { z } from 'zod';
import { ideaSchema, matches, triggers, type Idea, type Rule, type Trigger } from '@/shared/piko';
import type { Island } from './game';

export const moods = ['joie', 'eau', 'calme'] as const;
export const captionsSchema = z.array(ideaSchema.extend({ mood: z.enum(moods) }).strict())
  .max(triggers.length).refine(rows => new Set(rows.map(r => r.trigger)).size === rows.length);
export type Caption = z.infer<typeof captionsSchema>[number];
export type Cue = 'short' | 'moment' | 'live' | 'current';
export type Example = Idea & { source: 'original' | 'active' | 'past' };

// One example per active scene, plus at most two different older lines per scene.
// Replaying or recolouring a scene must not give its words extra weight.
export function examplesFor(island: Island, defaults: Record<Trigger, Rule>): Example[] {
  return triggers.flatMap(trigger => {
    const active = island.rules.find(r => r.trigger === trigger);
    const { move, effect } = active ?? defaults[trigger];
    const rows: Example[] = [{ trigger, move, effect, source: active ? 'active' : 'original' }];
    for (const { rule } of island.album) {
      if (rule.trigger !== trigger || rows.some(row => matches(rule, row))) continue;
      rows.push({ trigger, move: rule.move, effect: rule.effect, source: 'past' });
      if (rows.length === 3) break;
    }
    return rows;
  });
}

export function cueFor(moment: boolean, current: boolean): Cue {
  if (moment) return current ? 'current' : 'moment';
  return current ? 'live' : 'short';
}

// P(move) × P(effect | move) cancels the intermediate count.
// The same pair can be right even if it also occurs in other scenes.
export function chances(rows: Example[], { move, effect }: Idea) {
  return rows.filter(r => r.move === move && r.effect === effect).length;
}

// Tiny conditional language model. The two variable tokens of a line are sampled
// one at a time. The second distribution depends on the first token actually drawn.
export function context(rows: Example[], trigger: Trigger, cue: Cue) {
  return rows.filter(r => (cue === 'short' || cue === 'live' || r.trigger === trigger)
    && (cue === 'short' || cue === 'moment' || r.source !== 'past'));
}

export function nextWord<T extends 'move' | 'effect'>(rows: Example[], field: T) {
  const counts = new Map<Idea[T], number>();
  for (const row of rows) counts.set(row[field], (counts.get(row[field]) ?? 0) + 1);
  const words = Array.from(counts, ([word, count]) => ({ word, count }))
    .sort((a, b) => b.count - a.count);
  return { words, draw: (random = Math.random) => rows[Math.floor(random() * rows.length)][field] };
}

export function captionFor(island: Island, rule: Rule) {
  return island.captions?.find(line => matches(rule, line));
}

export function setCaption(island: Island, rule: Rule, mood?: Caption['mood']): Island {
  if (!island.rules.some(r => matches(r, rule))) return island;
  const { trigger, move, effect } = rule;
  const captions = (island.captions ?? []).filter(line => line.trigger !== trigger);
  if (mood) captions.push({ trigger, move, effect, mood });
  return { ...island, captions };
}

// Merge by scene. A caption cannot speak for a reaction changed on another device.
export function mergeCaptions(left: Island, right: Island, rules: Rule[], base?: Island) {
  if (!left.captions && !right.captions && !base?.captions) return {};
  const captions = rules.flatMap(rule => {
    const a = captionFor(left, rule), b = captionFor(right, rule);
    const old = base && captionFor(base, rule);
    const chosen = a?.mood === old?.mood ? b : a;
    return chosen ? [chosen] : [];
  });
  return { captions };
}
