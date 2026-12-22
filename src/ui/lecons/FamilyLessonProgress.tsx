'use client';

import { useEffect } from 'react';
import { create } from 'zustand';
import { selectActiveProfile, useFamilyStore } from '@/stores/useFamilyStore';
import { useProfileStore } from '@/stores/useProfileStore';
import { useStoresHydrated } from '@/ui/lib/hydration';
import { fetchSyncStatus } from '@/ui/sync/client';
import { useLessonProgress } from './useLessonProgress';

export const progressChanged = 'precepteur:lecon-terminee';
const empty: ReadonlySet<string> = new Set();
const useRemote = create<{ owner: string | null; done: ReadonlySet<string> }>(() => ({ owner: null, done: empty }));

export function useActiveLessonRecipient() {
  const profile = useFamilyStore(selectActiveProfile);
  const name = useProfileStore(s => s.childName.trim());
  const params = new URLSearchParams();
  if (!profile || profile.demo) return null;
  if (profile.syncChildKey) params.set('child', profile.syncChildKey);
  else if (name) {
    params.set('name', name);
    if (profile.syncChildKey === null) params.set('compte', '1');
  } else return null;
  return { owner: profile.id + ':' + params, query: params.toString() };
}

export function useCompletedOnServer() {
  const recipient = useActiveLessonRecipient();
  return useRemote(s => recipient && s.owner === recipient.owner ? s.done : empty);
}

export async function progressRequest(query: string, lessons?: string[], signal?: AbortSignal) {
  const response = await fetch('/api/famille/lecons/progression?' + query, {
    cache: 'no-store', signal,
    ...(lessons && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ lessons }) }),
  });
  if (!response.ok) throw Object.assign(new Error('La progression n’a pas pu être synchronisée.'), { status: response.status });
  const body = await response.json();
  if (typeof body.child !== 'string' || !Array.isArray(body.completed) || !body.completed.every((id: unknown) => typeof id === 'string')) {
    throw new Error('Progression indisponible.');
  }
  return { child: body.child as string, done: new Set<string>(body.completed) };
}

/** The local record keeps offline completions until the server confirms them, including older app versions. */
export function FamilyLessonProgress() {
  const recipient = useActiveLessonRecipient();
  const owner = recipient?.owner, query = recipient?.query;
  const hydrated = useStoresHydrated();
  const local = useLessonProgress(s => s.done);
  useEffect(() => {
    if (!owner || !query || !hydrated) return;
    const controller = new AbortController();
    const signal = controller.signal;
    let busy = false;
    async function sync() {
      if (busy || signal.aborted || document.hidden) return;
      busy = true;
      try {
        const status = await fetchSyncStatus();
        if (signal.aborted || !status.reachable) return;
        if (!status.enabled) {
          useRemote.setState({ owner: null, done: empty });
          return;
        }
        let result = await progressRequest(query!, undefined, signal);
        if (signal.aborted) return;
        const pending = Object.keys(local).filter(id => id.length <= 80 && !result.done.has(id));
        const target = new URLSearchParams(query);
        target.set('child', result.child);
        let changed = false;
        for (let i = 0; i < pending.length && !signal.aborted; i += 100) {
          const batch = pending.slice(i, i + 100);
          result = await progressRequest(target.toString(), batch, signal);
          changed ||= batch.some(id => result.done.has(id));
        }
        if (!signal.aborted) {
          useRemote.setState({ owner: owner!, done: result.done });
          if (changed) window.dispatchEvent(new Event(progressChanged));
        }
      } catch (error) {
        // A revoked association must no longer display progress from its former account.
        if (!signal.aborted && error instanceof Error && 'status' in error && [401, 403, 409].includes(Number(error.status))) {
          useRemote.setState({ owner: null, done: empty });
        }
      }
      finally { busy = false; }
    }
    void sync();
    const timer = window.setInterval(sync, 30000);
    window.addEventListener('online', sync);
    window.addEventListener(progressChanged, sync);
    document.addEventListener('visibilitychange', sync);
    return () => {
      controller.abort(); window.clearInterval(timer);
      window.removeEventListener('online', sync);
      window.removeEventListener(progressChanged, sync);
      document.removeEventListener('visibilitychange', sync);
    };
  }, [owner, query, local, hydrated]);
  return null;
}
