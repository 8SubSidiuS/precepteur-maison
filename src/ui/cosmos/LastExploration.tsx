'use client';

import Link from 'next/link';
import { ArrowRight, Orbit } from 'lucide-react';
import { useEffect } from 'react';
import { useFamilyStore } from '@/stores/useFamilyStore';
import { useToolDraftStore } from '@/ui/outils/useToolDraft';
import type { ObservatoireEntryOrigin } from './entryOrigin';
import { freeDestinations, isFreeDestination } from './freeDestinations';
import { modelHref } from './modelTopics';

const key = 'cosmos/derniere-exploration';

export function useRememberExploration(place: string | null, profileId: string | null) {
  useEffect(() => {
    if (!profileId || useFamilyStore.getState().activeProfileId !== profileId || !isFreeDestination(place)) return;
    const store = useToolDraftStore.getState();
    if (store.drafts[key] !== place) store.setDraft(key, place);
  }, [place, profileId]);
}

export function useLastExploration() {
  const place = useToolDraftStore(state => state.drafts[key]);
  return isFreeDestination(place) ? place : null;
}

export function LastExploration({ origin }: { origin: ObservatoireEntryOrigin }) {
  const place = useLastExploration();
  if (!place) return null;
  return <Link href={modelHref(origin, place)} className="group flex min-h-12 items-center gap-3 rounded-card border border-line bg-raised px-4 py-2.5 hover:border-accent">
    <Orbit aria-hidden="true" className="size-6 shrink-0 text-accent" />
    <span className="min-w-0 flex-1">
      <span className="block text-sm text-ink-soft">Ma dernière exploration</span>
      <span className="block font-semibold leading-snug text-ink">{freeDestinations[place]}</span>
    </span>
    <ArrowRight aria-hidden="true" className="size-4 shrink-0 text-ink-soft group-hover:text-accent" />
  </Link>;
}
