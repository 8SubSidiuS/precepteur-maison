'use client';

import Link from 'next/link';
import { forwardRef, type ButtonHTMLAttributes, type ComponentProps, type ReactNode } from 'react';
import { cn } from '@/ui/cn';
import { useUiSound } from '@/ui/hooks';
import type { UiSound } from '@/ui/lib/sound';

/**
 * Bouton du système « Cartes & Horizons ».
 * - `primary` : LE bouton principal de l'écran (un seul par vue), épais et tactile.
 * - `secondary` : surface claire bordée. `soft` : teinté de la couleur préférée.
 * - `ghost` : discret. `quiet-danger` : réservé à l'Espace Parents (suppression…).
 * Tous réagissent dès que le doigt les touche : les deux épais s'écrasent (`btn-thick`), les autres s'enfoncent et se teintent
 * (`press`, voir `globals.css`).
 */
export type ButtonVariant = 'primary' | 'secondary' | 'soft' | 'ghost' | 'quiet-danger';
export type ButtonSize = 'sm' | 'md' | 'lg' | 'xl';

const VARIANTS: Record<ButtonVariant, string> = {
  primary: 'btn-thick bg-accent text-on-accent font-semibold',
  secondary:
    'btn-thick bg-raised text-ink border-2 border-line [--btn-depth:var(--c-line)] font-medium hover:border-ink-faint',
  soft: 'press bg-accent-soft text-ink font-medium hover:brightness-[0.98] border-2 border-transparent hover:border-accent/40',
  ghost: 'press bg-transparent text-ink-soft hover:text-ink hover:bg-ink/5 font-medium',
  'quiet-danger':
    'press bg-transparent text-buoy border-2 border-buoy/40 hover:bg-buoy-soft font-medium',
};

const SIZES: Record<ButtonSize, string> = {
  // `tap` : la cible minimale de la spec 08 (44 px, davantage chez les plus jeunes et au trackpad), pas 40 px.
  sm: 'tap px-3.5 text-[0.85rem] gap-1.5 rounded-[calc(var(--r-btn)*0.75)]',
  // Marges réduites sur téléphone : un libellé d'un seul mot long (« Recommencer ») tient dans une carte étroite à 320 px.
  md: 'tap px-4 sm:px-5 text-[0.95rem] gap-2 rounded-btn',
  lg: 'tap min-h-14 px-5 sm:px-6 text-[1.05rem] gap-2.5 rounded-btn',
  // 20 px de marge intérieure sur téléphone : avec 32 px, un libellé de trois mots et une flèche dépassent l'écran de 320 px.
  xl: 'tap min-h-[4.25rem] px-5 sm:px-8 text-[1.25rem] gap-3 rounded-[calc(var(--r-btn)*1.2)] font-display',
};

interface CommonProps {
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: ReactNode;
  iconRight?: ReactNode;
  sound?: UiSound | null;
  /** Raccourci clavier affiché à droite (ex. « Entrée »). */
  hint?: string;
  block?: boolean;
}

export type ButtonProps = CommonProps & ButtonHTMLAttributes<HTMLButtonElement>;

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    variant = 'secondary',
    size = 'md',
    icon,
    iconRight,
    sound = 'tap',
    hint,
    block,
    className,
    children,
    onClick,
    type = 'button',
    ...rest
  },
  ref
) {
  const play = useUiSound();
  return (
    <button
      ref={ref}
      type={type}
      onClick={(event) => {
        if (sound) play(sound);
        onClick?.(event);
      }}
      className={cn(
        'relative inline-flex max-w-full select-none items-center justify-center leading-tight cursor-pointer',
        'disabled:cursor-not-allowed disabled:opacity-45 disabled:shadow-none disabled:translate-y-0',
        'kit-action', VARIANTS[variant],
        SIZES[size],
        block && 'w-full',
        className
      )}
      {...rest}
    >
      {icon ? <span className="shrink-0 [&>svg]:size-[1.2em]">{icon}</span> : null}
      {children ? <span className="min-w-0 break-words">{children}</span> : null}
      {iconRight ? <span className="shrink-0 [&>svg]:size-[1.2em]">{iconRight}</span> : null}
      {hint ? (
        <kbd className="ml-1 hidden rounded-md border border-current/25 px-1.5 py-0.5 font-body text-[0.7em] font-medium sm:inline">
          {hint}
        </kbd>
      ) : null}
    </button>
  );
});

interface ButtonLinkProps extends CommonProps {
  href: string;
  id?: string;
  className?: string;
  children?: ReactNode;
  ariaLabel?: string;
  onNavigate?: ComponentProps<typeof Link>['onNavigate'];
}

/** Même rendu qu'un Button mais navigue (Next Link). */
export function ButtonLink({
  href,
  id,
  variant = 'secondary',
  size = 'md',
  icon,
  iconRight,
  sound = 'tap',
  hint,
  block,
  className,
  children,
  ariaLabel,
  onNavigate,
}: ButtonLinkProps) {
  const play = useUiSound();
  return (
    <Link
      id={id}
      href={href}
      aria-label={ariaLabel}
      onNavigate={onNavigate}
      onClick={() => sound && play(sound)}
      className={cn(
        'relative inline-flex max-w-full select-none items-center justify-center leading-tight',
        'kit-action', VARIANTS[variant],
        SIZES[size],
        block && 'w-full',
        className
      )}
    >
      {icon ? <span className="shrink-0 [&>svg]:size-[1.2em]">{icon}</span> : null}
      {children ? <span className="min-w-0 break-words">{children}</span> : null}
      {iconRight ? <span className="shrink-0 [&>svg]:size-[1.2em]">{iconRight}</span> : null}
      {hint ? (
        <kbd className="ml-1 hidden rounded-md border border-current/25 px-1.5 py-0.5 font-body text-[0.7em] font-medium sm:inline">
          {hint}
        </kbd>
      ) : null}
    </Link>
  );
}

/** Bouton icône rond (outils, fermer…), toujours avec un libellé accessible. */
export function IconButton({
  label,
  icon,
  className,
  sound = 'tap',
  onClick,
  active,
  pressed,
  ...rest
}: {
  label: string;
  icon: ReactNode;
  sound?: UiSound | null;
  /** Mis en avant (fond teinté) : un état, pas un bouton à bascule. */
  active?: boolean;
  /** Bouton à bascule : l'état est lu « appuyé » ou non. Un bouton qui ouvre une feuille n'en est pas un (il n'inverse rien). */
  pressed?: boolean;
} & ButtonHTMLAttributes<HTMLButtonElement>) {
  const play = useUiSound();
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      onClick={(event) => {
        if (sound) play(sound);
        onClick?.(event);
      }}
      className={cn(
        'press tap inline-flex items-center justify-center rounded-full text-ink-soft transition-colors cursor-pointer',
        'hover:bg-ink/6 hover:text-ink [&>svg]:size-[1.25em]',
        active && 'bg-accent-soft text-ink',
        className
      )}
      {...rest}
    >
      {icon}
    </button>
  );
}
