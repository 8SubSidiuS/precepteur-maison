'use client';

/**
 * Choisir une copie corrigée (ou en ajouter une). On montre la copie par sa matière, son titre et
 * ses trois couleurs : la note n'apparaît nulle part sur cet écran.
 */

import { ArrowRight, Bookmark, Plus } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { analyzeGradedExamCopy, type GradedExamCopySample } from '@/engines/daily-life/exam-debriefer';
import { FirstStep } from '@/ui/kit/FirstStep';
import { useAgeUi, useByAge } from '@/ui/age';
import { Button, Card, CompanionSays, Eyebrow, SubjectBadge } from '@/ui/kit';
import { bridgeFromExamSubject, ownSubjectName } from '@/ui/lecons/subjects';
import { CopySearch } from './CopySearch';
import { copyDate, duplicateCopyNumbers, filterCopies } from './copyArchive';
import { colorParts, lostLabel, pointsLabel, shortCopyTitle } from './logic';
import { useKeptTips } from './useKeptTips';
import { COLOR_META, ThreeColorBar } from './visuals';

const SHORT_PILL_LABEL = {
  vert: 'Points obtenus',
  orange: 'Détails oubliés',
  bleu: 'Manque de temps',
} as const;

function CopyCard({ copy, number, featured, onOpen }: {
  copy: GradedExamCopySample;
  number?: number;
  featured: boolean;
  onOpen: () => void;
}) {
  const analysis = useMemo(() => analyzeGradedExamCopy(copy), [copy]);
  const kept = useKeptTips((s) => Boolean(s.tips[copy.id]));
  const date = copyDate(copy.examDateIso);
  const title = shortCopyTitle(copy.examTitleFr) || copy.examTitleFr;
  const label = number ? `${title} (${number})` : title;
  const parts = colorParts(analysis);
  const remainingLabel = copy.remainingCause === 'review' ? 'Notion à revoir' : 'À comprendre ensemble';
  return (
    <Card as="article" tone={featured ? 'raised' : 'plain'} className="flex h-full flex-col gap-4">
      <div id={`details-copie-${copy.id}`} className="flex flex-wrap items-center justify-between gap-2">
        <SubjectBadge subject={bridgeFromExamSubject(copy.subject)} ownLabel={ownSubjectName(copy.subject, copy.examTitleFr)} />
        <div className="flex flex-wrap items-center gap-2 text-[0.8rem] text-ink-faint">
          {kept ? (
            <span className="inline-flex items-center gap-1 text-ink-soft">
              <Bookmark className="size-3.5" aria-hidden="true" /> Astuce gardée
            </span>
          ) : null}
          {date ? <span>{date}</span> : null}
        </div>
      </div>
      <h3 className="break-words text-[1.15rem] leading-snug text-ink">{label}</h3>
      <div className="space-y-2">
        <ThreeColorBar parts={parts} unplaced={analysis.remainingPoints} unplacedLabel={remainingLabel} />
        <ul aria-label="Détail des points" className="flex flex-wrap gap-2 text-[0.78rem] text-ink-soft">
          {parts.filter((part) => part.points > 0).map((part) => (
            <li key={part.id} className="inline-flex items-center gap-1.5 rounded-chip bg-bg/80 px-2.5 py-1">
              <span aria-hidden="true" className="inline-flex shrink-0 [&>svg]:size-3.5">{COLOR_META[part.id].icon}</span>
              <span className="font-medium text-ink">{SHORT_PILL_LABEL[part.id]}</span>
              <span>· {part.id === 'vert' ? pointsLabel(part.points) : lostLabel(part.points)}</span>
            </li>
          ))}
          {analysis.remainingPoints > 0 && <li className="rounded-chip bg-bg/80 px-2.5 py-1 font-medium">
            {remainingLabel} · {lostLabel(analysis.remainingPoints)}
          </li>}
        </ul>
      </div>
      <div className="mt-auto pt-1">
        <Button
          id={`ouvrir-copie-${copy.id}`}
          variant={featured ? 'primary' : 'soft'}
          size={featured ? 'lg' : 'md'}
          iconRight={<ArrowRight />}
          onClick={onOpen}
          aria-label={`Regarder cette copie : ${label}`}
          aria-describedby={`details-copie-${copy.id}`}
        >
          Regarder cette copie
        </Button>
      </div>
    </Card>
  );
}

