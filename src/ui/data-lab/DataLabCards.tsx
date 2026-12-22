'use client';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { newProjectIdentifier } from '@/stores/projects';
import { type DataCard, type Dataset, type Label, oracleQuay, validateDataset } from '@/engines/data-lab';
import { Button } from '@/ui/kit';
import { CONTROL } from '@/ui/programming/BlockEditor';

import { ColisMesure } from './ColisMesure';

const numbers = Array.from({ length: 10 }, (_, i) => i + 1);
type CardProps = {
  dataset: Dataset;
  onChange: (dataset: Dataset) => void;
  reviewCardId: string | null;
  onReviewFocused: () => void;
};

// La paire longueur/masse est unique dans un jeu, y compris après un import.
function measures(card: DataCard) {
  return `de ${card.features.length} cm et ${card.features.mass} g`;
}

export function DataLabCards(props: CardProps) {
  const { dataset, reviewCardId, onChange } = props;
  const training = dataset.cards.filter(card => card.split === 'train');
  const missing = training.filter(card => card.label === null);
  const [all, setAll] = useState(Boolean(reviewCardId) || !training.length);
  const [chosen, setChosen] = useState(() => missing[0]?.id ?? training[0]?.id);
  const current = training.find(card => card.id === chosen) ?? missing[0] ?? training[0];
  const index = training.indexOf(current);
  const heading = useRef<HTMLHeadingElement>(null);
  const full = all || Boolean(reviewCardId) || !current;
  const moved = useRef(false);
  const picked = useRef(false);
  const feedback = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (moved.current) {
      moved.current = false;
      heading.current?.focus();
    }
  }, [current?.id, full]);
  // Uniquement après un choix, jamais au chargement ou pendant la sauvegarde.
  useLayoutEffect(() => {
    if (!picked.current) return;
    picked.current = false;
    feedback.current?.scrollIntoView?.({ block: 'nearest' });
  }, [dataset]);
  const move = (card: DataCard) => {
    moved.current = true;
    setChosen(card.id);
  };
  const next = training[index + 1] ?? missing[0];
  const pick = (label: Label) => {
    if (current.label === label) return;
    picked.current = true;
    onChange({
      ...dataset,
      cards: dataset.cards.map(card => card.id === current.id ? { ...card, label } : card),
    });
  };
  return <div className="space-y-3">
    {!full &&
      <section className="hp-colis-seul max-w-3xl space-y-2 rounded-card border border-line bg-raised p-3 sm:space-y-3 sm:p-4">
        <h2 ref={heading} tabIndex={-1} className="font-display text-lg sm:text-xl">
          Colis {index + 1} sur {training.length}<span className="max-sm:sr-only"> · Quel quai ?</span>
        </h2>
        <p className="sr-only">Longueur {current.features.length} cm. Masse {current.features.mass} g.</p>
        <ColisMesure longueur={current.features.length} masse={current.features.mass} />
        <div role="group" aria-label="Choisir le quai" className="grid grid-cols-2 gap-3">
          {(['A', 'B'] as const).map(label => <Button key={label} variant={current.label === label ? 'primary' : 'secondary'}
            aria-pressed={current.label === label} onClick={() => pick(label)}>Quai {label}</Button>)}
        </div>
        <p role="status" className="text-sm text-ink-soft">
          {!current.label ? 'Regarde la longueur et choisis le quai.' :
            current.label !== oracleQuay(current.features)
              ? `Le colis mesure ${current.features.length} cm. Au port, il irait au quai ${oracleQuay(current.features)}. Tu peux changer ton choix ou le garder pour voir ce que la machine apprend.`
              : !missing.length ? 'Tu as trié tous les exemples. Tu peux entraîner la machine.' :
                `Tu as choisi le quai ${current.label}, comme au port.`}
        </p>
        <div ref={feedback} className="flex flex-wrap items-center justify-between gap-2 max-sm:scroll-mb-24">
          {index > 0 && <Button size="sm" variant="ghost" onClick={() => move(training[index - 1])}>Colis précédent</Button>}
          {current.label && next && <Button className="ml-auto" onClick={() => move(next)}>
            {index + 1 < training.length ? 'Colis suivant' : 'Finir le tri'}
          </Button>}
        </div>
      </section>}
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p role="status" className="font-semibold">{training.length
        ? `Colis triés · ${training.length - missing.length} sur ${training.length}`
        : 'Ajoute un colis pour commencer.'}</p>
      {current && <Button variant="secondary" size="sm" onClick={() => { moved.current = full; setAll(!full); }}>
        {full ? 'Un colis à la fois' : 'Voir tous les colis'}
      </Button>}
    </div>
    {full && <AllCards {...props} />}
  </div>;
}

