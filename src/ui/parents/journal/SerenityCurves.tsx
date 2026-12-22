'use client';

import { MIN_STEPS_FOR_POINT, toPercent, type JournalReport, type WeekStats } from '@/stores/journalAggregates';
import { de, que } from '@/ui/text';
import { Disclosure, EmptyState } from '../blocks';
import { LineChart, type LinePoint } from '../charts/LineChart';
import { StackedShareChart } from '../charts/StackedShareChart';
import { DataTable } from '../DataTable';
import { formatNumber } from '../format';
import { CRAN_LABELS } from '../labels';
import { formatSeconds } from './summaryLines';

const POINT_NOTE = `Chaque point couvre les 7 jours qui commencent à la date indiquée. Une semaine de moins de ${MIN_STEPS_FOR_POINT} étapes n’est pas tracée.`;

/** « 1 oct. » (étiquette de semaine du journal) s'écrit « 1er oct. » : le premier du mois. */
export function weekLabel(label: string): string {
  return label.replace(/^1(?= )/u, '1er');
}

function pointsOf(report: JournalReport, pick: (week: WeekStats) => number | null): LinePoint[] {
  return report.weeks.flatMap((week) => {
    const value = pick(week);
    return value === null ? [] : [{ label: weekLabel(week.label), value }];
  });
}

/** « 18 s la semaine du 3 oct., 9 s la semaine du 10 oct. » (le libellé de semaine finit déjà par un point). */
function evolution(points: LinePoint[], format: (value: number) => string): string {
  const first = points[0];
  const last = points[points.length - 1];
  const text = `${format(first.value)} la semaine du ${first.label}, ${format(last.value)} la semaine du ${last.label}`;
  return text.endsWith('.') ? text : `${text}.`;
}

const percent = (value: number) => `${formatNumber(value)} %`;

/** Les crans dans l'ordre de lecture du graphique : de E4 (aide maximale) à E1 (presque autonome). */
const CRANS_FROM_MOST_HELP = [4, 3, 2, 1] as const;

function NotEnough({ title }: { title: string }) {
  return (
    <div className="rounded-card border border-dashed border-line p-3.5 text-[0.88rem] text-ink-soft">
      <p className="font-semibold text-ink">{title}</p>
      <p className="mt-1">Il faut au moins deux semaines de mesures pour tracer cette courbe.</p>
    </div>
  );
}

/** Ce qui s'affiche tant que les séances sont trop peu nombreuses : un état vide honnête, jamais de fausses courbes. */
export function CurvesEmptyState({ report, childName }: { report: JournalReport; childName: string }) {
  const name = childName.trim() || 'votre enfant';
  const { totalSteps, activeDays } = report;
  return (
    <EmptyState>
      <span className="block text-[1rem] font-semibold text-ink">Les courbes apparaîtront après quelques soirs de travail.</span>
      <span className="mt-1 block">
        Dès {que(name)} aura travaillé sur au moins deux semaines, vous verrez ici des courbes tracées avec ses vraies séances.
      </span>
      {totalSteps > 0 ? (
        <span className="mt-1 block">
          Pour l’instant : {totalSteps} {totalSteps > 1 ? 'étapes enregistrées' : 'étape enregistrée'} sur {activeDays}{' '}
          {activeDays > 1 ? 'soirs' : 'soir'}.
        </span>
      ) : null}
    </EmptyState>
  );
}

