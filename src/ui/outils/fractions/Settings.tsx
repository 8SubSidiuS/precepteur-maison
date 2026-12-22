'use client';

import { SlidersHorizontal } from 'lucide-react';
import { useRef, type ReactNode, type RefObject } from 'react';
import { Button } from '@/ui/kit';
import { revealOnOpen, revealPanel } from '../reveal';

/** Les nombres sont modifiables en direct. Le bouton du bas évite de devoir
 * remonter jusqu’au titre après avoir changé la deuxième fraction. */
export function FractionSettings({ label, back, returnTo, children }: {
  label: string;
  back: string;
  returnTo?: RefObject<HTMLElement | null>;
  children: ReactNode;
}) {
  const panel = useRef<HTMLDetailsElement>(null);

  function close() {
    const details = panel.current;
    if (!details) return;
    details.open = false;
    const summary = details.querySelector('summary');
    if (summary) revealPanel(returnTo?.current ?? summary, summary);
  }

  return (
    <details ref={panel} className="child-options fraction-reglages" onKeyDown={event => {
      if (event.key === 'Escape' && event.currentTarget.open) {
        event.stopPropagation();
        close();
      }
    }}>
      <summary onClick={revealOnOpen}>
        <SlidersHorizontal aria-hidden="true" className="size-4 shrink-0" />
        {label}
      </summary>
      <div className="space-y-3 pb-3">
        {children}
        <Button variant="soft" onClick={close}>{back}</Button>
      </div>
    </details>
  );
}
