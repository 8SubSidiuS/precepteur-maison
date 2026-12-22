'use client';

import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import type { Box } from './layout';

/**
 * Taille réelle (px) d'un élément, remise à jour quand la fenêtre ou l'élément change de taille.
 * `null` tant qu'elle n'est pas connue (rendu serveur, élément sans dimension) : l'appelant a
 * alors une position de secours en %, et l'aire n'est jamais « vide ».
 */
export function useBoxSize<T extends HTMLElement>(): [RefObject<T | null>, Box | null] {
  const ref = useRef<T | null>(null);
  const [box, setBox] = useState<Box | null>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const rect = el.getBoundingClientRect();
      const next = rect.width > 0 && rect.height > 0 ? { w: Math.round(rect.width), h: Math.round(rect.height) } : null;
      setBox((prev) => (prev?.w === next?.w && prev?.h === next?.h ? prev : next));
    };
    measure();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    observer?.observe(el);
    window.addEventListener('resize', measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, []);

  return [ref, box];
}
