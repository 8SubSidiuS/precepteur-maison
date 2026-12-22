'use client';

import { useEffect, useRef, useState } from 'react';
import { Button, ReadAloudButton } from '@/ui/kit';
import type { RevisitSituation } from '@/shared/agent/discovery';

// Ne montrer que le contenu scolaire. Les choix de l’enfant restent hors de la comparaison et de la voix.
export function CompareAttempts({
  previous,
  current,
  link,
  acrossDays = false,
  archived = false,
}: {
  previous: RevisitSituation;
  current: RevisitSituation;
  link: string;
  acrossDays?: boolean;
  archived?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [showLink, setShowLink] = useState(false);
  const visible = !acrossDays || showLink;
  const method = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (showLink) method.current?.scrollIntoView?.({ block: 'nearest' });
  }, [showLink]);
  const labels = [
    acrossDays || archived ? 'Un exemple déjà vu' : 'La dernière fois',
    archived ? 'Cet exemple' : 'Aujourd’hui',
  ];
  return (
    <details
      className="rounded-btn bg-surface px-2 open:pb-3 sm:px-3 [overflow-wrap:anywhere]"
      onToggle={(event) => {
        setOpen(event.currentTarget.open);
        if (!event.currentTarget.open) setShowLink(false);
      }}
    >
      <summary className="tap min-h-11 cursor-pointer py-2 font-semibold text-accent-deep dark:text-ink">
        {acrossDays ? 'Retrouver le point commun' : 'Comparer les deux exemples'}
      </summary>
      {open && (
        <div className="@container space-y-3 pt-2">
          <p className="reading border-kelp font-semibold @min-[16rem]:border-s-4 @min-[16rem]:ps-3">
            {acrossDays ? 'Quelle idée te sert dans les deux cas ?' : link}
          </p>
          <dl className="grid gap-x-5 gap-y-2 @min-[26rem]:grid-cols-2">
            {[previous, current].map((item, index) => (
              <div
                key={item.question}
                className="grid min-w-0 gap-1 border-t border-line pt-2 @min-[26rem]:row-span-4 @min-[26rem]:grid-rows-subgrid"
              >
                <dt className="text-sm font-bold text-accent-deep dark:text-ink-soft">{labels[index]}</dt>
                <dd className="reading">{item.question}</dd>
                <dd className="reading font-semibold">{item.answer}</dd>
                {!acrossDays && <dd className="reading">{item.explanation}</dd>}
              </div>
            ))}
          </dl>
          {acrossDays && (
            <>
              <Button
                size="sm"
                variant="secondary"
                aria-expanded={showLink}
                onClick={() => setShowLink(!showLink)}
              >
                {showLink ? 'Cacher le point commun' : 'Voir le point commun'}
              </Button>
              {showLink && (
                <p
                  ref={method}
                  role="status"
                  className="reading scroll-mb-4 rounded-btn bg-kelp-soft p-3 font-semibold"
                >
                  {link}
                </p>
              )}
            </>
          )}
          <ReadAloudButton
            key={String(visible)}
            text={[
              ...[previous, current].flatMap((q) =>
                acrossDays ? [q.question, q.answer] : [q.question, q.answer, q.explanation]
              ),
              ...(visible ? [link] : []),
            ]}
            about="les deux exemples"
          />
        </div>
      )}
    </details>
  );
}
