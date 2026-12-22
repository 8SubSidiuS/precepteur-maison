'use client';

import { useCallback, useMemo, type SetStateAction } from 'react';
import { useToolDraft } from '@/ui/outils/useToolDraft';
import { DEFAULT_SETTINGS, isReaderSettings, restoreReaderSettings, type ReaderSettings, type StoredReaderSettings } from './settings';

/** Migration à la lecture, sans perdre le texte, la position ni les réglages d'un ancien profil. */
export function useReadingSettings() {
  const [stored, setStored] = useToolDraft<StoredReaderSettings>('lecteur/reglages', DEFAULT_SETTINGS, isReaderSettings);
  const settings = useMemo(() => restoreReaderSettings(stored), [stored]);
  const setSettings = useCallback((next: SetStateAction<ReaderSettings>) => {
    setStored(previous => {
      const before = restoreReaderSettings(previous);
      const value = typeof next === 'function' ? next(before) : next;
      // Les profils déjà personnalisés gardent leur présentation, y compris les anciens sans ce champ.
      if (previous !== DEFAULT_SETTINGS && !before.miseEnPageAuto) return value;
      const layoutChosen = value.regle !== before.regle || value.mode !== before.mode || value.largeur !== before.largeur;
      return { ...value, miseEnPageAuto: !layoutChosen && value.miseEnPageAuto !== false };
    });
  }, [setStored]);
  return [settings, setSettings, stored !== DEFAULT_SETTINGS && !settings.miseEnPageAuto] as const;
}
