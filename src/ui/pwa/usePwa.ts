'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import { serverReachable } from './serverReachable';
import { getPwaServerSnapshot, getPwaSnapshot, subscribePwa, type PwaSnapshot } from './pwaStore';

/** État de l'application installable (service worker, mise à jour en attente, invite d'installation). */
export function usePwa(): PwaSnapshot {
  return useSyncExternalStore(subscribePwa, getPwaSnapshot, getPwaServerSnapshot);
}

/** Confirme une coupure annoncée par le navigateur avec une requête réseau sans cache. */
export function useOnlineStatus(): boolean {
  const [online, setOnline] = useState(true);
  useEffect(() => {
    let generation = 0;
    let pending = false;
    let timer: number | undefined;
    const check = () => {
      window.clearTimeout(timer);
      if (navigator.onLine !== false) {
        generation++;
        pending = false;
        setOnline(true);
        return;
      }
      if (document.hidden || pending) return;
      const attempt = ++generation;
      pending = true;
      void serverReachable().then(reachable => {
        if (attempt !== generation) return;
        pending = false;
        setOnline(reachable);
        // Chrome peut garder le même signal après une reconnexion.
        if (!document.hidden) timer = window.setTimeout(check, 30_000);
      });
    };
    check();
    window.addEventListener('online', check);
    window.addEventListener('offline', check);
    window.addEventListener('pageshow', check);
    document.addEventListener('visibilitychange', check);
    return () => {
      generation++;
      window.clearTimeout(timer);
      window.removeEventListener('online', check);
      window.removeEventListener('offline', check);
      window.removeEventListener('pageshow', check);
      document.removeEventListener('visibilitychange', check);
    };
  }, []);
  return online;
}
