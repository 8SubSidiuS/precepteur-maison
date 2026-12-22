import { useEffect, useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';
import { flightMinute, utcDial } from '@/engines/cosmos/labs/flightTime';
import { planetariumDays } from '@/engines/cosmos/labs/planetarium';

interface Props {
  day: number;
  preview: number | null;
  onPreview: (day: number | null) => void;
  onSet: (day: number) => void;
  disabled: boolean;
}
export function FlightClock({ day, preview, onPreview, onSet, disabled }: Props) {
  const [playing, setPlaying] = useState(false);
  const callbacks = useRef({ onPreview, onSet });
  callbacks.current = { onPreview, onSet };
  const shown = preview ?? day;
  const atBoundary = Math.floor(day) === planetariumDays;
  useEffect(() => {
    if (!playing || disabled || atBoundary) {
      setPlaying(false);
      onPreview(null);
      return;
    }
    const start = performance.now(),
      date = Math.floor(day);
    const first = flightMinute(day) === 1439 ? 0 : flightMinute(day);
    let current = date + first / 1440;
    const finish = () => {
      setPlaying(false);
      callbacks.current.onSet(current);
      callbacks.current.onPreview(null);
    };
    const timer = window.setInterval(() => {
      // One simulated hour in two real seconds. Derive the epoch from elapsed
      // time so slow renderers cannot change the orbital or rotation rates.
      const minute = Math.min(1439, first + Math.floor((performance.now() - start) * 0.03));
      current = date + minute / 1440;
      callbacks.current.onPreview(current);
      if (minute === 1439) finish();
    }, 125);
    const hidden = () => {
      if (document.hidden) finish();
    };
    document.addEventListener('visibilitychange', hidden);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', hidden);
    };
  }, [playing, day, disabled, atBoundary, onPreview]);
  return (
    <div className="flight-clock">
      <label>
        Heure UTC{' '}
        <input
          type="time"
          value={utcDial(shown)}
          disabled={disabled || atBoundary}
          onChange={(e) => {
            if (!e.target.value) return;
            const [h, m] = e.target.value.split(':').map(Number);
            setPlaying(false);
            onPreview(null);
            onSet(Math.floor(day) + (h * 60 + m) / 1440);
          }}
        />
      </label>
      <button
        type="button"
        aria-pressed={playing}
        disabled={disabled || atBoundary}
        onClick={() => {
          if (playing) {
            onSet(shown);
            onPreview(null);
          }
          setPlaying((v) => !v);
        }}
      >
        {playing ? <Pause size={14} /> : <Play size={14} />}
        {playing ? 'Figer l’heure' : 'Animer la journée'}
      </button>
    </div>
  );
}
