import { cn } from '@/ui/cn';

/**
 * Avertissement pour les yeux, toujours visible : jamais dans un repli, sur toute scène
 * qui invite à regarder le Soleil (éclipse, coucher vu du sol).
 */
export const SOLAR_SAFETY = {
  eclipse:
    'Ici, c’est un dessin : tu peux le regarder. Dehors, ne regarde jamais le Soleil sans lunettes spéciales pour éclipses, même s’il n’en reste qu’un croissant. Les lunettes de soleil ne protègent pas tes yeux.',
  coucher:
    'Ici, c’est un dessin : tu peux le regarder. Dehors, ne fixe jamais le Soleil, même quand il est bas et orange.',
} as const;

export function SolarSafety({ scene, className }: { scene: keyof typeof SOLAR_SAFETY; className?: string }) {
  return (
    <p
      role="note"
      aria-label="Attention à tes yeux"
      data-testid="solar-safety"
      className={cn('rounded-btn border border-wax bg-wax-soft px-3 py-2 text-[0.92rem] leading-snug text-ink', className)}
    >
      <strong>Attention à tes yeux.</strong> {SOLAR_SAFETY[scene]}
    </p>
  );
}
