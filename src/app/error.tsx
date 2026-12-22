'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect } from 'react';
import { signalAssetRecovery } from '@/app/bootAssetRecovery';

/**
 * Un écran qui plante (un état enregistré abîmé, par exemple) ne doit pas bloquer l'application : ton doux,
 * un seul geste, « Réessayer ». Volontairement sans composant du kit ni store : ce qui a planté ne doit pas
 * pouvoir replanter ici. Le journal garde le nom de l'erreur, jamais son message (il pourrait citer des données).
 *
 * Deux voix : l'enfant est tutoyé, mais l'erreur d'une page de l'Espace Parents (la porte, la coque, un cadre qui plante au-dessus de
 * `parents/error.tsx`) arrive ici aussi, et un parent n'a pas à lire « Ce n'est pas de ta faute ». Sous `/parents`, on le vouvoie.
 */
export default function ErrorScreen({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    signalAssetRecovery(error);
    console.error('[écran] une erreur a interrompu cet écran :', error.name, error.digest ?? '');
  }, [error]);

  const forParent = /^\/parents(?:\/|$)/u.test(usePathname() ?? '');

  return (
    <main className="relative z-[1] flex min-h-dvh flex-col items-center justify-center gap-5 px-6 text-center">
      <h1 className="text-[2rem] text-ink">Cette page ne s’ouvre pas</h1>
      <p className="reading text-ink-soft">
        {forParent
          ? 'Vous pouvez réessayer dans un instant.'
          : 'Ce n’est pas de ta faute. Réessaie dans un instant.'}
      </p>
      <button
        type="button"
        onClick={() => reset()}
        autoFocus
        className="btn-thick tap inline-flex cursor-pointer items-center rounded-btn bg-accent px-6 font-semibold text-on-accent"
      >
        Réessayer
      </button>
      <Link href={forParent ? '/parents' : '/?base=1'} className="tap inline-flex items-center font-semibold underline">
        {forParent ? 'Vue d’ensemble' : 'Retour à l’accueil'}
      </Link>
      <p className="max-w-md text-[0.85rem] text-ink-soft">
        {forParent ? 'Si le problème revient, téléchargez une sauvegarde dans l’' : 'Si ça recommence, préviens un adulte. Il peut garder une copie de ton travail dans l’'}
        <Link href="/parents/reglages#sauvegarde" className="font-medium text-ink underline">
          Espace Parents (Réglages › Sauvegarde)
        </Link>.
      </p>
    </main>
  );
}
