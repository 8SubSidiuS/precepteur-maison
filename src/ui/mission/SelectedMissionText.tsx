'use client';

import { useId, useState } from 'react';
import { useExcerptPanel } from '@/ui/reading/useExcerptPanel';
import { Button } from '@/ui/kit';
import { SelectedTextProviderReview } from '@/ui/delegation/SelectedTextProviderReview';
import type { useSelectedMissionText } from './useSelectedMissionText';

export function SelectedMissionText({ selected, instruction, allowAttempt }: {
  selected: ReturnType<typeof useSelectedMissionText>; instruction: string; allowAttempt: boolean;
}) {
  const [open, setOpen] = useState(false), id = useId();
  const panel = useExcerptPanel(open, selected.capture);
  return <section ref={panel} aria-label="Passage de la consigne" className={open ? 'w-full space-y-3 rounded-card border border-line/70 bg-surface p-4' : 'inline-flex'}>
    <Button variant="ghost" size="sm" className="text-ink-soft" aria-expanded={open} aria-controls={id} onClick={() => { selected.clear(); setOpen(!open); }}>
      {open ? 'Fermer la consigne' : 'Relire un passage de la consigne'}
    </Button>
    {open ? <div id={id} className="space-y-3">
      <p className="text-sm text-ink-soft">Tu peux relire ici sans envoyer ton texte à une IA. Si tu fermes, ton choix disparaît.</p>
      <label className="block" htmlFor={`${id}-instruction`}>Surligne le passage à relire.</label>
      <textarea id={`${id}-instruction`} readOnly rows={3} value={instruction} className="w-full whitespace-pre-wrap rounded-lg border border-line p-3"
        onSelect={event => selected.choose(event.currentTarget.selectionStart, event.currentTarget.selectionEnd, event.currentTarget.value)} />
      <Button variant="ghost" size="sm" onClick={() => selected.choose(0, instruction.length, instruction)}>Sélectionner toute la consigne</Button>
      {allowAttempt ? <label className="tap flex min-h-11 cursor-pointer items-center gap-2">
        <input type="checkbox" checked={selected.includeAttempt} onChange={event => selected.chooseAttempt(event.currentTarget.checked)} />
        Afficher aussi ma réponse (facultatif)
      </label> : null}
      <Button variant="secondary" size="sm" disabled={!selected.chosen} onClick={selected.keep}>Afficher mon passage</Button>
      {selected.message ? <p role="alert">{selected.message}</p> : null}
      {selected.capture ? <div role="status" data-excerpt-result="" tabIndex={-1} className="space-y-2 rounded-btn bg-raised p-3 [overflow-wrap:anywhere] focus-visible:outline-accent">
        <p>Passage de la consigne</p>
        <blockquote className="whitespace-pre-wrap border-l-2 border-line pl-3">{selected.capture.selection.task.instruction}</blockquote>
        {selected.capture.selection.task.attempt !== undefined ? <div>
          <p>Ma réponse</p><p className="whitespace-pre-wrap">{selected.capture.selection.task.attempt}</p>
        </div> : null}
      </div> : null}
      {selected.capture ? <SelectedTextProviderReview source={selected.owner.source} capture={selected.capture} /> : null}
    </div> : null}
  </section>;
}
