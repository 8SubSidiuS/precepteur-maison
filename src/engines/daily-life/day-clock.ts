/**
 * Horloge des jours, sans fuseau ni heure : le Précepteur raisonne en jours de calendrier
 * locaux (« AAAA-MM-JJ »), comme l'agenda d'un collégien.
 *
 * - Radar d'horizon (D10) : « dans combien de jours est le contrôle ? » se recalcule chaque jour
 *   à partir de la date réelle, au lieu d'un compteur figé.
 * - « Mode direct ce soir » : il appartient à une soirée. La soirée change à 4 h du matin, pour
 *   qu'une séance commencée à 23 h 50 ne bascule pas à minuit.
 */

const ISO_DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Heure (locale) à laquelle une soirée se termine. */
export const EVENING_CUTOFF_HOUR = 4;

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

/** Jour de calendrier local d'un instant. */
export function localIsoDay(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function isIsoDay(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const match = ISO_DAY.exec(value);
  if (!match) return false;
  const [, y, m, d] = match.map(Number);
  const probe = new Date(Date.UTC(y, m - 1, d));
  return probe.getUTCFullYear() === y && probe.getUTCMonth() === m - 1 && probe.getUTCDate() === d;
}

/** Midi UTC du jour : l'arithmétique sur les jours ne dépend plus des changements d'heure. */
function utcNoon(isoDay: string): number {
  const [y, m, d] = isoDay.split('-').map(Number);
  return Date.UTC(y, m - 1, d, 12);
}

export function addDaysToIsoDay(isoDay: string, days: number): string {
  const date = new Date(utcNoon(isoDay) + Math.round(days) * DAY_MS);
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

/** Nombre de jours de `fromIsoDay` à `toIsoDay` (négatif si `toIsoDay` est passé). */
export function daysBetweenIsoDays(fromIsoDay: string, toIsoDay: string): number {
  return Math.round((utcNoon(toIsoDay) - utcNoon(fromIsoDay)) / DAY_MS);
}

/** La soirée à laquelle appartient un instant : avant 4 h, c'est encore la soirée de la veille. */
export function eveningDayKey(date: Date, cutoffHour: number = EVENING_CUTOFF_HOUR): string {
  const shifted = new Date(date.getTime());
  if (shifted.getHours() < cutoffHour) shifted.setDate(shifted.getDate() - 1);
  return localIsoDay(shifted);
}

const MONTHS_FR = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];

/** « 2026-10-14 » → « 14 octobre » (« 1er mars » le premier du mois), ou `null` si ce n'est pas un jour valide. */
export function frenchDayMonth(isoDay: string | null | undefined): string | null {
  if (!isIsoDay(isoDay)) return null;
  const [, month, day] = isoDay.split('-').map(Number);
  return `${day === 1 ? '1er' : day} ${MONTHS_FR[month - 1]}`;
}
