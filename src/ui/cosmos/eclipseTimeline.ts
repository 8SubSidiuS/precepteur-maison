/** Piecewise-linear playback through measured instants. Both directions use the same anchors,
 * so a date selected on the world clock can also resume between two stops. */
export function eclipseTimeline(anchors: readonly {frame: number; time: number}[], maximum: number) {
  const start = anchors[0].time, end = anchors[anchors.length - 1].time;
  function interpolate(value: number, from: 'frame' | 'time', to: 'frame' | 'time') {
    if (value <= anchors[0][from]) return anchors[0][to];
    const i = anchors.findIndex(anchor => anchor[from] >= value);
    if (i === -1) return anchors[anchors.length - 1][to];
    const a = anchors[i - 1], b = anchors[i];
    return a[to] + (b[to] - a[to]) * ((value - a[from]) / (b[from] - a[from]));
  }
  return { start, end, maximum, instantAt: (frame: number) => Math.round(interpolate(frame, 'frame', 'time')),
    frameAt: (instant: number) => interpolate(instant, 'time', 'frame') };
}
