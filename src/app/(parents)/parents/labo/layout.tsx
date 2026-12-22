import type { Metadata } from 'next';
import type { ReactNode } from 'react';

/**
 * Titre de l'onglet de cette page (WCAG 2.4.2) : jamais le prénom de l'enfant. `template` redit le suffixe, qu'un titre ordinaire
 * ferait oublier à la sous-page « Mascotte ».
 */
export const metadata: Metadata = {
  title: { default: 'Laboratoire', template: '%s · Espace Parents' },
};

export default function Layout({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
