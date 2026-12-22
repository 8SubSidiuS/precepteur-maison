'use client';

import { useState } from 'react';
import { Button, ReadAloudButton } from '@/ui/kit';
import { ReadingPassage } from '@/ui/reading/ReadingPassage';
import type { Discovery } from '@/shared/agent/discovery';

type Idea = Pick<Discovery, 'application' | 'application_example'>;

// Rien à envoyer ni à noter. L’exemple ne fait pas partie de la lecture de la consigne.
export function ApplyIdea({ item, spoken = true }: { item: Idea; spoken?: boolean }) {
  const { application: prompt, application_example: example } = item;
  const [open, setOpen] = useState(false);
  const [shown, show] = useState(false);
  if (!prompt) return null;
  return (
    <details
      className="space-y-2 [overflow-wrap:anywhere]"
      onToggle={(event) => {
        setOpen(event.currentTarget.open);
        if (!event.currentTarget.open) show(false);
      }}
    >
      <summary className="tap min-h-11 cursor-pointer py-2 font-semibold text-accent-deep dark:text-ink">
        {example ? 'Avec tes mots, si tu veux' : 'À essayer si tu veux'}
      </summary>
      {open && (
        <>
          <p className="reading">
            <ReadingPassage follow={spoken} text={prompt} label="À essayer" />
          </p>
          {example && <p className="text-sm text-ink-soft">Tu peux répondre dans ta tête.</p>}
          <div className="flex flex-wrap gap-2">
            {spoken && <ReadAloudButton text={prompt} about="l’idée à essayer" />}
            {example && (
              <Button size="sm" variant="secondary" aria-expanded={shown} onClick={() => show(!shown)}>
                {shown ? 'Cacher l’exemple' : 'Voir un exemple de réponse'}
              </Button>
            )}
          </div>
          {shown && example && (
            <div role="status" className="space-y-2 rounded-btn bg-surface p-3">
              <p className="reading">{example}</p>
              {spoken && <ReadAloudButton text={example} about="l’exemple de réponse" />}
            </div>
          )}
        </>
      )}
    </details>
  );
}

export function ReviewIdea({ item }: { item: Idea }) {
  if (!item.application) return null;
  return (
    <>
      <p>{item.application}</p>
      {item.application_example && <p>Exemple, montré si l’enfant le demande · {item.application_example}</p>}
    </>
  );
}
