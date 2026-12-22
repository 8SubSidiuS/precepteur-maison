'use client';

import { ArrowLeft, ArrowRight, Check, Lightbulb, RotateCcw } from 'lucide-react';
import { useLayoutEffect, useRef, useState } from 'react';
import { revealExcerpt } from '@/ui/reading/useExcerptPanel';
import type { Challenge, Comparison } from '@/shared/agent/demonstration';
import { looksEnglish } from '@/shared/agent/reading-voice';
import { cn } from '@/ui/cn';
import { Button, ReadAloudButton } from '@/ui/kit';

type Attempt = { picked?: string; hint?: boolean; shown?: boolean };
type Situation = Comparison['items'][number];

export function ExampleText({
  item,
  highlight = true,
}: {
  item: Pick<Situation, 'text' | 'focus'>;
  highlight?: boolean;
}) {
  const cue = highlight && item.focus;
  const start = cue ? item.text.indexOf(cue) : -1;
  const quote = item.text.lastIndexOf('«', start);
  const end = item.text.indexOf('»', start);
  const english = quote >= 0 && end > start && looksEnglish(item.text.slice(quote + 1, end));
  return (
    <span lang={looksEnglish(item.text) ? 'en' : undefined}>
      {cue && start >= 0 ? (
        <>
          {item.text.slice(0, start)}
          <mark
            lang={english ? 'en' : undefined}
            className="rounded-sm bg-kelp-soft font-bold text-ink underline decoration-2 underline-offset-4"
          >
            {cue}
          </mark>
          {item.text.slice(start + cue.length)}
        </>
      ) : (
        item.text
      )}
    </span>
  );
}

// Deux exemplaires du même rectangle, sans mesure inventée. Le tracé ou
// le quadrillage suffit à faire la différence, même sans les couleurs.
function RectangleCue({ area }: { area: boolean }) {
  return (
    <svg
      viewBox="0 0 160 84"
      className="mx-auto my-2 block w-full max-w-[8rem] @min-[20rem]:max-w-[10rem] rounded-btn bg-[#edf6f1]"
      role="img"
      aria-label={
        area
          ? 'Les carreaux couvrent tout l’intérieur du rectangle.'
          : 'Un trait épais suit les quatre côtés du rectangle.'
      }
    >
      <rect
        x={20}
        y={12}
        width={120}
        height={60}
        rx={1}
        stroke={area ? '#915214' : '#106756'}
        strokeWidth={area ? 2 : 6}
        fill={area ? '#f7be69' : 'none'}
      />
      {area && (
        <path
          d="M40 13v58M60 13v58M80 13v58M100 13v58M120 13v58M21 32h118M21 52h118"
          stroke="#915214"
          strokeWidth="1.5"
        />
      )}
    </svg>
  );
}

