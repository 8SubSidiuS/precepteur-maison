'use client';

import { AnimatePresence, motion } from 'framer-motion';
import { Volume2, VolumeX } from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';
import { useProfileStore } from '@/stores/useProfileStore';
import { useAgeUi } from '@/ui/age';
import { isSheetOpen } from '@/ui/bienvenue/keys';
import { cn } from '@/ui/cn';
import { useMotionTokens } from '@/ui/hooks';
import { useSpeaker, type SpeechContent } from '@/ui/lib/speech';
import { Companion, type CompanionMood } from '@/ui/kit/Companion';
import type { MascotScene } from '@/ui/mascotte/contract';
import { useUnivers } from '@/ui/univers';

// Seule une demande explicite (« Lis-la-moi ») peut passer outre la préférence automatique.
export type StartReading = boolean | 'requested';

/** Bouton « Lis-moi » : lecture à voix haute d'un texte (multimodalité CUA). */
export function ReadAloudButton({
  text,
  language,
  partLanguages,
  className,
  label = 'Lis-moi',
  about,
  compact,
  privateText,
  beforeRead,
  autoRead,
}: {
  text: SpeechContent;
  language?: 'en'|'fr';
  partLanguages?: readonly ('en'|'fr'|undefined)[];
  className?: string;
  label?: string;
  /**
   * Ce que le bouton lit (« la carte de la leçon », « escale 1, Les 4 Ingrédients »), quand un écran en porte plusieurs : leur nom
   * accessible dit alors lequel, et commence toujours par le mot écrit sur le bouton (WCAG 2.5.3, commande vocale).
   */
  about?: string;
  compact?: boolean;
  privateText?: boolean;
  beforeRead?: () => void;
  /**
   * Lit aussi le texte tout seul dès qu'il apparaît (lecture automatique allumée). À réserver au texte principal d'un écran
   * (la consigne d'un outil), un seul par écran : deux lectures automatiques se couperaient.
   */
  autoRead?: StartReading;
}) {
  const readAloudOn = useProfileStore((s) => s.readAloudOn);
  const { speaking, say, stop, supported, unavailable } = useSpeaker({ privateText });
  const automatic = useProfileStore((s) => s.autoReadOn);
  const control = useRef<HTMLButtonElement>(null);
  // Une liste reconstruite au rendu ne doit ni couper ni relancer la lecture en cours.
  const readingKey = JSON.stringify([language, partLanguages, text]);
  const last = useRef<string | null>(null);
  const requested = useRef(false);
  // Même bouton pour le départ et l’arrêt. Une nouvelle préférence ou un changement
  // de vitesse ne relance jamais une consigne déjà présentée.
  useEffect(() => {
    if (!text.length || readingKey === last.current) return;
    last.current = readingKey;
    requested.current = autoRead === 'requested';
    if (!readAloudOn || !supported || !autoRead || (autoRead !== 'requested' && !automatic)) return;
    if (document.hidden || (isSheetOpen() && !control.current?.closest('[role=dialog]'))) return;
    if (autoRead !== 'requested' && document.activeElement?.matches('textarea, input, [contenteditable=true]')) return;
    say(text, undefined, language, language === 'en', partLanguages);
  }, [text, language, partLanguages, readingKey, autoRead, automatic, readAloudOn, supported, say]);
  useEffect(() => () => {
    last.current = null;
    stop();
  }, [readingKey, stop]);

  useEffect(() => {
    if (!speaking) return;
    if (!readAloudOn) { stop(); return; }
    const hide = () => { if (document.hidden) stop(); };
    const choose = (event: Event) => {
      const target = event.target;
      if (target instanceof Element && !control.current?.contains(target) && !target.closest('[data-reading-navigation]') &&
          target.closest('button, a, summary, [role=button], [role=radio]')) stop();
    };
    const typing = (event: Event) => {
      if (event.target instanceof Element && event.target.closest('textarea, input:not([type=range]), [contenteditable=true]')) stop();
    };
    document.addEventListener('visibilitychange', hide);
    document.addEventListener('click', choose, true);
    document.addEventListener('input', typing, true);
    return () => {
      document.removeEventListener('visibilitychange', hide);
      document.removeEventListener('click', choose, true);
      document.removeEventListener('input', typing, true);
    };
  }, [readAloudOn, speaking, stop]);
  if (!readAloudOn || !supported) return null;
  const retry = unavailable && requested.current;
  return (
    <button
      ref={control}
      type="button"
      onClick={(event) => {
        // Au clic souris ou au doigt, le focus quitte le bouton : Entrée valide ensuite « Étape suivante » ou « Valider » au lieu
        // de relancer la lecture. Au clavier (détail 0), le focus reste, pour qui navigue sans souris.
        if (event.detail > 0) event.currentTarget.blur();
        if (speaking) {
          stop();
        } else {
          requested.current = true;
          beforeRead?.();
          say(text, undefined, language, false, partLanguages);
        }
      }}
      aria-label={speaking ? 'Arrêter la lecture' : retry ? 'Voix indisponible · Réessayer ' + (about ?? label) : `${label} à voix haute${about ? ` : ${about}` : ''}`}
      className={cn(
        // `max-w-full` : un libellé long (« Lis la consigne ») ne dépasse jamais de la bulle ou de la carte qui le porte.
        'press tap inline-flex max-w-full shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-chip border border-line bg-raised px-3 py-1.5 text-[0.8rem] font-medium text-ink-soft transition-colors hover:border-accent hover:text-ink',
        speaking && 'border-accent bg-accent-soft text-ink',
        compact && 'px-2',
        className
      )}
    >
      {speaking ? <VolumeX className="size-4" /> : <Volume2 className="size-4" />}
      {/* Le mot visible fait partie du nom accessible (« Arrêter » dans « Arrêter la lecture ») : la commande vocale « clique sur Arrêter » marche. */}
      {retry && <span aria-live="polite">Voix indisponible · Réessayer</span>}
      {compact || retry ? null : <span className="min-w-0 break-words">{speaking ? 'Arrêter' : label}</span>}
    </button>
  );
}

