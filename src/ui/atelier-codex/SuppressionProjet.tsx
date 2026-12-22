'use client';

import { useId, useLayoutEffect, useRef, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { Button } from '@/ui/kit';
import type { ProjetCodex } from './stockage';

interface SuppressionProjetProps {
  projet: ProjetCodex;
  supprimerProjet: (projetConfirme: ProjetCodex) => void;
}

export function SuppressionProjet({ projet, supprimerProjet }: SuppressionProjetProps) {
  const [confirmation, setConfirmation] = useState<ProjetCodex | null>(null);
  const dialogue = useRef<HTMLDialogElement>(null);
  const declencheur = useRef<HTMLButtonElement>(null);
  const annuler = useRef<HTMLButtonElement>(null);
  const titreId = useId();
  const descriptionId = useId();

  useLayoutEffect(() => {
    if (!confirmation) return;
    dialogue.current?.showModal();
    annuler.current?.focus();
  }, [confirmation]);

  function fermer() {
    const modal = dialogue.current;
    // La fermeture native est immédiate, même si le rendu React n’a pas encore retiré le bouton.
    if (!modal?.open) return false;
    modal.close();
    setConfirmation(null);
    declencheur.current?.focus();
    return true;
  }

  return (
    <>
      <Button ref={declencheur} size="sm" variant="ghost" icon={<Trash2 />} aria-haspopup="dialog"
        onClick={() => { if (!dialogue.current?.open) setConfirmation({ ...projet }); }}>
        Supprimer ce projet
      </Button>
      <dialog ref={dialogue} aria-labelledby={titreId} aria-describedby={descriptionId}
        className="m-auto w-[calc(100%-2rem)] max-w-md rounded-card border-2 border-line bg-surface p-4 text-ink shadow-lg backdrop:bg-ink/50 sm:p-6"
        onCancel={(event) => { event.preventDefault(); fermer(); }}>
        {confirmation && (
          <div className="space-y-3">
            <h2 id={titreId} className="text-xl font-semibold">Supprimer ce projet ?</h2>
            <p id={descriptionId} className="reading [overflow-wrap:anywhere]">
              Le projet « {confirmation.titre.trim() || 'Sans titre'} » sera supprimé définitivement.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button ref={annuler} variant="secondary" onClick={fermer}>Annuler</Button>
              <Button variant="secondary" onClick={() => {
                if (fermer()) supprimerProjet(confirmation);
              }}>Supprimer définitivement</Button>
            </div>
          </div>
        )}
      </dialog>
    </>
  );
}
