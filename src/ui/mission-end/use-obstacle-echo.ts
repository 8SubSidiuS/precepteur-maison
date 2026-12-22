'use client';

/**
 * Quand le verdict du soir repère un vrai obstacle sur la notion (Cas D, `shouldScheduleEchoJ3`), il demande un écho à J+3. Ce crochet,
 * monté avec le devoir en cours, le programme par `addEchoes` (voir `scheduleEchoForObstacle`) : au moment où le verdict change, et
 * à l'ouverture du devoir si le verdict le demande déjà. Une seule question par devoir : le verdict est recalculé à chaque étape, il ne
 * doit pas programmer toute la leçon. Sans leçon qui couvre le devoir, il ne fait rien.
 */

import { useEffect } from 'react';
import type { SlicedHomeworkMission } from '@/ai/schemas/monoconsigne.schema';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { scheduleEchoForObstacle } from './lesson-echoes';

export function useObstacleEcho(mission: SlicedHomeworkMission): void {
  useEffect(() => {
    let scheduled = false;
    const schedule = () => {
      const state = usePrecepteurStore.getState();
      if (scheduled || !state.clinicalVerdict.shouldScheduleEchoJ3) return;
      scheduled = scheduleEchoForObstacle(mission, new Date(), state.activeMissionId === mission.missionId ? state.activeStepIndex : 0) > 0;
    };
    schedule();
    return usePrecepteurStore.subscribe((state, previous) => {
      if (state.clinicalVerdict !== previous.clinicalVerdict) schedule();
    });
  }, [mission]);
}
