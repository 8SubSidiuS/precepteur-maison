/**
 * Le temps de démarrage du soir, tel que le journal l'a relevé : ce qui nourrit le verdict de contexte d'un vrai profil.
 *
 * Le journal garde, pour chaque étape réussie, le temps écoulé avant la première action de l'enfant (`lat`, en ms). Le verdict
 * (`disambiguateTelemetryWithContext`) en tire un écart au rythme attendu :
 *  - le temps de démarrage du soir est la MÉDIANE des `lat` des étapes réussies de la soirée en cours, à partir de 3 étapes ;
 *    en dessous, aucun verdict n'est tiré de la latence (le moteur juge d'après le contexte déclaré) ;
 *  - la référence est la médiane PROPRE À L'ENFANT sur les 4 dernières semaines (hors soirée en cours), à partir de 10 étapes ;
 *    en dessous, le moteur garde sa valeur de référence générale (`DEFAULT_TTFK_REFERENCE_MS`).
 * Une soirée mise de côté (« ce soir ne compte pas ») ne nourrit jamais la référence.
 *
 * Module PUR (aucune dépendance au navigateur ni à React).
 */

import { eveningDayKey } from '@/engines/daily-life/day-clock';
import { median } from './journalAggregates';
import { localDay, shiftDay, type JournalEvent } from './journalEvents';

/** Étapes de la soirée (avec un temps de démarrage connu) à partir desquelles la latence juge la soirée. */
export const MIN_EVENING_STEPS_FOR_TTFK = 3;
/** Étapes des 4 dernières semaines à partir desquelles la référence est celle de l'enfant. */
export const MIN_STEPS_FOR_OWN_TTFK_REFERENCE = 10;
/** Fenêtre de la référence : 4 semaines avant la soirée en cours. */
export const TTFK_REFERENCE_WINDOW_DAYS = 28;

export interface JournalTtfkMeasures {
  /** Médiane des temps de démarrage (ms) des étapes réussies de la soirée ; absente sous 3 étapes. */
  ttfkMs?: number;
  /** Nombre d'étapes de la soirée dont le temps de démarrage est connu (présent avec `ttfkMs`). */
  ttfkStepCount?: number;
  /** Médiane des temps de démarrage (ms) de l'enfant sur les 4 dernières semaines ; absente sous 10 étapes. */
  ttfkReferenceMs?: number;
}

/** Les jours de calendrier que couvre la soirée en cours : la veille aussi quand il est moins de 4 h du matin. */
function eveningDays(now: Date): string[] {
  const calendarDay = localDay(now);
  const eveningDay = eveningDayKey(now);
  return eveningDay === calendarDay ? [calendarDay] : [eveningDay, calendarDay];
}

/** Les temps de démarrage connus des étapes réussies, par jour. */
function latencies(events: readonly JournalEvent[], keep: (day: string) => boolean): number[] {
  const out: number[] = [];
  for (const event of events) {
    if (event.k === 'st' && event.lat !== null && Number.isFinite(event.lat) && event.lat >= 0 && keep(event.d)) out.push(event.lat);
  }
  return out;
}

export function journalTtfkMeasures(
  events: readonly JournalEvent[],
  quarantinedDays: readonly string[],
  now: Date = new Date()
): JournalTtfkMeasures {
  const tonight = eveningDays(now);
  const tonightSet = new Set(tonight);
  const firstDay = tonight[0];
  const windowStart = shiftDay(firstDay, -TTFK_REFERENCE_WINDOW_DAYS);
  const excluded = new Set(quarantinedDays);

  const measures: JournalTtfkMeasures = {};
  const evening = latencies(events, (day) => tonightSet.has(day));
  if (evening.length >= MIN_EVENING_STEPS_FOR_TTFK) {
    const middle = median(evening);
    if (middle !== null) {
      measures.ttfkMs = Math.round(middle);
      measures.ttfkStepCount = evening.length;
    }
  }
  const history = latencies(events, (day) => day >= windowStart && day < firstDay && !excluded.has(day));
  if (history.length >= MIN_STEPS_FOR_OWN_TTFK_REFERENCE) {
    const middle = median(history);
    if (middle !== null && middle > 0) measures.ttfkReferenceMs = Math.round(middle);
  }
  return measures;
}

/** Deux relevés disent-ils la même chose ? (Sert à ne recalculer le verdict que si le journal a changé ce qu'il lui apporte.) */
export function sameTtfkMeasures(a: JournalTtfkMeasures, b: JournalTtfkMeasures): boolean {
  return a.ttfkMs === b.ttfkMs && a.ttfkStepCount === b.ttfkStepCount && a.ttfkReferenceMs === b.ttfkReferenceMs;
}
