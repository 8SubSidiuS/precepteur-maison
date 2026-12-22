'use client';

/**
 * Entrée de la route `/missions/[id]` : retrouve la mission, l'active sans perdre la progression,
 * puis lance le Mode Bulle. Mission introuvable : un message doux et le retour aux missions.
 */

import type { WorkReturn } from '@/ui/famille/homework-navigation';
import { useEffect, useMemo } from 'react';
import { normalizeParentPreparedMissionForDisplay } from '@/stores/parentPreparationMission';
import { normalizeAgentMissionInstructions } from '@/shared/agent/mission-instruction';
import { selectActiveProfile, useFamilyStore } from '@/stores/useFamilyStore';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { ButtonLink, Companion, CompanionSays } from '@/ui/kit';
import { FocusShell } from '@/ui/shell/FocusShell';
import { withEngineVariant } from '@/shared/agent/engine-variant';
import { edition } from './practiceSession';
import { MissionFlow } from './MissionFlow';
import { firstIncompleteStepIndex } from './text';

function MissionNotFound({ returnTo }: { returnTo?: WorkReturn }) {
  return (
    <FocusShell exitHref={returnTo?.href ?? '/missions'} exitLabel={returnTo?.label ?? 'Devoirs'} title="Devoir introuvable" showRemote={false}>
      <div className="space-y-6">
        <CompanionSays mood="curieux">
          <h1 className="font-display text-[1.3rem]">Je ne trouve pas ce devoir.</h1>
          <p className="mt-1 text-ink-soft">Regarde dans la liste des devoirs ou demande à ta famille.</p>
        </CompanionSays>
        <ButtonLink href="/missions" variant="primary" size="lg">
          Voir mes devoirs
        </ButtonLink>
      </div>
    </FocusShell>
  );
}

export function MissionRoute({ id, returnTo }: { id: string; returnTo?: WorkReturn }) {
  const profile = useFamilyStore(selectActiveProfile);
  const storedMission = usePrecepteurStore((s) => s.ferryHoldMissions.find((m) => m.missionId === id));
  const mission = useMemo(() => storedMission && withEngineVariant(normalizeAgentMissionInstructions(normalizeParentPreparedMissionForDisplay(storedMission))), [storedMission]);
  const activeMissionId = usePrecepteurStore((s) => s.activeMissionId);

  // On n'active la mission que si ce n'est pas déjà la mission active : l'action remet l'étape à zéro,
  // or l'enfant doit pouvoir reprendre exactement où elle s'était arrêtée.
  useEffect(() => {
    if (!mission) return;
    const state = usePrecepteurStore.getState();
    if (state.activeMissionId === id) return;
    state.selectMissionFromHold(id);
    const next = usePrecepteurStore.getState();
    const resumeAt = firstIncompleteStepIndex(mission, next.completedStepsMap[id]);
    if (resumeAt > 0) next.goToMonoconsigneStep(resumeAt);
  }, [id, mission]);

  if (!mission) return <MissionNotFound returnTo={returnTo} />;
  if (activeMissionId !== id) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-bg">
        <Companion mood="calme" size={72} title="Chargement du devoir" />
      </div>
    );
  }
  return <MissionFlow key={JSON.stringify([profile?.id, profile?.syncChildKey, profile?.demo, id, edition(mission)])} returnTo={returnTo} mission={mission} />;
}
