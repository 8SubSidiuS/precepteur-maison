'use client';

import { dueOrder, outcomeLabel, toRevisit } from '@/engines/daily-life/practice-history';
import { frenchDayMonth } from '@/engines/daily-life/day-clock';
import { consecutiveMisses, presentSeries, shownStage } from '@/engines/daily-life/recall-series';
import type { Echo20sFlashChallenge } from '@/engines/daily-life/echo-scheduler';
import { useIsDemoProfile } from '@/stores/useFamilyStore';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { Chip } from '@/ui/kit';
import { Callout, EmptyState, Section, UnreadableNote } from '../blocks';
import { formatDays, plainText } from '../format';
import { isReadableEcho, isReadableEchoResult, readable } from '../lisible';
import { cleanEchoQuestion } from '@/ui/mission-end/text';
import { de, que } from '@/ui/text';
import { useChildLabel } from '@/ui/childLabel';

const STAGE_LABELS = { J_PLUS_3: '3 jours', J_PLUS_10: '10 jours', J_PLUS_30: '30 jours' } as const;

/** L'état d'une question et, quand elle est programmée, le jour où elle revient. */
function statusOf(echo: Echo20sFlashChallenge): { label: string; tone: 'accent' | 'kelp' | 'wax' | 'plain' } {
  const when = frenchDayMonth(echo.dueOnIso);
  switch (echo.completedStatus) {
    case 'DUE_TONIGHT':
      return { label: 'Question prête pour ce soir', tone: 'accent' };
    case 'SCHEDULED':
      return { label: when ? `Prévue le ${when}` : 'Programmée', tone: 'plain' };
    case 'NEEDS_REANCHOR_J3':
      return { label: when ? `À revoir le ${when}` : 'À revoir dans 3 jours', tone: 'wax' };
    case 'CONSOLIDATED':
      return { label: echo.series ? 'Les 3 questions sont faites' : 'Bien retenue', tone: 'kelp' };
  }
}

/**
 * Statut des « Questions éclair de 20 secondes » : une question éclair, sans écriture, qui revient après une leçon pour ancrer durablement.
 * Lecture seule côté parent. Les rappels programmés et les séries de situations
 * se partagent la limite de deux questions par soirée.
 */
