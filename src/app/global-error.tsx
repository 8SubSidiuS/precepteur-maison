'use client';

import { useEffect } from 'react';
import { ASSET_RECOVERY_ID, BOOT_ASSET_RECOVERY_SCRIPT, signalAssetRecovery } from '@/app/bootAssetRecovery';
import { BOOT_THEME_SCRIPT } from './bootTheme';
import './globals.css';

/**
 * Dernier recours : l'erreur est dans la mise en page racine elle-même. Cet écran la remplace, donc il pose
 * ses propres balises `html` et `body`, le thème choisi par l'enfant (même script qu'au démarrage) et les
 * mêmes jetons de couleur. Même ton calme que `error.tsx`, et rien du kit ni des stores.
 *
 * Il n'y a plus de routeur ici pour savoir si l'erreur survient côté enfant ou côté parent, et lire l'adresse au premier rendu ferait
 * dire « tu » au serveur et « vous » au navigateur : la phrase ne tutoie ni ne vouvoie.
 */
export default function GlobalErrorScreen({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    signalAssetRecovery(error);
    console.error('[application] une erreur a interrompu l’application :', error.name, error.digest ?? '');
  }, [error]);

  return (
    <html lang="fr" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: BOOT_ASSET_RECOVERY_SCRIPT }} />
        <script dangerouslySetInnerHTML={{ __html: BOOT_THEME_SCRIPT }} />
      </head>
      <body className="grain">
        <div id={ASSET_RECOVERY_ID} suppressHydrationWarning />
        <main className="relative z-[1] flex min-h-dvh flex-col items-center justify-center gap-5 px-6 text-center">
          <h1 className="text-[2rem] text-ink">Cette page ne s’ouvre pas</h1>
          <p className="reading text-ink-soft">Ce n’est la faute de personne. On peut réessayer dans un instant.</p>
          <button
            type="button"
            onClick={() => reset()}
            autoFocus
            className="btn-thick tap inline-flex cursor-pointer items-center rounded-btn bg-accent px-6 font-semibold text-on-accent"
          >
            Réessayer
          </button>
          <a href="/?base=1" className="tap inline-flex items-center font-semibold underline">Retour à l’accueil</a>
          <p className="max-w-md text-[0.85rem] text-ink-soft">
            Si ça recommence, un adulte peut garder une copie du travail dans l’
            <a href="/parents/reglages#sauvegarde" className="font-medium text-ink underline">
              Espace Parents (Réglages › Sauvegarde)
            </a>.
          </p>
        </main>
      </body>
    </html>
  );
}
