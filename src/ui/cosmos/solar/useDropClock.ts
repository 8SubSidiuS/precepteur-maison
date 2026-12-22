import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { usePauseForObservation, useReadingPace } from '../SkyPlayback';
import type { DropFlight } from '@/engines/cosmos/physics/ballDrop';

// Both views stop at the exact same contact instants, independently of the display rate.
export function useDropClock(earth: DropFlight, moon: DropFlight, compare: boolean, active: boolean) {
  const [playing, setPlaying] = useState(false);
  usePauseForObservation(playing, setPlaying);
  const [seconds, setSeconds] = useState(0);
  const cursor = useRef(0);
  const reading = useReadingPace();
  const { calm } = reading;
  const slowdown = reading.pace === 'slow' ? 12 : 6;
  const end = compare ? moon.impactS : earth.impactS;
  // Pause halfway through each time interval, then exactly at each contact.
  const stops = useMemo(() => {
    const frames = [0, earth.impactS / 2, earth.impactS];
    if (compare) frames.push((earth.impactS + end) / 2, end);
    return frames;
  }, [compare, earth.impactS, end]);
  const sliderEnd = Math.ceil(end * 1000) / 1000;
  const seek = useCallback((value: number) => {
    cursor.current = value;
    setSeconds(value);
  }, []);
  useEffect(() => {
    setPlaying(false);
    seek(0);
  }, [earth, moon, seek]);
  useEffect(() => {
    if (!playing) return;
    if (!active || calm || document.hidden) {
      setPlaying(false);
      return;
    }
    let frame = 0;
    const start = performance.now(),
      from = cursor.current;
    function tick(now: number) {
      const t = Math.min(end, from + (now - start) / (slowdown * 1000));
      if (compare && from < earth.impactS && t >= earth.impactS) {
        seek(earth.impactS);
        setPlaying(false);
        return;
      }
      seek(t);
      if (t < end) frame = requestAnimationFrame(tick);
      else setPlaying(false);
    }
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, end, calm, seek, active, slowdown, compare, earth.impactS]);
  const finished = seconds >= end,
    held = seconds === 0;
  function resetDrop() {
    setPlaying(false);
    seek(0);
  }
  function toggle() {
    if (playing) {
      setPlaying(false);
      return;
    }
    const from = finished ? 0 : seconds;
    if (calm) {
      seek(stops.find(t => t > from) ?? end);
    } else {
      seek(from);
      setPlaying(true);
    }
  }
  return { seconds, setPlaying, playing, reading, calm, slowdown, finished, held, end, stops, sliderEnd, seek, toggle, resetDrop };
}
