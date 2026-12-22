'use client';
import { useEffect } from 'react';
import { selectActiveProfile, useFamilyStore } from '@/stores/useFamilyStore';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { useStoresHydrated } from '@/ui/lib/hydration';
import { homeworkId, type FamilyDirectory } from '@/shared/family-homework';
import { familyFetch } from './shared-client';
import { localHomework } from './homework-profile';

/** Only assignment content for a confirmed recipient leaves this device. Failed uploads retry on return. */
export function FamilyHomeworkRecovery() {
  const hydrated = useStoresHydrated();
  const profile = useFamilyStore(selectActiveProfile);
  const lessons = usePrecepteurStore(s => s.importedLessons), missions = usePrecepteurStore(s => s.ferryHoldMissions);
  useEffect(() => {
    const child = profile?.syncChildKey;
    if (!hydrated || !child || profile?.demo || !(missions.length || lessons.length)) return;
    const controller = new AbortController();
    const seen = new Set<string>();
    let busy = false;
    const sync = async () => {
      if (busy || document.hidden || controller.signal.aborted) return;
      busy = true;
      try {
        const options = localHomework(child).filter(item => !seen.has(homeworkId(item)));
        if (!options.length) return;
        const view = await familyFetch<FamilyDirectory>('cartable', undefined, controller.signal);
        if (!view.children.some(c => c.key === child)) return;
        for (const item of options) {
          if (useFamilyStore.getState().activeProfileId !== profile.id || controller.signal.aborted) return;
          await familyFetch('cartable', { action: 'recover', child, contents: [item] }, controller.signal);
          seen.add(homeworkId(item));
        }
      } catch { /* The local assignments remain available for the next attempt. */ }
      finally { busy = false; }
    };
    const timer = window.setTimeout(() => void sync(), 600);
    window.addEventListener('online', sync);
    document.addEventListener('visibilitychange', sync);
    return () => { controller.abort(); clearTimeout(timer); window.removeEventListener('online', sync); document.removeEventListener('visibilitychange', sync); };
  }, [hydrated, profile, lessons, missions]);
  return null;
}
