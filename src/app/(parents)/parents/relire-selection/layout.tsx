import type { Metadata } from 'next';
import type { ReactNode } from 'react';

/** The existing parent layout retains ParentGate; no child selector belongs in the URL or title. */
export const metadata: Metadata = { title: 'Relire un projet de votre enfant' };

export default function Layout({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
