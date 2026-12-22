import { z } from 'zod';

export const historyYear = z.number().int().min(-9999).max(9999).refine(year => year !== 0, 'Le calendrier historique ne comporte pas d’année zéro.').meta({ not: { const: 0 } });

export const yearText = (year: number) => Math.abs(year) + (year < 0 ? ' av. J.-C.' : ' apr. J.-C.');
export const yearInWords = (year: number) => Math.abs(year) + (year < 0 ? ' avant Jésus-Christ' : ' après Jésus-Christ');

/** Consecutive coordinates for the historical calendar, including 1 BC followed by AD 1. */
export const continuousYear = (year: number) => (year < 0 ? year + 1 : year);

/** Match a dated source such as « 44 av. J.-C. » with the signed year used by the frise. */
export function signedHistoricalDates(line: string): string {
  return line.replace(/(?<![\p{N}.,+−-])(\d+)\s+(?:(?:av\.?|avant)\s+(?:J\.?\s*[-‑–]?\s*C\.?(?!\p{L})|Jésus[-‑– ]Christ\b|notre ère\b)|B\.?C\.?(?:E\.?)?(?!\p{L}))/giu, '-$1');
}
