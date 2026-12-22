'use client';

/**
 * « Réessayer » d'une lecture du serveur (liste famille, appareils, destinataires, contenu du coffre). Quand la lecture réussit, l'écran change et
 * ce bouton disparaît ; s'il est encore là une fois l'essai fini, l'essai a échoué, et il le dit (sans cela, « Réessayer » ne changeait rien à
 * l'écran face à un serveur muet, et rien n'indiquait que le clic avait eu lieu).
 */

import { useEffect, useRef, useState } from 'react';
import { BusyButton } from '@/ui/lib/BusyButton';
import { useLiveMessage } from './blocks';

export function RetryButton({
  label,
  onRetry,
  variant = 'ghost',
}: {
  /** Nom accessible : « Réessayer : » et ce que le bouton relance. */
  label: string;
  onRetry: () => unknown;
  variant?: 'ghost' | 'secondary';
}) {
  const [busy, setBusy] = useState(false);
  const note = useLiveMessage();
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  return (
    <>
      <BusyButton
        size="sm"
        variant={variant}
        aria-label={label}
        busy={busy}
        onClick={async () => {
          setBusy(true);
          await onRetry();
          // Le temps que l'écran pose le résultat : si la lecture a réussi, ce bouton n'est plus là.
          await new Promise<void>((resolve) => window.setTimeout(resolve, 80));
          if (!mounted.current) return;
          setBusy(false);
          note.say('Toujours pas de réponse du serveur. Vérifiez votre connexion à Internet, puis réessayez plus tard.', 'trouble');
        }}
      >
        Réessayer
      </BusyButton>
      <span role="status" aria-live="polite" className="text-[0.85rem] font-medium text-hint">
        {note.message ? <span key={note.message.n}>{note.message.text}</span> : null}
      </span>
    </>
  );
}
