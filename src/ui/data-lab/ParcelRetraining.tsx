'use client';

import { useState } from 'react';
import {
  DATA_LAB_LIMITS, featureKey, oracleQuay, predictModel, trainModel,
  type DataCard, type Dataset, type Features, type LocalModel,
} from '@/engines/data-lab';
import { Button, ReadAloudButton } from '@/ui/kit';
import { RETRAIN_LOTS, RETRAIN_QUESTION, retrainReading, retrainScoreReading } from './experiment-text';

const lightMasses = [1, 2, 3];
const heavyMasses = [10, 9, 8];

type Lot = { id: 'same' | 'varied'; title: string; about: string; examples: Features[] };
type LotResult = { reading: string; correct: number };

export function retrainingLots(dataset: Dataset, parcels: Features[]): Lot[] | null {
  const unavailable = new Set(dataset.cards.map(card => featureKey(card.features)));
  // Les mêmes colis servent à mesurer les deux copies. Aucun ne doit servir à les entraîner.
  if (dataset.cards.length + 2 > DATA_LAB_LIMITS.cards || parcels.some(parcel => unavailable.has(featureKey(parcel)))) return null;
  for (const parcel of parcels) unavailable.add(featureKey(parcel));
  for (const short of [3, 4, 2, 5, 1]) {
    for (const long of [8, 7, 9, 6, 10]) {
      const bothAvailable = (mass: number) => [short, long].every(length => !unavailable.has(featureKey({ length, mass })));
      const light = lightMasses.find(bothAvailable);
      const heavy = heavyMasses.find(bothAvailable);
      if (light === undefined || heavy === undefined) continue;
      return [
        { id: 'same', title: 'Essayer le lot court et léger', about: 'le résultat du lot court et léger', examples: [{ length: short, mass: light }, { length: long, mass: heavy }] },
        { id: 'varied', title: 'Essayer le lot court et lourd', about: 'le résultat du lot court et lourd', examples: [{ length: short, mass: heavy }, { length: long, mass: light }] },
      ];
    }
  }
  return null;
}

export function ParcelRetraining({ dataset, model, parcels, lots }: {
  dataset: Dataset;
  model: LocalModel;
  parcels: Features[];
  lots: Lot[];
}) {
  const [results, setResults] = useState<Partial<Record<Lot['id'], LotResult>>>({});
  const usedIds = new Set(dataset.cards.map(card => card.id));
  const newIds = Array.from({ length: dataset.cards.length + 2 }, (_, i) => `essai-lot-${i}`)
    .filter(id => !usedIds.has(id));

  function retrain(lot: Lot) {
    const additions: DataCard[] = lot.examples.map((features, i) => ({
      id: newIds[i], features, label: oracleQuay(features), split: 'train', source: 'created',
    }));
    const copy = trainModel({ version: 1, cards: [...dataset.cards, ...additions] }, model.k);
    if (!copy.valid) return;
    const [light, heavy] = parcels.map(parcel => predictModel(copy.value, parcel));
    if (!light?.valid || !heavy?.valid) return;
    const expected = oracleQuay(parcels[0]);
    const correct = Number(light.value.label === expected) + Number(heavy.value.label === expected);
    const reading = retrainReading(light.value.label, heavy.value.label);
    setResults(current => ({ ...current, [lot.id]: { reading, correct } }));
  }

  return (
    <section aria-label="Change les exemples du modèle" className="space-y-3 rounded-card border border-line p-3">
      <h4 className="font-display text-lg">Change les exemples du modèle</h4>
      <p className="reading">{RETRAIN_QUESTION}</p>
      <div className="flex flex-wrap gap-2">
        <ReadAloudButton text={RETRAIN_QUESTION} label="Lire la consigne" />
        <ReadAloudButton text={RETRAIN_LOTS} label="Lire les deux lots" />
      </div>
      <div className="space-y-2">
        {lots.map(lot => {
          const result = results[lot.id];
          const score = result ? retrainScoreReading(result.correct) : '';
          return (
            <div key={lot.id} className="space-y-2 rounded-card border border-line p-2">
              <p>{lot.examples.map(parcel => `${parcel.length} cm, ${parcel.mass} g, quai ${oracleQuay(parcel)}`).join(' · ')}</p>
              <Button variant="secondary" onClick={() => retrain(lot)}>{lot.title}</Button>
              <div role="status" className="space-y-1">
                {result && <>
                  <p className="reading">{result.reading}</p>
                  <p>{score}</p>
                </>}
              </div>
              {result && <ReadAloudButton text={`${result.reading} ${score}`} about={lot.about} />}
            </div>
          );
        })}
      </div>
      <p className="text-sm text-ink-soft">Ton modèle reste le même.</p>
    </section>
  );
}
