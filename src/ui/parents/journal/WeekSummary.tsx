'use client';

import { useProfileStore } from '@/stores/useProfileStore';
import type { JournalReport } from '@/stores/journalAggregates';
import { ButtonLink } from '@/ui/kit';
import { que } from '@/ui/text';
import { EmptyState, Section } from '../blocks';
import { buildWeekSummary } from './summaryLines';
import { useFirstTryMeasurable, useJournalReport } from './useJournalReport';

/** Nombre de phrases gardées dans la vue d'ensemble (le journal les montre toutes). */
const OVERVIEW_LINES = 3;

/**
 * Le résumé de la semaine, rendu à partir d'un rapport déjà calculé (testable sans magasin).
 * Une phrase par repère, ton bienveillant, aucune comparaison avec d'autres enfants.
 */
export function WeekSummaryView({
  report,
  childName,
  variant,
  firstTryMeasurable = true,
}: {
  report: JournalReport;
  childName: string;
  variant: 'journal' | 'overview';
  /** Faux : aucun devoir du profil n'a de réponse connue, la part « du premier coup » vaut 100 % par construction (voir `useFirstTryMeasurable`). */
  firstTryMeasurable?: boolean;
}) {
  const lines = buildWeekSummary(report, childName, { firstTryMeasurable });
  const shown = variant === 'overview' ? lines.slice(0, OVERVIEW_LINES) : lines;
  const name = childName.trim() || 'votre enfant';

  return (
    <Section
      id="resume"
      title="Résumé de la semaine"
      lead={`Ce ${que(name)} a fait ces 7 derniers jours, sans note ni classement.`}
      tone="kelp"
      action={
        variant === 'overview' ? (
          <ButtonLink href="/parents/journal#courbes" variant="ghost" size="sm">
            Voir les courbes
          </ButtonLink>
        ) : undefined
      }
    >
      {shown.length === 0 ? (
        <EmptyState>
          Le résumé apparaîtra dès les premières étapes de travail faites sur cet appareil.
        </EmptyState>
      ) : (
        <ul className="space-y-2.5" aria-label="Résumé de la semaine">
          {shown.map((line) => (
            <li key={line.id} className="flex gap-2.5 text-[0.95rem] leading-relaxed text-ink">
              <span aria-hidden="true" className="mt-[0.6rem] size-1.5 shrink-0 rounded-full bg-kelp" />
              <span className="min-w-0">{line.text}</span>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

/** Le résumé de la semaine de l'enfant actif. */
export function WeekSummarySection({ variant }: { variant: 'journal' | 'overview' }) {
  const childName = useProfileStore((s) => s.childName);
  const report = useJournalReport();
  const firstTryMeasurable = useFirstTryMeasurable();
  return <WeekSummaryView report={report} childName={childName} variant={variant} firstTryMeasurable={firstTryMeasurable} />;
}
