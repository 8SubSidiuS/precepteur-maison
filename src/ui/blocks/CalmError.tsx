'use client';

/**
 * Écran d'erreur de l'espace enfant et du mode Bulle, même ton que `app/error.tsx` (la frontière de la racine) :
 * un écran qui plante ne montre jamais la page technique de Next. Ici, posé DANS la coque de l'enfant (le rail de
 * navigation reste là) ou en plein écran en mode Bulle, avec en plus une issue : revenir à la base.
 * Volontairement sans store ni composant du kit : ce qui a planté ne doit pas pouvoir replanter ici. Le journal
 * garde le nom de l'erreur, jamais son message (il pourrait citer des données).
 */

import Link from 'next/link';
import { useEffect } from 'react';
import { signalAssetRecovery } from '@/app/bootAssetRecovery';
import { useFocusOnMount } from '@/ui/bienvenue/keys';

export function CalmError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const titleRef = useFocusOnMount<HTMLHeadingElement>();
  useEffect(() => {
    signalAssetRecovery(error);
    console.error('[écran] une erreur a interrompu cet écran :', error.name, error.digest ?? '');
  }, [error]);

  return (
    <div
      role="alert"
      className="relative z-[1] mx-auto flex min-h-[60dvh] max-w-xl flex-col items-center justify-center gap-5 px-6 py-10 text-center"
    >
      <h1 ref={titleRef} tabIndex={-1} className="text-[2rem] text-ink outline-none">
        Cette page ne s’ouvre pas
      </h1>
      <p className="reading text-ink-soft">Ce n’est pas de ta faute. Réessaie dans un instant.</p>
      <div className="flex flex-wrap items-center justify-center gap-3">
        <button
          type="button"
          onClick={reset}
          className="btn-thick tap inline-flex cursor-pointer items-center rounded-btn bg-accent px-6 font-semibold text-on-accent"
        >
          Réessayer
        </button>
        <Link
          href="/"
          className="btn-thick tap inline-flex items-center rounded-btn border-2 border-line bg-raised px-6 font-semibold text-ink"
        >
          Retour à l’accueil
        </Link>
      </div>
      <p className="max-w-md text-[0.85rem] text-ink-soft">
        Si ça recommence, préviens un adulte. Il peut garder une copie de ton travail dans l’
        <Link href="/parents/reglages#sauvegarde" className="font-medium text-ink underline">
          Espace Parents (Réglages › Sauvegarde)
        </Link>.
      </p>
    </div>
  );
}
