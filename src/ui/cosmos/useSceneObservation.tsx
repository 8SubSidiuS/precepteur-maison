'use client';

import type { CapLight } from '@/ui/mascotte/light';
import { ScanEye } from 'lucide-react';
import { createContext, memo, useContext, useEffect, useId, useMemo, useRef, useState, type ReactNode, type SyntheticEvent } from 'react';
import { useProfileStore } from '@/stores/useProfileStore';
import { Companion } from '@/ui/kit/Companion';
import type { ObservationGesture, ObservationRequest } from '@/ui/mascotte/observation';
import { useReadingPace } from './SkyPlayback';

export interface Landmark {
  light: CapLight;
  label: string;
  question: string;
  gesture: ObservationGesture;
}

const CurrentInstrument = createContext<readonly [string | null, (id: string) => void] | null>(null);

export function ObservatoryCompanion({ children }: { children: ReactNode }) {
  const current = useState<string | null>(null);
  return <CurrentInstrument.Provider value={current}>{children}</CurrentInstrument.Provider>;
}

const Observer = memo(function Observer({ landmark, request, active, light }: {
  landmark: Landmark; light: CapLight; request: ObservationRequest | null; active: boolean;
}) {
  const calm = useProfileStore(s => s.mascotCalm);
  const reading = useReadingPace();
  const fixed = calm || reading.calm;
  return <div className="flex min-w-0 items-center gap-2 border-s-2 border-current/30 ps-2 py-1 text-start text-sm leading-snug"
    data-cap-landmark={landmark.label} data-cap-reaction={request ? landmark.gesture : undefined}>
    <span aria-hidden="true" className="inline-flex size-14 shrink-0 items-center justify-center">
      {request ? <Companion size={56} scene="focus" mood="curieux" light={light} still={fixed || !active}
        observation={fixed || active ? request : undefined} /> : <ScanEye size={21} strokeWidth={1.5} />}
    </span>
    <span><strong className="block">{landmark.label}</strong><span aria-live="polite" aria-atomic="true">{request ? landmark.question : ''}</span></span>
  </div>;
});

/** A reaction needs both a child's action and a changed reading from this instrument.
 * Starting a film arms one reaction. Later frames, hydration and restored drafts do not. */
export function useSceneObservation(value: string | number, landmark: Landmark, light: CapLight = landmark.light) {
  const visible = useProfileStore(s => s.companion.visible);
  const id = useId();
  const selection = useContext(CurrentInstrument);
  const select = selection?.[1];
  const intent = useRef<{ before: typeof value; until: number } | null>(null);
  const last = useRef({ at: -Infinity, label: '' });
  const [notice, setNotice] = useState<{ label: string; request: ObservationRequest } | null>(null);
  const [active, setActive] = useState(false);

  function arm(event: SyntheticEvent) {
    if (!visible || !(event.target instanceof Element)) return;
    const control = event.target.closest('button, input, select, [data-cap-drag]');
    if (!control || control.closest('[data-cap-instrument]') !== event.currentTarget || control.closest('a, .cosmos-reading-pace, .observation-zoom, .observation-photo, .gravity-open, .gravity-lab')) return;
    // A film may hold its first image for up to twelve slow steps before the model moves.
    const windowMs = control.hasAttribute('data-cap-play') ? 6000 : 600;
    intent.current = { before: value, until: performance.now() + windowMs };
  }
  useEffect(() => {
    if (!visible) {
      intent.current = null;
      last.current = { at: -Infinity, label: '' };
      setNotice(null);
      return;
    }
    const pending = intent.current;
    if (!pending || pending.before === value) return;
    intent.current = null;
    const now = performance.now();
    if (document.hidden || now > pending.until) return;
    const previous = last.current;
    last.current = { at: now, label: landmark.label };
    if ((!selection || selection[0] === id) && previous.label === landmark.label && now - previous.at < 1250) return;
    select?.(id);
    setNotice({ label: landmark.label, request: { gesture: landmark.gesture } });
    setActive(true);
  }, [value, visible, landmark, selection, select, id]);

  useEffect(() => {
    if (!notice) return;
    const timeout = window.setTimeout(() => setActive(false), 1120);
    return () => window.clearTimeout(timeout);
  }, [notice]);

  const selected = !selection || selection[0] === id;
  const request = useMemo(() => {
    if (!selected || !notice) return null;
    if (notice.label === landmark.label) return notice.request;
    // During a camera move the wall mark can leave the frame before the gesture finishes.
    return active ? { gesture: landmark.gesture } : null;
  }, [selected, notice, landmark, active]);
  return {
    controls: {
      'data-cap-instrument': '',
      'data-cap-looking': visible && request && active ? '' : undefined,
      onClickCapture: (e: React.MouseEvent) => { if (e.target instanceof Element && e.target.closest('button')) arm(e); },
      onChangeCapture: arm,
      onKeyDownCapture: (e: React.KeyboardEvent) => { if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End', '+', '=', '-'].includes(e.key)) arm(e); },
      onPointerDownCapture: (e: React.PointerEvent) => { if (e.target instanceof Element && e.target.closest('[data-cap-drag]')) arm(e); },
      onWheelCapture: (e: React.WheelEvent) => { if (e.target instanceof Element && e.target.closest('[data-cap-drag]')) arm(e); },
    },
    cap: visible ? <Observer light={light} landmark={landmark} request={request} active={active && !!request} /> : null,
  };
}
