'use client';

import { Check, Info, Lightbulb } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/ui/cn';

/**
 * Message d'un jeu : toujours doux. « Pas encore » est un indice ambré, jamais une alerte.
 * La zone garde sa hauteur pour que le jeu ne saute pas quand le message apparaît.
 */
export function Hint({
  children,
  tone = 'hint',
  className,
}: {
  children?: ReactNode;
  tone?: 'hint' | 'good' | 'info';
  className?: string;
}) {
  const styles = {
    hint: { box: 'bg-hint-soft border-hint/25', icon: <Lightbulb className="text-hint" /> },
    good: { box: 'bg-kelp-soft border-kelp/30', icon: <Check className="text-kelp" /> },
    info: { box: 'bg-cap-soft border-cap/25', icon: <Info className="text-cap" /> },
  }[tone];
  return (
    <div role="status" aria-live="polite" className={cn('min-h-[3.25rem]', className)}>
      {children ? (
        <p
          className={cn(
            'flex items-start gap-2.5 rounded-btn border px-4 py-2.5 text-[0.95rem] leading-snug text-ink',
            styles.box
          )}
        >
          <span className="mt-0.5 shrink-0 [&>svg]:size-[1.15em]" aria-hidden="true">
            {styles.icon}
          </span>
          <span>{children}</span>
        </p>
      ) : null}
    </div>
  );
}

/** Progression d'un exercice en petits points (jamais un compte à rebours). */
export function Dots({ done, total, label }: { done: number; total: number; label: string }) {
  return (
    <div className="flex items-center gap-2.5" role="img" aria-label={`${label} : ${done} sur ${total}`}>
      <span className="flex flex-wrap gap-1.5" aria-hidden="true">
        {Array.from({ length: total }, (_, i) => (
          <span
            key={i}
            className={cn(
              'size-3 rounded-full border-2 transition-colors duration-200',
              i < done ? 'border-kelp bg-kelp' : 'border-line bg-transparent'
            )}
          />
        ))}
      </span>
      <span className="text-[0.85rem] font-medium text-ink-soft" aria-hidden="true">
        {done} / {total}
      </span>
    </div>
  );
}

/**
 * Hauteur de l'aire d'un jeu à cibles : l'espace restant de la fenêtre (dvh), jamais moins de 12 rem ni
 * plus de 30 rem. Même règle que `stageHeightFor()` (layout.ts), qui la vérifie.
 */
export const STAGE_HEIGHT = 'h-[clamp(12rem,calc(100dvh_-_26rem),30rem)]';

/**
 * Deux volets côte à côte quand la place le permet, empilés sinon : la consigne ou le quai à gauche,
 * le clavier ou le pont à droite. Évite qu'un jeu à deux zones dépasse la hauteur d'un écran de portable.
 */
export function SplitPane({
  left,
  right,
  from = 'lg',
  className,
}: {
  left: ReactNode;
  right: ReactNode;
  /** Largeur d'écran à partir de laquelle les volets passent côte à côte. */
  from?: 'md' | 'lg';
  className?: string;
}) {
  return (
    <div
      className={cn(
        'grid gap-3',
        from === 'md' ? 'md:grid-cols-2 md:items-start' : 'lg:grid-cols-2 lg:items-center',
        className
      )}
    >
      <div className="min-w-0 space-y-3">{left}</div>
      <div className="min-w-0 space-y-3">{right}</div>
    </div>
  );
}

/** Zone de jeu : la « scène » où l'enfant agit. */
export function Stage({
  children,
  className,
  tone = 'plain',
}: {
  children: ReactNode;
  className?: string;
  tone?: 'plain' | 'sea';
}) {
  return (
    <div
      className={cn(
        'relative overflow-hidden rounded-card border border-line/70',
        tone === 'sea' ? 'bg-u2' : 'bg-surface',
        className
      )}
    >
      {children}
    </div>
  );
}

/**
 * Le nom d'un dossier du cartable tel que l'écran le dit : « Pont Rouge — Mathématiques » devient « Mathématiques ». Le moteur appelle ses
 * dossiers des « ponts » ; aucun pont n'est dessiné dans le Permis, et le jeu précédent (5.1) range les documents dans « Maths », en
 * rouge, sans pont (B-13, K2 : un mot d'univers désigne un objet dessiné).
 */
export function folderLabel(folder: string): string {
  return folder.replace(/^Pont\s+\S+\s+[—–-]\s+/u, '');
}

/** Évite qu'un raccourci du jeu ne vole la frappe d'un champ de saisie. */
export function isTypingTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el) return false;
  return el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable;
}