/** Les trois courbes du Tome 3 §3.2 (élan, fluidité, autonomie), puis la façon de répondre et le niveau d'aide. */
export function SerenityCurves({
  report,
  childName,
  firstTryMeasurable = true,
}: {
  report: JournalReport;
  childName: string;
  /** Faux : aucun devoir du profil n'a de réponse connue, « Du premier coup » vaut 100 % par construction : ni courbe ni colonne. */
  firstTryMeasurable?: boolean;
}) {
  // Les étapes d'avant le sens explicite des crans (`readCranSemantics` : « legacy-ambiguous ») gardent leur valeur, mais ne sont pas
  // relues dans un sens qui n'est peut-être pas le leur : elles sortent seulement du graphique des niveaux d'aide.
  const ambiguousCrans = report.weeks.reduce((sum, week) => sum + week.ambiguousCrans, 0);
  const historyNote = ambiguousCrans > 0 ? (
    <p className="text-[0.86rem] text-ink-soft">
      Pour {ambiguousCrans} {ambiguousCrans > 1 ? 'anciennes étapes' : 'ancienne étape'}, le niveau d’aide réglé n’est plus connu.{' '}
      {ambiguousCrans > 1 ? 'Elles ne manquent' : 'Elle ne manque'} qu’au graphique des niveaux d’aide.
    </p>
  ) : null;
  if (!report.enoughForCurves) {
    return (
      <>
        {historyNote}
        <CurvesEmptyState report={report} childName={childName} />
      </>
    );
  }

  const name = childName.trim() || 'votre enfant';
  const start = pointsOf(report, (w) => w.startSeconds);
  const firstTry = pointsOf(report, (w) => (w.firstTryShare === null ? null : toPercent(w.firstTryShare)));
  const unaided = pointsOf(report, (w) => (w.unaidedShare === null ? null : toPercent(w.unaidedShare)));
  const measured = report.weeks.filter((w) => w.modeShare);
  const measuredCrans = report.weeks.filter((w) => w.cranShare);

  return (
    <div className="space-y-3">
      {historyNote}
      {/* Chaque courbe garde au moins 20 rem : son dessin se réduit avec sa largeur, et trois colonnes sur un écran de 1 024 à
          1 280 px ramenaient les graduations à 5-7 px. Il en tient donc deux (ou une) quand la place manque. */}
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,20rem),1fr))] gap-3">
        {start.length >= 2 ? (
          <LineChart
            title="Temps pour démarrer"
            subtitle="Temps entre l’arrivée sur une étape et le premier geste pour répondre. Plus la courbe descend, plus le démarrage est rapide."
            description={`Temps pour démarrer ${de(name)} : ${evolution(start, formatSeconds)}`}
            points={start}
            unit="s"
            decimals={1}
          />
        ) : (
          <NotEnough title="Temps pour démarrer" />
        )}
        {!firstTryMeasurable ? null : firstTry.length >= 2 ? (
          <LineChart
            title="Réussies du premier coup"
            subtitle="Part des étapes réussies dès le premier essai. Plus la courbe monte, plus c’est fréquent."
            description={`Étapes réussies du premier coup : ${evolution(firstTry, percent)}`}
            points={firstTry}
            unit="%"
            domainMax={100}
          />
        ) : (
          <NotEnough title="Réussies du premier coup" />
        )}
        {unaided.length >= 2 ? (
          <LineChart
            title="Réussies sans aide"
            subtitle="Part des étapes réussies sans demander d’aide. Plus la courbe monte, moins votre enfant en a demandé."
            description={`Étapes réussies sans aide : ${evolution(unaided, percent)}`}
            points={unaided}
            unit="%"
            domainMax={100}
          />
        ) : (
          <NotEnough title="Réussies sans aide" />
        )}
      </div>
      <p className="text-[0.8rem] text-ink-soft">{POINT_NOTE}</p>
      {firstTryMeasurable ? null : (
        <p className="text-[0.8rem] text-ink-soft">
          La courbe « Réussies du premier coup » n’est pas montrée. Sur un devoir que vous saisissez, Précepteur ne connaît pas la
          réponse : toutes les étapes sembleraient réussies du premier coup.
        </p>
      )}

      {measured.length > 0 ? (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          <StackedShareChart
            title="Façon de répondre"
            subtitle="Part des étapes où votre enfant a répondu au clavier, avec des étiquettes ou à la voix (« Dire mon idée »)."
            description={`Pour chaque semaine, la répartition des réponses entre clavier, étiquettes et voix. Dernière semaine : ${modeSentence(measured[measured.length - 1])}.`}
            series={[
              { key: 'clavier', label: 'Clavier', color: 'var(--c-cap)' },
              { key: 'briques', label: 'Étiquettes', color: 'var(--c-wax)' },
              { key: 'voix', label: 'Voix', color: 'var(--c-lilac)' },
            ]}
            rows={measured.map((w) => ({
              label: weekLabel(w.label),
              shares: [w.modeShare?.clavier ?? 0, w.modeShare?.briques ?? 0, w.modeShare?.voix ?? 0],
            }))}
          />
          {measuredCrans.length > 0 ? (
            <StackedShareChart
              title="Niveau d’aide dans les étapes"
              subtitle="Part des étapes faites à chaque niveau d’aide, de « aide maximale » à « presque autonome ». Ce niveau règle l’aide proposée : il ne dit pas si votre enfant l’a demandée."
              description="Pour chaque semaine, la répartition des étapes entre les quatre niveaux d’aide, de l’aide maximale à presque autonome. Le niveau décide du début de réponse et du premier indice proposés : il ne dit pas si l’enfant a demandé de l’aide."
              series={CRANS_FROM_MOST_HELP.map((cran, index) => ({
                key: `cran${cran}`,
                label: capitalize(CRAN_LABELS[`E${cran}`]),
                color: ['var(--c-lilac)', 'var(--c-cap)', 'var(--c-kelp)', 'var(--c-wax)'][index],
              }))}
              rows={measuredCrans.map((w) => ({
                label: weekLabel(w.label),
                shares: CRANS_FROM_MOST_HELP.map((cran) => w.cranShare?.[cran] ?? 0),
              }))}
            />
          ) : (
            <NotEnough title="Niveau d’aide dans les étapes" />
          )}
        </div>
      ) : null}

      <WeeklyDetails report={report} firstTryMeasurable={firstTryMeasurable} />
    </div>
  );
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function modeSentence(week: WeekStats): string {
  const share = week.modeShare;
  if (!share) return 'pas assez d’étapes';
  return `clavier ${toPercent(share.clavier)} %, étiquettes ${toPercent(share.briques)} %, voix ${toPercent(share.voix)} %`;
}

