import type { Metadata } from 'next';
import type { ReactNode } from 'react';

/** Titre de l'onglet de cette page (WCAG 2.4.2) : « Assistant · Espace Parents ». */
export const metadata: Metadata = { title: 'Connecter Claude' };

export default function Layout({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
