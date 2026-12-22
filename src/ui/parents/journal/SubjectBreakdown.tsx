'use client';

import { SUBJECT_WEEKS, toPercent, type JournalReport } from '@/stores/journalAggregates';
import { ButtonLink, SUBJECTS } from '@/ui/kit';
import { EmptyState, Subhead } from '../blocks';
import { ColumnChart } from '../charts/BarCharts';
import { DataTable } from '../DataTable';
import { formatNumber, plural } from '../format';

/**
 * Minutes et étapes par matière sur les dernières semaines (soirées mises de côté exclues).
 * Remplace l'ancien tableau d'exemple : chaque chiffre vient d'une séance réellement enregistrée.
 */
export function SubjectBreakdown({ report }: { report: JournalReport }) {
  const rows = report.subjects;
  const withMinutes = rows.filter((row) => row.minutes > 0);
  const totalSteps = rows.reduce((sum, row) => sum + row.steps, 0);

  return (
    <div className="space-y-3">
      <Subhead>{`Par matière, sur les ${SUBJECT_WEEKS} dernières semaines`}</Subhead>
      {rows.length === 0 ? (
        <EmptyState>Le temps passé et les étapes réussies par matière apparaîtront dès les premières séances.</EmptyState>
      ) : (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {withMinutes.length > 0 ? (
            <ColumnChart
              title="Minutes travaillées par matière"
              subtitle="Temps passé sur les devoirs et les leçons, quand la page est affichée."
              description={`Minutes travaillées par matière sur ${SUBJECT_WEEKS * 7} jours : ${withMinutes
                .map((row) => `${SUBJECTS[row.subject].short} ${row.minutes} ${plural(row.minutes, 'minute', 'minutes')}`)
                .join(', ')}.`}
              data={withMinutes.map((row) => ({ label: SUBJECTS[row.subject].short, value: row.minutes }))}
              unit="min"
              categoryLabel="Matière"
            />
          ) : null}
          <div className="min-w-0 space-y-2 rounded-card border border-line/70 bg-surface p-3.5">
            <p className="text-[0.95rem] font-semibold text-ink">Étapes réussies sans aide, par matière</p>
            <DataTable
              caption={`Minutes, étapes et part réussie sans aide, par matière, ${SUBJECT_WEEKS} dernières semaines`}
              columns={[
                { key: 'subject', header: 'Matière' },
                { key: 'minutes', header: 'Minutes', numeric: true },
                { key: 'steps', header: 'Étapes', numeric: true },
                { key: 'unaided', header: 'Sans aide', numeric: true },
                { key: 'lessons', header: 'Leçons', numeric: true },
              ]}
              rows={rows.map((row) => ({
                subject: SUBJECTS[row.subject].label,
                minutes: formatNumber(row.minutes),
                steps: formatNumber(row.steps),
                unaided: row.unaidedShare === null ? '–' : `${toPercent(row.unaidedShare)}\u00A0%`,
                lessons: formatNumber(row.lessons),
              }))}
            />
            <p className="text-[0.8rem] text-ink-soft">
              « Sans aide » : étapes réussies sans demander d’aide, quand la matière compte au moins 3 étapes (sinon un tiret).{' '}
              {formatNumber(totalSteps)} {plural(totalSteps, 'étape', 'étapes')} au total sur la période.
            </p>
          </div>
        </div>
      )}
      <ButtonLink href="/parents/labo#profil-6d" variant="ghost" size="sm">
        Voir les réglages détaillés dans le Laboratoire
      </ButtonLink>
    </div>
  );
}
