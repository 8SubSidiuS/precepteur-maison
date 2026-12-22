'use client';

import { Trash2 } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useRestoreFocus } from '@/ui/lib/focusSafety';
import { Button } from '@/ui/kit';

/**
 * Un bouton « Retirer … » qui demande confirmation avant de retirer quoi que ce soit (une copie corrigée, un contrôle annoncé, un devoir
 * commencé). La question remplace le bouton ; en se refermant (« Garder »), elle lui rend le focus ; le focus arrive sur le choix sans
 * risque. Après « Oui », l'élément disparaît : c'est à l'écran qui l'affiche d'annoncer qu'il est retiré.
 */
export function ConfirmRemove({
  label,
  ariaLabel,
  question,
  confirmLabel,
  keepLabel,
  groupLabel,
  onConfirm,
}: {
  /** Le texte visible du bouton (« Retirer cette copie »). */
  label: string;
  /** Son nom accessible : il commence par le texte visible et dit quel élément (deux copies, deux contrôles). */
  ariaLabel: string;
  /** La question : ce qui est retiré et ce qui est perdu, en clair. */
  question: ReactNode;
  confirmLabel: string;
  keepLabel: string;
  /** Le nom de la question pour un lecteur d'écran. */
  groupLabel: string;
  onConfirm: () => void;
}) {
  const [asking, setAsking] = useState(false);
  const ask = useRef<HTMLButtonElement>(null);
  useRestoreFocus(asking, ask);

  if (!asking) {
    return (
      <Button ref={ask} variant="ghost" size="sm" icon={<Trash2 />} aria-label={ariaLabel} className="max-w-full" onClick={() => setAsking(true)}>
        {label}
      </Button>
    );
  }

  return (
    <div role="group" aria-label={groupLabel} className="w-full space-y-2.5 rounded-btn border border-line bg-bg-deep/50 p-3">
      <p className="text-[0.9rem] text-ink">{question}</p>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="quiet-danger"
          size="sm"
          onClick={() => {
            setAsking(false);
            onConfirm();
          }}
        >
          {confirmLabel}
        </Button>
        {/* La question remplace le bouton activé : le focus y va, sur le choix sans risque (sinon il tombait sur la page). */}
        <Button variant="ghost" size="sm" autoFocus onClick={() => setAsking(false)}>
          {keepLabel}
        </Button>
      </div>
    </div>
  );
}

/**
 * « La copie « … » est retirée. » : le message qui suit un retrait. L'élément retiré (et le bouton qui l'a retiré) a disparu : le focus
 * vient ici, sur un message que la page désigne, au lieu de tomber sur la page. À monter avec une clé qui change à chaque retrait.
 */
export function RemovalNote({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.focus();
  }, []);
  return (
    <div
      ref={ref}
      tabIndex={-1}
      role="status"
      aria-live="polite"
      className="scroll-mt-24 rounded-btn border border-line bg-bg-deep/50 px-4 py-2.5 text-[0.95rem] text-ink outline-none"
    >
      {children}
    </div>
  );
}
