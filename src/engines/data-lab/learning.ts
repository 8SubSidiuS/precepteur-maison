import { DATA_LAB_ENGINE_VERSION, DATA_LAB_LIMITS, type DataCard, type DataLabDraft, type DataLabResult, type Dataset, type Evaluation, type EvaluationRow, type EvaluationSummary, type Features, type Label, type LabeledCard, type LocalModel, type Prediction, type SimpleRule } from './types';
import { canonicalCards, datasetFingerprint, featureKey, testFingerprint, trainingFingerprint } from './fingerprints';
import { dataLabFailure, validateDataset, validateModel, validateRule } from './validation';

export const oracleQuay = (features: Features): Label => features.length <= 5 ? 'A' : 'B';
export const predictRule = (features: Features, rule: SimpleRule): Label => features[rule.feature] <= rule.threshold ? 'A' : 'B';

export function trainModel(input: unknown, k: 1 | 3): DataLabResult<LocalModel> {
  const dataset = validateDataset(input);
  if (!dataset.valid) return dataset;
  if (k !== 1 && k !== 3) return dataLabFailure('invalid-k', 'Choisis 1 ou 3 voisins.');
  const training = canonicalCards(dataset.value.cards.filter(card => card.split === 'train'));
  if (training.length < k) return dataLabFailure('not-enough-training', `Il faut au moins ${k} colis pour apprendre avec ${k} voisin${k > 1 ? 's' : ''}.`);
  const missing = training.filter(card => card.label === null);
  if (missing.length) return dataLabFailure('missing-training-label', 'Choisis un quai pour chaque colis qui sert à apprendre. Ensuite, entraîne la machine.', missing.map(card => card.id));
  return { valid: true, value: { version: 1, methodVersion: DATA_LAB_ENGINE_VERSION, k, training: training as LabeledCard[], trainingFingerprint: trainingFingerprint(dataset.value), datasetFingerprint: datasetFingerprint(dataset.value), normalization: { length: 9, mass: 9 }, tieBreak: 'distance-length-mass-id' } };
}

export function isModelStale(dataset: Dataset, model: LocalModel | null): boolean {
  return !model || trainingFingerprint(dataset) !== model.trainingFingerprint;
}

function predictSnapshot(model: LocalModel, features: Features): Prediction {
  const neighbors = model.training.map(card => ({ cardId: card.id, label: card.label, features: { ...card.features },
    distanceSquared: ((features.length - card.features.length) ** 2 + (features.mass - card.features.mass) ** 2) / 81,
  })).sort((a, b) => a.distanceSquared - b.distanceSquared || a.features.length - b.features.length || a.features.mass - b.features.mass || (a.cardId < b.cardId ? -1 : a.cardId > b.cardId ? 1 : 0)).slice(0, model.k);
  const aVotes = neighbors.filter(neighbor => neighbor.label === 'A').length;
  // k is odd and enough labeled cards are required, so a voting tie cannot occur.
  return { label: aVotes > neighbors.length / 2 ? 'A' : 'B', neighbors };
}

export function predictModel(input: unknown, features: Features): DataLabResult<Prediction> {
  const model = validateModel(input);
  if (!model.valid) return model;
  const card = validateDataset({ version: 1, cards: [{ id: 'query', features, label: null, split: 'test', source: 'created' }] });
  if (!card.valid) return card;
  return { valid: true, value: predictSnapshot(model.value, card.value.cards[0].features) };
}

function summarize(rows: EvaluationRow[], field: 'modelPrediction' | 'rulePrediction'): EvaluationSummary {
  const summary: EvaluationSummary = { total: rows.length, correct: 0, confusion: { A: { A: 0, B: 0 }, B: { A: 0, B: 0 } }, byCategory: { A: { total: 0, correct: 0 }, B: { total: 0, correct: 0 } }, errorCardIds: [] };
  for (const row of rows) {
    summary.confusion[row.expected][row[field]] += 1;
    summary.byCategory[row.expected].total += 1;
    if (row.expected === row[field]) { summary.correct += 1; summary.byCategory[row.expected].correct += 1; }
    else summary.errorCardIds.push(row.card.id);
  }
  return summary;
}

/** Internal recomputation for validated snapshots; public callers should use evaluateModel. */
export function evaluateSnapshot(dataset: Dataset, model: LocalModel, rule: SimpleRule): Evaluation {
  const testCards = canonicalCards(dataset.cards.filter(card => card.split === 'test')) as LabeledCard[];
  const rows: EvaluationRow[] = testCards.map(card => {
    const prediction = predictSnapshot(model, card.features);
    const rulePrediction = predictRule(card.features, rule);
    const oracleLabel = oracleQuay(card.features);
    return { card, expected: card.label, oracleLabel, labelMatchesActivity: card.label === oracleLabel, modelPrediction: prediction.label, rulePrediction, modelCorrect: prediction.label === card.label, ruleCorrect: rulePrediction === card.label, neighbors: prediction.neighbors };
  });
  return { version: 1, engineVersion: DATA_LAB_ENGINE_VERSION, datasetFingerprint: datasetFingerprint(dataset), trainingFingerprint: model.trainingFingerprint, testFingerprint: testFingerprint(dataset), modelSnapshot: JSON.parse(JSON.stringify(model)) as LocalModel, rule: { ...rule }, testCards, rows, model: summarize(rows, 'modelPrediction'), baseline: summarize(rows, 'rulePrediction') };
}

