'use client';

import { Moon } from 'lucide-react';
import { useState } from 'react';
import { addDaysToIsoDay, localIsoDay } from '@/engines/daily-life/day-clock';
import type { NightlyDreamRunReport } from '@/engines/data-intelligence/nightly-dream-daemon';
import { useIsDemoProfile } from '@/stores/useFamilyStore';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { useProfileStore } from '@/stores/useProfileStore';
import { Button, Chip } from '@/ui/kit';
import { Callout, Disclosure, EmptyState, KeyValue, LiveNote, Section, SectionBoundary, Subhead, useLiveMessage } from '../blocks';
import { cleanCommitTitle, formatNumber, formatPct, isoDayLabel, plainText } from '../format';
import { PEPS_VERDICTS } from '../labels';
import { de } from '@/ui/text';

/**
 * Rêve nocturne : relecture des échanges, mise à jour éventuelle des réglages, préparation de demain.
 * C'est un prototype déterministe sur des échanges d'exemple, sans entraînement de modèle ni profilage clinique.
 * Aucun rêve ne tourne pour un vrai profil : le serveur n'a pas les échanges d'un enfant et les réglages qu'il modifierait sont à peine
 * lus. La section le dit ; seule la démonstration lance une simulation, sur des échanges d'exemple, et la présente comme telle. Les
 * rapports historiques ne constituent pas des observations des séances de l'enfant.
 */
export function NightlyDreamSection() {
  const childName = useProfileStore((s) => s.childName);
  const stored = usePrecepteurStore((s) => s.lastNightlyDreamReport);
  const notice = usePrecepteurStore((s) => s.lastQuarantineNotice);
  const run = usePrecepteurStore((s) => s.runFullNightlyDreamPipeline);
  const demo = useIsDemoProfile();
  const done = useLiveMessage();
  // Un rapport trouvé dans les données d'un vrai profil (sauvegarde, version qui laissait lancer la simulation) vient d'une simulation :
  // il n'est jamais montré comme le rêve de cet enfant.
  const report = demo ? stored : null;

  return (
    <Section
      id="reve"
      title="Relecture de la nuit (essai)"
      lead={
        demo
          ? 'Une idée à l’essai : relire la soirée pendant la nuit, ajuster les réglages et préparer le lendemain. Ici, vous pouvez la voir marcher sur des échanges inventés. Elle peut changer les réglages de ce profil de démonstration. Elle ne fonctionne pour aucun vrai profil.'
          : `Pas encore disponible. Vous n’avez rien à faire. Précepteur ne relit pas les soirées ${de(childName || 'votre enfant')} et ne change aucun réglage pendant la nuit. Pour voir un exemple inventé, ouvrez la démonstration.`
      }
      action={
        demo ? (
          <Button
            variant="primary"
            icon={<Moon />}
            onClick={() => {
              const next = run();
              // Le moteur date son rapport d'un jour fixe (15 octobre, 2 h 14) : la simulation le date de maintenant, sinon « le lendemain » restait figé.
              usePrecepteurStore.setState({ lastNightlyDreamReport: { ...next, runTimestampIso: new Date().toISOString() } });
              done.say(
                next.quarantineBlockedMutation || next.autonomyFreezeBlockedMutation
                  ? 'Simulation terminée. Aucun réglage n’a changé : la soirée est mise de côté, ou le niveau d’aide est bloqué.'
                  : 'Simulation terminée. Les réglages de la démonstration ont changé : voir « Versions des réglages ».'
              );
            }}
          >
            Lancer une simulation
          </Button>
        ) : undefined
      }
    >
      <LiveNote message={done.message} />
      {notice ? (
        <Callout title="Dernier message de Précepteur">
          <p>{plainText(notice, childName)}</p>
        </Callout>
      ) : null}
      {report ? (
        // Un rapport mal formé (d'une autre version) ne fait pas tomber le Laboratoire : le bouton de simulation reste là, et un nouveau
        // rapport rouvre la section.
        <SectionBoundary key={report.runTimestampIso} title="Le résultat de la simulation">
          <DreamReport report={report} childName={childName} />
        </SectionBoundary>
      ) : demo ? (
        <EmptyState>Pas encore de résultat. Touchez « Lancer une simulation » pour en voir un.</EmptyState>
      ) : null}
    </Section>
  );
}

/**
 * Le lendemain du rêve, daté (« lundi 20 octobre »). Le libellé « Demain (Vendredi — …) » que le moteur écrit dans le rapport est un
 * texte fixe, qui ne suit pas la date de la démonstration : le jour se calcule d'après le moment du rêve. `fallback` : le libellé du rapport.
 */
