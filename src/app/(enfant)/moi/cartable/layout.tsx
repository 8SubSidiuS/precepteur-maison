import { RechercheCartable } from '@/ui/moi/RechercheCartable';
import type { Metadata } from 'next';
import type { ReactNode } from 'react';

/**
 * Titre de l'onglet de cette page (WCAG 2.4.2) : jamais le prénom de l'enfant. Les pages de ce dossier ont le leur ; `template`
 * redit le suffixe, qu'un titre ordinaire ferait oublier à ses sous-pages.
 */
export const metadata: Metadata = {
  title: { default: 'Mon cartable', template: '%s · Précepteur' },
};

export default function Layout({ children }: { children: ReactNode }) {
  return <RechercheCartable>{children}</RechercheCartable>;
}
