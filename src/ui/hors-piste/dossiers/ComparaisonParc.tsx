'use client';

import { useEffect, useId, useRef } from 'react';
import { Button, ReadAloudButton } from '@/ui/kit';
import { Retour } from '../ui';
import {
  ENQUETES_MEDIAS, lectureConsigneParc, lectureRecitsParc, ORIGINES_PARC, RECITS_PARC,
  temoinsParcTrouves, type AuteurParc, type EssaiParc,
} from './enquetes-medias';

export function ComparaisonParc({ essai, sauver }: { essai: EssaiParc; sauver: (essai: EssaiParc) => void }) {
  const id = useId();
  const titre = useRef<HTMLHeadingElement>(null);
  const resultat = useRef<HTMLDivElement>(null);
  const juste = temoinsParcTrouves(essai);
  const retour = juste ? ORIGINES_PARC.retour : ORIGINES_PARC.aide;
  const rappelEcole = ENQUETES_MEDIAS[1].etapes[1].retour;
  useEffect(() => { titre.current?.focus(); }, []);
  useEffect(() => { if (essai.verifie) resultat.current?.focus(); }, [essai.verifie]);

  const cocher = (auteur: AuteurParc) => {
    if (juste) return;
    const selection = essai.selection.includes(auteur) ? essai.selection.filter(id => id !== auteur) : [...essai.selection, auteur];
    sauver({ selection, verifie: false });
  };
  return (
    <section className="space-y-3">
      <p className="reading">{rappelEcole}</p>
      <ReadAloudButton text={rappelEcole} about="le retour sur les messages de l’école" />
      <h2 ref={titre} tabIndex={-1} className="text-[1.2rem] text-ink">Un autre exemple · Le pont du parc</h2>
      <fieldset className="min-w-0 space-y-2">
        <legend className="font-medium text-ink">{ORIGINES_PARC.question}</legend>
        <p className="reading">{ORIGINES_PARC.consigne}</p>
        <div className="flex flex-wrap gap-2">
          <ReadAloudButton text={lectureConsigneParc()} label="Lire la question" />
          <ReadAloudButton text={lectureRecitsParc()} label="Lire les messages" />
        </div>
        {essai.verifie && <div ref={resultat} tabIndex={-1} role="group" aria-label={juste ? 'Résultat' : 'Indice'} aria-describedby={id + '-retour'}>
          <Retour ton={juste ? 'juste' : 'indice'}>
            <p id={id + '-retour'}>{retour}</p>
            <ReadAloudButton text={retour} about="les témoins du pont" label={juste ? 'Lire le résultat' : 'Lire l’indice'} />
          </Retour>
        </div>}
        {RECITS_PARC.map(({ id: auteur, texte, auteur: nom }) => (
          <label key={auteur} className="flex min-h-11 cursor-pointer items-start gap-2 rounded-card border border-line p-3">
            <input type="checkbox" className="mt-1 size-5 shrink-0" aria-labelledby={id + auteur} aria-describedby={id + auteur + '-recit'}
              checked={essai.selection.includes(auteur)} disabled={juste} onChange={() => cocher(auteur)} />
            <span className="min-w-0">
              <span id={id + auteur} className="block font-medium text-ink">{nom}</span>
              <span id={id + auteur + '-recit'} className="reading block">{texte}</span>
            </span>
          </label>
        ))}
        {!juste && <p role="status" className="text-sm text-ink-soft">
          {essai.selection.length} {essai.selection.length < 2 ? 'auteur coché' : 'auteurs cochés'}
        </p>}
        {!juste && <Button variant="primary" disabled={essai.selection.length !== 2}
          onClick={() => sauver({ selection: essai.selection, verifie: true })}>Vérifier mes deux choix</Button>}
      </fieldset>
    </section>
  );
}
