/** Fixed, fictional parcel features. No text, image, voice or network input is needed. */
export const DATA_LAB_ENGINE_VERSION = 'knn-grid-v1' as const;
export const DATA_LAB_ACTIVITY_ID = 'colis-quais-v1' as const;
export const DATA_LAB_LIMITS = { cards: 80, evaluations: 20, seenFeatureKeys: 100, generation: 100 } as const;
export type Label = 'A' | 'B';
export type Features = { length: number; mass: number };
export type DataCard = {
  id: string;
  features: Features;
  label: Label | null;
  split: 'train' | 'test';
  source: 'provided' | 'created' | 'reserved';
};
export type LabeledCard = DataCard & { label: Label };
export type Dataset = { version: 1; cards: DataCard[] };
export type SimpleRule = { feature: 'length' | 'mass'; threshold: number };
export type DataLabError = { code: string; message: string; cardIds?: string[] };
export type DataLabResult<T> = { valid: true; value: T } | { valid: false; error: DataLabError };
export type LocalModel = {
  version: 1;
  methodVersion: typeof DATA_LAB_ENGINE_VERSION;
  k: 1 | 3;
  training: LabeledCard[];
  trainingFingerprint: string;
  datasetFingerprint: string;
  normalization: { length: 9; mass: 9 };
  tieBreak: 'distance-length-mass-id';
};
export type Neighbor = { cardId: string; label: Label; distanceSquared: number; features: Features };
export type Prediction = { label: Label; neighbors: Neighbor[] };
export type EvaluationRow = {
  card: LabeledCard;
  expected: Label;
  oracleLabel: Label;
  labelMatchesActivity: boolean;
  modelPrediction: Label;
  rulePrediction: Label;
  modelCorrect: boolean;
  ruleCorrect: boolean;
  neighbors: Neighbor[];
};
export type EvaluationSummary = {
  total: number;
  correct: number;
  /** First key: chosen reference label. Second key: predicted label. */
  confusion: Record<Label, Record<Label, number>>;
  byCategory: Record<Label, { total: number; correct: number }>;
  errorCardIds: string[];
};
export type Evaluation = {
  version: 1;
  engineVersion: typeof DATA_LAB_ENGINE_VERSION;
  datasetFingerprint: string;
  trainingFingerprint: string;
  testFingerprint: string;
  /** Kept so an old result can be reproduced without the current editable dataset. */
  modelSnapshot: LocalModel;
  rule: SimpleRule;
  testCards: LabeledCard[];
  rows: EvaluationRow[];
  model: EvaluationSummary;
  baseline: EvaluationSummary;
};
export type DataLabDraft = {
  dataset: Dataset;
  k: 1 | 3;
  rule: SimpleRule;
  model: LocalModel | null;
  evaluations: Evaluation[];
  seenFeatureKeys: string[];
  generation: number;
};
