'use client';

import { useCallback, useEffect } from 'react';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { localTodayIso } from '@/ui/mission-end/text';
import type { BluffState } from './BluffNote';
import type { Bluff } from './bluff';
import { markBluffShown } from './stepDraft';

export function useBluff({ bluff, enabled, missionId, stepNumber }: {
  bluff: Bluff | null;
  enabled: boolean;
  missionId: string;
  stepNumber: number;
}) {
  const setHoveredTerm = usePrecepteurStore(s => s.setHoveredTerm);
  const bluffId = bluff?.id;
  const shown = Boolean(bluffId && enabled);
  const caught = usePrecepteurStore(s => {
    const pending = s.pendingMissionBluffs[missionId];
    return pending?.stepNumber === stepNumber && pending.bluffId === bluffId && pending.caught;
  });

  useEffect(() => {
    if (!shown || !bluffId) return;
    const state = usePrecepteurStore.getState();
    const pending = state.pendingMissionBluffs[missionId];
    const hide = state.showMissionBluff(missionId, stepNumber, bluffId);
    if (hide && (pending?.stepNumber !== stepNumber || pending.bluffId !== bluffId)) {
      markBluffShown(localTodayIso());
    }
    return hide;
  }, [bluffId, missionId, shown, stepNumber]);

  useEffect(() => () => setHoveredTerm(undefined), [setHoveredTerm]);

  const hover = useCallback(
    (hovering: boolean) => setHoveredTerm(hovering && bluff ? bluff.span : undefined),
    [bluff, setHoveredTerm]
  );

  const state: BluffState = caught ? 'caught' : 'live';

  return {
    hover,
    view: shown && bluff ? { bluff, state } : null,
  };
}
