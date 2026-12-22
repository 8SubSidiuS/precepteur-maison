'use client';
import { lessonStartedOnDevice } from '@/ui/lecons/startedOnDevice';
import { adoptSharedChild } from '@/ui/sync/sharedState';
import { activateProfile, createChildProfile } from '@/stores/profiles';
import { selectActiveProfile, useFamilyStore } from '@/stores/useFamilyStore';
import { useProfileStore } from '@/stores/useProfileStore';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { type FamilyChild, type HomeworkContent } from '@/shared/family-homework';

export function openFamilyProfile(child: FamilyChild) {
  const family = useFamilyStore.getState();
  const current = selectActiveProfile(family);
  const profile = current && !current.demo && current.syncChildKey === child.key ? current : family.profiles.find(p => !p.demo && p.syncChildKey === child.key);
  if (profile) activateProfile(profile.id);
  else {
    const id = createChildProfile();
    useFamilyStore.getState().patchProfileSync(id, { syncChildKey: child.key });
  }
  const active = useProfileStore.getState();
  if (!active.hasCompletedWelcome || !active.childName.trim()) active.setChildName(child.name);
  if (!active.hasCompletedWelcome) active.completeWelcome();
}

/**
 * Comme `openFamilyProfile`, mais un enfant que l'appareil n'a pas encore (appareil vierge, cache effacé) arrive avec tout son état
 * partagé de la famille : réglages, progression, leçons, journal… Sans réponse du serveur, un profil à son prénom, que la
 * synchronisation complète ensuite.
 */
export async function openSharedFamilyProfile(child: FamilyChild, signal?: AbortSignal) {
  await adoptSharedChild(child, undefined, signal);
  openFamilyProfile(child);
}

export function openHomework(child: FamilyChild, content: HomeworkContent) {
  openFamilyProfile(child);
  const state = usePrecepteurStore.getState();
  if (content.kind === 'mission') {
    const mission = content.mission;
    // Distinct assignments can quote the same exercise. Their progress is keyed by assignment ID.
    if (!state.ferryHoldMissions.some(m => m.missionId === mission.missionId)) {
      usePrecepteurStore.setState({ ferryHoldMissions: [mission, ...state.ferryHoldMissions] });
    }
    return '/missions/' + encodeURIComponent(mission.missionId);
  }
  const lesson = content.lesson;
  const existing = state.importedLessons.find(l => l.lessonId === lesson.lessonId);
  if (existing && (lesson.contentRevision ?? 0) > (existing.contentRevision ?? 0) && lessonStartedOnDevice(lesson.lessonId, false) === false)
    usePrecepteurStore.setState({ importedLessons: state.importedLessons.map(l => l === existing ? lesson : l) });
  if (!existing)
    usePrecepteurStore.setState({ importedLessons: [...state.importedLessons, lesson] });
  return '/lecons/' + encodeURIComponent(lesson.lessonId);
}

export function localHomework(child: string): HomeworkContent[] {
  const profile = selectActiveProfile(useFamilyStore.getState());
  if (!profile || profile.demo || profile.syncChildKey !== child) return [];
  const state = usePrecepteurStore.getState();
  const seeds = usePrecepteurStore.getInitialState();
  return [...state.importedLessons.filter(l => !seeds.importedLessons.some(s => s.lessonId === l.lessonId)).map(lesson => ({ kind: 'lesson' as const, lesson })),
    ...state.ferryHoldMissions.filter(m => !seeds.ferryHoldMissions.some(s => s.missionId === m.missionId)).map(mission => ({ kind: 'mission' as const, mission: { ...mission,
      steps: mission.steps.map(step => ({ ...step, initialChildDraftTrace: '' })) } }))];
}
