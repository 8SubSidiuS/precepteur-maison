import type { DataCard, Dataset } from './types';

export const featureKey = (features: DataCard['features']): string => `${features.length}:${features.mass}`;
export function canonicalCards(cards: readonly DataCard[]): DataCard[] {
  return cards.map(card => ({ id: card.id, features: { length: card.features.length, mass: card.features.mass }, label: card.label, split: card.split, source: card.source }))
    .sort((a, b) => a.features.length - b.features.length || a.features.mass - b.features.mass || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}
/** A bounded canonical serialization, not a cryptographic hash or an identity. */
export const datasetFingerprint = (dataset: Dataset): string => JSON.stringify({ version: 1, cards: canonicalCards(dataset.cards) });
export const trainingFingerprint = (dataset: Dataset): string => datasetFingerprint({ version: 1, cards: dataset.cards.filter(card => card.split === 'train') });
export const testFingerprint = (dataset: Dataset): string => datasetFingerprint({ version: 1, cards: dataset.cards.filter(card => card.split === 'test') });
