'use client';

/**
 * Un seul arrêt de tabulation pour une rangée de parts ou de graduations, et les flèches pour passer de l'une à
 * l'autre (Maison, Fin pour les extrémités). Évite 48 arrêts de Tab pour une bande de fractions.
 */

import { useRef, useState, type KeyboardEvent } from 'react';

export function useRoving(count: number) {
  const [active, setActive] = useState(0);
  const refs = useRef<Array<HTMLElement | SVGElement | null>>([]);
  const current = Math.min(active, Math.max(0, count - 1));

  return {
    tabIndexFor: (index: number) => (index === current ? 0 : -1),
    setRef: (index: number) => (el: HTMLElement | SVGElement | null) => {
      refs.current[index] = el;
    },
    onFocus: (index: number) => () => setActive(index),
    onKeyDown: (index: number) => (event: KeyboardEvent) => {
      let next = index;
      if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = Math.min(count - 1, index + 1);
      else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = Math.max(0, index - 1);
      else if (event.key === 'Home') next = 0;
      else if (event.key === 'End') next = count - 1;
      else return;
      event.preventDefault();
      setActive(next);
      refs.current[next]?.focus();
    },
  };
}
