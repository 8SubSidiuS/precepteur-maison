'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { Work } from './draft';

const MAX_HISTORY = 400;

/**
 * Écrit dans le travail de l'enfant en gardant de quoi revenir en arrière (Ctrl + Z, bouton « Annuler »).
 * Chaque geste (un chiffre écrit, une case effacée) est un pas en arrière possible. L'historique repart de zéro
 * quand le calcul change (`resetKey`).
 */
export function useWorkHistory(work: Work, write: (next: Work) => void, resetKey: string) {
  const latest = useRef(work);
  latest.current = work;
  const stack = useRef<Work[]>([]);
  const [depth, setDepth] = useState(0);

  useEffect(() => {
    stack.current = [];
    setDepth(0);
  }, [resetKey]);

  /** Change le travail. `remember: false` pour un changement qui ne doit pas pouvoir s'annuler. */
  const commit = useCallback(
    (change: (prev: Work) => Work, remember = true) => {
      const prev = latest.current;
      const next = change(prev);
      if (next === prev) return;
      if (remember) {
        stack.current.push(prev);
        if (stack.current.length > MAX_HISTORY) stack.current.shift();
        setDepth(stack.current.length);
      }
      latest.current = next;
      write(next);
    },
    [write]
  );

  const undo = useCallback(() => {
    const previous = stack.current.pop();
    if (!previous) return false;
    setDepth(stack.current.length);
    latest.current = previous;
    write(previous);
    return true;
  }, [write]);

  /** Repart de zéro : on peut encore annuler l'effacement lui-même. */
  const reset = useCallback(
    (empty: Work) => {
      stack.current.push(latest.current);
      if (stack.current.length > MAX_HISTORY) stack.current.shift();
      setDepth(stack.current.length);
      latest.current = empty;
      write(empty);
    },
    [write]
  );

  return { commit, undo, reset, canUndo: depth > 0 };
}
