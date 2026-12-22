import { DATA_LAB_ENGINE_VERSION, DATA_LAB_LIMITS, type DataCard, type DataLabDraft, type DataLabResult, type Dataset, type Evaluation, type LabeledCard, type LocalModel, type SimpleRule } from './types';
import { datasetFingerprint, featureKey, trainingFingerprint } from './fingerprints';
import { evaluateSnapshot } from './learning';

export const dataLabFailure = <T>(code: string, message: string, cardIds?: string[]): DataLabResult<T> => ({ valid: false, error: { code, message, ...(cardIds ? { cardIds } : {}) } });
const record = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v) && (Object.getPrototypeOf(v) === Object.prototype || Object.getPrototypeOf(v) === null);
const keys = (v: Record<string, unknown>, names: string[]) => Object.keys(v).every(key => names.includes(key));
const integer = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;
const string = (v: unknown, max: number): v is string => typeof v === 'string' && v.length > 0 && v.length <= max;
// An 80-code-unit ID can use six JSON characters per escaped surrogate.
// Keep every valid 80-card snapshot representable, including those imported IDs.
const MAX_FINGERPRINT_LENGTH = DATA_LAB_LIMITS.cards * 640;

export function validateDataset(input: unknown): DataLabResult<Dataset> {
  if (!record(input) || !keys(input, ['version', 'cards']) || input.version !== 1 || !Array.isArray(input.cards) || input.cards.length > DATA_LAB_LIMITS.cards) return dataLabFailure('invalid-dataset', '80 colis, c’est le maximum. Retire un colis avant d’en ajouter un autre.');
  const ids = new Set<string>();
  const featuresSeen = new Map<string, string>();
  const cards: DataCard[] = [];
  for (const item of input.cards) {
    if (!record(item) || !keys(item, ['id', 'features', 'label', 'split', 'source']) || !string(item.id, 80) || /[\u0000-\u001f]/.test(item.id) || !record(item.features) || !keys(item.features, ['length', 'mass']) || !integer(item.features.length, 1, 10) || !integer(item.features.mass, 1, 10) || !['A', 'B', null].includes(item.label as never) || (item.split !== 'train' && item.split !== 'test') || (item.source !== 'provided' && item.source !== 'created' && item.source !== 'reserved')) return dataLabFailure('invalid-card', 'Chaque carte a une longueur de 1 à 10 cm, une masse de 1 à 10 g, une étiquette A, B ou à choisir, et un rôle déclaré.');
    if (ids.has(item.id)) return dataLabFailure('duplicate-id', 'Deux cartes portent le même identifiant.', [item.id]);
    ids.add(item.id);
    const card: DataCard = { id: item.id, features: { length: item.features.length, mass: item.features.mass }, label: item.label as DataCard['label'], split: item.split, source: item.source };
    const key = featureKey(card.features);
    const duplicate = featuresSeen.get(key);
    if (duplicate) return dataLabFailure('duplicate-features', 'Un autre colis a déjà cette longueur et cette masse. Choisis d’autres mesures.', [duplicate, card.id]);
    if (card.source === 'reserved' && card.split !== 'test') return dataLabFailure('reserved-training', 'Ce colis est réservé au test. Pour apprendre, ajoute un autre colis.', [card.id]);
    featuresSeen.set(key, card.id);
    cards.push(card);
  }
  return { valid: true, value: { version: 1, cards } };
}

export function validateRule(input: unknown): DataLabResult<SimpleRule> {
  if (!record(input) || !keys(input, ['feature', 'threshold']) || (input.feature !== 'length' && input.feature !== 'mass') || !integer(input.threshold, 1, 9)) return dataLabFailure('invalid-rule', 'Choisis une grandeur et un seuil entier de 1 à 9 : jusqu’au seuil, quai A ; au-dessus, quai B.');
  return { valid: true, value: { feature: input.feature, threshold: input.threshold } };
}

