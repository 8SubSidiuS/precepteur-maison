import type { Metadata } from 'next';
import { ScenePerdue } from '@/ui/illustrations/perdu/ScenePerdue';
import { PageIntrouvableTexte } from './PageIntrouvableTexte';

/**
 * Page introuvable : ton doux, un seul chemin de retour. Son propre titre d'onglet (WCAG 2.4.2) : « Page introuvable · Précepteur »
 * (le gabarit du layout racine pose le suffixe). Le texte et le lien changent pour un adulte sous /parents (`PageIntrouvableTexte`).
 */
export const metadata: Metadata = { title: 'Page introuvable' };

export default function NotFound() {
  return (
    <main className="relative z-[1] flex min-h-dvh flex-col items-center justify-center gap-5 px-6 text-center">
      <ScenePerdue className="w-64 max-w-full sm:w-80" />
      <PageIntrouvableTexte />
    </main>
  );
}
