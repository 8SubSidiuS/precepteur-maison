'use client';

import { useEffect } from 'react';
import { signalAssetRecovery } from '@/app/bootAssetRecovery';
import { useFocusOnMount } from '@/ui/bienvenue/keys';
import { Button, ButtonLink } from '@/ui/kit';
import { Callout } from '@/ui/parents/blocks';

/**
 * Filet de sécurité d'une page de l'Espace Parents : la navigation reste en place, la page en cause est remplacée par
 * un message posé (vouvoiement) et un geste pour réessayer. Les données restent sur l'appareil. Le journal garde le
 * nom de l'erreur, jamais son message (il pourrait citer des données de l'enfant), comme `app/error.tsx`.
 */
export default function ParentsError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  // La page remplacée emporte le focus : il va au titre de l'erreur, que le lecteur d'écran lit (comme `CalmError` côté enfant).
  const titleRef = useFocusOnMount<HTMLHeadingElement>();
  useEffect(() => {
    signalAssetRecovery(error);
    console.error('[écran parents] une erreur a interrompu cette page :', error.name, error.digest ?? '');
  }, [error]);

  return (
    <div role="alert" className="space-y-4">
      <h1 ref={titleRef} tabIndex={-1} className="text-[1.6rem] text-ink outline-none">
        Cette page n’a pas pu s’afficher
      </h1>
      <Callout tone="care" title="Rien n’est perdu">
        <p>
          Les données restent sur cet appareil. Réessayez dans un instant ; si cela se reproduit, revenez à la vue
          d’ensemble puis rouvrez la page.
        </p>
      </Callout>
      <div className="flex flex-wrap gap-3">
        <Button variant="primary" onClick={reset}>
          Réessayer
        </Button>
        <ButtonLink href="/parents" variant="secondary">
          Vue d’ensemble
        </ButtonLink>
      </div>
    </div>
  );
}
