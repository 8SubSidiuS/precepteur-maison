'use client';

/**
 * Les multiples d'un nombre, sous les yeux : « la table de 4 » (4 × 1 = 4 … 4 × 10 = 40).
 * Sert à l'outil « Tables de multiplication » (une table en grand) ET au panneau « Montrer la table de 4 »
 * de la division : pour un diviseur à plusieurs chiffres (27), on affiche ses multiples.
 */

import { groupThousands, multiplesOf } from '@/engines/arithmetic';
import { useAgeUi } from '@/ui/age';
import { cn } from '@/ui/cn';
import { ReadAloudButton } from '@/ui/kit';
import { spokenTable } from '@/ui/lib/spokenText';

export function TableOfN({
  n,
  upTo = 10,
  className,
  size = 'normal',
  heading = true,
  headingLevel = 3,
}: {
  n: number;
  upTo?: number;
  className?: string;
  /** « grand » pour la table seule en pleine vue, « normal » pour un panneau d'aide. */
  size?: 'normal' | 'grand';
  heading?: boolean;
  /** Le niveau du titre : 2 quand la table est seule sous le titre de l'outil (un titre ne saute pas de niveau), 3 dans le panneau d'aide d'un calcul. */
  headingLevel?: 2 | 3;
}) {
  const { band } = useAgeUi();
  const rows = multiplesOf(n, upTo);
  const wide = n > 12;
  const title = wide ? `Les multiples de ${groupThousands(String(n))}` : `La table de ${n}`;
  const spoken = spokenTable(n, rows);
  const large = size === 'grand' || band === 'explorateur';
  const Heading = headingLevel === 2 ? 'h2' : 'h3';

  return (
    <section aria-label={title} className={cn('space-y-2', className)}>
      {heading ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Heading className="text-[1.05rem] text-ink">{title}</Heading>
          <ReadAloudButton text={spoken} label="Lis la table" />
        </div>
      ) : null}
      <ul className={cn('grid gap-1.5', size === 'grand' ? 'sm:grid-cols-2' : 'grid-cols-2')}>
        {rows.map((r) => (
          <li
            key={r.factor}
            className={cn(
              'flex items-baseline justify-between gap-3 rounded-btn border border-line/70 bg-raised px-3 py-1.5 tabular-nums',
              large ? 'text-[1.25rem]' : 'text-[1rem]'
            )}
          >
            <span className="text-ink-soft">
              {groupThousands(String(n))} × {r.factor}
            </span>
            <span className="font-display font-semibold text-ink">
              <span className="sr-only">égale </span>
              <span aria-hidden="true">= </span>
              {groupThousands(String(r.product))}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
