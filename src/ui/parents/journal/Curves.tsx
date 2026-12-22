'use client';

import { useEffect, useState } from 'react';
import type { JournalReport } from '@/stores/journalAggregates';
import { useIsDemoProfile } from '@/stores/useFamilyStore';
import { useProfileStore } from '@/stores/useProfileStore';
import { EmptyState, Section, Subhead } from '../blocks';
import { ColumnChart } from '../charts/BarCharts';
import { bucketWorkedDays, plural, type WeekBucket } from '../format';
import { JournalTransparency } from './JournalTransparency';
import { SerenityCurves } from './SerenityCurves';
import { SubjectBreakdown } from './SubjectBreakdown';
import { useFirstTryMeasurable, useJournalReport, useWorkedEvenings } from './useJournalReport';
import { de, que } from '@/ui/text';

/** Module 3 : les soirs travaillés, puis les trois courbes de sérénité et d'autonomie tracées avec les vraies séances. */
export function CurvesSection() {
  const childName = useProfileStore((s) => s.childName);
  // Les soirs travaillés sans les soirées mises de côté : elles ne comptent dans aucune courbe ni aucun total.
  const workedDays = useWorkedEvenings();
  const report = useJournalReport();
  const firstTryMeasurable = useFirstTryMeasurable();
  return <CurvesView childName={childName} workedDays={workedDays} report={report} firstTryMeasurable={firstTryMeasurable} />;
}

export function CurvesView({
  childName,
  workedDays,
  report,
  firstTryMeasurable = true,
}: {
  childName: string;
  workedDays: string[];
  report: JournalReport;
  firstTryMeasurable?: boolean;
}) {
  const [weeks, setWeeks] = useState<WeekBucket[] | null>(null);
  const demo = useIsDemoProfile();
  const name = childName.trim() || 'votre enfant';
  const lastWeek = weeks?.[weeks.length - 1]?.count ?? 0;

  useEffect(() => {
    setWeeks(bucketWorkedDays(workedDays, new Date(), 6));
  }, [workedDays]);

  return (
    <Section
      id="courbes"
      title="Les soirées en courbes"
      // Une soirée mise de côté ne compte ni dans les trois courbes, ni dans les repères par matière, ni dans les soirs travaillés.
      lead={`${demo ? `${name} est une enfant inventée : ici, aucune séance n’est vraie.` : `Ces chiffres viennent des vraies séances ${de(name)}, jamais d’un exemple.`} Une soirée mise de côté ne compte nulle part : ni dans les courbes, ni par matière, ni dans les soirs travaillés.`}
    >
      <div className="space-y-3">
        <Subhead>Soirs travaillés par semaine</Subhead>
        {workedDays.length === 0 || !weeks ? (
          <EmptyState>
            {report.excludedDays.length > 0
              ? 'Aucune soirée ne compte pour l’instant : celles que vous avez mises de côté ne sont pas comptées. '
              : 'Aucune séance terminée pour l’instant. '}
            Dès {que(name)} termine un devoir, la semaine apparaît ici. Il n’y a pas d’objectif à atteindre.
          </EmptyState>
        ) : (
          <ColumnChart
            title="Soirs travaillés par semaine"
            subtitle="Sur cet appareil, pendant les six dernières semaines."
            description={`Nombre de soirs où ${name} a terminé une séance, semaine par semaine. Ces 7 derniers jours : ${lastWeek} ${plural(lastWeek, 'soir', 'soirs')} sur 7.`}
            data={weeks.map((week) => ({ label: week.label, value: week.count }))}
            categoryLabel="Semaine du"
            unit="soirs"
            unitOne="soir"
            maxValue={7}
          />
        )}
      </div>

      <div className="space-y-3">
        <Subhead>Les courbes</Subhead>
        <SerenityCurves report={report} childName={childName} firstTryMeasurable={firstTryMeasurable} />
      </div>

      <SubjectBreakdown report={report} />

      <JournalTransparency report={report} childName={childName} />
    </Section>
  );
}
