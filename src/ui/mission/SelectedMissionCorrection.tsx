'use client';

import { useId, useState } from 'react';
import { useExcerptPanel } from '@/ui/reading/useExcerptPanel';
import { Button } from '@/ui/kit';
import { SelectedTextProviderReview } from '@/ui/delegation/SelectedTextProviderReview';
import type { useSelectedMissionCorrection } from './useSelectedMissionCorrection';

export function SelectedMissionCorrection({ selected, disabled }: { selected: ReturnType<typeof useSelectedMissionCorrection>; disabled: boolean }) {
  const [open, setOpen] = useState(false), id = useId();
  const panel = useExcerptPanel(open, selected.capture);
  return <section ref={panel} aria-label="Comparaison avec une correction" className={open ? 'w-full space-y-3 rounded-card border border-line/70 bg-surface p-4' : 'inline-flex'}>
    <Button variant="ghost" size="sm" className="text-ink-soft" disabled={disabled} aria-expanded={open} aria-controls={id} onClick={() => { if (selected.clear()) setOpen(!open); }}>
      {open ? 'Fermer la comparaison' : 'Comparer avec une correction'}
    </Button>
    {open ? <fieldset id={id} disabled={disabled} className="space-y-3">
      <p className="text-sm text-ink-soft">Colle la correction d’un adulte. Surligne la partie que tu veux comparer.</p>
      <label className="block" htmlFor={`${id}-text`}>Correction à comparer</label>
      <textarea id={`${id}-text`} rows={3} value={selected.value} className="w-full whitespace-pre-wrap rounded-lg border border-line p-3"
        onChange={event => selected.change(event.currentTarget.value)}
        onSelect={event => selected.choose(event.currentTarget.selectionStart, event.currentTarget.selectionEnd, event.currentTarget.value)} />
      <Button variant="ghost" size="sm" onClick={() => selected.choose(0, selected.value.length, selected.value)}>Sélectionner toute la correction</Button>
      <label className="tap flex min-h-11 cursor-pointer items-center gap-2"><input type="checkbox" checked={selected.includeAttempt} onChange={event => selected.chooseAttempt(event.currentTarget.checked)} />
        Comparer avec ma réponse</label>
      <p className="text-sm text-ink-soft">Précepteur ne vérifie pas cette correction. Tu peux comparer les deux textes ici sans les envoyer à une IA.</p>
      <details className="child-options">
        <summary>Options de relecture avec mon parent</summary>
        <div className="space-y-3">
          <fieldset className="space-y-2"><legend>Que veux-tu faire avec ton parent ?</legend>
            <label className="tap flex min-h-11 cursor-pointer items-center gap-2"><input type="radio" name={`${id}-action`} checked={selected.action === 'read'}
              onChange={() => selected.chooseAction('read')} />Lire le passage</label>
            <label className="tap flex min-h-11 cursor-pointer items-center gap-2"><input type="radio" name={`${id}-action`} checked={selected.action === 'explain-correction'}
              onChange={() => selected.chooseAction('explain-correction')} />Comprendre la correction apportée</label>
          </fieldset>
          <label className="block" htmlFor={`${id}-policy`}>Que permet ton école ?</label>
          <select id={`${id}-policy`} value={selected.schoolPolicy} className="tap min-h-11 max-w-full rounded-btn border border-line bg-raised px-3" onChange={event => selected.choosePolicy(event.currentTarget.value)}>
            <option value="unknown">Je ne sais pas</option><option value="organization-only">Seulement de l’aide pour m’organiser</option>
            <option value="allowed">Cette aide est autorisée</option>
          </select>
          <p className="text-sm text-ink-soft">Vérifie la règle avec ton parent. En cas de doute, choisis « Je ne sais pas ».</p>
        </div>
      </details>
      {selected.action === 'explain-correction' && selected.schoolPolicy !== 'allowed' &&
        <p role="status">Pour demander une explication, vérifie avec ton parent que ton école l’autorise. Sinon, choisis « Lire le passage » dans les options.</p>}
      <Button variant="secondary" size="sm" disabled={!selected.chosen || !selected.includeAttempt
        || (selected.action === 'explain-correction' && selected.schoolPolicy !== 'allowed')} onClick={selected.keep}>Voir les deux textes</Button>
      {selected.message ? <p role="alert">{selected.message}</p> : null}
      {selected.capture ? <div role="status" data-excerpt-result="" tabIndex={-1} className="space-y-2 rounded-btn bg-raised p-3 [overflow-wrap:anywhere] focus-visible:outline-accent">
        <div className="grid gap-4 md:grid-cols-2">
          <div className="min-w-0">
            <p className="mb-1 font-semibold">Passage de la correction</p>
            <blockquote className="whitespace-pre-wrap border-l-4 border-kelp pl-3">{selected.capture.selection.contract.action === 'explain-correction'
              ? selected.capture.selection.task.correction : selected.capture.selection.task.sourceText}</blockquote>
          </div>
          <div className="min-w-0">
            <p className="mb-1 font-semibold">Ma réponse</p>
            <p className="whitespace-pre-wrap border-l-4 border-accent pl-3">{selected.capture.selection.task.attempt}</p>
          </div>
        </div>
      </div> : null}
      {selected.capture ? <SelectedTextProviderReview source={selected.source} capture={selected.capture} /> : null}
    </fieldset> : null}
  </section>;
}
