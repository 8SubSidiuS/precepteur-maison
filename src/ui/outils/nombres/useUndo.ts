'use client';

/**
 * « Annuler » (Ctrl + Z) pour un état gardé ailleurs, par exemple le brouillon d'un outil.
 * L'historique ne vit que le temps de la visite : on revient en arrière sur ce qu'on vient de faire,
 * jamais sur ce qui était gardé d'une autre fois.
 */

import { useCallback, useRef, useState, type KeyboardEvent } from 'react';

type Setter<T> = (next: T | ((prev: T) => T)) => void;

export interface UndoApi<T> {
  /** Change l'état en gardant l'ancien pour « Annuler ». `coalesce` regroupe les frappes d'un même champ. */
  apply: (next: T | ((prev: T) => T), options?: { coalesce?: string }) => void;
  undo: () => boolean;
  canUndo: boolean;
  /** Oublie l'historique (après « Recommencer »). */
  forget: () => void;
  /** À mettre sur le conteneur de l'outil : Ctrl + Z annule, sauf dans un champ de texte (qui annule sa frappe). */
  onKeyDown: (event: KeyboardEvent<HTMLElement>) => void;
}

const COALESCE_MS = 1200;

export function useUndo<T>(set: Setter<T>, limit = 40): UndoApi<T> {
  const past = useRef<T[]>([]);
  const lastKey = useRef<string | null>(null);
  const lastAt = useRef(0);
  const [depth, setDepth] = useState(0);

  const apply = useCallback<UndoApi<T>['apply']>(
    (next, options) => {
      set((prev) => {
        const resolved = typeof next === 'function' ? (next as (p: T) => T)(prev) : next;
        if (Object.is(resolved, prev)) return prev;
        const now = Date.now();
        const sameRun = options?.coalesce !== undefined && lastKey.current === options.coalesce && now - lastAt.current < COALESCE_MS;
        if (!sameRun) {
          past.current.push(prev);
          if (past.current.length > limit) past.current.shift();
        }
        lastKey.current = options?.coalesce ?? null;
        lastAt.current = now;
        return resolved;
      });
      setDepth(past.current.length);
    },
    [set, limit]
  );

  const undo = useCallback(() => {
    const previous = past.current.pop();
    lastKey.current = null;
    if (previous === undefined) return false;
    set(previous);
    setDepth(past.current.length);
    return true;
  }, [set]);

  const forget = useCallback(() => {
    past.current = [];
    lastKey.current = null;
    setDepth(0);
  }, []);

  const onKeyDown = useCallback(
    (event: KeyboardEvent<HTMLElement>) => {
      if (!(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey || event.key.toLowerCase() !== 'z') return;
      const target = event.target as HTMLElement;
      if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable) return;
      if (undo()) event.preventDefault();
    },
    [undo]
  );

  return { apply, undo, canUndo: depth > 0, forget, onKeyDown };
}
