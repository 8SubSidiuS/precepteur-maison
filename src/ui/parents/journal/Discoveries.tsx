'use client';

import { Check, Circle, X } from 'lucide-react';
import { useRef, useState } from 'react';
import {
  DISCARDED_COUNTERPRODUCTIVE_DOGMAS_CATALOG,
  isCausalLawEligibleForParentPublication,
  DEMO_CAUSAL_LAWS,
} from '@/engines/data-intelligence/causal-inference-n1';
import { useIsDemoProfile } from '@/stores/useFamilyStore';
import { useProfileStore } from '@/stores/useProfileStore';
import { Button, Chip } from '@/ui/kit';
import { Callout, EmptyState, LiveNote, Section, useSubheadTag } from '../blocks';
import { de } from '@/ui/text';
import { formatNumber, plainText } from '../format';

const AB_LAW_ID = 'exp-ab-climbing-vs-pure-schema-geometry';

const IDEAS: Record<string, { title: string; question: string; proposal: string }> = {
  'law-32-words-syntactic-threshold': {
    title: 'Essayer une consigne découpée ou lue',
    question: 'Votre enfant trouve-t-il plus vite la question quand l’énoncé est raccourci ou lu à voix haute ?',
    proposal: 'Proposez l’un ou l’autre, puis demandez ce qui a été utile.',
  },
  'law-screen-to-paper-transfer-tau': {
    title: 'Réutiliser une notion dans un autre exercice',
    question: 'Votre enfant sait-il expliquer sa réponse dans une situation nouvelle, avec ses aides habituelles ?',
    proposal: 'Proposez une petite variante de l’exercice, à l’oral, à l’écran ou sur papier. Laissez votre enfant choisir : écrire à la main ne convient pas à tous.',
  },
  'law-4-word-starter-primer': {
    title: 'Essayer un début de phrase',
    question: 'Un début de phrase aide-t-il votre enfant à démarrer, tout en le laissant dire son idée ?',
    proposal: 'Proposez un début de phrase, sans l’imposer, puis écoutez son explication.',
  },
  [AB_LAW_ID]: {
    title: 'Essayer une comparaison ou un schéma',
    question: 'Qu’est-ce qui aide votre enfant à expliquer une notion : une comparaison ou un schéma ? Cela peut changer d’un exercice à l’autre.',
    proposal: 'Laissez-le choisir et faites un essai. Voyez ensuite s’il s’en sort sur un autre exercice.',
  },
};

function Criterion({ label, value, met }: { label: string; value: string; met: boolean }) {
  const Icon = met ? Check : Circle;
  return (
    // La ligne peut passer à la ligne : case, libellé (« Défis flash (75 % minimum) ») et valeur n'ont que 158 px à 320 px, texte à 125 %,
    // style 6-8 ans ; la valeur passe alors sous le libellé au lieu de sortir de la carte.
    <li className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[0.82rem]">
      <span
        aria-hidden="true"
        className={met ? 'flex size-5 shrink-0 items-center justify-center rounded-full bg-kelp text-bg' : 'flex size-5 shrink-0 items-center justify-center rounded-full border-2 border-ink-faint text-ink-soft'}
      >
        <Icon className={met ? 'size-3' : 'size-1.5'} strokeWidth={3} />
      </span>
      <span className="min-w-0 flex-1 basis-24 break-words text-ink-soft">{label}</span>
      {/* Le nombre et son « % » restent ensemble : sur trois colonnes, « 91 » passait seul sur une ligne et « % » sur la suivante. */}
      <span className="ml-auto shrink-0 whitespace-nowrap font-semibold text-ink">{value}</span>
      <span className="sr-only">{met ? ' (critère atteint)' : ' (critère pas encore atteint)'}</span>
    </li>
  );
}

/**
 * Module 1 : ce qui est confirmé sur le fonctionnement de l’enfant, et ce qui est encore en test.
 * Le catalogue de découvertes est celui de la démonstration : un vrai profil n’en a aucune avant ses essais.
 */
