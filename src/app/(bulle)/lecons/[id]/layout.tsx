import type { Metadata } from 'next';
import type { ReactNode } from 'react';

/** Titre de l'onglet de cette page (WCAG 2.4.2) : jamais le prénom de l'enfant. Le gabarit est redit pour « Ma fiche ». */
export const metadata: Metadata = { title: { default: 'Leçon', template: '%s · Précepteur' } };

export default function Layout({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
