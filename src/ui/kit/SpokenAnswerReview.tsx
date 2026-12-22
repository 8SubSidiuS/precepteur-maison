'use client';

import { Check, Mic, PencilLine, Undo2 } from 'lucide-react';
import { useState } from 'react';
import { flushSync } from 'react-dom';
import { Button } from './Button';
import { Sheet } from './Controls';

/** Le micro est fermé. Seule la validation explicite de ces mots déclenche la correction. */
export function SpokenAnswerReview({ text, editable = false, onClose, onRetry, onConfirm }: {
  text: string;
  /** Seulement quand l'exercice accepte aussi une réponse écrite libre. */
  editable?: boolean;
  onClose: () => void;
  onRetry: () => void;
  onConfirm: (text: string) => void;
}) {
  const [draft, setDraft] = useState<string>();
  const answer = (draft ?? text).trim();
  const retry = () => {
    onClose();
    onRetry();
  };
  const confirm = () => {
    if (!answer) return;
    // Rendre la page active avant que la correction y place le focus et ajuste le défilement.
    flushSync(onClose);
    onConfirm(answer);
  };

  return (
    <Sheet open title="Est-ce bien ce que tu as dit ?" onClose={onClose} footer={
      <div className="flex flex-wrap items-center justify-end gap-2">
        <Button size="sm" variant="ghost" onClick={onClose}>Annuler</Button>
        <Button variant="primary" icon={<Check />} aria-label="Valider ma réponse" onClick={confirm} disabled={!answer}>
          Valider<span className="max-sm:sr-only"> ma réponse</span>
        </Button>
      </div>
    }>
      <div className="space-y-3">
        {draft === undefined ? (
          <div className="space-y-1 rounded-btn border border-line bg-raised px-4 py-3">
            <p className="text-[0.94rem] font-medium text-ink-soft">J’ai entendu</p>
            <p className="reading whitespace-pre-wrap text-[1.15rem] font-semibold text-ink [overflow-wrap:anywhere]">{text}</p>
          </div>
        ) : (
          <label className="block font-semibold">Ta réponse
            <textarea autoFocus value={draft} rows={4} onChange={event => setDraft(event.target.value)}
              onKeyDown={event => { if (event.key === 'Enter') event.stopPropagation(); }}
              className="mt-2 block w-full resize-y rounded-btn border-2 border-line bg-raised p-3 font-normal text-ink focus:border-accent" />
          </label>
        )}
        <div className="flex flex-wrap gap-2">
          {editable && (draft === undefined
            ? <Button size="sm" className="grow" icon={<PencilLine />} onClick={() => setDraft(text)}>Modifier le texte</Button>
            : <Button size="sm" className="grow" icon={<Undo2 />} onClick={() => setDraft(undefined)}>Rétablir la dictée</Button>)}
          <Button size="sm" className="grow" icon={<Mic />} onClick={retry}>Réenregistrer</Button>
        </div>
      </div>
    </Sheet>
  );
}
