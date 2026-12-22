/** Filtre de la liste « Cours et devoirs à relire », lu dans `?filtre=` : sans module client, la page serveur l'importe. */
export const draftFilters = ['a-valider', 'archives', 'tout'] as const;
export type DraftFilter = (typeof draftFilters)[number];

export function draftFilterOf(raw: unknown): DraftFilter {
  return draftFilters.find(filter => filter === raw) ?? 'a-valider';
}
