import type { Metadata } from 'next';
import type { ReactNode } from 'react';

/** Titre de l'onglet de cette page (WCAG 2.4.2) : jamais le prénom de l'enfant. `template` redit le suffixe pour la page de l'assistant, qu'un titre ordinaire lui ferait perdre. */
export const metadata: Metadata = { title: { default: 'Réglages', template: '%s · Espace Parents' } };

export default function Layout({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
