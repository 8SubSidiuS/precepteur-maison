'use client';

/**
 * Cadre commun des écrans de la rencontre : une seule chose à faire par écran, des points de
 * progression (pas de chrono), un pied de page collant avec LE bouton principal,
 * « Passer » et « Retour » toujours à portée.
 */

import { ArrowLeft } from 'lucide-react';
import { useEffect, useId, useRef, type ReactNode } from 'react';
import { useByAge } from '@/ui/age';
import { cn } from '@/ui/cn';
import { Button, CompanionSays, Eyebrow, type CompanionMood } from '@/ui/kit';
import { WRAPPING_SPEECH } from '@/ui/lecons/parts';
import type { UiSound } from '@/ui/lib/sound';
import { useChromeInsets } from '@/ui/shell/chromeInsets';
import { useEnterKey } from './keys';

/** Points de progression : un point par grande étape, jamais de minuteur. */
export function ProgressDots({ current, total }: { current: number; total: number }) {
  return (
    <ol className="flex items-center justify-center gap-2" aria-label={`Étape ${current + 1} sur ${total}`}>
      {Array.from({ length: total }, (_, i) => (
        <li
          key={i}
          aria-current={i === current ? 'step' : undefined}
          className={cn(
            'h-2.5 rounded-full transition-all duration-300',
            i === current ? 'w-8 bg-accent' : i < current ? 'w-2.5 bg-accent/55' : 'w-2.5 bg-line'
          )}
        />
      ))}
    </ol>
  );
}

export function MeetingFrame({
  chapter,
  chapters,
  children,
}: {
  chapter: number;
  chapters: number;
  children: ReactNode;
}) {
  return (
    <div className="relative z-[1] flex min-h-dvh flex-col">
      <div className="mx-auto w-full max-w-3xl px-4 pt-5 sm:px-6">
        <ProgressDots current={chapter} total={chapters} />
      </div>
      <main id="contenu" className="mx-auto flex w-full max-w-5xl flex-1 flex-col px-4 pt-6 sm:px-6">
        {children}
      </main>
    </div>
  );
}

export interface PrimaryAction {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  icon?: ReactNode;
  iconRight?: ReactNode;
  sound?: UiSound | null;
}

export function StepScreen({
  eyebrow,
  title,
  speech,
  speechText,
  mood = 'calme',
  companionSize,
  children,
  primary,
  onBack,
  backLabel = 'Retour',
  onSkip,
  skipLabel = 'Passer',
  focusTitle = true,
  wide = false,
}: {
  eyebrow?: string;
  title: ReactNode;
  /** Ce que dit le compagnon (≤ 2 phrases). */
  speech?: ReactNode;
  /** Texte brut de la bulle : active le bouton « Lis-moi ». */
  speechText?: string;
  mood?: CompanionMood;
  companionSize?: number;
  children?: ReactNode;
  primary?: PrimaryAction;
  onBack?: () => void;
  backLabel?: string;
  onSkip?: () => void;
  skipLabel?: string;
  /** Met le focus sur le titre à l'arrivée (désactivé quand un champ prend le focus lui-même). */
  focusTitle?: boolean;
  /** Écran large (le nuage de passions s'étale pour que les bulles soient bien réparties). */
  wide?: boolean;
}) {
  const titleId = useId();
  const titleRef = useRef<HTMLHeadingElement>(null);
  const footerRef = useRef<HTMLDivElement>(null);
  const noTopBarRef = useRef<HTMLElement>(null);
  const byAge = useByAge();
  const size = byAge({ explorateur: 'xl' as const, aventurier: 'lg' as const, pilote: 'md' as const });

  useEffect(() => {
    if (focusTitle) titleRef.current?.focus({ preventScroll: true });
  }, [focusTitle]);

  // Un écran qui arrive s'ouvre en haut : sur un téléphone chaque écran dépasse la fenêtre, et l'enfant qui a défilé pour
  // lire (ou pour atteindre une bulle) arriverait sinon au milieu du suivant, sans son titre ni le début de la bulle.
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, []);

  useEnterKey(() => primary?.onClick(), Boolean(primary) && !primary?.disabled);

  // Le pied collant recouvre le bas de la fenêtre : le focus clavier (Tab vers un champ, une bulle ou un choix) ne se cache pas dessous.
  // Sa hauteur est mesurée (elle change avec la taille du texte et le passage à la ligne des boutons), voir `chromeInsets.ts`.
  useChromeInsets(noTopBarRef, footerRef);

  const width = wide ? 'max-w-5xl' : 'max-w-3xl';

  return (
    <section aria-labelledby={titleId} className="flex flex-1 flex-col">
      <div className={cn('mx-auto w-full space-y-6', width)}>
        <header className="space-y-1.5">
          {eyebrow ? <Eyebrow>{eyebrow}</Eyebrow> : null}
          <h1
            id={titleId}
            ref={titleRef}
            tabIndex={-1}
            className="hyphens-auto text-[1.9rem] text-ink outline-none [overflow-wrap:anywhere] sm:text-[2.3rem]"
          >
            {title}
          </h1>
        </header>
        {speech ? (
          <CompanionSays mood={mood} size={companionSize} text={speechText} className={WRAPPING_SPEECH}>
            {speech}
          </CompanionSays>
        ) : null}
        {children ? <div className="space-y-5">{children}</div> : null}
      </div>
      <div ref={footerRef} className="sticky bottom-0 -mx-4 mt-auto border-t border-line/50 bg-bg/90 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6">
        {/* Sur un téléphone, « Retour », « Passer » et le bouton principal ne tiennent pas sur une seule rangée : ils passent à
            la ligne plutôt que de pousser le bouton principal hors de l'écran. */}
        <div className={cn('mx-auto flex w-full flex-wrap items-center justify-between gap-x-3 gap-y-2', width)}>
          <div>
            {onBack ? (
              <Button variant="ghost" size="md" icon={<ArrowLeft />} onClick={onBack}>
                {backLabel}
              </Button>
            ) : null}
          </div>
          <div className="ml-auto flex flex-wrap items-center justify-end gap-2 sm:gap-3">
            {onSkip ? (
              <Button variant="ghost" size="md" onClick={onSkip}>
                {skipLabel}
              </Button>
            ) : null}
            {primary ? (
              <Button
                variant="primary"
                size={size}
                // Le gros bouton de l'Explorateur ne dépasse jamais l'écran : des marges réduites sur un téléphone, et son
                // texte peut passer à la ligne.
                className="max-w-full max-sm:gap-2 max-sm:px-4"
                icon={primary.icon}
                iconRight={primary.iconRight}
                sound={primary.sound}
                disabled={primary.disabled}
                hint={primary.disabled ? undefined : 'Entrée'}
                onClick={primary.onClick}
              >
                {primary.label}
              </Button>
            ) : null}
          </div>
        </div>
      </div>
    </section>
  );
}