export function evaluateModel(input: unknown, modelInput: unknown, ruleInput: unknown): DataLabResult<Evaluation> {
  const dataset = validateDataset(input), model = validateModel(modelInput), rule = validateRule(ruleInput);
  if (!dataset.valid) return dataset;
  if (!model.valid) return model;
  if (!rule.valid) return rule;
  if (isModelStale(dataset.value, model.value)) return dataLabFailure('stale-model', 'Les colis pour apprendre ont changé. Entraîne la machine à nouveau, puis compare. Tes anciens essais sont gardés.');
  const tests = dataset.value.cards.filter(card => card.split === 'test');
  if (!tests.length) return dataLabFailure('empty-test', 'Il n’y a aucun colis pour tester. Dans l’étape « Trier », ouvre « Voir tous les colis » et ajoute un colis avec le rôle « Pour tester ».');
  const unlabeled = tests.filter(card => card.label === null);
  if (unlabeled.length) return dataLabFailure('missing-test-label', 'Un colis pour tester n’a pas encore de quai. Choisis son quai dans l’étape « Trier », puis compare.', unlabeled.map(card => card.id));
  return { valid: true, value: evaluateSnapshot(dataset.value, model.value, rule.value) };
}

export function shouldOfferFreshTest(draft: DataLabDraft): boolean {
  // Corriger une étiquette ne rend pas le colis inédit pour l’enfant.
  const currentParcels = new Set(draft.dataset.cards.filter(card => card.split === 'test').map(card => featureKey(card.features)));
  return draft.evaluations.filter(({ testCards }) => testCards.length === currentParcels.size &&
    testCards.every(card => currentParcels.has(featureKey(card.features)))).length >= 2;
}

/** Return a NEW test set; the caller explicitly replaces the previous test cards and keeps their history. */
export function reserveTestCards(input: unknown, seenFeatureKeys: string[], generation: number, count = 4): DataLabResult<DataCard[]> {
  const dataset = validateDataset(input);
  if (!dataset.valid) return dataset;
  if (!Number.isInteger(generation) || generation < 0 || generation > DATA_LAB_LIMITS.generation || !Number.isInteger(count) || count < 1 || count > 20 || !Array.isArray(seenFeatureKeys) || seenFeatureKeys.length > 100 || seenFeatureKeys.some(key => typeof key !== 'string' || !/^(?:[1-9]|10):(?:[1-9]|10)$/.test(key))) return dataLabFailure('invalid-reservation', 'Le numéro du jeu et son historique doivent rester dans les limites de l’atelier.');
  if (generation === DATA_LAB_LIMITS.generation) return dataLabFailure('generation-limit', 'Tu as utilisé tous les nouveaux tests de cet atelier. Tes colis et tes anciens essais sont gardés.');
  if (dataset.value.cards.filter(card => card.split === 'train').length + count > DATA_LAB_LIMITS.cards) return dataLabFailure('card-limit', 'Il y aurait plus de 80 colis. Retire quelques colis, puis réessaie.');
  const excluded = new Set([...seenFeatureKeys, ...dataset.value.cards.map(card => featureKey(card.features))]);
  const grid: Features[] = [];
  for (let length = 1; length <= 5; length += 1) for (let mass = 10; mass >= 1; mass -= 1) grid.push({ length, mass }, { length: 11 - length, mass: 11 - mass });
  const offset = (generation * count) % grid.length;
  const candidates = [...grid.slice(offset), ...grid.slice(0, offset)].filter(features => !excluded.has(featureKey(features)));
  if (candidates.length < count) return dataLabFailure('reserved-exhausted', 'Il ne reste plus assez de colis jamais vus pour faire un nouveau test. Tu peux encore relire tes anciens essais.');
  const usedIds = new Set(dataset.value.cards.map(card => card.id));
  const cards = candidates.slice(0, count).map(features => {
    const base = `reserved-${generation}-${features.length}-${features.mass}`;
    let id = base, suffix = 0;
    while (usedIds.has(id)) id = `${base}-${++suffix}`;
    usedIds.add(id);
    return { id, features, label: oracleQuay(features), split: 'test' as const, source: 'reserved' as const };
  });
  return { valid: true, value: cards };
}
