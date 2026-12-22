/**
 * Où va une donnée d'un problème quand elle doit être convertie : le tableau de conversion (longueurs, masses, contenances,
 * aires) ou l'outil des durées. Les euros et les centimes, les km/h et les m/s, les pourcentages, les degrés n'ont ni
 * l'un ni l'autre : « Convertir » ne doit alors pas être proposé (un bouton qui ne fait rien laisse croire que c'est cassé).
 */

import { DURATION_UNITS, type DurationUnit } from '@/engines/numbers/duration';
import { systemOfUnit, type SystemId } from '@/engines/numbers/units';

export type ConversionTarget =
  | { kind: 'durees'; unit: DurationUnit }
  | { kind: 'tableau'; system: SystemId; unit: string };

/** L'outil qui sait convertir cette unité, ou `null` si aucun ne le sait. */
export function conversionTargetOf(unit: string | null | undefined): ConversionTarget | null {
  if (!unit) return null;
  const duration = DURATION_UNITS.find((u) => u.symbol === unit);
  if (duration) return { kind: 'durees', unit: duration.symbol };
  const system = systemOfUnit(unit);
  return system ? { kind: 'tableau', system, unit } : null;
}
