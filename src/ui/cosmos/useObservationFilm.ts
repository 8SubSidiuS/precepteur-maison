'use client';

import { useEffect, useMemo, useState } from 'react';
import { filmEnd, useSkyPlayback } from './SkyPlayback';

/** Each landmark gets a short reading pause. The dates between landmarks still
 * come from the simulation. Only settled dates are written to the child's draft. */
export function useObservationFilm(saved: number, dates: readonly number[], save: (date: number) => void, wholeDays = false, hold = 6) {
  const [preview, setPreview] = useState<number | null>(null);
  const stops = useMemo(() => dates.map((_, index) => index * filmEnd / (dates.length - 1)), [dates]);
  const span = stops[1];
  const film = useSkyPlayback(frame => {
    const index = Math.min(dates.length - 2, Math.floor(frame / span));
    const fraction = Math.max(0, (frame - stops[index] - hold) / (span - hold));
    const date = frame === filmEnd ? dates[dates.length - 1] : dates[index] + fraction * (dates[index + 1] - dates[index]);
    setPreview(wholeDays ? Math.round(date) : date);
  }, span, false, stops);
  const { align, playing, frame } = film;
  useEffect(() => {
    if (playing) return;
    if (preview !== null) {
      if (preview !== saved) save(preview);
      setPreview(null);
      return;
    }
    // A preset, slider, restored draft or reset becomes the new departure point.
    let index = dates.findIndex(date => date >= saved);
    if (index < 0) index = dates.length - 1;
    const target = dates[index] === saved || index === 0 ? stops[index] :
      stops[index - 1] + hold + (span - hold) * (saved - dates[index - 1]) / (dates[index] - dates[index - 1]);
    if (Math.abs(target - frame) > 1e-7) align(target);
  }, [align, dates, frame, playing, preview, save, saved, span, stops, hold]);
  function interrupt() {
    film.pause();
    setPreview(null);
  }
  return { film, value: preview ?? saved, interrupt };
}
