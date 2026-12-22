'use client';
import { useRef } from 'react';
import { newProjectIdentifier, type JourneyComparisonInput, type JourneyDraft, type JourneyTestInput } from '@/stores/projects';
import { Button, ButtonLink } from '@/ui/kit';
import { CONTROL } from '@/ui/programming/BlockEditor';
import { ExpressionField } from '@/ui/programming/ExpressionField';

export function JourneyExperiments({ journey, onPatch, onTest, onCompare }: { journey: JourneyDraft; onPatch: (patch: Partial<JourneyDraft>) => void; onTest: (input: JourneyTestInput) => void; onCompare: (input: JourneyComparisonInput) => void }) {
  const test = journey.pendingTest ?? { mode: 'simulation', prediction: '', observed: '', explanation: '' };
  const solutionIds = useRef([newProjectIdentifier(), newProjectIdentifier()]);
  const comparison = journey.pendingComparison ?? { criteria: [''], solutions: solutionIds.current.map(id => ({ id, label: '', assessments: [''] })), chosenSolutionId: '', reason: '' };
  const change = (patch: Partial<JourneyComparisonInput>) => onPatch({ pendingComparison: { ...comparison, ...patch } });
  return <div className="space-y-4">
    <section className="space-y-3 rounded-card border border-line bg-surface p-5"><h2 className="font-display text-2xl">Mon essai</h2>
      <p>Écris d’abord ce que tu prévois. Fais ton essai. Puis raconte ce qui s’est passé.</p>
      <label className="block">Comment j’ai essayé<select className={CONTROL} value={test.mode} onChange={e => onPatch({ pendingTest: { ...test, mode: e.target.value as JourneyTestInput['mode'] } })}><option value="simulation">Dans une simulation</option><option value="physical">Avec un objet réel</option><option value="other">D’une autre manière</option></select></label>
      <ExpressionField label="Ce que je prévois pour cet essai" value={test.prediction} onChange={prediction => onPatch({ pendingTest: { ...test, prediction } })} />
      <ExpressionField label="Ce que j’ai observé pendant l’essai" value={test.observed} onChange={observed => onPatch({ pendingTest: { ...test, observed } })} />
      <ExpressionField label="Ce qui m’a surpris, ou ce que cet essai ne dit pas" value={test.explanation} onChange={explanation => onPatch({ pendingTest: { ...test, explanation } })} />
      <Button onClick={() => onTest(test)}>Garder cet essai</Button>
      <details><summary className="tap flex min-h-11 cursor-pointer items-center font-medium">Faire mon essai dans un autre atelier</summary><div className="mt-3 space-y-2"><p className="text-sm">Chaque atelier garde son propre projet. Après ton essai, reviens dans ce carnet pour le raconter.</p><ButtonLink href="/hors-piste/studio/programmer">Programmer avec des blocs</ButtonLink><ButtonLink href="/hors-piste/studio/donnees">Trier des colis</ButtonLink><ButtonLink href="/hors-piste/studio/microbit">Les lumières de micro:bit</ButtonLink></div></details>
      <ul className="space-y-2">{journey.tests.map((trial, index) => <li key={trial.id} className="rounded-xl border border-line p-3 text-sm"><strong>Essai {index + 1}{trial.provenance === 'external-history' ? ' · vient d’un fichier' : ''}</strong><p>Prévu : {trial.prediction}</p><p>Observé : {trial.observed}</p><p>À savoir : {trial.explanation || 'rien de noté'}</p></li>)}</ul>
    </section>
    <section className="space-y-3 rounded-card border border-line bg-raised p-5"><h2 className="font-display text-2xl">Comparer des solutions</h2><p>Un critère, c’est ce que tu regardes pour choisir. Par exemple : « c’est solide » ou « c’est rapide à faire ». Chaque solution peut avoir ses avantages.</p>
      {comparison.criteria.map((criterion, index) => <div className="flex flex-wrap items-end gap-2" key={index}><label className="min-w-0 flex-1">Critère {index + 1}<input className={CONTROL} maxLength={500} value={criterion} onChange={e => change({ criteria: comparison.criteria.map((c, i) => i === index ? e.target.value : c) })} /></label><Button size="sm" disabled={comparison.criteria.length <= 1} onClick={() => change({ criteria: comparison.criteria.filter((_, i) => i !== index), solutions: comparison.solutions.map(s => ({ ...s, assessments: s.assessments.filter((_, i) => i !== index) })) })}>Retirer le critère {index + 1}</Button></div>)}
      <Button size="sm" disabled={comparison.criteria.length >= 5} onClick={() => change({ criteria: [...comparison.criteria, ''], solutions: comparison.solutions.map(s => ({ ...s, assessments: [...s.assessments, ''] })) })}>Ajouter un critère</Button>
      <div className="grid gap-3 md:grid-cols-2">{comparison.solutions.map((solution, index) => <fieldset key={solution.id} className="min-w-0 space-y-2 rounded-xl border border-line p-3"><legend className="px-2 font-semibold">Solution {index + 1}</legend>
        <label className="block">Nom de la solution {index + 1}<input className={CONTROL} maxLength={500} value={solution.label} onChange={e => change({ solutions: comparison.solutions.map(s => s.id === solution.id ? { ...s, label: e.target.value } : s) })} /></label>
        {comparison.criteria.map((criterion, ci) => <label key={ci} className="block">Solution {index + 1}, critère {ci + 1}{criterion ? ` : ${criterion}` : ''}<textarea className={CONTROL} rows={2} maxLength={1500} value={solution.assessments[ci]} onChange={e => change({ solutions: comparison.solutions.map(s => s.id === solution.id ? { ...s, assessments: s.assessments.map((v, i) => i === ci ? e.target.value : v) } : s) })} /></label>)}
        <Button size="sm" disabled={comparison.solutions.length <= 2} onClick={() => change({ solutions: comparison.solutions.filter(s => s.id !== solution.id), chosenSolutionId: comparison.chosenSolutionId === solution.id ? '' : comparison.chosenSolutionId })}>Retirer la solution {index + 1}</Button>
      </fieldset>)}</div>
      <Button size="sm" disabled={comparison.solutions.length >= 4} onClick={() => change({ solutions: [...comparison.solutions, { id: newProjectIdentifier(), label: '', assessments: comparison.criteria.map(() => '') }] })}>Ajouter une solution</Button>
      <label className="block">La solution que je choisis<select className={CONTROL} value={comparison.chosenSolutionId} onChange={e => change({ chosenSolutionId: e.target.value })}><option value="">Je n’ai pas encore choisi</option>{comparison.solutions.map((s, i) => <option key={s.id} value={s.id}>{`Solution ${i + 1}${s.label ? ' : ' + s.label : ''}`}</option>)}</select></label>
      <ExpressionField label="Pourquoi je choisis cette solution" value={comparison.reason} onChange={reason => change({ reason })} />
      <Button onClick={() => onCompare(comparison)}>Garder cette comparaison</Button>
      {journey.comparisons.map((item, index) => <details key={item.id} className="rounded-xl border border-line p-3"><summary className="tap flex min-h-11 cursor-pointer items-center font-medium">Comparaison {index + 1}{item.provenance === 'external-history' ? ' · vient d’un fichier' : ''}</summary><p className="mt-2">Choix : solution {item.solutions.findIndex(s => s.id === item.chosenSolutionId) + 1}, {item.solutions.find(s => s.id === item.chosenSolutionId)?.label}. {item.reason}</p><ul className="mt-2 space-y-2">{item.solutions.map((s, i) => <li key={s.id}><strong>Solution {i + 1} : {s.label}{s.id === item.chosenSolutionId && ' · choisie'}</strong><ul>{item.criteria.map((c, i) => <li key={i}>{c} : {s.assessments[i]}</li>)}</ul></li>)}</ul></details>)}
    </section>
  </div>;
}
