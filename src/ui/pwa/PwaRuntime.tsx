'use client';

import { usePathname } from 'next/navigation';
import { useEffect } from 'react';
import { checkForPwaUpdate, reportVisitedPage, startPwaRuntime } from './pwaStore';

/**
 * Démarre l'application installable une fois par chargement : invite d'installation gardée pour
 * les réglages, service worker enregistré en production seulement. Ne rend rien.
 * À chaque page affichée, il la signale au worker (qui la relit à part pour le hors-ligne) : le
 * worker n'intercepte jamais la navigation en ligne, c'est la page qui l'informe.
 */
export function PwaRuntime() {
  const pathname = usePathname();
  useEffect(() => {
    startPwaRuntime();
  }, []);
  // Un peu après l'affichage : la page d'abord, la copie pour le hors-ligne ensuite.
  useEffect(() => {
    checkForPwaUpdate();
    const timer = window.setTimeout(reportVisitedPage, 2000);
    return () => window.clearTimeout(timer);
  }, [pathname]);
  return null;
}
