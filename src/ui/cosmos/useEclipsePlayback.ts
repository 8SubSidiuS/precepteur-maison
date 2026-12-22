'use client';

import { useEffect, useMemo, useRef } from 'react';
import type { ObserverSite } from '@/engines/cosmos/types';
import { useSkyPlayback } from './SkyPlayback';
import { getTimeSliderTicks } from './timeSlider';
import type { eclipseTimeline } from './eclipseTimeline';

export function useEclipsePlayback(passage: ReturnType<typeof eclipseTimeline> | null, stops: readonly number[],
  now: number, firstContact: number, site: ObserverSite, suspended: boolean, onDate: (iso: string, save: boolean) => void) {
  const clock = useMemo(() => new Intl.DateTimeFormat('fr-FR', {
    day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: site.timeZone,
  }), [site.timeZone]);
  const skyFigure = useRef<HTMLElement>(null);
  const ownTime = useRef<number | null>(null);
  const previous = useRef({ now, siteId: site.id });
  function show(time: number, save: boolean) {
    ownTime.current = time;
    onDate(new Date(time).toISOString(), save);
  }
  const ticks = passage && getTimeSliderTicks(passage.start, passage.end, 1000, now);
  const firstFrame = passage && now > firstContact ? passage.frameAt(now) : 0;
  const film = useSkyPlayback(frame => {
    if (passage) show(passage.instantAt(frame), stops.some(stop => stop === frame));
  }, stops[1], false, stops, 12, firstFrame);
  const { cue, pause } = film;
  useEffect(() => {
    if (suspended) pause();
  }, [suspended, pause]);
  useEffect(() => {
    const siteChanged = site.id !== previous.current.siteId;
    const externalDate = now !== previous.current.now && (ownTime.current === null || Math.abs(now - ownTime.current) > 2);
    if (siteChanged || externalDate) {
      ownTime.current = null;
      if (passage) cue(passage.frameAt(now));
      else pause();
    }
    previous.current = { now, siteId: site.id };
  }, [passage, site.id, now, pause, cue]);
  function seek(time: number) {
    if (!passage) return;
    cue(passage.frameAt(time));
    show(time, true);
  }
  function revealSky() {
    // The person can be several screens below the drawing when choosing a city on a phone.
    requestAnimationFrame(() => {
      const figure = skyFigure.current;
      const sky = figure?.querySelector('svg[role="img"]');
      if (!sky || !figure) return;
      const rect = sky.getBoundingClientRect();
      if (rect.height && (rect.top < 64 || rect.bottom > window.innerHeight)) {
        figure.focus({ preventScroll: true });
        sky.scrollIntoView({ block: 'center', behavior: 'instant' });
      }
    });
  }
  return { clock, skyFigure, film, pause, ticks, seek, revealSky };
}
