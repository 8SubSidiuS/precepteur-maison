/**
 * Pastille d'un profil enfant (initiale sur la couleur qu'il a choisie), pour le sélecteur
 * « Qui travaille ce soir ? » et la gestion des profils. Jetons du kit uniquement.
 */

import type { AccentId } from '@/stores/useProfileStore';
import { cn } from '@/ui/cn';

const AVATAR_TONE: Record<AccentId, string> = {
  lagon: 'bg-cap-soft ring-cap',
  corail: 'bg-buoy-soft ring-buoy',
  menthe: 'bg-kelp-soft ring-kelp',
  lilas: 'bg-lilac-soft ring-lilac',
  soleil: 'bg-wax-soft ring-wax',
};

export function ProfileAvatar({
  name,
  accent,
  size = 'md',
  className,
}: {
  name: string;
  accent: AccentId;
  size?: 'md' | 'lg';
  className?: string;
}) {
  // Par caractère entier : `charAt(0)` coupait la paire de substitution d'un emoji (« � »).
  const initial = [...name.trim()][0]?.toLocaleUpperCase('fr-FR') || '?';
  return (
    <span
      aria-hidden="true"
      className={cn(
        'flex shrink-0 items-center justify-center rounded-full font-display text-ink ring-2',
        size === 'lg' ? 'size-14 text-[1.6rem]' : 'size-11 text-[1.25rem]',
        AVATAR_TONE[accent],
        className
      )}
    >
      {initial}
    </span>
  );
}
