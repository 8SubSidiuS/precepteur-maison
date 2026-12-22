'use client';

import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { Button, Sheet } from '@/ui/kit';

/** Un seul contrôle à la fois. Fermer met en pause, sans cocher l’étape.
 * Chaque activité gère la reprise de ses choix et de son avancement. */
export function RevisionSheet({ title, open, onPause, screen, failed, children }: {
  title: string;
  open: boolean;
  onPause: () => void;
  screen: string;
  failed: boolean;
  children: ReactNode;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const previous = useRef(screen);
  useLayoutEffect(() => {
    const changed = previous.current !== screen;
    previous.current = screen;
    if (!open || !changed || !panel.current) return;
    // Un indice ou une sélection ne doit pas déplacer l’exercice. À la question
    // suivante ou à la correction, repartir du début dans la feuille seulement.
    for (const selector of ['.sheet-content', '.sheet-frame']) {
      const area = panel.current.closest(selector);
      if (area) area.scrollTop = 0;
    }
    panel.current.focus({ preventScroll: true });
  }, [screen, open]);

  return <Sheet instantOpen title={title} open={open} onClose={onPause} size="lg">
    <div data-revision-sheet="" ref={panel} tabIndex={-1} className="space-y-3 outline-none [overflow-wrap:anywhere]">
      {children}
      {failed && <p role="alert">La révision n’est pas enregistrée. Réessaie avant de quitter.</p>}
      <Button variant="ghost" size="sm" onClick={onPause}>Faire une pause</Button>
    </div>
  </Sheet>;
}
