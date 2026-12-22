'use client';

import type { GlobePoint } from '@/engines/cosmos/renderer/earthDisc';
import { useSearchParams } from 'next/navigation';
import { resolveObservatoireOrigin } from './entryOrigin';
import { earthObservationHref } from './modelTopics';
import { useObservatoryNavigate } from './ObservatoryNavigation';

export function ExploreEarthLink({
  instant,
  city,
  point,
}: {
  instant?: number;
  city?: string;
  point?: GlobePoint;
}) {
  const origin = resolveObservatoireOrigin(useSearchParams()?.get('depuis'));
  const navigate = useObservatoryNavigate();
  const href = earthObservationHref(origin.origin, instant, city, point);
  return (
    <a
      className="tap inline-flex items-center rounded-btn px-3 py-2 font-semibold underline"
      href={href}
      onClick={(e) => {
        if (!navigate || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        navigate(new URL(e.currentTarget.href));
      }}
    >
      Explorer la Terre
    </a>
  );
}
