'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useSyncExternalStore } from 'react';

const noSubscription = () => () => undefined;

/**
 * Sous /parents ? Faux au premier rendu, quoi qu'on demande : la page introuvable est préparée une fois pour toutes au build, son
 * HTML ne connaît pas l'adresse, et un premier rendu du client qui différerait de lui ferait échouer l'hydratation. Vrai ensuite
 * (rendu client), si l'adresse est bien celle d'une page de l'Espace Parents.
 */
function useInParentsSpace(): boolean {
  const pathname = usePathname() ?? '';
  const afterHydration = useSyncExternalStore(noSubscription, () => true, () => false);
  return afterHydration && (pathname === '/parents' || pathname.startsWith('/parents/'));
}

/**
 * Texte et lien de la page introuvable. L'enfant est tutoyé et ramené à sa base ; un adulte qui tombe sur une adresse inconnue de
 * l'Espace Parents (un favori d'une ancienne version, une adresse recopiée) est vouvoyé et ramené à la vue d'ensemble, comme le
 * filet de sécurité des pages Parents (`app/(parents)/parents/error.tsx`).
 */
export function PageIntrouvableTexte() {
  const forParent = useInParentsSpace();
  const linkClass = 'btn-thick tap inline-flex items-center rounded-btn bg-accent px-6 font-semibold text-on-accent';

  if (forParent) {
    return (
      <>
        <h1 className="text-[2rem] text-ink">Cette page est introuvable</h1>
        <p className="reading text-ink-soft">
          L’adresse a peut-être changé. Ce que vous avez enregistré reste sur cet appareil.
        </p>
        <Link href="/parents" className={linkClass}>
          Vue d’ensemble
        </Link>
      </>
    );
  }

  return (
    <>
      <h1 className="text-[2rem] text-ink">Page introuvable</h1>
      <p className="reading text-ink-soft">Tu peux retrouver tes devoirs et tes leçons depuis l’accueil.</p>
      <Link href="/" className={linkClass}>
        Retour à l’accueil
      </Link>
    </>
  );
}