function dayAfterRun(report: NightlyDreamRunReport, fallback: string): string {
  const ranAt = new Date(report.runTimestampIso);
  if (Number.isNaN(ranAt.getTime())) return fallback;
  return isoDayLabel(addDaysToIsoDay(localIsoDay(ranAt), 1));
}

function DreamReport({ report, childName }: { report: NightlyDreamRunReport; childName: string }) {
  const forge = report.nextDayForgePlan;
  const blocked = report.quarantineBlockedMutation || report.autonomyFreezeBlockedMutation;

  return (
    <>
      {report.isSimulation !== false ? (
        <Callout title="Des exemples inventés">
          <p>
            Tout ce qui suit est inventé pour la démonstration : les échanges, les notes, les réglages et le programme du lendemain.
            Aucun enfant n’a été observé, et rien ici ne mesure la fatigue ou les progrès.
          </p>
        </Callout>
      ) : null}
      {blocked ? (
        <Callout tone="care" title="Aucun réglage n’a changé">
          <p>
            La soirée est mise de côté, ou le niveau d’aide est bloqué : les réglages restent donc comme ils étaient.
          </p>
        </Callout>
      ) : null}
      <dl className="rounded-card border border-line/70 bg-raised px-3.5 py-1">
        <KeyValue label="Échanges d’exemple relus">{report.replayedTurnsCount}</KeyValue>
        <KeyValue label="Note moyenne des échanges (de -2 à +2)">{formatNumber(report.averagePepsScore, 2)}</KeyValue>
        <KeyValue label="Nouvelle version des réglages">
          {report.mutatedGenome ? `Version ${report.mutatedGenome.version}` : 'Aucune (réglages inchangés)'}
        </KeyValue>
      </dl>
      <Disclosure summary="Détails techniques de la version">
        <p className="text-ink-soft">{plainText(cleanCommitTitle(report.gitCommitMessage), childName)}</p>
      </Disclosure>

      <div className="space-y-2.5">
        <Subhead>Ce qui a été relu</Subhead>
        <ul className="space-y-2">
          {report.pepsEvaluations.map((evaluation) => {
            const verdict = PEPS_VERDICTS[evaluation.verdict];
            return (
              <li key={evaluation.promptTurnId} className="rounded-card border border-line/70 bg-raised p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[0.88rem] font-semibold text-ink">{evaluation.subject}</p>
                  <div className="flex flex-wrap items-center gap-2">
                    <Chip tone={verdict.tone} wrap>
                      {verdict.label}
                    </Chip>
                    <span className="text-[0.8rem] tabular-nums text-ink-soft">{formatNumber(evaluation.pepsScore, 2)}</span>
                  </div>
                </div>
                <p className="mt-1 text-[0.85rem] italic text-ink-soft">« {plainText(evaluation.promptExcerptFr, childName)} »</p>
              </li>
            );
          })}
        </ul>
      </div>

      <div className="space-y-2.5">
        <Subhead>Préparation du lendemain (exemple) · {dayAfterRun(report, plainText(forge.targetDateLabelFr, childName))}</Subhead>
        <dl className="rounded-card border border-line/70 bg-raised px-3.5 py-1">
          <KeyValue label="Devoirs de l’exemple">{forge.preOnboardedHomeworkCount}</KeyValue>
          <KeyValue label="Journée chargée (exemple)">{formatPct(forge.predictedSedsTomorrow * 100)}</KeyValue>
          <KeyValue label="Souvenir de réussite à rappeler">{plainText(forge.selectedEpisodicHookFr, childName)}</KeyValue>
          <KeyValue label="Étape de révision à faire">{plainText(forge.dueHorizonStopoverTitleFr, childName)}</KeyValue>
          <KeyValue label="Question éclair (20 secondes)">{plainText(forge.dueEcho20sChallengeTitleFr, childName)}</KeyValue>
        </dl>
        <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
          <p className="rounded-card bg-kelp-soft p-3 text-[0.86rem] text-ink">
            <span className="font-semibold">Soirée en forme : </span>
            {plainText(forge.planAHighEnergySummaryFr, childName)}
          </p>
          <p className="rounded-card bg-cap-soft p-3 text-[0.86rem] text-ink">
            <span className="font-semibold">Soirée fatiguée : </span>
            {plainText(forge.planBBivouacSummaryFr, childName)}
          </p>
        </div>
      </div>
    </>
  );
}
