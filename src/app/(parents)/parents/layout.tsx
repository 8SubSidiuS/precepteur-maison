import type { Metadata } from 'next';
import { SiteSignInBanner } from '@/ui/pwa/SiteSignInBanner';
import { StorageBanner } from '@/ui/pwa/StorageBanner';
import { ParentGate } from '@/ui/shell/ParentShell';

/** « Réglages · Espace Parents » : le titre de chaque page de l'Espace Parents (un `layout.tsx` dans son dossier), jamais le prénom de l'enfant. */
export const metadata: Metadata = {
  title: { absolute: 'Vue d’ensemble · Espace Parents', template: '%s · Espace Parents' },
};

export default function ParentsLayout({ children }: { children: React.ReactNode }) {
  return (
    <ParentGate>
      {/* Stockage refusé par le navigateur : dit aux parents seulement, jamais côté enfant. */}
      <StorageBanner />
      {/* Le serveur web demande de se reconnecter au site : dit ici seulement, jamais côté enfant. */}
      <SiteSignInBanner />
      {children}
    </ParentGate>
  );
}