export function DiscoveriesSection() {
  const childName = useProfileStore((s) => s.childName) || 'votre enfant';
  const demo = useIsDemoProfile();
  const [extraTrials, setExtraTrials] = useState(0);
  const simulate = useRef<HTMLButtonElement>(null);
  const Heading = useSubheadTag();

  const laws = (demo ? DEMO_CAUSAL_LAWS : []).map((law) => {
    if (law.lawId !== AB_LAW_ID) return law;
    return {
      ...law,
      sampleSizeTrials: law.sampleSizeTrials + extraTrials,
      ttfkOrFluidityImprovementPct: Math.min(48, law.ttfkOrFluidityImprovementPct + extraTrials * 5),
      causalConfidenceP: Number(Math.min(0.95, law.causalConfidenceP + extraTrials * 0.08).toFixed(2)),
    };
  });

  return (
    <Section
      id="decouvertes"
      title={`Des pistes d’aide pour ${childName}`}
      lead={
        demo
          ? 'Tout est inventé ici, les nombres aussi. Ces exemples montrent à quoi ressembleraient des pistes d’aide à essayer. Ils ne prouvent rien, et Précepteur ne les applique pas tout seul.'
          : 'Des idées d’aide à essayer avec votre enfant. Ce sont des pistes, pas des conclusions.'
      }
    >
      {laws.length > 0 ? <Callout title="Comment lire ces exemples">
        <p>
          Chaque exemple est comparé à trois seuils : au moins <strong>6&nbsp;essais</strong>, un gain de temps d’au moins{' '}
          <strong>30&nbsp;%</strong>, et au moins <strong>75&nbsp;%</strong> de Défis Flash réussis. Même quand les trois sont
          atteints, cela ne prouve pas que l’aide marche, ni que la notion est acquise.
        </p>
      </Callout> : null}

      {laws.length === 0 ? (
        <EmptyState>
          Pas encore de pistes : Précepteur ne sait pas encore en tirer des soirées {de(childName)}. Vous n’avez rien à faire. Pour
          voir un exemple inventé, ouvrez la démonstration.
        </EmptyState>
      ) : null}

      {laws.length > 0 ? <ul className="space-y-3">
        {laws.map((law) => {
          const eligible = isCausalLawEligibleForParentPublication(law);
          const idea = IDEAS[law.lawId];
          return (
            <li key={law.lawId} className="@container space-y-3 rounded-card border border-line/70 bg-raised p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <Heading className="min-w-0 flex-1 text-[0.98rem] font-semibold leading-snug text-ink">
                  {idea?.title ?? 'Piste d’aide à essayer'}
                </Heading>
                <Chip tone={eligible ? 'kelp' : 'wax'}>{eligible ? 'Seuils de l’exemple atteints' : 'Exemple en cours'}</Chip>
              </div>
              <p className="text-[0.88rem] leading-relaxed text-ink-soft">{idea?.question}</p>
              <ul className="grid grid-cols-1 gap-1.5 @min-[34rem]:grid-cols-3 @min-[34rem]:gap-x-4" aria-label="Seuils de l’exemple">
                <Criterion label="Essais (6 minimum)" value={String(law.sampleSizeTrials)} met={law.sampleSizeTrials >= 6} />
                {/* Espaces insécables avant « % » : jamais de « % » seul au début d'une ligne. */}
                <Criterion
                  label={'Gain de temps (30 % minimum)'}
                  value={`+${formatNumber(law.ttfkOrFluidityImprovementPct)} %`}
                  met={law.ttfkOrFluidityImprovementPct >= 30}
                />
                <Criterion
                  label={'Défis Flash réussis (75 % minimum)'}
                  value={`${formatNumber(law.flash15sValidationRatePct)} %`}
                  met={law.flash15sValidationRatePct >= 75}
                />
              </ul>
              <p className="rounded-btn bg-bg-deep/50 px-3 py-2 text-[0.85rem] text-ink">
                <span className="font-semibold">Piste à essayer : </span>
                {idea?.proposal}
              </p>
              {law.lawId === AB_LAW_ID ? (
                <div className="flex flex-wrap items-center gap-2">
                  <Button ref={simulate} size="sm" variant="secondary" onClick={() => setExtraTrials((n) => n + 1)}>
                    Ajouter un essai inventé
                  </Button>
                  {extraTrials > 0 ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setExtraTrials(0);
                        // Ce bouton disparaît : le focus va au geste voisin, « Ajouter un essai inventé ».
                        simulate.current?.focus();
                      }}
                    >
                      Revenir à l’exemple initial
                    </Button>
                  ) : null}
                  <span className="text-[0.8rem] text-ink-soft">Exemple : rien n’est enregistré.</span>
                  <LiveNote className="text-ink-soft">
                    {extraTrials > 0 ? `Simulation : ${law.sampleSizeTrials} essais.` : ''}
                  </LiveNote>
                </div>
              ) : null}
            </li>
          );
        })}
      </ul> : null}
    </Section>
  );
}

/** Module 2 : les « bonnes idées » scolaires qui n’ont pas marché pour cet enfant, et leur remplaçant. */
export function DiscardedSection() {
  const childName = useProfileStore((s) => s.childName) || 'votre enfant';
  const demo = useIsDemoProfile();
  const dogmas = demo ? DISCARDED_COUNTERPRODUCTIVE_DOGMAS_CATALOG : [];
  return (
    <Section
      id="ecartees"
      title="Des alternatives à essayer"
      lead={
        demo
          ? `Exemples inventés : des habitudes scolaires qui gênent certains enfants, et quoi essayer à la place. Parlez-en avec ${childName}.`
          : `Des habitudes scolaires qui peuvent gêner ${childName}, et quoi essayer à la place. Rien ici n’est prouvé : parlez-en ensemble.`
      }
    >
      {dogmas.length === 0 ? (
        <EmptyState>
          Pas encore d’idées : Précepteur ne sait pas encore en tirer des soirées {de(childName)}. Vous n’avez rien à faire. Pour
          voir un exemple inventé, ouvrez la démonstration.
        </EmptyState>
      ) : null}
      {dogmas.length > 0 ? <ul className="space-y-3">
        {dogmas.map((dogma) => (
          <li key={dogma.dogmaId} className="space-y-1.5 rounded-card border border-line/70 bg-raised p-4">
            <p className="flex items-start gap-2 text-[0.95rem] font-semibold text-ink">
              <X aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-ink-soft" />
              <span className="min-w-0 break-words">{plainText(dogma.standardSchoolMethodTitleFr, childName)}</span>
            </p>
            <p className="pl-6 text-[0.86rem] text-ink-soft">
              <span className="font-medium text-ink">À observer : </span>
              cette présentation gêne-t-elle le travail de l’enfant ? Demandez-lui ce qui pourrait l’aider.
            </p>
            <p className="flex items-start gap-2 pl-0 text-[0.86rem] text-ink">
              <Check aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-kelp" />
              <span className="min-w-0 break-words">
                <span className="font-medium">Piste : </span>
                essayer une présentation plus calme et une aide choisie avec l’enfant, puis vérifier si cela convient.
              </span>
            </p>
          </li>
        ))}
      </ul> : null}
    </Section>
  );
}
