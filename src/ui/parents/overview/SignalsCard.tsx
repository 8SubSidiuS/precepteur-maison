'use client';

import { Hand, Moon, Sparkles } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { useProfileStore } from '@/stores/useProfileStore';
import { Card, ButtonLink } from '@/ui/kit';
import { cn } from '@/ui/cn';
import { Callout, EmptyState, Section } from '../blocks';
import { answerWayLines } from '../answerWay';
import { contextVerdictLines, isNominalVerdict } from '../contextVerdict';
import { plainText } from '../format';
import { useHasObservations } from '../useHasObservations';
import { DIAGNOSIS_HEADLINES, FATIGUE_HEADLINES } from '../labels';

/**
 * Hors état nominal, le titre dit l'adaptation proposée par la règle, pas un état supposé de l'enfant (« Doigts fatigués »,
 * « Grosse journée ») : c'est une proposition à vérifier avec lui (Tome 12 P0).
 */
const CONTEXT_PROPOSALS = {
  MUTATE_TO_VOICE_AND_MAGNETIC_BRICKS: 'Voix et étiquettes proposées',
  MUTATE_TO_BIVOUAC_LOW_CONSUMPTION: 'Présentation allégée proposée',
  MUTATE_TO_VISUAL_ISOLATION_LOUPE: 'Une seule question à la fois',
  ACTIVATE_CONCEPTUAL_METAPHOR_SCAFFOLD: 'Un premier indice déjà ouvert',
  KEEP_CURRENT_WORKSPACE: 'Présentation actuelle conservée',
};

function Signal({
  icon,
  kicker,
  headline,
  why,
  calm,
}: {
  icon: ReactNode;
  kicker: string;
  headline: string;
  why: string;
  calm?: boolean;
}) {
  return (
    <Card tone={calm ? 'kelp' : 'plain'} className={cn('flex flex-col gap-2 p-4', !calm && 'bg-raised')}>
      <p className="flex items-center gap-2 text-[0.78rem] font-semibold uppercase tracking-[0.1em] text-ink-soft">
        <span aria-hidden="true" className="[&>svg]:size-4 text-ink-soft">
          {icon}
        </span>
        {kicker}
      </p>
      <p className="text-[0.95rem] font-semibold leading-snug text-ink">{headline}</p>
      <p className="text-[0.85rem] leading-relaxed text-ink-soft">{why}</p>
    </Card>
  );
}

/** Signaux de ce soir (le contexte et le rythme de la soirée, pas ceux de la semaine) : une phrase simple, puis le « pourquoi » (Glass-Box) du Précepteur. */
export function SignalsCard() {
  const childName = useProfileStore((s) => s.childName);
  // Avant la première étape travaillée, le verdict et les rythmes sont les valeurs de départ du moteur, pas des observations.
  const observed = useHasObservations();
  const verdict = usePrecepteurStore((s) => s.clinicalVerdict);
  const fatigue = usePrecepteurStore((s) => s.eveningFatigueDecision);
  // Ce que l'écran de l'enfant fait vraiment de la saisie (et non l'arbitrage de la double tâche, que rien ne lit).
  const directive = usePrecepteurStore((s) => s.sduiLayoutDirective);

  const diagnosis = DIAGNOSIS_HEADLINES[verdict.diagnosisType];
  const nominal = isNominalVerdict(verdict);
  const verdictLines = contextVerdictLines(verdict, childName);
  const answerWay = answerWayLines(directive, childName);
  const noPause = fatigue.action === 'CONTINUE_SPRINT_NOMINAL' || fatigue.action === 'FLOW_SANCTUARY_EXTENDED';
  // La première phrase répond à la question du soir : faut-il faire quelque chose ?
  const lead = !observed
    ? 'Comment l’écran s’adapte à la soirée, et pourquoi.'
    : `${
        nominal && noPause && answerWay.calm
          ? 'Rien à changer ce soir.'
          : 'Ce soir, l’écran s’adapte tout seul : voici comment, et pourquoi. Vous n’avez rien à accepter.'
      } Ce sont des règles automatiques, pas une évaluation de votre enfant.`;

  return (
    <Section
      title="Ce qui change ce soir"
      lead={lead}
      action={
        <ButtonLink href="/parents/labo#contextes" variant="ghost" size="sm">
          Voir le détail
        </ButtonLink>
      }
    >
      {observed ? (
        <>
          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-3">
            <Signal
              icon={<Sparkles />}
              kicker="À l’écran"
              headline={nominal ? diagnosis.title.split(' : ')[0] : CONTEXT_PROPOSALS[verdict.workspaceMutationDirective]}
              why={
                nominal
                  ? verdictLines.parent
                  : `${verdictLines.parent} Demandez à ${childName || 'votre enfant'} si cela aide.`
              }
              calm={diagnosis.calm}
            />
            <Signal
              icon={<Moon />}
              kicker="Les pauses"
              headline={FATIGUE_HEADLINES[fatigue.action]}
              // Le motif de la décision (durée, énergie déclarée, sport) est dit tel quel ; ce n'est qu'une proposition de règle (Tome 12).
              why={`${plainText(fatigue.whyTraceParent, childName)} À vous de décider ensemble.`}
              calm={noPause}
            />
            <Signal
              icon={<Hand />}
              kicker="Façon de répondre"
              headline={answerWay.headline}
              why={
                answerWay.calm
                  ? answerWay.why
                  : `${answerWay.why} Votre enfant peut préférer autre chose.`
              }
              calm={answerWay.calm}
            />
          </div>
          <Callout>
            <p>
              Quelque chose vous semble faux ? Cela vient peut-être d’un essai. Ouvrez{' '}
              <Link href="/parents/labo#contextes" className="font-medium text-ink underline underline-offset-2">
                Soirées types
              </Link>{' '}
              dans le Laboratoire, puis touchez « Remettre à zéro ». Le travail de votre enfant n’est pas effacé.
            </p>
          </Callout>
        </>
      ) : (
        <EmptyState>
          Rien à proposer pour l’instant. Les propositions viendront après les premières étapes de travail faites sur cet appareil.
        </EmptyState>
      )}
    </Section>
  );
}
