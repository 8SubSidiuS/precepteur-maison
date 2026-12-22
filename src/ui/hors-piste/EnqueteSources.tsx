'use client';

import { useState } from 'react';
import { translateAzertyTopRowToDigit } from '@/engines/hardware-ergonomics/azerty-copilot';
import { Button, ReadAloudButton } from '@/ui/kit';

const SOURCES = [
  { titre: 'Affiche du lundi', repere: 'Lundi · École', texte: 'La fête aura lieu samedi à 14 h, dans la cour de l’école.' },
  { titre: 'Message du vendredi signé par l’école', repere: 'Vendredi · Signé par l’école', texte: 'À cause de la pluie, la fête aura lieu samedi à 14 h, dans le gymnase.' },
  { titre: 'Message d’un élève le vendredi', repere: 'Vendredi · Rumeur sans auteur', texte: 'On m’a dit que la fête était annulée. Je ne sais pas qui l’a décidé.' },
];

const QUESTION = 'Quelle preuve répond au mieux à la rumeur « La fête est annulée » ?';
const REPONSES = [
  {
    choix: 'L’affiche du lundi',
    retour: 'L’affiche dit ce qui était prévu lundi. Cherche une annonce plus récente de l’école.',
  },
  {
    choix: 'Le message du vendredi signé par l’école',
    retour: 'Le message le plus récent de l’école confirme l’heure et annonce un autre lieu : le gymnase.',
  },
  {
    choix: 'Le message de l’élève',
    retour: 'Le message de l’élève répète une rumeur. Cherche une annonce qui vient de la personne ou de l’équipe qui organise la fête.',
  },
];

export function EnqueteSources() {
  const [choix, setChoix] = useState<number | null>(null);

  return (
    <details
      className="rounded-card border border-line bg-raised p-4"
      onKeyDown={(event) => {
        const { translatedChar } = translateAzertyTopRowToDigit(event.key);
        // Les raccourcis des dossiers ne doivent pas sortir l’enfant de l’enquête.
        if (/^[1-9]$/u.test(translatedChar)) event.stopPropagation();
      }}
    >
      <summary className="tap flex min-h-11 cursor-pointer items-center rounded font-display text-[1.15rem] text-ink">
        Enquête bonus · La fête a-t-elle été annulée ?
      </summary>
      <div className="space-y-4 pt-2">
        <p className="reading">Regarde d’abord le jour et qui signe chaque message. Choisis ensuite la meilleure preuve.</p>
        <ReadAloudButton text={`${SOURCES.map(({ titre, texte }) => `${titre}. ${texte}`).join(' ')} ${QUESTION}`} about="les messages de l’enquête" />
        <dl className="space-y-3">
          {SOURCES.map(({ titre, repere, texte }, index) => (
            <div key={titre} data-retenue={choix === index} className="hp-source space-y-1 rounded-card border border-line p-3">
              <dt className="flex flex-wrap items-center gap-2 font-semibold text-ink">
                <span>{titre}</span>
                <span className="rounded bg-bg px-2 py-0.5 text-xs font-medium text-ink-soft" aria-hidden="true">{repere}</span>
                {choix === index && <span className="text-sm">· Message examiné</span>}
              </dt>
              <dd className="reading text-ink-soft">{texte}</dd>
            </div>
          ))}
        </dl>
        <div role="group" aria-label={QUESTION} className="space-y-3">
          <p className="font-semibold">{QUESTION}</p>
          <div className="flex flex-wrap gap-2">
            {REPONSES.map((reponse, index) => (
              <Button key={reponse.choix} variant={choix === index ? 'primary' : 'secondary'}
                aria-pressed={choix === index} onClick={() => setChoix(index)}>
                {reponse.choix}
              </Button>
            ))}
          </div>
          <p role="status" className="reading text-ink-soft">{choix === null ? '' : REPONSES[choix].retour}</p>
        </div>
      </div>
    </details>
  );
}
