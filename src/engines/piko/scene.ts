import { z } from 'zod';
import { isIsoDay } from '@/engines/daily-life/day-clock';
import { gestures, sceneSchema, trails, type Act, type Scene, type SceneReply, type Step } from '@/shared/piko-scene';
import { triggers, type Trigger } from '@/shared/piko';

/** Only the closed recipe is saved. The child's sentence is never part of the island. */
export const savedScenes = z.array(sceneSchema.extend({ day: z.string().refine(isIsoDay) }).strict()).max(triggers.length)
  .refine(all => new Set(all.map(s => s.trigger)).size === all.length);
export type SavedScene = z.infer<typeof savedScenes>[number];

const phrases: Record<Act, string> = {
  saute: 'Piko saute', danse: 'Piko danse', tourne: 'Piko tourne', flotte: 'Piko flotte', etire: 'Piko s’étire', cache: 'Piko se cache',
  rougit: 'Piko rougit', rit: 'Piko rit', grandit: 'Piko grandit', salue: 'Piko dit bonjour', chante: 'Piko chante',
  etoiles: 'des étoiles apparaissent', coeurs: 'des cœurs apparaissent', bulles: 'des bulles apparaissent',
  fleurs: 'des fleurs apparaissent', notes: 'des notes de musique apparaissent', neige: 'il neige',
  arcenciel: 'un arc-en-ciel apparaît', artifice: 'un feu d’artifice éclate', crabe: 'un crabe arrive',
  poisson: 'un poisson arrive', chapeau: 'Piko met un chapeau', lunettes: 'Piko met des lunettes',
};
const tint = { soleil: 'en doré', corail: 'en corail', lagon: 'en turquoise', lilas: 'en violet', aucune: '' };
export const isGesture = (act: Act) => (gestures as readonly Act[]).includes(act);
export const isTrail = (act: Act) => (trails as readonly Act[]).includes(act);
const colored = (act: Act) => isTrail(act) || act === 'artifice';

export function describeStep({ act, pace, hue }: Step) {
  return phrases[act] + (isGesture(act) && pace !== 'normal' ? pace === 'lent' ? ' lentement' : ' vite' : '') +
    (colored(act) && hue !== 'aucune' ? ' ' + tint[hue] : '');
}
export const suggestAct = (act: Act) => phrases[act];

const length = { lent: 1700, normal: 1100, vite: 650 };
/** Steps that happen together share one beat. */
export function beats(steps: Step[]) {
  const all: { steps: Step[]; ms: number }[] = [];
  for (const step of steps) {
    const ms = Math.max(length[step.pace], isGesture(step.act) ? 0 : 1600) + 200;
    const last = all.at(-1);
    if (last && step.together) { last.steps.push(step); last.ms = Math.max(last.ms, ms); }
    else all.push({ steps: [step], ms });
  }
  return all;
}
export function describeScene(steps: Step[]) {
  const text = beats(steps).map(beat => beat.steps.map(describeStep).join(' et ')).join(', puis ') + '.';
  return text[0].toUpperCase() + text.slice(1);
}

/** One thing to try next, taken from what the child's own prompt left open. */
export function nextAdvice({ steps, trigger, missing }: Pick<SceneReply, 'steps' | 'trigger' | 'missing'>) {
  if (steps.some(step => step.from === 'codex')) return 'Codex a choisi à ta place. Dis exactement ce que tu veux voir.';
  if (missing.length) return 'Une partie de ton idée n’existe pas dans le jeu. Demande autre chose à la place.';
  if (!trigger) return 'Tu n’as pas dit quand. Écris par exemple « au réveil » ou « au goûter ».';
  if (beats(steps).length === 1) return 'Raconte la suite. Le mot « puis » donne l’ordre à Codex.';
  if (steps.some(step => isGesture(step.act)) && steps.every(step => step.pace === 'normal')) return 'Dis si Piko bouge lentement ou vite.';
  if (steps.some(step => colored(step.act) && step.hue === 'aucune')) return 'Dis la couleur que tu imagines.';
  return 'Tu as dit quand, quoi et comment. C’est un prompt précis.';
}

export const sceneFor = (scenes: SavedScene[] | undefined, trigger: Trigger) => scenes?.find(s => s.trigger === trigger);
export function putScene(scenes: SavedScene[] | undefined, scene: Scene, day: string): SavedScene[] {
  return [{ ...scene, day }, ...(scenes ?? []).filter(s => s.trigger !== scene.trigger)];
}
/** For each moment keep the side that changed since the common version, including a removal. */
export function mergeScenes(left?: SavedScene[], right?: SavedScene[], base?: SavedScene[]) {
  const same = (a?: SavedScene, b?: SavedScene) => JSON.stringify(a) === JSON.stringify(b);
  return triggers.flatMap(trigger => {
    const [a, b, old] = [left, right, base].map(all => sceneFor(all, trigger));
    if (old && same(a, old)) return b ?? [];
    if (old && same(b, old)) return a ?? [];
    if (!a || !b) return a ?? b ?? [];
    return a.day >= b.day ? a : b;
  });
}
