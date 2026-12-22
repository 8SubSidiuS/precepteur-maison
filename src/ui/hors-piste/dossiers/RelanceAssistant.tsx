'use client';

import { useId, useRef } from 'react';
import { effacerTextePersonnel, useBrouillonPersonnel } from './brouillon-personnel';
import { Button, ReadAloudButton } from '@/ui/kit';
import { CONSIGNE_RELANCE, RELANCES_PROPOSEES } from './comparaison-assistant';

// Ces clés par profil restent hors des stores exportés dans le coffre familial.
const CLE = { comparaison: 'precepteur-relance-comparaison', regle: 'precepteur-relance-regle' };
const LONGUEUR_MAX = 280;
export function effacerRelancesAssistant() {
  for (const cle of Object.values(CLE)) effacerTextePersonnel(cle);
}

export function RelanceAssistant({ variante, ficheOuverte, revenirALaFiche }: {
  variante?: 'regle'; ficheOuverte: boolean; revenirALaFiche: () => void;
}) {
  const { texte, garder } = useBrouillonPersonnel(CLE[variante ?? 'comparaison'], LONGUEUR_MAX);
  const id = useId();
  const champ = useRef<HTMLTextAreaElement>(null);
  const effacer = <Button variant="ghost" size="sm" onClick={() => {
    garder('');
    if (ficheOuverte) revenirALaFiche();
    else champ.current?.focus();
  }}>Effacer ma question</Button>;

  if (ficheOuverte) return texte.trim() ? (
    <section className="space-y-2 rounded-card border border-line p-3">
      <h4 className="font-medium">Ta question à l’assistant</h4>
      <p className="reading whitespace-pre-wrap break-words">{texte}</p>
      {effacer}
    </section>
  ) : null;

  return <section className="space-y-2">
    <label htmlFor={id} className="block font-medium">Ta question à l’assistant (si tu veux)</label>
    <p id={id + '-consigne'} className="reading">{CONSIGNE_RELANCE}</p>
    <ReadAloudButton text={CONSIGNE_RELANCE} about="la consigne pour ta question" />
    <textarea ref={champ} id={id} aria-describedby={id + '-consigne'} value={texte} rows={2} maxLength={LONGUEUR_MAX}
      autoComplete="off" spellCheck={false} onChange={e => garder(e.target.value)}
      className="reading field-sizing-content block min-h-20 max-h-64 w-full resize-y rounded-card border border-line bg-bg p-3 text-ink" />
    <p className="text-sm text-ink-soft">Ta question reste pour toi. Elle s’efface quand tu poses le tampon.</p>
    {texte ? effacer : <details>
      <summary className="tap flex min-h-11 cursor-pointer items-center py-2 font-medium">Choisir une question pour m’aider</summary>
      <div className="space-y-2">
        <ReadAloudButton text={RELANCES_PROPOSEES.join(' ')} about="les deux questions proposées" />
        {RELANCES_PROPOSEES.map(question => <Button key={question} variant="secondary" className="w-full" onClick={() => {
          garder(question);
          champ.current?.focus();
        }}>{question}</Button>)}
      </div>
    </details>}
  </section>;
}
