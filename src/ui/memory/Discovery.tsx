'use client';

import { useLayoutEffect, useRef, useState } from 'react';
import { ApplyIdea, ReviewIdea } from './ApplyIdea';
import { RecallHint, RecallQuestion } from './RecallHint';
import { DemonstrationPanel } from './Demonstration';
import { Lightbulb, Compass } from 'lucide-react';
import type { Discovery, Revisits, RevisitSituation } from '@/shared/agent/discovery';
import { recallDays } from '@/shared/agent/discovery';
import { Button, ReadAloudButton } from '@/ui/kit';
import { plural } from '@/ui/mission-end/text';
import { ReadingPassage } from '@/ui/reading/ReadingPassage';

// L'hypothèse n'est ni une réponse au devoir ni une observation de maîtrise.
// On ne l'écrit jamais dans le profil, le carnet, la voix ou une requête IA.
export function DiscoveryPrompt({
  item,
  onReveal,
  revealed,
  spoken = true,
}: {
  item: Discovery;
  onReveal?: () => void;
  revealed?: boolean;
  spoken?: boolean;
}) {
  const [picked, setPicked] = useState<string>();
  const [shown, show] = useState(false);
  const open = revealed ?? shown;
  const result = useRef<HTMLDivElement>(null);

  function discover() {
    show(true);
    onReveal?.();
  }

  // Donner le focus dès l’affichage. Une animation différée pourrait le
  // reprendre à l'enfant qui vient déjà de passer à la comparaison.
  useLayoutEffect(() => {
    if (shown && open) result.current?.focus({ preventScroll: true });
  }, [shown, open]);

  // Reprendre à la lecture quand l’enfant a choisi de passer ou revient sur l'escale.
  const resume = revealed && !shown;
  const explanation = (
    <div ref={result} tabIndex={-1} className="space-y-2 outline-none">
      <div className="flex flex-wrap items-center justify-between gap-2 font-semibold text-kelp">
        <span className="flex items-center gap-2">
          <Lightbulb aria-hidden className="size-5" />
          {picked === item.answer ? 'Tu avais vu juste !' : 'Ce qu’on découvre'}
        </span>
        {spoken && (
          <ReadAloudButton
            text={[item.answer, item.explanation, item.usefulness]}
            autoRead={!!onReveal && shown}
            about="la réponse et son explication"
          />
        )}
      </div>
      {(resume || !picked || /^(oui|non|vrai|faux)$/iu.test(item.answer)) && (
        <p className="text-sm text-ink-soft">{item.question}</p>
      )}
      <p className="reading font-semibold">{item.answer}</p>
      <p className="reading">
        <ReadingPassage follow={spoken} text={item.explanation} label="Ce qu’on découvre" />
      </p>
      <DemonstrationPanel model={item.demonstration} spoken={spoken} />
      <Application item={item} spoken={spoken} grouped />
    </div>
  );

  return (
    <section aria-label="À ton avis" className="space-y-3 [overflow-wrap:anywhere]" data-discovery="">
      {resume ? (
        <details className="print:hidden">
          <summary className="tap min-h-11 cursor-pointer py-2 font-semibold text-accent-deep dark:text-ink">
            Revoir la question de départ
          </summary>
          {explanation}
        </details>
      ) : open ? (
        explanation
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="flex items-center gap-2 font-semibold text-accent-deep dark:text-ink">
              <Compass aria-hidden className="size-5" />À ton avis ?
            </span>
            {spoken && (
              <ReadAloudButton
                text={[item.question, ...item.guesses]}
                autoRead={!!onReveal}
                about="la question et les choix"
              />
            )}
          </div>
          <p className="reading text-[1.13rem] font-semibold leading-snug">
            <ReadingPassage follow={spoken} text={item.question} label="À ton avis" />
          </p>
          <p className="text-sm text-ink-soft">Tu peux te tromper ou passer. Pas de note.</p>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Ton idée">
            {item.guesses.map((g) => (
              <button
                type="button"
                className="tap min-h-11 max-w-full rounded-btn border-2 border-line bg-surface px-3 py-2 text-start font-semibold text-ink hover:border-accent aria-pressed:border-accent aria-pressed:bg-accent-soft"
                key={g}
                aria-pressed={g === picked}
                onClick={() => setPicked(g)}
              >
                {g}
              </button>
            ))}
          </div>
          <Button onClick={discover} variant={picked ? 'primary' : 'secondary'}>
            {picked ? 'Vérifier mon idée' : 'Voir l’explication'}
          </Button>
        </>
      )}
    </section>
  );
}

