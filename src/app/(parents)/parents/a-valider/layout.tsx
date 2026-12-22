import type { Metadata } from 'next';
import type { ReactNode } from 'react';

/** Titre de l'onglet (WCAG 2.4.2) : « Cours et devoirs à relire · Espace Parents ». `template` redit le suffixe pour la page d'un cours. */
export const metadata: Metadata = { title: { default: 'Cours et devoirs à relire', template: '%s · Espace Parents' } };

export default function Layout({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
