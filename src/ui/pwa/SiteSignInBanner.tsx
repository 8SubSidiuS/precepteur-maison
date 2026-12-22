'use client';

/**
 * Bandeau « Le site demande de vous reconnecter », dans l'Espace Parents UNIQUEMENT (voir `app/(parents)/parents/layout.tsx`, à
 * côté de `StorageBanner`). Le serveur web a refusé une demande parce que la connexion au site n'est plus là (session expirée,
 * mot de passe changé) : ce n'est ni l'appareil, ni le code famille, ni la clé d'accès du parent (voir `lib/siteGate.ts`).
 * Recharger la page fait apparaître la demande de connexion du site ; ce qui est enregistré sur l'appareil y reste.
 *
 * Jamais côté enfant : ce n'est pas à lui d'y remédier pendant qu'il travaille, et à l'ouverture suivante de l'application le
 * site montre de lui-même sa page de connexion.
 */

import { LogIn } from 'lucide-react';
import { useSyncExternalStore } from 'react';
import { Button } from '@/ui/kit';
import { reloadForSiteSignIn, siteSignInRequired, subscribeSiteSignIn } from '@/ui/lib/siteGate';
import { Callout } from '@/ui/parents/blocks';

export function SiteSignInBanner() {
  // Toujours `false` au rendu serveur : un refus ne se constate que dans le navigateur.
  const required = useSyncExternalStore(subscribeSiteSignIn, siteSignInRequired, () => false);
  // La zone d'état existe avant le refus (elle est vide), comme pour `UpdateBanner` : une zone vive insérée avec son contenu
  // n'est pas annoncée de façon fiable. Le bandeau flotte au bas de l'écran, au-dessus de celui de la mise à jour : tant que le
  // site demande de se reconnecter, rien d'autre ne peut aboutir.
  return (
    <div role="status" aria-live="polite">
      {required ? (
        <div data-barre="bas" className="fixed inset-x-3 bottom-3 z-50 mx-auto max-h-[70dvh] max-w-2xl overflow-y-auto rounded-card shadow-lift">
          <Callout title="Le site demande de vous reconnecter">
            <p>
              Votre connexion au site n’est plus active. Les envois et la mise à jour des appareils sont en pause. Ce qui est enregistré
              sur cet appareil y reste. Si vous êtes en train d’écrire, copiez d’abord votre texte : « Se reconnecter » recharge la page.
            </p>
            <div className="flex flex-wrap gap-2 pt-2">
              <Button size="sm" variant="secondary" icon={<LogIn />} onClick={reloadForSiteSignIn}>
                Se reconnecter
              </Button>
            </div>
          </Callout>
        </div>
      ) : null}
    </div>
  );
}