// Rien n'est ajouté au résultat de l'activité. Le choix reste modifiable et
// le composant est démonté dès la fermeture ou au changement d'exemple.
export function Distinguish({
  items,
  challenge,
  spoken,
}: {
  items: Situation[];
  challenge: Challenge;
  spoken: boolean;
}) {
  // L'aller-retour vers les modèles laisse intact le choix en cours.
  const [pair, updatePair] = useState<Attempt>({});
  const [trial, updateTrial] = useState<Attempt>();
  const [trying, tryNext] = useState(false);
  const next = trying ? challenge.next_case : undefined;
  const { picked, hint = false, shown = false } = (next ? trial : pair) ?? {};
  const update = next ? updateTrial : updatePair;
  const heading = useRef<HTMLParagraphElement>(null);
  const result = useRef<HTMLParagraphElement>(null);
  const interacted = useRef(false);
  const panel = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!interacted.current) return;
    if (trying && !shown && panel.current) {
      // Garder le texte et les choix ensemble, même dans une zone défilante.
      heading.current?.focus({ preventScroll: true });
      revealExcerpt(panel.current);
    } else {
      (shown ? result : heading).current?.focus();
    }
  }, [shown, trying]);
  const { question, answer } = next ?? challenge;
  const { rectangle } = challenge;
  const correct = items.find((i) => i.label === answer);
  if (!correct?.focus) return null;
  // La voix commence par le cas qui répond à la question. Elle ne reçoit
  // que des extraits scolaires, quel que soit le choix de l'enfant.
  const explained = [correct, ...items.filter((i) => i !== correct)];
  const back = next && (
    <Button size="sm" variant="ghost" icon={<ArrowLeft aria-hidden />} onClick={() => tryNext(false)}>
      Revoir les deux exemples
    </Button>
  );
  return (
    <div
      ref={panel}
      className="@container scroll-mt-2 space-y-3 [overflow-wrap:anywhere]"
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.stopPropagation();
      }}
    >
      <p ref={heading} tabIndex={-1} className="reading scroll-mt-24 font-semibold outline-none">
        {question}
      </p>
      {next && (
        <p className="reading rounded-btn bg-surface px-3 py-2">
          <ExampleText item={next} highlight={shown || hint} />
        </p>
      )}
      {!shown ? (
        <>
          <div
            role="group"
            aria-label={next ? 'Choisis ta réponse' : 'Choisis une situation'}
            className="grid gap-2 @min-[26rem]:grid-cols-2"
          >
            {items.map((item) => (
              <button
                type="button"
                key={item.label}
                aria-pressed={picked === item.label}
                className="tap reading block min-h-11 rounded-btn border-2 border-line bg-surface p-2 @min-[20rem]:p-3 text-start hover:border-accent aria-pressed:border-accent aria-pressed:bg-accent-soft"
                onClick={() => update({ hint, picked: picked === item.label ? undefined : item.label })}
              >
                <span
                  aria-hidden
                  className="me-2 inline-flex size-[1em] items-center justify-center rounded-full border-2 border-current align-[-0.1em]"
                >
                  {picked === item.label && <span className="size-2.5 rounded-full bg-current" />}
                </span>
                {next ? item.label : <ExampleText item={item} highlight={hint} />}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            {hint && (
              <p role="status" className="sr-only">
                {next ? 'Indice souligné' : 'Indices soulignés'}
                {(next ? [next] : items).map((item) => (
                  <span key={item.text} lang={looksEnglish(item.text) ? 'en' : undefined}>
                    {' '}
                    · {item.focus}
                  </span>
                ))}
              </p>
            )}
            <Button
              size="sm"
              variant={picked ? 'primary' : 'secondary'}
              onClick={() => {
                interacted.current = true;
                update({ picked, hint, shown: true });
              }}
            >
              {picked ? 'Vérifier mon choix' : next ? 'Voir l’explication' : 'Voir la différence'}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              aria-pressed={hint}
              icon={<Lightbulb aria-hidden />}
              onClick={() => update({ picked, hint: !hint })}
            >
              {next
                ? hint
                  ? 'Cacher l’indice'
                  : 'Souligner l’indice'
                : hint
                  ? 'Cacher les indices'
                  : 'Souligner les indices'}
            </Button>
            {spoken && (
              <ReadAloudButton
                text={
                  next
                    ? [question, next.text, ...items.map((i) => i.label)]
                    : [question, ...items.map((i) => i.text)]
                }
                about={next ? 'le nouvel exemple et les choix' : 'la question et les deux situations'}
              />
            )}
            {back}
          </div>
        </>
      ) : (
        <>
          <p tabIndex={-1} ref={result} className="reading scroll-mt-24 font-semibold text-kelp outline-none">
            {picked === answer ? 'Tu as trouvé ! ' : ''}
            {next ? (
              <span className="block text-lg">{answer}</span>
            ) : (
              <>
                L’indice, c’est «{' '}
                <span lang={looksEnglish(correct.text) ? 'en' : undefined}>{correct.focus}</span> ».
              </>
            )}
          </p>
          {next ? (
            <div className="space-y-2 border-s-4 border-kelp ps-3">
              {rectangle && <RectangleCue area={answer === rectangle.area} />}
              <p className="reading">{next.result}</p>
            </div>
          ) : (
            <div className="grid gap-2 @min-[26rem]:grid-cols-2">
              {items.map((item) => (
                <div
                  key={item.label}
                  className={cn(
                    'min-w-0 space-y-2 rounded-btn border-2 bg-surface p-2 @min-[20rem]:p-3 @min-[26rem]:row-span-3 @min-[26rem]:grid @min-[26rem]:grid-rows-subgrid @min-[26rem]:space-y-0',
                    item === correct ? 'border-kelp' : 'border-line'
                  )}
                >
                  <div className="flex items-center gap-2 font-semibold">
                    {item === correct && (
                      <Check className="size-5 shrink-0 text-kelp" strokeWidth={3} aria-hidden />
                    )}
                    {item.label}
                  </div>
                  <p className="reading">
                    <ExampleText item={item} />
                  </p>
                  <div>
                    {rectangle && <RectangleCue area={item.label === rectangle.area} />}
                    <p className="reading">{item.result}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            {!next && challenge.next_case && (
              <Button
                variant="secondary"
                size="sm"
                iconRight={<ArrowRight aria-hidden />}
                onClick={() => tryNext(true)}
              >
                {trial?.shown
                  ? 'Revoir le dernier exemple'
                  : trial
                    ? 'Reprendre mon essai'
                    : 'Essayer un autre exemple'}
              </Button>
            )}
            {spoken && (
              <ReadAloudButton
                text={
                  next
                    ? [question, next.text, answer, next.result]
                    : [question, ...explained.flatMap((i) => [i.text, i.label, i.result])]
                }
                about={next ? 'l’explication du nouvel exemple' : 'la différence entre les deux situations'}
              />
            )}
            <Button
              size="sm"
              variant="ghost"
              icon={<RotateCcw aria-hidden />}
              onClick={() => {
                update({});
                if (!next) updateTrial(undefined);
              }}
            >
              Réessayer
            </Button>
            {back}
          </div>
        </>
      )}
    </div>
  );
}
