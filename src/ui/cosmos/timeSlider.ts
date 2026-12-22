/** Graduations régulières, avec une dernière graduation sur la borne exacte. */
export function getTimeSliderTicks(start: number, end: number, step: number, instant: number) {
  const lastTick = Math.ceil((end - start) / step);
  const instantAt = (tick: number) => Math.min(end, start + tick * step);
  const previous = instantAt(Math.max(0, lastTick - 1));
  const currentTick = instant >= (previous + end) / 2
    ? lastTick
    : Math.max(0, Math.round((instant - start) / step));
  return { lastTick, currentTick, instantAt };
}
