'use client';

/**
 * La télécommande (touches F1 à F6) : l'enfant corrige le Précepteur en 1 clic, sans se justifier.
 * Le retour est immédiat (< 200 ms), court, dans le vocabulaire de son univers, et annulable.
 *
 * Quand les six touches sont disponibles, trois commandes restent sur une rangée.
 * Les aides F2 à F5 sont regroupées dans une feuille. Les raccourcis restent disponibles au clavier.
 * Le retour s’affiche en haut pour ne jamais recouvrir la réponse.
 *
 * Au doigt (écran tactile sans souris), les repères « F1 » à « F6 » ne s'affichent pas : un téléphone ou une tablette n'a pas ces
 * touches, et leurs pastilles élargissaient la pilule au point de la faire passer sur deux rangées (120 px au lieu de 60 au début
 * d'une mission sur un téléphone de 375 px, par-dessus « C'est parti »). La pilule garde ses touches sur UNE rangée : une touche
 * trop étroite passe son libellé à la ligne au lieu de descendre sous sa voisine. Le nom lu (« touche F1 ») reste pour le clavier.
 */

import { AnimatePresence, motion } from 'framer-motion';
import { Hand, LifeBuoy, Rocket, Scissors, Shuffle, Undo2 } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import type { RemoteKeyId } from '@/engines/hardware-ergonomics/remote-f1-f6';
import { selectVisibleMissionBluff, usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { useAgeUi, useByAge } from '@/ui/age';
import { cn } from '@/ui/cn';
import { useMotionTokens, useUiSound } from '@/ui/hooks';
import { createPortal } from 'react-dom';
import { Sheet, useFocusRescue } from '@/ui/kit/Controls';
import { answerIsOwn } from '@/ui/mission/own';
import { isModalOpen, releaseFocusAfterPointer } from '@/ui/mission-end/shared';
import { PICTOS } from '@/ui/pictos';
import { useUnivers, type UniversVocabulary } from '@/ui/univers';

interface RemoteButton {
  key: RemoteKeyId;
  icon: ReactNode;
  label: { explorateur: string; aventurier: string; pilote: string };
  meaning: string;
}

/** Durée d'affichage du retour de la télécommande. */
export const TOAST_MS = 3000;

/**
 * Les touches qu'une page n'écoute pas : grisées au lieu de promettre un effet (« On change d'angle : je te le montre avec un schéma »)
 * qu'aucun écran ne produit. Les constantes servent d'identité stable à la liste (le clavier se ré-abonne quand elle change).
 */
export const REMOTE_KEYS_ALL: RemoteKeyId[] = ['F1', 'F2', 'F3', 'F4', 'F5', 'F6'];
export const REMOTE_KEYS_AFTER_F1: RemoteKeyId[] = ['F2', 'F3', 'F4', 'F5', 'F6'];

export const REMOTE_BUTTONS: RemoteButton[] = [
  {
    key: 'F1',
    icon: <Scissors />,
    label: { explorateur: 'Trop de mots', aventurier: 'Texte plus court', pilote: 'Plus court' },
    meaning: 'Garder seulement l’essentiel.',
  },
  {
    key: 'F2',
    icon: <Shuffle />,
    label: { explorateur: 'Montre autrement', aventurier: 'Autre explication', pilote: 'Autre explication' },
    meaning: 'Voir un schéma ou un exemple.',
  },
  {
    key: 'F3',
    icon: <Rocket />,
    label: { explorateur: 'Aide-moi à commencer', aventurier: 'Aide au départ', pilote: 'Début de réponse' },
    meaning: 'Voir comment commencer.',
  },
  {
    key: 'F4',
    icon: <Hand />,
    label: { explorateur: 'Ma main est fatiguée', aventurier: 'Moins écrire', pilote: 'Moins écrire' },
    meaning: 'Choisir des étiquettes ou utiliser le micro.',
  },
  {
    key: 'F5',
    icon: PICTOS.modeFocus,
    label: { explorateur: 'Je me débrouille', aventurier: 'Au calme', pilote: 'Au calme' },
    meaning: 'Moins de messages à l’écran, pour réfléchir tranquille.',
  },
  {
    key: 'F6',
    // Le pictogramme de F6 est celui du registre (K4, C-14) : le même bouclier à l'annonce du Mode Détective et au dossier du bluff.
    icon: PICTOS.f6,
    label: { explorateur: 'C’est faux !', aventurier: 'Une erreur ?', pilote: 'Je doute' },
    meaning: 'Signaler un piège ou une erreur.',
  },
];

export function isExtraHelp(button: RemoteButton) {
  return button.key !== 'F1' && button.key !== 'F6';
}

// F3 insère des éléments dans les réponses libres et les exercices importés.
// Seules les activités qui affichent un vrai duel doivent annoncer « A ou B ».
function feedbackFor(
  key: RemoteKeyId,
  univers: UniversVocabulary,
  f6Feedback?: string,
  start: 'insert' | 'duel' | 'hint' = 'hint'
): string {
  switch (key) {
    case 'F1':
      return 'Je garde l’essentiel.';
    case 'F2':
      return 'Regarde le schéma.';
    case 'F3':
      if (start === 'insert') return 'Choisis un élément pour l’ajouter à ta réponse.';
      if (start === 'duel') return `${univers.starterLabel} : choisis juste A ou B pour démarrer.`;
      return 'Commence par une idée. Tu pourras la compléter.';
    case 'F4':
      return 'Choisis des mots ou utilise le micro.';
    case 'F5':
      return 'Je te laisse réfléchir au calme.';
    case 'F6':
      return f6Feedback ?? 'Tu peux douter. Quel passage veux-tu vérifier ?';
  }
}

export function RemoteDock({ className, disabledKeys = [] }: { className?: string; disabledKeys?: RemoteKeyId[] }) {
  const triggerRemoteKey = usePrecepteurStore((s) => s.triggerRemoteKey);
  const clearRemoteDirective = usePrecepteurStore((s) => s.clearRemoteDirective);
  const lastRemoteTrigger = usePrecepteurStore((s) => s.lastRemoteTrigger);
  const bluffVisible = usePrecepteurStore(s => Boolean(selectVisibleMissionBluff(s)));
  const { band, navLabels } = useAgeUi();
  const byAge = useByAge();
  const univers = useUnivers();
  const play = useUiSound();
  const motionTokens = useMotionTokens();
  const [more, setMore] = useState(false);
  const moreButton = useRef<HTMLButtonElement>(null);
  const [toast, setToast] = useState<string | null>(null);
  // « Annuler » disparaît quand on l'active (plus rien à annuler) : le focus va à la touche qu'il annulait, et à défaut au cadre de
  // la télécommande, jamais à la page (le clavier de l'enfant repartait du haut de l'écran).
  const dockRef = useRef<HTMLElement>(null);
  const keyButtons = useRef<Partial<Record<RemoteKeyId, HTMLButtonElement | null>>>({});
  useFocusRescue(dockRef);

  const press = useCallback(
    (key: RemoteKeyId) => {
      if (disabledKeys.includes(key)) return;
      play('pick');
      // Un doute sur une vraie réponse ne doit ni modifier la consigne ni compter comme un bluff.
      if (key === 'F6' && !bluffVisible &&
          !window.dispatchEvent(new Event('precepteur:review-step',{cancelable:true}))) {
        setToast(null);
        return;
      }
      triggerRemoteKey(key);
      const state = usePrecepteurStore.getState();
      const mission = state.ferryHoldMissions.find((m) => m.missionId === state.activeMissionId);
      const step = mission?.steps[state.activeStepIndex];
      const start = !mission || !step?.planAHighEnergy.magneticBricks.length ? 'hint'
        : mission.aidsSource === 'agent' || answerIsOwn(mission, step) ? 'insert'
        : step.planAHighEnergy.magneticBricks.length > 1 ? 'duel' : 'hint';
      setToast(feedbackFor(key, univers, state.lastRemoteTrigger?.childFeedbackMessage, start));
    },
    [disabledKeys, play, triggerRemoteKey, univers, bluffVisible]
  );

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      // Ctrl + F5 (recharger), Alt + F4 (fermer)… sont des raccourcis du navigateur : ils ne touchent pas la télécommande.
      if (event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
      const match = /^F([1-6])$/.exec(event.key);
      if (!match) return;
      const key = `F${match[1]}` as RemoteKeyId;
      // Une touche désactivée, ou une feuille ouverte par-dessus (« Respire avec moi », « Ambiance sonore », la pause mouvement : la
      // télécommande derrière n'est pas à l'enfant à ce moment-là), ne fait rien. La touche reste à l'écran de l'enfant : F1 n'ouvre pas l'aide
      // du navigateur, F3 sa recherche, F6 sa barre d'adresse (où les touches tapées ensuite partaient). Seule F5 reste au navigateur : recharger.
      if (disabledKeys.includes(key) || isModalOpen()) {
        if (key !== 'F5') event.preventDefault();
        return;
      }
      event.preventDefault();
      // Une touche maintenue ne compte qu'une fois (la répétition du clavier ferait passer F6 pour un appui trop rapide).
      if (event.repeat) return;
      press(key);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [disabledKeys, press]);

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), TOAST_MS);
    return () => window.clearTimeout(id);
  }, [toast]);

  const activeKey = lastRemoteTrigger?.key;
  const enabledButtons = REMOTE_BUTTONS.filter((button) => !disabledKeys.includes(button.key));
  const secondary = enabledButtons.filter(isExtraHelp);
  const hasUndo = Boolean(activeKey && activeKey !== 'F6');
  const showBar = enabledButtons.length > 0 || hasUndo;
  const isCompactPill = enabledButtons.length < REMOTE_BUTTONS.length;

  // L'aide demandée s'affiche elle-même dans l'exercice. L'annonce reste
  // disponible aux lecteurs d'écran sans masquer le schéma ni l'amorce.
  const inContext = !isCompactPill && (activeKey === 'F1' || activeKey === 'F2' || activeKey === 'F3' || activeKey === 'F4');
  const visibleButtons = isCompactPill ? enabledButtons : enabledButtons.filter(button => !secondary.includes(button));

  // Un changement d’étape peut retirer des aides pendant que la feuille est ouverte.
  useEffect(() => {
    if (isCompactPill) setMore(false);
  }, [isCompactPill]);

  return (
    <div className={cn('relative', isCompactPill && 'flex justify-center', className)}>
      {/* La zone d'état existe avant le retour (vide) : un retour inséré avec sa zone n'était pas annoncé de façon fiable aux
          lecteurs d'écran. Le retour, lui, entre et sort dans la zone. */}
      <div role="status" aria-live="polite">
        {inContext && toast && <span className="sr-only">{toast}</span>}
        <AnimatePresence>
          {!inContext && toast ? (
            // Sous l'en-tête (jamais au-dessus de la télécommande) : les boutons de réponse restent à découvert.
            <motion.div
              initial={{ opacity: 0, y: motionTokens.calm ? 0 : -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: motionTokens.base }}
              className="pointer-events-none fixed left-1/2 top-[calc(var(--focus-header-h,4.6rem)_+_0.5rem)] z-40 w-[min(92vw,34rem)] -translate-x-1/2 rounded-card border border-line bg-raised px-4 py-2.5 text-[0.95rem] text-ink shadow-lift"
            >
              {toast}
            </motion.div>
          ) : null}
        </AnimatePresence>
      </div>
      {showBar ? (
        <nav
          ref={dockRef}
          data-compact={isCompactPill || undefined}
          tabIndex={-1}
          aria-label="Mes aides"
          data-remote-dock=""
          className={
            isCompactPill
              ? 'pointer-events-auto inline-flex max-w-full flex-nowrap items-center justify-center gap-1 rounded-full border border-line/80 bg-surface/95 px-1.5 py-1 shadow-soft backdrop-blur'
              : cn('pointer-events-auto grid gap-[3px] overflow-x-auto rounded-[calc(var(--r-card)*0.9)] border border-line/80 bg-surface/95 p-[3px] shadow-soft backdrop-blur sm:flex sm:items-stretch sm:gap-1 sm:p-1',
                hasUndo ? 'grid-cols-4' : 'grid-cols-3')
          }
        >
          {!isCompactPill && (
            <button type="button" ref={moreButton} aria-haspopup="dialog" aria-expanded={more}
              onClick={() => setMore(true)}
              className={cn('press tap flex min-w-0 flex-col items-center justify-center gap-0.5 rounded-btn px-[3px] py-1 text-[0.72rem] font-semibold leading-tight [overflow-wrap:anywhere] text-ink-soft sm:min-w-[5rem] sm:flex-1 sm:px-2',
                secondary.some(button => button.key === activeKey) && 'bg-accent-soft text-ink ring-2 ring-accent/50')}>
              <LifeBuoy aria-hidden className="size-5" />
              Mes aides
            </button>
          )}
          {visibleButtons.map((button) => {
            const isActive = activeKey === button.key && button.key !== 'F6';
            const isDetective = button.key === 'F6' && bluffVisible;
            return (
              <button
                key={button.key}
                ref={(element) => {
                  keyButtons.current[button.key] = element;
                }}
                type="button"
                onClick={(event) => {
                  press(button.key);
                  // Après un clic à la souris, Entrée peut valider la réponse. Au clavier, le focus reste sur la touche.
                  releaseFocusAfterPointer(event);
                }}
                // F6 (« Bluff ») est un geste, pas un réglage qui reste : jamais « bouton à bascule » (il était lu « non enfoncé » en permanence).
                aria-pressed={button.key === 'F6' ? undefined : isActive}
                aria-label={`${button.label[band]} (touche ${button.key})`}
                title={`${button.label[band]} : ${button.meaning} (touche ${button.key})`}
                className={cn(
                  isCompactPill
                    ? 'press tap group relative inline-flex min-w-0 cursor-pointer flex-row items-center justify-center gap-2 rounded-full px-2.5 py-1 text-center transition-colors sm:px-3.5'
                    : 'press tap group relative flex min-w-0 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-btn px-[3px] py-1 text-center transition-colors sm:min-w-[3.2rem] sm:flex-1 sm:px-1.5',
                  'text-ink-soft hover:bg-accent-soft hover:text-ink',
                  isActive && 'bg-accent-soft text-ink ring-2 ring-accent/50',
                  isDetective && 'text-buoy'
                )}
              >
                <span className={isCompactPill ? 'shrink-0 [&>svg]:size-4' : '[&>svg]:size-5'}>{button.icon}</span>
                {navLabels ? (
                  <span
                    className={
                      isCompactPill
                        ? 'min-w-0 text-balance hyphens-auto text-[0.78rem] font-semibold leading-tight [overflow-wrap:anywhere]'
                        : 'min-w-0 text-balance text-[0.7rem] font-semibold leading-tight [overflow-wrap:anywhere] lg:text-[0.74rem]'
                    }
                  >
                    {button.label[band]}
                  </span>
                ) : null}
                {isCompactPill ? (
                  <span aria-hidden="true" data-touche-clavier="" className="rounded-full bg-ink/8 px-1.5 py-0.5 text-[0.64rem] font-bold leading-none text-ink-faint max-sm:hidden pointer-coarse:hidden">
                    {button.key}
                  </span>
                ) : (
                  <span aria-hidden="true" data-touche-clavier="" className="absolute right-0.5 top-0 rounded px-1 text-[0.62rem] font-bold text-ink-faint max-sm:hidden pointer-coarse:hidden">
                    {button.key}
                  </span>
                )}
                {isDetective ? (
                  <span
                    className={isCompactPill ? 'size-2 shrink-0 rounded-full bg-buoy' : 'absolute left-1.5 top-1.5 size-2 rounded-full bg-buoy'}
                    aria-hidden="true"
                  />
                ) : null}
              </button>
            );
          })}
          {hasUndo && activeKey ? (
            <button
              type="button"
              onClick={(event) => {
                play('soft');
                // Avant que « Annuler » ne disparaisse : au clavier, le focus va à la touche qu'il annule. À la souris, il ne va pas sur une touche
                // (Entrée, qui valide la réponse, la rejouerait : la consigne annulée revenait) : le filet de la télécommande le garde.
                if (event.detail === 0) {
                  const target = keyButtons.current[activeKey];
                  if (target && getComputedStyle(target).display !== 'none') target.focus();
                  else moreButton.current?.focus();
                }
                clearRemoteDirective();
                setToast(byAge({ aventurier: 'C’est reparti comme avant.', pilote: 'Réglage annulé.' }));
              }}
              className={
                isCompactPill
                  ? 'press tap inline-flex min-w-0 cursor-pointer flex-row items-center justify-center gap-1.5 rounded-full px-3 py-1 text-ink-faint hover:bg-ink/5 hover:text-ink'
                  : 'press tap flex min-w-0 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-btn px-[3px] py-1 text-ink-soft hover:bg-ink/5 hover:text-ink sm:min-w-[3.4rem] sm:px-2 sm:py-0'
              }
              title="Revenir comme avant"
            >
              <Undo2 className={isCompactPill ? 'size-4 shrink-0' : 'size-5'} />
              {navLabels ? <span className="min-w-0 text-[0.72rem] font-semibold [overflow-wrap:anywhere]">Annuler</span> : null}
            </button>
          ) : null}
        </nav>
      ) : null}
      {!isCompactPill && <RemoteHelpSheet open={more} buttons={secondary} activeKey={activeKey}
        onClose={() => setMore(false)} onPick={press} />}
    </div>
  );
}

