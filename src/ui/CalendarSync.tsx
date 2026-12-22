'use client';

/**
 * Garde l'application à la date réelle : au chargement, au retour sur l'onglet et chaque minute,
 * le radar recompte les jours jusqu'aux contrôles et le « Mode direct ce soir » s'éteint le
 * lendemain. Un ordinateur resté ouvert (ou en veille) toute la nuit se remet ainsi à l'heure.
 */

import { useEffect } from 'react';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';

const TICK_MS = 60_000;

export function CalendarSync() {
  useEffect(() => {
    const tick = () => usePrecepteurStore.getState().syncWithCalendar();
    const onVisible = () => {
      if (document.visibilityState === 'visible') tick();
    };
    tick();
    const interval = window.setInterval(tick, TICK_MS);
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', tick);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', tick);
    };
  }, []);
  return null;
}
