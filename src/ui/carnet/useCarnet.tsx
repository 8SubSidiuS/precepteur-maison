'use client';

/**
 * Branchement du carnet sur l'état existant. Rien n'est modifié dans les flux : on relit les stores
 * (missions, Permis PC, leçons, Hors-Piste, Studio, astuces, soirs travaillés, victoires) et on range
 * ce qui est nouveau. `CarnetSync` se monte une fois par enfant, dans l'entrée de l'espace enfant
 * (`ChildGate`), pour que la date de première vue soit celle du jour où le tampon est arrivé.
 */

import { useEffect, useMemo } from 'react';
import { localIsoDay } from '@/engines/daily-life/day-clock';
import { requiresMissionFlash } from '@/stores/soute';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { useAgeBand, useProfileStore } from '@/stores/useProfileStore';
import { useKeptTips } from '@/ui/copie/useKeptTips';
import { useHorsPiste } from '@/ui/hors-piste/progression';
import { useLessonProgress } from '@/ui/lecons/useLessonProgress';
import { missionProgress, missionShortTitle } from '@/ui/missions';
import { earnedVictories } from '@/ui/moi/exploits';
import { useUnivers } from '@/ui/univers';
import {
  deriveStamps,
  knownStamps,
  sortStamps,
  upcomingStamps,
  type StampSources,
  type StoredStamp,
  type UpcomingStamp,
} from './stamps';
import { useStampBook } from './useStampBook';

type PedagogicSlices = Pick<
  ReturnType<typeof usePrecepteurStore.getState>,
  'ferryHoldMissions' | 'completedStepsMap' | 'flashValidationPassedMap' | 'completedDojoSkills' | 'studioPostcards' | 'knowledgeGraphNodes'
>;

/** Construit les entrées de la dérivation à partir des morceaux d'état (fonction pure). */
export function buildStampSources(params: {
  pedagogic: PedagogicSlices;
  lessonsDone: StampSources['lessonsDone'];
  dossiersResolus: StampSources['dossiersResolus'];
  tips: ReturnType<typeof useKeptTips.getState>['tips'];
  workedDays: string[];
}): StampSources {
  const { pedagogic } = params;
  return {
    missions: pedagogic.ferryHoldMissions.map((mission) => {
      const progress = missionProgress(mission, pedagogic.completedStepsMap, pedagogic.flashValidationPassedMap);
      return {
        missionId: mission.missionId,
        title: missionShortTitle(mission),
        reference: mission.exerciseReference,
        stepCount: progress.total,
        finished: progress.finished,
        flash: requiresMissionFlash(mission),
      };
    }),
    dojoDone: pedagogic.completedDojoSkills,
    lessonsDone: params.lessonsDone,
    dossiersResolus: params.dossiersResolus,
    postcards: pedagogic.studioPostcards.map((p) => ({
      postcardId: p.postcardId,
      workshopId: p.workshopId,
      workshopTitle: p.workshopTitleFr,
      brief: p.directorBriefFr,
      reviewedChoicesFr: p.reviewedChoicesFr,
      creationTitleFr: p.creationTitleFr,
      projectTextFr: p.projectTextFr,
      drawingKey: p.drawingKey,
      adaptationReelFr: p.adaptationReelFr,
      sketchId: p.selectedSketchId,
      createdAtIso: p.createdAtIso,
    })),
    tips: Object.values(params.tips).map((t) => ({ copyId: t.copyId, title: t.title, text: t.text, keptAt: t.keptAt })),
    workedDays: params.workedDays,
    // Les souvenirs que le parent a notés ne donnent pas de tampon : les tampons se gagnent.
    victories: earnedVictories(pedagogic.knowledgeGraphNodes),
  };
}

/** Les entrées de la dérivation lues d'un coup dans les stores de l'enfant actif (sans React). */
export function readStampSources(): StampSources {
  return buildStampSources({
    pedagogic: usePrecepteurStore.getState(),
    lessonsDone: useLessonProgress.getState().done,
    dossiersResolus: useHorsPiste.getState().resolus,
    tips: useKeptTips.getState().tips,
    workedDays: useProfileStore.getState().workedDays,
  });
}

/** Les entrées de la dérivation, relues en direct (se met à jour quand l'enfant avance). */
export function useStampSources(): StampSources {
  const ferryHoldMissions = usePrecepteurStore((s) => s.ferryHoldMissions);
  const completedStepsMap = usePrecepteurStore((s) => s.completedStepsMap);
  const flashValidationPassedMap = usePrecepteurStore((s) => s.flashValidationPassedMap);
  const completedDojoSkills = usePrecepteurStore((s) => s.completedDojoSkills);
  const studioPostcards = usePrecepteurStore((s) => s.studioPostcards);
  const knowledgeGraphNodes = usePrecepteurStore((s) => s.knowledgeGraphNodes);
  const lessonsDone = useLessonProgress((s) => s.done);
  const dossiersResolus = useHorsPiste((s) => s.resolus);
  const tips = useKeptTips((s) => s.tips);
  const workedDays = useProfileStore((s) => s.workedDays);

  return useMemo(
    () =>
      buildStampSources({
        pedagogic: {
          ferryHoldMissions,
          completedStepsMap,
          flashValidationPassedMap,
          completedDojoSkills,
          studioPostcards,
          knowledgeGraphNodes,
        },
        lessonsDone,
        dossiersResolus,
        tips,
        workedDays,
      }),
    [
      ferryHoldMissions,
      completedStepsMap,
      flashValidationPassedMap,
      completedDojoSkills,
      studioPostcards,
      knowledgeGraphNodes,
      lessonsDone,
      dossiersResolus,
      tips,
      workedDays,
    ]
  );
}

/**
 * Range dans le carnet les tampons nouveaux, sans rien afficher. Le jour de première vue est celui du
 * jour local au moment où l'état change. Un seul rangement à la fois : `absorb` ne touche pas au disque
 * quand rien n'est nouveau.
 */
export function CarnetSync() {
  const sources = useStampSources();
  const absorb = useStampBook((s) => s.absorb);
  // L'univers du moment : un tampon qui arrive le garde pour toujours (K7). Changer d'univers ne range rien de nouveau.
  const universId = useUnivers().id;

  useEffect(() => {
    absorb(deriveStamps(sources), localIsoDay(new Date()), universId);
  }, [sources, absorb, universId]);

  return null;
}

/* ------------------------------ Lecture du carnet ------------------------------ */

/** Les tampons rangés, du plus récent au plus ancien. */
export function useStoredStamps(): StoredStamp[] {
  const stamps = useStampBook((s) => s.stamps);
  return useMemo(() => sortStamps(knownStamps(stamps)), [stamps]);
}

/** Les silhouettes à montrer (ce qui peut arriver ensuite), selon ce qui est déjà rangé et l'âge. */
export function useUpcomingStamps(): UpcomingStamp[] {
  const sources = useStampSources();
  const stamps = useStampBook((s) => s.stamps);
  const band = useAgeBand();
  const today = localIsoDay(new Date());
  return useMemo(
    () => upcomingStamps(sources, new Set(Object.keys(stamps)), band, today),
    [sources, stamps, band, today]
  );
}
