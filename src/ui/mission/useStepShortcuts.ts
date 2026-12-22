'use client';

/**
 * Raccourcis clavier de l'étape, hors des champs de saisie :
 * 1/2/3… posent l'étiquette correspondante, Entrée valide (quand aucun bouton n'a le focus). Rien n'agit derrière une feuille ouverte.
 * On lit toujours la dernière version des fonctions, sans réinstaller l'écouteur à chaque rendu.
 */

import { useEffect, useRef } from 'react';
import { isIdleKeyTarget, isSheetOpen } from '@/ui/bienvenue/keys';

/** Les touches 1 à 5 de la rangée du haut ET du pavé numérique (sur la touche PHYSIQUE, comme dans le reste de l'application). */
const SHORTCUT_KEYS = ['1', '2', '3', '4', '5'];

export function shortcutKey(index: number): string | undefined {
  return SHORTCUT_KEYS[index];
}

/** Position (0 à 4) du choix que désigne la touche, ou -1 si ce n'est pas un chiffre de 1 à 5. */
export function shortcutIndex(code: string): number {
  const match = /^(?:Digit|Numpad)([0-9])$/.exec(code);
  return match ? SHORTCUT_KEYS.indexOf(match[1]) : -1;
}

export function useStepShortcuts({
  bricks,
  shortcuts,
  pick,
  submit,
}: {
  bricks: string[];
  /** Les touches 1/2/3 sont actives (directive d'espace de travail). */
  shortcuts: boolean;
  pick: (brick: string) => void;
  submit: () => void;
}) {
  const live = useRef({ bricks, shortcuts, pick, submit });
  useEffect(() => {
    live.current = { bricks, shortcuts, pick, submit };
  });

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
      // Une feuille est ouverte par-dessus l'étape (pause mouvement, atterrissage, énoncé) : ses touches lui appartiennent.
      if (isSheetOpen()) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest?.('[data-study-document], [data-full-instruction]')) return;
      if (event.key === 'Enter') {
        // Rien n'a le focus, ou seulement le titre de l'étape (où il arrive à chaque nouvelle étape) : Entrée valide.
        if (isIdleKeyTarget(target)) {
          event.preventDefault();
          live.current.submit();
        }
        return;
      }
      const inField = target && (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || target.isContentEditable);
      if (inField || !live.current.shortcuts) return;
      const index = shortcutIndex(event.code);
      if (index >= 0 && index < live.current.bricks.length) {
        event.preventDefault();
        live.current.pick(live.current.bricks[index]);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}
