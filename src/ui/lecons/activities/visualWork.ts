import { contentFingerprint } from '@/stores/backupFormat';
import type { ActivityOf } from '@/engines/lesson-visual/activities/schema';

export const visualPart = (a: unknown) => 'figure-' + contentFingerprint([JSON.stringify(a)]);
export const visualWorkKey = (key: string, a: unknown) => 'support/' + key + '/' + visualPart(a);

type MapTask = ActivityOf<'map'>;
// One stable slot per label. -1 means no placement. The order of the numbered
// markers is the order of the recipe, including when the globe rotates.
export type Pins = { first: number[]; current: number[] };
export function emptyPins(size: number): Pins {
  return { first: Array(size).fill(-1), current: Array(size).fill(-1) };
}
export function validPins(x: unknown, n: number): x is Pins {
  const p = x as Pins | undefined;
  const list = (v: unknown): v is number[] =>
    Array.isArray(v) && v.length === n && v.every((i) => Number.isInteger(i) && i >= -1 && i < n);
  return (
    !!p &&
    list(p.first) &&
    list(p.current) &&
    p.first.every((v, i) => (v === -1) === (p.current[i] === -1) && (v !== i || p.current[i] === i))
  );
}
export function placePin(p: Pins, label: number, target: number): Pins {
  return {
    first: p.first.map((v, i) => (i === label && v === -1 ? target : v)),
    current: p.current.map((v, i) => (i === label ? target : v)),
  };
}
export function pinHint(map: MapTask, expected: number, actual: number) {
  const a = map.places[actual],
    b = map.places[expected];
  const dx = ((b.lon - a.lon + 540) % 360) - 180;
  const dy = b.lat - a.lat;
  const direction =
    Math.abs(dy) >= Math.abs(dx) * Math.cos(((a.lat + b.lat) * Math.PI) / 360)
      ? dy > 0
        ? 'au nord'
        : 'au sud'
      : dx > 0
        ? 'à l’est'
        : 'à l’ouest';
  const position = Math.abs(dx) === 180 && Math.abs(dy) < 0.001 ? 'sur un autre repère' : 'plus ' + direction;
  return 'Tu as choisi le repère ' + (actual + 1) + '. Cherche « ' + b.label + ' » ' + position + '.';
}

export type Position = { x: number; y: number; observed: number };
export function validPosition(value: unknown, a: ActivityOf<'geometry'>): value is Position {
  const p = value as Position | null;
  return (
    !!p &&
    !!a.move &&
    Number.isFinite(p.x) &&
    p.x >= 0.5 &&
    p.x <= 19.5 &&
    Number.isFinite(p.y) &&
    p.y >= 0.5 &&
    p.y <= 13.5 &&
    Number.isInteger(p.observed) &&
    p.observed >= 0 &&
    p.observed < Math.max(1, a.lengths.length + a.angles.length) &&
    !a.points.some((q) => q.name !== a.move!.name && Math.hypot(p.x - q.x, p.y - q.y) < 0.05)
  );
}