function KeptTipsList() {
  const tips = useKeptTips((s) => s.tips);
  const list = Object.values(tips).sort((a, b) => b.keptAt.localeCompare(a.keptAt));
  if (list.length === 0) return null;
  return (
    <section aria-labelledby="astuces-titre" className="space-y-3">
      <h2 id="astuces-titre" className="text-[1.3rem] text-ink">
        Mes astuces gardées
      </h2>
      <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {list.slice(0, 4).map((tip) => (
          <li key={tip.copyId} className="min-w-0">
            <Card tone="wax" className="space-y-2">
              <div className="flex items-center gap-2">
                <SubjectBadge subject={tip.subject} short />
                <span className="truncate text-[0.8rem] text-ink-soft">{tip.title}</span>
              </div>
              <p className="text-[0.98rem] leading-snug text-ink">{tip.text}</p>
            </Card>
          </li>
        ))}
      </ul>
    </section>
  );
}

export type CopyBrowse = { query: string; showAll: boolean };

export function CopyChooser({
  copies,
  initialBrowse,
  onOpen,
  onAdd,
}: {
  copies: GradedExamCopySample[];
  initialBrowse?: CopyBrowse;
  onOpen: (copyId: string, browse: CopyBrowse) => void;
  onAdd: () => void;
}) {
  const byAge = useByAge();
  const { maxChoices } = useAgeUi();
  const [browse, setBrowse] = useState(initialBrowse ?? { query: '', showAll: false });
  const firstRevealed = useRef<string | null>(null);
  const sorted = useMemo(
    () => [...copies].sort((a, b) => b.examDateIso.localeCompare(a.examDateIso)),
    [copies]
  );
  const numbers = useMemo(() => duplicateCopyNumbers(sorted, copy =>
    JSON.stringify([shortCopyTitle(copy.examTitleFr), copy.subject, copyDate(copy.examDateIso)])
  ), [sorted]);
  const searchable = sorted.length > maxChoices;
  const matches = filterCopies(sorted, searchable ? browse.query : '');
  const visible = browse.showAll || (searchable && browse.query.trim()) ? matches : matches.slice(0, maxChoices);
  const hidden = matches.length - visible.length;
  useEffect(() => {
    if (firstRevealed.current) {
      document.getElementById(`ouvrir-copie-${firstRevealed.current}`)?.focus();
      firstRevealed.current = null;
    }
  }, [browse.showAll]);

  const intro = byAge({
    explorateur: 'Tu as récupéré une copie ? La note ne dit pas tout ! On sépare ce que tu savais, les petits pièges et le manque de temps.',
    aventurier: 'Tu as récupéré une copie ? La note ne montre qu’une partie de l’histoire. Regardons d’abord ce que tu avais compris.',
    pilote: 'Une copie corrigée ? Séparons les points acquis, les pièges de consigne et le manque de temps.',
  });

  const guidance = <CompanionSays mood="soutien" text={intro}>{intro}</CompanionSays>;
  return (
    <div className="space-y-6">
      {!searchable && sorted.length > 0 && guidance}

      <section aria-labelledby="copies-titre" className="space-y-4">
        {sorted.length === 0 ? (
          <FirstStep scene="copie" actions={
            <Button variant="primary" size="lg" icon={<Plus />} onClick={onAdd}>Ajouter une copie</Button>
          }>
            <div>
              <h2 tabIndex={-1} id="copies-titre">Ta première copie</h2>
            </div>
            <p className="reading text-ink-soft">Prends ta copie corrigée. Choisis la matière et écris ta note sur 20. Tu verras les points gagnés et ce qui reste à revoir.</p>
          </FirstStep>
        ) : (
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="space-y-1">
              <Eyebrow>Mes copies</Eyebrow>
              <h2 tabIndex={-1} id="copies-titre" className="text-[1.5rem] text-ink">Laquelle on regarde ?</h2>
            </div>
            <Button variant="secondary" size="md" icon={<Plus />} onClick={onAdd}>
              Ajouter une copie
            </Button>
          </div>
        )}

        {searchable && <CopySearch query={browse.query} onChange={query => setBrowse({ ...browse, query })} count={matches.length} />}

        {visible.length > 0 && (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {visible.map((copy, index) => (
              <CopyCard key={copy.id} copy={copy} number={numbers.get(copy.id)} featured={index === 0} onOpen={() => onOpen(copy.id, browse)} />
            ))}
          </div>
        )}

        {hidden > 0 ? (
          <Button variant="ghost" size="sm" onClick={() => {
            firstRevealed.current = matches[visible.length].id;
            setBrowse({ ...browse, showAll: true });
          }}>
            Voir {hidden} autre{hidden > 1 ? 's' : ''} copie{hidden > 1 ? 's' : ''}
          </Button>
        ) : null}
      </section>

      <KeptTipsList />
    </div>
  );
}
