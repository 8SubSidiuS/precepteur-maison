'use client';

import { COLLECTIVE_DIFFERENTIAL_PRIVACY_INSIGHTS } from '@/engines/data-intelligence/causal-inference-n1';
import { useIsDemoProfile } from '@/stores/useFamilyStore';
import { Chip } from '@/ui/kit';
import { Callout, EmptyState, Section } from '../../blocks';
import { plainText } from '../../format';
import { useChildLabel } from '@/ui/childLabel';

/**
 * Pistes collectives anonymisées : des outils qui ont aidé des profils proches ailleurs.
 * Elles ne mesurent ni ne comparent l’enfant : elles proposent seulement des idées à essayer.
 * Il n'existe encore aucun regroupement entre familles : les deux pistes du catalogue sont un exemple, réservé à la
 * démonstration. Un vrai profil n'y lit jamais « un groupe de 42 enfants » ni un « profil proche » qui n'existent pas.
 */
export function CollectiveInsightsSection() {
  const childName = useChildLabel();
  const demo = useIsDemoProfile();
  return (
    <Section
      id="pistes"
      title="Idées d’outils venues d’ailleurs"
      lead={
        demo
          ? `Des idées d’outils ou de méthodes à essayer avec ${childName}. Elles sont inventées : Précepteur ne partage rien entre les familles.`
          : `Cette partie est vide : Précepteur ne partage rien entre les familles.`
      }
    >
      <Callout title={`Aucune comparaison avec d’autres enfants`}>
        {demo ? (
          <p>
            Les groupes d’enfants ci-dessous et leurs résultats sont inventés. Rien sur {childName} n’est envoyé à d’autres
            familles.
          </p>
        ) : (
          <p>Rien sur {childName} n’est envoyé à d’autres familles, et ses résultats ne sont comparés à personne.</p>
        )}
      </Callout>
      {demo ? null : (
        <EmptyState>
          Pas encore disponible. Vous n’avez rien à faire. Pour voir un exemple inventé, ouvrez la démonstration.
        </EmptyState>
      )}
      <ul className="space-y-2.5">
        {(demo ? COLLECTIVE_DIFFERENTIAL_PRIVACY_INSIGHTS : []).map((insight) => (
          <li key={insight.insightId} className="space-y-1.5 rounded-card border border-line/70 bg-raised p-3.5">
            <div className="flex flex-wrap items-center gap-2">
              <Chip tone="plain" wrap>
                {insight.conceptId.replace(/_/g, ' ')}
              </Chip>
              <Chip tone="plain" wrap>
                exemple inventé : groupe de {insight.anonymizedCohortSizeK} enfants
              </Chip>
            </div>
            <p className="text-[0.86rem] text-ink-soft">{plainText(insight.archetypeMatchDescriptionFr, childName)}</p>
            <p className="text-[0.9rem] text-ink">
              <span className="font-semibold">Piste : </span>
              {plainText(insight.recommendedWidgetOrStrategyFr, childName)}
            </p>
          </li>
        ))}
      </ul>
    </Section>
  );
}
