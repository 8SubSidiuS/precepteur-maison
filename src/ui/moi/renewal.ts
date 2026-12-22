/**
 * Renouvellement des passions : toutes les 4 semaines, on demande gentiment « toujours à fond sur… ? »
 * (anti-lassitude, règle 20/80). La date du dernier point est gardée localement, avec une valeur de
 * départ « aujourd'hui » : la première question arrive donc 4 semaines après la première visite.
 */

import { computePassionDviAndWearState } from '@/engines/scaffolding-6e/passion-weaver-20-80';
import { readChildValue, writeChildValue } from '@/stores/childStorage';
import { CHILD_STORAGE_KEYS } from '@/stores/storageKeys';

/** Date du dernier point, propre à chaque enfant. */
const STORAGE_KEY = CHILD_STORAGE_KEYS.passionsPoint;
const DAY_MS = 24 * 60 * 60 * 1000;

function isoDay(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

/** Nombre de jours entiers écoulés depuis une date ISO (jamais négatif, 0 si la date est illisible). */
export function daysSince(iso: string, now: Date = new Date()): number {
  const then = new Date(`${iso.slice(0, 10)}T12:00:00`);
  if (Number.isNaN(then.getTime())) return 0;
  const today = new Date(`${isoDay(now)}T12:00:00`);
  return Math.max(0, Math.round((today.getTime() - then.getTime()) / DAY_MS));
}

/** Vrai quand le moteur recommande de redemander à l'enfant si ses passions sont toujours les bonnes. */
export function isRenewalDue(days: number): boolean {
  return computePassionDviAndWearState({
    passionId: 'point',
    passionName: 'point',
    neutralMedianTtfkMs: 5000,
    passionMedianTtfkMs: 5000,
    consecutiveFastSkipsUnder2s: 0,
    directModeTonightActive: false,
    daysSinceLastRenewal: days,
  }).shouldPrompt4WeekRenewal;
}

/** Date du dernier point (créée à la première lecture). */
export function readLastCheck(now: Date = new Date()): string {
  const stored = readChildValue(STORAGE_KEY);
  if (stored) return stored;
  const today = isoDay(now);
  writeChildValue(STORAGE_KEY, today);
  return today;
}

/** « Oui, toujours » : le prochain point est dans 4 semaines. */
export function markChecked(now: Date = new Date()): string {
  const today = isoDay(now);
  // Sans stockage, la question reviendra à la prochaine visite : acceptable.
  writeChildValue(STORAGE_KEY, today);
  return today;
}

/** « Plus tard » : on repose la question dans une semaine. */
export function snoozeOneWeek(now: Date = new Date()): string {
  const base = new Date(now.getTime() - 21 * DAY_MS);
  const value = isoDay(base);
  // Idem : sans stockage, pas de rappel différé.
  writeChildValue(STORAGE_KEY, value);
  return value;
}
