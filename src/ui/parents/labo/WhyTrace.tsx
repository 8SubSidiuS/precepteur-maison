'use client';

import { useIsDemoProfile } from '@/stores/useFamilyStore';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { Chip } from '@/ui/kit';
import { Callout, EmptyState, Section } from '../blocks';
import { contextVerdictLines, isNominalVerdict } from '../contextVerdict';
import { plainText } from '../format';
import { DIAGNOSIS_HEADLINES, TRACE_CATEGORIES } from '../labels';
import { useHasObservations } from '../useHasObservations';
import { useChildLabel } from '@/ui/childLabel';

const NO_TRACES: never[] = [];

/**
 * Why-Trace : pour chaque décision, le « pourquoi » côté parent et ce que voit l’enfant.
 * Zéro boîte noire : rien n’est ajusté sans une explication lisible ici.
 */
export function WhyTraceSection() {
  const childName = useChildLabel();
  const stored = usePrecepteurStore((s) => s.lastNightlyDreamReport?.generatedWhyTraces ?? NO_TRACES);
  // Les décisions nocturnes viennent de la simulation du rêve, réservée à la démonstration : elles ne sont jamais celles d'un vrai profil.
  const demo = useIsDemoProfile();
  const traces = demo ? stored : NO_TRACES;
  const verdict = usePrecepteurStore((s) => s.clinicalVerdict);
  const lastRemote = usePrecepteurStore((s) => s.lastRemoteTrigger);
  // Avant la première étape travaillée, le verdict de contexte est celui de départ : pas une décision.
  const observed = useHasObservations();
  const verdictLines = contextVerdictLines(verdict, childName);
  const nominal = isNominalVerdict(verdict);

  return (
    <Section
      id="pourquoi"
      title="Pourquoi l’écran a changé"
      lead={`Ce que Précepteur a changé à l’écran pour ${childName}, et pourquoi. Ce sont des règles automatiques : elles ne disent ni ce que votre enfant ressent, ni ce qu’il a compris.`}
    >
      {observed ? (
        <article className="space-y-2 rounded-card border border-line/70 bg-raised p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-[0.95rem] font-semibold text-ink">Dernier changement</h3>
            {/* Hors état nominal, le texte du moteur est une proposition de réglage, pas un constat : ni « Doigts fatigués » ni
                « Grosse journée » en pastille, une adaptation à vérifier avec l'enfant (Tome 12 P0). */}
            {nominal ? (
              <Chip tone="kelp" wrap>
                {DIAGNOSIS_HEADLINES.ETAT_FLUIDE_NOMINAL.title.split(' : ')[0]}
              </Chip>
            ) : (
              <Chip tone="sea" wrap>
                À vérifier ensemble
              </Chip>
            )}
          </div>
          <p className="text-[0.88rem] text-ink-soft">
            <span className="font-medium text-ink">Pour vous : </span>
            {verdictLines.parent}
            {nominal
              ? null
              : ' Demandez à votre enfant si cela lui convient.'}
          </p>
          <p className="text-[0.88rem] text-ink-soft">
            <span className="font-medium text-ink">Ce que voit {childName} : </span>
            {verdictLines.child}
          </p>
        </article>
      ) : null}

      {lastRemote ? (
        <article className="space-y-1 rounded-card border border-line/70 bg-raised p-4">
          <h3 className="text-[0.95rem] font-semibold text-ink">Dernière aide demandée dans « Mes aides »</h3>
          <p className="text-[0.88rem] text-ink-soft">{plainText(lastRemote.whyTraceParent, childName)}</p>
        </article>
      ) : null}

      {traces.length === 0 ? (
        <EmptyState>
          {observed || lastRemote ? 'Aucun autre changement enregistré pour l’instant.' : 'Aucun changement enregistré pour l’instant.'}
        </EmptyState>
      ) : (
        <>
          <Callout title="Des exemples inventés">
            <p>
              Les changements ci-dessous viennent de la démonstration. Aucune de ces soirées n’a existé, et aucun enfant n’a été
              observé.
            </p>
          </Callout>
          <ul className="space-y-3">
            {traces.map((trace) => (
              <li key={trace.traceId} className="space-y-2 rounded-card border border-line/70 bg-raised p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-[0.95rem] font-semibold text-ink">{plainText(trace.triggerTitleFr, childName)}</h3>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Chip tone="plain" wrap>
                      {TRACE_CATEGORIES[trace.decisionCategory]}
                    </Chip>
                    {trace.reversibleOneClick ? (
                      <Chip tone="kelp" wrap>
                        Peut être annulé
                      </Chip>
                    ) : null}
                  </div>
                </div>
                <p className="text-[0.84rem] text-ink-soft">{plainText(trace.situationalContextSummaryFr, childName)}</p>
                <p className="text-[0.88rem] text-ink-soft">
                  <span className="font-medium text-ink">Pour vous : </span>
                  Un exemple d’aide, dans une situation inventée. Dans la vraie vie, demandez toujours à votre enfant si elle lui convient.
                </p>
                <p className="text-[0.88rem] text-ink-soft">
                  <span className="font-medium text-ink">À lui demander : </span>
                  « Tu veux essayer une autre aide ? »
                </p>
              </li>
            ))}
          </ul>
        </>
      )}
    </Section>
  );
}
