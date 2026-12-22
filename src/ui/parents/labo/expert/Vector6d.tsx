'use client';

import { useIsDemoProfile } from '@/stores/useFamilyStore';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { Meter } from '@/ui/kit';
import { Callout, KeyValue, Section } from '../../blocks';
import { ANCHOR_CHANNEL_LABELS, DIMENSIONS_6D } from '../../labels';
import { useChildLabel } from '@/ui/childLabel';
import { de } from '@/ui/text';

/** Repères de réglage à six dimensions : un outil de réglage, pas un portrait de l’enfant. */
export function Vector6dSection() {
  const childName = useChildLabel();
  const vector = usePrecepteurStore((s) => s.universal6DVector);
  const demo = useIsDemoProfile();

  return (
    <Section
      id="profil-6d"
      title="Repères de réglage"
      lead={`Des valeurs internes de Précepteur. Elles ne mesurent ni les capacités ${de(childName)}, ni son humeur. Aujourd’hui, les cinq jauges ne changent rien à l’écran.`}
    >
      {demo ? null : (
        <Callout title="Valeurs de départ">
          <p>
            Au départ, ces valeurs sont les mêmes pour tous les enfants. Les aides choisies pour {childName} sont ailleurs :
            Réglages, « Besoins de confort ».
          </p>
        </Callout>
      )}
      <ul className="space-y-3">
        {DIMENSIONS_6D.map((dimension) => {
          const value = vector[dimension.key];
          return (
            <li key={dimension.key} className="space-y-1.5">
              <div className="flex items-baseline justify-between gap-3 text-[0.9rem]">
                <span className="font-medium text-ink">{dimension.label}</span>
                <span className="shrink-0 font-semibold tabular-nums text-ink">{value} / 100</span>
              </div>
              <Meter value={value} tone="cap" label={`${dimension.label} : ${value} sur 100`} />
              <p className="text-[0.8rem] text-ink-soft">{dimension.hint}</p>
            </li>
          );
        })}
      </ul>
      <dl className="rounded-card border border-line/70 bg-raised px-3.5 py-1">
        {/* Ces deux lignes sont des valeurs de départ comme les jauges : « ce qui fonctionne le mieux » et « la durée idéale » se lisaient comme
            des constats sur l'enfant, alors qu'aucune soirée ne les observe. Ce sont des paramètres configurés (Tome 12 P0) : ni une
            capacité de concentration mesurée, ni l'aide qui « marche » le mieux. */}
        <KeyValue label={demo ? 'Aide essayée en premier' : 'Aide essayée en premier (valeur de départ)'}>
          {ANCHOR_CHANNEL_LABELS[vector.preferredAnchorChannel]}
        </KeyValue>
        <KeyValue label={demo ? 'Travail avant une pause' : 'Travail avant une pause (valeur de départ)'}>
          {vector.optimalSprintMinutes} minutes
        </KeyValue>
      </dl>
      <Callout>
        <p>Seule la durée sert vraiment : elle décide quand proposer une pause. Si une valeur change, cela ne dit rien des progrès de votre enfant.</p>
      </Callout>
    </Section>
  );
}
