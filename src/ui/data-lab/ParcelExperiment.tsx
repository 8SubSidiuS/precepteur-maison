'use client';

import { useEffect, useRef, useState } from 'react';
import { oracleQuay, predictModel, type Dataset, type Features, type LocalModel } from '@/engines/data-lab';
import { Button, ReadAloudButton } from '@/ui/kit';
import { CONTROL } from '@/ui/programming/BlockEditor';
import { ColisMesure } from './ColisMesure';
import { ParcelRetraining, retrainingLots } from './ParcelRetraining';
import { EXPERIMENT_QUESTION, experimentReading } from './experiment-text';

const hypotheses = [
  { id: 'same', text: 'Le même quai' },
  { id: 'different', text: 'Deux quais différents' },
  { id: 'unsure', text: 'Je ne sais pas encore' },
] as const;
type Hypothesis = (typeof hypotheses)[number]['id'];

const trialMasses = [1, 10];
export function ParcelExperiment({ model, dataset, onInspect }: {
  model: LocalModel;
  dataset: Dataset;
  onInspect: (parcels: Features[]) => void;
}) {
  // Ne pas révéler la décision du modèle sur une carte mise de côté pour la comparaison.
  const reservedLengths = new Set(dataset.cards.filter(card =>
    card.split === 'test' && trialMasses.includes(card.features.mass)
  ).map(card => card.features.length));
  const lengths = Array.from({ length: 10 }, (_, i) => i + 1).filter(n => !reservedLengths.has(n));
  const [selected, setLength] = useState(3);
  const length = lengths.includes(selected) ? selected : lengths[0];
  const [guess, setGuess] = useState<Hypothesis | null>(null);
  const lengthSelect = useRef<HTMLSelectElement>(null);
  const resultHeading = useRef<HTMLParagraphElement>(null);
  useEffect(() => { if (guess) resultHeading.current?.focus(); }, [guess]);
  if (length === undefined) return <p>Pas d’essai possible ici : toutes les longueurs servent déjà au test. Tu les verras à l’étape « Comparer ».</p>;
  const parcels = trialMasses.map(mass => ({ length, mass }));
  const lots = retrainingLots(dataset, parcels);
  const [light, heavy] = guess ? parcels.map(features => predictModel(model, features)) : [];
  const observed = light?.valid && heavy?.valid ? [light.value, heavy.value] as const : null;
  const same = observed !== null && observed[0].label === observed[1].label;
  const reading = observed ? experimentReading(observed[0].label, observed[1].label, oracleQuay(parcels[0])) : '';

  return (
    <section aria-label="Mon essai avec deux colis" className="space-y-4 rounded-card border-2 border-kelp bg-surface p-4">
      <h3 className="font-display text-xl">Deux colis de même longueur</h3>
      <p className="reading">{EXPERIMENT_QUESTION}</p>
      <ReadAloudButton text={EXPERIMENT_QUESTION} about="la question des deux colis" />
      <label className="block">Longueur des deux colis
        <select ref={lengthSelect} className={CONTROL} value={length} onChange={event => { setLength(Number(event.target.value)); setGuess(null); }}>
          {lengths.map(n => <option key={n} value={n}>{n} cm</option>)}
        </select>
      </label>
      <p className="text-sm text-ink-soft">Les deux colis de cet essai sont différents de ceux gardés pour le test.</p>
      <div className="grid grid-cols-2 gap-3">
        {parcels.map(parcel => <div key={parcel.mass} className="min-w-0">
          <ColisMesure longueur={length} masse={parcel.mass} />
          <p className="text-sm">{length} cm · {parcel.mass} g</p>
        </div>)}
      </div>
      {!guess && <div role="group" aria-label="Mon hypothèse" className="flex flex-wrap gap-2">
        {hypotheses.map(({ id, text }) => <Button key={id} variant="secondary"
          onClick={() => { onInspect([...parcels, ...(lots?.flatMap(lot => lot.examples) ?? [])]); setGuess(id); }}>{text}</Button>)}
      </div>}
      {guess && <p className="text-sm">Ton idée de départ : {hypotheses.find(option => option.id === guess)?.text}.</p>}
      <div className="space-y-2">
        {observed && <>
          <p ref={resultHeading} tabIndex={-1} className="font-semibold">{same ? 'Ton modèle a choisi le même quai.' : 'Ton modèle a changé de quai quand la masse a changé.'}</p>
          <p className="reading">{reading}</p>
          {guess !== 'unsure' && (guess === 'same') !== same && <p>La machine a choisi autre chose que ce que tu imaginais. Regarde quels voisins elle a suivis.</p>}
        </>}
      </div>
      {observed && <>
        <ReadAloudButton text={reading} about="le résultat de ton essai" />
        <details className="text-sm"><summary className="tap flex min-h-11 cursor-pointer items-center font-medium">Voir les voisins de ces deux colis</summary>
          {observed.map((prediction, i) => <div key={parcels[i].mass} className="mt-2">
            <p className="font-semibold">Pour le colis de {parcels[i].mass} g</p>
            <ul className="list-disc pl-5">{prediction.neighbors.map(n => <li key={n.cardId}>{n.features.length} cm · {n.features.mass} g · quai {n.label}</li>)}</ul>
          </div>)}
        </details>
        {lots && <ParcelRetraining dataset={dataset} model={model} parcels={parcels} lots={lots} />}
        <Button onClick={() => { setGuess(null); lengthSelect.current?.focus(); }}>Faire un autre essai</Button>
      </>}
    </section>
  );
}