/** La découverte et les devoirs ouvrent exactement les mêmes choix.
 * Seul le devoir transmet le geste au moteur d’aide. */
export function RemoteHelpSheet({ open, buttons, activeKey, onClose, onPick }: {
  open: boolean;
  buttons: RemoteButton[];
  activeKey?: RemoteKeyId;
  onClose: () => void;
  onPick: (key: RemoteKeyId) => void;
}) {
  const { band } = useAgeUi();
  if (typeof document === 'undefined') return null;
  return createPortal(
    <Sheet open={open} onClose={onClose} title="Quelle aide veux-tu ?" size="sm">
      <div className="grid gap-2">
        {buttons.map(button => (
          <button key={button.key} type="button" aria-pressed={button.key === activeKey}
            onClick={() => { onClose(); onPick(button.key); }}
            className="tap flex items-center gap-3 rounded-btn border border-line bg-raised p-3 text-left aria-pressed:bg-accent-soft">
            <span aria-hidden className="shrink-0 text-accent [&>svg]:size-5">{button.icon}</span>
            <span className="min-w-0 flex-1">
              <strong className="block">{button.label[band]}</strong>
              <span className="block text-sm text-ink-soft">{button.meaning}</span>
            </span>
            <kbd className="rounded-btn bg-ink/5 px-2 py-1 text-xs max-sm:hidden pointer-coarse:hidden">{button.key}</kbd>
          </button>
        ))}
      </div>
    </Sheet>,
    document.body
  );
}
