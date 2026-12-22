'use client';

import { useMemo } from 'react';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { computeDojoProgress, type DojoProgress } from './curriculum';

/** Progression du Permis PC, lue dans le store avec deux sélecteurs fins. */
export function useDojoProgress(): DojoProgress {
  const completed = usePrecepteurStore((s) => s.completedDojoSkills);
  const unlocked = usePrecepteurStore((s) => s.unlockedDojoLevels);
  return useMemo(() => computeDojoProgress(completed, unlocked), [completed, unlocked]);
}
