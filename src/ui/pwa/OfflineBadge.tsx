'use client';

import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from './usePwa';

/**
 * Repère discret, côté enfant, quand le réseau est coupé : rassurant (tout est gardé ici), jamais
 * alarmant. Rien ne s'affiche tant que le réseau est là. Pas d'animation, pas de son, aucune
 * action demandée ; la zone `role="status"` est annoncée sans prendre le focus.
 *
 * Il flotte au bas de l'écran, au-dessus de la barre de navigation : posé dans le flux de la page, il la poussait de 35 px vers le bas
 * à la coupure du réseau, sous le doigt de l'enfant. Sans clic possible (`pointer-events-none`) : il ne cache aucun bouton.
 */
export function OfflineBadge() {
  const online = useOnlineStatus();
  return (
    <div role="status" aria-live="polite">
      {online ? null : (
        <p
          data-barre="bas"
          className="pointer-events-none fixed bottom-[calc(var(--chrome-bottom,0px)+0.5rem)] left-1/2 z-20 inline-flex max-w-[calc(100vw-1.5rem)] -translate-x-1/2 items-center gap-2 rounded-chip border border-line bg-surface px-3 py-1.5 text-[0.85rem] font-medium text-ink-soft shadow-lift"
        >
          <WifiOff aria-hidden="true" className="size-4 shrink-0" />
          Pas de réseau : tout est gardé ici
        </p>
      )}
    </div>
  );
}
