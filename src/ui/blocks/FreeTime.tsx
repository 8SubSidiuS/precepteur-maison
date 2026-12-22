'use client';

import Link from 'next/link';
import { ArrowRight, Footprints, Gamepad2, Telescope } from 'lucide-react';
import { freeDestinations } from '@/ui/cosmos/freeDestinations';
import { useLastExploration } from '@/ui/cosmos/LastExploration';
import { modelHref } from '@/ui/cosmos/modelTopics';
import { useReturnToCard } from '@/ui/hooks';

export function FreeTime({ compact = false }: { compact?: boolean }) {
  const place = useLastExploration();
  useReturnToCard('temps-libre-');
  const observatoireHref = place ? modelHref('base', place) : '/observatoire?depuis=base&mode=libre';
  const observatoireSub = place ? `Reprendre · ${freeDestinations[place]}` : 'Explorer le ciel';

  if (compact) {
    return (
      <nav
        aria-label="Ton temps libre"
        className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-card border border-line/60 bg-surface/75 px-4 py-2.5"
      >
        <h2 id="temps-libre-titre" className="text-[0.92rem] font-semibold text-ink-soft">
          Ton temps libre
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            id="temps-libre-observatoire"
            href={observatoireHref}
            onNavigate={() => window.history.replaceState(null, '', '#temps-libre-observatoire')}
            className="press tap inline-flex min-h-11 items-center gap-1.5 rounded-chip border border-line/80 bg-raised px-3.5 py-1.5 text-[0.85rem] font-medium text-ink hover:border-accent"
          >
            <Telescope aria-hidden="true" className="size-4 shrink-0 text-accent-deep dark:text-accent" />
            <span>Observatoire cosmique</span>
            <span className="sr-only"> {observatoireSub}</span>
          </Link>
          <Link
            id="temps-libre-hors-piste"
            href="/hors-piste"
            onNavigate={() => window.history.replaceState(null, '', '#temps-libre-hors-piste')}
            className="press tap inline-flex min-h-11 items-center gap-1.5 rounded-chip border border-line/80 bg-raised px-3.5 py-1.5 text-[0.85rem] font-medium text-ink hover:border-accent"
          >
            <Footprints aria-hidden="true" className="size-4 shrink-0 text-kelp" />
            <span>Loisirs</span>
            <span className="sr-only"> Enquêter ou inventer</span>
          </Link>
          <Link
            id="temps-libre-dojo"
            href="/dojo"
            onNavigate={() => window.history.replaceState(null, '', '#temps-libre-dojo')}
            className="press tap inline-flex min-h-11 items-center gap-1.5 rounded-chip border border-line/80 bg-raised px-3.5 py-1.5 text-[0.85rem] font-medium text-ink hover:border-accent"
          >
            <Gamepad2 aria-hidden="true" className="size-4 shrink-0 text-accent-deep dark:text-accent" />
            <span>Permis PC</span>
            <span className="sr-only"> Choisir un défi</span>
          </Link>
        </div>
      </nav>
    );
  }

  return (
    <nav aria-label="Ton temps libre" className="space-y-2.5">
      <h2 id="temps-libre-titre" className="text-[1.2rem] text-ink">Ton temps libre</h2>
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
        <Link id="temps-libre-observatoire" href={observatoireHref}
          onNavigate={() => window.history.replaceState(null, '', '#temps-libre-observatoire')}
          className="press-surface tap group relative isolate flex min-h-20 items-center gap-3 overflow-hidden rounded-card border border-slate-600 bg-[#101c2c] py-3 pl-4 pr-3 text-white hover:border-sky-300 sm:min-h-24 sm:pl-6">
          <img src="/cosmos/portraits/cassini-saturne.webp" alt="" className="pointer-events-none absolute inset-y-0 right-0 -z-10 h-full w-1/2 object-cover object-center" />
          <span aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 bg-linear-to-r from-[#101c2c] from-45% via-[#101c2c]/85 via-65% to-black/30" />
          <span className="min-w-0 flex-1">
            <strong className="block font-display text-[1.15rem] leading-tight">Observatoire cosmique</strong>
            <span className="mt-1 block text-sm text-sky-100">{observatoireSub}</span>
          </span>
          <ArrowRight aria-hidden="true" className="size-5 shrink-0" />
        </Link>
        <Link id="temps-libre-hors-piste" href="/hors-piste" onNavigate={() => window.history.replaceState(null, '', '#temps-libre-hors-piste')}
          className="press-surface tap group flex min-h-16 items-center gap-3 rounded-card border border-line bg-raised px-4 py-3 text-ink hover:border-accent">
          <Footprints aria-hidden="true" className="size-7 shrink-0 text-kelp" />
          <span className="min-w-0 flex-1">
            <strong className="block font-display text-[1.15rem] leading-tight">Loisirs</strong>
            <span className="mt-1 block text-sm text-ink-soft">Enquêter ou inventer</span>
          </span>
          <ArrowRight aria-hidden="true" className="size-5 shrink-0 text-ink-soft" />
        </Link>
        <Link id="temps-libre-dojo" href="/dojo" onNavigate={() => window.history.replaceState(null, '', '#temps-libre-dojo')}
          className="press-surface tap group flex min-h-16 items-center gap-3 rounded-card border border-line bg-raised px-4 py-3 text-ink hover:border-accent">
          <Gamepad2 aria-hidden="true" className="size-7 shrink-0 text-accent-deep dark:text-accent" />
          <span className="min-w-0 flex-1">
            <strong className="block font-display text-[1.15rem] leading-tight">Permis PC</strong>
            <span className="mt-1 block text-sm text-ink-soft">Choisir un défi</span>
          </span>
          <ArrowRight aria-hidden="true" className="size-5 shrink-0 text-ink-soft" />
        </Link>
      </div>
    </nav>
  );
}