const ENERGY_WORDS = [
  ['haute', 'à fond'],
  ['moyenne', 'tranquille'],
  ['basse', 'batterie faible'],
] as const;

function dash(value: string | null): string {
  return value ?? '–';
}

/** Les mêmes mesures en tableau, semaine par semaine (équivalent texte des graphiques). */
function WeeklyDetails({ report, firstTryMeasurable }: { report: JournalReport; firstTryMeasurable: boolean }) {
  const rows = [...report.weeks]
    .reverse()
    .filter((w) => w.steps > 0 || w.minutes > 0 || w.lessons > 0 || w.skills > 0)
    .map((w) => ({
      week: `Du ${weekLabel(w.label)}`,
      steps: w.steps,
      start: dash(w.startSeconds === null ? null : formatSeconds(w.startSeconds)),
      firstTry: dash(w.firstTryShare === null ? null : percent(toPercent(w.firstTryShare))),
      unaided: dash(w.unaidedShare === null ? null : percent(toPercent(w.unaidedShare))),
      flash: w.flash.total > 0 ? `${w.flash.firstTry} sur ${w.flash.total}` : '–',
      minutes: w.minutes,
      energy:
        ENERGY_WORDS.filter(([key]) => w.energy[key] > 0)
          .map(([key, word]) => `${w.energy[key]} ${word}`)
          .join(', ') || '–',
    }));
  if (rows.length === 0) return null;
  return (
    <Disclosure summary="Voir les mesures semaine par semaine">
      <DataTable
        caption="Mesures du journal des séances, semaine par semaine"
        columns={[
          { key: 'week', header: 'Semaine' },
          { key: 'steps', header: 'Étapes', numeric: true },
          { key: 'start', header: 'Temps pour démarrer', numeric: true },
          ...(firstTryMeasurable ? [{ key: 'firstTry', header: 'Du premier coup', numeric: true }] : []),
          { key: 'unaided', header: 'Sans aide', numeric: true },
          { key: 'flash', header: 'Défi Flash du premier coup', numeric: true },
          { key: 'minutes', header: 'Minutes', numeric: true },
          { key: 'energy', header: 'Énergie choisie' },
        ]}
        rows={rows}
      />
      <p className="text-[0.8rem] text-ink-soft">
        Un tiret veut dire : pas assez d’étapes cette semaine-là pour donner un chiffre fiable.
      </p>
    </Disclosure>
  );
}
