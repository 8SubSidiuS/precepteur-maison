import type { ResolvedUnivers } from '@/ui/univers';

export type CapLight = 'atelier' | 'embruns' | 'soleil' | 'couchant' | 'cabine' | 'espace' | 'cuivre';

export const universeLight: Record<ResolvedUnivers, CapLight> = {
  horizon: 'atelier', traversee: 'embruns', falaise: 'soleil', orbite: 'espace', circuit: 'soleil',
};

/** Apparent altitude in degrees at the point shown by the landscape. */
export function horizonLight(altitude: number): CapLight {
  if (altitude < -6) return 'espace';
  if (altitude < 7) return 'couchant';
  return 'soleil';
}

export function lightFromRight(light: CapLight) {
  return light === 'couchant' || light === 'cabine' || light === 'cuivre';
}
