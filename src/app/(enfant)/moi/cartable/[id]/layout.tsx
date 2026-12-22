import type { Metadata } from 'next';
import type { ReactNode } from 'react';

/** Titre de l'onglet de cette page (WCAG 2.4.2) : jamais le prénom de l'enfant. */
export const metadata: Metadata = { title: 'Un PDF de mon cartable' };

export default function Layout({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