function AllCards({ dataset, onChange, reviewCardId, onReviewFocused }: CardProps) {
  const [note, setNote] = useState('');
  const add = useRef<HTMLButtonElement>(null);
  const prefixe = useId();
  const usageDeplace = useRef<string | null>(null);
  useLayoutEffect(() => {
    if (reviewCardId) {
      document.getElementById(`${prefixe}-label-${reviewCardId}`)?.focus();
      onReviewFocused();
    }
  }, [prefixe, reviewCardId, onReviewFocused]);
  useLayoutEffect(() => {
    if (usageDeplace.current !== null) {
      document.getElementById(usageDeplace.current)?.focus();
      usageDeplace.current = null;
    }
  }, [dataset]);
  const [length, setLength] = useState(5), [mass, setMass] = useState(5), [split, setSplit] = useState<'train' | 'test'>('train');
  const [openCardIds, setOpenCardIds] = useState<Record<string, boolean>>({});
  const commit = (cards: DataCard[]) => {
    const next = validateDataset({ version: 1, cards });
    if (!next.valid) { setNote(next.error.message); return; }
    setNote(''); onChange(next.value);
  };
  const update = (id: string, patch: Partial<DataCard>) => commit(dataset.cards.map(c => c.id === id ? { ...c, ...patch } : c));
  return <div className="space-y-4">
    <p>Choisis un quai pour chaque colis. Utilise « Modifier les mesures » pour changer sa longueur, sa masse ou son rôle.</p>
    <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">{(['train', 'test'] as const).map(group => <section key={group} className="space-y-3 rounded-card border border-line bg-surface p-4">
      <div className="space-y-0.5">
        <h2 className="font-display text-xl">{group === 'train' ? 'Pour apprendre' : 'Pour tester'} · {dataset.cards.filter(c => c.split === group).length}</h2>
        <p className="text-xs text-ink-soft">
          {group === 'train'
            ? 'La machine apprend avec ces exemples.'
            : 'On garde ces colis à part pour vérifier ce que la machine a appris.'}
        </p>
      </div>
      {!dataset.cards.some(c => c.split === group) && <p>Ajoute un colis ou change le rôle d’un colis.</p>}
      <ul className="space-y-2.5">{dataset.cards.filter(c => c.split === group).map(card => <li key={card.id} className="space-y-2 rounded-xl border border-line bg-raised p-3" aria-label={`Colis ${measures(card)}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-semibold text-ink">Colis {dataset.cards.indexOf(card) + 1}</p>
          <div className="flex flex-wrap items-center gap-1.5 text-xs font-medium">
            <span className="rounded-full border border-line bg-surface px-2.5 py-0.5 text-ink">{card.features.length} cm · {card.features.mass} g</span>
            <span className="rounded-full bg-surface px-2.5 py-0.5 text-ink-soft">{card.split === 'train' ? 'Pour apprendre' : 'Pour tester'}</span>
          </div>
        </div>
        <ColisMesure longueur={card.features.length} masse={card.features.mass} quai={card.label} />
        <div className="flex flex-wrap items-end justify-between gap-2">
          <label className="min-w-[10rem] flex-1 text-sm font-medium text-ink">Étiquette<select id={`${prefixe}-label-${card.id}`} className={CONTROL} aria-label={`Étiquette du colis ${measures(card)}`} value={card.label ?? ''} onChange={e => update(card.id, { label: e.target.value ? e.target.value as Label : null })}><option value="">À choisir</option><option value="A">Quai A</option><option value="B">Quai B</option></select></label>
          <Button size="sm" variant="ghost" aria-label={`Retirer le colis ${measures(card)}`} onClick={() => { commit(dataset.cards.filter(c => c.id !== card.id)); add.current?.focus(); }}>Retirer ce colis</Button>
        </div>
        <details
          className="rounded-lg border border-line/80 bg-surface px-3 py-0.5 text-sm"
          open={Boolean(openCardIds[card.id])}
          onToggle={e => {
            const isOpen = e.currentTarget.open;
            setOpenCardIds(prev => (Boolean(prev[card.id]) === isOpen ? prev : { ...prev, [card.id]: isOpen }));
          }}
        >
          <summary className="tap flex min-h-11 cursor-pointer items-center text-xs font-semibold text-ink-soft">
            Modifier les mesures
          </summary>
          <div className="space-y-2 pb-2.5 pt-1">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">{(['length', 'mass'] as const).map(feature => <label key={feature} className="text-sm">{feature === 'length' ? 'Longueur' : 'Masse'}<select className={CONTROL} disabled={card.source === 'reserved'} aria-label={`${feature === 'length' ? 'Longueur' : 'Masse'} du colis ${measures(card)}`} value={card.features[feature]} onChange={e => update(card.id, { features: { ...card.features, [feature]: Number(e.target.value) } })}>{numbers.map(n => <option key={n} value={n}>{n} {feature === 'length' ? 'cm' : 'g'}</option>)}</select></label>)}</div>
            <label className="block text-sm">Rôle<select id={`${prefixe}-usage-${card.id}`} className={CONTROL} aria-label={`Rôle du colis ${measures(card)}`} disabled={card.source === 'reserved'} value={card.split} onChange={e => {
              usageDeplace.current = e.currentTarget.id;
              update(card.id, { split: e.target.value as DataCard['split'] });
            }}><option value="train">Pour apprendre</option><option value="test">Pour tester</option></select></label>
            <p className="text-xs text-ink-soft">{card.source === 'provided' ? 'Ce colis était là au départ.' : card.source === 'reserved' ? 'Ce colis est réservé au test. Ses mesures ne changent pas.' : 'C’est toi qui as ajouté ce colis.'}</p>
          </div>
        </details>
      </li>)}</ul>
    </section>)}</div>
    <section className="space-y-3 rounded-card border border-line bg-surface p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-display text-lg">Inventer un colis</h2>
        <ColisMesure longueur={length} masse={mass} />
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-sm font-medium">Longueur du nouveau colis<select className={CONTROL} value={length} onChange={e => setLength(Number(e.target.value))}>{numbers.map(n => <option key={n} value={n}>{n} cm</option>)}</select></label>
        <label className="text-sm font-medium">Masse du nouveau colis<select className={CONTROL} value={mass} onChange={e => setMass(Number(e.target.value))}>{numbers.map(n => <option key={n} value={n}>{n} g</option>)}</select></label>
        <label className="text-sm font-medium">Rôle du nouveau colis<select className={CONTROL} value={split} onChange={e => setSplit(e.target.value as typeof split)}><option value="train">Pour apprendre</option><option value="test">Pour tester</option></select></label>
        <Button ref={add} onClick={() => commit([...dataset.cards, { id: `colis-${newProjectIdentifier().slice(0, 8)}`, features: { length, mass }, label: null, split, source: 'created' }])}>Ajouter ce colis</Button>
      </div>
    </section>
    {note && <p role="alert">{note}</p>}
    <p className="text-xs text-ink-soft">Tu peux créer jusqu’à 80 colis. Deux colis ne peuvent pas avoir à la fois la même longueur et la même masse.</p>
  </div>;
}
