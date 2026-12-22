'use client';

import { useEffect, useRef } from 'react';

/** Une colonne trop haute doit défiler avec le texte. Sinon ses derniers boutons
 * resteraient hors de portée jusqu'au bas de la page, surtout en gros caractères. */
export function useStudyPin() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const column = ref.current;
    const main = column?.closest('main');
    if (!column || !main || typeof ResizeObserver === 'undefined') return;
    const measure = () => {
      const room = Math.min(main.clientHeight, window.innerHeight - main.getBoundingClientRect().top - window.scrollY);
      column.toggleAttribute('data-pinned', column.offsetHeight + 20 <= room);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(column);
    observer.observe(main);
    window.addEventListener('resize', measure);
    measure();
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, []);
  return ref;
}
