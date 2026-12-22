'use client';

import { createContext, useContext, useState, useSyncExternalStore, type ReactNode } from 'react';
import { useReadingSettings } from './useReadingSettings';

const StudyContext = createContext<{
  guided: boolean;
  setGuided: (guided: boolean) => void;
} | null>(null);

const wide = () => window.matchMedia?.('(min-width: 64rem)');
function subscribe(change: () => void) {
  const query = wide();
  query?.addEventListener?.('change', change);
  return () => query?.removeEventListener?.('change', change);
}
const isWide = () => wide()?.matches ?? false;
const server = () => false;

/** Sur ordinateur on peut suspendre la règle pour lire plusieurs blocs ensemble.
 * Ce choix reste dans la séance. Un masquage demandé par l'enfant est toujours respecté. */
export function StudyReading({ children, enabled }: { children: ReactNode; enabled: boolean }) {
  const desktop = useSyncExternalStore(subscribe, isWide, server);
  const [settings, , personal] = useReadingSettings();
  const [following, setFollowing] = useState<boolean>();
  const guided = settings.regle && (settings.mode === 'cacher' || (following ?? personal));
  return <StudyContext.Provider value={enabled && desktop ? { guided, setGuided: setFollowing } : null}>
    {children}
  </StudyContext.Provider>;
}

export const useStudyReading = () => useContext(StudyContext);
