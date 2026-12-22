'use client';
import { useEffect, useState, type ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useFamilyStore } from '@/stores/useFamilyStore';
import { forgetSessionChoice, useSessionChoice } from '@/stores/profiles';
import { browserSessionStorage } from '@/stores/storageKeys';
import { useStoresHydrated } from '@/ui/lib/hydration';
import { CalmSplash } from '@/ui/shell/ChildGate';
import type { FamilyDirectory } from '@/shared/family-homework';
import { signalWithin } from '@/ui/sync/sharedState';
import { openSharedFamilyProfile } from './homework-profile';
import { familyFetch } from './shared-client';

/** Session hint: the family homework page has already been shown once in this tab. */
const HOMEWORK_SHOWN_KEY = 'precepteur-devoirs-famille-montres';
let shownWithoutStorage = false;

/**
 * The forced detour to /devoirs-famille happens once per session. Afterwards, « Ma base », the welcome screen (where ChildGate
 * sends a device without a ready profile) and typed addresses stay reachable: redirecting again looped between /, /bienvenue
 * and /devoirs-famille, and the user could not leave the homework page.
 */
function homeworkAlreadyShown(): boolean {
  const storage = browserSessionStorage();
  if (!storage) return shownWithoutStorage;
  try { return storage.getItem(HOMEWORK_SHOWN_KEY) === '1'; } catch { return shownWithoutStorage; }
}

/** Also called by the homework page itself: a session may open directly on /devoirs-famille (sign-in, « Mes devoirs » link). */
export function rememberHomeworkShown() {
  shownWithoutStorage = true;
  try { browserSessionStorage()?.setItem(HOMEWORK_SHOWN_KEY, '1'); } catch { /* The in-memory hint covers this tab. */ }
}

/**
 * Longest wait for the children's shared state on a blank device, all children together (Safari before 17.4 included): past it,
 * a child gets an empty profile that the shared-state sync fills in afterwards.
 */
const ADOPT_MS = 8_000;

/** Resolve the site account before device onboarding can create an unrelated child. */
export function FamilyEntry({ children }: { children: ReactNode }) {
  const pathname = usePathname(), router = useRouter();
  const hydrated = useStoresHydrated();
  const [ready, setReady] = useState('');
  useEffect(() => {
    if (!hydrated) return;
    const controller = new AbortController();
    let active = true;
    const run = async () => {
      let redirected = false;
      let adopting: ReturnType<typeof signalWithin> | undefined;
      try {
        const view = await familyFetch<FamilyDirectory>('cartable', undefined, controller.signal);
        // The server answered: fetching the children's shared state has its own overall time limit (`ADOPT_MS`).
        clearTimeout(timeout);
        if (!active) return;
        adopting = signalWithin(controller.signal, ADOPT_MS);
        const family = useFamilyStore.getState(), only = view.children.length === 1 ? view.children[0] : null;
        const base = new URLSearchParams(window.location.search).has('base');
        const isAdult = view.role === 'responsible' || view.role === 'parent';
        // « Ma base » is an explicit choice to leave the homework page: it must not bring the user back there.
        if (base) rememberHomeworkShown();
        if (only && view.role === 'child') {
          const current = family.profiles.find(p => p.id === family.activeProfileId);
          if (!current || current.demo || current.syncChildKey !== only.key || useSessionChoice.getState().chosenProfileId !== current.id) {
            await openSharedFamilyProfile(only, adopting.signal);
          }
        } else if (isAdult && !family.profiles.length && view.children.length) {
          // A signed-in adult lands on the home page: every family child gets its profile, with the state it has on the family's
          // other devices, and « Qui travaille ce soir ? » asks which one works when there are several (sending them to
          // /devoirs-famille instead looked like the wrong page).
          for (const child of view.children) await openSharedFamilyProfile(child, adopting.signal);
          if (view.children.length > 1) forgetSessionChoice();
        }
        if (!active) return;
        const hasProfiles = useFamilyStore.getState().profiles.length > 0;
        if (!base && !homeworkAlreadyShown() && (view.role === 'child' || isAdult) && (!hasProfiles || pathname === '/bienvenue')) {
          redirected = true;
          rememberHomeworkShown();
          router.replace('/devoirs-famille');
        }
      } catch { /* A local or offline installation keeps its normal entry. */ }
      finally {
        adopting?.release();
        if (active && !redirected) setReady(pathname);
      }
    };
    const timeout = setTimeout(() => controller.abort(), 3500);
    void run();
    return () => { active = false; clearTimeout(timeout); controller.abort(); };
  }, [hydrated, pathname, router]);
  return ready === pathname && hydrated ? children : <CalmSplash />;
}
