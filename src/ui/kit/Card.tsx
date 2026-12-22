import type { HTMLAttributes, ReactNode, Ref } from 'react';
import { cn } from '@/ui/cn';

export type CardTone = 'plain' | 'raised' | 'tinted' | 'sea' | 'wax' | 'kelp' | 'lilac' | 'buoy';

const TONES: Record<CardTone, string> = {
  plain: 'bg-surface border border-line/70',
  raised: 'bg-raised border border-line/60 shadow-soft',
  tinted: 'bg-accent-soft border border-accent/15',
  sea: 'bg-cap-soft border border-cap/15',
  wax: 'bg-wax-soft border border-wax/30',
  kelp: 'bg-kelp-soft border border-kelp/20',
  lilac: 'bg-lilac-soft border border-lilac/20',
  buoy: 'bg-buoy-soft border border-buoy/20',
};

export function Card({
  tone = 'plain',
  className,
  children,
  as: Tag = 'div',
  ...rest
}: { tone?: CardTone; as?: 'div' | 'section' | 'article' | 'li' } & HTMLAttributes<HTMLElement>) {
  return (
    // `break-words` : un mot plus long que la place (« ferromagnétiques » dans une liste de carte imbriquée à 320 px, texte agrandi)
    // se coupe au lieu de sortir de la carte et de faire défiler la page. Sans effet sur un mot qui tient.
    <Tag data-card={tone} className={cn('break-words rounded-card p-5', TONES[tone], className)} {...rest}>
      {children}
    </Tag>
  );
}

/** Petit sur-titre en capitales espacées (repère visuel stable d'un écran à l'autre). */
export function Eyebrow({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <p
      className={cn(
        'page-kicker text-[0.72rem] font-semibold uppercase tracking-[0.14em] text-ink-faint',
        className
      )}
    >
      {children}
    </p>
  );
}

/** En-tête d'écran : sur-titre, titre, phrase courte, action à droite. */
export function PageHeader({
  eyebrow,
  headingRef,
  title,
  lead,
  action,
  className,
}: {
  eyebrow?: ReactNode;
  headingRef?: Ref<HTMLHeadingElement>;
  title: ReactNode;
  lead?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <header className={cn('page-heading flex flex-wrap items-end justify-between gap-4', className)}>
      <div className="min-w-0 space-y-1.5 break-words">
        {eyebrow ? <Eyebrow>{eyebrow}</Eyebrow> : null}
        <h1 ref={headingRef} tabIndex={headingRef ? -1 : undefined} className="text-[1.9rem] sm:text-[2.2rem] text-ink">{title}</h1>
        {lead ? <p className="reading text-ink-soft">{lead}</p> : null}
      </div>
      {action ? <div className="max-w-full shrink-0">{action}</div> : null}
    </header>
  );
}

export function Chip({
  children,
  tone = 'plain',
  className,
  icon,
  wrap,
}: {
  children: ReactNode;
  tone?: 'plain' | 'accent' | 'kelp' | 'wax' | 'lilac' | 'buoy' | 'sea';
  className?: string;
  icon?: ReactNode;
  /**
   * Pour une pastille dont le texte est long ou écrit par l'enfant : elle passe à la ligne au lieu de déborder
   * (sur un écran de 375 px, une pastille d'une seule ligne de 400 px élargit toute la page).
   */
  wrap?: boolean;
}) {
  const tones = {
    plain: 'bg-bg-deep/60 text-ink-soft',
    accent: 'bg-accent-soft text-ink',
    kelp: 'bg-kelp-soft text-ink',
    wax: 'bg-wax-soft text-ink',
    lilac: 'bg-lilac-soft text-ink',
    buoy: 'bg-buoy-soft text-ink',
    sea: 'bg-cap-soft text-ink',
  } as const;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 px-2.5 py-1 text-[0.78rem] font-medium',
        wrap ? 'max-w-full whitespace-normal rounded-2xl text-left leading-snug' : 'whitespace-nowrap rounded-chip leading-none',
        tones[tone],
        className
      )}
    >
      {icon ? <span className="[&>svg]:size-[1.1em]">{icon}</span> : null}
      {children}
    </span>
  );
}

export function Kbd({
  children,
  className,
  'aria-hidden': ariaHidden,
}: {
  children: ReactNode;
  className?: string;
  /** Un repère de raccourci posé dans un bouton n'est pas une partie de son nom : masqué, il n'est pas lu « Zoé 1 ». */
  'aria-hidden'?: boolean | 'true' | 'false';
}) {
  return (
    <kbd
      aria-hidden={ariaHidden}
      className={cn(
        'inline-flex min-w-[1.8em] items-center justify-center rounded-md border border-line border-b-[3px] bg-raised px-1.5 py-0.5 font-body text-[0.78em] font-semibold text-ink-soft',
        className
      )}
    >
      {children}
    </kbd>
  );
}
