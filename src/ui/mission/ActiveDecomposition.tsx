'use client';

import { useLayoutEffect, useRef, useState } from 'react';
import type { SlicedHomeworkMission } from '@/ai/schemas/monoconsigne.schema';
import {
  decompositionActivity, decompositionProposalStepsText, decompositionStepLabels, emptyDecomposition, evaluateDecomposition, groupDecompositionStep,
  moveDecompositionStep, proposeDecomposition, splitDecompositionStep, toggleDecompositionItem,
  type DecompositionFeedback, type DecompositionPlan,
} from '@/engines/learning/active-decomposition';
import { getPreset6eHomeworkMissions } from '@/engines/scaffolding-6e/monoconsigne-slicer';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { useFamilyStore } from '@/stores/useFamilyStore';
import { Button, ReadAloudButton } from '@/ui/kit';

/** Même édition au clavier ou au clic ; aucune opération ne dépend d'un glisser-déposer. */
export function ActiveDecomposition({ mission }: { mission: SlicedHomeworkMission }) {
  const profileId = useFamilyStore((state) => state.activeProfileId);
  return <DecompositionEditor key={JSON.stringify([profileId, mission.missionId, mission.rawStatementText])} mission={mission} />;
}

function DecompositionEditor({ mission }: { mission: SlicedHomeworkMission }) {
  const activity = decompositionActivity(mission);
  const proposal = proposeDecomposition(activity);
  const proposalText = decompositionProposalStepsText(activity, proposal);
  const catalogueMission = getPreset6eHomeworkMissions().find((preset) =>
    preset.missionId === mission.missionId && preset.rawStatementText === mission.rawStatementText
  );
  const canUseRecordedProposal = catalogueMission !== undefined &&
    decompositionProposalStepsText(decompositionActivity(catalogueMission)) === proposalText;
  const save = usePrecepteurStore((state) => state.saveDecompositionPlan);
  const [initial] = useState(() => {
    const stored = usePrecepteurStore.getState().decompositionPlans[mission.missionId]?.plan;
    return stored?.sourceText === activity.sourceText ? stored : null;
  });
  const [plan, setPlan] = useState<DecompositionPlan>(() => initial ?? emptyDecomposition(activity));
  const [showProposal, setShowProposal] = useState(false);
  const [past, setPast] = useState<DecompositionPlan[]>([]);
  const [future, setFuture] = useState<DecompositionPlan[]>([]);
  const [feedback, setFeedback] = useState<DecompositionFeedback | null>(null);
  const [saveState, setSaveState] = useState<'untouched' | 'saved' | 'memory'>('untouched');
  const [newLabel, setNewLabel] = useState('');
  const [newKind, setNewKind] = useState<'action' | 'data'>('action');
  const heading = useRef<HTMLHeadingElement>(null);
  const controls = useRef(new Map<string, HTMLDivElement>());
  const requestedFocus = useRef<string | null>(null);
  useLayoutEffect(() => {
    const id = requestedFocus.current;
    if (!id) return;
    requestedFocus.current = null;
    const control = controls.current.get(id)?.querySelector<HTMLButtonElement>('button:not(:disabled)');
    if (control) control.focus(); else heading.current?.focus();
  }, [plan]);

  const apply = (next: DecompositionPlan, recordHistory = true) => {
    if (next === plan) return;
    if (recordHistory) { setPast([...past.slice(-19), plan]); setFuture([]); }
    setPlan(next); setFeedback(null);
    setSaveState(save(mission.missionId, next) ? 'saved' : 'memory');
  };
  const focusStep = (id: string) => { requestedFocus.current = id; };
  const addItem = () => {
    const label = newLabel.trim();
    if (!label || plan.items.length >= 40) return;
    let counter = 1;
    while (plan.items.some((item) => item.id === `custom-${counter}`)) counter++;
    const id = `custom-${counter}`;
    const next = { ...plan, items: [...plan.items, { id, label, kind: newKind }] };
    apply(toggleDecompositionItem(next, id)); setNewLabel('');
  };

  return (
    <section aria-labelledby="decoupage-heading" className="space-y-4 border-t border-line pt-4">
      <div className="space-y-2">
        <h3 id="decoupage-heading" ref={heading} tabIndex={-1} className="font-display text-lg">Je prépare mes étapes</h3>
        <p className="text-sm text-ink-soft">Découpe un gros problème en petites étapes. Tu fais une seule chose à la fois : c’est plus facile.</p>
        <p className="text-sm text-ink-soft">{activity.reference ? 'Plusieurs ordres sont possibles. Chaque calcul doit venir après les nombres qu’il utilise.' : 'Voici des actions et des données trouvées dans ton énoncé. Coche celles qui t’aident, ou écris les tiennes. Il n’y a pas de note.'}</p>
        <Button
          size="sm"
          aria-expanded={showProposal}
          aria-controls={showProposal ? 'decoupage-proposition' : undefined}
          onClick={() => setShowProposal(!showProposal)}
        >
          {showProposal ? 'Masquer la proposition' : 'Voir une proposition de découpage'}
        </Button>
        {showProposal ? <div id="decoupage-proposition" className="space-y-2 rounded-card border border-line p-3">
          <h4 className="font-semibold">Proposition de Précepteur</h4>
          <p className="text-sm">Regarde cet exemple de plan étape par étape. Tu peux le reprendre ou garder ton propre ordre.</p>
          {proposalText ? <ReadAloudButton text={proposalText} label="Écouter les étapes proposées" privateText={!canUseRecordedProposal} /> : null}
          <ol className="list-decimal space-y-1 pl-5 text-sm">
            {decompositionStepLabels(proposal).map((labels, index) => <li key={proposal.steps[index].id}>{labels.join(' · ')}</li>)}
          </ol>
          {activity.items.some((item) => item.kind === 'data') ? (
            <p className="text-sm">Données proposées : {activity.items.filter((item) => item.kind === 'data').map((item) => item.label).join(' · ')}</p>
          ) : null}
          {!initial && saveState === 'untouched' && !newLabel.trim() ? (
            <Button size="sm" onClick={() => { apply(proposal); heading.current?.focus(); }}>
              Commencer avec ce découpage
            </Button>
          ) : null}
        </div> : null}
      </div>

      {(['action', 'data'] as const).map((kind) => (
        <fieldset key={kind} className="space-y-2">
          <legend className="font-semibold">{kind === 'action' ? 'Actions à faire' : 'Données utiles'}</legend>
          {plan.items.filter((item) => item.kind === kind).map((item) => {
            const selected = kind === 'action' ? plan.steps.some((step) => step.actionIds.includes(item.id)) : plan.selectedDataIds.includes(item.id);
            return (
              <div key={item.id} className="flex items-start gap-2">
                <label className="flex min-h-11 flex-1 cursor-pointer items-center gap-3 rounded-card border border-line p-2">
                  <input type="checkbox" checked={selected} onChange={() => apply(toggleDecompositionItem(plan, item.id))} className="size-5 shrink-0 accent-[var(--c-accent)]" />
                  <span className="text-sm">{item.label}</span>
                </label>
                <ReadAloudButton text={item.label} label={`Lire : ${item.label}`} privateText={!canUseRecordedProposal || item.id.startsWith('custom-')} />
              </div>
            );
          })}
        </fieldset>
      ))}

      <details className="rounded-card border border-line p-3">
        <summary className="tap flex min-h-11 cursor-pointer items-center font-medium">Ajouter une ligne à ma liste</summary>
        <p className="mt-2 text-sm text-ink-soft">Une ligne ne te convient pas ? Décoche-la, puis écris la tienne avec tes mots.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <label className="flex flex-col gap-1 text-sm">Que veux-tu ajouter ?
            <select className="min-h-11 rounded-btn border border-line bg-raised px-2" value={newKind} onChange={(event) => setNewKind(event.target.value as 'action' | 'data')}>
              <option value="action">Une action à faire</option><option value="data">Une donnée utile</option>
            </select>
          </label>
          <label className="flex min-w-0 flex-1 flex-col gap-1 text-sm">Ma ligne
            <input className="min-h-11 w-full rounded-btn border border-line bg-raised px-3" maxLength={300} value={newLabel} onChange={(event) => setNewLabel(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); addItem(); } }} />
          </label>
          <Button className="self-end" size="sm" disabled={!newLabel.trim() || plan.items.length >= 40} onClick={addItem}>Ajouter ma ligne</Button>
        </div>
        {plan.items.length >= 40 ? <p className="mt-2 text-sm">Ta liste est pleine. Choisis parmi les lignes déjà écrites.</p> : null}
      </details>

      <div className="space-y-2">
        <h4 className="font-semibold">Mon plan</h4>
        <p className="text-sm text-ink-soft">Ton plan se lit de haut en bas, une étape après l’autre. Sépare un groupe si tu veux changer l’ordre.</p>
        {!plan.steps.length ? <p className="text-sm">Coche une action pour commencer.</p> : null}
        <ol className="space-y-3">
          {plan.steps.map((step, index) => (
            <li key={step.id} className="rounded-card border border-line p-3">
              <p className="font-medium">Étape {index + 1}</p>
              <ul className="my-2 space-y-1">{step.actionIds.map((id) => <li key={id} className="text-sm">{plan.items.find((item) => item.id === id)?.label}</li>)}</ul>
              <div ref={(element) => { if (element) controls.current.set(step.id, element); else controls.current.delete(step.id); }} className="flex flex-wrap gap-2">
                <Button size="sm" disabled={index === 0} aria-label={`Monter l’étape ${index + 1}`} onClick={() => { apply(moveDecompositionStep(plan, step.id, -1)); focusStep(step.id); }}>Monter</Button>
                <Button size="sm" disabled={index === plan.steps.length - 1} aria-label={`Descendre l’étape ${index + 1}`} onClick={() => { apply(moveDecompositionStep(plan, step.id, 1)); focusStep(step.id); }}>Descendre</Button>
                <Button size="sm" disabled={index === plan.steps.length - 1} aria-label={`Regrouper l’étape ${index + 1} avec la suivante`} onClick={() => { apply(groupDecompositionStep(plan, step.id)); focusStep(step.id); }}>Regrouper avec la suivante</Button>
                {step.actionIds.length > 1 ? <Button size="sm" aria-label={`Séparer l’étape ${index + 1}`} onClick={() => { apply(splitDecompositionStep(plan, step.id)); focusStep(`step-${step.actionIds[0]}`); }}>Séparer</Button> : null}
              </div>
            </li>
          ))}
        </ol>
      </div>

      <label className="flex flex-col gap-2 text-sm">Pourquoi cet ordre ? Qu’est-ce qui manque ? (facultatif)
        <textarea value={plan.explanation} maxLength={2000} rows={2} className="w-full rounded-card border border-line bg-raised p-3" onChange={(event) => apply({ ...plan, explanation: event.target.value })} />
      </label>
      <p className="text-sm text-ink-soft">Tu peux aussi raconter ton plan à voix haute à un adulte. Ce pense-bête n’est jamais noté.</p>
      <div className="flex flex-wrap gap-2">
        <Button disabled={!plan.steps.length} onClick={() => setFeedback(evaluateDecomposition(activity, plan))}>Vérifier mon plan</Button>
        <Button size="sm" disabled={!past.length} onClick={() => { const previous = past[past.length - 1]; setPast(past.slice(0, -1)); setFuture([plan, ...future]); apply(previous, false); }}>Annuler la modification</Button>
        <Button size="sm" disabled={!future.length} onClick={() => { setPast([...past, plan]); setFuture(future.slice(1)); apply(future[0], false); }}>Rétablir la modification</Button>
      </div>
      {feedback ? <div role="status" className="rounded-card bg-accent-soft p-3"><p className="font-semibold">{feedback.status === 'coherent' ? 'Ton ordre fonctionne' : feedback.status === 'to-adjust' ? 'Un conseil pour ton plan' : 'Un plan à relire avec un adulte'}</p><ul className="mt-2 space-y-2">{feedback.messages.map((message) => <li key={message} className="text-sm">{message}</li>)}</ul></div> : null}
      <p role="status" className="text-sm text-ink-soft">{saveState === 'saved' ? 'Plan enregistré sur cet appareil.' : saveState === 'memory' ? 'Ton plan n’est peut-être pas enregistré. Laisse cette page ouverte pour ne pas le perdre.' : initial ? 'Ton dernier plan est repris ici.' : 'Ton plan s’enregistre à chaque changement.'}</p>
    </section>
  );
}