export function Application({
  item,
  spoken = true,
  grouped = false,
}: {
  item: Discovery;
  spoken?: boolean;
  grouped?: boolean;
}) {
  return (
    <div className="space-y-1 border-s-4 border-kelp ps-3">
      <p className="reading">
        <ReadingPassage follow={spoken} text={item.usefulness} label="À quoi ça sert" />
      </p>
      {spoken && !grouped && <ReadAloudButton text={item.usefulness} about="l’utilité" />}
      {!grouped && <DemonstrationPanel model={item.demonstration} spoken={spoken} />}
      <ApplyIdea
        key={JSON.stringify([item.application, item.application_example])}
        item={item}
        spoken={spoken}
      />
    </div>
  );
}

export function DiscoveryExtra({ item, spoken = true }: { item: Discovery; spoken?: boolean }) {
  return (
    <details className="print:hidden">
      <summary className="tap min-h-11 cursor-pointer py-2 font-semibold text-accent-deep dark:text-ink">
        Une question pour commencer
      </summary>
      <DiscoveryPrompt key={JSON.stringify(item)} item={item} spoken={spoken} />
    </details>
  );
}

function ReviewSituation({ q }: { q: RevisitSituation }) {
  const [preview, showPreview] = useState(false);
  return (
    <>
      <p>
        {q.answer} · {q.explanation}
      </p>
      {q.hint && <p>Indice facultatif · {q.hint}</p>}
      {q.hint_focus && (
        <details
          className="rounded-btn bg-hint-soft px-3 open:pb-3"
          onToggle={(e) => showPreview(e.currentTarget.open)}
        >
          <summary className="tap cursor-pointer py-2 font-semibold">Voir l’indice dans la question</summary>
          {preview && (
            <>
              <p className="reading mb-2">
                <RecallQuestion question={q.question} clue={q} />
              </p>
              <RecallHint card={q} spoken={false} />
            </>
          )}
        </details>
      )}
      <DemonstrationPanel model={q.demonstration} spoken={false} />
      <ReviewIdea item={q} />
      {q.distractors.map((o) => (
        <p key={o.answer}>
          {o.answer} → {o.feedback}
        </p>
      ))}
    </>
  );
}

export function DiscoveryReview({ discovery: d, revisits }: { discovery?: Discovery; revisits?: Revisits }) {
  if (!d && !revisits) return null;
  return (
    <details className="space-y-2 rounded-btn bg-surface p-3 [overflow-wrap:anywhere]">
      <summary className="tap cursor-pointer font-semibold">
        Vérifier {d && 'la découverte'}
        {d && revisits && ' et '}
        {revisits && 'les trois questions de révision'}
      </summary>
      {d && (
        <>
          <p>
            <strong>Avant l’activité, sans note</strong> · {d.question}
          </p>
          <p>{d.guesses.join(' / ')}</p>
          <p>
            <strong>{d.answer}</strong> · {d.explanation}
          </p>
          <p>{d.usefulness}</p>
          <DemonstrationPanel model={d.demonstration} spoken={false} />
          <ReviewIdea item={d} />
          <p className="text-sm text-ink-soft">
            Vérifiez que l’exemple laisse l’enfant chercher la réponse à l’exercice.
          </p>
        </>
      )}
      {revisits?.map((q, i) => (
        <div key={q.question} className="border-t border-line pt-2">
          <p>
            <strong>{plural(recallDays[i], 'jour')} après</strong> · {q.question}
          </p>
          <ReviewSituation q={q} />
          {q.bridge && <p className="font-semibold">Lien avec la question d’avant · {q.bridge}</p>}
          {q.retry && (
            <details className="mt-1 border-s-2 border-line ps-3">
              <summary className="tap cursor-pointer py-2 font-semibold">
                {plural(recallDays[i], 'jour')} après, si l’enfant s’est trompé ou a pris une aide
              </summary>
              <p>{q.retry.question}</p>
              <ReviewSituation q={q.retry} />
              <p className="font-semibold">Point commun · {q.retry.link}</p>
            </details>
          )}
        </div>
      ))}
    </details>
  );
}