/**
 * Le compagnon qui parle : une bulle courte (≤ 2 phrases), lecture vocale possible.
 * Une bulle attend le geste de l’enfant, même si son texte change.
 * Sa mascotte est celle qui réagit aux signaux du bus et porte la voix (une seule qui bouge à l'écran).
 */
export function CompanionSays({
  children,
  text,
  mood = 'calme',
  size,
  className,
  autoRead,
  action,
  scene,
  readAbout,
}: {
  children: ReactNode;
  /** Version texte brut pour la lecture vocale (sinon pas de bouton Lis-moi). */
  text?: string;
  /**
   * Ce que lit le bouton Lis-moi de cette bulle (« la phrase à corriger »), à donner quand une même page porte deux bulles : le
   * nom du bouton le dit, après son mot visible (voir `ReadAloudButton`).
   */
  readAbout?: string;
  mood?: CompanionMood;
  size?: number;
  className?: string;
  /** Réservé à la consigne principale d’une étape guidée. */
  autoRead?: StartReading;
  action?: ReactNode;
  /** Force la scène de la mascotte (ex. `moment` sur une célébration rendue dans le Mode Bulle). */
  scene?: MascotScene;
}) {
  const companion = useProfileStore((s) => s.companion);
  const { companionStyle } = useAgeUi();
  const univers = useUnivers();
  const motionTokens = useMotionTokens();
  const avatarSize = size ?? (companionStyle === 'grand' ? 88 : 60);

  return (
    // La bulle descend sous le compagnon dès qu'elle aurait moins de 13 rem de large (téléphone de 320 px, texte agrandi,
    // palier Explorateur : compagnon de 88 px) : sinon son bouton « Lis-moi » dépassait de l'écran. Sur un écran large,
    // rien ne change : la bulle reste à côté du compagnon.
    <div className={cn('companion-line flex flex-wrap items-end gap-3', className)}>
      {companion.visible ? (
        <Companion mood={mood} size={avatarSize} univers={univers.id} scene={scene} reactive voice className="mb-1" />
      ) : null}
      <AnimatePresence initial={false} mode="wait">
        <motion.div
          key={text ?? 'bulle'}
          initial={{ opacity: 0, y: motionTokens.calm ? 0 : 6, scale: motionTokens.calm ? 1 : 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: motionTokens.base }}
          className="relative min-w-0 flex-[1_1_13rem] break-words rounded-[calc(var(--r-card)*0.9)] rounded-bl-md border border-line/70 bg-raised px-4 py-3 shadow-soft"
        >
          <div className="reading text-[1.02rem] leading-relaxed text-ink">{children}</div>
          {text || action ? (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {text ? <ReadAloudButton text={text} about={readAbout} autoRead={autoRead} /> : null}
              {action}
            </div>
          ) : null}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
