'use client';
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useStudyPosition } from '@/ui/lecons/StudyPosition';
import { Minus, Plus, RotateCcw } from 'lucide-react';

export function FlatMap({ children, positionKey }: { children: ReactNode; positionKey?: string }) {
  const [ratio, setRatio] = useState(1);
  const [scale, setScale] = useStudyPosition(positionKey && positionKey + '/scale', 1);
  const viewport = useRef<HTMLDivElement>(null);
  const [centre, setCentre] = useStudyPosition(positionKey && positionKey + '/centre', { x: 0.5, y: 0.5 });
  const focus = useRef(centre);
  function rememberCentre() {
    const el = viewport.current;
    if (el && el.scrollWidth && el.scrollHeight) {
      focus.current = {
        x: (el.scrollLeft + el.clientWidth / 2) / el.scrollWidth,
        y: (el.scrollTop + el.clientHeight / 2) / el.scrollHeight,
      };
      if (positionKey) setCentre(focus.current);
    }
  }
  function zoom(next: number) {
    rememberCentre();
    setScale(Math.max(1, Math.min(6, next)));
  }
  useLayoutEffect(() => {
    const el = viewport.current;
    if (!el) return;
    const box = el.querySelector('svg')?.viewBox?.baseVal;
    if (box?.height) setRatio(box.width / box.height);
    el.scrollLeft = el.scrollWidth * focus.current.x - el.clientWidth / 2;
    el.scrollTop = el.scrollHeight * focus.current.y - el.clientHeight / 2;
  }, [ratio, scale]);
  return <div className="geo-flat">
    <div ref={viewport} onScroll={rememberCentre} className="geo-scroll" role="group" aria-label="Carte à plat" tabIndex={0}>
      <div style={{ width: 'calc(min(100%, ' + 65 * ratio + 'dvh) * ' + scale + ')', marginInline: 'auto' }}>{children}</div>
    </div>
    <div className="geo-bar">
      <button type="button" aria-label="Dézoomer" aria-disabled={scale <= 1} onClick={() => zoom(scale / 1.5)}><Minus /></button>
      <button type="button" aria-label="Zoomer" aria-disabled={scale >= 6} onClick={() => zoom(scale * 1.5)}><Plus /></button>
      <button type="button" onClick={() => zoom(1)}><RotateCcw />Toute la carte</button>
    </div>
  </div>;
}
