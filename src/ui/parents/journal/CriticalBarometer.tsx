'use client';

import { useFamilyStore } from '@/stores/useFamilyStore';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { ancienCompteBluffs } from '@/ui/hors-piste/lecture-bouclier';
import { DOSSIERS } from '@/ui/hors-piste/donnees';
import { useHorsPiste } from '@/ui/hors-piste/progression';
import { Callout, EmptyState, Section } from '../blocks';
import { EnqueteBibliotheque } from './EnqueteBibliotheque';
import { observationsDuJournal } from './barometre';

export function CriticalBarometerSection() {
  const profil = useFamilyStore((s) => s.activeProfileId);
  const entree = usePrecepteurStore((s) => s.criticalSensorsInput);
  const resolus = useHorsPiste((s) => s.resolus);
  const termines = DOSSIERS.filter((dossier) => resolus[dossier.id]);
  const ancien = ancienCompteBluffs(entree);
  const observations = observationsDuJournal(entree);
  return (
    <Section id="esprit-critique" title="Esprit critique" lead="Comment votre enfant vérifie une information pendant les jeux et les devoirs.">
      {observations.length === 0 && termines.length === 0 ? (
        <EmptyState>{ancien.proposes > 0 ? 'Aucun nouvel essai enregistré.' : 'Rien à montrer pour l’instant. Quand votre enfant vérifiera une information dans un jeu ou un devoir, vous le verrez ici.'}</EmptyState>
      ) : (
        <dl className="space-y-2.5">
          {termines.length > 0 && (
            <div className="rounded-card border border-line/70 bg-raised p-3.5">
              <dt className="font-semibold text-ink">Dossiers du détective terminés</dt>
              <dd><ul className="list-inside list-disc text-[0.9rem] text-ink-soft">
                {termines.map((dossier) => <li key={dossier.id}>{dossier.titre}</li>)}
              </ul></dd>
            </div>
          )}
          {observations.map(({ titre, detail }) => (
            <div key={titre} className="rounded-card border border-line/70 bg-raised p-3.5">
              <dt className="font-semibold text-ink">{titre}</dt>
              <dd className="reading text-[0.9rem] text-ink-soft">{detail}</dd>
            </div>
          ))}
        </dl>
      )}
      {entree.glitchesInjectedCount > 0 && (
        <details className="reading text-[0.9rem] text-ink-soft">
          <summary className="cursor-pointer text-ink">Comment le jeu compte les signalements</summary>
          <p>Dans la Chasse au bluff, un robot glisse exprès une erreur : c’est le bluff. Le jeu compte un bluff repéré si l’enfant trouve le bon passage du premier coup. Quand le robot invente une citation, l’enfant doit aussi trouver du premier coup la phrase de la fiche qui le contredit.</p>
          <p>Pendant un devoir, le signalement compte quand l’étape est validée. Les résultats déjà enregistrés suivent la règle en vigueur au moment de l’essai.</p>
          {ancien.proposes > 0 && <p>
            Ancien compte du jeu : {ancien.reperes} sur {ancien.proposes}. Il peut compter plusieurs fois le même bluff, ou un signalement alors qu’il n’y avait pas de bluff. Ces essais sont donc gardés à part.
          </p>}
        </details>
      )}
      <Callout title="Pour en parler ensemble">
        <p>Après une enquête, demandez : « Quel indice t’a aidé à décider ? » Votre enfant peut le montrer, le dessiner ou l’expliquer.</p>
      </Callout>
      <EnqueteBibliotheque key={profil} />
    </Section>
  );
}
