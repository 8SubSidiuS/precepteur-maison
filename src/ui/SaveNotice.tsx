'use client';
import { useEffect, useRef } from 'react';
import { activeChildStorageKey, retryStorageWrites } from '@/stores/childStorage';
import { useStorageHealth } from '@/stores/useStorageHealth';
import { CHILD_STORAGE_KEYS } from '@/stores/storageKeys';
import { Button } from '@/ui/kit';

export function usePendingWrite(...stores: ('progression' | 'outils')[]) {
  const health = useStorageHealth();
  return stores.some(store => {
    const key = activeChildStorageKey(CHILD_STORAGE_KEYS[store]);
    return !!key && health.keys.includes(key);
  });
}

export function SaveNotice({text}: {text:string}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const warn = (event:BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener('beforeunload', warn);
    ref.current?.scrollIntoView?.({block:'nearest'});
    return () => window.removeEventListener('beforeunload', warn);
  }, []);
  return <div ref={ref} className="scroll-mt-24 flex flex-wrap items-center gap-2 rounded-btn bg-cap-soft p-3 text-sm text-ink">
    <p role="alert" className="flex-1 basis-52">{text} Garde cette page ouverte.</p>
    <Button size="sm" onClick={()=>retryStorageWrites()}>Réessayer de sauvegarder</Button>
  </div>;
}
