'use client';

import type { ReactNode } from 'react';
import { useDojoAttempts } from './attempts';

/**
 * Les compétences du niveau 4 se gagnent dans la boîte à outils : leur lien mène droit à l'outil, sans passer par le
 * lecteur du Dojo, qui note d'ordinaire « ouverte » à son arrivée. C'est donc le clic (ou Entrée) sur le lien qui la
 * note ici, pour que la carte dise « Continuer » et non « Commencer » une fois l'outil ouvert.
 * `display: contents` : l'enveloppe n'a aucun effet sur la mise en page.
 */
export function TracksAttempt({ skillId, children }: { skillId: string; children: ReactNode }) {
  const markAttempted = useDojoAttempts((s) => s.markAttempted);
  return (
    <span className="contents" onClick={() => markAttempted(skillId)}>
      {children}
    </span>
  );
}
