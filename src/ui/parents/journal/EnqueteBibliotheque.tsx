'use client';

import { useId, useState } from 'react';
import { Button, ReadAloudButton } from '@/ui/kit';
import { AVIS_BIBLIOTHEQUE, MESSAGE_PARTAGE, QUESTION_AVIS, QUESTION_MESSAGE } from './bibliotheque';

export function EnqueteBibliotheque() {
  const [etape, setEtape] = useState<'fermee' | 'message' | 'avis'>('fermee');
  const id = useId();
  const ouverte = etape !== 'fermee';
  const avisVisible = etape === 'avis';

  return (
    <div className="space-y-3 rounded-card border border-line p-2 sm:p-3">
      <Button size="sm" aria-expanded={ouverte} aria-controls={ouverte ? id : undefined} onClick={() => setEtape(ouverte ? 'fermee' : 'message')}>
        En famille · La bibliothèque
      </Button>
      {ouverte && <div id={id} className="space-y-3">
        {!avisVisible && <>
          <p className="text-sm text-ink-soft">Présentez ce message fictif. Laissez votre enfant proposer une piste avant de montrer l’avis.</p>
          <blockquote className="reading rounded-card bg-raised p-2 sm:p-3">{MESSAGE_PARTAGE}</blockquote>
          <p className="reading font-medium">{QUESTION_MESSAGE}</p>
          <ReadAloudButton text={MESSAGE_PARTAGE + ' ' + QUESTION_MESSAGE} about="le message partagé et la question" />
        </>}
        <div>
          <Button size="sm" aria-expanded={avisVisible} aria-controls={avisVisible ? id + '-avis' : undefined}
            onClick={() => setEtape(avisVisible ? 'message' : 'avis')}>
            {avisVisible ? 'Revenir au premier message' : 'Ouvrir l’avis de la bibliothèque'}
          </Button>
        </div>
        {avisVisible && <div id={id + '-avis'} className="space-y-3">
          <blockquote className="reading">{AVIS_BIBLIOTHEQUE}</blockquote>
          <p className="reading font-medium">{QUESTION_AVIS}</p>
          <ReadAloudButton text={AVIS_BIBLIOTHEQUE + ' ' + QUESTION_AVIS} about="l’avis et les questions" />
          <details>
            <summary className="min-h-11 cursor-pointer content-center font-medium">Comparer avec le premier message</summary>
            <blockquote className="reading">{MESSAGE_PARTAGE}</blockquote>
          </details>
          <details>
            <summary className="min-h-11 cursor-pointer content-center font-medium">Un repère pour l’adulte</summary>
            <p className="text-sm text-ink-soft">Le comptoir de prêt est ouvert. L’auteur du premier message reste inconnu. Votre enfant peut montrer la ligne sur le comptoir, la redire ou la dessiner.</p>
          </details>
        </div>}
      </div>}
    </div>
  );
}
