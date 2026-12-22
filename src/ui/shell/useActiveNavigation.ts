'use client';

import { useEffect, useRef } from 'react';

/** Après une navigation ou un redimensionnement, montrer la rubrique active.
 * Seul le menu se décale. Ne jamais faire défiler la page ni prendre le focus. */
export function revealCurrentLink(menu: HTMLElement, current: 'page' | 'location' = 'page') {
  const link = menu.querySelector<HTMLElement>(`[aria-current="${current}"]`);
  if (!link || !menu.clientHeight || menu.scrollHeight <= menu.clientHeight) return;
  const frame = menu.getBoundingClientRect();
  const box = link.getBoundingClientRect();
  if (box.top < frame.top || box.bottom > frame.bottom) {
    menu.scrollTop += box.top - frame.top - Math.max(0, (menu.clientHeight - box.height) / 2);
  }
}

export function useActiveNavigation(path: string | undefined) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const menu = ref.current;
    if (!menu) return;
    const show = () => revealCurrentLink(menu);
    show();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(show);
    observer.observe(menu);
    for (const link of menu.children) observer.observe(link);
    return () => observer.disconnect();
  }, [path]);
  return ref;
}
