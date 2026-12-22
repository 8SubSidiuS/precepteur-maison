'use client';

import { useCallback, useEffect, useState } from 'react';
import { localIsoDay } from '@/engines/daily-life/day-clock';

/**
 * Le jour de calendrier de l'appareil (`AAAA-MM-JJ`), tenu à jour : un formulaire laissé ouvert d'un soir à l'autre (onglet gardé, application
 * installée) figeait « aujourd'hui » à son ouverture et validait des dates par rapport à la veille. Relu chaque minute, au retour sur
 * l'onglet et à la reprise du focus. `null` avant le montage (le rendu serveur ne connaît pas la date de l'appareil). `refresh` relit tout de suite
 * (à appeler juste avant d'envoyer).
 */
export function useToday(): { todayIso: string | null; refresh: () => string } {
  const [todayIso, setTodayIso] = useState<string | null>(null);
  const refresh = useCallback(() => {
    const now = localIsoDay(new Date());
    setTodayIso(now);
    return now;
  }, []);

  useEffect(() => {
    refresh();
    const timer = window.setInterval(refresh, 60_000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', refresh);
    };
  }, [refresh]);

  return { todayIso, refresh };
}
