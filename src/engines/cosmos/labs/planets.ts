/** Ordre des photographies dans la bande des huit planètes, du Soleil vers l’extérieur. */
export const PLANET_NAMES = {
  mercury: 'Mercure', venus: 'Vénus', earth: 'Terre', mars: 'Mars',
  jupiter: 'Jupiter', saturn: 'Saturne', uranus: 'Uranus', neptune: 'Neptune',
} as const;

export type PlanetId = keyof typeof PLANET_NAMES;
export const PLANET_IDS: readonly PlanetId[] = Object.freeze(Object.keys(PLANET_NAMES) as PlanetId[]);

export function isPlanetId(value: unknown): value is PlanetId {
  return typeof value === 'string' && Object.hasOwn(PLANET_NAMES, value);
}
