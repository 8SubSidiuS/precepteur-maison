import type { Metadata } from 'next';
import type { ReactNode } from 'react';

/** Titre de l'onglet de cette page (WCAG 2.4.2) : jamais le titre du cours, qui peut nommer l'enfant. */
export const metadata: Metadata = { title: 'Un cours à relire' };

export default function Layout({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