export function validateModel(input: unknown): DataLabResult<LocalModel> {
  if (!record(input) || !keys(input, ['version', 'methodVersion', 'k', 'training', 'trainingFingerprint', 'datasetFingerprint', 'normalization', 'tieBreak']) || input.version !== 1 || input.methodVersion !== DATA_LAB_ENGINE_VERSION || (input.k !== 1 && input.k !== 3) || !Array.isArray(input.training) || !string(input.trainingFingerprint, MAX_FINGERPRINT_LENGTH) || !string(input.datasetFingerprint, MAX_FINGERPRINT_LENGTH) || !record(input.normalization) || !keys(input.normalization, ['length', 'mass']) || input.normalization.length !== 9 || input.normalization.mass !== 9 || input.tieBreak !== 'distance-length-mass-id') return dataLabFailure('invalid-model', 'La méthode, la version ou les paramètres de ce modèle sont inconnus.');
  const training = validateDataset({ version: 1, cards: input.training });
  if (!training.valid) return training;
  if (training.value.cards.length < input.k || training.value.cards.some(card => card.split !== 'train' || card.label === null)) return dataLabFailure('invalid-model', 'Le modèle doit conserver au moins k cartes d’entraînement étiquetées.');
  let original: DataLabResult<Dataset>;
  try { original = validateDataset(JSON.parse(input.datasetFingerprint)); } catch { return dataLabFailure('invalid-model', 'L’empreinte du jeu d’entraînement est illisible.'); }
  if (!original.valid || datasetFingerprint(original.value) !== input.datasetFingerprint || trainingFingerprint(original.value) !== input.trainingFingerprint || trainingFingerprint(training.value) !== input.trainingFingerprint) return dataLabFailure('invalid-model', 'Le modèle et ses exemples d’entraînement ne correspondent pas à leur empreinte.');
  return { valid: true, value: { version: 1, methodVersion: DATA_LAB_ENGINE_VERSION, k: input.k, training: training.value.cards as LabeledCard[], trainingFingerprint: input.trainingFingerprint, datasetFingerprint: input.datasetFingerprint, normalization: { length: 9, mass: 9 }, tieBreak: 'distance-length-mass-id' } };
}

function sameTree(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((value, i) => sameTree(value, b[i]));
  if (!record(a) || !record(b)) return false;
  const aKeys = Object.keys(a), bKeys = Object.keys(b);
  return aKeys.length === bKeys.length && aKeys.every(key => Object.hasOwn(b, key) && sameTree(a[key], b[key]));
}
export function validateEvaluation(input: unknown): DataLabResult<Evaluation> {
  if (!record(input) || !keys(input, ['version', 'engineVersion', 'datasetFingerprint', 'trainingFingerprint', 'testFingerprint', 'modelSnapshot', 'rule', 'testCards', 'rows', 'model', 'baseline']) || input.version !== 1 || input.engineVersion !== DATA_LAB_ENGINE_VERSION || !Array.isArray(input.testCards) || input.testCards.length > DATA_LAB_LIMITS.cards) return dataLabFailure('invalid-evaluation', 'Le format de cet essai est inconnu.');
  const model = validateModel(input.modelSnapshot), rule = validateRule(input.rule);
  if (!model.valid) return model;
  if (!rule.valid) return rule;
  const dataset = validateDataset({ version: 1, cards: [...model.value.training, ...input.testCards] });
  if (!dataset.valid) return dataset;
  if (!input.testCards.length || input.testCards.some(card => !record(card) || card.split !== 'test' || card.label === null)) return dataLabFailure('invalid-evaluation', 'Un essai conserve des cartes de test étiquetées et séparées.');
  const expected = evaluateSnapshot(dataset.value, model.value, rule.value);
  if (!sameTree(input, expected)) return dataLabFailure('invalid-evaluation', 'Les résultats enregistrés ne correspondent pas aux cartes, à la règle et au modèle de cet essai.');
  return { valid: true, value: expected };
}

export function validateDataLabDraft(input: unknown): DataLabResult<DataLabDraft> {
  if (!record(input) || !keys(input, ['dataset', 'k', 'rule', 'model', 'evaluations', 'seenFeatureKeys', 'generation']) || (input.k !== 1 && input.k !== 3) || !Array.isArray(input.evaluations) || input.evaluations.length > DATA_LAB_LIMITS.evaluations || !Array.isArray(input.seenFeatureKeys) || input.seenFeatureKeys.length > DATA_LAB_LIMITS.seenFeatureKeys || !integer(input.generation, 0, DATA_LAB_LIMITS.generation)) return dataLabFailure('invalid-draft', 'L’atelier conserve au maximum 80 cartes, 20 essais et 100 positions déjà rencontrées.');
  const dataset = validateDataset(input.dataset), rule = validateRule(input.rule);
  if (!dataset.valid) return dataset;
  if (!rule.valid) return rule;
  const model = input.model === null ? null : validateModel(input.model);
  if (model && !model.valid) return model;
  const seen = new Set<string>();
  for (const item of input.seenFeatureKeys) {
    if (typeof item !== 'string' || !/^(?:[1-9]|10):(?:[1-9]|10)$/.test(item) || seen.has(item)) return dataLabFailure('invalid-history', 'La liste des cartes déjà rencontrées contient une entrée invalide.');
    seen.add(item);
  }
  const evaluations: Evaluation[] = [];
  for (const evaluation of input.evaluations) {
    const result = validateEvaluation(evaluation);
    if (!result.valid) return result;
    evaluations.push(result.value);
  }
  return { valid: true, value: { dataset: dataset.value, k: input.k, rule: rule.value, model: model?.valid ? model.value : null, evaluations, seenFeatureKeys: [...seen], generation: input.generation } };
}
