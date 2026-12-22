'use client';

import { ArrowRight } from 'lucide-react';
import { useEffect, useId, useRef } from 'react';
import { useFocusOnMount } from '@/ui/bienvenue/keys';
import { Button, Card, ReadAloudButton } from '@/ui/kit';
import type { BrouillonMessageAssistant } from '../progression';
import { Choix, Retour } from '../ui';
import { RelanceAssistant } from './RelanceAssistant';
import {
  apercuMessage, EXTRAITS, FICHE, lecturePreuve, lectureVerdicts, LIGNES, PREUVES, PROPOSITION, PROPOSITION_REGLE, QUESTION, QUESTION_REGLE,
  RETOUR, RETOUR_REGLE, retoursEssai, VERDICTS, VERDICTS_REGLE,
} from './comparaison-assistant';

const DEPART: BrouillonMessageAssistant = {
  contrainte: true,
  prenom: true,
  couleur: true,
  etape: 'message',
};

export function MessageAssistant({ brouillon, onChange, onTerminer }: {
  brouillon: BrouillonMessageAssistant | null;
  onChange: (b: BrouillonMessageAssistant) => void;
  onTerminer: () => void;
}) {
  const etat = brouillon ?? DEPART;
  const titreApercu = useId();
  const apercu = apercuMessage(etat);
  const indices = retoursEssai(etat);
  const pret = indices.length === 0;
  const propositionVisible = pret && etat.etape !== 'message';
  const ficheVisible = propositionVisible && (etat.etape === 'document' || etat.etape === 'verifie');
  const verifie = ficheVisible && etat.etape === 'verifie';
  const regle = etat.variante === 'regle';
  const proposition = regle ? PROPOSITION_REGLE : PROPOSITION;
  const question = regle ? QUESTION_REGLE : QUESTION;
  const resultat = regle ? RETOUR_REGLE : RETOUR;
  const preuve = PREUVES[etat.variante ?? 'comparaison'];
  const preuveTrouvee = verifie && etat.extrait === preuve.extrait;
  const verdicts = Object.entries(regle ? VERDICTS_REGLE : VERDICTS) as [
    keyof typeof VERDICTS | keyof typeof VERDICTS_REGLE, { texte: string; indice?: string },
  ][];
  const indice = verdicts.find(([cle]) => cle === etat.verdict)?.[1].indice;
  const changerProposition = () => onChange({
    ...etat, variante: regle ? undefined : 'regle', etape: 'proposition', verdict: undefined, extrait: undefined,
  });

  const titre = useFocusOnMount<HTMLHeadingElement>();
  const titreProposition = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (propositionVisible && !ficheVisible) titreProposition.current?.focus();
  }, [propositionVisible, ficheVisible, etat.variante]);
  const titreFiche = useFocusOnMount<HTMLHeadingElement>(ficheVisible && !verifie);
  const titrePreuve = useFocusOnMount<HTMLHeadingElement>(verifie && !preuveTrouvee);
  const titreRetour = useFocusOnMount<HTMLHeadingElement>(preuveTrouvee);

  const essayer = () => {
    onChange({ ...etat, etape: pret ? 'proposition' : 'message', essaye: !pret, verdict: undefined, extrait: undefined });
  };

  return (
    <Card tone="raised" className="space-y-4 p-3 sm:p-6">
      <h2 ref={titre} tabIndex={-1} className="font-display text-xl text-ink">
        Prépare ton message à l’assistant
      </h2>
      <p className="reading text-ink">La réponse et la fiche sont inventées. Aucun message n’est envoyé.</p>
      <fieldset className="space-y-2">
        <legend className="mb-2 font-medium text-ink">Coche les phrases à garder.</legend>
        {(Object.entries(LIGNES) as [keyof typeof LIGNES, string][]).map(([cle, ligne]) => (
          <label key={cle} className="reading flex min-h-12 cursor-pointer items-center gap-3 rounded-card border border-line px-3 py-2 text-ink">
            <input
              type="checkbox"
              className="size-5 shrink-0"
              checked={etat[cle]}
              onChange={(event) => {
                onChange({ ...etat, [cle]: event.target.checked, etape: 'message', essaye: false, verdict: undefined, extrait: undefined });
              }}
            />
            <span>{ligne}</span>
          </label>
        ))}
      </fieldset>

      <section aria-labelledby={titreApercu} className="reading space-y-2 rounded-card border border-line bg-bg p-3 text-ink sm:p-4">
        <h3 id={titreApercu} className="font-medium">Aperçu du message</h3>
        {apercu.map((ligne) => <p key={ligne}>{ligne}</p>)}
        <ReadAloudButton text={apercu.join(' ')} about="l’aperçu du message" />
      </section>

      {propositionVisible ? null : (
        <Button variant="primary" size="lg" onClick={essayer} sound="step">
          Essayer dans la simulation
        </Button>
      )}
      {etat.essaye && !pret ? (
        <Retour ton="indice" titre="Regarde ce que contient ton message">
          {indices.map((ligne) => <p key={ligne}>{ligne}</p>)}
          <ReadAloudButton text={indices.join(' ')} about="le retour de la simulation" />
        </Retour>
      ) : null}

      {propositionVisible ? (
        <section className="space-y-3 rounded-card border border-lilac/30 bg-lilac-soft p-3 sm:p-4">
          <h3 ref={titreProposition} tabIndex={-1} className="font-display text-[1.15rem] text-ink">Réponse simulée</h3>
          <p className="reading text-ink">« {proposition} »</p>
          <ReadAloudButton text={proposition} about="la réponse de l’assistant" />
          <RelanceAssistant key={etat.variante ?? 'comparaison'} variante={etat.variante} ficheOuverte={ficheVisible}
            revenirALaFiche={() => (preuveTrouvee ? titreRetour : verifie ? titrePreuve : titreFiche).current?.focus()} />
          {!ficheVisible && (
            <div>
              <Button variant="primary" size="lg" onClick={() => onChange({ ...etat, etape: 'document' })}>
                Ouvrir la fiche du jeu
              </Button>
            </div>
          )}
        </section>
      ) : null}

      {ficheVisible ? (
        <section className="space-y-3 rounded-card border border-line bg-bg p-3 sm:p-4">
          <h3 ref={titreFiche} tabIndex={-1} className="font-display text-[1.15rem] text-ink">La fiche du jeu</h3>
          <p className="text-ink-soft">Les règles des deux groupes fictifs.</p>
          <p className="reading text-ink">{FICHE}</p>
          <ReadAloudButton text={FICHE} about="la fiche du jeu" />
          <p className="font-medium text-ink">{question}</p>
          <ReadAloudButton text={lectureVerdicts(etat.variante)} about="la question et les réponses possibles" />
          <div className="space-y-2" role="group" aria-label="Ce que la fiche permet de dire">
            {verdicts.map(([cle, choix]) => {
              const correct = cle === 'limite' || cle === 'exact';
              return (
                <Choix
                  key={cle}
                  className="max-sm:gap-2 max-sm:px-3"
                  pressed={etat.verdict === cle || (verifie && correct)}
                  etat={verifie && correct ? 'juste' : etat.verdict === cle ? 'indice' : 'libre'}
                  disabled={verifie}
                  onClick={() => onChange(correct ? { ...etat, etape: 'verifie', verdict: undefined } : { ...etat, verdict: cle })}
                >
                  {choix.texte}
                </Choix>
              );
            })}
          </div>
          {indice && !verifie ? (
            <Retour ton="indice">
              <p>{indice}</p>
              <ReadAloudButton text={indice} about="l’indice" />
            </Retour>
          ) : null}
        </section>
      ) : null}

      {propositionVisible && (
        <Button variant="secondary" onClick={changerProposition}>
          {regle ? 'Revenir à la première réponse' : 'Comparer une autre réponse'}
        </Button>
      )}

      {verifie ? (
        <section className="space-y-3">
          <p className="reading text-ink">{resultat}</p>
          <ReadAloudButton text={resultat} about="le résultat de la comparaison" />
          <h3 ref={titrePreuve} tabIndex={-1} className="font-display text-[1.15rem] text-ink">{preuve.question}</h3>
          <dl className="reading rounded-card border border-line bg-bg p-3">
            <dt className="font-semibold">Ta demande</dt><dd>{apercu.join(' ')}</dd>
            <dt className="mt-2 font-semibold">La réponse simulée</dt><dd>{proposition}</dd>
          </dl>
          <ReadAloudButton text={lecturePreuve(etat.variante)} about="la question et les extraits" />
          <div className="space-y-2" role="group" aria-label="Les extraits de la fiche">
            {(['club', 'conseil'] as const).map(cle => (
              <Choix key={cle} className="max-sm:gap-2 max-sm:px-3" pressed={etat.extrait === cle}
                etat={etat.extrait === cle ? (preuveTrouvee ? 'juste' : 'indice') : 'libre'}
                disabled={preuveTrouvee} onClick={() => onChange({ ...etat, extrait: cle })}>
                {EXTRAITS[cle]}
              </Choix>
            ))}
          </div>
          {etat.extrait && !preuveTrouvee && (
            <Retour ton="indice">
              <p>{preuve.indice}</p>
              <ReadAloudButton text={preuve.indice} about="l’indice sur l’extrait" />
            </Retour>
          )}
          {preuveTrouvee && <div className="space-y-3">
            <h3 ref={titreRetour} tabIndex={-1} className="font-display text-[1.15rem] text-ink">Tu as vérifié la comparaison</h3>
            {regle && <><p className="reading text-ink">{RETOUR}</p>
              <ReadAloudButton text={RETOUR} about="la comparaison complétée" /></>}
            <Button variant="primary" size="lg" iconRight={<ArrowRight />} onClick={onTerminer} sound="step">
              Poser le tampon
            </Button>
          </div>}
        </section>
      ) : null}
    </Card>
  );
}
