import type { Evaluation } from '@/engines/data-lab';
import { Button, ReadAloudButton } from '@/ui/kit';

import { ColisMesure } from './ColisMesure';

const DIFFERENT_REFERENCE = 'Quand une étiquette ne suit pas la règle du port, on compte deux fois. Une fois avec les étiquettes du test, une fois avec la règle du port.';

function ScoreBar({ label, correct, total }: { label: string; correct: number; total: number }) {
  const ratio = total > 0 ? Math.round((correct / total) * 100) : 0;
  return <div className="space-y-1">
    <div className="flex items-center justify-between text-xs font-medium text-ink">
      <span>{label}</span>
      <span>{correct} sur {total}</span>
    </div>
    <div className="h-2.5 w-full overflow-hidden rounded-full bg-surface">
      <div className="h-full rounded-full bg-cap transition-all" style={{ width: `${ratio}%` }} />
    </div>
  </div>;
}

export function DataLabResults({ evaluation, reviewableCards, onReviewReference }: {
  evaluation: Evaluation;
  reviewableCards: ReadonlySet<string>;
  onReviewReference: (cardId: string) => void;
}) {
  const { model, baseline, rows } = evaluation;
  const mismatches = rows.filter(row => !row.labelMatchesActivity);
  const portModel = rows.filter(row => row.modelPrediction === row.oracleLabel).length;
  const portRule = rows.filter(row => row.rulePrediction === row.oracleLabel).length;
  return <section className="space-y-4" aria-label="Résultat de la comparaison">
    <h2 className="font-display text-2xl">Les mêmes colis, deux façons de choisir</h2>
    <div className="space-y-2.5 rounded-card border border-line bg-raised p-4">
      <h3 className="font-semibold">Combien de colis vont au quai écrit sur leur étiquette ?</h3>
      <p>Machine : {model.correct} sur {model.total}. Ta règle : {baseline.correct} sur {baseline.total}.</p>
      <div aria-hidden="true" className="grid grid-cols-1 gap-2 pt-1 sm:grid-cols-2">
        <ScoreBar label="Machine (copie ses voisins)" correct={model.correct} total={model.total} />
        <ScoreBar label="Ta règle fixe" correct={baseline.correct} total={baseline.total} />
      </div>
    </div>
    {mismatches.length > 0 && <div className="space-y-1.5 rounded-card border border-line bg-raised p-4">
      <h3 className="font-semibold">Combien de colis suivent la règle du port ?</h3>
      <p>{mismatches.length === 1 ? 'Une étiquette du test diffère de la règle du port.' : `${mismatches.length} étiquettes du test diffèrent de la règle du port.`}</p>
      <p>{DIFFERENT_REFERENCE}</p>
      <ReadAloudButton text={DIFFERENT_REFERENCE} about="la différence entre les étiquettes et la règle du port" />
      <p>Machine : {portModel} sur {rows.length}. Ta règle : {portRule} sur {rows.length}.</p>
    </div>}
    <details className="child-options"><summary>Comparer les deux méthodes dans un tableau</summary><p className="text-sm text-ink-soft">Comment lire ce tableau : prends une ligne de colis surprises et regarde où la machine et ta règle les envoient.</p>
    <div className="overflow-auto rounded-xl border border-line bg-surface p-2"><table className="w-full text-left text-sm"><caption className="mb-2 px-2 pt-1 text-left font-medium">Où chaque méthode envoie les colis surprises</caption><thead><tr>{['Étiquette du colis', 'Machine dit Quai A', 'Machine dit Quai B', 'Ta règle dit Quai A', 'Ta règle dit Quai B'].map(t => <th key={t} className="border-b border-line p-2">{t}</th>)}</tr></thead><tbody>{(['A', 'B'] as const).map(label => <tr key={label}><th className="p-2">Quai {label} ({model.byCategory[label].total} colis)</th><td className="p-2">{model.confusion[label].A}</td><td className="p-2">{model.confusion[label].B}</td><td className="p-2">{baseline.confusion[label].A}</td><td className="p-2">{baseline.confusion[label].B}</td></tr>)}</tbody></table></div></details>
    <ul className="grid gap-3 md:grid-cols-2">{rows.map(row => <li key={row.card.id} className="space-y-2 rounded-xl border border-line bg-surface p-4">
      <ColisMesure longueur={row.card.features.length} masse={row.card.features.mass} quai={row.expected} />
      <p className="font-semibold">{row.card.features.length} cm · {row.card.features.mass} g</p><p className="sr-only">Étiquette choisie pour ce colis : quai {row.expected}.</p>
      <div className="flex flex-wrap gap-1.5 text-xs" aria-hidden="true">
        <span className={`rounded border px-2 py-0.5 font-medium ${row.modelCorrect ? 'border-kelp bg-kelp-soft text-ink' : 'border-wax bg-wax-soft text-ink'}`}>
          Machine → Quai {row.modelPrediction} ({row.modelCorrect ? 'pareil' : 'différent'})
        </span>
        <span className={`rounded border px-2 py-0.5 font-medium ${row.ruleCorrect ? 'border-kelp bg-kelp-soft text-ink' : 'border-wax bg-wax-soft text-ink'}`}>
          Ta règle → Quai {row.rulePrediction} ({row.ruleCorrect ? 'pareil' : 'différent'})
        </span>
      </div>
      <p className="sr-only">Machine : quai {row.modelPrediction} · {row.modelCorrect ? 'même étiquette' : 'étiquette différente'}. Ta règle : quai {row.rulePrediction} · {row.ruleCorrect ? 'même étiquette' : 'étiquette différente'}.</p>
      {!row.labelMatchesActivity && <p className="font-medium">Dans ce port, ce colis va au quai {row.oracleLabel}. Vérifie l’étiquette qui a servi au test.</p>}
      {reviewableCards.has(row.card.id) && <Button variant="secondary" size="sm"
        aria-label={`Revoir l’étiquette du colis de ${row.card.features.length} cm et ${row.card.features.mass} g`} onClick={() => onReviewReference(row.card.id)}>Revoir cette étiquette</Button>}
      <details><summary className="tap flex min-h-11 cursor-pointer items-center text-sm font-medium">Quels exemples la machine a-t-elle suivis ?</summary><ul className="mt-2 list-disc pl-5 text-sm">{row.neighbors.map(n => <li key={n.cardId}>{n.features.length} cm, {n.features.mass} g → étiquette {n.label}</li>)}</ul></details>
    </li>)}</ul>
    <p className="text-sm text-ink-soft">Ce tableau décrit ce test et ses étiquettes. Il ne donne pas de note sur ta compréhension.</p>
  </section>;
}
