export const martianSites = {
  phobos: { name: 'Phobos', radiusMetres: 11080, outer: 1.26, grid: 4096, spacing: 18 },
  deimos: { name: 'Déimos', radiusMetres: 6200, outer: 1.4, grid: 2048, spacing: 20 },
} as const;
export type MartianMoonId = keyof typeof martianSites;
export function isMartianMoon(id: unknown): id is MartianMoonId {
  return id === 'phobos' || id === 'deimos';
}