export function EchoStatus() {
  const childName = useChildLabel();
  const log = usePrecepteurStore(s => s.practiceLog);
  const rawCatalog = usePrecepteurStore((s) => s.echo20sCatalog);
  const results = usePrecepteurStore((s) => s.echo20sResultsMap);
  const { shown: readableCatalog, skipped } = readable(rawCatalog, isReadableEcho);
  const catalog = [...readableCatalog].sort((a, b) => Number(a.completedStatus === 'CONSOLIDATED') -
    Number(b.completedStatus === 'CONSOLIDATED') || dueOrder(a, b));
  const demo = useIsDemoProfile();

  return (
    <Section
      title="Questions éclair de 20 secondes"
      lead={
        demo
          ? `En fin de séance, ${childName} peut répondre à une question sur une notion vue il y a quelques jours. Rien à écrire, pas de note. Revoir une notion quelques jours plus tard aide à la retenir.`
          : catalog.some(e => e.series)
            ? `${childName} répond à deux questions au plus par soirée. Certaines leçons préparent 3 questions différentes, posées en général 1, 7 et 30 jours après. Les autres questions reviennent après 3 jours, puis 10 et 30 jours après une bonne réponse. Après une aide ou une erreur, la question peut revenir plus tôt.`
            : `Quand ${childName} termine une leçon, une ou deux questions de cette leçon reviennent, en général 3 jours plus tard. Après une bonne réponse, elles reviennent 10 puis 30 jours plus tard. Après une aide ou un nouvel essai, elles peuvent revenir dès le lendemain. Deux questions au plus par soirée.`
      }
    >
      {catalog.length === 0 ? (
        <EmptyState>
          {demo
            ? 'Aucune question éclair pour l’instant.'
            : `Aucune question éclair pour l’instant. Les premières apparaîtront ici dès ${que(childName)} aura terminé une leçon.`}
        </EmptyState>
      ) : null}
      {catalog.length > 0 ? <ul className="grid grid-cols-1 gap-2.5 md:grid-cols-3">
        {catalog.map((echo) => {
          const traps = log.filter(item => item.trapMisses && item.source === echo.echoId + '-trap' &&
            (item.contentRevision ?? 0) === (echo.contentRevision ?? 0));
          const stored = results[echo.echoId];
          // Un résultat abîmé se lit comme « pas encore de réponse » : l'écho reste montré avec son état de départ.
          const result = isReadableEchoResult(stored) ? stored : undefined;
          const status = statusOf(echo);
          const alternate = !!shownStage(echo)?.retry &&
            (echo.solutionOnIso || (result && (!result.isCorrect || result.hadEpistemicHesitation)));
          return (
            <li key={echo.echoId} className="flex flex-col gap-2 rounded-card border border-line/70 bg-raised p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Chip tone="plain" wrap>
                  {echo.subjectLabel ?? echo.subject} · {echo.series ? '3 questions, après 1, 7 et 30 jours' : echo.daysSinceInitialLearning === 1 ? 'dès le lendemain' : 'après ' + STAGE_LABELS[echo.intervalStage]}
                </Chip>
                <Chip tone={status.tone} wrap>
                  {status.label}
                </Chip>
              </div>
              {echo.practice && <div>
                <strong className="break-words">{echo.practice.notion}</strong>
                {echo.practice.events.length > 0 && <ol className="mt-1 text-[.82rem] text-ink-soft" aria-label="Derniers essais">
                  {echo.practice.events.map(({ day, outcome, method }, index) =>
                    <li key={index}>{frenchDayMonth(day)} · {method==='choice' && (outcome==='correct'||outcome==='independent') ? 'Reconnu parmi les choix' : outcomeLabel[outcome]}
                      {traps.some(item => item.day === day) && ' · À revoir après « Vrai ou piège »'}
                    </li>)}
                </ol>}
              </div>}
              <p className="text-[0.9rem] font-medium leading-snug text-ink">{echo.solutionOnIso ? 'Solution lue sans avoir répondu · ' : echo.series && (result ? 'Dernier essai · ' : echo.completedStatus === 'SCHEDULED' && 'Prochaine question · ')}
                {plainText(cleanEchoQuestion(result ? echo.question20sFr : presentSeries(echo).question20sFr).question, childName)}</p>
              {echo.sourceTitleFr ? (
                <p className="text-[0.82rem] text-ink-soft">{echo.sourceMissionId ? 'Défi du devoir' : 'Tirée de la leçon'} « {plainText(echo.sourceTitleFr, childName)} ».</p>
              ) : null}
              {consecutiveMisses(echo) >= 2 && <p className="text-sm font-medium">
                Cette notion résiste. Faites un exemple ensemble, puis laissez votre enfant expliquer la première étape.
              </p>}
              {echo.practice && !alternate && !echo.solutionOnIso && (toRevisit(echo) || traps.some(item => item.day === echo.practice?.events.at(-1)?.day)) && <details className="rounded-btn bg-bg/70 px-3 text-[.86rem]">
                <summary className="tap cursor-pointer py-2 font-semibold">Une idée pour la prochaine séance</summary>
                <p className="pb-3">En {echo.subjectLabel ?? echo.subject}, préparez un exemple différent sur « {echo.practice.notion} ».
                  {echo.lessonReview?.memoryAid ? ' Commencez par un schéma à expliquer.' : ' Commencez par une situation concrète.'}
                  {' '}Posez une question courte, puis donnez un indice différent selon l’erreur.</p>
              </details>}
              {result && (echo.series || !echo.practice?.events.length || ['correct', 'miss'].includes(echo.practice.events.at(-1)!.outcome)) ? (
                <p className="text-[0.82rem] text-ink-soft">
                  {plainText(result.celebrationOrReanchorMessageFr, childName)}
                </p>
              ) : echo.sourceLessonId || echo.sourceMissionId ? null : (
                // Un écho d'exemple de la démonstration : son délai de rappel est un chiffre d'exemple, pas une mesure.
                <p className="text-[0.82rem] text-ink-soft">
                  Exemple : sans la revoir, cette notion s’oublierait en {formatDays(Math.round(echo.currentEbbinghausHalfLifeDays))} environ.
                </p>
              )}
            </li>
          );
        })}
      </ul> : null}
      <UnreadableNote count={skipped} />
      <Callout>
        <p>
          Prendre son temps pour lire, écouter ou réfléchir ne change pas la date de la prochaine question. Les réponses se donnent
          depuis l’espace {de(childName)}, pas ici.
        </p>
      </Callout>
    </Section>
  );
}
